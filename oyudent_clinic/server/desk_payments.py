"""Reception checkout. Only server-built rows reach the existing clinical cash ledger."""
from collections import defaultdict
from datetime import datetime, timezone, timedelta
import json

if __package__:
    from . import hospital as h
else:
    import hospital as h

METHODS = ('Cash', 'Card', 'Bank transfer', 'QPay', 'Other')
ACTIONS = {
    'pay': {'invoice', 'amount', 'method', 'reference'},
    'link': {'visit', 'invoice'},
    'issue': {'visit', 'amount'},
    'waive': {'visit'},
}


def _check(who, branch):
    h.check(who['role'] == 'admin' or (who['role'] == 'reception' and who['branch'] == branch),
            'Reception or administrator access required.', 403)


def _exists(db, name):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone()


def _local(value):
    stamp = h.date(value)
    return stamp.astimezone().replace(tzinfo=None) if stamp.tzinfo else stamp


def _day(value):
    return _local(value).date().isoformat()


def _links(db, branch):
    if not _exists(db, 'desk_checkouts'):
        return {}
    return dict(db.execute('SELECT visit,invoice FROM desk_checkouts WHERE branch=?', (branch,)))


def _methods(db, branch):
    if not _exists(db, 'desk_tenders'):
        return {}
    return dict(db.execute('SELECT payment,method FROM desk_tenders WHERE branch=?', (branch,)))


def _receipt_status(db, branch):
    result = {}
    if _exists(db, 'finance_events'):
        for action, raw in db.execute("""SELECT action,data FROM finance_events WHERE branch=?
                AND action NOT IN ('settings','expense','settle') ORDER BY version""", (branch,)):
            result[json.loads(raw)['invoice']] = action
    return result


def _remaining(data):
    amounts = {row['id']: row['amount'] for row in data.get('invoices', [])}
    for payment in data.get('payments', []):
        amounts[payment['invoice']] -= payment['amount']
    return amounts


def _balances(db, branch, revision, data):
    remaining = _remaining(data)
    balances = defaultdict(int)
    for invoice in data.get('invoices', []):
        balances[invoice['patient']] += remaining[invoice['id']]
    visits = {}
    for visit, invoice in _links(db, branch).items():
        balance = remaining.get(invoice, 0)
        visits[visit] = dict(invoice=invoice, balance=balance,
                             status='waived' if invoice is None else 'due' if balance else 'paid')
    return dict(revision=revision, branch=branch, balances=dict(balances), visits=visits)


def balances(db, who, branch):
    _check(who, branch)
    return _balances(db, branch, *h.snapshot(db, branch))


def _charges(data):
    # Never guess a charge from an ambiguous service name. Chart entries take precedence.
    recorded, prices = defaultdict(int), defaultdict(list)
    for entry in data['entries']:
        if entry.get('visitId'):
            recorded[entry['visitId']] += entry['price']
    for service in data['catalog']:
        prices[service['name']].append(service['price'])
    result = {}
    for visit in data['visits']:
        if visit['stage'] != 'finished':
            continue
        ident, matches = visit['id'], prices[visit['service']]
        if ident in recorded:
            result[ident] = dict(amount=recorded[ident], basis='recorded')
        elif len(matches) == 1:
            result[ident] = dict(amount=matches[0], basis='catalog')
        else:
            result[ident] = dict(amount=None, basis='review')
    return result


def _debit_date(invoice, balance):
    paid = invoice['amount'] - balance
    for item in invoice['installments']:
        paid -= item['amount']
        if paid < 0:
            return _day(item['due'])
    return None


