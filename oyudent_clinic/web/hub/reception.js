/* Clinic reception. The schedule remains authoritative for patient and visit identity. */
(function(root){
'use strict';
const common=typeof module!=='undefined'&&module.exports;
const M=common?require('./model.js'):root.OyudentClinic;
const D=common?require('./frontdesk.js'):root.OyudentFrontDesk;
const intake=common?require('./intake.js'):root.OyudentIntake;
const allowed=ctx=>['reception','admin'].includes(ctx.role);
function patientSummary(clinic,id,now){
 const visits=clinic.visits.filter(v=>v.patient===id);
 const {rate,completed,missed,resolved}=intake.attendance(visits);
 const last=resolved.find(v=>v.stage==='finished');
 const next=visits.filter(v=>v.stage==='booked'&&Date.parse(v.start)>+now).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
 return {rate,completed,missed,last,next,resolved};
}
function queue(ctx,day,now,ledger,flow){
 if(!allowed(ctx))return [];
 const byId=new Map(ctx.clinic.visits.map(v=>[v.id,v])),rooms=new Map(ctx.clinic.doctors.map(d=>[d.id,d.room]));
 const confirmed=new Set(flow?.confirmed);
 return D.queue(ctx,day).map(row=>{
  const v=byId.get(row.id),status=ledger?.visits?.[row.id]?.status;
  const closed=row.phase==='finished'&&['paid','waived'].includes(status);
  const elapsed=row.phase==='waiting'&&v.checkedInAt?Math.max(0,Math.floor((+now-Date.parse(v.checkedInAt))/60000)):null;
  const call=ctx.waitingCalls?.[v.id];
  const phase=closed?'closed':row.phase;
  const offline=phase==='waiting'&&Array.isArray(ctx.reachableDentists)&&!ctx.reachableDentists.includes(v.dentist);
  const action=({booked:day!==M.day(now)?'message':'arrive',waiting:call||offline?'chart':'page',active:'chair',
   finished:'pay',closed:'rebook',missed:'callback'})[phase];
  return {...row,phase,elapsed,call,offline,action,room:rooms.get(v.dentist)||'',confirmed:confirmed.has(v.id)};
 });
}
function counts(rows){
 const totals={booked:0,waiting:0,active:0,finished:0,closed:0,missed:0};
 for(const r of rows)totals[r.phase]++;
 return totals;
}
function priority(rows,flow,T){
 const tasks=[];
 const add=(kind,title,note,id)=>tasks.push({kind,title,note,id});
 const count=(n,one,many,mn)=>n+T(n===1?one:many,mn);
 const overdue=rows.filter(r=>r.phase==='waiting'&&r.elapsed>=15&&!r.call).sort((a,b)=>b.elapsed-a.elapsed);
 if(overdue.length)add('visit',T('Long wait','Удаан хүлээж байна'),overdue[0].name+' · '+overdue[0].elapsed+T(' min',' мин'),overdue[0].id);
 const s=flow?.summary||{};
 if(s.delayed)add('delays',T('Doctor running late','Эмч хоцорч байна'),count(s.delayed,' booking affected',' bookings affected',' цагт нөлөөлнө'));
 if(s.openings)add('waitlist',T('Cancellation match','Сул цаг гарлаа'),count(s.openings,' matching opening',' matching openings',' сул цаг жагсаалттай таарлаа'));
 if(s.callbacks)add('callbacks',T('Call back','Эргэж залгах'),count(s.callbacks,' pending call',' pending calls',' хүлээгдэж байна'));
 if(s.unconfirmed)add('confirm',T('Confirm tomorrow','Маргаашийн цаг'),count(s.unconfirmed,' unconfirmed visit',' unconfirmed visits',' батлаагүй цаг'));
 const due=rows.filter(r=>r.phase==='finished');
 if(due.length)add('checkout',T('Checkout pending','Тооцоо хүлээж байна'),count(due.length,' visit to review',' visits to review',' үзлэг шалгах'),due[0].id);
 return tasks;
}
function mount(host,ctx,s){
 if(!allowed(ctx)){host.replaceChildren();return}
 const {T,E,clinic:c,icon}=ctx;
 let closed=false,loading=false,ledger=null,flow=null,failed=false,offset=0;
 const live=()=>!closed&&ctx.valid();
 const now=()=>new Date(Date.now()+offset);
 const date=d=>new Date(d+'T12:00').toLocaleDateString(ctx.mn?'mn-MN':'en-GB',{weekday:'short',day:'numeric',month:'short'});
 const money=n=>Number(n).toLocaleString('en-US')+' ₮';
 const people=new Map(c.patients.map(p=>[p.id,p]));
 const doctors=new Map(c.doctors.map(d=>[d.id,d.name]));
 const btn=(k,label,id='',cl='',art='')=>'<button type="button" class="hbtn '+cl+'" data-rx="'+k+'" data-key="'+E(id)+'">'+(art?icon(art):'')+E(label)+'</button>';
 const query=k=>host.querySelector('[data-rx="'+k+'"]');
 const group=()=>host.querySelector('.rx-body');
 const labels={booked:T('Booked','Захиалсан'),waiting:T('Waiting','Хүлээж буй'),active:T('In treatment','Эмчилгээнд'),
  finished:T('Checkout','Тооцоо'),closed:T('Settled','Төлсөн'),missed:T('Missed','Ирээгүй')};
 const ops={arrive:T('Check in','Ирсэн'),page:T('Notify doctor','Эмчид мэдэгдэх'),chair:T('View chair','Сандал харах'),
  chart:T('Open patient','Карт нээх'),pay:T('Check out','Тооцоо хийх'),rebook:T('Rebook','Дахин цаг өгөх'),
  callback:T('Call back','Эргэж залгах'),message:T('Message','Зурвас')};
 const initial=c.visits.find(v=>v.id===s.visit);
 if(initial)s.day=M.day(new Date(initial.start));
 if(!s.day)s.day=M.day(ctx.now);
 if(!Object.hasOwn(labels,s.filter))s.filter='all';
 s.q=s.q||'';
 const title=T('Today','Өнөөдөр');
 host.innerHTML='<section class="rx"><header class="rx-top"><div><h1>'+T('Front desk','Хүлээн авах')+'</h1><small><span class="rx-dot"></span>'+
  E(ctx.branch.name)+' · <time data-rx="clock"></time></small></div><div class="actions">'+
  btn('tv',T('Queue display','Дэлгэц'),'','','classic')+btn('register',T('Add patient','Бүртгэх'),'','','register')+
  btn('book',T('New booking','Цаг өгөх'),'','primary','plus')+'</div></header>'+
  '<div class="rx-layout"><div><div class="rx-heading"><div class="actions">'+btn('today',title,'','mini')+
  '<input data-rx="date" aria-label="'+T('Queue date','Өдөр')+'" type="date" value="'+s.day+'"></div><small data-rx="date-label"></small></div>'+
  '<div data-rx="counts" class="rx-counts"></div><section class="rx-queue"><header><h2>'+T('Patient queue','Үйлчлүүлэгчийн дараалал')+
  '</h2><div class="rx-lookup">'+icon('search')+'<input type="search" autocomplete="off" aria-label="'+T('Filter queue','Дараалал шүүх')+
  '" data-rx="search" placeholder="'+T('Name, phone or doctor','Нэр, утас, эмч')+'" value="'+E(s.q)+'"></div></header>'+
  '<div class="rx-filter" data-rx="filters"></div><div class="rx-body"></div></section></div>'+
  '<aside><div class="rx-focus" data-rx="details"></div><section class="rx-priority" data-rx="todo"></section></aside></div></section>';
 let rows=[],chosen;
 function rowSearch(row){
  const q=s.q.trim().toLowerCase();
  if(!q)return true;
  const p=people.get(row.patient),digits=q.replace(/[\s()+-]/g,'');
  return [row.name,row.doctor,row.room,M.chart(p.id)].some(v=>v.toLowerCase().includes(q))||
   (/^\d+$/.test(digits)&&(p.phone.replace(/\D/g,'').includes(digits)||intake.phoneKey(p.phone)===intake.phoneKey(q)&&!!intake.phoneKey(q)));
 }
 function draw(){
  if(!live())return;
  const time=now(),was=group().scrollTop;
  rows=queue(ctx,s.day,time,ledger,flow);
  const stats=counts(rows);
  query('date').value=s.day;query('clock').textContent=M.clock(time);
  query('date-label').textContent=date(s.day);
  query('counts').innerHTML=['booked','waiting','active','finished'].map((key,i)=>
   '<button type="button" class="rx-count" data-rx="filter" data-key="'+key+'" data-tone="'+i+'" aria-pressed="'+(s.filter===key)+'">'+
   '<span>'+icon(['appointments','time','chairs','billing'][i])+'</span><div><strong>'+(key==='finished'&&!ledger?'—':stats[key])+'</strong>'+
   '<small>'+[T('Expected','Ирэх'),labels.waiting,labels.active,T('Ready to pay','Тооцоо хийх')][i]+'</small></div></button>').join('');
  const subset=rows.filter(r=>(s.filter==='all'||s.filter===r.phase)&&rowSearch(r));
  const filters=[['all',T('All visits','Бүх үзлэг')],['closed',labels.closed],['missed',labels.missed]];
  query('filters').innerHTML=filters.map(([k,label])=>'<button type="button" data-rx="filter" data-key="'+k+'" aria-pressed="'+(k===s.filter)+'">'+
   label+' <b>'+(k==='all'?rows.length:stats[k])+'</b></button>').join('')+'<small>'+subset.length+' / '+rows.length+'</small>';
  chosen=subset.find(r=>r.id===s.visit)||subset.find(r=>r.phase==='waiting')||subset.find(r=>r.phase==='finished')||subset[0];
  s.visit=chosen?.id;
  group().innerHTML=subset.length?'<div class="rx-columns">'+[T('Time','Цаг'),T('Patient','Үйлчлүүлэгч'),T('Doctor / chair','Эмч / сандал'),
   T('Status','Төлөв'),T('Next action','Дараагийн алхам')].map(x=>'<span>'+x+'</span>').join('')+'</div>'+subset.map(r=>{
   const note=r.phase==='waiting'?(r.call?(r.call==='seen'?T('Acknowledged','Хүлээн авсан'):T('Doctor notified','Мэдэгдсэн')):Number.isFinite(r.elapsed)?r.elapsed+T(' min',' мин'):''):
    r.confirmed?T('Confirmed','Баталсан'):'';
   return '<div class="rx-row" data-selected="'+(chosen===r)+'"><button type="button" data-rx="focus" data-key="'+r.id+'" aria-pressed="'+(chosen===r)+'"><time>'+r.time+
    '</time><span><strong>'+E(r.name)+'</strong><small>'+E(M.chart(r.patient))+'</small></span><span class="rx-doctor">'+E(r.doctor)+'<small>'+E(r.room||'—')+'</small></span>'+
    '<span><b class="rx-state" data-phase="'+r.phase+'">'+labels[r.phase]+'</b>'+(note?'<small>'+E(note)+'</small>':'')+'</span></button>'+
    btn(r.action,ops[r.action],r.id,'mini'+(r.phase==='finished'||r.action==='arrive'?' primary':''))+'</div>';
  }).join(''):'<div class="empty">'+(rows.length?T('No matching visits','Тохирох үзлэг олдсонгүй'):T('No appointments for this day','Энэ өдөр цаг алга'))+'</div>';
  group().scrollTop=was;
  detail();
  const tasks=priority(s.day===M.day(time)?rows:queue(ctx,M.day(time),time,ledger,flow),flow,T);
  query('todo').innerHTML='<h2>'+icon('secretary')+T('Needs attention','Анхаарах зүйлс')+'</h2>'+
    (failed?'<div class="rx-failed">'+T('Some updates are unavailable.','Зарим мэдээлэл шинэчлэгдсэнгүй.')+btn('retry',T('Retry','Дахин оролдох'),'','mini')+'</div>':'')+
    (tasks.map(task=>'<button type="button" data-rx="task" data-kind="'+task.kind+'" data-key="'+(task.id||'')+'"><span><strong>'+task.title+'</strong><small>'+E(task.note)+'</small></span>'+icon('arrow')+'</button>').join('')||
    '<p>'+(!flow||!ledger?T('Checking the branch…','Салбарыг шалгаж байна…'):T('No urgent follow-ups','Яаралтай ажил алга'))+'</p>');
 }
 function detail(){
  const r=chosen;
  if(!r){query('details').innerHTML='<h2>'+T('Reception tools','Бүртгэлийн хэрэгсэл')+'</h2>'+
    '<div class="rx-tools">'+btn('waitlist',T('Wait list','Хүлээлгийн жагсаалт'))+btn('branches',T('Find a time','Цаг хайх'))+'</div>';return}
  const p=people.get(r.patient),v=c.visits.find(x=>x.id===r.id);
  const h=patientSummary(c,p.id,now()),next=D.nextVisit(ctx,r,now());
  const balance=ledger?.balances?.[p.id]||0;
  const tool=(key,label)=>btn(key,label,r.id,'mini');
  const tools=[];
  if(r.action!=='chart')tools.push(tool('chart',ops.chart));
  if(r.action!=='message')tools.push(tool('message',ops.message));
  if(r.phase==='booked'){
   tools.push(tool('move',T('Reschedule','Цаг солих')),tool('cancel',T('Cancel visit','Цуцлах')));
   if(intake.canMarkMissed(v,+now()))tools.push(tool('missed',T('Mark missed','Ирээгүй')));
   if(h.completed&&s.day===M.day(now()))tools.push(tool('checkin',T('Check-in QR','Ирцийн QR')));
  }
  if(['waiting','booked'].includes(r.phase))tools.push(tool('consent',T('Consent QR','Зөвшөөрлийн QR')));
  if(['waiting','booked','active'].includes(r.phase))tools.push(tool('results',T('Responses','Хариу')));
  if(r.phase==='waiting'||r.phase==='active')tools.push(tool('delays',T('Report delay','Хоцролт')));
  if(['finished','closed'].includes(r.phase)){
   tools.push(tool('survey',T('Feedback QR','Саналын QR')),tool('results',T('Responses','Хариу')));
   if(ctx.report)tools.push(tool('report',T('Visit report','Үзлэгийн тайлан')));
   if(r.phase==='finished')tools.push(tool('rebook',ops.rebook));
  }
  if(r.phase==='missed')tools.push(tool('undoMissed',T('Restore booking','Сэргээх')));
  if(r.action!=='callback')tools.push(tool('callback',ops.callback));
  if(!['closed','finished'].includes(r.phase))tools.push(tool('waitlist',T('Wait list','Хүлээлгийн жагсаалт')));
  const tip=r.offline&&!r.call?T('Doctor has no linked login. Notify the team directly.','Эмчийн эрх холбогдоогүй байна. Багт шууд мэдэгдээрэй.'):
   D.help(r.phase==='closed'?{...r,phase:'finished'}:r,next,now(),T)?.[0];
  const previous=h.resolved.find(x=>x.stage==='finished'&&x.id!==r.id&&Date.parse(x.start)<r.at);
  query('details').innerHTML='<div class="rx-person"><span>'+E(r.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join(''))+'</span><div><h2>'+E(r.name)+'</h2><small>'+E(p.phone)+' · '+E(M.chart(p.id))+'</small></div></div>'+
   '<div class="rx-appointment"><strong>'+r.time+' · '+E(v.service)+'</strong><small>'+E(r.doctor)+' · '+E(r.room)+'</small></div>'+
   (previous?'<p>'+T('Previous visit','Өмнөх үзлэг')+' <strong>'+E(doctors.get(previous.dentist))+' · '+date(M.day(new Date(previous.start)))+'</strong></p>':'')+
   (h.rate!==null?'<p>'+T('Attendance','Ирц')+' <strong>'+h.rate+'% · '+h.completed+' / '+(h.completed+h.missed)+'</strong></p>':'')+
   (next?'<p>'+T('Next visit','Дараагийн цаг')+' '+btn('next',date(next.day)+' · '+next.time,next.id,'mini')+'</p>':'')+
   '<p>'+T('Outstanding','Үлдэгдэл')+' '+(ledger?balance?tool('pay',money(balance)):'<strong>0 ₮</strong>':'—')+'</p>'+
   (tip?'<div class="rx-tip">'+E(tip)+'</div>':'')+'<div class="rx-tools">'+tools.join('')+'</div>';
 }
 function focus(id){
  const visit=c.visits.find(v=>v.id===id);if(!visit)return;
  s.q=query('search').value='';s.filter='all';s.visit=id;s.day=M.day(new Date(visit.start));draw();
 }
 async function sync(){
  if(!live()||loading||document.hidden)return;
  loading=true;
  try{
   const result=await Promise.allSettled([ctx.api('desk-balances'),ctx.api('desk-flow')]);
   if(!live())return;
   const unauth=result.find(r=>r.reason?.status===401);if(unauth)return ctx.error(unauth.reason);
   const [money,actions]=result.map(r=>r.value);
   ledger=money?.branch===ctx.branch.id&&money.revision===ctx.revision?money:null;
   flow=actions?.revision===ctx.revision?actions:null;
   failed=!ledger||!flow;
   if(flow&&Number.isFinite(Date.parse(flow.now)))offset=Date.parse(flow.now)-Date.now();
   if(live())draw();
  }finally{loading=false}
 }
 host.oninput=e=>{if(e.target.dataset.rx==='search'){s.q=e.target.value;s.visit=null;draw()}};
 host.onchange=e=>{if(e.target.dataset.rx==='date'&&e.target.value){s.day=e.target.value;s.filter='all';s.visit=null;draw()}};
 host.onclick=async e=>{
  const b=e.target.closest('button[data-rx]');if(!b||b.disabled||!live())return;
  const {rx:k,key,kind}=b.dataset,id=+key,r=rows.find(x=>x.id===id);
  try{
   if(k==='today'){s.day=M.day(now());s.visit=null;s.filter='all';s.q=query('search').value='';return draw()}
   if(k==='filter'){s.filter=key===s.filter?'all':key;s.visit=null;return draw()}
   if(k==='register')return ctx.register();
   if(k==='book')return ctx.book(null,{start:(s.day>=M.day(now())?s.day:M.day(now()))+'T09:00'});
   if(k==='tv')return await ctx.publicLink(null,'tv');
   if(k==='retry')return await ctx.refreshDesk();
   if(k==='next'||k==='task'&&kind==='visit')return focus(id);
   if(k==='task')return kind==='checkout'?ctx.openPayments({visit:id}):ctx.openMessages({tab:kind});
   if(k==='focus'&&r){
    s.visit=id;draw();
    if(window.innerWidth<910)query('details').scrollIntoView({block:'start'});
    return;
   }
   if(['waitlist','branches','delays','callback','message'].includes(k)){
    return ctx.openMessages({tab:k==='message'?'messages':k==='callback'?'callbacks':k,visit:r?.id,patient:r?.patient,doctor:r?.doctorId});
   }
   if(!r)return;
   s.visit=id;
   if(['checkin','consent','survey','results'].includes(k))return await ctx.publicLink(id,k);
   if(['arrive','cancel','missed','undoMissed'].includes(k))return await ctx.transition(k,id);
   if(k==='chart')return ctx.openPatient(r.patient);
   if(k==='page')return await ctx.pageDoctor(id);
   if(k==='chair')return ctx.openSchedule(r);
   if(k==='pay')return ctx.openPayments({patient:r.patient,filter:'due',visit:r.phase==='finished'?id:undefined});
   if(k==='report')return ctx.report?.(id);
   if(k==='move')return ctx.move(id);
   if(k==='rebook'){
    const next=D.nextVisit(ctx,r,now());
    if(next&&!await ctx.confirm(T('Another visit is booked for ','Дараагийн захиалга ')+next.day+' '+next.time+T('. Add another appointment?','. Дахин цаг нэмэх үү?')))return;
    return ctx.book(r.patient,{doctorId:r.doctorId});
   }
  }catch(ex){if(live())ctx.error(ex)}
 };
 draw();sync();
 const timer=setInterval(()=>{if(live()&&!document.hidden&&!document.querySelector('dialog[open]'))sync()},30000);
 return {unmount(){closed=true;clearInterval(timer)}};
}
const api={queue,counts,priority,patientSummary,mount};
if(common)module.exports=api;else root.OyudentReception=api;
})(globalThis);
