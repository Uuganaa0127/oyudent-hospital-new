"""Restoration certificates and private warranty requests, within the API transaction."""
from datetime import datetime, timezone
import re
import secrets

if __package__:
    from . import hospital as h
else:
    import hospital as h


KINDS = ('Crown', 'Bridge', 'Implant restoration', 'Denture')
IDENTIFIER = re.compile(r'[A-Za-z0-9_-]{22}')
LIMITS = dict(brand=100, lot=100, terms=1000, care=1000, contact=150)
EMAIL = re.compile(r'[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,63}')
PHONE = re.compile(r'\+?[0-9 ()-]{6,32}')
UNAVAILABLE = 'This passport is unavailable.'


def init(db):
    # (branch, labId) identifies a locked, non-deletable lab prescription.
    # Keep the certificate out of the generic clinic snapshot and save path.
    db.executescript("""
        CREATE TABLE IF NOT EXISTS passports(
            id TEXT PRIMARY KEY NOT NULL, branch INTEGER NOT NULL REFERENCES branches(id),
            labId INTEGER NOT NULL, dentist TEXT NOT NULL,
            kind TEXT NOT NULL, brand TEXT NOT NULL, lot TEXT NOT NULL, produced TEXT NOT NULL,
            terms TEXT NOT NULL, care TEXT NOT NULL, contact TEXT NOT NULL,
            issuedBy TEXT NOT NULL, issuedAt TEXT NOT NULL,
            UNIQUE(branch,labId)
        );
        CREATE TABLE IF NOT EXISTS warranty_claims(
            id INTEGER PRIMARY KEY, passport TEXT NOT NULL REFERENCES passports(id),
            reason TEXT NOT NULL, submittedBy TEXT NOT NULL, submittedAt TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Approved','Declined')),
            decision TEXT, reviewedBy TEXT, reviewedAt TEXT
        );
        CREATE INDEX IF NOT EXISTS claims_by_passport ON warranty_claims(passport);
        CREATE UNIQUE INDEX IF NOT EXISTS one_pending_claim ON warranty_claims(passport)
            WHERE status='Pending';
    """)


def public_record(db, ident):
    """The only public projection. Never select order IDs, lot, staff, or claims here."""
    if not isinstance(ident, str) or not IDENTIFIER.fullmatch(ident):
        return None
    row = db.execute("""SELECT id,kind,brand,produced,terms,care,contact
                        FROM passports WHERE id=?""", (ident,)).fetchone()
    return dict(row) if row else None


def _description(value, limit, multiline=False):
    h.check(isinstance(value, str) and 0 < len(value) <= limit,
            f'Enter text of up to {limit} characters.')
    value = value.replace('\r\n', '\n').strip()
    h.check(value and all(c.isprintable() or (multiline and c == '\n') for c in value),
            'Use plain text only.')
    return value


def _guard_public(fields, patient, order):
    # Plain text only. Reject accidental pastes of known case details as well
    # as links and embedded files. Staff still review the entered public copy.
    public = '\n'.join(fields[key] for key in ('brand', 'terms', 'care', 'contact'))
    h.check(not re.search(r'[<>]|://|www\.|data:|base64,', public, re.I),
            'Leave links, files and markup out of the certificate.')
    folded = ' '.join(public.casefold().split())
    message = 'Remove patient information and private case details from the certificate.'
    name = ' '.join(patient['name'].casefold().split())
    h.check(not re.search(r'(?<!\w)' + re.escape(name) + r'(?!\w)', folded), message)
    private = [patient.get(k) for k in
               ('medicalNotes', 'allergies', 'address', 'emergency', 'birthDate')]
    # A short lab instruction may simply be the public material brand.
    instructions = order.get('instructions', '').strip()
    if len(instructions) >= 15:
        private.append(instructions)
    private.extend(e.get('note') for e in order.get('history',[]) if 'qc' in e)
    for value in (*private, order.get('filename'), order.get('blob')):
        if value and len(value.strip()) >= 3:
            h.check(' '.join(value.casefold().split()) not in folded, message)
    phone = re.sub(r'\D', '', patient['phone'])
    h.check(not any(phone in re.sub(r'\D', '', line) for line in public.splitlines()), message)


