/* Shared clinic and laboratory floor viewer. Only the lab reads live equipment state. */
(function(root){
'use strict';
const common=typeof module!=='undefined'&&module.exports;
const M=common?require('./model.js'):root.OyudentClinic;
const chairNames=T=>({general:T('General','Ерөнхий'),implant:T('Implant','Имплант'),ortho:T('Orthodontics','Гажиг засал'),
 pediatric:T('Pediatric','Хүүхдийн'),surgery:T('Surgery','Мэс засал'),other:T('Other','Бусад')});
const machineNames=T=>({mill:T('Milling machine','Фрезер'),printer:T('3D printer','3D хэвлэгч'),furnace:T('Furnace','Зуух'),
 scanner:T('Scanner','Сканнер'),other:T('Other equipment','Бусад төхөөрөмж')});
const phases=T=>({idle:T('Ready','Бэлэн'),running:T('Running','Ажиллаж байна'),fault:T('Fault','Алдаа'),
 offline:T('No recent data','Шинэ мэдээлэл алга'),complete:T('Complete','Дууссан'),paused:T('Paused','Түр зогссон')});
const states=T=>({occupied:T('Occupied','Хүнтэй'),clear:T('Empty','Сул'),active:T('In treatment','Эмчилж байна'),
 waiting:T('Checked in','Ирсэн'),scheduled:T('Scheduled now','Энэ цагт захиалгатай'),unknown:T('No current visit','Одоогоор үзлэггүй')});
function presence(clinic,room,checks,now){
 const visits=clinic.visits.filter(v=>room.doctorIds.includes(v.dentist)&&!['finished','cancelled'].includes(v.stage));
 const active=visits.find(v=>v.stage==='arrived'&&(v.startedAt||clinic.activeVisitIds?.includes(v.id)));
 const waiting=visits.find(v=>v.stage==='arrived');
 const scheduled=visits.find(v=>Date.parse(v.start)<=+now&&+now<Date.parse(v.start)+v.minutes*60000);
 const check=checks?.find(v=>v.id===room.id&&v.expires*1000>+now);
 const appointment=active?'active':waiting?'waiting':scheduled?'scheduled':'unknown';
 return {status:check?.status||appointment,appointment,check,visit:active||waiting||scheduled};
}
function autoLab(devices){
 const count=Math.min(devices.length,40),cols=Math.max(2,Math.ceil(Math.sqrt(count)));
 const rows=Math.max(1,Math.ceil(count/cols)),names=new Set();
 const items=devices.slice(0,40).map((d,n)=>{
  let name=d.name.trim().slice(0,55)||d.id;
  if(names.has(name.toLowerCase()))name+=' '+(n+1);
  names.add(name.toLowerCase());
  return {id:'machine-'+(n+1),deviceId:d.id,name,type:d.type,angle:0,doctorIds:[],x:1.85+3.7*(n%cols),z:1.65+3.3*Math.floor(n/cols)};
 });
 return {kind:'lab',width:+(3.7*cols).toFixed(2),depth:Math.max(4.4,+(3.3*rows).toFixed(2)),walls:[],items};
}
let release;
function dispose(){release?.();release=null}
function stage(element,layout,choose,T){
 const canvas=element.querySelector('canvas'),pins=[...element.querySelectorAll('.cm-pin')];
 let scene,selected=-1,colors={};
 function create(){
  scene?.dispose();
  try{
   scene=root.ChairScene.mount(canvas,pins,id=>{
    if(id===null){create();return}
    const idx=layout.items.findIndex(it=>it.id===id);
    if(idx>=0)choose(idx);
   },layout);
   scene.setStatuses?.(colors);
   if(selected>=0)scene.select(layout.items[selected].id);
  }catch{
   element.textContent=T('3D view unavailable. Use the list below.','3D зураглал нээгдсэнгүй. Доорх жагсаалтыг ашиглана уу.');
  }
 }
 create();
 return {control:action=>scene?.control(action),dispose:()=>scene?.dispose(),
  paint(index,rows){
   const signals={active:'occupied',waiting:'scheduled',clear:'empty'};
   colors=Object.fromEntries(rows.map((r,i)=>[layout.items[i].id,signals[r.status]||r.status]));
   scene?.setStatuses?.(colors);
   if(selected!==index&&layout.items[index])scene?.select(layout.items[index].id);
   selected=index;
   pins.forEach((pin,i)=>{
    pin.dataset.phase=rows[i].status;
    pin.setAttribute('aria-pressed',i===index);
    pin.title=rows[i].label;pin.setAttribute('aria-label',pin.title);
   });
  }
 };
}
function mapHTML(layout,T){
 return '<canvas tabindex="0" aria-label="'+T('Drag to rotate. Select a numbered location.','Чирж эргүүлнэ. Дугаартай цэгийг сонгоно уу.')+'"></canvas>'+
  layout.items.map((_,i)=>'<button type="button" class="cm-pin" data-cm="room-'+i+'">'+(i+1)+'</button>').join('');
}
function controls(T){
 return [['left','↶',T('Rotate left','Зүүн эргүүлэх')],['right','↷',T('Rotate right','Баруун эргүүлэх')],['closer','+',T('Zoom in','Томруулах')],['farther','−',T('Zoom out','Жижигрүүлэх')],['plan',T('Plan','Дээрээс'),T('Floor plan','Зураглал')],['home','3D',T('Reset view','Эхний байрлал')]].map(([action,icon,label])=>'<button type="button" data-cm="cam-'+action+'" title="'+label+'" aria-label="'+label+'">'+icon+'</button>').join('');
}
function occupancy(ctx,room,reading){
 const {T,E}=ctx,{check,status,appointment,visit}=reading;
 const labels=states(T);
 const times=visit?' · '+M.clock(new Date(visit.start))+'–'+M.clock(new Date(Date.parse(visit.start)+visit.minutes*60000)):'';
 const note=check?T('Staff check until ','Ажилтны баталгаа ')+M.clock(new Date(check.expires*1000)):
  T('Schedule and check-in only. Presence unconfirmed.','Зөвхөн хуваарь, ирцийн мэдээлэл. Хүн байгаа эсэх нь батлагдаагүй.');
 const conflict=check&&status==='clear'&&appointment==='active';
 return '<div class="fp-check" data-phase="'+status+'"><div class="cm-head"><strong>'+E(room.name)+'</strong><span class="fp-kind">'+chairNames(T)[room.type]+'</span></div>'+
  '<div class="fp-now"><i></i>'+T('Now','Одоо')+' · '+labels[status]+(check?' · '+labels[appointment]:'')+times+'</div>'+
  '<small>'+note+'</small>'+(conflict?'<p role="alert">'+T('Treatment is still open. Check with the clinician.','Эмчилгээ дуусаагүй байна. Эмчээс лавлана уу.')+'</p>':'')+
  '<div class="fp-actions">'+[['occupied',T('Mark occupied','Хүнтэй')],['clear',T('Mark empty','Сул')],['auto',T('Use schedule','Хуваариар')]]
   .map(([key,label])=>'<button type="button" data-cm="presence-'+key+'" '+(check?.status===key||!check&&key==='auto'?'aria-pressed="true" disabled':'')+'>'+label+'</button>').join('')+'</div></div>';
}
function lab(ctx,host){
 dispose();
 const {T,E}=ctx,labels=phases(T),types=machineNames(T);
 let live=true,polling=false,devices=[],plan=ctx.floors?.lab,index=0,camera=null,timer=null,connected=false,first=true;
 const admin=!!ctx.editFloor;
 const head='<header class="heading hrow"><h1>'+T('3D laboratory','3D лаборатори')+'</h1><div class="actions">'+
  '<button type="button" class="hbtn" data-cm="board">'+T('Equipment monitor','Төхөөрөмжийн хяналт')+'</button>'+
  (admin?'<button type="button" class="hbtn primary" data-cm="edit" disabled>'+T('Edit layout','Зураглал засах')+'</button>':'')+'</div></header>';
 host.innerHTML=head+'<div class="cmap fp-lab"><div class="cm-row"><div class="panel cm-map">'+
  '<div class="cm-head"><strong>'+T('Lab floor','Лабораторийн зураглал')+'</strong><small id="fp-live" role="status">'+T('Connecting…','Холбогдож байна…')+'</small></div>'+
  '<div id="cm-stage"></div><div class="cm-bar" id="cm-bar">'+controls(T)+'</div><div id="cm-rooms"></div></div>'+
  '<aside class="cm-side"><div class="panel" id="fp-device"></div><div class="panel" id="fp-unplaced" hidden></div></aside></div></div>';
 const q=k=>host.querySelector('#'+k),alive=()=>live&&host.isConnected;
 const button=host.querySelector('[data-cm="edit"]');
 const find=item=>devices.find(d=>d.id===item.deviceId);
 const nameOf=d=>d?.name||d?.id||'';
 const status=d=>connected&&d&&Object.hasOwn(labels,d.status)?d.status:'offline';
 const pct=d=>Math.min(100,Math.max(0,Math.round(d?.progress)||0));
 const html=(el,s)=>{if(el.dataset.last!==s){el.innerHTML=s;el.dataset.last=s}};
 function draw(){
  if(!plan)return;
  const rows=plan.items.map(item=>{
   const d=find(item),state=status(d);
   const text=labels[state]+(state==='running'?' · '+pct(d)+'%':'');
   return {label:item.name+' · '+text,status:state,text,device:d};
  });
  camera?.paint(index,rows);
  html(q('cm-rooms'),rows.map((r,i)=>'<button type="button" data-cm="room-'+i+'" data-phase="'+r.status+'" aria-pressed="'+(i===index)+'"><i>'+(i+1)+'</i><span><b>'+E(plan.items[i].name)+'</b><small>'+r.text+'</small></span></button>').join(''));
  const item=plan.items[index],r=rows[index],device=r?.device;
  const count=rows.filter(v=>v.status==='running').length;
  q('fp-live').textContent=connected?count+' / '+rows.length+' '+T('running','ажиллаж байна')+' · '+M.clock(new Date()):T('Connection lost · readings unavailable','Холболтгүй · төлөв тодорхойгүй');
  html(q('fp-device'),!item?'<h2>'+T('No machines placed','Төхөөрөмж байрлуулаагүй')+'</h2><p>'+T('Choose Edit layout to place a registered machine.','Зураглал засах хэсэгт төхөөрөмж байрлуулна уу.')+'</p>':
   '<small>'+E(types[item.type])+' · '+(device?.mode==='simulation'?T('Simulation','Туршилт'):T('Equipment feed','Төхөөрөмжийн мэдээлэл'))+'</small>'+
   '<h2>'+E(item.name)+'</h2>'+(device&&nameOf(device)!==item.name?'<small>'+E(nameOf(device))+'</small>':'')+
   '<div class="fp-now" data-phase="'+r.status+'"><i></i>'+r.text+'</div>'+
   (['running','paused','complete'].includes(r.status)?'<progress value="'+pct(device)+'" max="100"></progress>':'')+
   '<p>'+T('Location','Байршил')+' · '+item.x+' × '+item.z+' m · '+item.angle+'°</p>'+
   (device?'<button type="button" class="fp-detail" data-cm="details">'+T('Open machine','Төхөөрөмж нээх')+' →</button>':'')+
   (device&&ctx.openCare?'<button type="button" data-cm="care">'+T('Equipment Care','Засвар үйлчилгээ')+'</button>':''));
  const rest=devices.filter(d=>!plan.items.some(item=>item.deviceId===d.id));
  q('fp-unplaced').hidden=!rest.length;
  html(q('fp-unplaced'),'<h2>'+T('Not placed','Байрлуулаагүй')+' · '+rest.length+'</h2>'+
   rest.map(d=>'<button type="button" data-device="'+E(d.id)+'">'+E(nameOf(d))+' · '+labels[status(d)]+'</button>').join(''));
 }
 function start(){
  camera?.dispose();index=Math.max(0,plan.items.findIndex(it=>it.deviceId===ctx.equipmentFocus));
  q('cm-stage').hidden=q('cm-bar').hidden=!plan.items.length;
  q('cm-stage').innerHTML=mapHTML(plan,T);
  if(plan.items.length)camera=stage(q('cm-stage'),plan,i=>{index=i;draw()},T);
 }
 async function poll(){
  if(!alive()||polling||document.hidden)return;
  polling=true;
  try{
   const result=await ctx.api('overview');
   if(!alive())return;
   devices=result.devices||[];connected=true;
   if(!plan)plan=autoLab(devices);
   if(first){first=false;start()}
  }catch(e){
   if(!alive())return;
   if(e.status===401)return ctx.error(e);
   connected=false;
   if(plan&&first){first=false;start()}
   if(!plan)q('fp-live').textContent=T('Waiting for equipment data. Retrying…','Мэдээлэл хүлээж байна…');
  }finally{polling=false}
  if(button)button.disabled=!connected;
  draw();
 }
 host.onclick=e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled||!alive())return;
  if(b.dataset.device)return ctx.openMachine(b.dataset.device);
  const [action,key]=(b.dataset.cm||'').split('-');
  if(action==='board')ctx.showEquipment();
  if(action==='edit'&&plan&&admin&&connected)ctx.editFloor(plan,devices);
  if(action==='cam')camera?.control(key);
  if(action==='room'&&plan?.items[+key]){index=+key;draw()}
  if(action==='details')ctx.openMachine(plan.items[index].deviceId);
  if(action==='care')ctx.openCare(plan.items[index].deviceId);
 };
 timer=setInterval(poll,3000);document.addEventListener('visibilitychange',poll);
 release=()=>{live=false;clearInterval(timer);camera?.dispose();host.onclick=null;document.removeEventListener('visibilitychange',poll)};
 poll();
}
const api={chairNames,states,presence,autoLab,lab,stage,controls,mapHTML,occupancy,dispose};
if(common)module.exports=api;else root.OyudentFloors=api;
})(globalThis);
