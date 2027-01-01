"""Branch-scoped equipment workers inside the existing authenticated Hospital API."""
import atexit
from contextlib import closing
import importlib.util
from pathlib import Path
import sqlite3
import threading

if __package__:
    from . import hospital as h
else:
    import hospital as h

HERE = Path(__file__).resolve().parent
PACKAGED = (HERE / 'monitor.py').is_file()
ENGINE = HERE if PACKAGED else HERE.parents[1] / 'equipment-monitor'
ASSETS = HERE / 'equipment-assets' if PACKAGED else ENGINE
# Load only the bundled engine, never its standalone dashboard/server entry point.
_spec = importlib.util.spec_from_file_location('oyudent_lab_monitor', ENGINE / 'monitor.py')
monitor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(monitor)

SIMULATE = ('start', 'pause', 'resume', 'complete', 'fault', 'reset')
ADMIN = ('add', 'configure', 'pair', 'revoke', 'telegramPair', 'telegramRevoke', 'servicePrefs')
_workers = {}
_guard = threading.RLock()


class Worker:
    def __init__(self, database, branch):
        if __package__:
            from .service_alerts import ServiceAlerts
        else:
            from service_alerts import ServiceAlerts
        directory = directory_for(database, branch)
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.stop = threading.Event()
        self.machine = monitor.Monitor(directory / 'monitor.sqlite', assets=ASSETS)
        try:
            self.machine.alerts = monitor.telegram_service(directory)
            self.services = ServiceAlerts(database, branch, self.machine, (directory/'telegram.dpapi').exists())
            self.machine.tick()
            self.thread = threading.Thread(target=self.poll, daemon=True, name='Hospital equipment')
            self.thread.start()
        except Exception:
            self.machine.close()
            raise

    def poll(self):
        # A minimized desktop and a different Patient 360 tab must not stop monitoring.
        next_check = 0
        while not self.stop.wait(1):
            try:
                self.machine.tick()
                if next_check == 0:
                    self.services.poll()
                next_check = (next_check + 1) % 4
            except (OSError, sqlite3.Error, ValueError, KeyError, TypeError):
                # Keep the worker alive through temporary file locks or disk errors.
                continue

    def close(self):
        self.stop.set()
        self.thread.join()
        self.machine.close()


def directory_for(database, branch):
    return database.with_name(database.name + '.equipment') / ('branch-' + str(branch))


def worker_for(database, branch):
    key = (database, branch)
    with _guard:
        if key not in _workers:
            _workers[key] = Worker(database, branch)
        return _workers[key]


def restore(database):
    """Only reopen equipment previously enabled for an existing branch of this hospital."""
    database = Path(database).resolve()
    with closing(sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)) as db:
        for (branch,) in db.execute('SELECT id FROM branches'):
            if (directory_for(database, branch) / 'monitor.sqlite').is_file():
                try:
                    worker_for(database, branch)
                except (OSError, sqlite3.Error, ValueError):
                    # A broken optional equipment store must not block clinical startup.
                    continue


def shutdown(database=None):
    path = Path(database).resolve() if database is not None else None
    with _guard:
        for key in list(_workers):
            if path is None or key[0] == path:
                _workers.pop(key).close()


atexit.register(shutdown)


def stock_references(db, branch, refresh):
    filename = db.execute('PRAGMA database_list').fetchone()[2]
    with _guard:
        worker = _workers.get((Path(filename).resolve(), branch)) if filename else None
    if not worker:
        return {}
    if refresh:
        worker.services.update(db)
    return worker.services.references()


def overview(db, branch, can_monitor, can_supply):
    """Home needs machine status and counts only, never activity or order histories."""
    if __package__:
        from . import service_alerts
    else:
        import service_alerts
    data = dict(revision=db.execute('SELECT rev FROM settings WHERE id=1').fetchone()[0])
    if can_monitor:
        filename = db.execute('PRAGMA database_list').fetchone()[2]
        h.check(filename, 'Equipment requires a persistent hospital workspace.', 503)
        try:
            worker = worker_for(Path(filename).resolve(), branch)
            worker.services.update(db)
            counts = worker.services.counts()
            with worker.machine.lock:
                data['devices'] = list(worker.machine.readings)
            data['care'] = dict(due=counts['due'], issues=counts['issues'])
        except (OSError, sqlite3.Error):
            raise h.Problem('The equipment service is unavailable.', 503) from None
    if can_supply:
        low = counts['low'] if can_monitor else len(service_alerts.stock_levels(
            db, branch, service_alerts.date.today().isoformat()))
        data['supply'] = dict(low=low, orders=service_alerts.open_orders(db, branch))
    return data


def staff_view(data):
    """Whitelist machine/event fields. No admin settings or raw file diagnostics."""
    devices = []
    for row in data['devices']:
        machine = row['machine']
        item = {k: row[k] for k in ('id', 'status', 'progress', 'remaining', 'runId', 'updatedAt', 'totals')}
        item['machine'] = {k: machine[k] for k in ('type', 'name', 'mode', 'duration')}
        if machine['mode'] == 'simulation':
            item['detail'] = monitor.LABELS[row['status']]
        else:
            item['detail'] = ('Machine data unavailable.' if row['status'] == 'offline'
                              else 'Read-only machine export.')
        devices.append(item)
    events = [{k: event[k] for k in ('id', 'device', 'name', 'kind', 'mode', 'at', 'runId')}
              for event in data['events']]
    return dict(devices[0], now=data['now'], totals=data['totals'], events=events, devices=devices)


def staff(db, method, body, who, branch):
    # hospital.dispatch has verified the active session, doctor link and selected branch.
    admin = who['role'] == 'admin'
    operate = admin or who['role'] == 'lab'
    h.check(method in ('GET', 'POST'), 'Unsupported equipment operation.', 405)
    if method == 'POST':
        h.check(operate, 'This equipment view is read-only.', 403)
        h.check(isinstance(body, dict))
        op = body.get('action')
        h.check(op in SIMULATE or admin, 'Only an administrator can change equipment settings.', 403)
        h.check(op in SIMULATE + ADMIN, 'Unknown equipment action.')
        if op in SIMULATE or op == 'configure':
            body = dict(body)
            body.setdefault('device', 'mill')
    filename = db.execute('PRAGMA database_list').fetchone()[2]
    h.check(filename, 'Equipment requires a persistent hospital workspace.', 503)
    try:
        worker = worker_for(Path(filename).resolve(), branch)
        machine = worker.machine
        if method == 'POST':
            if op == 'servicePrefs':
                h.check(set(body) == {'action','maintenance','stock'} and
                        all(type(body[k]) is bool for k in ('maintenance','stock')),
                        'Choose the two notification preferences.')
                worker.services.configure(body)
                worker.services.update(db)
                data = machine.state()
            else:
                data = machine.action(body)
                if op in ('configure', 'add', 'complete', 'pair'):
                    worker.services.update(db)
                    data['serviceAlerts'] = list(machine.service_alerts)
            # Never put export paths, tokens, network addresses or private messages in the audit trail.
            h.audit(db, who['user'], branch, 'Equipment: ' + op)
        else:
            if admin:
                worker.services.update(db)
            data = machine.state()
        if admin:
            data['servicePrefs'] = dict(worker.services.preferences)
    except monitor.Problem as err:
        raise h.Problem(str(err), err.status) from None
    except (OSError, sqlite3.Error, ImportError):
        raise h.Problem('Equipment monitoring is unavailable. Check the local installation.', 503) from None
    result = data if admin else staff_view(data)
    result.update(admin=admin, operate=operate)
    return result