def _issue(db, branch, username, body, now):
    h.check(set(body) == {'labId', 'kind', 'produced', *LIMITS}, 'Check the certificate fields.')
    lab_id = h.number(body['labId'])
    _, clinic = h.snapshot(db, branch)
    order = next((row for row in clinic.get('lab', []) if row['id'] == lab_id), None)
    h.check(order, 'Choose an order at this branch.', 404)
    h.check(order['stage'] in ('Received', 'Fitted'),
            'Mark the finished restoration as received before issuing a passport.', 409)
    h.check(not db.execute('SELECT 1 FROM passports WHERE branch=? AND labId=?',
                           (branch, lab_id)).fetchone(), 'This order already has a passport.', 409)
    h.check(body['kind'] in KINDS, 'Choose a restoration type.')
    if order['work'] in KINDS:
        h.check(order['work']==body['kind'],'The restoration must match the prescription.')
    produced = h.date(body['produced'], day=True).date()
    h.check(h.date(order['created'], day=True).date() <= produced <= datetime.now().date(),
            'Production must fall between prescription and today.')
    values = {k: _description(body[k], limit, k in ('terms', 'care'))
              for k, limit in LIMITS.items()}
    qc=next((e for e in reversed(order['history']) if e.get('qc')=='cleared'),None)
    if qc:
        h.check(values['lot']==qc['lot'],'The material lot must match the signed lab review.',409)
    contact = values['contact']
    h.check(EMAIL.fullmatch(contact) or
            (PHONE.fullmatch(contact) and 6 <= len(re.sub(r'\D', '', contact)) <= 15),
            'Enter a lab email address or telephone number.')
    patient = next(p for p in clinic['patients'] if p['id'] == order['patient'])
    _guard_public(values, patient, order)
    ident = secrets.token_urlsafe(16)
    db.execute("""INSERT INTO passports
                  (id,branch,labId,dentist,kind,brand,lot,produced,terms,care,contact,issuedBy,issuedAt)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
               (ident, branch, lab_id, order['dentist'], body['kind'], values['brand'],
                values['lot'], produced.isoformat(), values['terms'], values['care'], contact,
                username, now))
    return ident, f'Issued restoration passport for lab order #{lab_id}'


def _list(db, branch, doctor_id, phone):
    scope = (branch, doctor_id, doctor_id)
    rows = db.execute("""SELECT id,labId,kind,brand,lot,produced,terms,care,contact,issuedBy,issuedAt
                         FROM passports WHERE branch=? AND (? IS NULL OR dentist=?)
                         ORDER BY issuedAt DESC,id""", scope)
    records = {row['id']: dict(row, claims=[]) for row in rows}
    claims = db.execute("""SELECT c.* FROM warranty_claims c JOIN passports p ON p.id=c.passport
                           WHERE p.branch=? AND (? IS NULL OR p.dentist=?) ORDER BY c.id DESC""", scope)
    for row in claims:
        claim = dict(row)
        records[claim.pop('passport')]['claims'].append(claim)
    base = phone.origin if phone is not None else 'http://127.0.0.1:8791'
    return dict(passports=list(records.values()), baseUrl=base)


def _warranty(db, path, body, username, branch, doctor_id, now):
    filing = path == 'passports/claim'
    expected = {'id', 'reason'} if filing else {'id', 'claimId', 'status', 'decision'}
    h.check(set(body) == expected, 'Check the warranty fields.')
    ident = h.text(body['id'])
    h.check(IDENTIFIER.fullmatch(ident) and db.execute(
        'SELECT 1 FROM passports WHERE id=? AND branch=? AND (? IS NULL OR dentist=?)',
        (ident, branch, doctor_id, doctor_id)).fetchone(), UNAVAILABLE, 404)
    if filing:
        reason = _description(body['reason'], 1500, True)
        h.check(not db.execute("""SELECT 1 FROM warranty_claims
                                  WHERE passport=? AND status='Pending'""", (ident,)).fetchone(),
                'A warranty request is already awaiting review.', 409)
        claim = db.execute("""INSERT INTO warranty_claims(passport,reason,submittedBy,submittedAt)
                              VALUES (?,?,?,?)""", (ident, reason, username, now)).lastrowid
        return ident, f'Submitted warranty request #{claim}'
    claim = h.number(body['claimId'])
    status = body['status']
    h.check(status in ('Approved', 'Declined'), 'Choose approve or decline.')
    decision = _description(body['decision'], 1500, True)
    changed = db.execute("""UPDATE warranty_claims SET status=?,decision=?,reviewedBy=?,reviewedAt=?
                            WHERE id=? AND passport=? AND status='Pending'""",
                         (status, decision, username, now, claim, ident))
    h.check(changed.rowcount == 1, 'This request is no longer pending. Refresh and review.', 409)
    return ident, f'{status} warranty request #{claim}'


def staff(db, method, path, body, who, branch, doctor_id, phone):
    """Called after authentication, branch checks and doctor invitation verification."""
    role, username = who['role'], who['user']
    technician = role in ('lab', 'admin')
    h.check(technician or (role == 'doctor' and doctor_id),
            'A lab or authorized dentist account is required.', 403)
    if method == 'GET' and path == 'passports':
        return _list(db, branch, doctor_id, phone)
    h.check(method == 'POST' and path in ('passports', 'passports/claim', 'passports/review'),
            'Unknown passport action.', 404)
    if path == 'passports/claim':
        h.check(role in ('doctor', 'admin'), 'Only a dentist can file a warranty request.', 403)
    else:
        h.check(technician, 'Only lab staff can issue passports and review requests.', 403)
    h.check(isinstance(body, dict), 'Check the submitted fields.')
    now = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    if path == 'passports':
        ident, action = _issue(db, branch, username, body, now)
    else:
        ident, action = _warranty(db, path, body, username, branch, doctor_id, now)
    h.audit(db, username, branch, action)
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    return dict(id=ident, revision=db.execute('SELECT rev FROM settings WHERE id=1').fetchone()[0])
