"""Branch-local coordination. No appointments, lab orders or messages are sent."""

from datetime import datetime, timedelta, timezone

if __package__:
    from . import hospital as h
else:
    import hospital as h

KINDS = ('referral', 'recall', 'lab', 'handover')
ACTIVE = ('active', 'waiting', 'done', 'cancelled')
TRANSITIONS = {
    'open': ('open',) + ACTIVE,
    'active': ACTIVE,
    'waiting': ACTIVE,
    'done': ('open',),
    'cancelled': ('open',),
}
ROW = {'id', 'patient', 'dentist', 'kind', 'subject', 'due', 'status', 'history'}
EVENT = {'actor', 'at', 'dentist', 'due', 'status', 'note'}


def _change(previous, row):
    """One event per save. Validate the original identity before reassignment."""
    h.check(isinstance(row, dict) and set(row) == ROW, 'Check the coordination fields.')
    history = row['history']
    old = previous['history'] if previous else []
    if previous:
        h.check(all(row[field] == previous[field] for field in ('id', 'patient', 'kind', 'subject')),
                'The original request is locked.', 403)
    h.check(isinstance(history, list) and history[:len(old)] == old,
            'Saved coordination history is locked.', 403)
    h.check(len(history) == len(old) + 1, 'Record one update at a time.')
    event = history[-1]
    h.check(isinstance(event, dict) and set(event) == EVENT, 'Check the coordination update.')
    return event


def authorize(previous, row, user, role, doctor_id):
    """Call from merge_rows on a changed row before validate, inside its transaction."""
    h.check(role == 'admin' or (role == 'doctor' and doctor_id and
            (previous is None or previous['dentist'] == doctor_id)),
            'Only the assigned doctor or an administrator can update this request.', 403)
    event = _change(previous, row)
    event['actor'] = h.text(user)


def validate(data, old=None):
    """Called with flattened hospital snapshots. Existing history is immutable."""
    previous = h.keyed((old or {}).get('coordination', []))
    rows = h.keyed(data.get('coordination', []))
    h.check(previous.keys() <= rows.keys(), 'Coordination records cannot be removed.', 403)
    if not rows:
        return
    patients = h.keyed(data.get('patients', []))
    doctors = h.keyed(data.get('doctors', []), doctors=True)
    for ident, row in rows.items():
        prior = previous.get(ident)
        # Validate references even if the branch roster, rather than this
        # request, was the subject of the transaction.
        h.check(h.number(row.get('patient')) in patients, 'Unknown patient.')
        h.check(h.text(row.get('dentist')) in doctors, 'Unknown doctor.')
        if prior == row:
            continue
        event = _change(prior, row)
        h.check(row['kind'] in KINDS and len(h.text(row['subject'])) <= 140,
                'Choose a request type and a subject of up to 140 characters.')
        allowed = TRANSITIONS[prior['status']] if prior else ('open',)
        h.check(row['status'] in allowed, 'Check the coordination status change.')
        h.check(1900 <= h.date(row['due'], day=True).year <= 2100, 'Check the due date.')
        h.check(all(event[key] == row[key] for key in ('status', 'dentist', 'due')),
                'The update must match the current status, owner and date.')
        h.check(len(h.text(event['note'])) <= 800 and len(h.text(event['actor'])) <= 64,
                'Check the update note and author.')
        stamp = h.date(event['at'])
        h.check(event['at'].endswith('Z') and stamp <= datetime.now(timezone.utc) + timedelta(minutes=5) and
                (prior is None or stamp >= h.date(prior['history'][-1]['at'])),
                'Coordination updates require a chronological UTC timestamp.')
