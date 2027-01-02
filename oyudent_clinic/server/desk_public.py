"""Branch-scoped reception links. No patient or chart fields on the public screen."""
from datetime import datetime, timezone
from hashlib import sha256
import hmac
import json
from pathlib import Path
import re
import secrets
import time

if __package__:
    from . import hospital as h
else:
    import hospital as h


TTL = {'tv': 8 * 3600, 'checkin': 600, 'consent': 1800, 'survey': 24 * 3600}
EXPIRED = 'This link is no longer available. Ask reception for a new one.'
CHANGED = 'The visit changed. Refresh and check the appointment.'
SCHEMA = (
    """CREATE TABLE IF NOT EXISTS desk_links(
        uid TEXT PRIMARY KEY, digest TEXT UNIQUE, branch INTEGER, visit INTEGER, kind TEXT,
        guard TEXT, prompt TEXT, issuer TEXT, expires REAL, failures INTEGER DEFAULT 0,
        UNIQUE(branch,visit,kind))""",
    """CREATE TABLE IF NOT EXISTS desk_replies(
        uid TEXT PRIMARY KEY, branch INTEGER, visit INTEGER, kind TEXT, issuer TEXT, submitted TEXT,
        prompt TEXT, decision TEXT, signedBy TEXT, score INTEGER, note TEXT)""",
    """CREATE INDEX IF NOT EXISTS desk_reply_idx ON desk_replies(branch,kind,visit)""",
    """CREATE TABLE IF NOT EXISTS desk_tickets(
        branch INTEGER, visit INTEGER, day TEXT, ticket TEXT, called REAL DEFAULT 0,
        PRIMARY KEY(branch,visit,day), UNIQUE(branch,day,ticket))"""
)


def _exists(db, table):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()


def feedback(db, branch, start, end):
    """Only counts and mean score by local submission date for business reports."""
    if not _exists(db, 'desk_replies'):
        return {'count': 0, 'average': None}
    count, average = db.execute("""SELECT count(*),round(avg(score),2) FROM desk_replies
        WHERE branch=? AND kind='survey' AND substr(submitted,1,10) BETWEEN ? AND ?""",
        (branch, start, end)).fetchone()
    return dict(count=count, average=average)


def _visit(clinic, ident):
    visit = next((v for v in clinic['visits'] if v['id'] == ident), None)
    h.check(visit, CHANGED, 409)
    return visit


def _phone_key(number):
    # Match the registration search for local, +976 and 00976 phone numbers.
    return re.sub(r'^(?:00)?976(?=[0-9]{8}$)', '', re.sub(r'\D', '', number))


def _phone(clinic, visit):
    patient = next(p for p in clinic['patients'] if p['id'] == visit['patient'])
    return _phone_key(patient['phone'])


def _guard(clinic, visit, token):
    # Bind to these details only. Unrelated changes to the schedule do not break a link.
    values = [visit[k] for k in ('id', 'patient', 'dentist', 'service', 'start', 'minutes')]
    return sha256((token + json.dumps(values + [_phone(clinic, visit)])).encode()).hexdigest()


def _eligible(clinic, visit, kind):
    if kind == 'survey':
        h.check(visit['stage'] == 'finished', 'Complete the visit before requesting a survey.', 409)
    elif kind == 'consent':
        h.check(visit['stage'] in ('arrived', 'booked') and not visit['startedAt'],
                'Only available before treatment begins.', 409)
    else:
        now = datetime.now().astimezone()
        start = h.visit_time(visit['start'])
        h.check(visit['stage'] == 'booked' and start.astimezone().date() == now.date(),
                'Select a booking for today that has not checked in yet.', 409)
        h.check(any(v['stage'] == 'finished' and v['patient'] == visit['patient']
                    and h.visit_time(v['start']) < min(now, start) for v in clinic['visits']),
                'First visit. Please check in at reception.', 409)
        h.check(not any(v['patient'] == visit['patient'] and v['stage'] == 'arrived'
                        for v in clinic['visits']), 'This patient already has an active visit.', 409)


def _ticket(db, branch, visit, day):
    row = db.execute('SELECT ticket,called FROM desk_tickets WHERE branch=? AND visit=? AND day=?',
                     (branch, visit, day)).fetchone()
    if row:
        return row
    for _ in range(20):
        ticket = f'Q-{secrets.randbelow(10000):04}'
        if db.execute('INSERT OR IGNORE INTO desk_tickets(branch,visit,day,ticket) VALUES(?,?,?,?)',
                      (branch, visit, day, ticket)).rowcount:
            return ticket, 0
    raise h.Problem('Tickets unavailable. Ask reception for help.', 503)


