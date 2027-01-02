"""Append-only branch HR records. The caller owns the Hospital transaction.

The clinic retains master employee records, leave and doctor clock data.
Pay runs snapshot their inputs. A payment confirmation never moves funds.
"""
from datetime import date, datetime, timedelta, timezone
from collections import defaultdict
import calendar
import json
import re

if __package__:
    from . import hospital as h
else:
    import hospital as h

SCHEMA = """CREATE TABLE IF NOT EXISTS hr_events(
    branch INTEGER NOT NULL, version INTEGER NOT NULL, at TEXT NOT NULL,
    actor TEXT NOT NULL, action TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY(branch, version))"""
PROFILE = {'phone':48, 'email':160, 'department':100, 'title':100, 'contract':160}
ACTIONS = {
    'profile': {'employee','stage',*PROFILE},
    'clock': {'id','employee','inAt','outAt','overtime','reason'},
    'draft': {'employee','month','minutes','overtime','standard','premium',
              'bonus','advance','deductions','note'},
    'approve': {'id','reference'}, 'cancel': {'id','reference'}, 'paid': {'id','reference'}
}
NEXT = {'approve':'approved', 'cancel':'cancelled', 'paid':'paid'}
BLOCKERS = {
    'contract': 'Employee, contract or pay rate changed. Cancel and prepare a new draft.',
    'open': 'Close open shifts and review attendance before proceeding.',
    'overlap': 'Resolve overlapping doctor and employee attendance before proceeding.',
    'changed': 'Attendance or approved leave changed. Cancel and prepare a new draft.',
}


def _text(value, limit=240, needed=False):
    value = h.text(value, optional=not needed).strip()
    h.check(len(value) <= limit and value.isprintable(), 'Check the text length and characters.')
    return value


def _read(db, branch):
    version = 0
    profiles, shifts, runs = {}, {}, {}
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='hr_events'").fetchone():
        rows = db.execute("""SELECT version,at,actor,action,data FROM hr_events
                            WHERE branch=? ORDER BY version""", (branch,))
        for version, at, actor, action, raw in rows:
            item = json.loads(raw)
            if action == 'profile':
                profiles[item['employee']] = dict(item, at=at, actor=actor)
            elif action == 'clock':
                row = shifts.setdefault(item['id'], {'history': []})
                row['history'].append(dict(item, at=at, actor=actor))
                row.update(item, at=at, actor=actor)
            else:
                if action == 'draft':
                    runs[item['id']] = dict(item, history=[])
                row = runs[item['id']]
                status = NEXT.get(action, 'draft')
                row['history'].append(dict(status=status, at=at, actor=actor, reference=item.get('reference', '')))
                row.update(status=status, at=at, actor=actor)
    return version, profiles, shifts, runs