def _state(db, branch, rev, data, today):
    state = _balances(db, branch, rev, data)
    assigned = {row['invoice']: ident for ident, row in state['visits'].items() if row['invoice']}
    statuses, remaining = _receipt_status(db, branch), _remaining(data)
    invoices = []
    for row in data.get('invoices', []):
        ident = row['id']
        balance = remaining[ident]
        invoices.append(dict(id=ident, patient=row['patient'], dentist=row['dentist'],
                             visit=assigned.get(ident), day=_day(row['date']), amount=row['amount'],
                             due=_debit_date(row, balance), balance=balance,
                             receipt=statuses.get(ident)))
    tender = _methods(db, branch)
    payments = [dict(id=p['id'], date=_local(p['date']).isoformat(timespec='minutes'),
                     amount=p['amount'], invoice=p['invoice'], method=tender.get(p['id'], p['method']))
                for p in data.get('payments', [])]
    state.update(today=today, invoices=invoices, payments=payments, charges=_charges(data))
    return state


def _post(db, body, who, branch, revision, data, now):
    action = body.get('action')
    h.check(isinstance(action, str) and action in ACTIONS and
            set(body) == ACTIONS[action] | {'action', 'revision', 'branch', 'patient', 'confirm'},
            'Check the checkout fields.')
    h.check(body['confirm'] is True, 'Confirm the details first.')
    h.check(h.number(body['revision']) == revision and h.number(body['branch']) == branch,
            'Records changed. Refresh and review the payment.', 409)
    patient, actor = h.number(body['patient']), who['user']
    invoices = h.keyed(data.get('invoices', []))
    stamp = now.astimezone(timezone.utc).isoformat(timespec='milliseconds')
    day = now.date().isoformat()
    updated = data.copy()
    result = dict(action=action)
    if action in ('link', 'pay'):
        ident = h.number(body['invoice'])
        invoice = invoices.get(ident)
        h.check(invoice and invoice['patient'] == patient, 'Choose this patient’s invoice.', 409)
        h.check(_day(invoice['date']) <= day, 'This invoice is dated in the future.', 409)
    if action == 'pay':
        amount = h.number(body['amount'], 1, h.MAX_MONEY)
        h.check(amount <= _remaining(data)[ident], 'Payment exceeds the remaining balance.', 409)
        method = body['method']
        h.check(method in METHODS[:-1], 'Choose a payment method.')
        reference = h.text(body['reference'], optional=True).strip()
        h.check(len(reference) <= 64 and (not reference or reference.isprintable()),
                'Use a short payment reference.')
        h.check(method not in ('QPay', 'Bank transfer') or reference, 'Enter the verified transaction reference.')
        rows = data.get('payments', [])
        payment = max((p['id'] for p in rows), default=0) + 1
        db.execute("""CREATE TABLE IF NOT EXISTS desk_tenders(
            branch INTEGER, payment INTEGER, method TEXT, reference TEXT,
            PRIMARY KEY(branch,payment), UNIQUE(branch,method,reference))""")
        channel = 'Bank transfer' if method == 'QPay' else method
        if reference:
            same = {method} if method != 'QPay' else {'QPay', 'Bank transfer'}
            h.check(not any(p['method'] in same and p['reference'].strip().casefold() == reference.casefold()
                            for p in rows), 'This reference is already recorded. Review the invoice.', 409)
        db.execute('INSERT INTO desk_tenders VALUES(?,?,?,?)',
                   (branch, payment, method, reference.casefold() or None))
        row = dict(id=payment, patient=patient, dentist=invoice['dentist'], invoice=ident, actor=actor,
                   date=stamp, amount=amount, method=channel, reference=reference)
        updated['payments'] = rows + [row]
        result.update(invoice=ident, payment=payment)
        event = f'Recorded {method} payment #{payment} for invoice #{ident}'
    else:
        visit = h.keyed(data['visits']).get(h.number(body['visit']))
        h.check(visit and visit['stage'] == 'finished' and visit['patient'] == patient,
                'Select a completed visit for this patient.', 409)
        h.check(_day(visit['start']) <= day, 'This visit is dated in the future.', 409)
        visit_id = visit['id']
        links = _links(db, branch)
        h.check(visit_id not in links, 'Visit already checked out. Refresh to review.', 409)
        if action == 'link':
            h.check(invoice['dentist'] == visit['dentist'] and ident not in links.values(),
                    'Choose an unlinked invoice for this doctor and patient.', 409)
        else:
            price = _charges(data)[visit_id]['amount']
            h.check(price is not None and price <= h.MAX_MONEY,
                    'Ask Finance to check the price and create an invoice.', 409)
            assigned = set(links.values())
            h.check(not any(row['id'] not in assigned and row['patient'] == patient and
                            row['dentist'] == visit['dentist'] and _day(row['date']) == _day(visit['start'])
                            for row in invoices.values()), 'Check the existing invoice for this visit first.', 409)
            if action == 'issue':
                h.check(h.number(body['amount'], 1, h.MAX_MONEY) == price,
                        'The charge has changed. Refresh before billing.', 409)
                ident = max(invoices, default=0) + 1
                invoice = dict(id=ident, patient=patient, dentist=visit['dentist'], actor=actor, date=stamp,
                               description=visit['service'], amount=price, due=day, lines=[],
                               installments=[dict(due=day, amount=price)])
                updated['invoices'] = [*invoices.values(), invoice]
            else:
                h.check(price == 0, 'Only a recorded zero charge can be closed without an invoice.', 409)
                ident = None
        db.execute("""CREATE TABLE IF NOT EXISTS desk_checkouts(
            branch INTEGER, visit INTEGER, invoice INTEGER, actor TEXT, at TEXT,
            PRIMARY KEY(branch,visit), UNIQUE(branch,invoice))""")
        db.execute('INSERT INTO desk_checkouts VALUES(?,?,?,?,?)', (branch, visit_id, ident, actor, stamp))
        result.update(visit=visit_id, invoice=ident)
        event = f'Checkout · visit #{visit_id}' + (f' · {action} invoice #{ident}' if ident else ' · zero charge')
    # Hospital holds BEGIN IMMEDIATE. Never grant this account general billing or /save rights.
    h.validate(updated, data)
    db.execute('UPDATE branches SET data=? WHERE id=?',
               (json.dumps({k: v for k, v in updated.items() if k not in h.SHARED}), branch))
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    h.audit(db, actor, branch, event)
    return result


