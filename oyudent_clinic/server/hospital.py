"""Oyudent shared test workspace. Only listens on this machine, for fictional data."""
import argparse
from contextlib import closing
import hashlib
import hmac
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import re
import secrets
from socketserver import TCPServer
import sqlite3
import sys
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

class AddressHTTPServer(ThreadingHTTPServer):
    """Bind a configured IPv4 address without waiting for reverse DNS."""
    def server_bind(self):
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


def desktop_version():
    # A joined workstation serves its own UI. Report the main server build separately.
    try:
        data = json.loads((Path(__file__).resolve().parent.parent / 'web' / 'version.json').read_bytes())
        if (isinstance(data, dict) and data.get('app_name') == 'oyudent_clinic'
                and re.fullmatch(r'\d+\.\d+\.\d+', str(data.get('version')))
                and re.fullmatch(r'\d+', str(data.get('build_number')))):
            return {key: data[key] for key in ('app_name', 'version', 'build_number')}
    except (OSError, ValueError):
        pass
    return None


DESKTOP_VERSION = desktop_version()

# The clinical "care" and "lab" scopes cover plans and case orders. They do
# not grant access to machine status, service plans or the lab floor.
EQUIPMENT_ROLES = ('admin', 'lab')
SUPPLY_ROLES = ('admin', 'reception', 'stock')
ROLES = {
    'admin': 'team hr schedule patients records care billing stock lab portal dashboard assistant catalog',
    'doctor': 'schedule patients records care lab dashboard assistant',
    'reception': 'schedule patients assistant',
    'billing': 'billing portal',
    'lab': 'lab',
    'stock': 'stock',
    'patient': 'portal',
}
TABLES = {'employees':'hr', 'leaveRequests':'hr', 'coordination':'records',
          'staffing':'hr', 'tailan':'team', 'annualResources':'team', 'attendance':'hr', 'history':'records', 'files':'records', 'plans':'care', 'invoices':'billing',
          'payments':'billing', 'reminders':'portal', 'stock':'stock', 'usage':'stock', 'lab':'lab'}
SHARED = ('patients', 'history', 'files')
MAX_FILE = 128 * 1024**2
MAX_MONEY = 999999999999
MAX_UNITS = 999999999
DURATIONS = (15, 30, 45, 60, 90, 120)
LAB_NEXT = {'Prescribed': 'In production', 'In production': 'Received', 'Received': 'Fitted'}
FILE_TYPES = {'cbct': ('zip', 'dcm', 'dicom'), 'upper': ('stl', 'obj', 'ply'),
              'lower': ('stl', 'obj', 'ply'), 'photo': ('jpg', 'jpeg', 'png', 'webp'),
              'document': ('pdf',)}
PATIENT_PRIVATE = dict(birthDate=None, gender='', address='', emergency='', allergies='', medicalNotes='')
DOCTOR_FIELDS = dict(specialty='', room='', phone='', email='')
VISIT_FIELDS = dict(startedAt=None, endedAt=None, checkedInAt=None, examined=[])
LOCKED = ('tailan', 'annualResources', 'payments', 'invoices', 'entries', 'usage', 'history', 'files', 'reminders')
STUDY_CATEGORY = 'Studio measurement'

class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status

def check(ok, message='Check the submitted record.', status=400):
    if not ok:
        raise Problem(message, status)

def number(value, minimum=1, maximum=2**53-1):
    check(type(value) is int and minimum <= value <= maximum)
    return value

def text(value, optional=False):
    check(isinstance(value, str) and (optional or value.strip()))
    return value

def fields(row, required, optional=''):
    check(isinstance(row, dict))
    for name in required.split():
        text(row.get(name))
    for name in optional.split():
        text(row.get(name), optional=True)

def date(value, day=False):
    # Dart emits local dates, local timestamps, or UTC timestamps ending in Z.
    check(isinstance(value, str) and re.fullmatch(
        r'\d{4}-\d\d-\d\d' if day else
        r'\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)?)?', value),
        'Check the date.')
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        raise Problem('Check the date.') from None

def visit_time(value):
    """The clinic host's time zone defines Dart's zone-less wall clocks."""
    try:
        return date(value).astimezone(timezone.utc)
    except (OSError, OverflowError, ValueError):
        raise Problem('Check the appointment date and time zone.') from None

def check_bookings(visits, previous, doctors):
    """Compare the final branch schedule, including rows hidden from the client.

    check_visit locks existing times, people and durations. Old conflicts do
    not prevent unrelated edits, check-ins, cancellations or chart updates.
    """
    # Restoring a missed booking must also recheck the released slot.
    fresh = {k for k,v in visits.items() if v['stage']!='cancelled'} - {v['id'] for v in previous if not v.get('missed')}
    fresh = {ident for ident in fresh if visits[ident]['stage'] != 'cancelled'}
    if not fresh:
        return
    slots = sorted((visit_time(v['start']), ident) for ident, v in visits.items()
                   if v['stage'] != 'cancelled')
    # Track the latest end for all slots and separately for new slots. This
    # detects an old slot after a new one even amid older overlapping rows.
    latest, latest_new = {}, {}
    for start, ident in slots:
        row = visits[ident]
        end = start + timedelta(minutes=row['minutes'])
        incoming = ident in fresh
        compare = latest if incoming else latest_new
        resources = [('dentist', row['dentist']), ('patient', row['patient'])]
        room = doctors[row['dentist']]['room'].strip().casefold()
        if room:
            resources.append(('chair', room))
        for resource in resources:
            check(start >= compare.get(resource, start),
                  'This chair is already booked at that time.' if resource[0] == 'chair' else
                  'This doctor or patient already has an appointment at that time.', 409)
            latest[resource] = max(latest.get(resource, end), end)
            if incoming:
                latest_new[resource] = end

def tooth(value):
    check(type(value) is int and 1 <= value // 10 <= 4 and 1 <= value % 10 <= 8,
          'Choose a valid permanent tooth.')

def without(row, *keys):
    return {k:v for k,v in row.items() if k not in keys}

def normalize(data):
    """Mirror optional fields emitted by Clinic.decode().encode()."""
    for table, defaults in (('patients', PATIENT_PRIVATE), ('doctors', DOCTOR_FIELDS),
                            ('visits', VISIT_FIELDS), ('entries', {'visitId': None})):
        check(isinstance(data.get(table), list))
        for row in data[table]:
            check(isinstance(row, dict))
            for k, default in defaults.items():
                if row.get(k) is None:
                    row[k] = default
    return data

def request_module():
    # Import lazily so the invitation handlers can reuse the API validators
    # when run as a module or via the standalone preview launcher.
    if __package__:
        from . import doctor_requests
    else:
        import doctor_requests
    return doctor_requests

def passport_module():
    if __package__:
        from . import passports
    else:
        import passports
    return passports

def equipment_module():
    if __package__:
        from . import equipment
    else:
        import equipment
    return equipment

def equipment_available():
    here = Path(__file__).resolve().parent
    engine = here if (here / 'monitor.py').is_file() else here.parents[1] / 'equipment-monitor'
    return all(p.is_file() for p in (here / 'equipment.py', here / 'service_alerts.py', here / 'care.py',
                                      engine / 'monitor.py', engine / 'telegram_alerts.py'))

def stop_equipment(database):
    # Workstations which never accessed equipment do not need the monitoring runtime.
    module = sys.modules.get((__package__ + '.' if __package__ else '') + 'equipment')
    if module is not None:
        module.shutdown(database)

def floor_module():
    if __package__:
        from . import floorplans
    else:
        import floorplans
    return floorplans

