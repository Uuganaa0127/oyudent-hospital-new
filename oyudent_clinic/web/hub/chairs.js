// Clinic v4 owns every dentist, service and visit. This view only proposes appointments.
(function (root) {
  'use strict';
  const common = typeof module !== 'undefined' && module.exports;
  const M = common ? require('./model.js') : root.OyudentClinic;
  const durations = [15, 30, 45, 60, 90, 120];
  const fold = name => String(name || '').trim().toLowerCase();
  const serviceNames = [
    ['consult', 'consultation', 'checkup', 'check-up', 'зөвлөгөө', 'үзлэг'],
    ['cleaning', 'teeth cleaning', 'цэвэрлэгээ', 'шүд цэвэрлэх', 'шүдний цэвэрлэгээ'],
    ['restoration', 'filling', 'ломбо', 'ломбо тавих'],
    ['crown', 'crown fitting', 'бүрээс', 'бүрээс тааруулах'],
    ['follow-up', 'follow up', 'давтан үзлэг'],
    ['implant', 'implant placement', 'имплант', 'имплант суулгах']
  ];
  const canBook = ctx => ['admin', 'reception'].includes(ctx.role);
  const roomKey = d => fold(d.room) ? 'room:' + fold(d.room) : 'doctor:' + d.id;
  function chairs(ctx) {
    const layout=ctx.floors?.clinic;
    if(layout){
      if(!canBook(ctx)&&!(ctx.role==='doctor'&&ctx.doctorId))return [];
      return layout.items.map(item=>({...item,key:item.id,assigned:true,
        doctors:ctx.clinic.doctors.filter(d=>item.doctorIds.includes(d.id)&&(canBook(ctx)||d.id===ctx.doctorId))
      })).filter(item=>canBook(ctx)||item.doctors.length);
    }
    const groups = new Map();
    for (const d of ctx.clinic.doctors) {
      if (!canBook(ctx) && !(ctx.role === 'doctor' && ctx.doctorId && d.id === ctx.doctorId)) continue;
      const key = roomKey(d);
      if (!groups.has(key)) groups.set(key, {
        key, name: d.room?.trim() || d.name, assigned: !!fold(d.room), doctors: []
      });
      groups.get(key).doctors.push(d);
    }
    return [...groups.values()];
  }
  // Visit times are half-open. Include visits straddling midnight. Unassigned rooms
  // are independent schedules, never a shared fictional chair.
  function conflict(c, visit) {
    const doctor = c.doctors.find(d => d.id === visit.dentist);
    const start = Date.parse(visit.start);
    if (!doctor || !Number.isFinite(start) || !durations.includes(visit.minutes)) return true;
    const peers = new Set(c.doctors.filter(d => roomKey(d) === roomKey(doctor)).map(d => d.id));
    return c.visits.some(v => v.stage !== 'cancelled' && (visit.id == null || v.id !== visit.id) &&
      (peers.has(v.dentist) || (visit.patient != null && visit.patient === v.patient)) &&
      start < Date.parse(v.start) + v.minutes * 60000 && Date.parse(v.start) < start + visit.minutes * 60000);
  }
  function request(day, minute, room, d, service, duration) {
    return { day, start: day + 'T' + clock(minute), chair: room.name, doctorId: d.id, duration, serviceId: service.id };
  }
  const blocked = (ctx, slot) => conflict(ctx.clinic, {
    dentist: slot.doctorId, minutes: slot.duration, start: slot.start
  });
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
  function dateOf(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day) || day.startsWith('0000')) return null;
    const date = new Date(day + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
  }
  const weekdays = [/sun(?:day)?|ням/, /mon(?:day)?|даваа/, /tue(?:sday)?|мягмар/,
    /wed(?:nesday)?|лхагва/, /thu(?:rsday)?|пүрэв/, /fri(?:day)?|баасан/, /sat(?:urday)?|бямба/];
  // A small vocabulary of linking words keeps unknown providers, services, dates
  // and unrelated questions from silently falling back to the selected filters.
  const known = new Set(tokens(Object.values(examples).flat().join(' ') + ' ' +
    'where which we who when how about here any other there available availability opening openings slots times time possible earliest first soonest asap please could would like want looking need find get make give suggest recommend show tell check have has with for of and at by from on this next that me us i can book booking reserve set up see visit see available clinic dentist dentists doctor dr dental teeth tooth service room rooms chair chairs free open appointment appointments all options session start starts starting slot now today morning afternoon a an the my your s d ' +
    'something anything anytime preferred whats request which day look up available arrange coming ' +
    'нь ямар энэ миний хүн эмнэлэг дээр хамт гариг гараг гарагт гаригт гарагийн гаригийн өглөөний юу надад өг өгнө үү үзүүлмээр шүдээ шүдний шүд суулгах хийлгэх авахуулах тааруулах болон хамгийн ойрын эхний цагийг цагаа цагууд цагт болох олж боломжтой боломж сул өрөөнд өрөө өрөөний өрөөг сандал сандалд сандлын эмч эмчид эмчийн эмчтэй эмчээр хайж хай өгөх захиалъя захиалмаар авмаар авья авах өдрийн өдөр үзүүлэхэд л байна уу бол бэ олох харуулаач харуулах'));
  function bounded(pattern) {
    return new RegExp('(?<![\\p{L}\\d])(?:' + pattern.source + ')(?![\\p{L}\\d])', 'gu');
  }
  function parse(input, today, rooms, catalog) {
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
    // Match only the current clinic's people, rooms and services. Longer names take priority.
    const names = new Map();
    function add(field, id, name) {
      const key = fold(name);
      if (!key) return;
      const prev = names.get(key);
      names.set(key, prev && prev.id !== id ? { field: 'ambiguous' } : { field, id });
    }
    for (const room of rooms) {
      if (room.assigned) {
        const label = fold(room.name);
        if (!/^\d+$|^[a-z]$/i.test(label)) add('room', room.key, label);
        const short = label.replace(/^(?:chair|room|сандал|өрөө)\s*#?\s*/, '');
        for (const word of ['room', 'chair', 'өрөө', 'сандал']) add('room', room.key, word + ' ' + short);
        add('room', room.key, short + ' өрөөнд');
      }
      for (const d of room.doctors) {
        const name = fold(d.name).replace(/^(?:dr\.?|эмч)\s+|\s+эмч$/g, '');
        add('doctor', d.id, name);
        add('doctor', d.id, name.split(' ')[0]);
      }
    }
    for (const s of catalog) {
      add('service', s.id, s.name);
      for (const aliases of serviceNames) if (aliases.includes(fold(s.name))) {
        for (const key of aliases) add('service', s.id, key);
      }
    }
    for (const key of [...names.keys()].sort((a, b) => b.length - a.length)) {
      const { field, id } = names.get(key);
      take(new RegExp(key.replace(/[.*+?^$()|[\]\\]/g, '\\$&')), () => {
        if (field === 'ambiguous') f.error = 'unknown'; else set(field, id);
      });
    }
    if (/(?:room|chair|өрөө|сандал)\s*#?\s*[\d]/u.test(rest)) f.error = 'room';
    take(/this morning|this afternoon/, phrase => {
      relative(0);
      if (phrase.endsWith('morning')) f.max = 720; else f.min = 720;
    });
    take(/morning|өглөө(?:ний)?|үд(?:ээс|ийн) өмнө/, () => { f.max = 720; });
    take(/afternoon|үдээс хойш|үдийн хойно/, () => { f.min = 720; });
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


  function ask(text, ctx, state = {}) {
    const { T, clinic: c } = ctx, rooms = chairs(ctx), today = M.day(ctx.now);
    const answer = (text, options = []) => ({ text, options });
    const help = () => answer(T('Try “Tomorrow after 2 pm” or “How busy is Monday?”. Suggestions use the appointment book.',
      '“Маргааш 14 цагаас хойш” эсвэл “Даваа гарагт хэр ачаалалтай вэ?” гэж асуугаарай.'));
    if (!rooms.length || !c.catalog.length || !text || text.length > 360) return help();
    const input = fold(text).replace(/\s+/gu, ' ').replace(/([ap])\.m\./g, '$1m').replace(/\bdr\./g, 'dr');
    if (/\b(cancel|delete|move|reschedule|change|confirm)\b|цуцал|өөрчил|баталгаажуул/.test(input))
      return answer(T('No changes made. Manage visits in the appointment book.', 'Өөрчлөлт хийгээгүй. Цагийн хуваарь хэсэгт захиалгаа удирдана уу.'));
    const f = parse(input, today, rooms, c.catalog);
    const day = f.day || state.day || today;
    const intent = classify(f.intentText);
    if (f.error || !dateOf(day)) return answer(T('Check the date, time and names. Choose one dentist or room from the list.',
      'Огноо, цаг болон нэрийг шалгана уу. Жагсаалтаас нэг эмч эсвэл өрөө сонгоно уу.'));
    if (!f.day && !f.service && !f.room && !f.doctor && f.start == null && !f.min && f.max === 1440 && (!intent || intent === 'help')) return help();
    const pairs = rooms.flatMap(room => room.doctors.map(d => ({ room, d })))
      .filter(({ room, d }) => (!f.doctor || d.id === f.doctor) && (!f.room || room.key === f.room))
      .sort((a, b) => Number(b.d.id === state.doctorId) - Number(a.d.id === state.doctorId));
    if (!pairs.length) return answer(T('This dentist is assigned to a different chair.', 'Энэ эмч өөр сандалд хуваарилагдсан.'));
    const svc = c.catalog.find(s => s.id === (f.service ?? state.serviceId)) || c.catalog[0];
    const duration = !f.service && durations.includes(state.duration) ? state.duration : svc.minutes;
    const fits = t => t >= f.min && t < f.max;
    if (intent === 'bookings' || intent === 'busy') {
      const visits = c.visits.filter(v => {
        const when = new Date(v.start), t = when.getHours() * 60 + when.getMinutes();
        return v.stage !== 'cancelled' && M.day(when) === day && pairs.some(p => p.d.id === v.dentist)
          && (!f.service || svc.name === v.service) && (f.start == null ? fits(t) : t <= f.start && t + v.minutes > f.start);
      }).sort((a,b) => Date.parse(a.start) - Date.parse(b.start));
      const times = visits.slice(0, 4).map(v => M.clock(new Date(v.start))).join(', ');
      return answer(day + ' · ' + visits.length + T(' appointments', ' захиалга') + (times ? ' · ' + times + (visits.length > 4 ? ' …' : '') : ''));
    }
    const options = [];
    const minutes = f.start != null ? [f.start] : Array.from({ length: 36 }, (_, i) => 540 + i * 15).filter(t => fits(t) && t + duration <= 1080);
    for (const t of minutes) {
      for (const { room, d } of pairs) {
        const slot = request(day, t, room, d, svc, duration);
        if (!blocked(ctx, slot)) {
          options.push(slot);
          if (f.start == null || options.length === 4) break;
        }
      }
      if (options.length === 4) break;
    }
    return answer(day + ' · ' + svc.name + ' · ' + duration + T(' min', ' мин') +
      (options.length ? '' : T(' · No matching time. Try another start or day.', ' · Сул цаг алга. Өөр цаг эсвэл өдөр сонгоно уу.')), options);
  }
  let active;
  function dispose(){ active?.dispose(); active=null; }
  function render(view,ctx,state={},onBook){
    dispose();
    const {T,E,clinic:c}=ctx, rooms=chairs(ctx), desk=canBook(ctx);
    const floors=root.OyudentFloors, layout=floors&&ctx.floors?.clinic;
    const canEdit=layout&&ctx.role==='admin'&&ctx.editFloor;
    const edit=canEdit?'<button type="button" class="fp-edit" data-cm="edit">'+T('Edit layout','Зураглал засах')+'</button>':'';
    view.onclick=null;
    if(!rooms.length||!c.catalog.length){
      view.innerHTML='<div class="cmap"><div class="panel cm-head"><p>'+T('No assigned chairs here. Ask an administrator to add a chair and link a dentist.','Холбосон сандал алга. Админаас сандал нэмж эмч холбохыг хүснэ үү.')+'</p>'+edit+'</div></div>';
      if(canEdit)view.querySelector('[data-cm=edit]').onclick=()=>ctx.editFloor(layout);
      return;
    }
    const s=state, showSecretary=s.openSecretary;
    s.openSecretary=false;
    const doctor=id=>c.doctors.find(d=>d.id===id);
    const roomIndex=()=>rooms.findIndex(r=>r.doctors.some(d=>d.id===s.doctorId)||(!s.doctorId&&r.id&&r.id===s.roomId));
    if(roomIndex()<0){s.doctorId=rooms[0].doctors[0]?.id;s.roomId=rooms[0].id}
    if(!dateOf(s.day))s.day=M.day(ctx.now);
    if(!Number.isInteger(s.minute)||s.minute<0||s.minute>=1440)s.minute=540;
    const service=()=>c.catalog.find(v=>v.id===s.serviceId);
    if(!service())s.serviceId=c.catalog[0].id;
    if(!durations.includes(s.duration))s.duration=service().minutes;
    const slot=(index=roomIndex(),t=s.minute)=>{
      const r=rooms[index],d=r.doctors.find(x=>x.id===s.doctorId)||r.doctors[0];
      return d?request(s.day,t,r,d,service(),s.duration):null;
    };
    const q=name=>view.querySelector('#cm-'+name);
    const button=(act,text,attr='')=>'<button type="button" data-cm="'+act+'" '+attr+'>'+text+'</button>';
    const option=(id,name)=>'<option value="'+E(id)+'">'+E(name)+'</option>';
    const field=(title,name,options)=>'<label>'+title+'<select id="cm-'+name+'">'+options+'</select></label>';
    const controls=[['left','↶',T('Rotate left','Зүүн эргүүлэх')],['right','↷',T('Rotate right','Баруун эргүүлэх')],['closer','+',T('Zoom in','Томруулах')],['farther','−',T('Zoom out','Жижигрүүлэх')],['plan',T('Plan','Дээрээс'),T('Floor plan','Дээрээс')],['home','3D',T('Reset view','Эхний байрлал')]];
    const examples=[T('Earliest tomorrow','Маргааш хамгийн эрт'),T('After 2 pm','14 цагаас хойш'),T('How busy today?','Өнөөдрийн ачаалал')];
    const ai=T('AI Secretary','AI нарийн бичиг');
    const avail=T('Available','Сул'),busy=T('Booked','Захиалгатай');
    view.innerHTML='<section class="cmap">'+
      '<div class="cm-tools panel"><label>'+T('Date','Огноо')+'<input type="date" id="cm-day"></label><label>'+T('Start','Эхлэх')+'<input type="time" id="cm-time"></label>'+
      field(T('Service','Үйлчилгээ'),'svc',c.catalog.map(v=>option(v.id,v.name)).join(''))+
      field(T('Duration','Хугацаа'),'duration',durations.map(m=>option(m,m+T(' min',' мин'))).join(''))+'</div>'+
      '<div class="cm-row"><div class="panel cm-map"><div class="cm-head"><strong>'+T('Chair availability','Сандлын хуваарь')+'</strong><span id="cm-free"></span>'+edit+'</div>'+
      '<div id="cm-stage"></div><div class="cm-bar" id="cm-bar">'+controls.map(([act,icon,label])=>button('cam-'+act,icon,'title="'+label+'" aria-label="'+label+'"')).join('')+'</div>'+
      '<div id="cm-pages"></div><div id="cm-rooms"></div></div>'+
      '<div class="cm-side"><section class="panel cm-visit"><div id="cm-presence"></div>'+field(T('Dentist','Эмч'),'dentist',rooms.flatMap(r=>r.doctors.map(d=>option(d.id,d.name))).join(''))+
      '<div id="cm-current"></div><div id="cm-times"></div><div id="cm-action"></div></section>'+
      '<section class="panel cm-ai"><div class="cm-head"><strong><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 3Q10 12 2 12Q10 12 10 21Q10 12 18 12Q10 12 10 3M19 2V8M16 5H22"/></svg>'+ai+'</strong><small>'+T('On device','Төхөөрөмж дээр')+'</small></div>'+
      '<form id="cm-form"><input id="cm-message" type="search" maxlength="360" autocomplete="off" aria-label="'+ai+'" placeholder="'+T('Find a time or ask about a day','Сул цаг эсвэл өдрийн ачаалал хайх')+'"><button type="submit" aria-label="'+T('Ask','Асуух')+'">↑</button></form>'+
      '<div class="cm-chips">'+examples.map((x,i)=>button('ex-'+i,x)).join('')+'</div><div role="status" id="cm-answer"></div></section></div></div></section>';
    if(!q('day'))return;
    let offset=-4, suggestions=[],controller;
    const unassigned=T('No dentist assigned','Эмч оноогоогүй');
    function live(){
      if(!layout)return;
      const index=roomIndex(),now=new Date(),labels=floors.states(T),types=floors.chairNames(T);
      const readings=rooms.map(r=>floors.presence(c,r,ctx.floors.presence,now));
      const rows=rooms.map((r,i)=>({status:readings[i].status,label:r.name+' · '+types[r.type]+' · '+labels[readings[i].status]}));
      controller.paint(index,rows);
      const markup=rooms.map((r,i)=>{
        const proposal=slot(i),taken=!proposal||blocked(ctx,proposal);
        return button('room-'+i,'<i>'+(i+1)+'</i><span><b>'+E(r.name)+'</b><small>'+types[r.type]+' · '+E(labels[readings[i].status])+'</small><small>'+
         (proposal?clock(s.minute)+' · '+(taken?busy:avail):unassigned)+'</small></span>',
         'data-phase="'+readings[i].status+'" aria-pressed="'+(index===i)+'" data-taken="'+taken+'"');
      }).join('');
      if(q('rooms').dataset.markup!==markup){q('rooms').innerHTML=markup;q('rooms').dataset.markup=markup}
      const status=floors.occupancy(ctx,rooms[index],readings[index]);
      if(q('presence').dataset.markup!==status){q('presence').innerHTML=status;q('presence').dataset.markup=status}
    }
    if(layout){
      q('stage').innerHTML=floors.mapHTML(layout,T);
      controller=floors.stage(q('stage'),layout,chooseRoom,T);
      const interval=setInterval(()=>{if(!document.hidden&&view.isConnected)live()},15000);
      active={control:controller.control,dispose(){clearInterval(interval);controller.dispose()}};
      const count=c.doctors.filter(d=>(desk||d.id===ctx.doctorId)&&!rooms.some(r=>r.doctorIds.includes(d.id))).length;
      if(count)q('pages').textContent=count+T(' dentist(s) without a mapped chair. See Agenda.',' эмч сандалтай холбогдоогүй байна. Жагсаалтаас харна уу.');
    }
    const message=q('message');
    function showAnswer(){
      if(!message.value.trim()){q('answer').innerHTML='';suggestions=[];return}
      const answer=ask(message.value,ctx,s);
      suggestions=answer.options;
      q('answer').innerHTML='<p>'+E(answer.text)+'</p>'+suggestions.map((v,i)=>button('choose-'+i,'<b>'+v.start.slice(11)+'</b> '+E(doctor(v.doctorId).name)+' · '+E(v.chair)+' <span>→</span>')).join('');
    }
    function page(n){
      dispose();offset=n;
      const subset=rooms.slice(n,n+4);
      q('stage').innerHTML='<canvas tabindex="0" aria-label="'+T('Drag or use arrow keys to rotate the clinic','Чирэх эсвэл сум ашиглан эргүүлнэ үү')+'"></canvas>'+subset.map((r,i)=>button('room-'+(n+i),String(n+i+1),'class="cm-pin"')).join('');
      const pins=[...q('stage').querySelectorAll('.cm-pin')];
      q('stage').hidden=q('bar').hidden=false;
      try{
        active=root.ChairScene.mount(q('stage').querySelector('canvas'),pins,id=>{
          const i=root.ChairScene.rooms.findIndex(r=>r.id===id);
          if(i===-1){offset=-4;update()}else if(subset[i])chooseRoom(n+i);
        });
      }catch{q('stage').hidden=q('bar').hidden=true}
      q('pages').innerHTML=rooms.length<=4?'':button('prev','‹','aria-label="'+T('Previous chairs','Өмнөх')+'" '+(n?'':'disabled'))+
        (n+1)+'–'+Math.min(n+4,rooms.length)+' / '+rooms.length+button('next','›','aria-label="'+T('Next chairs','Дараах')+'" '+(n+4>=rooms.length?'disabled':''));
    }
    function update(){
      q('day').value=s.day;q('time').value=clock(s.minute);q('svc').value=s.serviceId;q('duration').value=s.duration;q('dentist').value=s.doctorId;
      const index=roomIndex(),current=slot(),nowBusy=!current||blocked(ctx,current);
      const n=Math.floor(index/4)*4;
      const taken=rooms.map((_,i)=>!slot(i)||blocked(ctx,slot(i)));
      q('free').textContent=taken.filter(x=>!x).length+' / '+rooms.length+' '+avail+' · '+clock(s.minute);
      if(layout){
       live();
       q('dentist').parentElement.hidden=!current;
       if(!current){
        q('current').textContent=unassigned;q('times').innerHTML='';q('action').innerHTML='';
        if(s.question){message.value=s.question;showAnswer()}
        return;
       }
      }else{
      if(offset!==n)page(n);
      if(active)active.select(root.ChairScene.rooms[index-n].id);
      q('rooms').innerHTML=rooms.slice(n,n+4).map((r,i)=>{
        const key=n+i, label=taken[key]?busy:avail;
        const pin=q('stage').querySelectorAll('.cm-pin')[i];
        const attributes='aria-pressed="'+(key===index)+'" data-taken="'+taken[key]+'"';
        pin.setAttribute('aria-pressed',key===index);pin.dataset.taken=taken[key];
        pin.title=r.name+' · '+label;pin.setAttribute('aria-label',pin.title);
        return button('room-'+key,'<i>'+(key+1)+'</i><span><b>'+E(r.name)+'</b><small>'+label+'</small></span>',attributes);
      }).join('');
      }
      q('current').innerHTML='<b>'+E(current.chair)+'</b><span>'+clock(s.minute)+' – '+clock((s.minute+s.duration)%1440)+'</span><small data-taken="'+nowBusy+'">'+(nowBusy?busy:avail)+'</small>';
      const quick=Array.from({length:18},(_,i)=>540+i*30).filter(t=>t+s.duration<=1080);
      q('times').innerHTML=quick.map(t=>button('time-'+t,clock(t),'aria-pressed="'+(s.minute===t)+'" '+(blocked(ctx,slot(index,t))?'disabled':''))).join('');
      q('action').innerHTML=desk?button('book',T('Book a visit','Цаг авах')+' →',nowBusy?'disabled':''):'<small>'+T('Your appointments only','Зөвхөн таны цагууд')+'</small>';
      if(s.question){message.value=s.question;showAnswer()}
    }
    function chooseRoom(i){if(rooms[i]){s.doctorId=rooms[i].doctors[0]?.id;s.roomId=rooms[i].id;update()}}
    function setDay(day){if(day!==s.day){s.day=day;ctx.onChairDay?.(day)}}
    function review(v){
      if(!v||blocked(ctx,v))return update();
      s.minute=+v.start.slice(11,13)*60+(+v.start.slice(14));s.doctorId=v.doctorId;
      s.serviceId=v.serviceId;s.duration=v.duration;setDay(v.day);update();
      if(desk)onBook(v);
    }
    function submit(){s.question=message.value.trim();showAnswer()}
    q('form').onsubmit=e=>{e.preventDefault();submit()};
    message.oninput=()=>{s.question='';suggestions=[];q('answer').innerHTML=''};
    q('day').onchange=e=>{if(dateOf(e.target.value))setDay(e.target.value);update()};
    q('time').onchange=e=>{const value=e.target.value;if(value)s.minute=+value.slice(0,2)*60+(+value.slice(3));update()};
    q('svc').onchange=e=>{s.serviceId=+e.target.value;s.duration=service().minutes;update()};
    q('duration').onchange=e=>{s.duration=+e.target.value;update()};
    q('dentist').onchange=e=>{s.doctorId=e.target.value;update()};
    view.onclick=e=>{
      const b=e.target.closest('[data-cm]');if(!b||b.disabled)return;
      const [cmd,id]=b.dataset.cm.split('-');
      if(cmd==='edit'&&canEdit)return ctx.editFloor(layout);
      if(cmd==='presence'&&layout){
       b.disabled=true;
       ctx.setPresence(rooms[roomIndex()].id,id).catch(err=>{ctx.error(err);b.disabled=false});return;
      }
      if(cmd==='cam')active?.control(id);
      if(cmd==='prev'||cmd==='next')chooseRoom(offset+(cmd==='prev'?-4:4));
      if(cmd==='room')chooseRoom(+id);
      if(cmd==='time'){s.minute=+id;update()}
      if(cmd==='book'&&desk)review(slot());
      if(cmd==='ex'){message.value=examples[+id];submit()}
      if(cmd==='choose')review(suggestions[+id]);
    };
    update();
    if(showSecretary)message.focus();
  }
  const api={render,dispose,conflict};
  if(common)module.exports={...api,ask,chairs};else root.OyudentChairs=api;
})(globalThis);
