(()=>{
'use strict';
const S=window.ChairSchedule,Scene=window.ChairScene,$=id=>document.getElementById(id);
const icons={
 equipment:'M3 5q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2ZM6 7h9v9H6zM18 7v2m0 4v2M6 20v2m12-2v2',
 activity:'M2 12h5l3-8 5 16 3-8h4',
 clear:'M4 6h16m-12 0V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 theme:'M20 15a9 9 0 1 1-11-11 9 9 0 0 0 11 11Z',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M7 14h2m4 0h2m-8 3h2',
 floor:'M3 3h18v18H3zM3 14h9m0-11v5m0 4v9m0-10h4m3 0h2',
 chart:'M4 4v16h17M8 15v-5m5 5V5m5 10V8',
 cube:'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
 tooth:'M12 4C6 0 1 5 4 12c1 3 1 10 4 10s1-8 4-8 1 8 4 8 3-7 4-10C23 5 18 0 12 4zM9 3q3 3 6 2',
 down:'m6 9 6 6 6-6',arrow:'M4 12h15m-6-6 6 6-6 6',
 spark:'M10 3q0 8-8 9 8 1 8 9 1-8 9-9-8-1-9-9M19 2v6M16 5h6',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.1',
 move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
 left:'M3 5v6h6M3 11a9 9 0 1 1 3 8',right:'M21 5v6h-6M21 11a9 9 0 1 0-3 8',
 closer:'M6 12h12M12 6v12',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 fit:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4',
 chair:'M3 3l3 8q.7 2 3 2h6l5 4M4 3l2-1M8 9h4m-2 0v4m2 0v5m-5 3h10m-7-3h4l2 3H8ZM16 9V6q0-3 3-3h2m-3 3h4',
 close:'M5 5l14 14M5 19 19 5',check:'M4 12l5 5 11-11'
};
const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=svg(el.dataset.i));
$('chairTile').innerHTML=svg('chair');
const storageKey='oyudent.chairs.demo.v1';
const pad=x=>String(x).padStart(2,'0'),clock=m=>pad(Math.floor(m/60))+':'+pad(m%60);
const dayKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const initial=()=>({room:'A',doctor:S.rooms[0].doctorId,day:dayKey(new Date()),start:600,service:S.services[0].id});
let state=initial(),bookings=[],mn=false,storageError=false,scene,requestedDoctor=false,updating=null,actionSheet=null,submitting=false;
const T=(en,local)=>mn?local:en;
const label=o=>mn?o.mn:o.name;
const find=(list,id)=>list.find(i=>i.id===id);
const room=id=>find(S.rooms,id),dentist=id=>find(S.doctors,id),service=id=>find(S.services,id);
const roomLabel=id=>label(room(id))+T(' room',' өрөө');
const calendar=day=>new Date(day+'T12:00:00').toLocaleDateString(mn?'mn-MN':'en-GB',{weekday:'short',year:'numeric',day:'numeric',month:'short'});
const minutes=n=>n+' '+T('min','мин');
const statusLabel=ok=>ok?T('Available','Сул'):T('Unavailable','Сул биш');
function reason(code){
 return {
  free:T('Crossed-out times are unavailable. Select one to see why.','Дарсан зураастай цагийг сонговол шалтгааныг харуулна.'),
  doctor:T('This dentist is booked. Choose another dentist or start time.','Энэ эмч завгүй байна. Өөр эмч эсвэл цаг сонгоно уу.'),
  room:T('This chair is booked for part of the visit. Try another room or time.','Энэ сандал захиалгатай байна. Өөр өрөө эсвэл цаг сонгоно уу.'),
  break:T('The visit overlaps lunch, 13:00–14:00.','Үзлэг 13:00–14:00 цагийн цайны завсарлагатай давхцаж байна.'),
  closed:T('Choose an earlier time so the visit ends by 18:00.','Үзлэг 18:00 цагаас өмнө дуусахаар эхлэх цаг сонгоно уу.'),
  invalid:T('Check the visit date and time.','Өдөр, цагаа шалгана уу.')
 }[code];
}
function read(){
 const records=JSON.parse(localStorage.getItem(storageKey)||'[]'),verified=[];
 if(!Array.isArray(records))throw Error();
 const ids=new Set();
 for(const r of records){
  if(typeof r?.id!=='string'||!/^OY-[A-Z0-9]{6}$/.test(r.id)||ids.has(r.id))throw Error();
  const slot=S.status(r,verified);
  if(!slot.ok||slot.end!==r.end)throw Error();
  verified.push(r);ids.add(r.id);
 }
 return verified;
}
function sync(){
 try{bookings=read();storageError=false}catch{storageError=true}
}
function otherBookings(){return updating?S.cancel(updating,bookings):bookings}
function status(r){return S.status(r,otherBookings())}
function notify(msg){
 clearTimeout(notify.timer);$('toast').textContent=msg;$('toast').hidden=false;
 notify.timer=setTimeout(()=>$('toast').hidden=true,3900);
}
const button=(action,text,attrs='')=>'<button data-action="'+action+'" '+attrs+'>'+text+'</button>';
const pins=S.rooms.map(r=>{
 const el=document.createElement('button');el.dataset.room=r.id;el.className='pin';$('pins').append(el);return el;
});
const roomButtons=S.rooms.map(r=>{
 const el=document.createElement('button');el.dataset.room=r.id;el.className='room';
 el.style.setProperty('--tone',find(Scene.rooms,r.id).color);$('rooms').append(el);return el;
});
const timeButtons=S.times.map(start=>{
 const b=document.createElement('button');b.textContent=clock(start);b.className='slot';b.dataset.start=start;
 $('times').append(b);return b;
});
const doctorFor=id=>requestedDoctor?state.doctor:room(id).doctorId;
function pick(id){state.doctor=doctorFor(id);state.room=id;render()}
function localize(){
 document.documentElement.lang=mn?'mn':'en';
 document.querySelectorAll('[data-en]').forEach(n=>n.textContent=T(n.dataset.en,n.dataset.mn));
 document.querySelectorAll('[data-title]').forEach(n=>{n.title=T(...n.dataset.title.split('|'));n.setAttribute('aria-label',n.title)});
 $('language').textContent=T('МН','EN');
 $('language').setAttribute('aria-label',T('Монгол','English'));
 $('scene').setAttribute('aria-label',T('3D clinic. Rotate with arrow keys. Select rooms below.','Эмнэлгийн 3D зураг. Суман товчоор эргүүлж, доороос өрөө сонгоно.'));
 $('rooms').setAttribute('aria-label',T('Rooms','Өрөөнүүд'));
 $('times').setAttribute('aria-label',T('Start time','Эхлэх цаг'));
 $('service').setAttribute('aria-label',T('Service','Үйлчилгээ'));
 $('day').setAttribute('aria-label',T('Date','Огноо'));
 $('doctor').setAttribute('aria-label',T('Dentist','Эмч'));
 $('doctor').innerHTML=S.doctors.map(d=>'<option value="'+d.id+'">'+label(d)+'</option>').join('');
 $('service').innerHTML=S.services.map(s=>'<option value="'+s.id+'">'+label(s)+' · '+minutes(s.duration)+'</option>').join('');
}
function render(){
 const {doctor,room:id,start,day}=state,svc=service(state.service),dr=dentist(doctor),current=status(state);
 $('storageNote').hidden=!storageError;
 $('storageNote').textContent=T('Local bookings cannot be read or saved. No changes were made.','Захиалгыг унших эсвэл хадгалах боломжгүй. Өөрчлөлт хийгдээгүй.');
 $('total').textContent=bookings.length;
 $('day').value=day;$('service').value=svc.id;$('serviceLabel').textContent=label(svc);
 $('resetDoctor').hidden=!requestedDoctor;
 $('doctor').value=doctor;$('avatar').textContent=dr.initials;$('doctorLabel').textContent=label(dr);
 $('chairNumber').textContent=T('Chair ','Сандал ')+id;$('roomName').textContent=roomLabel(id);
 $('chairTile').style.setProperty('--tone',find(Scene.rooms,id).color);
 $('availability').className='badge '+(current.ok?'free':'busy');
 $('availability').textContent=statusLabel(current.ok);
 $('atTime').textContent=clock(start);
 let count=0;
 S.rooms.forEach((r,i)=>{
  const provider=doctorFor(r.id),s=status({...state,room:r.id,doctor:provider});
  const subtitle=label(r)+' · '+label(dentist(provider))+' · '+clock(start)+' · '+statusLabel(s.ok);
  if(s.ok)count++;
  for(const b of [pins[i],roomButtons[i]]){
   b.dataset.busy=String(!s.ok);b.setAttribute('aria-pressed',String(id===r.id));
   b.title=subtitle;b.setAttribute('aria-label',r.id+' · '+subtitle);
  }
  pins[i].innerHTML='<span class="dot"></span><span>'+r.id+'<span class="pin-name"> · '+label(r)+'</span></span>';
  roomButtons[i].innerHTML='<span class="letter">'+r.id+'</span><span><strong>'+label(r)+'</strong><span class="state '+(s.ok?'free':'busy')+'">'+statusLabel(s.ok)+'</span></span>';
 });
 $('freeCount').textContent=count+'/'+S.rooms.length+T(' free',' сул');
 timeButtons.forEach((b,i)=>{
  const t=S.times[i],s=status({...state,start:t});
  b.dataset.busy=String(!s.ok);b.setAttribute('aria-pressed',String(t===start));
  b.title=clock(t)+'–'+clock(s.end)+' · '+(s.ok?statusLabel(true):reason(s.reason));b.setAttribute('aria-label',b.title);
 });
 $('reason').textContent=reason(current.reason);$('reason').className='reason'+(current.ok?'':' busy');
 $('range').textContent=clock(start)+' – '+clock(current.end);$('duration').textContent=minutes(svc.duration);
 $('review').disabled=storageError||submitting;
 $('review').innerHTML=(current.ok?(updating?T('Review change','Өөрчлөлт шалгах'):T('Review booking','Захиалга шалгах')):T('See available times','Сул цаг үзэх'))+svg('arrow');
 $('headline').textContent=updating?T('Reschedule visit','Цаг солих'):T('Book a chair','Цаг захиалах');
 $('exitChange').hidden=!updating;$('exitChange').textContent=T('Discard change','Өөрчлөлт болих');
 scene?.select(id);
 window.ClinicDesk?.refresh();
}
const dialog=$('dialog');
function sheet(title,html,kind,meta={}){
 actionSheet={kind,...meta};
 dialog.innerHTML='<div class="split"><h2 id="dialogTitle">'+title+'</h2>'+button('close',svg('close'),'class="close" aria-label="'+T('Close','Хаах')+'"')+'</div>'+html;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;dialog.querySelector('button')?.focus();
}
function close(){if(dialog.open)dialog.close();actionSheet=null}
function details(r){
 const rows=[[T('Visit date','Өдөр'),calendar(r.day)],[T('Time','Цаг'),clock(r.start)+' – '+clock(r.end)],[T('Room','Өрөө'),r.room+' · '+roomLabel(r.room)],[T('Dentist','Эмч'),label(dentist(r.doctor))],[T('Service','Үйлчилгээ'),label(service(r.service))]];
 return '<dl>'+rows.map(([a,b])=>'<div class="row"><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')+'</dl>';
}
function review(){
 const result=status(state);if(!result.ok)return suggest();
 const r={...state,end:result.end};
 const old=updating&&find(bookings,updating);
 sheet(updating?T('Review change','Өөрчлөлт шалгах'):T('Review booking','Захиалга шалгах'),
  (old?'<p>'+T('Replacing ','Солих захиалга ')+old.id+' · '+calendar(old.day)+' · '+clock(old.start)+'</p>':'')+
  details(r)+'<p>'+T('This demo saves a fictional visit on this device only.','Энэ төхөөрөмжид зөвхөн жишээ захиалга хадгалагдана.')+'</p>'+
  button('confirm',T('Confirm','Батлах')+svg('check'),'class="primary"'),'review',{request:r,old});
}
function suggest(){
 const options=[],choices=otherBookings();
 // Prefer the requested time, then the selected dentist and room.
 for(const dayOffset of [0,1,2]){
  const d=new Date(state.day+'T12:00:00');d.setDate(d.getDate()+dayOffset);
  const day=dayKey(d);
  for(const t of S.times){
   if(!dayOffset&&t<state.start)continue;
   const best=[];
   for(const r of S.rooms){
    const docs=[...new Set([state.doctor,r.doctorId,...S.doctors.map(d=>d.id)])];
    for(const id of docs){
     const candidate={...state,day,start:t,room:r.id,doctor:id};
     const s=S.status(candidate,choices);
     if(s.ok){best.push(candidate);break}
    }
   }
   const score=r=>(r.doctor===state.doctor?2:0)+(r.room===state.room?1:0);
   best.sort((a,b)=>score(b)-score(a));
   if(best.length)options.push(best[0]);
   if(options.length>=4)break;
  }
  if(options.length>=4)break;
 }
 const rows=options.map((r,i)=>button('option','<span>'+calendar(r.day)+' · '+clock(r.start)+'<small>'+r.room+' · '+roomLabel(r.room)+' · '+label(dentist(r.doctor))+'</small></span>'+svg('arrow'),'class="suggestion" data-pos="'+i+'"')).join('');
 sheet(T('Available visits','Сул цагууд'),'<p>'+label(service(state.service))+' · '+minutes(service(state.service).duration)+'<br>'+T('Earliest openings from the selected time. The room or dentist may change.','Сонгосон цагаас хойших сул цагууд. Өрөө эсвэл эмч өөр байж болно.')+'</p>'+(rows||T('Try another date.','Өөр өдөр сонгоно уу.')),'suggest',{options});
}
function myVisits(){
 const list=bookings.slice().sort((a,b)=>a.day.localeCompare(b.day)||a.start-b.start);
 const items=list.map(r=>'<div class="visit"><b>'+calendar(r.day)+' · '+clock(r.start)+'–'+clock(r.end)+'</b>'+
  '<small>'+r.room+' · '+roomLabel(r.room)+' · '+label(dentist(r.doctor))+'<br>'+label(service(r.service))+' · '+r.id+'</small>'+
  '<div class="actions">'+button('change',T('Reschedule','Цаг солих'),'class="plain" data-id="'+r.id+'"')+
  button('cancel',T('Cancel','Цуцлах'),'class="plain danger" data-id="'+r.id+'"')+'</div></div>').join('');
 sheet(T('My bookings','Миний захиалга'),items||'<p>'+T('You have no saved visits on this device.','Энэ төхөөрөмжид захиалга байхгүй.')+'</p>'+button('close',T('Choose a chair','Сандал сонгох'),'class="primary"'),'bookings');
}
function usage(){
 const saved=bookings.filter(r=>r.day===state.day),seed=S.seed(state.day);
 const rows=S.rooms.map(room=>{
  const sum=visits=>visits.reduce((t,v)=>t+(v.room===room.id?v.end-v.start:0),0);
  const sample=sum(seed),custom=sum(saved),total=sample+custom;
  return '<div class="usage"><div class="row"><strong>'+room.id+' · '+roomLabel(room.id)+'</strong><b>'+Math.round(total/480*100)+'%</b></div>'+
  '<progress max="480" value="'+total+'" style="--tone:'+find(Scene.rooms,room.id).color+'"></progress><small>'+
  T('Sample','Жишээ')+' '+minutes(sample)+' · '+T('My visits','Миний захиалга')+' '+minutes(custom)+'</small></div>';
 }).join('');
 sheet(T('Chair usage','Сандлын ашиглалт'),'<p>'+calendar(state.day)+'<br>'+T('Booked minutes out of 480 per chair. Lunch is excluded.','Цайны цагийг хассан 480 минутаас захиалсан хугацаа.')+'</p>'+rows,'usage');
}
function checkCancel(id){
 const r=find(bookings,id);if(!r)return myVisits();
 sheet(T('Cancel this booking?','Энэ захиалгыг цуцлах уу?'),details(r)+button('remove',T('Cancel booking','Захиалга цуцлах'),'class="primary danger"'),'cancel',{old:r});
}
function edit(r){
 if(!r)return;
 const {day,doctor,room,start,service}=r;
 state={day,doctor,room,start,service};requestedDoctor=true;updating=r.id;
 close();render();
}
function success(r){
 sheet(T('Booking confirmed','Захиалга батлагдлаа'),'<div class="success-mark">'+svg('check')+'</div><h3>'+r.id+'</h3>'+details(r)+
 button('bookings',T('View my bookings','Миний захиалга')+svg('arrow'),'class="primary"'),'success');
}
async function commit(){
 if(submitting||!actionSheet||!['review','cancel'].includes(actionSheet.kind))return;
 const token=actionSheet,remove=token.kind==='cancel';
 submitting=true;dialog.querySelectorAll('button').forEach(b=>b.disabled=true);
 const run=()=>{
  if(actionSheet!==token||!dialog.open)return;
  const current=read(),old=token.old;
  if(old&&JSON.stringify(find(current,old.id))!==JSON.stringify(old))throw Object.assign(Error(),{reason:'changed'});
  let next=old?S.cancel(old.id,current):current;
  if(!remove){
   next=S.reserve(token.request,next);
   if(old)next[next.length-1].id=old.id;
  }
  localStorage.setItem(storageKey,JSON.stringify(next));
  bookings=next;
  if(!remove||updating===old.id)updating=null;
  return remove?true:next.at(-1);
 };
 try{
  const result=navigator.locks?.request?await navigator.locks.request(storageKey,run):run();
  if(!result)return;
  close();
  if(remove)notify(T('Booking cancelled','Захиалга цуцлагдлаа'));
  else success(result);
 }catch(err){
  sync();close();
  if(err.reason==='changed')updating=null;
  sheet(T('Booking unchanged','Захиалга өөрчлөгдөөгүй'),'<p>'+(reason(err.reason)||(
   err.reason==='changed'?T('The booking changed in another window. Review your bookings.','Захиалга өөр цонхонд өөрчлөгдсөн тул шалгана уу.'):
   T('Cannot save on this device. Check local storage.','Энэ төхөөрөмжид хадгалах боломжгүй байна.')) )+'</p>','error');
 }finally{submitting=false;render()}
}
function updateStorage(){
 sync();
 if(updating&&!find(bookings,updating))updating=null;
 render();
 if(dialog.open&&!submitting){
  if(actionSheet?.kind==='bookings')myVisits();
  else{close();notify(T('Bookings updated. Please review your choice.','Захиалга өөрчлөгдсөн тул шалгана уу.'))}
 }
}
window.addEventListener('storage',e=>{if(!e.key||e.key===storageKey)updateStorage()});
$('day').onchange=e=>{
 const v=e.target.value;
 if(e.target.validity.valid&&/^\d{4}-\d\d-\d\d$/.test(v)&&v.slice(0,4)!=='0000')state.day=v;
 render();
};
$('service').onchange=e=>{state.service=e.target.value;render()};
$('doctor').onchange=e=>{state.doctor=e.target.value;requestedDoctor=true;render()};
dialog.oncancel=e=>{if(submitting)e.preventDefault();else actionSheet=null};
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.disabled||submitting)return;
 const {action,room:id,start}=b.dataset;
 if(id)return pick(id);
 if(start){state.start=Number(start);render();return}
 switch(action){
  case 'language':
   mn=!mn;try{localStorage.setItem(storageKey+'.lang',mn?'mn':'en')}catch{}
   localize();render();break;
  case 'map':case 'home':case 'left':case 'right':case 'closer':case 'farther':case 'plan':{
   const a=action==='map'?'home':action;
   scene?.control(a);
   if(a==='home'||a==='plan'){
    $('plan').setAttribute('aria-pressed',a==='plan');$('threeD').setAttribute('aria-pressed',a!=='plan');
   }
   if(action==='map')window.scrollTo(0,0);
   break;
  }
  case 'resetDoctor':requestedDoctor=false;state.doctor=room(state.room).doctorId;render();break;
  case 'exitChange':updating=null;requestedDoctor=false;state=initial();render();break;
  case 'review':review();break;
  case 'suggest':suggest();break;
  case 'option':{
   const request=actionSheet.options[Number(b.dataset.pos)];
   state={...request};requestedDoctor=true;close();render();review();break;
  }
  case 'close':close();break;
  case 'confirm':case 'remove':commit();break;
  case 'bookings':myVisits();break;
  case 'usage':usage();break;
  case 'cancel':checkCancel(b.dataset.id);break;
  case 'change':edit(find(bookings,b.dataset.id));break;
 }
});
try{mn=localStorage.getItem(storageKey+'.lang')==='mn'}catch{}
sync();localize();
window.ClinicDesk?.attach({
 T,svg,calendar,clock,dayKey,minutes,label,service,dentist,roomLabel,notify,dialog,
 get:()=>({state:{...state},mn,bookings:bookings.slice(),updating,storageError}),
 chooseDay:day=>{state.day=day;render()},
 propose:r=>{
  if(storageError)return notify(T('Local storage unavailable.','Хадгалах боломжгүй.'));
  if(!status(r).ok)return notify(T('That time is no longer free. Ask for another opening.','Энэ цаг захиалагдсан. Өөр цаг хайна уу.'));
  state={...r};requestedDoctor=true;render();review();
 },
 bookings:myVisits,
 equipmentHelp:()=>sheet(T('Equipment Monitor','Төхөөрөмжийн хяналт'),'<p>'+T('Open Oyudent-Monitor.exe in the Windows package to view the standalone lab dashboard.','Windows багцын Oyudent-Monitor.exe файлыг нээж лабораторийн самбарыг ашиглана уу.')+'</p>','equipment')
});
render();
try{scene=Scene.mount($('scene'),pins,pick)}catch(err){
 $('noScene').hidden=false;$('pins').hidden=true;$('scene').hidden=true;
 document.querySelectorAll('.orbit button,.switch button').forEach(b=>b.disabled=true);
 console.error(err);
}
})();