def init(path):
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
          PRAGMA journal_mode=WAL;
          CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, rev INTEGER, shared TEXT);
          CREATE TABLE IF NOT EXISTS branches(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, data TEXT);
          CREATE TABLE IF NOT EXISTS accounts(user TEXT PRIMARY KEY COLLATE NOCASE, salt BLOB, password BLOB,
                              role TEXT, branch INTEGER, patient INTEGER, active INTEGER DEFAULT 1);
          CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, user TEXT, expires INTEGER);
          CREATE TABLE IF NOT EXISTS files(key TEXT PRIMARY KEY, branch INTEGER, owner TEXT, scope TEXT, data BLOB);
          CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, date TEXT, user TEXT, branch INTEGER, action TEXT);
        """)
        request_module().init_requests(db)
        floor_module().init(db)
        passport_module().init(db)
        db.commit()

def backup(database, destination):
    """Publish only a standalone, checked copy. Never rewrite the live DB."""
    source, target = Path(database).resolve(), Path(destination).absolute()
    if not source.is_file():
        raise FileNotFoundError('No database to back up.')
    if target.exists():
        raise FileExistsError('Choose a new backup filename.')
    with TemporaryDirectory(dir=target.parent) as folder:
        staged = Path(folder) / 'hospital.sqlite'
        staged.touch(mode=0o600, exist_ok=False)
        with closing(sqlite3.connect(source.as_uri()+'?mode=ro', uri=True)) as db, \
                closing(sqlite3.connect(staged)) as copy:
            db.backup(copy)
            copy.execute('PRAGMA journal_mode=DELETE')
            copy.execute('PRAGMA secure_delete=ON')
            with copy:
                copy.execute('DELETE FROM sessions')
                if copy.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_links'").fetchone():
                    copy.execute('DELETE FROM desk_links')
                # A scope is assigned only on successful attachment to a
                # record. Pending phone handoffs themselves are memory-only.
                copy.execute('DELETE FROM files WHERE scope IS NULL')
            copy.execute('VACUUM')
            if (copy.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or
                    copy.execute('PRAGMA foreign_key_check').fetchone() or
                    copy.execute('SELECT 1 FROM sessions UNION ALL SELECT 1 FROM files WHERE scope IS NULL LIMIT 1').fetchone()):
                raise sqlite3.DatabaseError('The backup failed verification.')
        # Publish atomically without replacing even a concurrently created file.
        if os.name == 'nt':
            # Same-volume rename on Windows fails if the destination exists
            # and works on installations where creating hard links is denied.
            os.rename(staged, target)
        else:
            os.link(staged, target)

def password_hash(password, salt):
    return hashlib.pbkdf2_hmac('sha256',password.encode(),salt,600000)

def audit(db,user,branch,event):
    db.execute("INSERT INTO events(date,user,branch,action) VALUES(datetime('now'),?,?,?)",(user,branch,event))

def snapshot(db,branch):
    record=db.execute("SELECT data FROM branches WHERE id=?",(branch,)).fetchone()
    check(record, 'Unknown branch.',404)
    rev,shared=db.execute("SELECT rev,shared FROM settings WHERE id=1").fetchone()
    return rev,normalize({**json.loads(record[0]),**json.loads(shared)})


def waiting_calls(db, branch, visits, doctor_id=None):
    """Arrival notifications contain visit IDs only, scoped to this branch and doctor."""
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_calls'").fetchone():
        return {}
    waiting = {v['id'] for v in visits if v['stage']=='arrived' and not v.get('startedAt')
               and (not doctor_id or v['dentist']==doctor_id)}
    return {str(visit):('seen' if seen else 'sent') for visit,seen in db.execute(
        'SELECT visit,seen FROM desk_calls WHERE branch=?', (branch,)) if visit in waiting}


def available_dentists(db, branch):
    """Only roster IDs of approved, enabled accounts in this clinic."""
    return [r[0] for r in db.execute("""SELECT DISTINCT d.doctor_id FROM doctor_requests d
        JOIN accounts a ON a.user=d.user AND a.branch=d.branch
        WHERE d.branch=? AND d.status='approved' AND a.active=1 AND a.role='doctor'
        ORDER BY d.doctor_id""", (branch,))]


def page_dentist(db, who, branch, doctor_id, body):
    check(isinstance(body,dict) and set(body)=={'action','visit','revision'}, 'Check the waiting visit.')
    action, visit = body['action'], number(body['visit'])
    send = action=='send' and who['role'] in ('admin','reception')
    check(send or (action=='seen' and doctor_id), 'You cannot send or receive this alert.',403)
    revision, data = snapshot(db,branch)
    check(number(body['revision'])==revision, 'Refresh the queue and try again.',409)
    row=next((v for v in data['visits'] if v['id']==visit and (send or v['dentist']==doctor_id)),None)
    check(row and row['stage']=='arrived' and not row.get('startedAt'), 'This visit is no longer waiting.',409)
    db.execute("""CREATE TABLE IF NOT EXISTS desk_calls (
        branch INTEGER, visit INTEGER, seen INTEGER DEFAULT 0, PRIMARY KEY(branch,visit))""")
    if send:
        check(row['dentist'] in available_dentists(db,branch),
            'No linked dentist login. Contact the team directly.',409)
        change=db.execute('INSERT OR IGNORE INTO desk_calls(branch,visit) VALUES(?,?)',(branch,visit))
    else:
        change=db.execute('UPDATE desk_calls SET seen=1 WHERE branch=? AND visit=? AND seen=0',(branch,visit))
    if change.rowcount:
        db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
        audit(db,who['user'],branch,f'Waiting visit {visit} · {action}')
    return {'revision':revision+int(bool(change.rowcount))}

def account(db,data,role,branch,patient):
    user=text(data.get('user')).strip()
    password=text(data.get('password'))
    check(2<=len(user)<=64 and 12<=len(password)<=256 and password.strip(),
          'Use a name with at least 2 characters and a password of 12–256 characters.')
    check(text(role) in ROLES and (role=='patient')==(patient is not None))
    if role=='patient':
        number(patient)
        check(any(p['id']==patient for p in snapshot(db,branch)[1]['patients']),'Choose a patient in this branch.')
    salt=secrets.token_bytes(24)
    db.execute("INSERT INTO accounts(user,salt,password,role,branch,patient) VALUES (?,?,?,?,?,?)",
               (user,salt,password_hash(password,salt),role,branch,patient))

def linked_doctor(db,who,branch):
    """Both code and inbox invitations bind the login to an immutable roster ID."""
    if who['role'] != 'doctor':
        return None
    row = db.execute("""SELECT doctor_id FROM doctor_requests
        WHERE branch=? AND user=? AND status='approved'""", (branch, who['user'])).fetchone()
    return row[0] if row else None

def visible(data,role,patient,doctor_id=None):
    scopes=ROLES[role].split()
    unlinked = role=='doctor' and not doctor_id
    clinician='records' in scopes and not unlinked
    result={'version':4,'tables':{},'patients':[],'visits':[],'entries':[],
            'doctors':data['doctors'],'catalog':data['catalog']}
    if not clinician:
        result['doctors']=[dict(d,phone='',email='') for d in data['doctors']]
    if unlinked:
        return result
    if role!='stock':
        for p in data['patients']:
            if patient is not None and patient!=p['id']:continue
            result['patients'].append(p if clinician else
                dict(id=p['id'],name=p['name'],phone=p['phone'] if role=='reception' else '',**PATIENT_PRIVATE))
    if 'schedule' in scopes or 'portal' in scopes:
        for v in data['visits']:
            if patient is not None and v['patient'] != patient:continue
            if role=='doctor' and v['dentist']!=doctor_id:continue
            visit = v if clinician else dict(v, **VISIT_FIELDS)
            if not clinician and role != 'reception':
                visit.pop('missed', None)
            if role == 'reception':
                visit['checkedInAt'] = v['checkedInAt']
                # Share chair availability without sending clinical timing or
                # adding a client-editable status to the visit itself.
                if v['stage'] == 'arrived' and v['startedAt'] is not None:
                    result.setdefault('activeVisitIds', []).append(v['id'])
            result['visits'].append(visit)
    if clinician:
        # The patient's treatment history is shared across clinicians. Omit
        # links to other schedules, retaining stable entry IDs for stock usage.
        result['entries'] = [
            dict(entry,visitId=None) if role=='doctor' and entry['dentist']!=doctor_id else entry
            for entry in data['entries']
        ]
    for table,scope in TABLES.items():
        allowed=scope in scopes or (table=='plans' and 'billing' in scopes)
        if table in ('plans','invoices','payments','reminders') and role=='patient':allowed=True
        if table in ('invoices','payments') and 'dashboard' in scopes:allowed=True
        if not allowed or not data.get(table):continue
        rows=data[table]
        if table=='usage' and not clinician:
            rows=[without(r,'entry','patient','tooth','note') if r['kind']=='Treatment' else r for r in rows]
        if table=='plans' and not clinician:
            rows=[without(r,'history') for r in rows if r['status']=='approved']
        if patient is not None:
            rows=[without(r,'actor','reference','history') for r in rows if r['patient']==patient]
        elif role=='doctor' and table=='lab':
            # The next branch-wide ID prevents collisions with hidden orders.
            result['nextLabId']=max((r['id'] for r in rows),default=0)+1
            rows=[r for r in rows if r['dentist']==doctor_id]
        elif role=='doctor' and table in ('invoices','payments'):
            rows=[{k:r[k] for k in ('id','patient','dentist','date','amount')}
                  for r in rows if r['dentist']==doctor_id]
        if rows:result['tables'][table]=rows
    return result

def keyed(rows, doctors=False):
    check(isinstance(rows,list) and all(isinstance(r,dict) for r in rows))
    ident = text if doctors else number
    values={ident(r.get('id')):r for r in rows}
    check(len(values)==len(rows),'Duplicate record number.')
    return values

def validate_stock(data, old):
    lots = keyed(data.get('stock', []))
    inventory = set()
    for lot in lots.values():
        fields(lot,'material lot unit')
        pair = (lot['material'].strip().lower(), lot['lot'].strip().lower())
        check(pair not in inventory, 'This material and lot already exist.')
        inventory.add(pair)
        number(lot['quantity'],0,MAX_UNITS)
        number(lot['minimum'],0,MAX_UNITS)
        date(lot['expiry'], day=True)
        date(lot['received'], day=True)
    entries = keyed(data['entries'])
    prior_entries = keyed(old.get('entries', []))
    prior_usage = keyed(old.get('usage', []))
    deductions = set()
    counts = {}
    for row in data.get('usage', []):
        sid = number(row['stock'])
        check(sid in lots, 'Unknown stock lot.')
        lot = lots[sid]
        fields(row,'kind actor','note')
        kind = row['kind']
        check(kind in ('Opening count','Receive','Treatment','Use','Discard'))
        check((sid not in counts) == (kind=='Opening count'), 'Check the opening count.')
        delta = number(row['delta'],-MAX_UNITS,MAX_UNITS)
        check(delta and (delta>0)==(kind in ('Opening count','Receive')), 'Check the stock movement.')
        counts[sid] = counts.get(sid,0) + delta
        check(number(row['balance'],0,MAX_UNITS)==counts[sid], 'Check the stock balance.')
        date(row['on'],day=True)
        check(row['on']>=lot['received'] and
              (kind in ('Discard','Opening count') or row['on']<=lot['expiry']),
              'Check the stock receipt and expiration dates.')
        if kind=='Treatment':
            ident = number(row['entry'])
            check(ident in entries and ident not in deductions and
                  (row['id'] in prior_usage or ident not in prior_entries), 'Check the linked treatment.')
            e = entries[ident]
            check(number(row['patient'])==e['patient'] and number(row['tooth'])==e['tooth']
                  and row['on']==e['date'][:10] and
                  all(e[k].strip().lower()==lot[k].strip().lower() for k in ('material','lot')),
                  'Check the material and lot for this treatment.')
            deductions.add(ident)
        else:
            check(not {'entry','patient','tooth'}.intersection(row))
            if kind in ('Use','Discard'):text(row['note'])
    check(counts=={i:r['quantity'] for i,r in lots.items()}, 'Stock must match its movement history.')
    registered = {name for name,_ in inventory}
    for ident in entries.keys()-prior_entries.keys():
        if entries[ident]['material'].strip().lower() in registered:
            check(ident in deductions, 'Record the matching lot and stock usage with this treatment.')

def validate_billing(data, catalog):
    plans=keyed(data.get('plans',[]))
    for plan in plans.values():
        fields(plan,'title')
        date(plan['date'])
        check(plan['status'] in ('draft','approved','declined'))
        check(isinstance(plan['lines'],list) and plan['lines'])
        for line in plan['lines']:
            fields(line,'service')
            tooth(line['tooth'])
            number(line['phase'])
            check(number(line['serviceId']) in catalog)
            number(line['amount'],0,MAX_UNITS)
        check(sum(l['amount'] for l in plan['lines'])==number(plan['amount'],0,MAX_MONEY))
        check(isinstance(plan['history'],list) and plan['history'])
        for event in plan['history']:
            fields(event,'event actor','note')
            date(event['date'])
            number(event['amount'],0,MAX_MONEY)
        latest=plan['history'][-1]
        check(latest['amount']==plan['amount'] and latest['event'] in {
            'draft': ('Draft created','Draft revised'), 'approved': ('Approved',),
            'declined': ('Declined',)}[plan['status']], 'Check the plan review.')
    invoices=keyed(data.get('invoices',[]))
    linked=set()
    for row in invoices.values():
        fields(row,'description actor')
        date(row['date'])
        number(row['amount'],1,MAX_MONEY)
        schedule=row['installments']
        check(isinstance(schedule,list) and 1<=len(schedule)<=60 and row['due']==schedule[0]['due'])
        previous=None
        for item in schedule:
            number(item['amount'],1,MAX_MONEY)
            due=date(item['due']).date()
            check(previous is None or previous<due, 'Check the installment dates.')
            previous=due
        check(sum(l['amount'] for l in schedule)==row['amount'])
        if row.get('plan') is not None:
            p=plans.get(number(row['plan']))
            check(p and p['status']=='approved' and p['id'] not in linked and
                  all(p[k]==row[k] for k in ('amount','dentist','patient','lines')),'Check the approved plan and invoice.')
            linked.add(p['id'])
        else:
            check(row['lines']==[])
    paid=defaultdict(int)
    for r in data.get('payments',[]):
        fields(r,'actor','reference')
        date(r['date'])
        check(r['method'] in ('Cash','Card','Bank transfer','Other'), 'Select a valid payment method.')
        inv=invoices.get(number(r['invoice']))
        check(inv and number(r['amount'],1,MAX_MONEY) and inv['patient']==r['patient'] and inv['dentist']==r['dentist'])
        paid[inv['id']]+=r['amount']
        check(paid[inv['id']]<=inv['amount'],'Payment exceeds the remaining balance.')
    for reminder in data.get('reminders',[]):
        fields(reminder,'message actor')
        date(reminder['date'])
        date(reminder['due'])

def validate_attachments(data):
    totals=defaultdict(int)
    scans=set()
    for row in data.get('files',[]):
        fields(row,'author name kind case blob')
        date(row['date'])
        key=(row['patient'],row['case'])
        totals[key]+=number(row['size'],1,MAX_FILE)
        check(len(row['case'])<=80 and totals[key]<=2*MAX_FILE,'Check the case name or size.')
        kind=row['kind']
        suffix=row['name'].rpartition('.')[-1].lower()
        check(kind in FILE_TYPES and '.' in row['name'] and suffix in FILE_TYPES[kind])
        if kind in ('upper','lower','cbct'):
            slices=kind=='cbct' and suffix!='zip'
            check((key,kind) not in scans or (slices and (key,'zip') not in scans),
                  'A scan already exists in this case.')
            scans.add((key,kind))
            if suffix=='zip': scans.add((key,'zip'))
    for row in data.get('lab',[]):
        fields(row,'lab work','instructions shade')
        tooth(row['tooth'])
        if 'teeth' in row:
            teeth = row['teeth']
            check(isinstance(teeth,list) and 1 <= len(teeth) <= 32)
            for fdi in teeth:
                tooth(fdi)
            check(teeth[0] == row['tooth'] and len(set(teeth)) == len(teeth),
                  'Check the selected teeth.')
        check(date(row['created'],day=True)<=date(row['due'],day=True),'Check the lab due date.')
        if row.get('blob') is not None:
            fields(row,'blob filename sha256')
            check(row['filename'].lower().endswith('.stl') and re.fullmatch('[a-f0-9]{64}',row['sha256']))
        else:
            check(row.get('filename') is None and row.get('sha256') is None)
        events=row['history']
        check(isinstance(events,list) and events)
        last=None
        review=None
        for event in events:
            fields(event,'actor stage')
            date(event['at'])
            stage=event['stage']
            if 'qc' in event:
                check(last==stage=='In production' and event['qc'] in ('hold','cleared'),
                      'Only work in production can be inspected.')
                held=event['qc']=='hold'
                check(set(event)=={'actor','stage','at','qc','note'} |
                      (set() if held else {'lot','orderChecked','finishChecked'}),'Check the review fields.')
                check(review!=event['qc'],'This inspection was already recorded.')
                note=text(event['note'],optional=not (held or review=='hold'))
                check(len(note)<=240 and (not note or note.isprintable()),'Use a short review note.')
                if not held:
                    lot=text(event['lot'])
                    check(lot==lot.strip() and lot.isprintable() and len(lot)<=100 and
                          event['orderChecked'] is True and event['finishChecked'] is True,
                          'Confirm both checks and enter the material lot.')
                review=event['qc']
                continue
            if stage=='Received':
                check(review!='hold','Resolve the lab review before receipt.',409)
            check(stage=='Prescribed' if last is None else
                  last in LAB_NEXT and stage in (LAB_NEXT[last],'Cancelled'), 'Invalid lab status change.')
            last=stage
        check(row['stage']==last, 'Check the lab status history.')

def validate_staffing(rows, previous):
    """One branch-local plan per doctor and day. Clearing keeps the row ID."""
    earlier = keyed(previous)
    seen = set()
    for row in rows:
        check(set(row) == {'id', 'dentist', 'day', 'shift', 'leave'})
        check(1900 <= date(row['day'], day=True).year <= 2100)
        key = (row['dentist'], row['day'])
        check(key not in seen, 'Only one plan per doctor per day.')
        seen.add(key)
        prior = earlier.get(row['id'])
        if prior is not None:
            check(key == (prior['dentist'], prior['day']), 'Cannot reassign a shift plan.', 403)
        else:
            check(row['shift'] is not None or row['leave'] is not None, 'Choose a shift or time off.')
        for kind in ('shift', 'leave'):
            period = row[kind]
            if period is None:
                continue
            check(isinstance(period, list) and len(period) == 2)
            start = number(period[0], 0, 1439)
            end = number(period[1], 1, 1440)
            check(start < end and (end < 1440 or (kind == 'leave' and start == 0)),
                  'Check the local shift or leave interval.')

def validate_attendance(rows):
    """Shifts use local wall-clock minutes, with one interval per attendance ID."""
    now = datetime.now()
    def minute(value):
        stamp = date(value)
        check('T' in value and stamp.tzinfo is None and not stamp.second and not stamp.microsecond,
              'Use local times to the nearest minute.')
        check(stamp <= now, 'Attendance times cannot be in the future.')
        return stamp

    by_doctor = defaultdict(list)
    for row in rows:
        check(set(row) == {'id', 'dentist', 'inAt', 'outAt', 'history'})
        start = minute(row['inAt'])
        end = None if row['outAt'] is None else minute(row['outAt'])
        check(end is None or start < end, 'Clock-out must be after clock-in.')
        by_doctor[row['dentist']].append((start, end))
    for shifts in by_doctor.values():
        shifts.sort(key=lambda shift: shift[0])
        for (_, end), (start, _) in zip(shifts, shifts[1:]):
            check(end is not None and end <= start, 'Shifts for this doctor cannot overlap.')

def desk_availability(data, today=None):
    """Next 31 calendar days of branch booking windows without personnel records."""
    today = today or datetime.now().date()
    days = [(today+timedelta(days=n)).isoformat() for n in range(31)]
    roster = {(r['dentist'],r['day']): r for r in data.get('staffing', []) if days[0] <= r['day'] <= days[-1]}
    contracts = {e['doctorId']:e for e in data.get('employees',[]) if e.get('doctorId')}
    away = defaultdict(set)
    for row in data.get('leaveRequests',[]):
        if row['status']=='approved' and row['end'] >= days[0] and row['start'] <= days[-1]:
            away[row['employee']].update(d for d in days if row['start'] <= d <= row['end'])
    windows = []
    for doctor in data['doctors']:
        dentist = doctor['id']
        contract = contracts.get(dentist)
        for day in days:
            row = roster.get((dentist,day))
            blocked = contract and (day < contract['start'] or (contract['end'] and day > contract['end'])
                                     or day in away[contract['id']])
            if not row and not blocked:
                continue  # No schedule is different from an explicitly unavailable day.
            shift = None if blocked else row['shift']
            gap = row.get('leave') if shift else None
            if gap:
                start, end = max(shift[0],gap[0]), min(shift[1],gap[1])
                if [start,end] == shift:
                    shift = gap = None
                else:
                    gap = [start,end] if start < end else None
            windows.append(dict(dentist=dentist, day=day, shift=shift, leave=gap))
    return windows


def dental_review(db, branch, data, role, doctor_id):
    """A doctor sees only their own source entries. The admin ledger stays private."""
    if role != 'admin' and not (role == 'doctor' and doctor_id):
        return {}
    finished = {v['id'] for v in data['visits'] if v['stage']=='finished' and
                (role=='admin' or v['dentist']==doctor_id)}
    reviewed = {r['visit'] for r in data.get('tailan',[]) if r['visit'] in finished}
    sources = []
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dental_sources'").fetchone():
        for visit, payload in db.execute("""SELECT visit, payload FROM dental_sources
               WHERE id IN (SELECT MAX(id) FROM dental_sources WHERE branch=? GROUP BY visit)
               ORDER BY id""", (branch,)):
            if visit in finished and visit not in reviewed:
                sources.append(json.loads(payload))
    return dict(dentalSources=sources, reviewedDentalVisits=sorted(reviewed))


def save_dental_source(db, branch, who, doctor_id, body):
    """Append a clinician's transcription for admin review without granting aggregate access."""
    check(who['role']=='doctor' and doctor_id, 'Only a linked dentist can prepare this record.',403)
    check(set(body)=={'revision','record'} and isinstance(body['record'],dict))
    rev, data = snapshot(db, branch)
    check(number(body['revision'])==rev,'The chart changed. Refresh and review the visit.',409)
    row = body['record']
    visit = keyed(data['visits']).get(number(row['visit']))
    check(visit and visit['dentist']==doctor_id and visit['patient']==number(row['patient']),
          'Choose one of your own visits.',403)
    check(not any(x['visit']==visit['id'] for x in data.get('tailan',[])),
          'This visit was already reviewed. Ask an administrator for a correction.',409)
    db.execute("""CREATE TABLE IF NOT EXISTS dental_sources(
        id INTEGER PRIMARY KEY, branch INTEGER NOT NULL, visit INTEGER NOT NULL, payload TEXT NOT NULL)""")
    db.execute("CREATE INDEX IF NOT EXISTS dental_source_visit ON dental_sources(branch,visit)")
    row = dict(row, id=1, actor=who['user'], at=datetime.now(timezone.utc).isoformat().replace('+00:00','Z'))
    validate_tailan([row], {visit['id']:visit})
    last = db.execute("SELECT payload FROM dental_sources WHERE branch=? AND visit=? ORDER BY id DESC LIMIT 1",
                      (branch,visit['id'])).fetchone()
    if last:
        row['id'] = json.loads(last[0])['id'] + 1
    db.execute("INSERT INTO dental_sources(branch,visit,payload) VALUES(?,?,?)",
               (branch,visit['id'],json.dumps(row)))
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    audit(db,who['user'],branch,'Prepared dental visit '+str(visit['id'])+' for review')
    return dict(revision=rev+1)


