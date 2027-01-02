"""Reception work list, minimal branch availability and staff-reviewed reservations.

The scheduling tables remain authoritative. The desk stores follow-up tasks and
message outcomes separately, never message bodies or any clinical chart data.
"""
from datetime import datetime, timedelta
import json
import re

if __package__:
    from . import hospital as h
else:
    import hospital as h


def _now():
    return datetime.now().replace(microsecond=0)


def _at(visit):
    return h.visit_time(visit['start']).astimezone().replace(tzinfo=None)


def _check_window(start, end, other, duration):
    return start < other + timedelta(minutes=duration) and end > other


def _other_visits(db, branch, patient_ids):
    if not patient_ids:
        return
    for row in db.execute('SELECT data FROM branches WHERE id<>?', (branch,)):
        for v in json.loads(row[0])['visits']:
            if v['patient'] in patient_ids and v['stage'] != 'cancelled':
                yield v


def check_shared_patient(db, branch, visits, old):
    """IDs in settings.shared.patients identify the same person in all branches."""
    def signature(v):
        return v['patient'], v['start'], v['minutes'], v['stage']
    previous = {v['id']:signature(v) for v in old}
    new = [v for v in visits if v['stage'] in ('booked', 'arrived') and
           previous.get(v['id']) != signature(v)]
    if not new:
        return
    by_patient = {}
    for v in new:
        start = h.visit_time(v['start'])
        by_patient.setdefault(v['patient'], []).append((start, start + timedelta(minutes=v['minutes'])))
    for v in _other_visits(db, branch, by_patient):
        when = h.visit_time(v['start'])
        h.check(not any(_check_window(start, end, when, v['minutes'])
                        for start, end in by_patient[v['patient']]),
                'The patient has a conflicting appointment. Choose another time.', 409)


def _directory(db):
    result = []
    for row in db.execute('SELECT id,name,data FROM branches ORDER BY id'):
        raw = json.loads(row[2])
        doctors = [dict(id=d['id'],name=d['name'],room=d.get('room',''),specialty=d.get('specialty',''))
                   for d in raw['doctors'] if (d.get('room') or '').strip()]
        catalog = [dict(id=r['id'],name=r['name'],minutes=r['minutes']) for r in raw['catalog']]
        result.append(dict(id=row[0],name=row[1],doctors=doctors,catalog=catalog))
    return result


