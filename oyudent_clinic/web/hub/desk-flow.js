/* Reception queue. Only an explicit staff decision can approve or log a message.
   Phone numbers and draft text never travel to the local language model. */
(function(root){
'use strict';
const by=(list,id)=>list.find(r=>r.id===id);
const short=v=>String(v||'').slice(0,16).replace('T',' · ');
const plus=(s,minutes)=>{
 const d=new Date(s.slice(0,16)+'Z');
 d.setUTCMinutes(d.getUTCMinutes()+minutes);
 return d.toISOString().slice(0,16);
};
const local=v=>{
 if(!/(Z|[+-]\d\d:\d\d)$/.test(v.start))return v.start.slice(0,16);
 const d=new Date(v.start);
 return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const options=['messages','confirm','delays','waitlist','callbacks','branches'];
const blank={visit:0,item:0,kind:'',patient:0};
function draft(kind,time,delay,T){
 if(kind==='callback')return T('Hello. This is reception returning your call. When would be a good time to speak?',
  'Сайн байна уу? Бүртгэлээс тантай эргэн холбогдож байна. Хэзээ ярих боломжтой вэ?');
 if(kind==='delay')return T('Hello. Your appointment on '+time+' may run about '+delay+' minutes late. We apologize for the wait. Would you like us to call you?',
  'Сайн байна уу? Таны '+time+'-д товлосон цаг ойролцоогоор '+delay+' минутаар хойшлох төлөвтэй байна. Хүлээлгэсэнд уучлаарай. Тантай эргэн холбогдох уу?');
 if(kind==='offer')return T('Hello. A time has opened up on '+time+'. Would this work for you? Please contact reception to confirm availability before coming in.',
  'Сайн байна уу? '+time+' цаг суларлаа. Энэ цаг танд тохирох уу? Ирэхээсээ өмнө бүртгэлтэй холбогдож цагаа баталгаажуулна уу.');
 if(kind==='reminder')return T('Hello. Your appointment is scheduled for '+time+'. Please confirm or let us know if you need another time.',
  'Сайн байна уу? Таны цаг '+time+'-д товлогдсон. Цагаа баталгаажуулах эсвэл өөрчлөх бол бидэнд мэдэгдэнэ үү.');
 return T('Hello. Please let us know if you need help with your appointment or would like a call from reception.',
  'Сайн байна уу? Цагтай холбоотой тусламж хэрэгтэй эсвэл бүртгэлээс залгуулах бол бидэнд мэдэгдээрэй.');
}
function queue(clinic,state){
 const rows=[], delayed=new Map();
 for(const d of state.delays)for(const id of d.visits)delayed.set(id,d.minutes);
 for(const v of clinic.visits){
  const start=local(v),future=v.stage==='booked'&&start>state.now.slice(0,16);
  const day=start.slice(0,10);
  const kind=delayed.has(v.id)?'delay':future?'reminder':'followup';
  const latest=state.messages.find(m=>m.visit===v.id&&m.kind===kind);
  rows.push({id:v.id,visit:v.id,patient:v.patient,doctor:v.dentist,kind,day,start,
   future,delay:delayed.get(v.id)||0,confirmed:state.confirmed.includes(v.id),
   reminded:state.reminded.includes(v.id),sent:latest?.status==='sent',stage:v.stage,missed:!!v.missed});
 }
 return rows.sort((a,b)=>a.start.localeCompare(b.start)||a.id-b.id);
}
function overruns(clinic,state){
 const active=new Set(clinic.activeVisitIds);
 const now=Date.parse(state.now+'Z');
 return clinic.visits.filter(v=>v.stage==='arrived'&&(v.startedAt||active.has(v.id))).map(v=>{
  const planned=local(v);
  const extra=Math.floor((now-Date.parse(planned+'Z'))/60000)-v.minutes;
  return {doctor:v.dentist,minutes:extra,day:planned.slice(0,10)};
 }).filter(v=>v.day===state.day&&v.minutes>=5&&!state.delays.some(d=>d.doctor===v.doctor));
}
function mount(host,ctx,focus={}){
 const {clinic:c,T,E}=ctx;
 if(!['admin','reception'].includes(ctx.role)){host.innerHTML='';return}
 let valid=true,busy=false,state,list,queueRows=[],edited=false,choice=null,approved=false,copied=false,
  slots=[],search=null,filter='',systemText='',localAI='',running=false,timer;
 const active=()=>valid&&host.isConnected&&(!ctx.activeDesk||ctx.activeDesk());
 const dirty=()=>valid&&(busy||edited||approved||running||!!host.querySelector('input:focus, select:focus, textarea:focus'));
 const unmount=()=>{valid=false;clearInterval(timer);host.onclick=host.oninput=host.onchange=null};
 const q=k=>host.querySelector('[data-flow="'+k+'"]');
 const person=id=>by(c.patients,id);
 const doctor=id=>by(c.doctors,id)?.name||'—';
 const service=id=>by(c.catalog,id)?.name||'—';
 const name=id=>person(id)?.name||'—';
 const branch=id=>by(state.branches,id);
 const unchanged=()=>{if(!active())throw Error(T('Reopen this screen.','Энэ хэсгийг дахин нээнэ үү.'))};
 const btn=(key,label,id='',cl='',more='')=>'<button type="button" class="hbtn '+cl+'" data-flow="'+key+'" data-key="'+E(id)+'" '+more+'>'+E(label)+'</button>';
 const option=(id,label,value)=>'<option value="'+E(id)+'"'+(id===value?' selected':'')+'>'+E(label)+'</option>';
 const select=(key,label,items)=>'<label>'+E(label)+'<select name="'+key+'" data-flow="'+key+'">'+items+'</select></label>';
 const input=(key,label,type,value,extra='')=>'<label>'+E(label)+'<input data-flow="'+key+'" name="'+key+'" type="'+type+'" value="'+E(value)+'" '+extra+'></label>';
 const note=s=>'<p class="df-sub">'+E(s)+'</p>';
 const tag=(s,className='')=>'<span class="df-pill '+className+'">'+E(s)+'</span>';
 const empty=s=>'<p class="df-empty">'+E(s)+'</p>';
 const card=(title,inside,act='')=>'<section class="df-card"><div class="df-head"><h2>'+E(title)+'</h2>'+act+'</div>'+inside+'</section>';
 const row=(a,b,act='')=>'<div class="df-row"><div><strong>'+E(a)+'</strong>'+note(b)+'</div><div class="df-actions">'+act+'</div></div>';
 const number=id=>'#'+String(id).padStart(4,'0');
 const dateLabel=day=>day===state.day?T('Today','Өнөөдөр'):day===state.tomorrow?T('Tomorrow','Маргааш'):day;
 const timeLabel=v=>dateLabel(v.day)+' · '+v.start.slice(11,16);
 const texts=()=>({messages:T('Messages','Мессеж'),confirm:T('Confirmations','Баталгаажуулалт'),callbacks:T('Callbacks','Эргэн залгах'),
  delays:T('Delays','Хоцролт'),waitlist:T('Waiting list','Хүлээлгийн жагсаалт'),branches:T('Find a slot','Сул цаг хайх')});
 const kinds={reminder:T('Reminder','Сануулга'),offer:T('Opening','Суларсан цаг'),delay:T('Delay','Хоцролт'),
   callback:T('Callback','Эргэн залгах'),followup:T('Follow-up','Эргэн холбогдох')};
 const refreshed=()=>ctx.refreshDesk?ctx.refreshDesk():load();
 function fail(ex){
  if(!active())return;
  if(ex.status===401){ctx.error(ex);return}
  const message=ex.status===409?T('This item may have changed. Refresh and check before trying again. ','Бүртгэл өөрчлөгдсөн байж магадгүй. Шинэчилж шалгана уу. ')+ex.message:ex.message;
  if(q('error'))q('error').textContent=message;
  if(!host.querySelector('.df-root')||document.querySelector('dialog[open]'))ctx.error(ex);
  else ctx.notice?.(message);
 }
 async function request(fields){
  unchanged();
  if(busy)throw Error(T('Finish the current action first.','Одоогийн үйлдлийг дуусгана уу.'));
  busy=true;host.setAttribute('aria-busy','true');
  try{
   const result=await ctx.api('desk-flow','POST',{...fields,dayKey:state.day,version:state.version,revision:state.revision});
   unchanged();
   if(fields.action!=='search'){state=result;list=queue(c,state)}
   return result;
  }finally{busy=false;host.removeAttribute('aria-busy')}
 }
 function accept(data){
  if(ctx.deskRevision!=null&&ctx.deskRevision!==data.revision){
   host.innerHTML='<section class="df-root">'+empty(T('The appointment book changed. Refresh before reviewing messages.','Цагийн бүртгэл өөрчлөгдөв. Мессежээ шалгахаас өмнө шинэчилнэ үү.'))+btn('refresh',T('Refresh','Шинэчлэх'))+'</section>';
   return false;
  }
  state=data;list=queue(c,state);return true;
 }
 async function load(){
  host.innerHTML='<section class="df-root">'+note(T('Loading the reception queue…','Бүртгэлийн дарааллыг ачаалж байна…'))+'</section>';
  try{
   const data=await ctx.api('desk-flow');
   if(!active()||!accept(data))return;
   if(!options.includes(focus.tab))focus.tab='messages';
   if(focus.visit&&!focus.patient)focus.patient=by(list,focus.visit)?.patient;
   draw();
  }catch(ex){
   if(!active())return;
   host.innerHTML='<section class="df-root">'+empty(T('Could not load the reception queue.','Бүртгэлийн дарааллыг ачаалж чадсангүй.'))+btn('refresh',T('Retry','Дахин оролдох'))+'</section>';
   fail(ex);
  }
 }
 function draw(){
  const labels=texts(),s=state.summary;
  const counts={confirm:s.unconfirmed,callbacks:s.callbacks,waitlist:s.waiting,delays:s.delayed};
  const tabBar=options.map(k=>btn(k,labels[k]+(counts[k]?' · '+counts[k]:''),'',focus.tab===k?'primary':'','aria-pressed="'+(focus.tab===k)+'"')).join('');
  host.innerHTML='<div class="df-root"><div class="df-head"><div><h1>'+E(T('Reception messages','Бүртгэлийн мессеж'))+'</h1>'+
   note(ctx.branch.name+' · '+state.day+' · '+T('Clinic time ','Эмнэлгийн цаг ')+state.now.slice(11,16))+'</div><div class="df-actions">'+
   btn('today',T('Today','Өнөөдөр'))+btn('refresh',T('Refresh','Шинэчлэх'))+'</div></div><div class="df-tabs">'+tabBar+
   '</div><p class="df-error" role="alert" data-flow="error"></p><div data-flow="body"></div></div>';
  const box=q('body');
  if(focus.tab==='messages'||focus.tab==='confirm')messages(box);
  if(focus.tab==='callbacks')callbacks(box);
  if(focus.tab==='waitlist')waitlist(box);
  if(focus.tab==='branches')branches(box);
  if(focus.tab==='delays')delays(box);
 }
 function recommendation(){
  const cards=[],s=state.summary,late=overruns(c,state),due=state.callbacks.filter(x=>x.due<=state.now).length;
  const suggest=(key,title,value)=>cards.push(btn(key,title+' · '+value,'','df-hint'));
  if(late.length||s.delayed)suggest('delays',T('Check delays','Хоцролт шалгах'),late.length||s.delayed);
  if(due)suggest('callbacks',T('Call now','Залгах'),due);
  if(s.openings)suggest('waitlist',T('Open slots with matches','Тохирох сул цаг'),s.openings);
  if(s.unconfirmed)suggest('confirm',T('Confirm tomorrow','Маргаашийн цаг батлах'),s.unconfirmed);
  return '<div class="df-advice"><div class="df-head"><strong>'+E(T('Reception assistant','Бүртгэлийн туслах'))+'</strong>'+
   btn('ai',running?T('Working…','Боловсруулж байна…'):T('Local AI summary','Дотоод AI тойм'),'','mini',running?'disabled':'')+'</div>'+
   '<div class="df-actions">'+(cards.join('')||note(T('No urgent follow-ups.','Яаралтай ажил алга.')))+'</div>'+
   '<div data-flow="ai-result" role="status">'+note(localAI||T('Live suggestions. AI summary uses appointment counts only.','Шуурхай санал. AI тоймд зөвхөн цагийн тоо ашиглана.'))+'</div></div>';
 }
 function messages(box){
  const confirm=focus.tab==='confirm';
  if(!choice){
   const selected=by(list,focus.visit);
   if(selected)choice=selected;
   else if(focus.patient)choice=list.find(v=>v.patient===focus.patient&&v.future)||list.filter(v=>v.patient===focus.patient).at(-1);
   else choice=list.find(v=>v.day===state.tomorrow&&v.future&&!v.confirmed)||list.find(v=>v.future);
  }
  if(confirm&&choice&&choice.day!==state.tomorrow)choice=null;
  box.innerHTML=(confirm?'':recommendation())+'<div class="df-columns">'+card(confirm?T('Tomorrow · ','Маргааш · ')+state.tomorrow:T('Appointment queue','Цагийн дараалал'),
    (confirm?note(T('Confirm only after the patient replies.','Үйлчлүүлэгч хариулсны дараа баталгаажуулна уу.')):'')+
    input('filter',T('Find patient, phone or dentist','Үйлчлүүлэгч, утас, эмч хайх'),'search',filter,'autocomplete="off"')+
    '<div class="df-list" data-flow="list"></div>')+'<div data-flow="compose"></div></div>';
  fillList();compose();
 }
 function fillList(){
  const query=filter.toLowerCase().trim();
  queueRows=list.filter(v=>{
   if(focus.tab==='confirm'&&(!v.future||v.day!==state.tomorrow))return false;
   if(query)return [name(v.patient),person(v.patient)?.phone||'',doctor(v.doctor),number(v.patient)].join(' ').toLowerCase().includes(query);
   return v.visit===choice?.visit||v.future||v.day===state.day;
  });
  queueRows.sort((a,b)=>Number(a.confirmed)-Number(b.confirmed)||Number(!a.future)-Number(!b.future));
  q('list').innerHTML=queueRows.map(v=>{
   const badge=v.confirmed?tag(T('Confirmed','Баталсан')):v.delay?tag('+'+v.delay+' '+T('min','мин'),'df-hot'):
    !v.future?tag(v.missed?T('Missed','Ирээгүй'):v.stage==='cancelled'?T('Cancelled','Цуцалсан'):kinds.followup,'df-quiet'):
    v.reminded?tag(T('Reminded','Сануулсан'),'df-quiet'):tag(T('Unconfirmed','Батлаагүй'),'df-hot');
   return '<button type="button" data-flow="pick" data-key="'+v.visit+'" aria-pressed="'+(choice?.visit===v.visit&&choice?.patient===v.patient)+'">'+
    '<span><strong>'+E(name(v.patient))+'</strong><small>'+E(timeLabel(v)+' · '+doctor(v.doctor))+'</small></span>'+badge+'</button>';
  }).join('')||empty(T('No matching bookings.','Тохирох цаг олдсонгүй.'));
 }
 function compose(){
  const r=choice;
  if(!r||!person(r.patient)){q('compose').innerHTML=card(T('Message','Мессеж'),empty(T('Select a booking, or add a callback for a patient.','Цаг сонгох эсвэл эргэн залгах хүсэлт нэмнэ үү.')),btn('add-call',T('Add callback','Эргэн залгалт нэмэх')));return}
  const text=systemText||draft(r.kind,short(r.start),r.delay,T);
  const logs=state.messages.filter(x=>r.patient===x.patient&&r.visit===x.visit&&(r.item||0)===x.item).slice(0,4);
  const confirm=r.future&&!['offer','callback'].includes(r.kind);
  const controls=approved?
   btn('edit',T('Edit','Засах'))+btn('copy',copied?T('Copy again','Дахин хуулах'):T('Copy approved text','Зөвшөөрсөн мессеж хуулах'),'','primary')+
   btn('mark-sent',T('I sent it','Илгээсэн'),'', 'mini'):
   btn('reset',T('Reset draft','Ноорог сэргээх'))+btn('approve',T('Approve draft','Ноорог зөвшөөрөх'),'','primary');
  q('compose').innerHTML=card(name(r.patient)+' · '+number(r.patient),
   '<div class="df-head">'+tag(kinds[r.kind])+note(person(r.patient).phone)+'</div>'+
   note((r.start?short(r.start):'')+(r.doctor?' · '+doctor(r.doctor):''))+
   (r.delay?note(T('Staff estimate · '+r.delay+' min. The booking time stays unchanged.','Ажилтны тооцоо · '+r.delay+' мин. Захиалгын цаг өөрчлөгдөхгүй.')):'')+
   '<label>'+T('Message','Мессеж')+'<textarea maxlength="600" rows="4" data-flow="draft" '+(approved?'readonly':'')+'>'+E(text)+'</textarea></label>'+
   note(approved?T('Send from your clinic messaging app. Record it here only after sending.','Эмнэлгийн мессежийн апп-аас илгээж дууссаны дараа бүртгэнэ үү.'):
    T('Verify the recipient and consent to contact. Approval does not send anything.','Хүлээн авагч болон холбогдох зөвшөөрлийг нягтална уу. Зөвшөөрөхөд автоматаар илгээхгүй.'))+
   '<div class="df-actions">'+controls+'</div><div class="df-actions df-bottom">'+
   (confirm?btn('confirm-visit',r.confirmed?T('Undo confirmation','Баталгааг цуцлах'):T('Patient confirmed','Цагаа баталсан'),'','mini'):'')+
   btn('add-call',T('Add callback','Эргэн залгах'),r.patient,'mini')+btn('find-slot',T('Find a slot','Цаг хайх'),r.patient,'mini')+'</div>'+
   (logs.length?'<div class="df-log">'+logs.map(x=>note(short(x.at)+' · '+x.actor+' · '+kinds[x.kind]+' · '+
    (x.status==='approved'?T('Approved','Зөвшөөрсөн'):T('Marked sent','Илгээсэн гэж тэмдэглэсэн')))).join('')+'</div>':''));
 }
 function delays(box){
  const late=overruns(c,state);
  box.innerHTML='<div class="df-columns">'+card(T('Doctor delays','Эмчийн хоцролт'),
   note(T('Check the estimate with the doctor. It applies to today’s upcoming visits until cleared.','Эмчээс хугацааг лавлана уу. Цэвэрлэх хүртэл өнөөдрийн дараагийн цагуудад хамаарна.'))+
   c.doctors.map(d=>{
    const current=state.delays.find(x=>x.doctor===d.id),extra=late.find(x=>x.doctor===d.id);
    const detail=current?'+'+current.minutes+' '+T('min','мин'):extra?T('In treatment · '+extra.minutes+' min past planned end','Эмчилгээнд · '+extra.minutes+' мин хэтэрсэн'):T('No delay reported','Хоцролт бүртгээгүй');
    return row(d.name,detail,btn('delay',current?T('Update','Засах'):T('Set delay','Хоцролт'),d.id,'mini')+(current?btn('clear',T('Clear','Арилгах'),d.id,'mini'):''));
   }).join(''))+
   card(T('Patients to contact','Холбогдох үйлчлүүлэгчид'),list.filter(v=>v.delay).map(r=>row(name(r.patient),timeLabel(r)+' · '+doctor(r.doctor),
    (r.sent?tag(T('Marked sent','Илгээсэн')):'')+btn('pick',T('Review message','Мессеж хянах'),r.id,'mini'))).join('')||
    empty(T('No upcoming appointments with a reported delay.','Хоцролттой дараагийн захиалга алга.')))+'</div>';
 }
 function callbacks(box){
  const active=state.callbacks;
  box.innerHTML=card(T('Calls to make','Эргэн залгах'),
   active.map(r=>row(name(r.patient)+' · '+person(r.patient)?.phone,short(r.due)+(r.note?' · '+r.note:''),
    (r.due<=state.now?tag(T('Due','Хугацаа болсон'),'df-hot'):'')+
    btn('call-message',T('Message','Мессеж'),r.id,'mini')+btn('done-call',T('Complete','Дуусгах'),r.id,'mini'))).join('')||
    empty(T('No calls pending.','Хүлээгдэж буй дуудлага алга.')),btn('add-call',T('Add callback','Эргэн залгалт нэмэх'),focus.patient||'','primary'));
 }
 function waitlist(box){
  const matches=state.cancellations.map(x=>'<section class="df-slot"><strong>'+E(short(x.start)+' · '+doctor(x.doctor))+'</strong>'+
   x.matches.map(id=>{
    const w=by(state.waitlist,id);
    return row(name(w.patient),service(w.service),btn('offer',T('Offer this time','Цаг санал болгох'),id,'mini','data-slot="'+x.visit+'"')+
     btn('fill',T('Book','Захиалах'),id,'mini primary','data-slot="'+x.visit+'"'));
   }).join('')+'</section>').join('');
  box.innerHTML='<div class="df-columns">'+card(T('Waiting for an opening','Сул цаг хүлээж буй'),
   state.waitlist.map(w=>row(name(w.patient),service(w.service)+' · '+(w.doctor?doctor(w.doctor):T('Any doctor','Бүх эмч'))+' · '+w.from+' – '+w.through,
    btn('find-wait',T('Find a slot','Цаг хайх'),w.id,'mini')+btn('done-wait',T('Remove','Хасах'),w.id,'mini'))).join('')||
    empty(T('Nobody is waiting for a cancellation.','Сул цаг хүлээж буй үйлчлүүлэгч алга.')),btn('add-wait',T('Add patient','Нэмэх'),focus.patient||'','primary'))+
   card(T('Matched cancellations','Тохирох суларсан цаг'),note(T('Offer a time first. Book only after the patient accepts.','Эхлээд цаг санал болгоно уу. Үйлчлүүлэгч зөвшөөрсний дараа захиалаарай.'))+
    (matches||empty(T('No available cancellations match these requests.','Одоогоор хүсэлтэд тохирох сул цаг алга.'))))+'</div>';
 }
 function patientPicker(id){
  return '<div class="df-picker">'+input('patient-filter',T('Search by name or phone','Нэр, утсаар хайх'),'search','','autocomplete="off"')+
   select('patient',T('Patient','Үйлчлүүлэгч'),patientOptions('',id))+'</div>';
 }
 function patientOptions(query,id){
  const value=query.trim().toLowerCase(), digits=value.replace(/\D/g,'');
  const matches=c.patients.filter(p=>!value||p.name.toLowerCase().includes(value)||(digits&&p.phone.replace(/\D/g,'').includes(digits)));
  const limited=matches.slice(0,80);
  if(id&&person(id)&&!by(limited,id))limited.unshift(person(id));
  return option('',T('Choose a patient','Үйлчлүүлэгч сонгох'),id||'')+
   limited.map(p=>option(p.id,p.name+' · '+number(p.id)+' · '+p.phone,id)).join('');
 }
 function bindPicker(node){
  const filter=node.querySelector('[name=patient-filter]'),select=node.querySelector('[name=patient]');
  filter.oninput=()=>{select.innerHTML=patientOptions(filter.value)};
 }
 const doctorOptions=(doctors,selected)=>option('',T('Any doctor','Бүх эмч'),selected)+
  doctors.map(d=>option(d.id,d.name+(d.room?' · '+d.room:''),selected)).join('');
 const services=(catalog,selected)=>catalog.map(s=>option(s.id,s.name+' · '+s.minutes+' '+T('min','мин'),selected)).join('');
 const maxDay=()=>plus(state.day+'T00:00',30*1440).slice(0,10);
 const range=()=>'required min="'+state.day+'" max="'+maxDay()+'"';
 function branches(box){
  const w=by(state.waitlist,focus.wait),target=branch(focus.target)||branch(ctx.branch.id);
  const day=w?.from>state.day?w.from:state.now.slice(11,16)>='17:30'&&w?.through!==state.day?state.tomorrow:state.day;
  box.innerHTML='<div class="df-columns">'+card(T('Check availability','Сул цаг шалгах'),
   (w?tag(T('Waiting list request · ','Хүлээлгийн хүсэлт · ')+name(w.patient)):'')+
   patientPicker(w?.patient||focus.patient)+
   select('target',T('Clinic','Салбар'),state.branches.map(b=>option(b.id,b.name,target.id)).join(''))+
   '<div class="df-pair">'+input('day',T('Day','Өдөр'),'date',day,range())+input('time',T('Start after','Эхлэх цаг'),'time','09:00','required')+'</div>'+
   select('service',T('Service','Үйлчилгээ'),services(target.catalog,w?.service))+
   select('doctor',T('Doctor','Эмч'),doctorOptions(target.doctors,w?.doctor))+
   btn('search',T('Find available times','Сул цаг хайх'),'','primary'))+
   '<div data-flow="slots">'+card(T('Available times','Сул цагууд'),
    note(T('The next 31 days use clinic time. Check the doctor’s hours before booking any unverified slot.',
      'Эмнэлгийн цагаар дараагийн 31 хоногийн цагийг харуулна. Баталгаажаагүй хуваарийг эмчээс нягтална уу.')))+
    '</div></div>';
  bindPicker(host);
  if(w){
   for(const f of ['patient-filter','patient','target','service'])q(f).disabled=true;
   if(w.doctor)q('doctor').disabled=true;
   q('day').min=w.from>state.day?w.from:state.day;
   q('day').max=w.through;
  }
 }
 function slotList(){
  const b=branch(search.target);
  q('slots').innerHTML=card(b.name+' · '+search.day,
   note(name(search.patient)+' · '+by(b.catalog,search.service).name)+
   (slots.length?'<div class="df-slot-list">'+slots.map((s,i)=>{
    const d=by(b.doctors,s.doctor);
    return '<button type="button" data-flow="reserve" data-key="'+i+'"><b>'+E(s.start.slice(11))+'</b><span>'+E(d.name)+
     '<small>'+E(d.room)+' · '+s.minutes+' '+T('min','мин')+'</small></span>'+
     (s.known?tag(T('On shift','Ээлжтэй')):tag(T('Verify shift','Нягтлах'),'df-hot'))+'</button>';
   }).join('')+'</div>':empty(T('No matching times. Try another doctor, date or branch.','Сул цаг алга. Өөр эмч, өдөр эсвэл салбар сонгоно уу.'))));
 }
 async function find(){
  const patient=+q('patient').value;
  if(!person(patient))throw Error(T('Select a patient first.','Үйлчлүүлэгч сонгоно уу.'));
  for(const k of ['day','time'])if(!q(k).reportValidity())return;
  const [hour,minute]=q('time').value.split(':').map(Number);
  const query={target:+q('target').value,patient,doctor:q('doctor').value,service:+q('service').value,
   day:q('day').value,minute:hour*60+minute};
  search=query;slots=[];
  q('slots').innerHTML=note(T('Checking schedules…','Хуваарь шалгаж байна…'));
  const response=await request({action:'search',...query});
  if(query!==search)return;
  slots=response.slots;slotList();
 }
 function reserve(s,wait=0){
  if(!s)return;
  const b=branch(s.target),d=by(b.doctors,s.doctor),serviceRow=by(b.catalog,s.service);
  const confirm=ctx.modal(T('Review appointment','Цаг захиалгыг нягтлах'),
   '<div class="df-review"><strong>'+E(name(s.patient)+' · '+number(s.patient))+'</strong><p>'+E(b.name+' · '+d.room)+'</p><p>'+
   E(d.name+' · '+serviceRow.name)+'</p><p>'+E(short(s.start)+' · '+s.minutes+' '+T('min','мин'))+'</p>'+
   (!s.known?'<label><input name="verified" type="checkbox" required> '+T('I verified these hours with the doctor.','Эмчтэй цагийг нягталсан.')+'</label>':'')+
   '<label><input name="consent" type="checkbox" required> '+T('The patient agreed to this clinic and time.','Үйлчлүүлэгч энэ салбар, цагийг зөвшөөрсөн.')+'</label></div>',
   T('Book appointment','Цаг захиалах'),async f=>{
    unchanged();
    if(!f.consent||(!s.known&&!f.verified))return;
    const response=await request({action:'book',patient:s.patient,target:s.target,doctor:s.doctor,service:s.service,start:s.start,wait,verified:!!f.verified});
    const receipt=response.reserved;
    reset();focus.wait=0;focus.target=0;focus.patient=s.patient;
    focus.tab=s.target===ctx.branch.id?'messages':'branches';
    focus.visit=s.target===ctx.branch.id?receipt.id:0;
    ctx.notice(T('Booked · ','Захиаллаа · ')+b.name+' · '+short(receipt.start)+' · '+d.name);
    await refreshed();
   });
  return confirm;
 }
 function add(wait,patient){
  const due=plus(state.now,30);
  const dialog=ctx.modal(wait?T('Add to waiting list','Хүлээлгийн жагсаалтад нэмэх'):T('Schedule callback','Эргэн залгалт товлох'),
   '<div class="df-review">'+patientPicker(patient||choice?.patient||focus.patient)+(wait?
    select('doctor',T('Doctor','Эмч'),doctorOptions(c.doctors,''))+
    select('service',T('Service','Үйлчилгээ'),services(c.catalog))+
    '<div class="df-pair">'+input('from',T('From','Эхлэх'),'date',state.day,range())+
    input('through',T('Through','Дуусах'),'date',plus(state.day+'T00:00',7*1440).slice(0,10),range())+'</div>':
    input('due',T('Call by','Залгах хугацаа'),'datetime-local',due,'required min="'+state.now.slice(0,16)+'" max="'+maxDay()+'T23:59"')+
    input('note',T('Desk note · no medical details','Тэмдэглэл · эмнэлгийн мэдээлэл оруулахгүй'),'text','','maxlength="180" autocomplete="off"'))+'</div>',
    T('Save','Хадгалах'),async f=>{
     if(!person(+f.patient))throw Error(T('Select a patient first.','Үйлчлүүлэгч сонгоно уу.'));
     await request(wait?{action:'wait',patient:+f.patient,doctor:f.doctor,service:+f.service,from:f.from,through:f.through}:
      {action:'callback',patient:+f.patient,due:f.due,note:f.note});
     reset();focus.tab=wait?'waitlist':'callbacks';focus.patient=+f.patient;focus.visit=0;draw();
    });
  bindPicker(dialog);
 }
 function reset(){
  edited=approved=copied=false;choice=null;filter=systemText='';slots=[];search=null;
 }
 function show(r,tab='messages'){
  // An opening refers to a cancelled visit belonging to a different patient.
  reset();choice=r;focus.tab=tab;focus.visit=r.item?0:r.visit||0;focus.patient=r.patient;draw();
 }
 function offer(button,book){
  const visit=+button.dataset.slot,w=by(state.waitlist,+button.dataset.key);
  const slot=state.cancellations.find(x=>x.visit===visit&&x.matches.includes(w.id));
  if(!slot)return;
  if(book)reserve({target:ctx.branch.id,patient:w.patient,doctor:slot.doctor,service:w.service,
    minutes:by(c.catalog,w.service).minutes,start:slot.start,known:slot.known},w.id);
  else show({...blank,kind:'offer',patient:w.patient,visit,item:w.id,doctor:slot.doctor,start:slot.start});
 }
 function changeDelay(id){
  const current=state.delays.find(x=>x.doctor===id),suggest=overruns(c,state).find(x=>x.doctor===id);
  ctx.modal(T('Delay · ','Хоцролт · ')+doctor(id),input('minutes',T('Estimated minutes late','Хоцрох минут'),'number',current?.minutes||Math.min(suggest?.minutes||15,180),'required min="0" max="180"')+
    note(T('Confirm the estimate with the doctor. Zero clears the delay.','Эмчээс нягтална уу. Тэг болговол хоцролтыг арилгана.')),
    T('Save','Хадгалах'),async f=>{await request({action:'delay',doctor:id,minutes:+f.minutes});draw()});
 }
 async function runAI(){
  if(running)return;
  running=true;const node=q('ai-result'),btn=q('ai');
  btn.disabled=true;node.textContent=T('Asking the local model for a count summary…','Дотоод AI тойм бэлтгэж байна…');
  try{
   const res=await ctx.api(ctx.mn?'briefing/mn':'briefing');
   if(active())localAI=T('AI draft · verify counts. ','AI ноорог · Тоог шалгана уу. ')+res.draft;
  }catch(ex){
   if(ex.status===401){if(active())ctx.error(ex);return}
   localAI=T('Local AI unavailable. The schedule suggestions above still work.','Дотоод AI ашиглах боломжгүй. Хуваарийн саналууд хэвийн ажиллана.');
  }finally{
   running=false;
   if(active()&&node.isConnected){node.textContent=localAI;btn.disabled=false}
  }
 }
 const msg=action=>({action,kind:choice.kind,patient:choice.patient,visit:choice.visit||0,item:choice.item||0});
 const discard=()=>root.oyudentConfirm(T('Discard this unsent draft?','Илгээгээгүй нооргийг орхих уу?'),ctx.mn);
 const safe=new Set(['copy','mark-sent','approve','edit','ai']);
 host.onclick=async event=>{
  const b=event.target.closest('[data-flow]');
  if(!active()||busy||!b||b.tagName!=='BUTTON')return;
  const key=b.dataset.flow,id=b.dataset.key;
  try{
   if((edited||approved)&&!safe.has(key)&&!await discard())return;
   unchanged();
   if(q('error'))q('error').textContent='';
   if(options.includes(key)){
    reset();Object.assign(focus,{tab:key,visit:0,patient:0,wait:0,target:0});draw();return;
   }
   switch(key){
    case 'refresh':reset();await refreshed();break;
    case 'today':reset();ctx.goToday();break;
    case 'ai':await runAI();break;
    case 'pick':show(by(list,+id),focus.tab==='confirm'?'confirm':'messages');break;
    case 'reset':systemText='';approved=copied=edited=false;compose();break;
    case 'edit':approved=copied=false;edited=true;compose();break;
    case 'approve':{
     const draftBox=q('draft'),text=draftBox.value.trim();
     if(!text)throw Error(T('Write a message first.','Мессежээ бичнэ үү.'));
     draftBox.readOnly=true;
     try{await request(msg('approve'))}finally{draftBox.readOnly=false}
     systemText=text;approved=true;edited=false;copied=false;compose();break;
    }
    case 'copy':
     if(!approved)return;
     try{
      await navigator.clipboard.writeText(systemText);
      if(active()){copied=true;compose();ctx.notice(T('Copied. Send from the clinic messaging app.','Хууллаа. Эмнэлгийн мессежийн апп-аар илгээнэ үү.'))}
     }catch{if(active()){q('draft').select();ctx.notice(T('Use Ctrl+C or ⌘C to copy.','Ctrl+C эсвэл ⌘C дарж хуулна уу.'))}}
     break;
    case 'mark-sent':
     if(!approved||!await root.oyudentConfirm(T('Confirm you sent this message outside Hospital.','Мессежийг бусад апп-аар илгээсэн үү?'),ctx.mn))return;
     await request(msg('sent'));approved=copied=edited=false;systemText='';compose();fillList();break;
    case 'confirm-visit':
     await request({action:'confirm',visit:choice.visit,value:!choice.confirmed});
     show(by(list,choice.visit),focus.tab);break;
    case 'delay':changeDelay(id);break;
    case 'clear':await request({action:'delay',doctor:id,minutes:0});draw();break;
    case 'add-call':case 'add-wait':add(key==='add-wait',+id);break;
    case 'done-call':case 'done-wait':
     if(await root.oyudentConfirm(T('Close this request?','Хүсэлтийг хаах уу?'),ctx.mn)){
      await request({action:key==='done-call'?'close-call':'close-wait',id:+id});draw();
     }break;
    case 'call-message':{
     const call=by(state.callbacks,+id);show({...blank,kind:'callback',patient:call.patient,item:call.id,start:call.due});break;
    }
    case 'offer':case 'fill':offer(b,key==='fill');break;
    case 'find-wait':case 'find-slot':{
     const wait=key==='find-wait'?by(state.waitlist,+id):null;
     reset();Object.assign(focus,{tab:'branches',wait:wait?.id||0,patient:wait?.patient||+id,target:ctx.branch.id,visit:0});draw();break;
    }
    case 'search':await find();break;
    case 'reserve':reserve(slots[+id],focus.wait||0);break;
   }
  }catch(ex){fail(ex)}
 };
 host.oninput=e=>{
  const key=e.target.dataset.flow;
  if(key==='filter'){filter=e.target.value;fillList()}
  if(key==='draft'){edited=true;systemText=e.target.value}
  if(focus.tab==='branches'){
   search=null;slots=[];q('slots').innerHTML=note(T('Search to see available times.','Сул цаг харахын тулд хайна уу.'));
  }
 };
 host.onchange=e=>{
  if(focus.tab!=='branches')return;
  if(e.target.dataset.flow==='target'){
   const b=branch(+e.target.value);
   q('doctor').innerHTML=doctorOptions(b.doctors,'');q('service').innerHTML=services(b.catalog);
  }
  search=null;slots=[];q('slots').innerHTML=note(T('Search to see available times.','Сул цаг харахын тулд хайна уу.'));
 };
 load();
 const pauseRefresh=()=>document.hidden||dirty()||!state||document.querySelector('dialog[open]')||focus.tab==='branches'||filter||choice?.item;
 timer=setInterval(async()=>{
  if(!active()){unmount();return}
  if(pauseRefresh())return;
  const stamp=state.version;
  try{
   const next=await ctx.api('desk-flow');
   if(!active()||pauseRefresh()||state.version!==stamp)return;
   if(stamp!==next.version||state.now.slice(0,16)!==next.now.slice(0,16)){
    if(!accept(next))return;
    if(choice)choice=by(list,choice.visit);
    systemText='';draw();
   }
  }catch(ex){if(active()&&ex.status===401)ctx.error(ex)}
 },15000);
 return {dirty,unmount};
}
const api={mount,draft,queue,overruns,plus};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentDeskFlow=api;
})(globalThis);