def _queue(db, branch, clinic):
    day = datetime.now().date().isoformat()
    rows = []
    waiting = (v for v in clinic['visits'] if v['stage'] == 'arrived' and not v['startedAt']
               and h.visit_time(v['start']).astimezone().date().isoformat() == day)
    for v in sorted(waiting, key=lambda x: h.visit_time(x['checkedInAt'] or x['start'])):
        ticket, called = _ticket(db, branch, v['id'], day)
        rows.append(dict(visit=v['id'], ticket=ticket, called=called > time.time() - 120))
    return rows


def _plain(value, size, required=False):
    s = h.text(value, optional=not required).replace('\r\n', '\n').strip()
    h.check(len(s) <= size and all(c.isprintable() or c == '\n' for c in s), 'Check your text.')
    return s


def staff(db, body, who, branch):
    h.check(who['role'] == 'admin' or (who['role'] == 'reception' and who['branch'] == branch),
            'Only reception or a branch administrator can manage these links.', 403)
    for sql in SCHEMA:
        db.execute(sql)
    db.execute('DELETE FROM desk_links WHERE expires<=?', (time.time(),))
    day = datetime.now().date().isoformat()
    db.execute('DELETE FROM desk_tickets WHERE day<>?', (day,))
    action = body['action']
    user = who['user']
    if action in ('revoke', 'status'):
        uid = h.text(body['uid'])
        if action == 'revoke':
            if db.execute('DELETE FROM desk_links WHERE branch=? AND uid=?', (branch, uid)).rowcount:
                h.audit(db, user, branch, 'Reception link revoked')
        active = db.execute('SELECT 1 FROM desk_links WHERE branch=? AND uid=?', (branch, uid)).fetchone()
        saved = db.execute('SELECT 1 FROM desk_replies WHERE branch=? AND uid=?', (branch, uid)).fetchone()
        return dict(active=bool(active), saved=bool(saved))
    ident = h.number(body.get('visit', 0), 0)
    if action == 'results':
        rows = db.execute("""SELECT visit, kind, issuer, submitted, prompt, decision, signedBy, score, note
            FROM desk_replies WHERE branch=? AND (?=0 OR visit=?) ORDER BY submitted DESC LIMIT 60""",
            (branch, ident, ident))
        links = db.execute("""SELECT uid, visit, kind, expires FROM desk_links
            WHERE branch=? AND (?=0 OR visit=?) ORDER BY expires LIMIT 60""", (branch, ident, ident))
        return dict(items=[dict(r) for r in rows], links=[dict(r) for r in links],
                    surveys=feedback(db, branch, '0001-01-01', day))
    rev, clinic = h.snapshot(db, branch)
    if action in ('tickets', 'call'):
        queue = _queue(db, branch, clinic)
        if action == 'call':
            h.check(any(r['visit'] == ident and r['ticket'] == body['ticket'] for r in queue), CHANGED, 409)
            db.execute("UPDATE desk_tickets SET called=? WHERE branch=? AND day=? AND visit=?",
                       (time.time(), branch, day, ident))
            queue = _queue(db, branch, clinic)
        return dict(queue=queue)
    h.check(action == 'issue' and body.get('kind') in TTL)
    h.check(set(body) <= {'action', 'kind', 'visit', 'revision', 'prompt', 'reviewed'})
    kind = body['kind']
    token, uid = secrets.token_urlsafe(16), secrets.token_urlsafe(12)
    prompt = ''
    guard = day
    if kind == 'tv':
        h.check(ident == 0)
    else:
        h.check(h.number(body['revision']) == rev, CHANGED, 409)
        visit = _visit(clinic, ident)
        _eligible(clinic, visit, kind)
        guard = _guard(clinic, visit, token)
        if kind == 'consent':
            prompt = _plain(body.get('prompt'), 3500, True)
            h.check(len(prompt) >= 15 and body.get('reviewed') is True,
                    'Review the exact wording before sharing this form.')
        if kind == 'survey':
            h.check(not db.execute("""SELECT 1 FROM desk_replies
                WHERE branch=? AND visit=? AND kind='survey'""", (branch, ident)).fetchone(),
                'Feedback has already been submitted for this visit.', 409)
    expires = time.time() + TTL[kind]
    # Reissuing for the same visit and purpose retires the previous capability.
    db.execute("""INSERT OR REPLACE INTO desk_links
        (uid,digest,branch,visit,kind,guard,prompt,issuer,expires) VALUES(?,?,?,?,?,?,?,?,?)""",
        (uid, sha256(token.encode()).hexdigest(), branch, ident, kind, guard, prompt, user, expires))
    h.audit(db, user, branch, f'Issued reception link · {kind} #{ident}')
    return dict(token=token, uid=uid, expires=expires, kind=kind)


