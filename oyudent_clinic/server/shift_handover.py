"""Internal reception handovers. Hospital owns the transaction and session."""
from datetime import datetime, timedelta
import json

if __package__:
    from . import hospital as h, desk_payments
else:
    import hospital as h
    import desk_payments


HISTORY_LIMIT = 12
SCHEMA = """CREATE TABLE IF NOT EXISTS shift_handovers(
    branch INTEGER NOT NULL, id INTEGER NOT NULL, sequence INTEGER NOT NULL,
    at TEXT NOT NULL, actor TEXT NOT NULL, day TEXT NOT NULL,
    note TEXT NOT NULL, visits TEXT NOT NULL, ackBy TEXT, ackAt TEXT, summary TEXT,
    PRIMARY KEY(branch, id), UNIQUE(branch, sequence))"""


def _visits(clinic, today):
    """Only the appointment fields needed at the desk, in host-local time."""
    result = []
    tomorrow = today + timedelta(days=1)
    for visit in clinic['visits']:
        start = h.date(visit['start'])
        if start.tzinfo is not None:
            start = start.astimezone().replace(tzinfo=None)
        if start.date() not in (today, tomorrow):
            continue
        status = visit['stage']
        if visit.get('missed'):
            status = 'missed'
        elif status == 'arrived' and visit.get('startedAt') is not None:
            status = 'active'
        result.append(dict(id=visit['id'], patient=visit['patient'], dentist=visit['dentist'],
                           service=visit['service'], minutes=visit['minutes'],
                           start=start.isoformat(timespec='milliseconds'), status=status))
    return sorted(result, key=lambda r: (r['start'], r['id']))


def _has_summary(db):
    return any(row[1] == 'summary' for row in db.execute('PRAGMA table_info(shift_handovers)'))


def _reports(db, branch):
    column = 'summary' if _has_summary(db) else 'NULL AS summary'
    rows = db.execute(f"""SELECT id,at,actor,day,note,visits,ackBy,ackAt,{column}
                         FROM shift_handovers WHERE branch=? ORDER BY id DESC LIMIT ?""",
                      (branch, HISTORY_LIMIT))
    return [dict(row, visits=json.loads(row['visits']), summary=json.loads(row['summary']) if row['summary'] else None)
            for row in rows]


def _desk_note(value):
    note = h.text(value, optional=True).replace('\r\n', '\n')
    h.check(len(note) <= 500 and all(c.isprintable() or c == '\n' for c in note),
            'Use up to 500 characters of desk instructions.')
    return note.strip()


def unread(db, branch):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shift_handovers'").fetchone():
        return 0
    return db.execute("""SELECT count(*) FROM
                         (SELECT ackAt FROM shift_handovers WHERE branch=? ORDER BY id DESC LIMIT ?)
                         WHERE ackAt IS NULL""", (branch, HISTORY_LIMIT)).fetchone()[0]


def staff(db, method, body, who, branch):
    h.check(who['role'] == 'admin' or (who['role'] == 'reception' and who['branch'] == branch),
            'Only reception and administrators can open shift handovers.', 403)
    h.check(method in ('GET', 'POST'), 'Unknown handover request.', 405)
    now = datetime.now()
    day, stamp = now.date().isoformat(), now.isoformat(timespec='milliseconds')
    revision, clinic = h.snapshot(db, branch)
    visits = _visits(clinic, now.date())
    totals = desk_payments.summary(db, branch, clinic, day)
    sequence, reports = 0, []
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shift_handovers'").fetchone():
        sequence = db.execute("SELECT COALESCE(MAX(sequence),0) FROM shift_handovers WHERE branch=?",
                              (branch,)).fetchone()[0]
        reports = _reports(db, branch)

    if method == 'POST':
        h.check(isinstance(body, dict) and body.get('action') in ('send', 'ack'),
                'Choose whether to send or acknowledge a handover.')
        # The clinic revision is shared across branches. Bind the second version
        # to the selected branch even when both have an empty report history.
        h.check(body.get('version') == f'{branch}:{sequence}',
                'The handover or branch changed. Refresh and review the latest report.', 409)
        actor = who['user']
        sequence += 1
        if body['action'] == 'send':
            h.check(set(body) <= {'action', 'revision', 'version', 'day', 'note', 'reviewedTotals'},
                    'Only the desk note can be added to a handover.')
            h.check('reviewedTotals' not in body or body['reviewedTotals'] == totals,
                    'The shift totals changed. Refresh and review the handover.', 409)
            h.check(h.number(body.get('revision')) == revision and body.get('day') == day,
                    'The schedule or day changed. Refresh and review before sending.', 409)
            note = _desk_note(body.get('note', ''))
            last = reports[0] if reports else None
            h.check(not last or (day, note, visits, totals) != (last['day'], last['note'], last['visits'], last['summary']),
                    'The latest report already contains these visits and desk instructions.', 409)
            report_id = last['id'] + 1 if last else 1
            db.execute(SCHEMA)
            if not _has_summary(db):
                db.execute('ALTER TABLE shift_handovers ADD COLUMN summary TEXT')
            db.execute("""INSERT INTO shift_handovers(branch,id,sequence,at,actor,day,note,visits,summary)
                          VALUES(?,?,?,?,?,?,?,?,?)""",
                       (branch, report_id, sequence, stamp, actor, day, note, json.dumps(visits), json.dumps(totals)))
        else:
            h.check(set(body) == {'action', 'id', 'version'}, 'Choose a report to acknowledge.')
            report_id = h.number(body['id'])
            h.check(any(r['id'] == report_id for r in reports), 'Unknown report in this branch.', 404)
            updated = db.execute("""UPDATE shift_handovers SET sequence=?,ackBy=?,ackAt=?
                                    WHERE branch=? AND id=? AND ackAt IS NULL""",
                                 (sequence, actor, stamp, branch, report_id))
            h.check(updated.rowcount == 1, 'This handover has already been acknowledged.', 409)
        h.audit(db, actor, branch, f"Reception handover · {body['action']} #{report_id}")
        reports = _reports(db, branch)

    return dict(today=day, now=stamp, revision=revision, version=f'{branch}:{sequence}',
                visits=visits, reports=reports, summary=totals)
