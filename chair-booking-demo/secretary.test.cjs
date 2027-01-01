'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const S = require('./schedule.js');
const { ask } = require('./secretary.js');

const today = '2028-02-28'; // Monday, followed by a leap day.
const state = Object.freeze({ day: '2028-03-10', service: 'consult', room: 'A', doctor: 'anu', start: 600 });
const askHere = (text, extra = {}) => ask(text, { state, today, bookings: [], ...extra });
const exact = 'Consultation with Dr. Anu in room A tomorrow at 10 am';
const proposal = { day: '2028-02-29', room: 'A', doctor: 'anu', service: 'consult', start: 600 };
const bookings = Object.freeze(S.reserve(proposal).map(Object.freeze));

function options(prompt, extra) {
  const reply = askHere(prompt, extra);
  assert.equal(reply.intent, 'availability', prompt + ' → ' + reply.text);
  assert.ok(reply.options.length > 0 && reply.options.length <= 4, prompt + ' → ' + reply.text);
  for (const option of reply.options) {
    assert.deepEqual(Object.keys(option).sort(), ['day', 'doctor', 'room', 'service', 'start']);
    assert.ok(S.status(option, extra?.bookings).ok, prompt);
  }
  return reply.options;
}

test('The local browser script runs with no DOM, storage, network or reservation methods', () => {
  const browser = { window: { ChairSchedule: { ...S, reserve: undefined, cancel: undefined } } };
  vm.runInNewContext(fs.readFileSync(require.resolve('./secretary.js'), 'utf8'), browser);
  assert.deepEqual(Object.keys(browser.window.ClinicSecretary), ['ask']);
  const result = browser.window.ClinicSecretary.ask(exact, { state, today, bookings: [] });
  assert.deepEqual(JSON.parse(JSON.stringify(result.options)), [proposal]);
});

test('A proposal leaves the schedule unchanged. After external confirmation the same time is unavailable.', () => {
  const untouched = Object.freeze([]);
  assert.deepEqual(options(exact, { bookings: untouched }), [proposal]);
  assert.equal(untouched.length, 0);
  const response = askHere(exact, { bookings });
  assert.deepEqual(response.options, []);
  assert.match(response.text, /Room A is booked/);
  assert.deepEqual(askHere('Tomorrow at 10 am with Anu', { bookings }).options, []);
  assert.deepEqual(askHere('Tomorrow at 10 am in Sky', { bookings }).options, []);
  assert.ok(options('Tomorrow at 10 am', { bookings }).every(o => o.room !== 'A' && o.doctor !== 'anu'));
  assert.equal(bookings.length, 1);
});

test('Explicit days override the selected day. Dates advance without local time zone conversions.', () => {
  const cases = [
    ['Earliest opening', state.day], ['today', today], ['tomorrow', '2028-02-29'],
    ['the day after tomorrow', '2028-03-01'], ['on Monday', today], ['next Monday', '2028-03-06'],
    ['Wed at 10:00', '2028-03-01'], ['Friday', '2028-03-03'], ['2030-01-01', '2030-01-01'],
    ['маргааш', '2028-02-29'], ['нөгөөдөр', '2028-03-01'], ['Лхагва гаригт', '2028-03-01'],
    ['ирэх даваа гарагт', '2028-03-06']
  ];
  for (const [prompt, day] of cases) assert.ok(options(prompt).every(v => v.day === day), prompt);
  assert.equal(options('tomorrow', { today: '2028-12-31' })[0].day, '2029-01-01');
});

test('The selected service is the default. Room and dentist are preferences unless explicitly requested.', () => {
  const preference = { ...state, service: 'cleaning', doctor: 'temuulen', room: 'C' };
  assert.deepEqual(options('10:00', { state: preference })[0], { day: state.day, room: 'C', doctor: 'temuulen', service: 'cleaning', start: 600 });
  assert.deepEqual(options(exact, { state: preference }), [proposal]);
  assert.ok(options('Earliest crown fitting with Dr. Saraa Enkh in Iris tomorrow').every(o =>
    o.doctor === 'saraa' && o.room === 'D' && o.service === 'crown'));
  assert.ok(options('Implant placement with Dr. Anu Bold in chair C').every(o =>
    o.doctor === 'anu' && o.room === 'C' && o.service === 'implant'));
});

test('Start-time constraints survive ranking and duration checks', () => {
  for (const [text, expected] of [
    ['tomorrow at 10 am', 600], ['today 2:30 p.m.', 870], ['today at noon', 720],
    ['after 2 pm', 870], ['from 2 pm', 840], ['tomorrow afternoon', 720], ['after lunch', 840],
    ['earliest cleaning tomorrow morning', 540], ['earliest cleaning with Dr Anu tomorrow', 570]
  ]) assert.equal(options(text)[0].start, expected, text);
  for (const prompt of ['before 10 am', 'from 09:00 to 10:00', '9–10', 'between 9 and 10 am']) {
    assert.deepEqual(options(prompt).map(o => o.start), [540, 570], prompt);
  }
  assert.ok(options('Monday morning').every(o => o.start < 720));
  assert.ok(options('Monday after 11:00 before 12 pm').every(o => o.start === 690));
  assert.ok(options('tomorrow at 3').every(o => o.start === 900));
});