def validate_tailan(rows, visits):
    """A correction appends a new classification. Never modify a finished visit."""
    treatment = {'caries', 'pulp', 'apical', 'periodontal', 'hardTissue', 'mucosa', 'other'}
    allowed = {
        'general': treatment,
        'child': treatment,
        'surgery': {'primaryExtraction', 'permanentExtraction', 'implant', 'complication', 'other'},
        'prosthetics': {'removable', 'crown', 'bridge', 'veneer', 'inlay', 'onlay', 'implantCrown', 'other'},
        'orthodontics': {'removableAppliance', 'fixedAppliance', 'aligner', 'retainer', 'monitoring', 'other'},
        'prevention': {'education', 'sealant', 'fluoride', 'plaque', 'scaling', 'polish', 'other'},
    }
    for row in rows:
        check(set(row) == {'id','visit','patient','actor','at','kind','initial','rehabilitated',
                           'dmf','actions','icd'})
        visit = visits.get(number(row['visit']))
        check(visit and visit['patient'] == row['patient'] and visit['stage'] == 'finished',
              'Choose a completed visit for this patient.')
        fields(row, 'actor kind', 'icd')
        check(row['kind'] in allowed and type(row['initial']) is bool)
        check(row['rehabilitated'] is None or type(row['rehabilitated']) is bool)
        check(not row['icd'] or re.fullmatch(r'[A-Z][0-9]{2}(?:\.[A-Z0-9]{1,4})?', row['icd']),
              'Check the diagnosis code format.')
        for name, choices in [('dmf', {'decayed','missing','filled'}), ('actions', allowed[row['kind']])]:
            values = row[name]
            check(isinstance(values, list) and len(set(values)) == len(values) and set(values) <= choices)
        check(row['at'].endswith('Z') and date(row['at']) <= datetime.now(timezone.utc))