class Calendar:
    """Read-only view of available slots. Never return other branches' visits."""
    def __init__(self, db, target, clinic, now):
        self.db, self.target, self.now = db, target, now
        self.doctors = {d['id']:d for d in clinic['doctors'] if d['room'].strip()}
        self.catalog = {r['id']:r for r in clinic['catalog']}
        self.windows = {(r['dentist'], r['day']):r for r in h.desk_availability(clinic,now.date())}
        self.chairs = h.floor_module().by_doctor(h.floor_module().current(db,target,clinic['doctors']))
        self.reserved = {}
        self.imported = set()
        for v in clinic['visits']:
            if v['stage'] == 'cancelled':
                continue
            for key in (('patient',v['patient']), ('dentist',v['dentist']),
                        ('chair',self.doctor_room(v['dentist']))):
                self.reserved.setdefault(key,[]).append((_at(v),v['minutes']))

    def doctor_room(self, ident):
        return self.doctors.get(ident,{}).get('room','').strip().casefold()

    def add_external(self, patients):
        ids = set(patients)-self.imported
        for v in _other_visits(self.db, self.target, ids):
            self.reserved.setdefault(('patient',v['patient']),[]).append((_at(v),v['minutes']))
        self.imported.update(ids)

    def slot(self, patient, doctor, service, start):
        if start <= self.now or doctor not in self.chairs or doctor not in self.doctors or service not in self.catalog:
            return
        day = start.date().isoformat()
        plan = self.windows.get((doctor,day))
        shift = plan['shift'] if plan else [540,1080]
        if not shift:
            return
        minutes = self.catalog[service]['minutes']
        first = start.hour*60+start.minute
        last = first + minutes
        gap = plan and plan.get('leave')
        if first<shift[0] or last>shift[1] or (gap and first<gap[1] and last>gap[0]):
            return
        end = start+timedelta(minutes=minutes)
        for key in (('patient',patient), ('dentist',doctor), ('chair',self.doctor_room(doctor))):
            if any(_check_window(start,end,other,duration) for other,duration in self.reserved.get(key,())):
                return
        return dict(target=self.target,doctor=doctor,patient=patient,service=service,
                    start=start.isoformat(timespec='minutes'),minutes=minutes,known=bool(plan))

    def search(self, patient, doctor, service, day, minute):
        self.add_external([patient])
        doctors = [doctor] if doctor else list(self.doctors)
        out = []
        for m in range(((minute+14)//15)*15, 1440, 15):
            start = day+timedelta(minutes=m)
            for d in doctors:
                slot = self.slot(patient,d,service,start)
                if slot:
                    out.append(slot)
                    if len(out)>=36:
                        return out
        return out


def _load(db, branch):
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_flow'").fetchone():
        row = db.execute('SELECT revision,data FROM desk_flow WHERE branch=?',(branch,)).fetchone()
        if row:
            return row[0], json.loads(row[1])
    return 0, dict(waitlist=[],callbacks=[],delay={},confirmed=[],logs=[])


def _store(db, branch, seq, data):
    db.execute('CREATE TABLE IF NOT EXISTS desk_flow(branch INTEGER PRIMARY KEY,revision INTEGER,data TEXT)')
    db.execute('INSERT OR REPLACE INTO desk_flow VALUES(?,?,?)',(branch,seq,json.dumps(data)))


def _find(rows, ident, message='Refresh the desk before continuing.'):
    value = next((r for r in rows if r['id']==ident),None)
    h.check(value is not None, message, 409)
    return value


def _day(value, now):
    day = h.date(value,day=True)
    h.check(now.date()<=day.date()<=now.date()+timedelta(days=30), 'Choose a date in the next 31 days.')
    return day


def _matches(db, branch, clinic, waitlist, now):
    vacancies = [v for v in clinic['visits'] if v['stage']=='cancelled' and not v.get('missed')
                 and now<_at(v) and _at(v).date()<=now.date()+timedelta(days=30)]
    if not waitlist or not vacancies:
        return []
    calendar = Calendar(db,branch,clinic,now)
    calendar.add_external(w['patient'] for w in waitlist)
    results = []
    seen = set()
    for v in sorted(vacancies,key=_at):
        start = _at(v)
        stamp = start.isoformat(timespec='minutes')
        if start.second or start.microsecond or (v['dentist'],stamp) in seen:
            continue
        matches = []
        for w in waitlist:
            if w['patient']==v['patient'] or (w['doctor'] and w['doctor']!=v['dentist']):
                continue
            if not w['from'] <= stamp[:10] <= w['through']:
                continue
            slot = calendar.slot(w['patient'],v['dentist'],w['service'],start)
            if slot and slot['minutes']<=v['minutes']:
                matches.append(w['id'])
        if matches:
            results.append(dict(visit=v['id'],matches=matches,start=stamp,doctor=v['dentist'],
                                known=slot_known(calendar,v['dentist'],stamp[:10])))
            seen.add((v['dentist'],stamp))
    return results


def slot_known(calendar, doctor, day):
    return (doctor,day) in calendar.windows


def _read(db, branch, clinic, data, now):
    day = now.date().isoformat()
    tomorrow = (now.date()+timedelta(days=1)).isoformat()
    booked = sorted([v for v in clinic['visits'] if v['stage']=='booked' and _at(v)>now],key=_at)
    confirmed = [v['id'] for v in booked if v['id'] in data['confirmed']]
    reminded = {m['visit'] for m in data['logs'] if m['kind']=='reminder' and m['status']=='sent'}
    waitlist = [w for w in data['waitlist'] if w['through']>=day]
    openings = _matches(db,branch,clinic,waitlist,now)
    callbacks = sorted(data['callbacks'],key=lambda c:c['due'])
    delays = []
    for doctor, info in data['delay'].items():
        if info['day'] == day and info['minutes']:
            visits = [v['id'] for v in booked if v['dentist']==doctor and _at(v).date()==now.date()]
            delays.append(dict(doctor=doctor,minutes=info['minutes'],visits=visits))
    unconfirmed = [v['id'] for v in booked if _at(v).date().isoformat()==tomorrow and v['id'] not in confirmed]
    counts = dict(unconfirmed=len(unconfirmed),callbacks=len(callbacks),waiting=len(waitlist),
                  delayed=sum(len(x['visits']) for x in delays),openings=len(openings))
    return dict(day=day,tomorrow=tomorrow,now=now.isoformat(timespec='seconds'),
                confirmed=confirmed,unconfirmed=unconfirmed,reminded=sorted(reminded),
                waitlist=waitlist,callbacks=callbacks,delays=delays,cancellations=openings,
                summary=counts,messages=data['logs'][-100:][::-1])


def summary(db, branch):
    _, data = _load(db,branch)
    return _read(db, branch, h.snapshot(db,branch)[1], data, _now())['summary']


def _schedule(db, branch, who, clinic, data, state, now, body):
    target = h.number(body['target'])
    patient = h.number(body['patient'])
    _find(clinic['patients'],patient)
    service = h.number(body['service'])
    doctor = h.text(body['doctor'],optional=True)
    rev, destination = h.snapshot(db,target)
    calendar = Calendar(db,target,destination,now)
    h.check(service in calendar.catalog and (not doctor or doctor in calendar.doctors),
            'Choose a service and a doctor with a chair.')
    if body['action']=='search':
        day = _day(body['day'],now)
        minute = h.number(body['minute'],0,1439)
        return {'slots':calendar.search(patient,doctor,service,day,minute)}
    stamp = h.text(body['start'])
    h.check(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d',stamp))
    _day(stamp[:10],now)
    start = h.date(stamp+':00')
    calendar.add_external([patient])
    slot = calendar.slot(patient,doctor,service,start)
    h.check(slot and (slot['known'] or body.get('verified') is True),
            'That slot is unavailable or the shift needs verification.',409)
    wait = h.number(body.get('wait',0),0)
    if wait:
        entry = _find(state['waitlist'],wait)
        h.check(target==branch and patient==entry['patient'] and service==entry['service']
                and (not entry['doctor'] or doctor==entry['doctor'])
                and entry['from']<=stamp[:10]<=entry['through'],'Check the waiting list request.',409)
        data['waitlist'].remove(entry)
    visible = h.visible(destination,who['role'],None)
    ident = 1+max((v['id'] for v in destination['visits']),default=0)
    visit = dict(id=ident,patient=patient,dentist=doctor,service=calendar.catalog[service]['name'],
                 start=start.isoformat(timespec='milliseconds'),minutes=slot['minutes'],stage='booked',
                 **h.VISIT_FIELDS)
    visible['visits'].append(visit)
    # Build the sole permitted mutation on the server. The requester cannot pass
    # a clinic snapshot, edit another branch's chart or read another visit.
    h.save(db,target,who,dict(revision=rev,clinic=visible),None)
    return {'reserved':dict(slot,id=ident)}


def _message(state, data, clinic, body, seq, now, actor):
    kind = body['kind']
    h.check(kind in ('reminder','delay','offer','callback','followup'))
    visit, item = h.number(body.get('visit',0),0),h.number(body.get('item',0),0)
    if kind=='offer':
        person = _find(state['waitlist'],item)['patient']
        h.check(any(r['visit']==visit and item in r['matches'] for r in state['cancellations']),
                'This opening has changed.',409)
    elif kind=='callback':
        person = _find(state['callbacks'],item)['patient']
        h.check(not visit)
    else:
        v = _find(clinic['visits'],visit)
        person = v['patient']
        h.check(not item)
        if kind=='reminder':
            h.check(v['stage']=='booked' and _at(v)>now,'The booking has changed.',409)
        if kind=='delay':
            h.check(any(visit in r['visits'] for r in state['delays']),'This delay has changed.',409)
        if kind=='followup':
            h.check(v['stage'] in ('finished','cancelled','arrived','booked'))
    h.check(person==h.number(body['patient']),'Review the recipient.',409)
    if body['action']=='sent':
        h.check(any(r['id']==seq-1 and r['actor']==actor and r['status']=='approved' and
                    (r['kind'],r['visit'],r['item'])==(kind,visit,item) for r in data['logs']),
                'Review and approve the current message before marking it sent.',409)
    event = dict(id=seq,actor=actor,at=now.isoformat(timespec='seconds'),kind=kind,patient=person,
                 visit=visit,item=item,status='sent' if body['action']=='sent' else 'approved')
    data['logs'].append(event)


def staff(db, method, body, who, branch):
    h.check(who['role']=='admin' or (who['role']=='reception' and who['branch']==branch),
            'Only reception and administrators can use the front desk.',403)
    h.check(method in ('GET','POST'),'Unknown action.',405)
    rev, clinic = h.snapshot(db,branch)
    seq, data = _load(db,branch)
    now = _now()
    state = _read(db,branch,clinic,data,now)
    output = {}
    if method=='POST':
        h.check(isinstance(body,dict) and body.get('version')==f'{branch}:{seq}' and
                body.get('revision')==rev and body.get('dayKey')==state['day'],
                'The schedule or desk changed. Refresh and review.',409)
        action = body['action']
        new = seq+1
        if action in ('book','search'):
            output = _schedule(db,branch,who,clinic,data,state,now,body)
            if action=='search':
                return output
            rev, clinic = h.snapshot(db,branch)
        elif action=='confirm':
            ident = h.number(body['visit'])
            row = _find(clinic['visits'],ident)
            h.check(row['stage']=='booked' and _at(row)>now,'Review the current booking.',409)
            h.check(type(body['value']) is bool and (ident in data['confirmed'])!=body['value'],
                    'Confirmation already updated.',409)
            if body['value']:
                data['confirmed'].append(ident)
            else:
                data['confirmed'].remove(ident)
        elif action=='delay':
            doctor=h.text(body['doctor'])
            _find(clinic['doctors'],doctor)
            data['delay'][doctor] = dict(day=state['day'],minutes=h.number(body['minutes'],0,180))
        elif action=='wait':
            patient, service = h.number(body['patient']),h.number(body['service'])
            _find(clinic['patients'],patient)
            _find(clinic['catalog'],service)
            first, last = body['from'],body['through']
            h.check(_day(first,now)<=_day(last,now),'Check the waiting list dates.')
            doctor = h.text(body['doctor'],optional=True)
            if doctor:
                _find(clinic['doctors'],doctor)
            h.check(not any(w['patient']==patient and w['service']==service and
                            (not doctor or not w['doctor'] or doctor==w['doctor']) and
                            w['from']<=last and w['through']>=first for w in state['waitlist']),
                    'This patient is already waiting for this service.',409)
            data['waitlist'].append({'id':new,'patient':patient,'doctor':doctor,'service':service,
                                     'from':first,'through':last})
        elif action=='callback':
            patient = h.number(body['patient'])
            _find(clinic['patients'],patient)
            note = h.text(body.get('note',''),optional=True).strip()
            h.check(len(note)<=180 and (not note or note.isprintable()),'Use a short desk note.')
            due = h.text(body['due'])
            h.check(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d',due))
            _day(due[:10],now)
            h.check(h.date(due+':00')>=now.replace(second=0),'Choose a future callback.')
            h.check(not any(r['patient']==patient and r['due']==due for r in state['callbacks']),
                    'This callback is already listed.',409)
            data['callbacks'].append(dict(id=new,patient=patient,due=due,note=note))
        elif action in ('close-wait','close-call'):
            group = 'waitlist' if action=='close-wait' else 'callbacks'
            data[group].remove(_find(state[group],h.number(body['id'])))
        elif action in ('approve','sent'):
            _message(state,data,clinic,body,new,now,who['user'])
        else:
            raise h.Problem('Unknown desk action.')
        data['waitlist'] = [w for w in data['waitlist'] if w['through']>=state['day']]
        _store(db,branch,new,data)
        h.audit(db,who['user'],branch,'Reception · '+action+' #'+str(new))
        seq = new
        state = _read(db,branch,clinic,data,now)
    return dict(state,revision=rev,version=f'{branch}:{seq}',branches=_directory(db),**output)