def submit(db, body):
    """The only public API. BEGIN IMMEDIATE serializes consumption and appointment changes."""
    token = body.get('token')
    h.check(isinstance(token, str) and re.fullmatch(r'[\w-]{22}', token, re.ASCII)
            and _exists(db, 'desk_links'), EXPIRED, 410)
    row = db.execute('SELECT * FROM desk_links WHERE digest=? AND expires>? AND failures<5',
                     (sha256(token.encode()).hexdigest(), time.time())).fetchone()
    h.check(row, EXPIRED, 410)
    kind, branch, ident = row['kind'], row['branch'], row['visit']
    action = body['action']
    if kind == 'tv':
        h.check(action == 'open' and row['guard'] == datetime.now().date().isoformat(), EXPIRED, 410)
        _, clinic = h.snapshot(db, branch)
        queue = _queue(db, branch, clinic)
        return dict(kind='tv', waiting=[r['ticket'] for r in queue if not r['called']],
                    called=[r['ticket'] for r in queue if r['called']])
    if action == 'open':
        return {'kind': 'verify'}
    h.check(action in ('verify', 'respond'))
    rev, clinic = h.snapshot(db, branch)
    visit = _visit(clinic, ident)
    h.check(hmac.compare_digest(row['guard'], _guard(clinic, visit, token)), EXPIRED, 410)
    phone = h.text(body['phone'])
    h.check(len(phone) <= 32 and re.fullmatch(r'[0-9()+ \-]+', phone))
    if not hmac.compare_digest(_phone_key(phone), _phone(clinic, visit)):
        # Returning a result commits the attempt counter even on verification failure.
        db.execute('UPDATE desk_links SET failures=failures+1 WHERE uid=?', (row['uid'],))
        db.execute('DELETE FROM desk_links WHERE failures>=5')
        return dict(invalid=True)
    _eligible(clinic, visit, kind)
    if action == 'verify':
        return dict(kind=kind, prompt=row['prompt'])
    h.check(body.get('kind') == kind)
    allowed = {'checkin': set(), 'survey': {'score','note'}, 'consent': {'decision','signedBy','prompt'}}
    h.check(set(body) <= {'action','kind','phone','token'} | allowed[kind])
    ticket = decision = signer = score = note = None
    now = datetime.now().astimezone()
    if kind == 'checkin':
        # Use the same validation and revision checks as a manual reception check-in.
        view = h.visible(clinic, 'reception', None)
        _visit(view, ident).update(stage='arrived', checkedInAt=now.astimezone(timezone.utc).isoformat())
        h.save(db, branch, dict(role='reception', user=row['issuer']), dict(revision=rev, clinic=view), None)
        ticket, _ = _ticket(db, branch, ident, now.date().isoformat())
    elif kind == 'consent':
        h.check(body.get('prompt') == row['prompt'] and body.get('decision') in ('accepted', 'declined'))
        decision = body['decision']
        signer = _plain(body.get('signedBy', ''), 120, decision == 'accepted')
        h.check('\n' not in signer)
    else:
        score = h.number(body['score'], 1, 5)
        note = _plain(body.get('note', ''), 500)
    db.execute('INSERT INTO desk_replies VALUES(?,?,?,?,?,?,?,?,?,?,?)',
               (row['uid'], branch, ident, kind, row['issuer'], now.isoformat(timespec='milliseconds'),
                row['prompt'], decision, signer, score, note))
    db.execute('DELETE FROM desk_links WHERE uid=?', (row['uid'],))
    h.audit(db, row['issuer'], branch, f'Patient response via reception link · {kind} #{ident}')
    return dict(saved=True, ticket=ticket)


def page(handler):
    html = Path(__file__).with_suffix('.html').read_bytes()
    handler.send_response(200)
    handler.send_header('Content-Type', 'text/html; charset=utf-8')
    handler.send_header('Cache-Control', 'no-store')
    handler.send_header('X-Content-Type-Options', 'nosniff')
    handler.send_header('Referrer-Policy', 'no-referrer')
    handler.send_header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; "
                        "script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; "
                        "base-uri 'none'; frame-ancestors 'self' http://127.0.0.1:8791")
    handler.send_header('Content-Length', str(len(html)))
    handler.end_headers()
    handler.wfile.write(html)
