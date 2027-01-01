"""Branch floor plans and staff-confirmed presence. Contains no video or patient details."""
from datetime import datetime, timedelta, timezone
import json
import math
import re
import time

if __package__:
    from . import hospital as h
else:
    import hospital as h

CHAIRS = {'general','implant','ortho','pediatric','surgery','other'}
TTL = 30 * 60
EPS = 1e-7


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS floorplans (
        branch INTEGER NOT NULL, kind TEXT NOT NULL, layout TEXT NOT NULL,
        PRIMARY KEY(branch,kind))""")
    db.execute("""CREATE TABLE IF NOT EXISTS room_checks (
        branch INTEGER NOT NULL, chair TEXT NOT NULL, status TEXT NOT NULL,
        checked INTEGER NOT NULL, PRIMARY KEY(branch,chair))""")


def saved(db, branch, kind):
    row = db.execute("SELECT layout FROM floorplans WHERE branch=? AND kind=?", (branch,kind)).fetchone()
    return json.loads(row[0]) if row else None


def initial(doctors):
    groups = {}
    for d in doctors:
        name = d['room'].strip()
        key = ('room', name.casefold()) if name else ('doctor', d['id'])
        groups.setdefault(key, dict(name=name or d['name'], doctorIds=[]))['doctorIds'].append(d['id'])
    count = min(40, len(groups))
    columns = max(2, math.ceil(math.sqrt(count)))
    rows = max(1, math.ceil(count / columns))
    items, walls, names = [], [], set()
    for n, group in enumerate(list(groups.values())[:count]):
        name = group['name'][:60]
        if name.casefold() in names:
            name = name[:52] + ' ' + str(n+1)
            while name.casefold() in names:
                name += '+'
        names.add(name.casefold())
        items.append(dict(id='chair-'+str(n+1), type='general', name=name, doctorIds=group['doctorIds'],
                          x=2+4*(n%columns), z=2.2+4.4*(n//columns), angle=0, deviceId=''))
    for x in range(1, columns):
        for z in range(rows):
            walls.append(dict(id='divider-'+str(len(walls)+1), x1=4*x, z1=4.4*z,
                              x2=4*x, z2=4.4*z+2.8))
    return dict(kind='clinic',width=4*columns,depth=round(4.4*rows,2),walls=walls,items=items)


def by_doctor(layout):
    return {key:item for item in layout['items'] for key in item['doctorIds']}


def current(db, branch, doctors):
    layout = saved(db, branch, 'clinic')
    if layout is None:
        return initial(doctors)
    # Newly invited dentists can join an existing named chair on acceptance.
    assignments = {}
    for d in doctors:
        assignments.setdefault(d['room'].strip().casefold(), []).append(d['id'])
    for item in layout['items']:
        item['doctorIds'] = assignments.get(item['name'].casefold(), [])
    return layout


def visible(db, branch, data, role, doctor_id):
    result = {}
    if role in ('admin','reception') or (role=='doctor' and doctor_id):
        layout = current(db, branch, data['doctors'])
        if role == 'doctor':
            layout['items'] = [dict(item,doctorIds=[doctor_id]) for item in layout['items']
                               if doctor_id in item['doctorIds']]
        visible_ids = {item['id'] for item in layout['items']}
        result['clinic'] = layout
        result['presence'] = [dict(id=row[0],status=row[1],checked=row[2],expires=row[2]+TTL)
                              for row in db.execute('SELECT chair,status,checked FROM room_checks WHERE branch=? AND checked>?',
                                                    (branch,time.time()-TTL)) if row[0] in visible_ids]
    if role in ('admin','lab') or (role == 'doctor' and doctor_id):
        result['lab'] = saved(db, branch, 'lab')
    return result


def num(value, low, high):
    h.check(type(value) in (float,int) and low <= value <= high, 'Check the floor dimensions and positions.')
    return value


def intersects(wall, box):
    # Clip against the open interior. A wall along an item's edge is allowed.
    lo, hi = 0., 1.
    for axis, start, end in [('x',box[0],box[2]),('z',box[1],box[3])]:
        a = wall[axis+'1']
        delta = wall[axis+'2']-a
        if abs(delta) < EPS:
            if a <= start+EPS or a >= end-EPS:
                return False
        else:
            limits = sorted(((start+EPS-a)/delta, (end-EPS-a)/delta))
            lo, hi = max(lo,limits[0]), min(hi,limits[1])
    return lo <= hi


def validate(layout, doctors, devices):
    h.check(isinstance(layout,dict) and set(layout)=={'kind','width','depth','items','walls'}, 'Invalid floor plan.')
    kind = layout['kind']
    h.check(kind in ('clinic','lab'))
    width, depth = num(layout['width'],4,30),num(layout['depth'],4,30)
    items,walls = layout['items'],layout['walls']
    h.check(isinstance(items,list) and len(items)<=40 and isinstance(walls,list) and len(walls)<=60,
            'Maximum 40 stations and 60 wall segments.')
    ids,names,assigned,boxes = set(),set(),set(),[]
    for row in walls+items:
        h.check(isinstance(row,dict) and re.fullmatch('[a-zA-Z0-9_-]{1,64}', row['id'])
                and row['id'] not in ids,'Use a unique ID for each item and wall.')
        ids.add(row['id'])
    for wall in walls:
        h.check(set(wall)=={'id','x1','x2','z1','z2'})
        x1,x2 = [num(wall[key],0,width) for key in ('x1','x2')]
        z1,z2 = [num(wall[key],0,depth) for key in ('z1','z2')]
        h.check(math.hypot(x2-x1,z2-z1)>=.5-EPS,'Walls must be at least 0.5 m long.')
    for item in items:
        h.check(set(item)=={'id','name','type','angle','x','z','doctorIds','deviceId'})
        name = h.text(item['name']).strip()
        h.check(name and len(name)<=60 and name.isprintable() and name.casefold() not in names,
                'Use a unique name of up to 60 characters.')
        item['name'] = name
        names.add(name.casefold())
        angle = item['angle']
        h.check(type(angle) is int and angle in (0,90,180,270))
        x,z = num(item['x'],0,width),num(item['z'],0,depth)
        dx,dz = .8,1.2 if kind=='clinic' else .6
        if angle in (90,270):
            dx,dz = dz,dx
        box = (x-dx,z-dz,x+dx,z+dz)
        h.check(box[0]>=-EPS and box[1]>=-EPS and box[2]<=width+EPS and box[3]<=depth+EPS,
                'Keep each station inside the room.')
        h.check(not any(min(box[2],b[2])-max(box[0],b[0])>EPS and
                        min(box[3],b[3])-max(box[1],b[1])>EPS for b in boxes),'Stations cannot overlap.')
        h.check(not any(intersects(w,box) for w in walls),'Move the wall or station so they do not overlap.')
        boxes.append(box)
        if kind=='clinic':
            h.check(item['type'] in CHAIRS and item['deviceId']=='' and isinstance(item['doctorIds'],list))
            for ident in item['doctorIds']:
                h.check(ident in doctors and ident not in assigned,'Assign each dentist to only one chair.')
                assigned.add(ident)
        else:
            d = item['deviceId']
            h.check(d in devices and d not in assigned and item['doctorIds']==[] and item['type']==devices[d],
                    'Link each machine to a different registered device.')
            assigned.add(d)


def apply_assignments(db, branch, data, layout):
    previous = current(db,branch,data['doctors'])
    old = by_doctor(previous)
    after = by_doctor(layout)
    prior_items = {c['id']:c for c in previous['items']}
    def location(c):
        return (c['x'], c['z'], c['angle'], sorted(c['doctorIds']))
    stable = {c['id'] for c in layout['items'] if c['id'] in prior_items
              and location(c)==location(prior_items[c['id']])}
    changed = {d for d in old.keys()|after.keys() if old.get(d,{}).get('id')!=after.get(d,{}).get('id')}
    now = datetime.now(timezone.utc)
    for v in data['visits']:
        d = v['dentist']
        if v['stage']=='arrived' and v['startedAt'] and d in old:
            h.check(old[d]['id'] in stable,'Finish the active treatment before moving this chair.',409)
        if d not in changed:
            continue
        if v['stage']=='arrived':
            h.check(False,'Finish the checked-in visit before moving this dentist.',409)
        if v['stage']=='booked' and h.visit_time(v['start'])+timedelta(minutes=v['minutes'])>now:
            h.check(d in after,'Reassign the dentist with upcoming appointments to another chair first.',409)
    names = {item['name'].casefold() for item in layout['items']}
    for d in data['doctors']:
        if d['id'] in after:
            d['room'] = after[d['id']]['name']
        elif d['id'] in old:
            d['room'] = ''
        else:
            # An unmapped room belongs to the roster, not this floor edit.
            # current() joins by name, so it must not acquire a chair implicitly.
            h.check(d['room'].strip().casefold() not in names,
                    'A dentist already uses this room. Assign them to a chair or choose another name.',409)
    affected = [v for v in data['visits'] if v['stage']=='arrived' or
                (v['stage']=='booked' and h.visit_time(v['start'])+timedelta(minutes=v['minutes'])>now)]
    # Imported schedules may already overlap in a shared chair before its first save.
    recheck = changed | {d for d, item in after.items() if len(item['doctorIds']) > 1}
    h.check_bookings(h.keyed(affected), [v for v in affected if v['dentist'] not in recheck],
                     h.keyed(data['doctors'],doctors=True))
    raw = json.loads(db.execute('SELECT data FROM branches WHERE id=?',(branch,)).fetchone()[0])
    raw['doctors'] = data['doctors']
    db.execute('UPDATE branches SET data=? WHERE id=?',(json.dumps(raw),branch))
    # Do not carry a manual occupancy check to a moved chair.
    db.executemany('DELETE FROM room_checks WHERE branch=? AND chair=?',
                   [(branch, key) for key in prior_items.keys()-stable])


def staff(db,method,body,who,branch,doctor_id):
    h.check(method=='POST','Unsupported map action.',404)
    admin = who['role']=='admin'
    presence = body.get('action')=='presence'
    h.check(admin or (presence and (who['role']=='reception' or doctor_id)), 'No floor editing access.',403)
    rev,data = h.snapshot(db,branch)
    h.check(h.number(body['revision'])==rev, 'The schedule or floor changed. Refresh and review before saving.',409)
    if presence:
        h.check(set(body)=={'action','revision','id','status'})
        layout = current(db,branch,data['doctors'])
        chair = next((c for c in layout['items'] if c['id']==body['id']),None)
        h.check(chair and (not doctor_id or doctor_id in chair['doctorIds']), 'No access to this chair.',403)
        status = body['status']
        h.check(status in ('occupied','clear','auto'))
        if status=='auto':
            db.execute('DELETE FROM room_checks WHERE branch=? AND chair=?',(branch,chair['id']))
        else:
            db.execute('INSERT OR REPLACE INTO room_checks VALUES(?,?,?,?)',
                       (branch,chair['id'],status,int(time.time())))
        event = 'Chair presence · '+chair['id']+' · '+status
    else:
        h.check(set(body)=={'action','revision','layout'} and body['action']=='save')
        layout = body['layout']
        kind = layout['kind']
        devices = {}
        if kind=='lab':
            h.check(h.equipment_available(),'Equipment monitor unavailable.',503)
            readings = h.equipment_module().overview(db,branch,True,False)['devices']
            devices = {d['id']:d['type'] for d in readings}
        validate(layout,{d['id'] for d in data['doctors']},devices)
        if kind=='clinic':
            apply_assignments(db,branch,data,layout)
        db.execute('INSERT OR REPLACE INTO floorplans VALUES(?,?,?)',(branch,kind,json.dumps(layout)))
        event = 'Updated '+kind+' floor plan'
    db.execute('UPDATE settings SET rev=rev+1 WHERE id=1')
    h.audit(db,who['user'],branch,event)
    return dict(revision=rev+1)
