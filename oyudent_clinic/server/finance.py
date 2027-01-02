"""Branch-scoped, append-only finance register and explicit eBarimt outbox.

The Hospital transaction serializes financial changes. The finance version is
independent of clinical revisions. Expenses and their settlements are separate
events, so reports can distinguish incurred costs from cash actually paid.
"""
from datetime import datetime, timezone
import json
import re
import time

if __package__:
    from . import hospital as h
else:
    import hospital as h


METHODS = ('Cash', 'Card', 'Bank transfer', 'Other')
TAX_TYPES = ('VAT_ABLE', 'VAT_FREE', 'VAT_NOT_PAYER')
ACTIONS = {
    'reconcile': {'date', 'opening', 'actual', 'note', 'previous', 'movements'},
    'expense': {'date', 'category', 'supplier', 'description', 'amount', 'method', 'due'},
    'settle': {'id', 'date', 'amount', 'method'},
    'settings': {'merchantTin', 'branchNo', 'districtCode', 'posNo', 'vatRegistered',
                 'classificationCode', 'taxProductCode', 'verified', 'posPort'},
    'draft': {'invoice', 'taxType'},
    'queue': {'invoice'},
    'cancel': {'invoice'},
    'send': {'invoice', 'confirm'},
}
SCHEMA = """CREATE TABLE IF NOT EXISTS finance_events(
    id INTEGER PRIMARY KEY,
    branch INTEGER NOT NULL, version INTEGER NOT NULL,
    at TEXT NOT NULL, actor TEXT NOT NULL,
    action TEXT NOT NULL, data TEXT NOT NULL,
    UNIQUE(branch,version))"""


def _record(db, branch, version, user, action, event):
    at = datetime.now(timezone.utc).isoformat()
    db.execute(SCHEMA)
    cur = db.execute("""INSERT INTO finance_events(branch,version,at,actor,action,data)
                        VALUES(?,?,?,?,?,?)""",
                     (branch, version + 1, at, user, action, json.dumps(event, allow_nan=False)))
    ref = event.get('invoice') or event.get('id') or (cur.lastrowid if action == 'expense' else '')
    h.audit(db, user, branch, f'Finance · {action}' + (f' #{ref}' if ref else ''))


def _read(db, branch):
    expenses, receipts, settings = {}, {}, {}
    version = settings_version = 0
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='finance_events'").fetchone():
        for ident, version, at, actor, action, raw in db.execute(
                """SELECT id,version,at,actor,action,data FROM finance_events
                   WHERE branch=? ORDER BY version""", (branch,)):
            item = json.loads(raw)
            if action == 'settings':
                settings, settings_version = item, version
            elif action == 'expense':
                item.update(id=ident, actor=actor, settlements=[])
                if item['method'] != 'Payable':
                    item['settlements'].append({k: item[k] for k in ('date', 'amount', 'method', 'actor')})
                expenses[ident] = item
            elif action == 'settle':
                expenses[item['id']]['settlements'].append(dict(item, actor=actor))
            else:
                invoice = item['invoice']
                if action == 'draft':
                    receipts[invoice] = dict(item, result=None, history=[])
                receipt = receipts[invoice]
                if action == 'issued':
                    receipt['result'] = item['result']
                receipt.update(status=action, actor=actor, updatedAt=at)
                receipt['history'].append(dict(status=action, actor=actor, at=at))
    for row in expenses.values():
        paid = sum(s['amount'] for s in row['settlements'])
        row.update(paid=paid, balance=row['amount']-paid,
                   status='paid' if paid == row['amount'] else 'partial' if paid else 'open')
    return version, settings_version, settings, expenses, receipts


def settings_for(db, branch):
    """Read only the last saved merchant profile after admin authentication."""
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='finance_events'").fetchone():
        row = db.execute("""SELECT data FROM finance_events WHERE branch=? AND action='settings'
                            ORDER BY version DESC LIMIT 1""", (branch,)).fetchone()
        if row:
            return json.loads(row[0])
    return {}


def _day(value):
    parsed = h.date(value)
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone()
    return parsed.date().isoformat()


def _journal(data, expenses):
    """Amounts are whole ₮, gross of any separately reviewed receipt tax."""
    journal = []

    def add(kind, row, debit, credit, target=None):
        journal.append(dict(date=_day(row['date']), kind=kind, id=target or row['id'],
                            debit=debit, credit=credit, amount=row['amount'],
                            method=row.get('method', '')))

    for row in data.get('invoices', []):
        add('invoice', row, 'Accounts receivable', 'Gross sales')
    for row in data.get('payments', []):
        add('payment', row, row['method'], 'Accounts receivable')
    for row in expenses:
        add('expense', row, 'Expense · ' + row['category'], 'Accounts payable')
        for payment in row['settlements']:
            add('settlement', payment, 'Accounts payable', payment['method'], row['id'])
    return sorted(journal, key=lambda item: item['date'], reverse=True)


