"""Create a fresh, isolated fictional clinic to exercise the passport workflow."""
from contextlib import closing
from datetime import date, timedelta, datetime, timezone
from pathlib import Path
import argparse
import secrets
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
import hospital


def sample_hr(call, admin, clinician, today):
    """Populate only the fresh full tour via the same APIs as the team screens."""
    state = call('state', token=admin)
    tables = state['clinic']['tables']
    doctor = next(d for d in state['clinic']['doctors'] if d['id'] == clinician)
    start = (today - timedelta(days=180)).isoformat()
    yesterday = (today - timedelta(days=1)).isoformat()
    leave_day = (today + timedelta(days=14)).isoformat()
    common = dict(start=start, end=None, leaveDays=15, licenseExpiry=None, doctorId=None)
    tables['employees'] = [
        dict(common, id=1, name=doctor['name'], role='doctor', doctorId=clinician,
             licenseExpiry=(today + timedelta(days=120)).isoformat(), payType='monthly', rate=4800000),
        dict(common, id=2, name='Solongo Bayar', role='nurse', payType='hourly', rate=18000),
        dict(common, id=3, name='Khulan Enkh', role='reception', payType='monthly', rate=2400000),
    ]
    tables['leaveRequests'] = [dict(id=1, employee=3, start=leave_day, end=leave_day,
                                    status='pending', actor='preview')]
    hours = dict(inAt=yesterday+'T09:00:00', outAt=yesterday+'T17:00:00')
    event = dict(hours, actor='preview', reason='Sample shift',
                 at=datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'))
    tables['attendance'] = [dict(hours, id=1, dentist=clinician, history=[event])]
    call('save', state, admin)
    hr = call('hr', token=admin)

    def record(action, **values):
        nonlocal hr
        hr = call('hr', dict(values, action=action, revision=hr['revision'], version=hr['version']), admin)

    for employee, department, title in (
            (1, 'Restorative dentistry', 'Dentist'), (2, 'Clinical care', 'Dental nurse'),
            (3, 'Patient services', 'Receptionist')):
        record('profile', employee=employee, department=department, title=title, stage='active',
               email=f'staff{employee}@example.invalid', contract=f'DEMO-{employee:03d}')
    record('clock', employee=2, inAt=yesterday+'T09:00', outAt=yesterday+'T17:30', overtime=30)
    record('draft', employee=2, month=yesterday[:7], minutes=480, overtime=30, premium=150,
           note='Sample shift for payroll review')


def sample_services(call, path, admin, lab, today):
    """Only called when creating a new fictional sample, never on an existing profile."""
    def day(offset):
        return (today + timedelta(days=offset)).isoformat()

    state = call('state', token=admin)
    tables = state['clinic']['tables']
    stock, usage = tables['stock'], tables['usage'] = [], []
    for material, unit, lot, initial, used, minimum, expiry in (
            ('Zirconia disc A2', 'disc', 'Z-031', 15, 12, 5, 180),
            ('Nitrile gloves', 'box', 'G-120', 18, 14, 6, 270),
            ('Model resin', 'bottle', 'R-041', 8, 4, 2, 17),
            ('Impression silicone', 'pack', 'S-092', 2, 0, 3, -4),
            ('Impression silicone', 'pack', 'S-104', 9, 4, 3, 95),
            ('Polishing discs', 'box', 'P-012', 12, 2, 3, 220)):
        ident = len(stock) + 1
        stock.append(dict(id=ident, material=material, unit=unit, lot=lot, quantity=initial-used,
                          minimum=minimum, expiry=day(expiry), received=day(-32)))
        usage.append(dict(id=len(usage)+1, stock=ident, kind='Opening count', delta=initial,
                          on=day(-32), actor='preview', balance=initial, note='Sample opening stock'))
        if used:
            usage.append(dict(id=len(usage)+1, stock=ident, kind='Use', delta=-used, on=day(-7),
                              actor='preview', balance=initial-used, note='Sample usage'))
    # Fictional fully paid, partial and unpaid invoices in a newly created tour only.
    invoices, payments = tables['invoices'], tables['payments'] = [], []
    for ident, gross, paid, due, method in (
            (1, 330000, 330000, 0, 'Card'), (2, 650000, 250000, -2, 'Bank transfer'),
            (3, 420000, 0, 5, 'Cash'), (4, 95000, 95000, 0, 'Cash')):
        visit = next(v for v in state['clinic']['visits'] if v['id']==ident)
        common = dict(patient=visit['patient'], dentist=visit['dentist'], actor='preview')
        invoices.append(dict(common, id=ident, date=day(-4), description=visit['service'],
                             lines=[], amount=gross, due=day(due),
                             installments=[dict(amount=gross,due=day(due))]))
        if paid:
            payments.append(dict(common, id=len(payments)+1, invoice=ident, date=day(0),
                                 amount=paid, method=method, reference='Sample payment'))
    call('save', state, admin)
    for version, (category, amount, method, due) in enumerate((
            ('Materials', 84000, 'Bank transfer', ''), ('Equipment', 145000, 'Payable', day(7)))):
        call('finance', dict(action='expense',version=version, date=day(0), category=category,
                             amount=amount,method=method,due=due, supplier='Example supplier',
                             description='Sample clinic'), admin)
    call('supply', dict(action='request', version=0, material='Nitrile gloves', unit='box',
                        quantity=9, note='Example request from the clinic'), admin)
    version = 0
    try:
        for device, title, days, cycles, elapsed in (
                ('mill', 'Review tool wear', 30, 100, 31),
                ('mill', 'Check dust collection', 14, 0, 9),
                ('printer', 'Inspect resin tray', 30, 60, 15),
                ('furnace', 'Review service checklist', 90, 0, 84)):
            data = call('care', dict(action='plan', device=device, mode='simulation', version=version,
                        title=title, days=days, cycles=cycles, baseDate=day(-elapsed),
                        note='Example interval for the sample clinic.'), admin)
            version = data['version']
        call('care', dict(action='report', device='printer', mode='simulation', version=version,
                          title='Tray appears cloudy', priority='normal', note='Sample issue for review.'), lab)
    finally:
        hospital.stop_equipment(path)


def seed(path, password, *, full=False):
    # Never open or add sample credentials to an existing clinic.
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch(mode=0o600, exist_ok=False)
    hospital.init(path)
    with closing(sqlite3.connect(path)) as db, db:
        db.row_factory = sqlite3.Row

        def call(action, data=None, token=''):
            headers = {'Authorization': 'Bearer ' + token} if token else {}
            return hospital.api(db, 'POST' if data is not None else 'GET', action, headers, data or {})

        clinic = dict(version=4, tables={}, visits=[], entries=[],
                      doctors=[dict(id='starter', name='Demo clinician')],
                      patients=[dict(id=i, name=f'Demo patient {i}', phone=f'0000000{i}')
                                for i in range(1, 5)],
                      catalog=[dict(id=1, name='Demo service', category='Restoration', minutes=30, price=0)])
        appointments = [
            ('09:30', 'Crown fitting', 30),
            ('10:30', 'Bridge try-in', 45),
            ('13:30', 'Implant restoration review', 30),
            ('15:00', 'Denture follow-up', 30),
        ]
        for i, (_, service, minutes) in enumerate(appointments, 2):
            clinic['catalog'].append(dict(id=i, name=service, category='Restoration', minutes=minutes, price=0))
        if full:
            clinic['doctors'] = [dict(id=key, name=name, room=room) for key, name, room in (
                ('anu', 'Dr. Anu Bold', 'Chair 1'), ('bold', 'Dr. Bold Ganbat', 'Chair 2'),
                ('saraa', 'Dr. Saraa Enkh', 'Chair 3'))]
            clinic['catalog'][0].update(name='Consultation', category='General', price=30000)
            clinic['catalog'].append(dict(id=6, name='Cleaning', category='Preventive', minutes=45, price=0))
            for p, name in zip(clinic['patients'], ['Ariunaa Bold', 'Bilguun Enkh', 'Nomin Ganbaatar', 'Tenuun Bat']):
                p['name'] = name
            clinic['patients'][0].update(birthDate='1992-04-15',gender='Female')
        admin = call('setup', dict(user='preview', password=password, clinic=clinic))['token']
        for role in ('lab', 'reception', 'billing', 'stock'):
            call('account', dict(user=role, role=role, branch=1, password=password), admin)
        lab = call('login', dict(user='lab', password=password))['token']
        code = call('doctor-requests', dict(user='dentist', name='Dr. Temuulen Dorj' if full else 'Dr. Example',
                                            specialty='Orthodontics' if full else ''), admin)['code']
        clinician = call('doctor-invitation/respond', dict(code=code, password=password, decision='approved'))['doctorId']
        if full:
            state = call('state', token=admin)
            next(d for d in state['clinic']['doctors'] if d['id'] == clinician)['room'] = 'Chair 4'
            call('save', state, admin)
            state = call('state', token=admin)
            layout = state['floors']['clinic']
            for item, kind in zip(layout['items'], ('general','implant','ortho','surgery')):
                item['type'] = kind
            call('floorplans', dict(action='save', layout=layout, revision=state['revision']), admin)
        doctor = call('login', dict(user='dentist', password=password))['token']
        today = date.today()
        stamp = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
        # Book through reception and record arrival as a separate transition.
        reception = call('login', dict(user='reception', password=password))['token']
        state = call('state', token=reception)
        for i, (slot, service, minutes) in enumerate(appointments, 1):
            state['clinic']['visits'].append(dict(id=i, patient=i, dentist=([clinician, 'anu', 'bold', 'saraa'][i-1] if full else clinician), service=service,
                                                  start=f'{today}T{slot}:00.000', minutes=minutes, stage='booked'))
        if full:
            yesterday = str(today-timedelta(days=1))+'T'
            # A prior completed appointment allows returning-patient QR tests at any time of day.
            state['clinic']['visits'].append(dict(id=9,patient=2,dentist='anu',service='Consultation',
                start=yesterday+'09:00:00.000',minutes=30,stage='booked'))
            # The reception sample exercises both sides of an internal handover.
            early_visit = datetime.now().hour >= 9
            state['clinic']['visits'].append(dict(id=7,patient=3,dentist='saraa',service='Consultation',
                start=str(today+timedelta(days=1))+'T11:15:00.000',minutes=30,stage='booked'))
            if early_visit:
                state['clinic']['visits'].append(dict(id=8,patient=4,dentist='anu',service='Consultation',
                    start=f'{today}T08:30:00.000',minutes=30,stage='booked'))
            state['clinic']['visits'].append(dict(id=6,patient=1,dentist=clinician,service='Follow-up',
                                                  start=str(today-timedelta(days=10))+'T14:00:00.000',minutes=30,stage='booked'))
            state['clinic']['visits'].append(dict(id=5,patient=1,dentist=clinician,service='Consultation',
                                                  start=yesterday+'11:00:00.000',minutes=30,stage='booked'))
        call('save', state, reception)
        state = call('state', token=reception)
        if full:
            next(v for v in state['clinic']['visits'] if v['id']==9).update(stage='arrived',checkedInAt=yesterday+'08:55:00.000')
            next(v for v in state['clinic']['visits'] if v['id']==6).update(stage='cancelled',missed=True)
            next(v for v in state['clinic']['visits'] if v['id']==5).update(stage='arrived',checkedInAt=yesterday+'10:56:00.000')
            if early_visit:
                next(v for v in state['clinic']['visits'] if v['id']==8).update(stage='arrived',checkedInAt=f'{today}T08:25:00.000')
        first = state['clinic']['visits'][0]
        arrival = max(datetime.combine(today, datetime.min.time()), datetime.now() - timedelta(minutes=17))
        first.update(stage='arrived', checkedInAt=arrival.isoformat(timespec='milliseconds'))
        call('save', state, reception)
        call('logout', {}, reception)
        if full:
            state = call('state', token=admin)
            next(v for v in state['clinic']['visits'] if v['id']==5).update(stage='finished',startedAt=yesterday+'11:00:00.000',
                                                endedAt=yesterday+'11:29:00.000')
            if early_visit:
                next(v for v in state['clinic']['visits'] if v['id']==8).update(stage='finished',
                    startedAt=f'{today}T08:30:00.000',endedAt=f'{today}T08:50:00.000')
            call('save', state, admin)
            state = call('state', token=admin)
            next(v for v in state['clinic']['visits'] if v['id']==9).update(stage='finished',
                startedAt=yesterday+'09:00:00.000',endedAt=yesterday+'09:25:00.000')
            call('save', state, admin)
            # An explicitly fictional source draft for the front desk handoff.
            state = call('state', token=doctor)
            call('dental-source', dict(revision=state['revision'], record=dict(
                visit=5,patient=1,kind='general',initial=True,icd='K02.1',
                actions=['caries'],dmf=['decayed'],rehabilitated=None)), doctor)
        orders = [('Crown', [16]), ('Bridge', [24, 25, 26]), ('Implant restoration', [36]), ('Denture', [41, 42])]
        for phase in ('Prescribed', 'In production', 'QC', 'Received'):
            actor = lab if phase=='QC' else admin
            state = call('state', token=actor)
            rows = state['clinic']['tables'].setdefault('lab', [])
            if not rows:
                for i, (work, teeth) in enumerate(orders, 1):
                    rows.append(dict(id=i, patient=i, dentist=clinician, work=work, teeth=teeth, tooth=teeth[0],
                                     lab='Oyudent • Demo', created=(today - timedelta(days=5)).isoformat(),
                                     due=today.isoformat(), instructions='', shade='', history=[]))
            for row in rows:
                if phase in ('QC','Received') and row['id'] == 4:
                    continue
                if phase == 'QC':
                    row['history'].append(dict(actor='lab',stage='In production',at=stamp,qc='cleared',
                                               note='',lot=f"TEST-LOT-00{row['id']}",orderChecked=True,finishChecked=True))
                    continue
                row['stage'] = phase
                row['history'].append(dict(actor='preview', stage=phase, at=stamp))
            call('save', state, actor)
        ids = []
        for i, material in ((1, 'Demo Zirconia'), (3, 'Demo Ceramic')):
            passport = call('passports', dict(labId=i, kind=orders[i-1][0], brand=material,
                            lot=f'TEST-LOT-00{i}', produced=today.isoformat(),
                            terms='Example only. Your dentist can submit a request for lab review. No commercial warranty is issued in this demo.',
                            care='Follow the instructions provided by your dentist. Contact the clinic if you need the care guide again.',
                            contact='warranty@example.invalid'), lab)
            ids.append(passport['id'])
        call('passports/claim', dict(id=ids[0], reason='Demo request to review a chipped surface.'), doctor)
        if full:
            sample_services(call, path, admin, lab, today)
            sample_hr(call, admin, clinician, today)
            call('branch', dict(name='Garden clinic · Demo'), admin)
        for token in (admin, lab, doctor):
            call('logout', {}, token)
        return ids[0]


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    args = parser.parse_args()
    password = secrets.token_urlsafe(12)
    ident = seed(args.database, password)
    print('Fictional preview accounts only (preview, lab, dentist, reception, billing, stock). Test password:', password)
    print('Sample passport:', ident)
