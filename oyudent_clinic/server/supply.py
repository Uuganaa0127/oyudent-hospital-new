"""Branch-local Smart Supply. Orders are internal records, never supplier messages."""
from datetime import datetime, timedelta, timezone
import json

if __package__:
    from . import hospital as h
else:
    import hospital as h


ACTION_FIELDS = {
    'request': {'material', 'unit', 'quantity', 'note'},
    'approve': {'id'},
    'order': {'id', 'supplier', 'expected'},
    'receive': {'id', 'quantity', 'lot', 'expiry', 'minimum'},
    'cancel': {'id'},
}
OPEN = ('requested', 'approved', 'ordered', 'partial')
FROM = {'approve': ('requested',), 'order': ('approved',),
        'receive': ('ordered', 'partial'), 'cancel': OPEN}


def _orders(db, branch):
    # Existing Hospital files need no migration or write lock on the first GET.
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='supply_orders'").fetchone():
        return 0, []
    rows = db.execute('SELECT id, version, data FROM supply_orders WHERE branch=? ORDER BY version DESC',
                      (branch,)).fetchall()
    return (rows[0][1] if rows else 0), [dict(json.loads(data), id=i) for i, _, data in rows]


def _label(value, limit, optional=False):
    value = h.text(value, optional).strip()
    h.check(len(value) <= limit and '\x00' not in value, f'Use up to {limit} characters.')
    return value


def _key(row):
    return row['material'].strip().lower(), row['unit'].strip().lower()


def _request(body, orders, user, at):
    order = dict(material=_label(body.get('material'), 120), unit=_label(body.get('unit'), 32),
                 quantity=h.number(body.get('quantity'), 1, h.MAX_UNITS), received=0,
                 status='requested', requestedBy=user, createdAt=at, supplier='', expected='',
                 note=_label(body.get('note', ''), 240, optional=True), history=[])
    h.check(not any(o['status'] in OPEN and _key(o) == _key(order) for o in orders),
            'There is already an open order for this material and unit.', 409)
    return order


def _next_id(rows):
    return max((r['id'] for r in rows), default=0) + 1


def _receive(db, branch, who, order, body, event, today):
    quantity = h.number(body.get('quantity'), 1, h.MAX_UNITS)
    h.check(quantity <= order['quantity'] - order['received'], 'Enter at most the outstanding quantity.')
    code = _label(body.get('lot'), 80)
    expiry = body.get('expiry')
    h.date(expiry, day=True)
    h.check(expiry >= today, 'Cannot receive an expired lot.')

    # Use the latest stock inside the same transaction as the order change.
    # Hospital's save path validates balances and preserves redacted treatment links.
    rev, data = h.snapshot(db, branch)
    clinic = h.visible(data, who['role'], None)
    stock = clinic['tables'].setdefault('stock', [])
    usage = clinic['tables'].setdefault('usage', [])
    key = _key(order)
    lot = next((r for r in stock if _key(r)[0] == key[0] and r['lot'].strip().lower() == code.lower()), None)
    if lot:
        h.check(_key(lot) == key and lot['expiry'] == expiry,
                'Check the unit and expiry against the existing lot.')
        h.check('minimum' not in body, 'The minimum is already set for this lot.')
        h.check(lot['quantity'] + quantity <= h.MAX_UNITS, 'This receipt exceeds the lot balance limit.')
        kind = 'Receive'
    else:
        default = max((r['minimum'] for r in stock if _key(r) == key), default=0)
        lot = dict(id=_next_id(stock), material=order['material'], unit=order['unit'], lot=code,
                   quantity=0, minimum=h.number(body.get('minimum', default), 0, h.MAX_UNITS),
                   expiry=expiry, received=today)
        stock.append(lot)
        kind = 'Opening count'
    lot['quantity'] += quantity
    movement = dict(id=_next_id(usage), stock=lot['id'], kind=kind, delta=quantity,
                    on=today, actor=who['user'], balance=lot['quantity'],
                    note=f"Smart Supply order #{order['id']}")
    usage.append(movement)
    h.save(db, branch, who, dict(revision=rev, clinic=clinic), None)
    order['received'] += quantity
    order['status'] = 'received' if order['received'] == order['quantity'] else 'partial'
    event.update(quantity=quantity, lot=lot['lot'], expiry=expiry,
                 stockId=lot['id'], movementId=movement['id'])


