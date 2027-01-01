"""Branch-specific doctor requests. The caller owns one SQLite transaction."""
from datetime import datetime, timezone
import hashlib
import json
import re
import secrets
import time

if __package__:
    from . import hospital as h
else:
    import hospital as h

EXPIRES_IN = 72 * 3600
UNAVAILABLE = 'This invitation is unavailable or has expired.'
DUPLICATE = 'A doctor invitation is already pending for this username.'
JOINED = 'This doctor has already joined the directory.'
LOGIN = 'Choose an active doctor login in this branch or a new username.'
DETAILS = 'Check the doctor details.'
PROFILE = ('name', 'specialty', 'room', 'phone', 'email')


def init_requests(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS doctor_requests(
            id INTEGER PRIMARY KEY, branch INTEGER NOT NULL, user TEXT NOT NULL COLLATE NOCASE,
            profile TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL,
            created INTEGER NOT NULL, expires INTEGER NOT NULL, decided INTEGER,
            code_digest TEXT UNIQUE, doctor_id TEXT,
            FOREIGN KEY(branch) REFERENCES branches(id)
        );
        CREATE INDEX IF NOT EXISTS requests_by_branch ON doctor_requests(branch,user,status);
        CREATE UNIQUE INDEX IF NOT EXISTS joined_doctors ON doctor_requests(user)
            WHERE status='approved';
    """)


def _stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat().replace('+00:00', 'Z')


def _row(db, item):
    status = item['status']
    if status == 'pending' and item['expires'] <= time.time():
        status = 'expired'
    branch = db.execute('SELECT name FROM branches WHERE id=?', (item['branch'],)).fetchone()
    return dict(id=item['id'], user=item['user'], branch=item['branch'], branchName=branch[0],
                mode=item['mode'], status=status, doctorId=item['doctor_id'], created=_stamp(item['created']),
                expires=_stamp(item['expires']), **json.loads(item['profile']))


def visible_requests(db, who, branch):
    if who['role'] not in ('admin', 'doctor'):
        return []
    # Expose only the intended recipient's inbox. Never return a code or digest.
    items = db.execute("""
        SELECT * FROM doctor_requests WHERE branch=? AND
        (? OR (mode='inbox' AND user=?))
        ORDER BY (status='pending' AND expires>?) DESC, id DESC
    """, (branch, who['role'] == 'admin', who['user'], int(time.time())))
    return [_row(db, item) for item in items]


def check_available(db, username):
    user = h.text(username).strip()
    pending = db.execute("""SELECT 1 FROM doctor_requests
        WHERE user=? AND status='pending' AND expires>?""", (user, time.time())).fetchone()
    h.check(not pending, DUPLICATE, 409)


def _changed(db, actor, branch, event):
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    h.audit(db, actor, branch, event)


def _profile(body):
    profile = {}
    for key, limit in zip(PROFILE, (120, 120, 80, 40, 254)):
        value = body.get(key, '')
        h.check(isinstance(value, str) and len(value) <= limit and
                all(c.isprintable() for c in value), DETAILS)
        profile[key] = value.strip()
    h.check(not profile['email'] or re.fullmatch(r'[^@\s]+@[^@\s]+', profile['email']),
            'Enter a valid email address or leave it blank.')
    return profile


def _new(db, body, who, branch):
    doctor_id = body.get('doctorId') or None
    if doctor_id is not None:
        h.check(isinstance(doctor_id, str), DETAILS)
        data = json.loads(db.execute('SELECT data FROM branches WHERE id=?', (branch,)).fetchone()[0])
        target = next((d for d in data['doctors'] if d['id'] == doctor_id), None)
        h.check(target, 'Choose a doctor in this branch.', 409)
        taken = db.execute("""SELECT 1 FROM doctor_requests WHERE branch=? AND doctor_id=?
            AND (status='approved' OR (status='pending' AND expires>?))""",
            (branch, doctor_id, time.time())).fetchone()
        h.check(not taken, 'This doctor already has a login or a pending invitation.', 409)
        body = dict(target, **body)
        body.update(name=target['name'], room=target.get('room', ''))
    profile = _profile(body)
    username = h.text(body.get('user')).strip()
    h.check(profile['name'] and 2 <= len(username) <= 64 and username.isprintable(),
            'Enter a doctor name and a username of 2–64 characters.')
    account = db.execute('SELECT * FROM accounts WHERE user=?', (username,)).fetchone()
    if account:
        h.check(account['active'] and account['role'] == 'doctor' and account['branch'] == branch,
                LOGIN, 409)
        username = account['user']
    check_available(db, username)
    joined = db.execute("SELECT 1 FROM doctor_requests WHERE user=? AND status='approved'",
                        (username,)).fetchone()
    h.check(not joined, JOINED, 409)
    # Codes are returned once, outside the ordinary state snapshot.
    code = None if account else secrets.token_urlsafe(24)
    now = int(time.time())
    new_id = db.execute("""INSERT INTO doctor_requests
        (branch,user,profile,mode,status,created,expires,code_digest,doctor_id)
        VALUES(?,?,?,?,'pending',?,?,?,?)""",
        (branch, username, json.dumps(profile), 'inbox' if account else 'code',
         now, now + EXPIRES_IN, _digest(code) if code else None, doctor_id)).lastrowid
    _changed(db, who['user'], branch, 'Invited doctor ' + username)
    item = db.execute('SELECT * FROM doctor_requests WHERE id=?', (new_id,)).fetchone()
    result = {'request': _row(db, item)}
    if code:
        result['code'] = code
    return result


def _digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


def _pending(item):
    h.check(item and item['status'] == 'pending' and item['expires'] > time.time(),
            UNAVAILABLE, 409)


def _resolve(db, item, decision, actor, password=None, profile=None):
    _pending(item)
    h.check(decision in ('approved', 'declined', 'cancelled'), 'Choose approve or decline.')
    branch, user = item['branch'], item['user']
    doctor_id = None
    details = json.loads(item['profile'])
    if decision == 'approved':
        if profile is not None:
            h.check(isinstance(profile, dict) and set(profile) <= {'phone','specialty','email'}, DETAILS)
            details = _profile({**details, **profile})
        if item['mode'] == 'code':
            h.account(db, {'user': user, 'password': password}, 'doctor', branch, None)
        else:
            account = db.execute("""SELECT 1 FROM accounts WHERE user=? AND branch=?
                AND role='doctor' AND active=1""", (user, branch)).fetchone()
            h.check(account, UNAVAILABLE, 409)
        # Read the latest branch only after obtaining the write transaction. Never
        # overwrite changes made between sending and accepting the invitation.
        data = json.loads(db.execute('SELECT data FROM branches WHERE id=?', (branch,)).fetchone()[0])
        doctor_id = item['doctor_id'] or 'member-' + str(item['id'])
        current = next((d for d in data['doctors'] if d['id'] == doctor_id), None)
        if item['doctor_id']:
            h.check(current and current['name'] == details['name'], UNAVAILABLE, 409)
            h.check(not db.execute("""SELECT 1 FROM doctor_requests WHERE branch=? AND doctor_id=?
                     AND status='approved'""", (branch, doctor_id)).fetchone(), JOINED, 409)
            details['room'] = current.get('room', '')
            current.update(details)
        else:
            h.check(not current, JOINED, 409)
            data['doctors'].append(dict(id=doctor_id, **details))
        db.execute('UPDATE branches SET data=? WHERE id=?', (json.dumps(data), branch))
    db.execute("""UPDATE doctor_requests SET status=?,decided=?,code_digest=NULL,doctor_id=?
        ,profile=? WHERE id=?""", (decision, int(time.time()), doctor_id, json.dumps(details), item['id']))
    _changed(db, actor, branch, 'Doctor invitation ' + decision + ' · ' + user)
    return {'status': decision, 'doctorId': doctor_id}


def _decision(body):
    decision = body.get('decision')
    h.check(decision in ('approved', 'declined'), 'Choose approve or decline.')
    return decision


def public_invitation(db, path, body):
    code = h.text(body.get('code')).strip()
    h.check(1 <= len(code) <= 128, UNAVAILABLE, 404)
    item = db.execute("SELECT * FROM doctor_requests WHERE code_digest=? AND mode='code'",
                      (_digest(code),)).fetchone()
    h.check(item, UNAVAILABLE, 404)
    _pending(item)
    if path == 'doctor-invitation/preview':
        return {'request': _row(db, item)}
    h.check(path == 'doctor-invitation/respond', UNAVAILABLE, 404)
    return _resolve(db, item, _decision(body), item['user'], body.get('password'), body.get('profile'))


def staff_requests(db, method, path, body, who, branch):
    admin = who['role'] == 'admin'
    if method == 'GET' and path == 'doctor-requests':
        h.check(who['role'] in ('admin', 'doctor'), 'Only the invited doctor can respond.', 403)
        return {'doctorRequests': visible_requests(db, who, branch)}
    h.check(method == 'POST', 'Unknown action.', 404)
    if path == 'doctor-requests':
        h.check(admin, 'Only an administrator can invite doctors.', 403)
        return _new(db, body, who, branch)
    if path == 'doctor-requests/cancel':
        h.check(admin, 'Only an administrator can invite doctors.', 403)
    else:
        h.check(path == 'doctor-requests/respond', 'Unknown action.', 404)
        h.check(who['role'] == 'doctor', 'Only the invited doctor can respond.', 403)
    item = db.execute('SELECT * FROM doctor_requests WHERE id=? AND branch=?',
                      (h.number(body['id']), branch)).fetchone()
    h.check(item, UNAVAILABLE, 404)
    if admin:
        return _resolve(db, item, 'cancelled', who['user'])
    h.check(item['mode'] == 'inbox' and item['user'] == who['user'],
            'Only the invited doctor can respond.', 403)
    return _resolve(db, item, _decision(body), who['user'], profile=body.get('profile'))
