'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const S = require('./schedule.js');
const request = Object.freeze({ day: '2028-02-29', start: 600, room: 'A', doctor: 'anu', service: 'consult' });
const check = (change, bookings) => S.status({ ...request, ...change }, bookings);

test('Browser and CommonJS expose the same four rooms, providers, services and half-hour starts', () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('./schedule.js'), 'utf8'), browser);
  assert.deepEqual(Object.keys(browser.ChairSchedule), Object.keys(S));
  assert.equal(browser.ChairSchedule.status(request).ok, true);
  assert.deepEqual(S.rooms.map(r => r.name), ['Sky', 'Sage', 'Coral', 'Iris']);
  assert.deepEqual(S.rooms.map(r => r.doctorId), S.doctors.map(d => d.id));
  for (const list of [S.rooms, S.doctors, S.services]) {
    assert.equal(list.length, 4);
    assert.equal(new Set(list.map(x => x.id)).size, 4);
    assert.ok(list.every(item => item.mn && item.name));
  }
  assert.deepEqual(S.times, Array.from({ length: 17 }, (_, i) => 540 + 30 * i));
});

test('Every day has stable sample visits, an available Sky consultation and a blocked Sage room at 10', () => {
  for (let i = 0; i < 366; i++) {
    const day = new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10);
    const visits = S.seed(day);
    assert.deepEqual(S.seed(day), visits);
    assert.equal(new Set(visits.map(v => v.id)).size, visits.length);
    assert.deepEqual(check({ day }), { ok: true, reason: 'free', end: 630 });
    assert.deepEqual(check({ day, room: 'B' }), { ok: false, reason: 'room', end: 630 });
    assert.equal(check({ day, doctor: 'bold' }).reason, 'doctor');
    for (const v of visits) {
      assert.equal(v.day, day);
      assert.equal(v.end, v.start + S.services.find(s => s.id === v.service).duration);
      assert.equal(S.status(v).reason, 'room');
      assert.ok(!visits.some(w => w !== v && (w.room === v.room || w.doctor === v.doctor) &&
        w.start < v.end && w.end > v.start));
    }
  }
  assert.notDeepEqual(S.seed('2028-01-01').map(v => v.start), S.seed('2028-01-02').map(v => v.start));
  assert.equal(check({ day: '1980-01-01' }).ok, true);
  assert.equal(check({ day: '2104-02-29' }).ok, true);
});

test('All dentist and room combinations work when free. The lunch and closing cutoffs include duration.', () => {
  for (const { id: room } of S.rooms) {
    for (const { id: doctor } of S.doctors) {
      assert.ok(S.times.some(start => check({ room, doctor, start }).ok));
    }
  }
  assert.deepEqual(check({ start: 510 }), { ok: false, reason: 'closed', end: 540 });
  assert.equal(check({ start: 690, service: 'implant' }).end, 780);
  assert.ok(check({ start: 690, service: 'implant' }).ok);
  assert.equal(check({ start: 750, service: 'crown' }).reason, 'break');
  assert.equal(check({ start: 780 }).reason, 'break');
  assert.equal(check({ start: 810 }).reason, 'break');
  assert.ok(check({ start: 840, room: 'B', doctor: 'bold' }).ok);
  assert.ok(check({ start: 1020, service: 'cleaning' }).ok);
  assert.deepEqual(check({ start: 1020, service: 'implant' }), { ok: false, reason: 'closed', end: 1110 });
  assert.equal(check({ start: 1050 }).reason, 'closed');
  assert.equal(check({ start: 1080 }).reason, 'closed');
});

test('Existing visits protect doctor and room independently, even across a partial overlap', () => {
  const visits = S.reserve({ ...request, start: 630, service: 'crown' });
  assert.equal(visits[0].end, 675);
  assert.equal(check({ start: 660, doctor: 'bold' }, visits).reason, 'room');
  assert.equal(check({ start: 660, room: 'B' }, visits).reason, 'doctor');
  assert.equal(check({ service: 'cleaning' }, visits).reason, 'room');
  assert.ok(check({ start: 660, room: 'B', doctor: 'bold' }, visits).ok);
  assert.ok(check({ start: 600 }, visits).ok);
  assert.ok(check({ start: 690 }, visits).ok);
  assert.ok(check({ start: 630, day: '2028-03-01' }, visits).ok);
  assert.equal(check({ start: 600, room: 'C', service: 'implant' }).reason, 'room');
});

test('A reservation is rechecked and cancellation frees only that booking, without mutating previous arrays', () => {
  const initial = Object.freeze([]);
  const first = Object.freeze(S.reserve(request, initial));
  assert.equal(initial.length, 0);
  assert.match(first[0].id, /^OY-[0-9A-Z]{6}$/);
  assert.deepEqual(first[0], { ...request, id: first[0].id, end: 630 });
  assert.throws(() => S.reserve(request, first), { reason: 'room' });
  assert.throws(() => S.reserve({ ...request, room: 'C' }, first), { reason: 'doctor' });
  const both = Object.freeze(S.reserve({ ...request, start: 630 }, first));
  assert.notEqual(first[0].id, both[1].id);
  assert.equal(first.length, 1);
  const after = S.cancel(first[0].id, both);
  assert.deepEqual(after, [both[1]]);
  assert.equal(both.length, 2);
  assert.ok(S.status(request, after).ok);
  assert.equal(check({ start: 630 }, after).reason, 'room');
  assert.deepEqual(S.cancel('unknown', both), both);
  assert.notEqual(S.cancel('unknown', both), both);
});

test('Malformed dates, IDs, time values and corrupt booking data cannot produce a new visit', () => {
  for (const change of [
    { day: '2027-02-29' }, { day: '2028-02-30' }, { day: '2028-00-03' }, { day: '2028-1-2' },
    { day: '2028-02-29T10:00' }, { day: 123 }, { doctor: 'none' }, { room: 'Z' }, { service: '__proto__' },
    { start: '600' }, { start: NaN }, { start: -1 }, { start: 1440 }, { start: 590 }, { start: 600.5 }
  ]) {
    assert.equal(check(change).reason, 'invalid');
    assert.throws(() => S.reserve({ ...request, ...change }), { reason: 'invalid' });
  }
  for (const bad of [null, {}, 42, [null], [{ ...request, end: 540 }]]) {
    assert.equal(S.status(request, bad).reason, 'invalid');
    assert.throws(() => S.reserve(request, bad), { reason: 'invalid' });
  }
  assert.equal(S.status(null).reason, 'invalid');
  assert.throws(() => S.seed('2027-02-29'), RangeError);
  assert.throws(() => S.cancel(null, []), TypeError);
});