test('Requests without a match explain the restriction and never loosen the constraints', () => {
  for (const [text, reason] of [
    ['Room B today at 10:00 for a consult', /Room B is booked/],
    ['tomorrow with Dr. Bold at 10 am', /dentist is booked/],
    ['cleaning at 12:30', /lunch/], ['implant at 5 pm', /18:00/],
    ['tomorrow at 9:15', /half hour/], ['tomorrow at 8 am', /09:00/]
  ]) {
    const reply = askHere(text);
    assert.match(reply.text, reason, text);
    assert.deepEqual(reply.options, [], text);
  }
});

test('Mongolian phrasing supports local names, suffixes, dates, time windows and service vocabulary', () => {
  assert.deepEqual(options('Маргааш 10:00 цагт Ану эмчид зөвлөгөө авах'), [proposal]);
  assert.deepEqual(options('Маргааш 10:00-д А өрөөнд Б. Ану эмч дээр'), [proposal]);
  assert.ok(options('Маргааш өглөө хамгийн эрт шүд цэвэрлэх').every(o => o.start < 720 && o.service === 'cleaning'));
  assert.ok(options('Баасан гаригт 14 цагаас өмнө Сараа эмч дээр').every(o =>
    o.day === '2028-03-03' && o.start < 840 && o.doctor === 'saraa'));
  assert.ok(options('Маргааш үдээс хойш бүрээс тааруулах').every(o => o.start >= 720 && o.service === 'crown'));
  assert.equal(options('Өнөөдөр 14 цагаас хойш сул цаг байна уу?')[0].start, 870);
  assert.equal(options('Өнөөдөр 14 цагаас эхлэн')[0].start, 840);
  assert.equal(options('Өнөөдөр 14:00 цагаас')[0].start, 840);
  assert.ok(options('Өнөөдөр 10-аас өмнө').every(o => o.start < 600));
  assert.match(askHere('Маргааш 10 цагт B өрөө сул уу?').text, /захиалгатай/);
  assert.match(askHere('Earliest cleaning tomorrow', { mn: true }).text, /Шүд цэвэрлэх/);
  assert.match(askHere('Өнөөдөр 10 цагт', { mn: false }).text, /Available/);
});

test('Booking queries use personal bookings only. Workload includes sample visits and matching local visits.', () => {
  for (const prompt of ['My bookings', 'Show me my appointments', 'When am I booked?', 'Миний захиалгууд', 'Миний захиалсан цагийг харуулна уу']) {
    const result = askHere(prompt, { bookings });
    assert.equal(result.intent, 'bookings', prompt);
    assert.ok(result.text.includes(bookings[0].id), prompt);
    assert.doesNotMatch(result.text, /sample/);
    assert.deepEqual(result.options, []);
  }
  assert.match(askHere('My bookings today', { bookings }).text, /No matching/);
  assert.match(askHere('How busy is tomorrow?', { bookings }).text, /9 visits \(8 sample, 1 local/);
  assert.match(askHere('How busy tomorrow at 10 am?', { bookings }).text, /2 visits \(1 sample, 1 local/);
  assert.match(askHere('Маргааш хэр ачаалалтай вэ?', { bookings }).text, /Нийт 9/);
  assert.match(askHere('How busy today?', { bookings }).text, /8 visits \(8 sample, 0 local/);
  for (const prompt of ['help', 'what can you do?', 'Тусламж', 'Сайн байна уу']) assert.equal(askHere(prompt).intent, 'help');
});

test('Ambiguity, unsupported requests, invalid input and write instructions yield no proposals', () => {
  for (const prompt of ['room Z today', 'Dr. Smith at 10', 'whitening tomorrow', 'today or tomorrow', '2027-02-29',
    '2028-04-31', 'today at 25:00', '10:99', 'morning at 3 pm', 'after 14:00 before 12:00',
    'room A and room B', 'Dr Anu with Dr Bold', 'consult or implant', 'how much is cleaning?', 'weather tomorrow',
    'Delete my bookings', 'Confirm tomorrow at 10', 'cancel booking', 'цаг цуцлах', 'захиалга өөрчлөх']) {
    const result = askHere(prompt, { bookings });
    assert.equal(result.intent, 'clarify', prompt);
    assert.deepEqual(result.options, [], prompt);
  }
  assert.deepEqual(askHere('tomorrow', { bookings: [null] }).options, []);
  assert.deepEqual(askHere('tomorrow', { state: { service: 'mystery' } }).options, []);
  assert.equal(bookings.length, 1);
});