def _label(value, limit, optional=False):
    value = h.text(value, optional).strip()
    h.check(len(value) <= limit and not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', value),
            f'Enter up to {limit} characters on one line.')
    return value


def _movements(journal):
    """Host-local, whole-MNT tender flows, independent of unpaid accruals."""
    days = {}
    for item in journal:
        if item['kind'] not in ('payment', 'settlement'):
            continue
        day = days.setdefault(item['date'], {})
        row = day.setdefault(item['method'], dict(received=0, spent=0, entries=0))
        row['received' if item['kind'] == 'payment' else 'spent'] += item['amount']
        row['entries'] += 1
    return days


def _checks(db, branch, movements):
    # Keep reconciliation snapshots separate from the POS event stream so
    # existing installations can still read expenses and receipt history.
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='finance_counts'").fetchone():
        return []
    rows = db.execute("""SELECT id,day,at,actor,data FROM finance_counts
                         WHERE branch=? ORDER BY day DESC, id DESC""", (branch,))
    checks = []
    for ident, day, at, actor, raw in rows:
        item = json.loads(raw)
        checks.append(dict(item, id=ident, date=day, at=at, actor=actor,
                           changed=item['movements'] != movements.get(day, {})))
    return checks


def _reconcile(db, branch, user, body, today, data, expenses):
    """Record a count, never an adjusting entry or a lock on future work."""
    day = body['date']
    h.date(day, day=True)
    h.check(day <= today, 'Select today or an earlier day.')
    current = _movements(_journal(data, expenses.values())).get(day, {})
    h.check(body.get('movements') == current, 'Payments changed. Refresh and check this day again.', 409)
    opening = h.number(body['opening'], 0, h.MAX_MONEY)
    actual = body['actual']
    h.check(isinstance(actual, dict) and set(actual) == set(METHODS), 'Enter a count for every method.')
    difference = {}
    for method in METHODS:
        cash = method == 'Cash'
        value = h.number(actual[method], 0 if cash else -h.MAX_MONEY, h.MAX_MONEY)
        row = current.get(method, {})
        expected = (opening if cash else 0) + row.get('received', 0) - row.get('spent', 0)
        difference[method] = h.number(value - expected, -(2**53 - 1))
    previous = h.number(body['previous'], 0)
    note = _label(body.get('note', ''), 240, True)
    h.check(note or not any(difference.values()), 'Explain each difference before saving.')
    h.check(note or not previous, 'Add a reason for revising the previous count.')
    db.execute("""CREATE TABLE IF NOT EXISTS finance_counts(
        id INTEGER PRIMARY KEY, branch INTEGER NOT NULL, day TEXT NOT NULL,
        at TEXT NOT NULL, actor TEXT NOT NULL, data TEXT NOT NULL)""")
    last = db.execute('SELECT max(id) FROM finance_counts WHERE branch=? AND day=?', (branch, day)).fetchone()[0]
    h.check(previous == (last or 0), 'Another count was saved. Refresh and review it first.', 409)
    item = dict(movements=current, opening=opening, actual=actual, difference=difference, note=note)
    cur = db.execute("""INSERT INTO finance_counts(branch,day,at,actor,data) VALUES(?,?,?,?,?)""",
                     (branch, day, datetime.now(timezone.utc).isoformat(), user, json.dumps(item)))
    h.audit(db, user, branch, f'Finance · Day close {day} #{cur.lastrowid}')


def _expense(action, body, expenses, today):
    date = body['date']
    h.date(date, day=True)
    h.check(date <= today, 'The transaction date cannot be in the future.')
    amount = h.number(body['amount'], 1, h.MAX_MONEY)
    method = body['method']
    event = dict(date=date, amount=amount, method=method)
    if action == 'settle':
        row = expenses.get(h.number(body['id']))
        h.check(row, 'Unknown payable.', 404)
        h.check(method in METHODS, 'Choose how this bill was paid.')
        h.check(date >= row['date'], 'Settlement cannot predate the expense.')
        h.check(amount <= row['balance'], 'Payment exceeds the amount due.', 409)
        return dict(event, id=row['id'])
    h.check(method in METHODS + ('Payable',), 'Choose a payment method or Payable.')
    due = body.get('due', '')
    if method == 'Payable':
        h.date(due, day=True)
        h.check(due >= date, 'The due date must be on or after the expense date.')
    else:
        h.check(due == '', 'Only unpaid expenses use a due date.')
    return dict(event, due=due, category=_label(body['category'], 64),
                description=_label(body.get('description', ''), 240, True),
                supplier=_label(body.get('supplier', ''), 120, method != 'Payable'))


