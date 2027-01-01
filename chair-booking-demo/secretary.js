// Local, read-only assistant for the fictional chair schedule.
(function (root) {
  'use strict';
  const common = typeof module !== 'undefined' && module.exports;
  const S = common ? require('./schedule.js') : root.ChairSchedule || globalThis.ChairSchedule;
  const tokens = s => s.match(/[\p{L}]+/gu) || [];

  // Multinomial naive Bayes, fitted once on authored examples in both languages.
  // Only the intent is inferred. The model never generates a time, name or appointment.
  const examples = {
    availability: [
      'find an available time', 'book an appointment', 'schedule a visit', 'check availability',
      'can I see a dentist', 'what times are free', 'earliest opening', 'I need a consultation',
      'find me a slot', 'is there a free chair', 'next available', 'when can I come in',
      'show me open times', 'can I get a cleaning', 'book me in', 'is my dentist free',
      'can you find an appointment', 'can you check availability', 'can you show open appointments',
      'can I have an appointment', 'does the dentist have any openings', 'make a booking',
      'is anything available', 'do you have anything free', 'booking request', 'find a booking',
      'will the dentist be free', 'I want to book an appointment', 'I would like to see the dentist',
      'can I have a visit', 'get an early appointment', 'clean my teeth', 'my teeth cleaned',
      'хэзээ цаг авч болох вэ', 'цаг захиалмаар байна', 'сул цаг хэд вэ', 'цагийг олоорой',
      'цагийн хуваарь', 'үзлэгт ормоор байна', 'зөвлөгөө авахуулъя',
      'сул цаг байна уу', 'цаг захиалах', 'цаг авъя', 'хамгийн эрт', 'сул цаг хайх',
      'эмчид үзүүлэх', 'цаг олж өгөөч', 'хэзээ боломжтой вэ', 'сул өрөө', 'цаг авах гэсэн юм'
    ],
    bookings: [
      'my bookings', 'my appointments', 'show my reservations', 'my next visit',
      'when am I booked', 'list my visits', 'what have I booked', 'my booking',
      'when is my appointment', 'what do I have scheduled', 'my schedule', 'my booked times',
      'show bookings', 'show my bookings', 'how many appointments do I have', 'how many bookings do I have',
      'миний захиалсан цагийг харуулна уу', 'захиалгаа харах',
      'миний захиалгууд', 'миний захиалга', 'миний цаг', 'захиалсан цагууд',
      'миний авсан цаг', 'би хэзээ цаг авсан бэ', 'миний цагуудыг харуул'
    ],
    busy: [
      'how busy is the clinic', 'how busy are we', 'how busy', 'chair usage', 'show occupancy',
      'how many visits', 'how many chairs are occupied', 'number of bookings', 'clinic workload',
      'how full is the schedule', 'how many bookings', 'how many appointments', 'utilization',
      'ачаалал ямар байна', 'хэр ачаалалтай байна', 'хэр завгүй вэ', 'сандлын ашиглалт',
      'хэдэн захиалга байна', 'нийт хэдэн үзлэг', 'эмнэлгийн ачаалал', 'хэр их хүнтэй вэ'
    ],
    help: [
      'help', 'hello', 'hi', 'what can you do', 'what can you help with', 'what can I ask', 'how does this work',
      'examples', 'show me examples', 'what are your hours', 'help me get started', 'instructions',
      'сайн байна уу', 'сайн уу', 'тусламж', 'юу хийж чадах вэ', 'яаж ашиглах вэ', 'жишээ',
      'ажлын цаг', 'хэрхэн ашиглах вэ'
    ]
  };
  const stop = new Set(tokens('a an the is are am can i in for to me what show please цаг байна уу вэ'));
  function features(text) {
    const words = tokens(text).filter(w => !stop.has(w));
    return words.concat(words.slice(1).map((w, i) => words[i] + ' ' + w));
  }
  const vocabulary = new Set();
  const model = Object.entries(examples).map(([intent, corpus]) => {
    const counts = new Map(), words = corpus.flatMap(features);
    for (const word of words) {
      vocabulary.add(word);
      counts.set(word, (counts.get(word) || 0) + 1);
    }
    return { intent, counts, total: words.length };
  });
  function classify(text) {
    const words = features(text).filter(w => vocabulary.has(w));
    if (!words.length) return null;
    let winner, best = -Infinity;
    for (const { intent, counts, total } of model) {
      const score = words.reduce((sum, w) =>
        sum + Math.log(((counts.get(w) || 0) + 1) / (total + vocabulary.size)), 0);
      if (score > best) { best = score; winner = intent; }
    }
    return winner;
  }

  const clock = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const localToday = () => {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  };
  function dateOf(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day) || day.startsWith('0000')) return null;
    const date = new Date(day + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
  }
  const weekdays = [/sun(?:day)?|ням/, /mon(?:day)?|даваа/, /tue(?:sday)?|мягмар/,
    /wed(?:nesday)?|лхагва/, /thu(?:rsday)?|пүрэв/, /fri(?:day)?|баасан/, /sat(?:urday)?|бямба/];
  const entities = {
    doctor: [
      ['anu', /anu(?: bold)?|(?:б\.? )?ану(?:д|тай|гийн)?/],
      ['bold', /bold(?: ganbat)?|(?:г\.? )?болд(?:од|той|ын)?/],
      ['saraa', /saraa(?: enkh)?|(?:э\.? )?сараа(?:д|тай|гийн)?/],
      ['temuulen', /temuulen(?: dorj)?|(?:д\.? )?тэмүүлэн(?:д|тэй|гийн)?/]
    ],
    service: [
      ['consult', /consult(?:ation)?s?|check[ -]?ups?|exam(?:ination)?|зөвлөгөө[\p{L}]*|үзлэг(?:т|ийн)?/],
      ['cleaning', /clean(?:ing)?s?|scaling|цэвэрл[\p{L}]*|чулуу(?:гаа)? авахуулах/],
      ['crown', /crowns?(?: fitting)?|бүрээс[\p{L}]*/],
      ['implant', /implants?(?: placement)?|имплант[\p{L}]*|суулгац[\p{L}]*/]
    ],
    room: [
      ['A', /sky|тэнгэр(?:т|ийн)?/], ['B', /sage|мэргэн(?:д|ийн)?/],
      ['C', /coral|шүр(?:энд|ийн)?/], ['D', /iris|цахилдаг(?:т|ийн)?/]
    ]
  };
  // A small vocabulary of linking words keeps unknown providers, services, dates
  // and unrelated questions from silently falling back to the selected filters.
  const known = new Set(tokens(Object.values(examples).flat().join(' ') + ' ' +
    'where which we who when how about here any other there available availability opening openings slots times time possible earliest first soonest asap please could would like want looking need find get make give suggest recommend show tell check have has with for of and at by from on this next that me us i can book booking reserve set up see visit see available clinic dentist dentists doctor dr dental teeth tooth service room rooms chair chairs free open appointment appointments all options session start starts starting slot now today morning afternoon a an the my your s d ' +
    'something anything anytime preferred whats request which day look up available arrange coming ' +
    'нь ямар энэ миний хүн эмнэлэг дээр хамт гариг гараг гарагт гаригт гарагийн гаригийн өглөөний юу надад өг өгнө үү үзүүлмээр шүдээ шүдний шүд суулгах хийлгэх авахуулах тааруулах болон хамгийн ойрын эхний цагийг цагаа цагууд цагт болох олж боломжтой боломж сул өрөөнд өрөө өрөөний өрөөг сандал сандалд сандлын эмч эмчид эмчийн эмчтэй эмчээр хайж хай өгөх захиалъя захиалмаар авмаар авья авах өдрийн өдөр үзүүлэхэд л байна уу бол бэ олох харуулаач харуулах'));
  function bounded(pattern) {
    return new RegExp('(?<![\\p{L}\\d])(?:' + pattern.source + ')(?![\\p{L}\\d])', 'gu');
  }
  function parse(input, today) {
    const f = { min: 0, max: 1440 };
    let rest = input;
    function take(pattern, handle) {
      rest = rest.replace(bounded(pattern), (...match) => { handle(...match); return ' '; });
    }
    function set(field, value) {
      if (f[field] !== undefined && f[field] !== value) f.error = field;
      else f[field] = value;
    }
    function relative(delta) {
      const date = dateOf(today);
      if (!date) { f.error = 'day'; return; }
      date.setUTCDate(date.getUTCDate() + delta);
      set('day', date.toISOString().slice(0, 10));
    }
    take(/\d{4}-\d\d-\d\d/, day => set('day', day));
    take(/(?:the )?day after tomorrow|нөгөөдөр/, () => relative(2));
    take(/tomorrow|маргааш(?:ийн)?/, () => relative(1));
    take(/today|өнөөдөр|өнөөдрийн/, () => relative(0));
    weekdays.forEach((pattern, index) => {
      const name = new RegExp('(?:(next|this|ирэх|дараагийн) )?(?:' + pattern.source + ')(?:д|т|гийн)?');
      take(name, (_, modifier) => {
        const date = dateOf(today);
        if (!date) { f.error = 'day'; return; }
        const delta = (index + 7 - date.getUTCDay()) % 7;
        relative(delta || (modifier && modifier !== 'this' ? 7 : 0));
      });
    });
    for (const [field, values] of Object.entries(entities)) {
      for (const [id, pattern] of values) take(pattern, () => set(field, id));
    }
    const roomId = letter => set('room', ({ а: 'A', б: 'B', в: 'B', с: 'C', д: 'D' })[letter] || letter.toUpperCase());
    take(/(?:room|chair|өрөө|сандал)\s*(?:#\s*)?([a-dабвсд])(?:-?(?:д|т))?/, (_, id) => roomId(id));
    take(/([a-dабвсд])\s+(?:өрөө(?:нд|ний|г)?|сандал(?:д|ын)?)/, (_, id) => roomId(id));
    take(/in ([a-d])(?=$|[,.!?]| (?:at|on|for|with|after|before|from|tomorrow|today))/, (_, id) => roomId(id));
    take(/this morning|this afternoon/, phrase => {
      relative(0);
      if (phrase.endsWith('morning')) f.max = 720; else f.min = 720;
    });
    take(/morning|өглөө(?:ний)?|үд(?:ээс|ийн) өмнө/, () => { f.max = 720; });
    take(/afternoon|үдээс хойш|үдийн хойно/, () => { f.min = 720; });
    take(/after lunch|цайны дараа/, () => { f.min = 840; });
    take(/before lunch|цайны өмнө/, () => { f.max = Math.min(780, f.max); });
    take(/evening|орой(?:н)?/, () => { f.min = 1020; });
    rest = rest.replace(/\b(?:12 )?noon\b/g, '12 pm')
      .replace(/\bbetween (.+?) and (?=\d)/, 'from $1 before ')
      .replace(/(?:from )?(\d{1,2}(?::\d\d)?\s*(?:[ap]m)?)\s*(?:to|[-–])\s*(?=\d)/g, 'from $1 before ');
    // Hours 1–6 without a period are interpreted in the clinic's afternoon.
    take(/(?:(after|before|from|at|until|by)\s*)?(\d{1,2})(?::(\d\d))?\s*(am|pm)?(?:\s*(?:-?(?:д|т)|цагт?|(?:цагаас|-?(?:аас|ээс|с))\s*(хойш|өмнө|эхлэн)?))?/,
      (full, prefix, raw, minutes, period, suffix) => {
        let h = Number(raw), m = Number(minutes || 0);
        if (m > 59 || h > 23 || (period && (h < 1 || h > 12))) { f.error = 'time'; return; }
        if (period) h = h % 12 + (period === 'pm' ? 12 : 0);
        else if (raw.length === 1 && h > 0 && h <= 6 && f.max !== 720) h += 12;
        const t = 60 * h + m;
        const relation = suffix || prefix || (/(?:аас|ээс|с)\s*$/.test(full) ? 'from' : 'at');
        if (relation === 'after' || relation === 'хойш') f.min = Math.max(f.min, t + 1);
        else if (relation === 'from' || relation === 'эхлэн') f.min = Math.max(f.min, t);
        else if (relation === 'before' || relation === 'өмнө' || relation === 'until') f.max = Math.min(f.max, t);
        else if (relation === 'by') f.max = Math.min(f.max, t + 1);
        else set('start', t);
      });
    if (f.day && !dateOf(f.day)) f.error = 'day';
    if (f.min >= f.max || (f.start !== undefined && (f.start < f.min || f.start >= f.max))) f.error = 'time';
    if (/[\d:]/.test(rest)) f.error = 'time';
    if (!f.error && tokens(rest).some(w => !known.has(w))) f.error = 'unknown';
    if (!f.doctor && /\bdr\b/.test(rest)) f.error = 'doctor';
    f.intentText = rest;
    return f;
  }

  function ask(text, { state = {}, bookings = [], today = localToday(), mn } = {}) {
    const raw = typeof text === 'string' ? text : '';
    const input = raw.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
      .replace(/([ap])\.m\./g, '$1m').replace(/\bdr\./g, 'dr');
    const local = mn ?? /[а-яёөү]/.test(input);
    const T = (en, mongolian) => local ? mongolian : en;
    const label = item => local ? item.mn : item.name;
    const answer = (intent, message, options = []) => ({ intent, text: message, options });
    const clarify = msg => answer('clarify', msg);
    const help = () => answer('help', T(
      'I can find open times, list your local bookings or check how busy a day is. Try “Cleaning tomorrow morning with Dr. Anu”. Starts are every 30 minutes from 09:00 to 17:00, with lunch from 13:00 to 14:00.',
      'Би сул цаг хайж, таны захиалгууд болон өдрийн ачааллыг харуулна. “Маргааш өглөө Ану эмчид шүд цэвэрлэх” гэж асуугаарай. Цаг 09:00–17:00 хооронд 30 минут тутам эхэлнэ. Цайны цаг 13:00–14:00.'
    ));
    const unknown = () => clarify(T(
      'Please specify one day and a visit from the menu. I can check a listed dentist or room. Try “Consultation tomorrow at 10 am in room A”.',
      'Нэг өдөр, жагсаалтаас нэг үйлчилгээ сонгоно уу. Жишээ нь “Маргааш 10:00 цагт А өрөөнд зөвлөгөө авах”.'
    ));
    if (!input) return help();
    if (input.length > 500) return unknown();
    if (/\b(cancel|delete|remove|move|reschedule|change|confirm|update)\b|цуцал|хойшлуул|өөрчил|шилжүүл|баталгаажуул|устга/.test(input)) {
      return clarify(T('No changes made. Review a suggested time to confirm it. To move or cancel a visit, open My bookings.',
        'Өөрчлөлт хийгээгүй. Санал болгосон цагаа шалгаад баталгаажуулна уу. Цагаа өөрчлөх эсвэл цуцлах бол “Миний захиалга” хэсгийг нээнэ үү.'));
    }
    const f = parse(input, today);
    const intent = classify(f.intentText);
    const day = f.day ?? state.day ?? today;
    if (f.error === 'day' || !dateOf(day)) return clarify(T('Please give one valid date in YYYY-MM-DD format.', 'Нэг зөв огноог YYYY-MM-DD хэлбэрээр оруулна уу.'));
    if (f.error === 'time') return clarify(T('Please give a single start or time range, such as “from 10:00 before 12:00”.',
      'Эхлэх цаг эсвэл хугацаа заана уу. Жишээ нь “10:00 цагаас 12:00 цагаас өмнө”.'));
    if (f.error) return unknown();
    const hasFields = f.day || f.service || f.room || f.doctor || f.start !== undefined || f.min > 0 || f.max < 1440;
    if (intent === 'help' && !hasFields) return help();
    if (!intent && !hasFields) return unknown();
    const service = S.services.find(s => s.id === (f.service ?? state.service ?? 'consult'));
    if (!service || !Array.isArray(bookings) || bookings.some(b => {
      const slot = S.status(b);
      return !slot.ok || slot.end !== b.end;
    })) {
      return clarify(T('I could not verify the local schedule. Check the selected service and bookings.',
        'Хуваарийг шалгаж чадсангүй. Сонгосон үйлчилгээ болон захиалгаа шалгана уу.'));
    }

    const inWindow = start => f.start !== undefined ? start === f.start : start >= f.min && start < f.max;
    const fits = b => (!f.service || f.service === b.service) && (!f.doctor || f.doctor === b.doctor) && (!f.room || f.room === b.room);
    if (intent === 'bookings') {
      const visits = bookings.filter(v => (!f.day || f.day === v.day) && fits(v) && inWindow(v.start))
        .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
      if (!visits.length) return answer(intent, T('No matching bookings on this device.', 'Энэ төхөөрөмж дээр тохирох захиалга алга.'));
      const lines = visits.slice(0, 4).map(v => [v.day, clock(v.start) + '–' + clock(v.end),
        label(S.services.find(s => s.id === v.service)), label(S.doctors.find(d => d.id === v.doctor)),
        label(S.rooms.find(r => r.id === v.room)) + ' ' + v.room, v.id].join(' · '));
      const title = T('Your local bookings', 'Таны захиалгууд') + ' (' + visits.length + ')';
      if (visits.length > 4) lines.push(T('See all in My bookings.', 'Бүгдийг “Миний захиалга” хэсгээс харна уу.'));
      return answer(intent, [title, ...lines].join('\n'));
    }
    if (intent === 'busy') {
      const matches = v => day === v.day && fits(v) && (f.start === undefined ? inWindow(v.start) : v.start <= f.start && f.start < v.end);
      const sample = S.seed(day).filter(matches).length, localCount = bookings.filter(matches).length;
      const when = day + (f.start !== undefined ? ' ' + clock(f.start) : '');
      return answer(intent, when + ' · ' + T(
        (sample + localCount) + (sample + localCount === 1 ? ' visit' : ' visits') + ' (' + sample + ' sample, ' + localCount + ' local).',
        'Нийт ' + (sample + localCount) + ' үзлэг (' + sample + ' жишээ, ' + localCount + ' таны захиалга).'));
    }

    // Rank feasible pairs within each time. Explicit filters are always mandatory.
    const pairs = [];
    for (const room of S.rooms) for (const doctor of S.doctors) {
      if ((f.room && f.room !== room.id) || (f.doctor && f.doctor !== doctor.id)) continue;
      const score = (doctor.id === state.doctor ? 4 : 0) + (room.id === state.room ? 2 : 0) +
        (doctor.id === room.doctorId ? 1 : 0);
      pairs.push({ room: room.id, doctor: doctor.id, score });
    }
    pairs.sort((a, b) => b.score - a.score);
    const choices = [], reasons = new Set();
    for (const start of S.times.filter(inWindow)) {
      for (const { room, doctor } of pairs) {
        const request = { room, day, start, doctor, service: service.id };
        const check = S.status(request, bookings);
        if (!check.ok) { reasons.add(check.reason); continue; }
        if (f.start !== undefined && choices.some(c => c.room === room || c.doctor === doctor)) continue;
        choices.push(request);
        if (f.start === undefined || choices.length === 4) break;
      }
      if (choices.length === 4) break;
    }
    const summary = day + ' · ' + label(service) + ' · ';
    if (choices.length) return answer('availability', summary + T('Available starts. Select one to review.', 'Сул цагаас сонгож дэлгэрэнгүй харна уу.'), choices);
    let why = T('No matching time. Try a different start or day.', 'Тохирох сул цаг алга. Өөр цаг эсвэл өдөр сонгоно уу.');
    if (!reasons.size) why = T('Start on the hour or half hour between 09:00 and 17:00.', '09:00–17:00 хооронд бүтэн эсвэл хагас цаг сонгоно уу.');
    else if (reasons.size === 1 && reasons.has('break')) why = T('This overlaps lunch from 13:00 to 14:00.', 'Цайны цагтай давхцаж байна (13:00–14:00).');
    else if (reasons.size === 1 && reasons.has('closed')) why = T('The visit must finish by 18:00.', 'Үзлэг 18:00 гэхэд дууссан байх ёстой.');
    else if (f.room && reasons.size === 1 && reasons.has('room')) why = T('Room ' + f.room + ' is booked at that time.', f.room + ' өрөө энэ үед захиалгатай байна.');
    else if (f.doctor && reasons.has('doctor')) why = T('That dentist is booked at the requested time.', 'Энэ эмч тухайн цагт захиалгатай байна.');
    return answer('availability', summary + why);
  }

  const api = Object.freeze({ ask });
  if (common) module.exports = api;
  else root.ClinicSecretary = api;
})(typeof window === 'undefined' ? globalThis : window);
