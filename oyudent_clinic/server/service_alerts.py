"""Translate branch maintenance and inventory conditions into phone-safe notifications."""
from contextlib import closing
from datetime import date, datetime, timezone
import json
import secrets
import sqlite3

if __package__:
    from . import care
else:
    import care


def stock_levels(db, branch, today):
    """Use the same material + unit grouping, minimum and expiry rules as Operations."""
    result = db.execute("SELECT json_extract(data, '$.stock') FROM branches WHERE id=?", (branch,)).fetchone()
    groups = {}
    for lot in json.loads(result[0] or '[]'):
        key = tuple(lot[k].strip().lower() for k in ('material', 'unit'))
        group = groups.setdefault(key, dict(lot=lot['id'], quantity=0, minimum=0))
        group['lot'] = min(lot['id'], group['lot'])
        group['minimum'] = max(group['minimum'], lot['minimum'])
        if lot['received'] <= today <= lot['expiry']:
            group['quantity'] += lot['quantity']
    return [g for g in groups.values() if g['quantity'] <= g['minimum']]


def has_table(db, table):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()


def open_orders(db, branch):
    if not has_table(db, 'supply_orders'):
        return 0
    return db.execute("""SELECT COUNT(*) FROM supply_orders WHERE branch=? AND
        json_extract(data,'$.status') IN ('requested','approved','ordered','partial')""", (branch,)).fetchone()[0]


class ServiceAlerts:
    """One instance per branch. The monitor lock serializes polls with configuration."""
    def __init__(self, database, branch, machine, existing_pair):
        self.database, self.branch, self.machine = database, branch, machine
        self.signature = None
        self.issues = 0
        self.active = {}
        self.machine.service_alerts = []
        with machine.lock, machine.db as db:
            db.execute("""CREATE TABLE IF NOT EXISTS alert_options (
                id INTEGER PRIMARY KEY CHECK(id=1), maintenance INTEGER, stock INTEGER)""")
            db.execute("""CREATE TABLE IF NOT EXISTS alert_episodes (
                condition TEXT PRIMARY KEY, identity TEXT NOT NULL, started TEXT NOT NULL)""")
            # A pre-existing Telegram enrollment only agreed to completion/fault messages.
            db.execute('INSERT OR IGNORE INTO alert_options VALUES(1,?,?)',
                       (not existing_pair, not existing_pair))
            maintenance, stock = db.execute('SELECT maintenance,stock FROM alert_options').fetchone()
            self.preferences = dict(maintenance=bool(maintenance), stock=bool(stock))

    def configure(self, body):
        with self.machine.lock:
            with self.machine.db as db:
                db.execute('UPDATE alert_options SET maintenance=?,stock=?',
                           (body['maintenance'], body['stock']))
            self.preferences = dict(maintenance=body['maintenance'], stock=body['stock'])
            self.signature = None

    def _conditions(self, db, today, sources, has_care):
        conditions = {}
        for low in stock_levels(db, self.branch, today.isoformat()):
            conditions['stock/' + str(low['lot'])] = dict(kind='low_stock', device='', type='', mode='stock',
                                                          quantity=low['quantity'], minimum=low['minimum'])
        issues = 0
        if has_care:
            cycles = {(key, mode): count for key, mode, count in self.machine.db.execute(
                "SELECT device,mode,COUNT(*) FROM events WHERE kind='complete' GROUP BY device,mode")}
            for ident, key, mode, kind, payload in db.execute(
                    'SELECT id,device,mode,kind,data FROM care_records WHERE branch=?', (self.branch,)):
                if key not in sources or sources[key][0] != mode:
                    continue
                record = json.loads(payload)
                if kind == 'issues':
                    issues += int(record['status'] == 'open')
                    continue
                care._schedule(record, cycles.get((key, mode), 0), today)
                if record['due'] in ('due', 'overdue'):
                    conditions['plan/' + str(ident)] = dict(kind='maintenance', device=key, mode=mode,
                                                            type=sources[key][1], quantity=0, minimum=0)
        return conditions, issues

    def _reconcile(self, conditions):
        # Store only internal row identifiers, random episode IDs and start times.
        # Further consumption during the same shortage updates the display quietly.
        with self.machine.db as db:
            previous = {k: (identity, at) for k, identity, at in db.execute('SELECT * FROM alert_episodes')}
            for key in previous.keys() - conditions.keys():
                db.execute('DELETE FROM alert_episodes WHERE condition=?', (key,))
            for key, row in conditions.items():
                if key not in previous:
                    previous[key] = (secrets.token_hex(16), datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'))
                    db.execute('INSERT INTO alert_episodes VALUES(?,?,?)', (key, *previous[key]))
                row['id'], row['at'] = previous[key]
        self.active = conditions
        self.machine.service_alerts = [item for item in conditions.values()
            if self.preferences['stock' if item['kind'] == 'low_stock' else 'maintenance']]

    def update(self, db, today=None):
        """Only read committed Hospital state. Cache calculations until a relevant input changes."""
        today = today or date.today()
        with self.machine.lock:
            revision = db.execute('SELECT rev FROM settings WHERE id=1').fetchone()
            if not revision:
                return
            version = db.execute('SELECT MAX(id) FROM care_log WHERE branch=?', (self.branch,)).fetchone()[0] \
                if has_table(db, 'care_log') else None
            sources = {key: (mode, typ) for key, mode, typ in self.machine.db.execute(
                "SELECT id,json_extract(machine,'$.mode'),json_extract(machine,'$.type') FROM devices")}
            signature = (today, revision[0], version, self.machine.last_event(), sources)
            if signature != self.signature:
                conditions, issues = self._conditions(db, today, sources, version is not None)
                self._reconcile(conditions)
                self.issues = issues
                self.signature = signature
            if self.machine.alerts is not None:
                # Includes a new pairing established after the conditions first arose.
                self.machine.alerts.observe_services(list(self.machine.service_alerts))

    def poll(self):
        with closing(sqlite3.connect(self.database.as_uri() + '?mode=ro', uri=True, timeout=0.4)) as db:
            db.execute('BEGIN')
            self.update(db)

    def references(self):
        with self.machine.lock:
            return {k.split('/')[1]: a['id'][:6].upper() for k, a in self.active.items()
                    if a['kind'] == 'low_stock'}

    def counts(self):
        with self.machine.lock:
            low = sum(a['kind'] == 'low_stock' for a in self.active.values())
            return dict(due=len(self.active) - low, issues=self.issues, low=low)
