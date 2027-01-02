/* Reception works from the branch appointment book. Drafts are local to this view. */
(function(root){
'use strict';
const common=typeof module!=='undefined'&&module.exports;
const M=common?require('./model.js'):root.OyudentClinic;
const chairs=common?require('./chairs.js'):root.OyudentChairs;
const allowed=ctx=>['admin','reception'].includes(ctx.role);
const phases=['booked','waiting','active','finished','missed'];
const names=T=>({all:T('All','Бүгд'),booked:T('Booked','Захиалсан'),waiting:T('Waiting','Хүлээж буй'),
 active:T('In treatment','Эмчилгээнд'),finished:T('Check-out','Үзлэг дууссан'),missed:T('Missed','Ирээгүй')});
function stage(v,active){
 if(v.stage==='cancelled')return v.missed===true?'missed':null;
 if(v.stage==='arrived')return (v.startedAt||active.has(v.id))?'active':'waiting';
 return v.stage;
}
function queue(ctx,day){
 if(!allowed(ctx))return [];
 const {clinic:c}=ctx,active=new Set(c.activeVisitIds);
 const patients=new Map(c.patients.map(p=>[p.id,p])),docs=new Map(c.doctors.map(d=>[d.id,d]));
 const rows=[];
 for(const v of c.visits){
  const phase=stage(v,active),when=new Date(v.start),person=patients.get(v.patient);
  if(!person||!phases.includes(phase)||M.day(when)!==day)continue;
  // Reception's queue never needs to render a full appointment or medical record.
  rows.push({id:v.id,patient:v.patient,name:person.name,doctorId:v.dentist,doctor:docs.get(v.dentist)?.name||'',
   phase,time:M.clock(when),at:+when,until:+when+v.minutes*60000});
 }
 return rows.sort((a,b)=>a.at-b.at||a.id-b.id);
}
function nextVisit(ctx,row,now=ctx.now){
 if(!allowed(ctx))return null;
 const threshold=Math.max(+now,row.at);
 const next=ctx.clinic.visits.filter(v=>v.patient===row.patient&&v.id!==row.id&&
   v.stage==='booked'&&Date.parse(v.start)>threshold).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
 return next?{id:next.id,day:M.day(new Date(next.start)),time:M.clock(new Date(next.start))}:null;
}
function help(row,next,now,T){
 const upcoming=next&&next.day+' · '+next.time;
 const follow=next?T(' Your next appointment is on '+upcoming+'. Please let us know if you need a different time.',
  ' Таны дараагийн цаг '+upcoming+'. Цагаа өөрчлөх бол бидэнд мэдэгдээрэй.'):'';
 switch(row.phase){
  case 'booked':
   if(row.until<=+now)return [
    T('Check the attendance record before marking this visit missed.','Ирээгүй гэж бүртгэхээс өмнө ирцийг нягтлаарай.'),
    T('Hello. We’re checking our appointment records. Could you confirm whether you attended your appointment?',
      'Сайн байна уу? Цагийн бүртгэлээ нягталж байна. Та товлосон цагтаа ирсэн эсэхээ хэлж өгнө үү?')];
   return [T('Confirm the appointment and check in only on arrival.','Захиалгыг нягталж, үйлчлүүлэгч ирэхэд нь бүртгээрэй.'),
    T('Hello. Your appointment is scheduled for '+M.day(new Date(row.at))+' at '+row.time+'. Can you confirm this time or would another time work better?',
      'Сайн байна уу? Таны цаг '+M.day(new Date(row.at))+'-ны '+row.time+' цагт товлогдсон. Та энэ цагтаа ирэх үү, эсвэл өөр цаг сонгох уу?')];
  case 'waiting':return [
   T('Check with the care team before giving a wait estimate.','Хүлээх хугацаа хэлэхээсээ өмнө эмчийн багаас тодруулаарай.'),
   T('You’re checked in. Please take a seat. We’ll let you know when the team is ready.',
    'Таныг ирснээр бүртгэлээ. Та түр сууж хүлээнэ үү. Эмч бэлэн болоход танд мэдэгдэнэ.')];
  case 'active':return [
   T('Wait for the clinician to close the visit. Keep the chair reserved.','Эмч үзлэгийг дуусгах хүртэл сандлыг суллахгүй байгаарай.'),
   T('After your visit, please stop by reception for help with your receipt or next appointment.',
    'Үзлэгийн дараа баримт болон дараагийн цагийн талаар бүртгэлийн ажилтнаас лавлаарай.')];
  case 'missed':return [
   next?T('Review the existing booking before offering a new time.','Шинэ цаг санал болгохоос өмнө дараагийн захиалгыг шалгаарай.'):
    T('Offer to find a new time if the patient would like one.','Үйлчлүүлэгч хүсвэл өөр цаг санал болгоорой.'),
   T('Hello. We missed you at your appointment.','Сайн байна уу? Та товлосон цагтаа ирж амжаагүй байна.')+
    (follow||T(' Would you like us to look for another time?',' Өөр цаг санал болгох уу?'))];
  case 'finished':return [
   next?T('Review the receipt and confirm the next booking.','Баримтыг нягталж, дараагийн цагийг баталгаажуулаарай.'):
    T('Review the receipt. Offer another visit only if requested or advised by the dentist.','Баримтыг нягтлаарай. Эмч зөвлөсөн эсвэл үйлчлүүлэгч хүссэн бол дараагийн цаг санал болгоорой.'),
   T('Thank you for visiting us. Let us know if you need help with your receipt.','Манай эмнэлгээр үйлчлүүлсэнд баярлалаа. Баримттай холбоотой асуулт байвал бидэнд хэлээрэй.')+
    (follow||T(' If your dentist recommended a return visit, would you like help choosing a time?',
     ' Эмч дахин үзүүлэхийг зөвлөсөн бол цаг сонгоход тань туслах уу?'))];
 }
}
const validDay=day=>/^\d{4}-\d\d-\d\d$/.test(day)&&M.day(new Date(day+'T12:00'))===day;
function openings(ctx,row,f,now=ctx.now){
 if(!allowed(ctx)||!validDay(f.day)||f.day<M.day(now)||!chairs?.conflict)return [];
 const {clinic:c}=ctx,svc=c.catalog.find(s=>s.id===f.serviceId),doctor=c.doctors.find(d=>d.id===f.doctorId);
 if(!doctor||!svc||!doctor.room?.trim())return [];
 if(ctx.floors?.clinic&&!ctx.floors.clinic.items.some(it=>it.doctorIds.includes(doctor.id)))return [];
 const tables=ctx.role==='admin'?c.tables||{}:{};
 const linked=tables.employees?.find(e=>e.doctorId===doctor.id);
 if(linked&&(f.day<linked.start||linked.end&&f.day>linked.end||
    tables.leaveRequests?.some(l=>l.employee===linked.id&&l.status==='approved'&&l.start<=f.day&&f.day<=l.end)))return [];
 const onDay=s=>s.dentist===doctor.id&&s.day===f.day;
 const plan=ctx.deskAvailability?.find(onDay)||tables.staffing?.find(onDay);
 if(plan&&!plan.shift)return [];
 // For unconfirmed hours, only offer gaps for staff review in the same daytime window as 3D chairs.
 const [from,until]=plan?.shift||[540,1080];
 const options=[],duration=svc.minutes;
 const begin=Math.ceil(Math.max(from,f.min||0)/15)*15;
 for(let m=begin;m+duration<=until&&options.length<4;m+=15){
  if(plan?.leave&&m<plan.leave[1]&&m+duration>plan.leave[0])continue;
  const start=f.day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  if(Date.parse(start)<=+now||chairs.conflict(c,{dentist:doctor.id,patient:row.patient,start,minutes:duration}))continue;
  options.push({doctorId:doctor.id,start,duration,serviceId:svc.id,shiftKnown:!!plan?.shift});
 }
 return options;
}
const drafts=new WeakMap();
const icons={
 shift:'M5 4h14v16H5zM9 8h6m-6 4h7m-7 4h4',
 supply:'M12 2 2 7l10 5 10-5z M2 7v10l10 5 10-5V7M12 12v10M7 4.5l10 5',
 copy:'M9 8h11v13H9zM5 16H3V3h11v2',
 calendar:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15h3m3 0h2',
 person:'M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 9v6m-3-3h6',
 report:'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',
 talk:'M21 11a9 8 0 0 1-12 8l-6 2 2-5A9 8 0 1 1 21 11ZM9 11h6'
};
function mount(ctx,host,s={}){
 host.onchange=host.oninput=host.onclick=null;
 if(!allowed(ctx)){host.innerHTML='';return}
 const {T,E,clinic:c}=ctx,labels=names(T),today=M.day(ctx.now);
 const scope=JSON.stringify([ctx.branch?.id,ctx.actor,ctx.role]);
 const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
 const button=(op,label,cl='',art='')=>'<button type="button" data-fd="'+op+'" class="hbtn '+cl+'">'+(art?icon(art):'')+E(label)+'</button>';
 const option=(value,text,current)=>'<option value="'+E(value)+'"'+(current===value?' selected':'')+'>'+E(text)+'</option>';
 const q=name=>host.querySelector('[data-fd="'+name+'"]');
 const now=()=>common?ctx.now:new Date();
 if(s.scope!==scope){
  if(s.scope!=null){s.visit=null;s.day=today;s.filter='all';s.find=null}
  s.scope=scope;
 }
 const focus=c.visits.find(v=>v.id===s.visit);
 if(focus)s.day=M.day(new Date(focus.start));
 if(!validDay(s.day))s.day=today;
 if(!Object.hasOwn(labels,s.filter))s.filter='all';
 const filter=key=>{s.filter=key;s.visit=null;s.find=null;draw()};
 const badge=r=>'<span class="fd-phase" data-phase="'+r.phase+'">'+labels[r.phase]+'</span>';
 const actionDate=()=>'<input type="date" aria-label="'+T('Queue date','Хуваарийн өдөр')+'" data-fd="day" value="'+s.day+'">';
 let rows,selected,slots,template;
 function draw(){
  rows=queue(ctx,s.day);
  const focus=rows.find(r=>r.id===s.visit);
  if(focus&&s.filter!=='all'&&focus.phase!==s.filter)s.filter='all';
  const list=rows.filter(r=>s.filter==='all'||r.phase===s.filter);
  selected=focus||list.find(r=>r.phase==='waiting')||list.find(r=>r.phase==='booked'&&r.until>+now())||list[0];
  s.visit=selected?.id;
  if(s.find?.visit!==s.visit)s.find=null;
  const filters=Object.keys(labels).map(k=>'<button type="button" data-fd="filter" data-key="'+k+'" aria-pressed="'+(s.filter===k)+'">'+labels[k]+
   ' <b>'+(k==='all'?rows.length:rows.filter(r=>r.phase===k).length)+'</b></button>').join('');
  const listMarkup=list.map(r=>'<button type="button" data-fd="select" data-key="'+r.id+'" aria-pressed="'+(selected===r)+'"><time>'+r.time+
   '</time><span><strong>'+E(r.name)+'</strong><small>'+E(r.doctor)+'</small></span>'+badge(r)+'</button>').join('');
  const previous=host.querySelector('.fd-list')?.scrollTop||0;
  host.innerHTML='<section class="fd"><header class="hrow heading"><div><h1>'+T('Front desk','Хүлээн авах')+'</h1><p>'+
   T('Review each visit and prepare a message for the patient.','Үзлэг бүрийг нягталж, үйлчлүүлэгчид зориулсан зурвас бэлтгээрэй.')+
   '</p></div><div class="actions">'+button('today',T('Today','Өнөөдөр'),'quiet')+actionDate()+
   (ctx.openShift?button('shift',T('Shift handover','Ээлж хүлээлцэх'),'','shift'):'')+
   (ctx.openSupply?button('supply',T('Smart Supply','Ухаалаг хангамж'),'','supply'):'')+
   (ctx.deskRegister?button('register',T('Add patient','Үйлчлүүлэгч бүртгэх'),'primary','person'):'')+'</div></header>'+
   '<div class="fd-tabs">'+filters+'</div><div class="fd-grid"><div class="fd-list panel">'+(listMarkup||
    '<div class="empty">'+(rows.length?T('No visits match this filter.','Энэ төлөвтэй үзлэг алга.'):T('No appointments on this day.','Энэ өдөр цаг захиалга алга.'))+'</div>')+
   '</div><div data-fd="detail" class="stack"></div></div></section>';
  const rail=host.querySelector('.fd-list');
  rail.scrollTop=previous;
  const active=rail.querySelector('[aria-pressed="true"]');
  if(active&&(active.offsetTop<rail.scrollTop||active.offsetTop+active.offsetHeight>rail.scrollTop+rail.clientHeight))
    rail.scrollTop=active.offsetTop;
  detail();
 }
 function detail(){
  slots=[];
  const r=selected;
  if(!r){
   q('detail').innerHTML='<div class="panel fd-empty">'+icon('calendar')+'<h2>'+T('Ready for the next patient','Дараагийн үйлчлүүлэгчийг хүлээн авна')+'</h2>'+
    (rows.length?button('all',T('View all visits','Бүх үзлэг')):button('book',T('Book a visit','Цаг өгөх'),'primary'))+'</div>';
   return;
  }
  const next=nextVisit(ctx,r,now());
  const [tip,draft]=help(r,next,now(),T);
  template=draft;
  const prior=drafts.get(s);
  if(!prior||prior.scope!==scope||prior.visit!==r.id||prior.template!==template)
   drafts.set(s,{scope,visit:r.id,template,value:template});
  const check=r.phase==='booked'&&s.day<=M.day(now());
  const overdue=r.until<=+now();
  let actions='';
  if(check)actions+=button('arrive',T('Check in','Ирсэн'),'primary');
  if(r.phase==='booked'&&ctx.deskMove)actions+=button('move',T('Reschedule','Цаг солих'));
  if(check&&overdue)actions+=button('missed',T('Mark missed','Ирээгүй'));
  if(r.phase==='missed')actions+=button('undoMissed',T('Undo missed','Ирээгүй тэмдэглэгээг буцаах'));
  if(next)actions+=button('next',T('View next booking','Дараагийн захиалга'),'','calendar');
  const handoff=r.phase==='finished'?'<div class="fd-report">'+icon('report')+'<span>'+
   T('Completed visit included in the reporting queue.','Дууссан үзлэг тайлангийн жагсаалтад орлоо.')+'</span>'+
   (ctx.role==='admin'&&ctx.deskReport?button('report',T('Review report','Тайлан шалгах'),'mini'):'')+'</div>':'';
  const canFind=['finished','missed'].includes(r.phase)&&!next;
  const summary='<section class="panel fd-info"><div class="hrow"><div><h2>'+E(r.name)+'</h2><small>'+E(M.chart(r.patient))+
   ' · '+s.day+' · '+r.time+' · '+E(r.doctor)+'</small></div>'+button('chart',T('Open patient','Картыг нээх'))+
   '</div><div class="fd-tip">'+badge(r)+'<p>'+tip+'</p></div>'+(next?'<p class="fd-next">'+T('Next booking','Дараагийн цаг')+' · '+next.day+' · '+next.time+'</p>':'')+
   (actions?'<div class="actions">'+actions+'</div>':'')+handoff+'</section>';
  const message='<section class="panel fd-message"><div class="hrow"><h2>'+icon('talk')+T('Patient message','Үйлчлүүлэгчид бичих зурвас')+'</h2>'+
   button('reset',T('Reset draft','Эхний хувилбар'),'quiet')+'</div><textarea aria-label="'+T('Edit message','Зурвас засах')+
   '" data-fd="draft" rows="4" spellcheck="false" autocomplete="off" maxlength="1500">'+E(drafts.get(s).value)+'</textarea><div class="hrow"><small>'+
   T('Verify the recipient before sharing. Copying sends nothing.','Хүлээн авагчаа нягтлаарай. Хуулахад зурвас илгээгдэхгүй.')+
   '</small>'+button('copy',T('Copy message','Зурвас хуулах'),'primary','copy')+'</div><small data-fd="status" role="status"></small></section>';
  q('detail').innerHTML=summary+message+(canFind?'<section class="panel fd-find"><div class="hrow"><h2>'+T('Appointment options','Цагийн сонголт')+
   '</h2>'+button('find',s.find?T('Close','Хаах'):T('Find a time','Цаг хайх'),'','calendar')+'</div><div data-fd="picker"></div></section>':'');
  if(canFind&&s.find)picker();
 }
 function picker(){
  const f=s.find;
  if(!f||!q('picker'))return;
  q('picker').innerHTML='<div class="fd-fields"><label>'+T('Day','Өдөр')+'<input type="date" data-fd="target" value="'+f.day+'" min="'+M.day(now())+'"></label>'+
   '<label>'+T('From','Эхлэх')+'<select data-fd="from">'+[0,9,10,11,12,13,14,15,16,17].map(h=>option(60*h,h?String(h).padStart(2,'0')+':00':T('Any time','Бүх цаг'),f.min)).join('')+'</select></label>'+
   '<label>'+T('Dentist','Эмч')+'<select data-fd="doctor">'+c.doctors.map(d=>option(d.id,d.name,f.doctorId)).join('')+'</select></label>'+
   '<label>'+T('Requested service','Хүссэн үйлчилгээ')+'<select data-fd="service">'+option('',T('Choose service','Үйлчилгээ сонгох'),f.serviceId)+
   c.catalog.map(d=>option(d.id,d.name+' · '+d.minutes+T(' min',' мин'),f.serviceId)).join('')+'</select></label></div><div data-fd="times"></div>';
  times();
 }
 function times(){
  slots=openings(ctx,selected,s.find,now());
  q('times').innerHTML=!s.find.serviceId?'':!slots.length?'<small>'+T('No matching times. Check the chair assignment, date or dentist.',
   'Тохирох цаг алга. Сандал, огноо болон эмчийг шалгана уу.')+'</small>':
   '<small>'+(slots[0].shiftKnown?T('Openings within the scheduled shift.','Ээлжийн хуваарь дахь сул цаг.'):
   T('Shift unconfirmed. Check the dentist’s hours before offering these gaps.','Ээлж тодорхойгүй. Сул цаг санал болгохын өмнө эмчийн ажлын цагийг нягтлаарай.'))+
   ' '+T('Select a time to review the booking.','Цагаа сонгож захиалгаа нягтлаарай.')+'</small><div class="actions">'+
   slots.map((slot,i)=>button('slot-'+i,slot.start.slice(-5),'mini')).join('')+'</div>';
 }
 host.onchange=e=>{
  const k=e.target.dataset.fd,value=e.target.value;
  if(k==='day'){if(validDay(value)){s.day=value;filter('all')}else e.target.value=s.day;return}
  if(!s.find)return;
  if(k==='target'){if(!validDay(value)){e.target.value=s.find.day;return}s.find.day=value}
  else if(k==='doctor')s.find.doctorId=value;
  else if(k==='service')s.find.serviceId=value?Number(value):null;
  else if(k==='from')s.find.min=Number(value);
  else return;
  times();
 };
 host.oninput=e=>{
  if(e.target.dataset.fd==='draft'&&selected)drafts.get(s).value=e.target.value;
 };
 host.onclick=async e=>{
  const b=e.target.closest('button[data-fd]');
  if(!b||b.disabled||host.isConnected===false||!allowed(ctx))return;
  const op=b.dataset.fd,key=b.dataset.key,r=selected;
  try{
   if(op==='supply')return ctx.openSupply?.();
   if(op==='shift')return ctx.openShift?.();
   if(op==='register')return ctx.deskRegister();
   if(op==='today'){s.day=M.day(now());filter('all');return}
   if(op==='all'||op==='filter')return filter(key||'all');
   if(op==='book')return ctx.deskBook(null,{start:(s.day>=M.day(now())?s.day:M.day(now()))+'T09:00'});
   if(op==='select'){
    const chosen=rows.find(x=>x.id===+key);
    if(!chosen)return;
    selected=chosen;s.visit=selected.id;s.find=null;
    for(const item of host.querySelectorAll('[data-fd="select"]'))item.setAttribute('aria-pressed',item===b);
    detail();return;
   }
   if(!r)return;
   if(op==='chart')return ctx.openPatient(r.patient);
   if(op==='move')return ctx.deskMove(r.id);
   if(op==='report'&&ctx.role==='admin'&&r.phase==='finished')return ctx.deskReport(r.id);
   if(['arrive','missed','undoMissed'].includes(op))return await ctx.deskTransition(op,r.id);
   if(op==='next'){
    const next=nextVisit(ctx,r,now());
    if(next){s.visit=next.id;s.day=next.day;s.filter='all';s.find=null}
    return draw();
   }
   if(op==='reset'){drafts.get(s).value=template;q('draft').value=template;q('status').textContent='';return}
   if(op==='copy'){
    const box=q('draft'),status=q('status');
    if(!box.value.trim()){box.focus();return}
    try{
     await navigator.clipboard.writeText(box.value);
     if(host.isConnected&&r===selected)status.textContent=T('Copied.','Хууллаа.');
    }catch{
     if(host.isConnected&&r===selected){box.focus();box.select();status.textContent=T('Select Copy from the text menu.','Сонгосон бичвэрийн цэснээс Хуулах товчийг дарна уу.')}
    }
   }
   if(op==='find'){
    const day=new Date(now());day.setDate(day.getDate()+1);
    s.find=s.find?null:{visit:r.id,day:M.day(day),doctorId:r.doctorId,serviceId:null,min:0};
    detail();return;
   }
   if(op.startsWith('slot-')&&s.find){
    const slot=slots[+op.slice(5)];
    if(!slot||!openings(ctx,r,s.find,now()).some(x=>x.start===slot.start)){
     times();return ctx.notice(T('Please review the updated times.','Шинэчлэгдсэн цагийг шалгана уу.'));
    }
    return ctx.deskBook(r.patient,slot);
   }
  }catch(err){ctx.error(err)}
 };
 draw();
}
const api={mount,queue,nextVisit,help,openings};
if(common)module.exports=api;else root.OyudentFrontDesk=api;
})(globalThis);