def _post(db, body, who, branch, today, version, orders):
    action = h.text(body.get('action'))
    h.check(action in ACTION_FIELDS, 'Unknown supply action.')
    h.check(who['role'] in ('admin', 'stock') or action == 'request', 'This account can only request supplies.', 403)
    h.check(who['role'] == 'admin' or action != 'approve', 'An administrator must approve the request.', 403)
    h.check(set(body) <= ACTION_FIELDS[action] | {'action', 'version'}, 'Unexpected supply fields.')
    h.check(h.number(body.get('version'), 0) == version, 'Supply orders changed. Refresh and review.', 409)
    at = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    event = dict(action=action, actor=who['user'], at=at)
    if action == 'request':
        order = _request(body, orders, who['user'], at)
    else:
        ident = h.number(body.get('id'))
        order = next((o for o in orders if o['id'] == ident), None)
        h.check(order, 'Unknown supply order.', 404)
        h.check(order['status'] in FROM[action], 'This action is unavailable for this order.', 409)
        if action == 'approve':
            order['status'] = 'approved'
        elif action == 'order':
            expected = body.get('expected', '')
            if expected != '':
                h.date(expected, day=True)
                h.check(expected >= today, 'Choose today or a future delivery date.')
            order.update(status='ordered', supplier=_label(body.get('supplier'), 120), expected=expected)
        elif action == 'receive':
            _receive(db, branch, who, order, body, event, today)
        else:
            order['status'] = 'cancelled'
    order['updatedAt'] = at
    order['history'].append(event)
    payload = json.dumps(h.without(order, 'id'))
    if action == 'request':
        db.execute("""CREATE TABLE IF NOT EXISTS supply_orders(
            id INTEGER PRIMARY KEY, branch INTEGER NOT NULL, version INTEGER NOT NULL,
            data TEXT NOT NULL, UNIQUE(branch, version))""")
        order['id'] = db.execute('INSERT INTO supply_orders(branch,version,data) VALUES (?,?,?)',
                                 (branch, version + 1, payload)).lastrowid
    else:
        db.execute('UPDATE supply_orders SET version=?, data=? WHERE branch=? AND id=?',
                   (version + 1, payload, branch, order['id']))
        orders.remove(order)
    orders.insert(0, order)
    h.audit(db, who['user'], branch, f"Smart Supply #{order['id']} · {action}")


def _reception_inventory(db, branch, today):
    """Only lot details and anonymous daily consumption for the 28-day forecast."""
    row = db.execute("SELECT json_extract(data, '$.stock', '$.usage') FROM branches WHERE id=?",
                     (branch,)).fetchone()
    lots, movements = json.loads(row[0])
    fields = ('id', 'material', 'unit', 'quantity', 'minimum', 'lot', 'expiry', 'received')
    stock = [{key: lot[key] for key in fields} for lot in (lots or [])]
    start = (datetime.fromisoformat(today) - timedelta(days=28)).date().isoformat()
    totals = {}
    for row in movements or []:
        if (row['kind'] in ('Use', 'Treatment') and row['delta'] < 0
                and start <= row['on'] < today):
            key = row['stock'], row['on']
            totals[key] = totals.get(key, 0) + row['delta']
    usage = [dict(stock=lot, on=day, delta=delta, kind='Use')
             for (lot, day), delta in totals.items()]
    return dict(stock=stock, usage=usage)


def staff(db, method, body, who, branch):
    """Hospital authenticates the branch and holds BEGIN IMMEDIATE for the entire POST.

    The highest order version is the branch version. Every mutation advances it,
    so a retried partial receipt cannot credit stock twice.
    """
    role = who['role']
    h.check(role in h.SUPPLY_ROLES, 'This account cannot access Smart Supply.', 403)
    h.check(method in ('GET', 'POST'), 'Unknown supply request.', 405)
    today = datetime.now().date().isoformat()
    version, orders = _orders(db, branch)
    if method == 'POST':
        h.check(isinstance(body, dict))
        _post(db, body, who, branch, today, version, orders)
        version += 1
    if role == 'reception':
        for order in orders:
            order.update(note='', requestedBy='', supplier='', history=[])
    revision = db.execute('SELECT rev FROM settings WHERE id=1').fetchone()[0]
    result = dict(revision=revision, version=version, today=today, orders=orders)
    if role == 'reception':
        result.update(_reception_inventory(db, branch, today))
    return result