def _settings(body):
    # Preserve leading zeroes. Merchant credentials and arbitrary hostnames are
    # not accepted here. The separate local adapter owns POS validation.
    settings = {}
    for key, pattern in (('merchantTin', r'(?:[0-9]{11}|[0-9]{14})'),
                         ('branchNo', r'[0-9]{1,3}'), ('districtCode', r'[0-9]{4}'),
                         ('posNo', r'[0-9]{1,12}'), ('classificationCode', r'[0-9]{7}'),
                         ('taxProductCode', r'[0-9]{1,12}')):
        value = h.text(body.get(key, ''), optional=True).strip()
        if value or key not in ('classificationCode', 'taxProductCode'):
            h.check(re.fullmatch(pattern, value), f'Check the {key} digits.')
        settings[key] = value
    for key in ('vatRegistered', 'verified'):
        h.check(type(body.get(key)) is bool, f'Confirm {key}.')
        settings[key] = body[key]
    h.check(not settings['verified'] or settings['classificationCode'],
            'Enter the verified product or service classification code.')
    settings['posPort'] = h.number(body.get('posPort', 7080), 1024, 65535)
    h.check(settings['posPort'] not in (8791,8795), 'Use a dedicated PosAPI port.')
    return settings


def _adapter():
    if __package__:
        from . import ebarimt
    else:
        import ebarimt
    return ebarimt


def _paid(data, invoice, today):
    source = next((r for r in data.get('invoices', []) if r['id'] == invoice), None)
    h.check(source, 'Unknown invoice.', 404)
    payments = [p for p in data.get('payments', []) if p['invoice'] == invoice]
    h.check(_day(source['date']) <= today and all(_day(p['date']) <= today for p in payments)
            and sum(p['amount'] for p in payments) == source['amount'],
            'Fully pay the invoice before preparing its receipt.', 409)
    return source, payments


def _draft(data, settings, settings_version, invoice, tax_type, today):
    source, payments = _paid(data, invoice, today)
    h.check(settings.get('verified'), 'Ask an administrator to verify the merchant and codes.', 409)
    h.check(tax_type in TAX_TYPES, 'Choose a VAT treatment.')
    h.check(tax_type != 'VAT_FREE' or settings['taxProductCode'],
            'A verified exemption code is required.')
    # The local builder receives only amounts, payment types and identifiers.
    # No treatment, patient, staff or free-text reference fields are needed.
    try:
        payload = _adapter().build(settings, dict(id=invoice, amount=source['amount']),
                                   [dict(invoice=invoice, amount=p['amount'], method=p['method'])
                                    for p in payments], tax_type)
    except ValueError as exc:
        raise h.Problem(str(exc)) from None
    h.check(isinstance(payload, dict) and payload.get('totalAmount') == source['amount']
            and 'totalVat' in payload, 'Receipt totals do not match the invoice.')
    return dict(invoice=invoice, settingsVersion=settings_version, taxType=tax_type, payload=payload,
                amount=source['amount'], totalVAT=payload['totalVat'])


def _check_admin(db, who, digest):
    active = db.execute("""SELECT 1 FROM sessions s JOIN accounts a ON s.user=a.user
                           WHERE s.key=? AND s.expires>? AND a.active=1 AND a.user=?
                           AND a.role='admin' AND a.branch=?""",
                        (digest, time.time(), who['user'], who['branch'])).fetchone()
    h.check(active, 'Sign in again to continue.', 401)


def _preflight(db, branch, who, digest, settings, receipt, version, today):
    # Read-only POS checks require no reservation. Revalidate all mutable state
    # after releasing the lock, before making a durable reservation to issue.
    db.commit()
    try:
        _adapter().preflight(settings, receipt['payload'])
    except (ValueError, OSError):
        raise h.Problem('Check the local POS connection, merchant and VAT codes before sending.', 409) from None
    db.execute('BEGIN IMMEDIATE')
    _check_admin(db, who, digest)
    latest = db.execute('SELECT max(version) FROM finance_events WHERE branch=?', (branch,)).fetchone()[0]
    h.check(latest == version, 'Finance changed. Review the receipt before trying again.', 409)
    source, _ = _paid(h.snapshot(db, branch)[1], receipt['invoice'], today)
    h.check(source['amount'] == receipt['amount'], 'The invoice changed. Review it first.', 409)


