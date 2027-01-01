"""Hospital maintenance records, scoped to a branch, device slot and data source."""
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3

if __package__:
    from . import equipment, hospital as h
else:
    import equipment
    import hospital as h

PLAN = {'title', 'days', 'cycles', 'baseDate', 'note'}
FIELDS = {'plan': PLAN, 'edit': PLAN | {'id'}, 'service': {'id', 'note'}, 'archive': {'id'},
          'report': {'title', 'priority', 'note'}, 'resolve': {'id', 'note'}}


def _devices(db, branch, body, today):
    filename = db.execute('PRAGMA database_list').fetchone()[2]
    h.check(filename, 'Equipment requires a persistent hospital workspace.', 503)
    try:
        machine = equipment.worker_for(Path(filename).resolve(), branch).machine
        # Use the full event ledger, never the last 60 rows shown in the monitor.
        with machine.lock:
            devices = {}
            for row in machine.state(public=True)['devices']:
                key, settings = row['id'], row['machine']
                mode = settings['mode']
                totals = dict(machine.db.execute(
                    'SELECT kind,COUNT(*) FROM events WHERE device=? AND mode=? GROUP BY kind',
                    (key, mode)))
                devices[key] = dict(id=key, type=settings['type'], name=settings['name'], mode=mode, status=row['status'],
                                    cycles=totals.get('complete', 0), faults=totals.get('fault', 0),
                                    plans=[], issues=[], history=[])
            baseline = None
            if body and body['action'] in ('plan', 'edit'):
                day = h.date(body.get('baseDate'), day=True)
                h.check(day.date() <= today, 'The start date cannot be in the future.')
                if day.date() < today:
                    baseline = machine.db.execute("""SELECT COUNT(*) FROM events
                        WHERE device=? AND mode=? AND kind='complete' AND at<?""",
                        (body['device'], body['mode'], equipment.monitor.iso(day.timestamp()))).fetchone()[0]
            return devices, baseline
    except (OSError, sqlite3.Error, ImportError):
        raise h.Problem('Equipment monitoring is unavailable. Check the local installation.', 503) from None


def _read(db, branch, devices):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='care_log'").fetchone():
        return 0
    version = db.execute('SELECT COALESCE(MAX(id),0) FROM care_log WHERE branch=?', (branch,)).fetchone()[0]
    for key, device in devices.items():
        scope = (branch, key, device['mode'])
        for kind, data in db.execute("""SELECT kind,data FROM care_records
                WHERE branch=? AND device=? AND mode=? ORDER BY id DESC""", scope):
            device[kind].append(json.loads(data))
        for entry in db.execute("""SELECT id,action,title,actor,at,note,cycles FROM care_log
                WHERE branch=? AND device=? AND mode=? ORDER BY id DESC LIMIT 100""", scope):
            device['history'].append(dict(entry))
    return version


def _label(value, limit, optional=False):
    value = h.text(value, optional).strip()
    h.check(len(value) <= limit and '\x00' not in value, f'Use up to {limit} characters.')
    return value