def _payments(db, branch, data, start, end):
    by_method = dict.fromkeys(METHODS, 0)
    channels, statuses = _methods(db, branch), _receipt_status(db, branch)
    collected, invoiced = defaultdict(int), defaultdict(int)
    outstanding, settlement_day = _remaining(data), {}
    for p in data.get('payments', []):
        day, ident = _day(p['date']), p['invoice']
        settlement_day[ident] = max(day, settlement_day.get(ident, ''))
        if start <= day <= end:
            by_method[channels.get(p['id'], p['method'])] += p['amount']
            collected[p['dentist']] += p['amount']
    paid = [ident for ident, day in settlement_day.items() if start <= day <= end and not outstanding[ident]]
    for row in data.get('invoices', []):
        if start <= _day(row['date']) <= end:
            invoiced[row['dentist']] += row['amount']
    return (dict(methods=by_method, collected=sum(by_method.values()), invoiced=sum(invoiced.values()),
                 outstanding=sum(outstanding.values()), openInvoices=sum(x > 0 for x in outstanding.values()),
                 paid=len(paid), issued=sum(statuses.get(i) == 'issued' for i in paid)), collected, invoiced)


def _readiness(db, branch, data, ids):
    reviewed = {r['visit'] for r in data.get('tailan', [])} & ids
    drafts = set()
    if _exists(db, 'dental_sources'):
        drafts = {x[0] for x in db.execute('SELECT DISTINCT visit FROM dental_sources WHERE branch=?', (branch,))}
    waiting = (ids - reviewed) & drafts
    return dict(reviewed=len(reviewed), drafts=len(waiting), missing=len(ids - reviewed - waiting))


def _flow(db, branch):
    if __package__:
        from . import desk_flow
    else:
        import desk_flow
    return desk_flow.summary(db, branch)