def _send(db, branch, who, digest, settings, receipt):
    # Persist the send intent before any I/O. A lost reply or process crash
    # MUST NOT return the receipt to the queue, even when the PC restarts.
    db.commit()
    invoice = receipt['invoice']
    try:
        result = _adapter().submit(settings, receipt['payload'])
        h.check(isinstance(result, dict) and isinstance(result.get('id'), str)
                and result['id'].strip() and len(result['id']) <= 128, 'No confirmed receipt.')
        # The adapter verifies the POS confirmation ID before returning. Missing
        # optional print metadata cannot turn a confirmed sale into a retry.
        result = {k: result[k] if isinstance(result.get(k), str) and len(result[k]) <= 8192 else ''
                  for k in ('id', 'qrData', 'lottery', 'date')}
    except (ValueError, OSError, h.Problem):
        # Do not persist raw adapter errors, response bodies or credentials.
        result = None
        status, event = 'unknown', dict(invoice=invoice)
    else:
        status, event = 'issued', dict(invoice=invoice, result=dict(id=result['id'], date=result['date']))
    db.execute('BEGIN IMMEDIATE')
    version, _, _, _, current = _read(db, branch)
    h.check(current[invoice]['status'] == 'sending', 'Check the receipt status in POS.', 409)
    _record(db, branch, version, who['user'], status, event)
    db.commit()
    # The POS result belongs to the clinic even if that session expired.
    db.execute('BEGIN')
    _check_admin(db, who, digest)
    return result


def _post(db, body, who, branch, today, state, data, allow_send, digest):
    version, settings_version, settings, expenses, receipts = state
    h.check(isinstance(body, dict))
    action = body.get('action')
    h.check(isinstance(action, str) and action in ACTIONS
            and set(body) <= ACTIONS[action] | {'action', 'version'}, 'Unknown finance fields.')
    if action == 'settings':
        h.check(who['role'] == 'admin', 'Only administrators can change merchant settings.', 403)
    if action == 'send':
        h.check(allow_send and digest and who['role'] == 'admin', 'Receipt sending is disabled.', 403)
        h.check(body.get('confirm') is True, 'Confirm this receipt before sending.')
    h.check(h.number(body.get('version'), 0) == version,
            'Finance changed. Refresh and review the latest records.', 409)
    if action == 'reconcile':
        return _reconcile(db, branch, who['user'], body, today, data, expenses)
    if action in ('expense', 'settle'):
        event = _expense(action, body, expenses, today)
    elif action == 'settings':
        event = _settings(body)
    else:
        invoice = h.number(body['invoice'])
        current = receipts.get(invoice)
        if action == 'draft':
            h.check(not current or current['status'] == 'cancelled',
                    'A receipt already exists for this invoice.', 409)
            event = _draft(data, settings, settings_version, invoice, body['taxType'], today)
        else:
            h.check(current, 'Unknown receipt.', 404)
            allowed = {'cancel': ('draft', 'queued'), 'queue': ('draft',), 'send': ('queued',)}
            h.check(current['status'] in allowed[action], 'Check the current receipt status.', 409)
            if action != 'cancel':
                source, _ = _paid(data, invoice, today)
                h.check(source['amount'] == current['amount']
                        and settings_version == current['settingsVersion'],
                        'The invoice or merchant changed. Cancel and prepare a new draft.', 409)
            action = {'cancel': 'cancelled', 'queue': 'queued', 'send': 'sending'}[action]
            event = dict(invoice=invoice)
    if action == 'sending':
        _preflight(db, branch, who, digest, settings, current, version, today)
    _record(db, branch, version, who['user'], action, event)
    if action == 'sending':
        return _send(db, branch, who, digest, settings, current)


def staff(db, method, body, who, branch, *, allow_send=False, digest=None):
    """Called after Hospital checks the session and opens a branch transaction."""
    admin = who['role'] == 'admin'
    h.check(admin or (who['role'] == 'billing' and who['branch'] == branch),
            'This account cannot access Finance.', 403)
    h.check(method in ('GET', 'POST'), 'Unknown finance request.', 405)
    today = datetime.now().date().isoformat()
    revision, data = h.snapshot(db, branch)
    state = _read(db, branch)
    print_receipt = None
    if method == 'POST':
        print_receipt = _post(db, body, who, branch, today, state, data, allow_send, digest)
        if body['action'] == 'send':
            revision, data = h.snapshot(db, branch)
        state = _read(db, branch)
    version, _, settings, expenses, receipts = state
    if not admin:
        for receipt in receipts.values():
            receipt.update(payload=None, result=None)
    journal = _journal(data, expenses.values())
    movements = _movements(journal)
    return dict(version=version, revision=revision, today=today, printReceipt=print_receipt,
                movements=movements, counts=_checks(db, branch, movements),
                settings=settings if admin else None, configured=bool(settings.get('verified')),
                vatRegistered=settings.get('vatRegistered'), allowSend=bool(admin and allow_send and digest),
                expenses=list(reversed(expenses.values())), journal=journal,
                receipts=sorted(receipts.values(), key=lambda r: r['updatedAt'], reverse=True))
