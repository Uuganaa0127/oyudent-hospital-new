// Fictional clinic. A calendar day and minutes since local midnight are never time-zone converted.
(function (root) {
  'use strict';

  function catalogue(entries) {
    return Object.freeze(entries.map(entry => Object.freeze(entry)));
  }

  const doctors = catalogue([
    { id: 'anu', name: 'Dr. Anu Bold', mn: 'Б. Ану эмч', initials: 'AB' },
    { id: 'bold', name: 'Dr. Bold Ganbat', mn: 'Г. Болд эмч', initials: 'BG' },
    { id: 'saraa', name: 'Dr. Saraa Enkh', mn: 'Э. Сараа эмч', initials: 'SE' },
    { id: 'temuulen', name: 'Dr. Temuulen Dorj', mn: 'Д. Тэмүүлэн эмч', initials: 'TD' }
  ]);
  // doctorId suggests the usual room assignment. All dentists can use any room.
  const rooms = catalogue([
    { id: 'A', name: 'Sky', mn: 'Тэнгэр', doctorId: 'anu' },
    { id: 'B', name: 'Sage', mn: 'Мэргэн', doctorId: 'bold' },
    { id: 'C', name: 'Coral', mn: 'Шүр', doctorId: 'saraa' },
    { id: 'D', name: 'Iris', mn: 'Цахилдаг', doctorId: 'temuulen' }
  ]);
  const services = catalogue([
    { id: 'consult', name: 'Consultation', mn: 'Зөвлөгөө', duration: 30 },
    { id: 'cleaning', name: 'Cleaning', mn: 'Шүд цэвэрлэх', duration: 60 },
    { id: 'crown', name: 'Crown fitting', mn: 'Бүрээс тааруулах', duration: 45 },
    { id: 'implant', name: 'Implant placement', mn: 'Имплант суулгах', duration: 90 }
  ]);
  const times = Object.freeze(Array.from({ length: 17 }, (_, i) => 540 + i * 30));
  const duration = new Map(services.map(s => [s.id, s.duration]));

  function validDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) return false;
    // UTC here is only a calendar validator, including leap years.
    const date = new Date(day + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
  }

  function seed(day) {
    if (!validDay(day)) throw new RangeError('Expected a calendar day in YYYY-MM-DD format.');
    const number = Date.parse(day + 'T00:00:00Z') / 86400000;
    const shift = bit => ((number >> bit) & 1) * 30;
    // At 10:00 Sky is always open for a consultation and Sage is always in use.
    const visits = [
      ['A', 540, 'consult'], ['B', 570, 'cleaning'],
      ['C', 630 + shift(0), 'crown'], ['D', 690, 'implant'],
      ['A', 840 + shift(1), 'cleaning'], ['B', 900 + shift(2), 'consult'],
      ['C', 960 + shift(3), 'crown'], ['D', 870 + shift(0), 'consult']
    ];
    return visits.map(([room, start, service], i) => ({
      id: 'sample-' + day + '-' + i, day, room, start, service,
      doctor: rooms.find(r => r.id === room).doctorId, end: start + duration.get(service)
    }));
  }

  function result(reason, end = null) {
    return { ok: reason === 'free', reason, end };
  }

  function interval(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) return result('invalid');
    const { day, start, room, doctor, service } = request;
    if (!validDay(day) || !Number.isInteger(start) || start < 0 || start >= 1440 || start % 30 ||
        !rooms.some(r => r.id === room) || !doctors.some(d => d.id === doctor) || !duration.has(service)) {
      return result('invalid');
    }
    const end = start + duration.get(service);
    if (!times.includes(start) || end > 1080) return result('closed', end);
    if (start < 840 && end > 780) return result('break', end);
    return result('free', end);
  }

  // Pass only locally reserved visits. The same sample schedule is applied to every availability check.
  function status(request, bookings = []) {
    const slot = interval(request);
    if (!slot.ok) return slot;
    if (!Array.isArray(bookings)) return result('invalid');
    const { day, start, room, doctor } = request;
    const visits = seed(day);
    for (const visit of bookings) {
      const existing = interval(visit);
      if (!existing.ok || (visit.end !== undefined && visit.end !== existing.end)) return result('invalid');
      if (visit.day === day) visits.push({ ...visit, end: existing.end });
    }
    // Half-open intervals allow consecutive appointments without a false overlap.
    const busy = visits.filter(v => v.start < slot.end && start < v.end);
    if (busy.some(v => v.room === room)) return result('room', slot.end);
    if (busy.some(v => v.doctor === doctor)) return result('doctor', slot.end);
    return slot;
  }

  function confirmationId(bookings) {
    const used = new Set(bookings.map(v => v.id));
    let n = Math.floor(Math.random() * 36 ** 6);
    let id;
    do {
      id = 'OY-' + n.toString(36).toUpperCase().padStart(6, '0');
      n = (n + 1) % (36 ** 6);
    } while (used.has(id));
    return id;
  }

  function reserve(request, bookings = []) {
    const slot = status(request, bookings);
    if (!slot.ok) {
      const error = new Error('Cannot reserve this appointment (' + slot.reason + ').');
      error.reason = slot.reason;
      throw error;
    }
    return [...bookings, { ...request, id: confirmationId(bookings), end: slot.end }];
  }

  function cancel(id, bookings = []) {
    if (typeof id !== 'string' || !id.trim() || !Array.isArray(bookings)) {
      throw new TypeError('Expected a confirmation ID and a booking list.');
    }
    return bookings.filter(v => v.id !== id);
  }

  const api = Object.freeze({ rooms, doctors, services, times, seed, status, reserve, cancel });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChairSchedule = api;
})(globalThis);