def _change(db, branch, device, body, actor, today, baseline):
    action = body['action']
    kind = 'issues' if action in ('report', 'resolve') else 'plans'
    records = device[kind]
    at = datetime.now(timezone.utc).isoformat()
    cycles = device['cycles']
    creating = action in ('plan', 'report')
    if creating:
        row = {}
    else:
        ident = h.number(body.get('id'))
        row = next((item for item in records if item['id'] == ident), None)
        h.check(row, 'This care record is no longer available.', 409)
    note = _label(body.get('note', ''), 600, action not in ('resolve', 'service'))
    if action in ('plan', 'edit', 'report'):
        title = _label(body.get('title'), 96)
        h.check(not any(r is not row and r['title'].casefold() == title.casefold()
                        and r.get('status') != 'resolved' for r in records),
                'There is already an active record with this title.', 409)
        row.update(title=title, note=note)
    if action in ('plan', 'edit'):
        days, interval = h.number(body.get('days'), 0, 3650), h.number(body.get('cycles'), 0, 100000)
        h.check(days or interval, 'Enter a day interval, a cycle interval or both.')
        if row.get('baseDate') != body['baseDate']:
            row.update(baseCycles=cycles if baseline is None else baseline, baseDate=body['baseDate'])
        row.update(days=days, cycles=interval)
    elif action == 'service':
        row.update(baseDate=today.isoformat(), baseCycles=cycles)
    elif action == 'report':
        h.check(body.get('priority') in ('normal', 'urgent'), 'Choose a priority.')
        row.update(priority=body['priority'], actor=actor, at=at, status='open',
                   resolution='', resolvedBy='', resolvedAt='')
    elif action == 'resolve':
        h.check(row['status'] == 'open', 'This issue is already resolved.', 409)
        row.update(status='resolved', resolution=note, resolvedBy=actor, resolvedAt=at)

    # All changes and the audit entry participate in the host's write transaction.
    db.execute("""CREATE TABLE IF NOT EXISTS care_log (
        id INTEGER PRIMARY KEY, branch INTEGER, device TEXT, mode TEXT, action TEXT,
        title TEXT, actor TEXT, at TEXT, note TEXT, cycles INTEGER, record INTEGER)""")
    db.execute("""CREATE TABLE IF NOT EXISTS care_records (
        id INTEGER PRIMARY KEY, branch INTEGER, device TEXT, mode TEXT, kind TEXT, data TEXT)""")
    db.execute('CREATE INDEX IF NOT EXISTS care_scope ON care_log(branch,device,mode,id)')
    scope = (branch, device['id'], device['mode'])
    version = db.execute("""INSERT INTO care_log(branch,device,mode,action,title,actor,at,note,cycles,record)
        VALUES(?,?,?,?,?,?,?,?,?,?)""", (*scope, action, row['title'], actor, at, note, cycles, row.get('id'))).lastrowid
    if creating:
        row['id'] = version
        db.execute('UPDATE care_log SET record=? WHERE id=?', (version, version))
        records.insert(0, row)
    if action == 'archive':
        db.execute('DELETE FROM care_records WHERE id=?', (row['id'],))
        records.remove(row)
    else:
        db.execute("""INSERT INTO care_records(id,branch,device,mode,kind,data) VALUES(?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET data=excluded.data""",
                   (row['id'], *scope, kind, json.dumps(row)))
    device['history'].insert(0, dict(id=version, action=action, title=row['title'], actor=actor,
                                      at=at, note=note, cycles=cycles))
    del device['history'][100:]
    h.audit(db, actor, branch, 'Equipment care: ' + action)
    return version


def _schedule(plan, total, today):
    due_date = date.fromisoformat(plan['baseDate']) + timedelta(days=plan['days']) if plan['days'] else None
    days = (due_date - today).days if due_date else None
    left = plan['baseCycles'] + plan['cycles'] - total if plan['cycles'] else None
    closest = min(v for v in (days, left) if v is not None)
    soon = (days is not None and days <= 7) or (left is not None and left <= (plan['cycles'] + 9) // 10)
    plan.update(nextDate=due_date.isoformat() if due_date else '', remainingCycles=left,
                due='overdue' if closest < 0 else 'due' if closest == 0 else 'soon' if soon else 'ok')


def staff(db, method, body, who, branch):
    h.check(method in ('GET', 'POST'), 'Unsupported care operation.', 405)
    manage = who['role'] in ('admin', 'lab')
    today = date.today()
    if method == 'POST':
        h.check(isinstance(body, dict))
        op = h.text(body.get('action'))
        h.check(op in FIELDS and set(body) <= FIELDS[op] | {'device', 'mode', 'version', 'action'})
        h.check(manage or op == 'report', 'Only lab staff and administrators manage service records.', 403)
        h.text(body.get('device'))
        h.check(body.get('mode') in ('simulation', 'file'))
        h.number(body.get('version'), 0)
    devices, baseline = _devices(db, branch, body if method == 'POST' else None, today)
    version = _read(db, branch, devices)
    if method == 'POST':
        device = devices.get(body['device'])
        h.check(device, 'Choose a machine.')
        h.check(version == body['version'] and device['mode'] == body['mode'],
                'Equipment or care records changed. Refresh and review the latest details.', 409)
        version = _change(db, branch, device, body, who['user'], today, baseline)
    for device in devices.values():
        for plan in device['plans']:
            _schedule(plan, device['cycles'], today)
    return dict(version=version, today=today.isoformat(), manage=manage, devices=list(devices.values()))