def validate(data, old=None):
    if __package__:
        from . import coordination, workforce
    else:
        import coordination, workforce
    old = old or {}
    patients=keyed(data['patients'])
    doctors=keyed(data['doctors'],doctors=True)
    catalog=keyed(data['catalog'])
    check(doctors and catalog)
    for d in doctors.values():
        fields(d,'name','room specialty phone email')
    for p in patients.values():
        fields(p,'name phone','gender address emergency allergies medicalNotes')
        check(re.fullmatch(r'[0-9]{6,15}',re.sub(r'[\s()+-]','',p['phone'])), 'Check the phone number.')
        if p['birthDate'] is not None:date(p['birthDate'])
    for row in catalog.values():
        fields(row,'name category')
        check(number(row['minutes']) in DURATIONS)
        number(row['price'],0,MAX_UNITS)
    for table in ('entries','visits',*TABLES):
        for r in keyed(data.get(table,[])).values():
            if table not in ('stock','usage','attendance','annualResources','staffing','employees','leaveRequests'):
                check(number(r['patient']) in patients, 'Unknown patient.')
            if table in ('entries','visits','lab','plans','payments','invoices','attendance','staffing','coordination'):
                check(text(r['dentist']) in doctors, 'Unknown dentist.')
    workforce.validate(data,old)
    coordination.validate(data,old)
    visits=keyed(data['visits'])
    # Allow legacy overlaps to be closed without blocking unrelated edits.
    old_rooms = {d['id']: d.get('room','').strip().casefold() for d in old.get('doctors',[])}
    previous_active = {v['id']:old_rooms.get(v['dentist']) for v in old.get('visits',[])
                       if v['stage']=='arrived' and v.get('startedAt') is not None}
    active_doctors, active_patients, active_rooms = set(), set(), {}
    for v in visits.values():
        fields(v,'service')
        check(v['stage'] in ('booked','arrived','finished','cancelled') and number(v['minutes']) in DURATIONS)
        date(v['start'])
        if 'missed' in v:
            check(v['missed'] is True and v['stage']=='cancelled' and
                  all(v[k]==default for k,default in VISIT_FIELDS.items()),
                  'Only unattended appointments can be marked missed.')
            if not old:
                check_missed_time(v)
        for name in ('checkedInAt','startedAt','endedAt'):
            if v[name] is not None:date(v[name])
        # A doctor's snapshot omits other schedules, so the client alone
        # cannot detect the same patient already being treated elsewhere.
        if v['stage']=='arrived' and v['startedAt'] is not None:
            check(v['dentist'] not in active_doctors and v['patient'] not in active_patients,
                  'Finish the active treatment for this doctor or patient first.')
            room = doctors[v['dentist']]['room'].strip().casefold()
            ongoing = previous_active.get(v['id']) == room
            check(not room or room not in active_rooms or (ongoing and active_rooms[room]),
                  'Finish the active treatment in this chair first.',409)
            active_rooms[room] = ongoing
            active_doctors.add(v['dentist'])
            active_patients.add(v['patient'])
        check(isinstance(v['examined'],list))
        for t in v['examined']:tooth(t)
    check_bookings(visits, old.get('visits', []), doctors)
    for row in data['entries']:
        fields(row,'service','lot material note')
        date(row['date'])
        tooth(row['tooth'])
        number(row['price'],0,MAX_UNITS)
        check(number(row['serviceId']) in catalog and (not row['lot'] or row['material']))
        if row.get('visitId') is not None:
            v=visits.get(number(row['visitId']))
            check(v and v['dentist']==row['dentist'] and v['patient']==row['patient'] and
                  v['startedAt'] and row['tooth'] in v['examined'], 'Check this treatment and visit.')
    for row in data.get('history',[]):
        fields(row,'author category text')
        date(row['createdAt'])
        date(row['date'])
        if row.get('tooth') is not None:tooth(row['tooth'])
        if row.get('case') is not None:text(row['case'])
        # Encounter IDs are local to the branch that created a shared note.
        if row.get('visit') is not None:number(row['visit'])
    validate_tailan(data.get('tailan', []), visits)
    for row in data.get('annualResources', []):
        counts = {'dentists','nurses','assistants','otherStaff','chairs','xray','sterilizers'}
        reviews = {'staffChecked','buildingChecked','equipmentChecked','infrastructureChecked'}
        check(set(row) == counts | reviews | {'id','year','actor','at'})
        number(row['year'], 1900, 9999)
        text(row['actor'])
        check(row['at'].endswith('Z') and date(row['at']) <= datetime.now(timezone.utc))
        for name in counts:
            if row[name] is not None:
                number(row[name], 0, 999999)
        for name in reviews:
            check(type(row[name]) is bool)
    validate_stock(data,old)
    validate_billing(data,catalog)
    validate_attachments(data)
    if data.get('attendance') != old.get('attendance'):
        validate_attendance(data.get('attendance', []))
    if data.get('staffing') != old.get('staffing'):
        validate_staffing(data.get('staffing', []), old.get('staffing', []))