def _profile(body, person):
    stage = body.get('stage')
    h.check(stage in ('onboarding','active','offboarding','departed'), 'Check the employment stage.')
    details = {k:_text(body.get(k, ''), n) for k,n in PROFILE.items()}
    if details['email']:
        h.check(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', details['email']), 'Check the email address.')
    return dict(details, employee=person['id'], stage=stage)


def _minute(value, now):
    h.check(isinstance(value, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}', value),
            'Use local time to the nearest minute.')
    stamp = h.date(value + ':00')
    h.check(stamp <= now, 'Attendance times cannot be in the future.')
    return stamp


def _clock(body, person, shifts, version, now):
    employee = person['id']
    prior = None
    if body.get('id') is not None:
        prior = shifts.get(h.number(body['id']))
        h.check(prior and prior['employee'] == employee, 'Unknown attendance record.', 404)
    # A new doctor link must not strand this employee's previous open shifts.
    h.check(prior or not person['doctorId'], 'Use the linked doctor attendance register.', 409)
    start = _minute(body.get('inAt'), now)
    end = None if body.get('outAt') is None else _minute(body['outAt'], now)
    duration = 0 if end is None else (end-start) // timedelta(minutes=1)
    h.check(end is None or 0 < duration <= 1440, 'Clock out after clock-in within 24 hours.')
    last = end - timedelta(minutes=1) if end else start
    h.check(person['start'] <= start.date().isoformat() and
            (not person['end'] or last.date().isoformat() <= person['end']),
            'Attendance must fall within the employment contract.')
    overtime = h.number(body.get('overtime', 0), 0, duration)
    start_text, end_text = body['inAt'], body.get('outAt')
    if prior:
        h.check(not prior['outAt'] or end, 'A completed shift cannot be reopened.')
        h.check((start_text,end_text,overtime) != (prior['inAt'],prior['outAt'],prior['overtime']),
                'Change the shift before saving.')
    reason = _text(body.get('reason',''))
    if prior and (prior['outAt'] or prior['inAt'] != start_text):
        h.check(reason, 'Enter the reason for correcting attendance.')
    for row in shifts.values():
        if row['employee'] == employee and row is not prior:
            h.check((row['outAt'] and row['outAt'] <= start_text) or
                    (end_text and end_text <= row['inAt']), 'Attendance for this employee overlaps.', 409)
    return dict(id=prior['id'] if prior else version+1, employee=employee, inAt=start_text,
                outAt=end_text, overtime=overtime, reason=reason)


def _month(month, person, today):
    h.check(isinstance(month,str) and re.fullmatch(r'[0-9]{4}-(?:0[1-9]|1[0-2])',month),
            'Choose a payroll month.')
    h.check(person['start'][:7] <= month <= today.isoformat()[:7] and
            (not person['end'] or month <= person['end'][:7]), 'Choose a month within the contract up to today.')
    first = date.fromisoformat(month + '-01')
    last = first.replace(day=calendar.monthrange(first.year, first.month)[1])
    first = max(first, date.fromisoformat(person['start']))
    if person['end']:
        last = min(last, date.fromisoformat(person['end']))
    return datetime.combine(first, datetime.min.time()), datetime.combine(last + timedelta(days=1), datetime.min.time())


def _basis(data, person, shifts, start, end):
    """Only changes to this employee's payroll inputs invalidate a pending draft."""
    employee, clinician = person['id'], person['doctorId']
    records = [(row,'staff') for row in shifts.values() if row['employee'] == employee]
    if clinician:
        records.extend((r,'doctor') for r in data.get('attendance',[]) if r['dentist'] == clinician)
    intervals = []
    for row, source in records:
        a = datetime.fromisoformat(row['inAt'])
        b = datetime.fromisoformat(row['outAt']) if row['outAt'] else None
        if a >= end or (b and b <= start):
            continue
        intervals.append(dict(id=row['id'],source=source,inAt=row['inAt'],outAt=row['outAt'],
                              overtime=row.get('overtime',0),changes=len(row['history'])))
    leave = [r['id'] for r in data.get('leaveRequests',[])
             if r['employee'] == employee and r['status'] == 'approved'
             and r['start'] < end.date().isoformat() and r['end'] >= start.date().isoformat()]
    return dict(start=person['start'],end=person['end'],doctorId=clinician,
                intervals=sorted(intervals,key=lambda i: (i['inAt'],i['id'])),approvedLeave=sorted(leave))


def _rounded(numerator, denominator):
    return (numerator + denominator // 2) // denominator


def _draft(body, person, shifts, runs, version, data, today):
    employee, month = person['id'], body.get('month')
    start, end = _month(month, person, today)
    h.check(not any(r['employee']==employee and r['month']==month and r['status']!='cancelled'
                    for r in runs.values()), 'A pay run already exists for this employee and month.', 409)
    minutes = h.number(body.get('minutes'), 0, 44640)
    overtime = h.number(body.get('overtime',0), 0, 44640)
    h.check(minutes + overtime <= (end-start).days * 1440,
            'Hours exceed the days on contract in this month.')
    standard = h.number(body.get('standard',160), 1, 744)
    premium = h.number(body.get('premium',100), 100, 500)
    bonus, advance, deductions = [h.number(body.get(key,0),0,h.MAX_MONEY)
                                  for key in ('bonus','advance','deductions')]
    divisor = 60 * (standard if person['payType']=='monthly' else 1)
    base = _rounded(person['rate'] * minutes, divisor)
    overtime_pay = _rounded(person['rate'] * overtime * premium, divisor * 100)
    gross = base + overtime_pay + bonus
    h.check(0 < gross <= h.MAX_MONEY, 'Check the rate and pay amount.')
    net = gross - advance - deductions
    h.check(net >= 0, 'Deductions and advances exceed gross pay.')
    basis = _basis(data, person, shifts, start, end)
    return dict(id=version+1,employee=employee,month=month,name=person['name'],
                payType=person['payType'],rate=person['rate'],minutes=minutes,overtime=overtime,
                standard=standard,premium=premium,bonus=bonus,advance=advance,
                deductions=deductions,note=_text(body.get('note','')),base=base,
                overtimePay=overtime_pay,gross=gross,net=net,basis=basis)


def _blocker(row, people, shifts, data, today):
    """Check both transitions against the same live inputs as the original draft."""
    person = people.get(row['employee'])
    if (not person or any(person[k] != row[k] for k in ('name','payType','rate')) or
            any(person[k] != row['basis'][k] for k in ('start','end','doctorId')) or
            row['month'] > today.isoformat()[:7]):
        return 'contract'
    start, end = _month(row['month'], person, today)
    basis = _basis(data, person, shifts, start, end)
    periods = basis['intervals']
    if any(not item['outAt'] for item in periods):
        return 'open'
    if any(left['outAt'][:16] > right['inAt'][:16] for left,right in zip(periods, periods[1:])):
        return 'overlap'
    if row['basis'] != basis:
        return 'changed'
    return None


def _booking_conflicts(data, people):
    """Surface clinic-local times, without patient identities or treatment details."""
    requests = defaultdict(list)
    for item in data.get('leaveRequests', []):
        doctor = people[item['employee']]['doctorId']
        if doctor and item['status'] != 'rejected':
            requests[doctor].append(item)
    conflicts = defaultdict(list)
    for v in data.get('visits', []):
        if (v['dentist'] not in requests or v['stage'] not in ('booked', 'arrived')
                or v.get('missed')):
            continue
        when = h.visit_time(v['start']).astimezone().replace(tzinfo=None)
        last = when + timedelta(minutes=v['minutes']) - timedelta(microseconds=1)
        for item in requests[v['dentist']]:
            if item['start'] <= last.date().isoformat() and when.date().isoformat() <= item['end']:
                conflicts[item['id']].append(when.isoformat(timespec='minutes'))
    return {key: sorted(times) for key, times in conflicts.items()}


def _decision(body, people, shifts, runs, data, today):
    action = body['action']
    row = runs.get(h.number(body.get('id')))
    h.check(row, 'Unknown pay run.', 404)
    expected = {'approve': ('draft',), 'paid': ('approved',), 'cancel': ('draft','approved')}
    h.check(row['status'] in expected[action], 'Review the current payroll status.', 409)
    if action in ('approve', 'paid'):
        issue = _blocker(row, people, shifts, data, today)
        if issue:
            raise h.Problem(BLOCKERS[issue], 409)
    reference = _text(body.get('reference',''), needed=action=='paid')
    return dict(id=row['id'],reference=reference)


def staff(db, method, body, who, branch):
    h.check(who['role'] == 'admin', 'Administrator access required for HR.', 403)
    h.check(method in ('GET','POST'), 'Unknown HR request.', 405)
    revision, data = h.snapshot(db, branch)
    now = datetime.now()
    today = now.date()
    version, profiles, shifts, runs = _read(db, branch)
    people = h.keyed(data.get('employees', []))
    if method == 'POST':
        h.check(isinstance(body, dict))
        action = h.text(body.get('action'))
        h.check(action in ACTIONS and set(body) <= ACTIONS[action] | {'action', 'revision', 'version'},
                'Unknown HR fields.')
        h.check(h.number(body.get('revision')) == revision and h.number(body.get('version'), 0) == version,
                'HR or clinic records have changed. Refresh before saving.', 409)
        if action in NEXT:
            event = _decision(body, people, shifts, runs, data, today)
        else:
            person = people.get(h.number(body.get('employee')))
            h.check(person, 'Unknown employee in this branch.', 404)
            if action == 'profile':
                event = _profile(body, person)
            elif action == 'clock':
                event = _clock(body, person, shifts, version, now)
            else:
                event = _draft(body, person, shifts, runs, version, data, today)
        db.execute(SCHEMA)
        db.execute("""INSERT INTO hr_events VALUES(?,?,?,?,?,?)""",
                   (branch, version+1, datetime.now(timezone.utc).isoformat().replace('+00:00','Z'),
                    who['user'], action, json.dumps(event, allow_nan=False)))
        # Keep names, contact information and compensation out of the general activity log.
        h.audit(db, who['user'], branch, f'HR · {action} #{event.get("id", event.get("employee"))}')
        version, profiles, shifts, runs = _read(db, branch)
    blocked = {}
    for run in runs.values():
        if run['status'] in ('draft', 'approved'):
            issue = _blocker(run, people, shifts, data, today)
            if issue:
                blocked[run['id']] = issue
    return dict(revision=revision, version=version, today=today.isoformat(),
                payrollBlocks=blocked, bookingConflicts=_booking_conflicts(data, people),
                employees=data.get('employees', []), leaveRequests=data.get('leaveRequests', []),
                attendance=data.get('attendance', []), staffing=data.get('staffing', []),
                profiles=list(profiles.values()),
                timesheets=sorted(shifts.values(), key=lambda r: r['inAt'], reverse=True),
                runs=list(reversed(runs.values())))