def summary(db, branch, data, day):
    finished = {v['id'] for v in data['visits'] if v['stage'] == 'finished' and _day(v['start']) == day}
    funds, _, _ = _payments(db, branch, data, day, day)
    return dict(funds=funds, records=_readiness(db, branch, data, finished),
                followup=_flow(db, branch), unchecked=len(finished - _links(db, branch).keys()))


def _merge(intervals):
    merged = []
    for start, end in sorted(intervals):
        if end <= start:
            continue
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(end, merged[-1][1])
        else:
            merged.append([start, end])
    return merged


def _chairs(data, start, end, visits):
    # Shared chairs count overlapping shifts and actual treatment intervals only once.
    rooms = {d['id']: d['room'].strip() for d in data['doctors']}
    windows, actual = defaultdict(list), defaultdict(list)
    for row in data.get('staffing', []):
        room = rooms.get(row['dentist'])
        if room and start <= row['day'] <= end and row['shift']:
            midnight = h.date(row['day'])
            lo, hi = row['shift']
            gap = row.get('leave')
            spans = [(lo, min(hi, gap[0])), (max(lo, gap[1]), hi)] if gap else [(lo, hi)]
            windows[room].extend((midnight + timedelta(minutes=a), midnight + timedelta(minutes=b))
                                 for a, b in spans)
    for v in visits:
        room = rooms.get(v['dentist'])
        if room and v['stage'] == 'finished' and v.get('startedAt') and v.get('endedAt'):
            actual[room].append((_local(v['startedAt']), _local(v['endedAt'])))
    rows = []
    for room in sorted(set(rooms.values()) - {''}):
        shifts = _merge(windows[room])
        work = _merge(actual[room])
        minutes = sum((b - a).total_seconds() for a, b in shifts)
        used = sum((min(b, y) - max(a, x)).total_seconds() for a, b in shifts for x, y in work
                   if x < b and y > a)
        rows.append(dict(room=room, available=round(minutes / 60), used=round(used / 60)))
    return rows


def _report(db, branch, data, start, end):
    if __package__:
        from . import desk_public
    else:
        import desk_public
    span = (h.date(end, True) - h.date(start, True)).days
    h.check(0 <= span < 366, 'Select a period of 1–366 days.')
    funds, collected, billed = _payments(db, branch, data, start, end)
    visits = [v for v in data['visits'] if start <= _day(v['start']) <= end]
    doctors = {d['id']: dict(name=d['name'], collected=collected[d['id']], invoiced=billed[d['id']],
                              finished=0, missed=0, cancelled=0) for d in data['doctors']}
    services = defaultdict(lambda: dict(finished=0, missed=0, cancelled=0))
    finished = set()
    for v in visits:
        stage = 'missed' if v.get('missed') else v['stage']
        if stage in ('missed', 'finished', 'cancelled'):
            doctors[v['dentist']][stage] += 1
            services[v['service']][stage] += 1
            if stage == 'finished':
                finished.add(v['id'])
    return dict(start=start, end=end, funds=funds, doctors=list(doctors.values()),
                services=[dict(name=k, **v) for k, v in sorted(services.items())],
                chairs=_chairs(data, start, end, visits),
                records=_readiness(db, branch, data, finished), feedback=desk_public.feedback(db, branch, start, end))


def staff(db, method, body, who, branch):
    _check(who, branch)
    h.check(method in ('GET', 'POST'), 'Unsupported checkout request.', 405)
    now = datetime.now()
    revision, data = h.snapshot(db, branch)
    result = None
    if method == 'POST':
        h.check(isinstance(body, dict))
        if body.get('action') == 'report':
            h.check(set(body) == {'action', 'start', 'end', 'branch'} and h.number(body['branch']) == branch)
            return dict(branch=branch, revision=revision, report=_report(db, branch, data, body['start'], body['end']))
        result = _post(db, body, who, branch, revision, data, now)
        revision, data = h.snapshot(db, branch)
    return dict(_state(db, branch, revision, data, now.date().isoformat()), saved=result)