def check_missed_time(visit):
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=visit['minutes'])
    check(visit_time(visit['start']) <= cutoff,
          'Wait until the appointment ends before marking it missed.', 409)

def change_missed(prior, row, original, role):
    """Use the existing cancelled stage so older clients still release the slot."""
    check(role in ('admin', 'reception') and prior,
          'Only reception or an administrator can correct an existing booking.', 403)
    if prior.get('missed') is True:
        check(row == dict(without(prior, 'missed'), stage='booked'),
              'Restore the missed booking before checking in.', 403)
        return dict(without(original, 'missed'), stage='booked')
    check(prior['stage']=='booked' and row.get('missed') is True and
          row == dict(prior, stage='cancelled', missed=True) and
          all(original[k]==default for k,default in VISIT_FIELDS.items()),
          'Mark only an unchanged booking with no check-in as missed.', 403)
    check_missed_time(original)
    return dict(original, stage='cancelled', missed=True)

def check_visit(prior,row,reception):
    allowed = ('arrived','cancelled') if reception else ('arrived','cancelled','finished')
    if prior is None:
        check(row['stage']=='booked' and all(row[k]==v for k,v in VISIT_FIELDS.items()),
              'Book the appointment first.',403)
        return
    phase = prior['stage']
    if prior==row:return
    error='Only clinicians can update an active treatment.' if reception else 'Check the appointment status.'
    mutable = ('stage','checkedInAt') if phase=='booked' else ('stage','startedAt','endedAt','examined')
    check(without(row,*mutable)==without(prior,*mutable),error,403)
    if phase=='booked':
        check(row['stage'] in ('arrived','cancelled') and
              (row['stage']=='arrived')==(row['checkedInAt'] is not None),error,403)
    else:
        check(not reception and phase=='arrived' and row['stage'] in allowed,error,403)
        check(prior['startedAt'] is None or prior['startedAt']==row['startedAt'],error,403)
        check((row['endedAt'] is not None)==(row['startedAt'] is not None and row['stage']!='arrived'))

def check_history(table,prior,row,user):
    events=row['history']
    past=prior['history'] if prior else []
    check(isinstance(events,list) and events[:len(past)]==past,'Saved history is locked.',403)
    if table=='attendance':
        check(len(events) == len(past) + 1, 'Record each attendance change separately.')
        event = events[-1]
        check(isinstance(event,dict) and set(event)=={'actor','at','reason','inAt','outAt'})
        check(len(text(event['reason'])) <= 240, 'Enter a reason of up to 240 characters.')
        changed_at = date(event['at'])
        check(event['at'].endswith('Z') and changed_at <= datetime.now(timezone.utc)
              and (not past or date(past[-1]['at']) <= changed_at),
              'Check the attendance history.')
        check((event['inAt'],event['outAt']) == (row['inAt'],row['outAt']),
              'Check the attendance history.')
        if prior:
            check(prior['dentist'] == row['dentist'], 'Cannot reassign attendance.',403)
            check(prior['outAt'] is None or row['outAt'] is not None, 'Cannot reopen a completed shift.')
            check((prior['inAt'],prior['outAt']) != (row['inAt'],row['outAt']),
                  'Change a clock-in or clock-out time.')
    elif table=='lab':
        if prior:
            changes=['stage','history']
            if prior['stage']=='Prescribed' and prior.get('blob') is None:
                changes.extend(('blob','filename','sha256'))
            check(without(prior,*changes)==without(row,*changes),'Saved prescriptions are locked.',403)
        review=bool(events and isinstance(events[-1],dict) and 'qc' in events[-1] and len(events)>len(past))
        check(len(events)==len(past)+int(not prior or prior['stage']!=row['stage'] or review),
              'Record each lab status separately.')
    elif prior:
        check(prior['patient']==row['patient'] and prior['date']==row['date']
              and len(events)==len(past)+1, 'Record the plan review in its history.')
        if row['status']!='draft':
            check(prior['status']=='draft' and
                  without(prior,'status','history')==without(row,'status','history'),
                  'Review the existing draft before changing its status.')
    for event in events[len(past):]:
        check(isinstance(event,dict))
        event['actor']=user

def claim_file(db,branch,user,table,row):
    blob=text(row['blob'])
    check(re.fullmatch('[a-f0-9]{48}',blob),'Missing upload. Attach this file again.',403)
    # Only a fresh upload owned by this account and branch can become a record.
    # Do not read an entire DICOM stack back out of SQLite to verify file sizes.
    column='data' if table=='lab' else 'length(data)'
    upload=db.execute(f"SELECT {column} FROM files WHERE key=? AND owner=? AND branch=? AND scope IS NULL",
                      (blob,user,branch)).fetchone()
    check(upload,'Missing upload. Attach this file again.',403)
    if table=='lab':
        check(len(upload[0])<=100*1024**2 and hashlib.sha256(upload[0]).hexdigest()==row['sha256'],
              'The scan has changed. Attach it again.')
    else:
        check(upload[0]==row['size'], 'The file size changed. Attach it again.')
    db.execute("UPDATE files SET scope=? WHERE key=?", (table,blob))

def merge_rows(db,branch,who,key,old,before,after,doctor_id):
    role,user=who['role'],who['user']
    prior=keyed(before,doctors=key=='doctors')
    rows=keyed(after,doctors=key=='doctors')
    check(prior.keys()<=rows.keys(),'Records cannot be deleted.')
    if key=='doctors':
        check(rows.keys()==prior.keys(),'Invite the doctor and wait for approval.',403)
    # Merge from the authoritative rows, never from a role's redacted snapshot.
    full=keyed(old.get(key,[]),doctors=key=='doctors')
    for ident,row in rows.items():
        previous=prior.get(ident)
        if previous==row:continue
        if key=='visits' and ('missed' in row or (previous and previous.get('missed'))):
            # Clients unaware of missed visits may omit the flag on round trips.
            if previous and previous.get('missed') and row==without(previous,'missed'):
                continue
            full[ident] = change_missed(previous, row, full.get(ident), role)
            audit(db, user, branch, ('Marked missed visit ' if row.get('missed') else
                                     'Restored missed visit ') + str(ident))
            continue
        if key=='coordination':
            if __package__:
                from . import coordination
            else:
                import coordination
            coordination.authorize(previous,row,user,role,doctor_id)
        if key=='leaveRequests':row['actor']=user
        if role=='doctor':
            if key=='visits':
                # Only the front desk can book/check in. An absent row may
                # already exist in another doctor's hidden schedule.
                check(previous and previous['stage']=='arrived' and previous['dentist']==doctor_id,
                      'Choose one of your checked-in visits.',403)
                check(not (row['stage']=='cancelled' and
                           (previous['startedAt'] is not None or row['startedAt'] is not None)),
                      'Finish the active treatment first.',403)
            elif key=='entries':
                check(row['dentist']==doctor_id, 'Record treatment as the signed-in doctor.',403)
        if previous is not None:
            check(key not in LOCKED and not (key=='plans' and previous['status']=='approved'),
                  'Saved records are locked.',403)
            if key=='stock':
                check(without(row,'quantity')==without(previous,'quantity'),
                      'Use stock movements to change the balance.',403)
        else:
            if key=='history':
                check('study' not in row and
                      text(row.get('category')).strip().casefold()!=STUDY_CATEGORY.casefold(),
                      'Use the studio review to save a measurement.',403)
            if key in ('tailan','annualResources','usage','payments','invoices','reminders'):row['actor']=user
            if key in ('tailan','annualResources'):
                check(ident == len(full) + 1, 'Refresh the report before saving.')
            if key in ('history','files'):row['author']=user
            if key=='usage' and role=='stock':
                check(row['kind']!='Treatment' and not {'patient','entry','tooth'}.intersection(row),
                      'Record treatment usage from the tooth chart.',403)
        if key=='patients' and role=='reception':
            check(without(row,'id','name','phone')==PATIENT_PRIVATE,
                  'Only a clinical account can change history.',403)
            row=dict(full.get(ident,PATIENT_PRIVATE),id=ident,name=row['name'],phone=row['phone'])
        if key=='visits':
            check_visit(previous,row,role=='reception')
            if previous and role=='reception':
                row=dict(full[ident],stage=row['stage'],checkedInAt=row['checkedInAt'])
        if key=='lab':
            if role=='doctor':
                check(row['dentist']==doctor_id and (previous is not None or ident not in full),
                      'Only change your own lab orders. Refresh the worklist.',403)
            check(role!='lab' or row['stage']!='Fitted','Only the clinical team can record fitting.',403)
            # Enforce QC at each new receipt, including jobs already in production.
            # Never rewrite a receipt or invent sign-off in a historical record.
            if previous and previous['stage']=='In production' and row['stage']=='Received':
                check(previous['history'][-1].get('qc')=='cleared',
                      'A technician must sign QC in Lab cases before receipt.',409)
            if previous and row['stage']=='Cancelled':
                check(not db.execute('SELECT 1 FROM passports WHERE branch=? AND labId=?',
                                     (branch,ident)).fetchone(),
                      'This case has an issued passport. Use its warranty record.',409)
            history=row.get('history')
            if isinstance(history,list) and history and isinstance(history[-1],dict) and 'qc' in history[-1]:
                check(role in ('admin','lab'),'Only laboratory staff may sign the inspection.',403)
                history[-1]['at']=datetime.now(timezone.utc).isoformat().replace('+00:00','Z')
        if key in ('lab','plans','attendance'):
            check_history(key,previous,row,user)
        if key=='files' or (key=='lab' and row.get('blob') is not None and
                             row['blob']!=(previous or {}).get('blob')):
            claim_file(db,branch,user,key,row)
        full[ident]=row
    return list(full.values())

