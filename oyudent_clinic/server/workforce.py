"""Validate a single branch's private personnel and calendar-day leave records."""
from collections import defaultdict

if __package__:
    from . import hospital as h
else:
    import hospital as h


ROLES = ('doctor', 'assistant', 'nurse', 'reception', 'billing', 'lab', 'stock', 'admin', 'other')
EMPLOYEE = {'id', 'name', 'role', 'doctorId', 'start', 'end', 'licenseExpiry',
            'payType', 'rate', 'leaveDays'}
LEAVE = {'id', 'employee', 'start', 'end', 'status', 'actor'}


def _day(value):
    day = h.date(value, day=True)
    h.check(1900 <= day.year <= 2100, 'Choose a year from 1900 to 2100.')
    return day


def validate(data, old):
    old = old or {}
    people = h.keyed(data.get('employees', []))
    requests = h.keyed(data.get('leaveRequests', []))
    previous = h.keyed(old.get('leaveRequests', []))
    h.check(h.keyed(old.get('employees', [])).keys() <= people.keys()
            and previous.keys() <= requests.keys(), 'Personnel records cannot be deleted.')
    doctors = h.keyed(data.get('doctors', []), doctors=True)
    linked = set()
    for person in people.values():
        h.check(set(person) == EMPLOYEE)
        name = h.text(person['name'])
        h.check(name == name.strip() and len(name) <= 100 and name.isprintable())
        h.check(person['role'] in ROLES)
        h.check(person['payType'] in ('monthly', 'hourly'))
        h.number(person['rate'], 0, 999999999)
        h.number(person['leaveDays'], 0, 366)
        start = _day(person['start'])
        if person['end'] is not None:
            h.check(_day(person['end']) >= start, 'Check the contract dates.')
        if person['licenseExpiry'] is not None:
            _day(person['licenseExpiry'])
        doctor = person['doctorId']
        if doctor is not None:
            h.check(h.text(doctor) in doctors and doctor not in linked,
                    'Choose an unlinked doctor in this branch.')
            linked.add(doctor)

    active = defaultdict(list)
    approved = defaultdict(int)
    for ident, row in requests.items():
        h.check(set(row) == LEAVE)
        employee = h.number(row['employee'])
        h.check(employee in people, 'Unknown employee.')
        h.text(row['actor'])
        start, end = _day(row['start']), _day(row['end'])
        h.check(start <= end and start.year == end.year, 'Split the request at the end of the year.')
        prior = previous.get(ident)
        if prior is None:
            h.check(row['status'] == 'pending', 'Submit a request before review.', 403)
        elif row != prior:
            h.check(prior['status'] == 'pending' and row['status'] in ('approved', 'rejected')
                    and h.without(row, 'status', 'actor') == h.without(prior, 'status', 'actor'),
                    'Only a pending request can be decided. Its dates and employee are fixed.', 403)
        if row['status'] == 'rejected':
            continue
        h.check(row['status'] in ('pending', 'approved'))
        person = people[employee]
        h.check(row['start'] >= person['start'] and
                (person['end'] is None or row['end'] <= person['end']),
                'Leave must fall within the employment contract.')
        active[employee].append((start, end))
        if row['status'] == 'approved':
            key = employee, start.year
            approved[key] += (end - start).days + 1
            h.check(approved[key] <= person['leaveDays'], 'Insufficient annual leave balance.')
    for intervals in active.values():
        intervals.sort()
        for (_, end), (start, _) in zip(intervals, intervals[1:]):
            h.check(end < start, 'Leave overlaps a pending or approved request.')