def save(db,branch,who,body,doctor_id):
    role,user=who['role'],who['user']
    check(role!='patient','Patient access is read only.',403)
    rev,old=snapshot(db,branch)
    check(number(body['revision'])==rev,'Another change was saved. Refresh the hospital and review your changes.',409)
    current=visible(old,role,None,doctor_id)
    changes=normalize(body['clinic'])
    scopes=ROLES[role].split()
    check(isinstance(changes['tables'],dict) and not set(changes['tables']).difference(TABLES))
    updated=old.copy()
    changed=[]
    for key,scope in {**TABLES,'patients':'patients','visits':'schedule','entries':'records',
                      'catalog':'catalog','doctors':'catalog'}.items():
        before,after=(x['tables'].get(key,[]) if key in TABLES else x[key] for x in (current,changes))
        if after==before:continue
        check(scope in scopes,'This account cannot change '+key+'.',403)
        updated[key]=merge_rows(db,branch,who,key,old,before,after,doctor_id)
        changed.append(key)
    if 'doctors' in changed and floor_module().saved(db,branch,'clinic') is not None:
        before=keyed(old['doctors'],doctors=True)
        check(all(d['room']==before[d['id']]['room'] for d in updated['doctors']),
              'Change chair assignments in Schedule → 3D chairs → Edit layout.',409)
    validate(updated,old)
    if 'visits' in changed and db.execute('SELECT 1 FROM branches WHERE id<>?',(branch,)).fetchone():
        if __package__:
            from . import desk_flow
        else:
            import desk_flow
        desk_flow.check_shared_patient(db,branch,updated['visits'],old['visits'])
    db.execute("UPDATE branches SET data=? WHERE id=?",
               (json.dumps({k:v for k,v in updated.items() if k not in SHARED}),branch))
    db.execute("UPDATE settings SET rev=rev+1,shared=? WHERE id=1",
               (json.dumps({k:updated.get(k,[]) for k in SHARED}),))
    audit(db,user,branch,'Saved '+', '.join(changed))
    return {'revision':rev+1}

def study_fields(value, keys):
    check(isinstance(value, dict) and set(value) == set(keys.split()),
          'Check the studio report fields.')

def measured(value, lower, upper):
    # bool is an int subclass. JSON decoders may also accept NaN and infinities.
    check(type(value) in (int, float) and lower <= value <= upper and math.isfinite(value),
          'Check the studio measurement range.')
    return value

def study_summary(report, files):
    """Return plain text for older Flutter clients. Keep full precision in study.report."""
    check(isinstance(report, dict))
    kind = report.get('kind')
    if kind in ('rim', 'smile'):
        study_fields(report, 'kind view site angle first sensitivity radius')
        check(len(files) == 1 and files[0]['kind'] == 'photo', 'Choose one chart photo.')
        view, site = report['view'], report['site']
        check(view in (('smile',) if kind == 'smile' else ('front', 'left', 'right')))
        profile = view in ('left', 'right')
        check(site in (('superior', 'middle', 'inferior') if profile else ('',)))
        check(number(report['radius']) in (1, 2, 4, 8))
        angle = measured(report['angle'], -90, 90)
        target = 'Lip corners' if kind == 'smile' else 'Fox'
        reference = f'ala–tragus ({site})' if profile else 'interpupillary'
        lines = [f'{view.capitalize()} · {target} vs {reference} {angle:+.2f}° (clockwise +)']
        if report['first'] is not None:
            first = measured(report['first'], -90, 90)
            # Undirected lines coincide after a half-turn.
            delta = abs((angle - first + 90) % 180 - 90)
            lines.append(f'First {first:+.2f}°, repeat difference {delta:.2f}°')
        if report['sensitivity'] is not None:
            bound = measured(report['sensitivity'], 0, 90)
            lines.append(f"Sensitivity bound {bound:.2f}° at {report['radius']} px")
        else:
            lines.append(f"No usable sensitivity bound at {report['radius']} px")
    else:
        study_fields(report, 'kind axis tiltX tiltY step distances gap')
        check(kind == 'arch' and report['axis'] in ('+X', '-X', '+Y', '-Y', '+Z', '-Z'))
        pair = len(files) == 2
        jaws = [f['kind'] for f in files]
        check(jaws in (['upper'], ['lower'], ['upper', 'lower']) and
              all(f['name'].lower().endswith('.stl') for f in files),
              'Choose the original upper or lower STL, or an upper and lower pair in that order.')
        u = measured(report['tiltX'], -30, 30)
        v = measured(report['tiltY'], -30, 30)
        step = measured(report['step'], 0, 10)
        check(step > 1e-8)
        distances = report['distances']
        check(isinstance(distances, list) and (0 if pair else 1) <= len(distances) <= 8)
        lines = [f"Arch {'/'.join(jaws)} · axis {report['axis']}, U {u:+g}°, V {v:+g}°, grid {step:.5g} mm"]
        if distances:
            check(all(measured(d, 0, 4000) > 0 for d in distances))
            lines.append('3D chords ' + ', '.join(f'{d:.5g}' for d in distances) + ' mm')
        gap = report['gap']
        if pair:
            study_fields(gap, 'band within negative')
            band = measured(gap['band'], 0.05, 1)
            check(band in (0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 1))
            within = measured(gap['within'], 0, 4_000_000)
            negative = measured(gap['negative'], 0, 4_000_000)
            check(within + negative <= 4_000_000)
            lines.append(f'Projected area within 0–{band:g} mm = {within:.5g} mm², negative = {negative:.5g} mm²')
        else:
            check(gap is None, 'A gap review requires both scans.')
    return '. '.join(lines) + '. Evaluation only.'

def append_study(db, branch, who, body):
    """POST runs under BEGIN IMMEDIATE. Never write back a client chart snapshot."""
    study_fields(body, 'patient case files requestId report comment')
    patient = number(body['patient'])
    case = text(body['case'])
    comment = text(body['comment'], optional=True)
    markup = r'<[^>]*>|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]'
    check(len(case) <= 80 and len(comment) <= 600 and
          not re.search(markup, case) and not re.search(markup, comment),
          'Use plain text and a comment of at most 600 characters.')
    request_id = text(body['requestId'])
    check(re.fullmatch('[a-f0-9]{32}', request_id), 'Missing studio review identifier.')
    ids = body['files']
    check(isinstance(ids, list) and 1 <= len(ids) <= 2)
    check(len({number(i) for i in ids}) == len(ids), 'Choose distinct source files.')
    rev, shared = db.execute('SELECT rev, shared FROM settings WHERE id=1').fetchone()
    data = json.loads(shared)
    files = keyed(data.get('files', []))
    check(patient in keyed(data['patients']) and
          all(i in files and files[i]['patient'] == patient and files[i]['case'] == case for i in ids),
          'Reopen the selected patient and case to check the source files.')
    summary = study_summary(body['report'], [files[i] for i in ids])
    study = without(body, 'patient', 'case')
    author = who['user']
    history = data.setdefault('history', [])
    for row in history:
        prior = row.get('study')
        if isinstance(prior, dict) and prior.get('requestId') == request_id:
            check(row['author'] == author and row.get('branchId') == branch and
                  row['patient'] == patient and row.get('case') == case and prior == study,
                  'This review identifier was already used. Reopen the study.', 409)
            return dict(id=row['id'], revision=rev, duplicate=True)
    ident = number(max((row['id'] for row in history), default=0) + 1)
    now = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    if comment.strip():
        summary += '\n' + comment
    history.append(dict(id=ident, patient=patient, case=case, author=author, branchId=branch,
                        date=now, createdAt=now, category=STUDY_CATEGORY, text=summary, study=study))
    db.execute('UPDATE settings SET shared=?, rev=rev+1 WHERE id=1', (json.dumps(data),))
    audit(db, author, branch, 'Saved studio measurement')
    return dict(id=ident, revision=rev+1, duplicate=False)

BRIEFING_SLOT = BoundedSemaphore(1)

def ollama_request(path, payload, limit):
    """Direct loopback only. Never forward HTTP headers, proxy or redirect."""
    error = 'Cannot read the local Ollama response. Check the installed model and retry.'
    try:
        with closing(HTTPConnection('127.0.0.1', 11434, timeout=20)) as conn:
            conn.request('POST', path, json.dumps(payload).encode(), {'Content-Type': 'application/json'})
            response = conn.getresponse()
            check(response.status == 200, error, 503)
            raw = response.read(limit+1)
        check(len(raw) <= limit, error, 502)
        result = json.loads(raw)
        check(isinstance(result, dict) and 'error' not in result, error, 502)
        return result
    except (OSError, HTTPException, ValueError, RecursionError):
        raise Problem(error, 503) from None

def draft_briefing(counts, mongolian):
    model = os.environ.get('OYUDENT_OLLAMA_MODEL', '').strip()
    check(model, 'Briefing is off. Set OYUDENT_OLLAMA_MODEL to an installed local model and restart the hospital server.', 503)
    check(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,63}(?::[A-Za-z0-9][A-Za-z0-9_.-]{0,63})?', model)
          and 'cloud' not in model.lower(), 'Configure a local Ollama model name and optional tag.', 503)
    check(BRIEFING_SLOT.acquire(blocking=False), 'Another handover is in progress. Try again shortly.', 429)
    try:
        # Even a loopback Ollama daemon can expose cloud-backed aliases.
        # Send no counts until the daemon reports local model weights.
        info = ollama_request('/api/show', {'model':model}, 1024*1024)
        details = info.get('details')
        check(isinstance(details, dict) and details.get('format') in ('gguf','safetensors') and
              not any(d.get(k) for d in (info, details) for k in ('remote_host','remote_model')),
              'This model is not verified as local. Select an installed local model.', 503)
        language = 'Mongolian using Cyrillic' if mongolian else 'English'
        prompt = ('Write a short factual reception handover in ' + language +
                  ' using only today’s appointment counts below. Preserve each count. '
                  'Do not add names, explanations, advice, estimates or other details.\n' +
                  json.dumps(counts))
        result = ollama_request('/api/generate', {
            'model': model, 'prompt': prompt, 'stream': False, 'think': False,
            'options': {'temperature': 0, 'num_predict': 240},
        }, 65536)
        draft = result.get('response')
        check(result.get('done') is True and isinstance(draft, str) and draft.strip()
              and len(draft) <= 1200 and '<think>' not in draft.lower(),
              'The local model returned no usable draft. Review the schedule directly.', 502)
        return {'draft': draft.strip()}
    finally:
        BRIEFING_SLOT.release()

def briefing(db, branch, who, doctor_id, digest, mongolian):
    check(who['role'] in ('admin','reception') or (who['role']=='doctor' and doctor_id),
          'Schedule access is required for a handover.', 403)
    # Only these fixed keys and integer totals leave the server process.
    # Count appointments by scheduled start on the clinic host's calendar.
    today = datetime.now().date()
    counts = dict(booked=0, arrived=0, finished=0, cancelled=0)
    data = json.loads(db.execute('SELECT data FROM branches WHERE id=?', (branch,)).fetchone()[0])
    for visit in data['visits']:
        if who['role']=='doctor' and visit['dentist'] != doctor_id:
            continue
        if visit_time(visit['start']).astimezone().date() == today:
            counts[visit['stage']] += 1
    # End the GET snapshot before model I/O. Other chairs can write and
    # checkpoint the WAL during inference, including revoking this session.
    db.commit()
    draft = draft_briefing(counts, mongolian)
    active = db.execute("""SELECT 1 FROM sessions s JOIN accounts a ON s.user=a.user
        WHERE s.key=? AND s.expires>? AND a.active=1 AND a.user=? AND a.role=? AND a.branch=?""",
        (digest, time.time(), who['user'], who['role'], who['branch'])).fetchone()
    check(active and doctor_id==linked_doctor(db,who,branch), 'Sign in again to continue.', 401)
    return draft

def api(db,method,path,headers,body,phone=None,*,fiscal=False):
    try:
        return dispatch(db,method,path,headers,body,phone,fiscal=fiscal)
    except sqlite3.IntegrityError:
        raise Problem('That name is already in use.',409) from None
    except (KeyError,ValueError,IndexError,TypeError,AttributeError,OverflowError,RecursionError):
        raise Problem('Invalid record. Check the fields.') from None

def dispatch(db,method,path,headers,body,phone=None,*,fiscal=False):
    route=method+' '+path
    if route=='POST desk-submit':
        if __package__:
            from . import desk_public
        else:
            import desk_public
        return desk_public.submit(db,body)
    if route=='GET status':
        return {'setup':not db.execute("SELECT 1 FROM accounts LIMIT 1").fetchone()}
    if route in ('POST doctor-invitation/preview', 'POST doctor-invitation/respond'):
        return request_module().public_invitation(db,path,body)
    if route in ('POST login','POST setup'):
        if path=='setup':
            check(not db.execute('SELECT 1 FROM accounts LIMIT 1').fetchone(),'The hospital already has an administrator.',409)
            seed=normalize(body['clinic'])
            base={k:seed[k] for k in ('doctors','visits','entries','catalog')}
            validate(dict(base,patients=seed['patients']))
            db.execute('INSERT INTO settings VALUES(1,1,?)',(json.dumps({'patients':seed['patients']}),))
            db.execute("INSERT INTO branches VALUES(1,'Main clinic',?)",(json.dumps(base),))
            account(db,body,'admin',1,None)
        check(isinstance(body.get('password'),str) and len(body['password'])<=256,
              'Check your username and password.',401)
        user=db.execute("SELECT * FROM accounts WHERE user=? AND active=1",(text(body['user']).strip(),)).fetchone()
        hashed=password_hash(body['password'], user['salt'] if user else bytes(24))
        check(user and hmac.compare_digest(hashed,user['password']),'Check your username and password.',401)
        token=secrets.token_urlsafe(40)
        db.execute('DELETE FROM sessions WHERE expires<=?',(time.time(),))
        db.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),user['user'],time.time()+8*3600))
        audit(db,user['user'],user['branch'],'Signed in')
        return dict(user=user['user'],role=user['role'],patient=user['patient'],branch=user['branch'],
                    token=token,scopes=ROLES[user['role']].split())
    authorization=headers.get('Authorization','')
    check(authorization.startswith('Bearer '),'Sign in again to continue.',401)
    token=authorization.removeprefix('Bearer ')
    digest=hashlib.sha256(token.encode()).hexdigest()
    who=db.execute('SELECT a.* FROM accounts a JOIN sessions s ON s.user=a.user WHERE s.key=? AND s.expires>? AND a.active=1',
                   (digest,time.time())).fetchone()
    check(who,'Sign in again to continue.',401)
    user,role=who['user'],who['role']
    branch=number(int(headers.get('X-Oyudent-Branch',who['branch'])))
    admin=role=='admin'
    check(admin or branch==who['branch'],'This account belongs to another branch.',403)
    if route=='POST logout':
        db.execute('DELETE FROM sessions WHERE key=?',(digest,))
        return {}
    check(db.execute("SELECT 1 FROM branches WHERE id=?",(branch,)).fetchone(),'Unknown branch.',404)
    if route=='GET revision':
        return {'revision':db.execute('SELECT rev FROM settings WHERE id=1').fetchone()[0]}
    if route=='POST desk-links':
        if __package__:
            from . import desk_public
        else:
            import desk_public
        return desk_public.staff(db,body,who,branch)
    if path=='doctor-requests' or path.startswith('doctor-requests/'):
        check(role in ('admin','doctor'),'Only administrators and doctors can access doctor requests.',403)
        return request_module().staff_requests(db,method,path,body,who,branch)
    doctor_id=linked_doctor(db,who,branch)
    can_monitor=role in EQUIPMENT_ROLES
    can_supply=role in SUPPLY_ROLES
    if route=='GET state':
        rev,data=snapshot(db,branch)
        monitor=can_monitor and equipment_available()
        return dict(revision=rev,desktopVersion=DESKTOP_VERSION,doctorId=doctor_id,clinic=visible(data,role,who['patient'],doctor_id),
          receptionAvailable=role in ('admin','reception') and all(Path(__file__).with_name(name).is_file()
             for name in ('desk_flow.py','desk_payments.py','desk_public.py','desk_public.html')),
          reachableDentists=available_dentists(db,branch) if admin or role=='reception' else [],
          waitingCalls=waiting_calls(db,branch,data['visits'],doctor_id) if admin or role=='reception' or doctor_id else {},
          floors=floor_module().visible(db,branch,data,role,doctor_id),
          deskAvailability=desk_availability(data) if role in ('admin','reception') else [],
          **dental_review(db,branch,data,role,doctor_id),
          equipmentAvailable=monitor,
          careAvailable=monitor and Path(__file__).with_name('care.py').is_file(),
          overviewAvailable=(can_monitor or can_supply) and equipment_available(),
          supplyAvailable=can_supply and Path(__file__).with_name('supply.py').is_file(),
          financeAvailable=role in ('admin','billing') and Path(__file__).with_name('finance.py').is_file(),
          hrAvailable=admin and Path(__file__).with_name('hr.py').is_file(),
          doctorRequests=request_module().visible_requests(db,who,branch) if role in ('admin','doctor') else [],
          accounts=[dict(r) for r in db.execute('SELECT user,role,branch,patient,active FROM accounts ORDER BY user')] if admin else [],
          branches=[dict(r) for r in db.execute('SELECT id,name FROM branches WHERE id=? OR ? ORDER BY id',(branch,admin))],
          events=[dict(r) for r in db.execute('SELECT date,user,action FROM events WHERE branch=? ORDER BY id DESC LIMIT 40',(branch,))] if admin else [])
    check(role!='doctor' or doctor_id,'Approve your doctor invitation first.',403)
    if route=='POST desk-page':
        return page_dentist(db,who,branch,doctor_id,body)
    if path in ('desk-payments','desk-balances','desk-flow'):
        check(admin or role=='reception','Reception access required.',403)
        check(method in ('GET','POST') and (path!='desk-balances' or method=='GET'),'Unsupported action.',405)
        if path=='desk-flow':
            if __package__:
                from . import desk_flow
            else:
                import desk_flow
            return desk_flow.staff(db,method,body,who,branch)
        if __package__:
            from . import desk_payments
        else:
            import desk_payments
        if path=='desk-balances':
            return desk_payments.balances(db,who,branch)
        return desk_payments.staff(db,method,body,who,branch)
    if route=='POST dental-source':
        return save_dental_source(db,branch,who,doctor_id,body)
    if path=='floorplans':
        return floor_module().staff(db,method,body,who,branch,doctor_id)
    if route=='GET overview':
        check(can_monitor or can_supply, 'This account has no service summaries.', 403)
        check(equipment_available(), 'Service summaries are unavailable on this host.',503)
        return equipment_module().overview(db,branch,can_monitor,can_supply)
    if path=='shift-handover' or route=='GET shift-inbox':
        check(admin or role=='reception','Reception access required.',403)
        if __package__:
            from . import shift_handover
        else:
            import shift_handover
        if path=='shift-inbox':
            return dict(unread=shift_handover.unread(db,branch))
        return shift_handover.staff(db,method,body,who,branch)
    if path=='hr':
        check(admin,'No HR access.',403)
        if __package__:
            from . import hr
        else:
            import hr
        return hr.staff(db,method,body,who,branch)
    if path in ('finance','finance-codes','finance-pos','finance-tin'):
        check(admin or role=='billing','No Finance access.',403)
        if __package__:
            from . import finance, ebarimt
        else:
            import finance, ebarimt
        if path=='finance':
            return finance.staff(db,method,body,who,branch,allow_send=fiscal,digest=digest)
        if path=='finance-tin':
            check(admin and fiscal and method=='POST','Use the local Hospital administrator account.',403)
            check(isinstance(body,dict) and set(body)=={'registration'},'Provide the business registration only.')
            db.commit()
            try:
                return ebarimt.merchant_tin(body['registration'])
            except ValueError as exc:
                raise Problem(str(exc),422) from None
        check(admin and method=='GET','Only administrators can check fiscal settings.',403)
        if path=='finance-codes':
            db.commit()
            return ebarimt.lookup()
        check(fiscal,'The local POS check is available on the registered Hospital host.',403)
        settings=finance.settings_for(db,branch)
        check(settings,'Save the merchant settings first.')
        db.commit()
        return ebarimt.info(settings)
    if path=='supply':
        check(can_supply,'This account cannot access Smart Supply.',403)
        check(Path(__file__).with_name('supply.py').is_file(), 'Smart Supply is not installed.',503)
        if __package__:
            from . import supply
        else:
            import supply
        result = supply.staff(db,method,body,who,branch)
        module = sys.modules.get((__package__ + '.' if __package__ else '') + 'equipment')
        if module:
            result['lowReferences'] = module.stock_references(db, branch, method=='GET')
        return result
    if path in ('equipment','care'):
        check(can_monitor, 'This account cannot access equipment.',403)
        check(equipment_available(), 'Equipment is not installed on this hospital host.', 503)
        if path=='care':
            check(Path(__file__).with_name('care.py').is_file(), 'Equipment Care is not installed.',503)
            if __package__:
                from . import care
            else:
                import care
            return care.staff(db,method,body,who,branch)
        return equipment_module().staff(db,method,body,who,branch)
    if path=='passports' or path.startswith('passports/'):
        return passport_module().staff(db,method,path,body,who,branch,doctor_id,phone)
    if route=='POST study':
        check(admin or role=='doctor','Only clinical staff can sign a studio review.',403)
        return append_study(db,branch,who,body)
    if route in ('GET briefing','GET briefing/mn'):
        return briefing(db, branch, who, doctor_id, digest, path.endswith('/mn'))
    if path.startswith('phone/'):
        check(admin or role=='doctor','Only clinical staff can request a photo.',403)
        check(phone is not None,'Start the main server to receive photos.',503)
        return phone.staff(method,path,digest,branch)
    if route=='POST save':return save(db,branch,who,body,doctor_id)
    if route=='POST blob' or re.fullmatch(r'blob/[a-f0-9]{48}',path):
        check(role in ('admin','doctor','lab'),'This account cannot use attachments.',403)
        if route=='POST blob':
            check(isinstance(body,bytes) and 0<len(body)<=MAX_FILE)
            key=secrets.token_hex(24)
            db.execute("INSERT INTO files VALUES(?,?,?,NULL,?)",(key,branch,user,body))
            return {'key':key}
        key=path.split('/')[1]
        if method=='DELETE':
            db.execute("DELETE FROM files WHERE key=? AND owner=? AND branch=? AND scope IS NULL",(key,user,branch))
            return {}
        check(method=='GET')
        blob=db.execute("SELECT data,scope FROM files WHERE key=? AND ((branch=? AND scope='lab') OR (scope='files' AND ?))",
                        (key,branch,role in ('admin','doctor'))).fetchone()
        check(blob,'Attachment unavailable.',404)
        if role=='doctor' and blob['scope']=='lab':
            _,clinic=snapshot(db,branch)
            check(any(r['dentist']==doctor_id and r.get('blob')==key for r in clinic.get('lab',[])),
                  'Attachment unavailable.',404)
        return blob[0]
    check(admin,'Only an administrator can manage accounts and branches.',403)
    if route=='POST branch':
        name=body['name'].strip()
        check(1<=len(name)<=80,'Enter a branch name.')
        _,data=snapshot(db,branch)
        # Seed the same starter directory. Joined doctors approve each branch independently.
        doctors=[d for d in data['doctors'] if not d['id'].startswith('member-')]
        check(doctors, 'A branch needs a starter doctor.')
        new=dict(catalog=data['catalog'],doctors=doctors,entries=[],visits=[])
        db.execute("INSERT INTO branches(name,data) VALUES(?,?)",(name,json.dumps(new)))
        audit(db,user,branch,'Created branch '+name)
    elif route=='POST account':
        bid=number(body['branch'])
        snapshot(db,bid)
        request_module().check_available(db,body['user'])
        account(db,body,body['role'],bid,body.get('patient'))
        audit(db,user,branch,'Added account '+body['user'])
    elif route=='POST active':
        name=text(body['user']).strip()
        check(type(body['active']) is bool)
        check(name.casefold()!=user.casefold(),'You cannot disable your own account.')
        changed=db.execute("UPDATE accounts SET active=? WHERE user=?",(int(body['active']),name))
        check(changed.rowcount==1,'Unknown account.',404)
        db.execute("DELETE FROM sessions WHERE user=? COLLATE NOCASE",(name,))
        if not body['active'] and db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_links'").fetchone():
            db.execute("DELETE FROM desk_links WHERE issuer=? COLLATE NOCASE", (name,))
        audit(db,user,branch,('Enabled ' if body['active'] else 'Disabled ')+name)
    else:raise Problem('Unknown action.',404)
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    return {}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def respond(self,status,data):
        binary=isinstance(data,bytes)
        payload=data if binary else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/octet-stream' if binary else 'application/json')
        self.send_header('Content-Length',str(len(payload)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        if self.headers.get('Origin') in getattr(self.server,'local_origins',('http://127.0.0.1:8791','http://localhost:8791')):
            self.send_header('Access-Control-Allow-Origin',self.headers['Origin'])
            self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type, X-Oyudent-Branch')
            self.send_header('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS')
        self.end_headers()
        self.wfile.write(payload)

    def handle_request(self):
        try:
            check(self.headers.get('Host')=='127.0.0.1:'+str(self.server.server_port),'Local requests only.',403)
            loopback='http://127.0.0.1:'+str(self.server.server_port)
            check((self.path=='/api/desk-submit' and self.headers.get('Origin')==loopback) or
                  self.headers.get('Origin') in (None,*getattr(self.server,'local_origins',('http://127.0.0.1:8791','http://localhost:8791'))),
                  'Open the Flutter web app at http://127.0.0.1:8791.',403)
            check(self.path.startswith('/api/'))
            if self.path=='/api/desk-screen' and self.command=='GET':
                if __package__:
                    from . import desk_public
                else:
                    import desk_public
                return desk_public.page(self)
            if self.command=='OPTIONS':return self.respond(200,{})
            length=int(self.headers.get('Content-Length',0))
            if self.path=='/api/desk-submit':
                check(length<=16384,'Response too large.',413)
            check(0<=length<=(MAX_FILE if self.path=='/api/blob' else 16*1024**2),'File or record too large.',413)
            payload=self.rfile.read(length)
            if self.path!='/api/blob':
                if self.command=='POST':check(self.headers.get_content_type()=='application/json')
                payload=json.loads(payload or b'{}')
            with closing(sqlite3.connect(self.server.database,timeout=10)) as db:
                db.row_factory=sqlite3.Row
                with db:
                    if self.command!='GET': db.execute('BEGIN IMMEDIATE')
                    else: db.execute('BEGIN')
                    answer=api(db,self.command,self.path[5:],self.headers,payload,getattr(self.server,'phone',None),
                               fiscal=bool(getattr(self.server,'fiscal',False) and self.client_address[0]=='127.0.0.1'))
                    if self.path=='/api/desk-links' and 'token' in answer:
                        origin=getattr(getattr(self.server,'phone',None),'origin',None) or loopback
                        answer['url']=origin+'/api/desk-screen#'+answer.pop('token')
                    if self.command=='GET' and self.path=='/api/passports':
                        # Only the host can select the read-only certificate listener.
                        origin = getattr(self.server, 'passport_origin', None)
                        if origin:
                            answer['baseUrl'] = origin
            self.respond(200,answer)
        except Problem as err:self.respond(err.status,dict(error=str(err)))
        except sqlite3.IntegrityError:self.respond(409,dict(error='That name is already in use.'))
        except (KeyError,ValueError,IndexError,TypeError,AttributeError,OverflowError,RecursionError):self.respond(400,dict(error='Invalid record. Check the fields.'))
        except sqlite3.Error:self.respond(503,dict(error='Database unavailable. Refresh and retry.'))
    do_GET=do_POST=do_DELETE=do_OPTIONS=handle_request

if __name__=='__main__':
    sys.modules.setdefault('hospital', sys.modules[__name__])
    # The bundled Windows Python can omit the script directory from sys.path.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    parser=argparse.ArgumentParser()
    parser.add_argument('--database',type=Path,default=Path.home()/'.oyudent'/'hospital.sqlite')
    parser.add_argument('--backup',type=Path)
    args=parser.parse_args()
    os.umask(0o077)
    if args.backup:
        try:
            backup(args.database, args.backup)
        except (OSError, sqlite3.Error) as err:
            parser.error(str(err))
    else:
        args.database.parent.mkdir(parents=True,exist_ok=True)
        init(args.database)
        server=AddressHTTPServer(('127.0.0.1',8795),Handler)
        server.database=args.database
        print('Oyudent shared test workspace on 127.0.0.1:8795',flush=True)
        server.serve_forever()
