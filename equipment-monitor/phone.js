/* Shared, read-only presentation for the lab display and its paired phone. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const phone=document.body.classList.contains('phone');
let mn=false,latest=null,online=false,lastEventList=null;
try{mn=localStorage.getItem('oyudent.lab.language')==='mn'}catch{}
const T=(a,b)=>mn?b:a;
const names=()=>({
 running:T('Running','Ажиллаж байна'),paused:T('Paused','Түр зогссон'),idle:T('Ready','Бэлэн'),
 fault:T('Fault detected','Алдаа гарлаа'),complete:T('Cycle complete','Ажил дууслаа'),
 offline:T('No fresh reading','Шинэ мэдээлэл алга'),
 maintenance:T('Maintenance due','Үйлчилгээний хугацаа боллоо'),low_stock:T('Low stock','Нөөц багаслаа')
});
const typeName=t=>({mill:T('Milling machine','Фрезер'),printer:T('3D printer','3D хэвлэгч'),furnace:T('Sintering furnace','Шатаах зуух'),other:T('Equipment','Төхөөрөмж')})[t];
const write=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
function duration(sec){
 if(sec==null||!Number.isFinite(sec))return '—';
 const n=Math.max(0,Math.round(sec)),pad=x=>String(x).padStart(2,'0');
 return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60);
}
function time(t,day=false){
 if(!t)return '—';
 const options={hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 if(day)Object.assign(options,{day:'numeric',month:'short'});else options.second='2-digit';
 return new Date(t).toLocaleString(mn?'mn-MN':'en-GB',options);
}
function connection(ok){
 online=ok;
 $('connection').className='tag '+(ok?'ok':'bad');
 write('connection',ok?T('Connected','Холбогдсон'):T('Disconnected','Холболт тасарсан'));
 $('board').classList.toggle('disconnected',!ok);
}
function error(msg){
 $('error').hidden=!msg;write('error',msg||'');
}
let selected='mill';
const tiles=new Map();
const glyphs={
 other:'M4 4h16v16H4zM7 12h2l2-4 3 8 2-4h2',
 maintenance:'M16 3a6 6 0 0 0-8 7L3 16a3 3 0 0 0 5 5l6-6a6 6 0 0 0 7-8l-4 4-4-4 3-4Z',
 low_stock:'M3 7l9-5 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10M8 5l9 5',
 mill:'M4 4h16v16H4zM10 4v6h4V4m-2 6v3m-4 3h8',
 printer:'M5 8V3h14v5M7 16H3V8h18v8h-4M7 13h10v8H7zM17 10h1',
 furnace:'M12 3c1 5-5 6-2 11 1-4 5-4 5-7 5 4 6 12-2 14C4 22 2 12 8 8c-1 4 1 4 1 4-1-4 2-6 3-9Z'
};
function pick(data){
 return data?.devices?.find(d=>d.id===selected)||data;
}
function deviceName(event){
 return event.name||latest?.devices?.find(d=>d.id===event.device)?.machine.name||typeName(event.device)||latest?.machine.name||'';
}
function updateMachines(data){
 const chooser=$('machines');
 chooser.hidden=!data.devices?.length;
 for(const d of data.devices||[]){
  let card=tiles.get(d.id);
  if(!card){
   const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el};
   const button=make('button','device'),symbol=make('span','symbol'),copy=make('span','caption'),
    label=make('b','label'),summary=make('span','readingLine'),percentage=make('b','number'),bar=make('span','mini');
   button.type='button';copy.append(label,summary);button.append(symbol,copy,percentage,bar);
   symbol.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(glyphs[d.machine.type]||glyphs.other)+'"/></svg>';
   button.onclick=()=>{
    selected=d.id;render(latest);window.dispatchEvent(new Event('lab-select'));
   };
   card={button,label,summary,percentage,bar};tiles.set(d.id,card);chooser.append(button);
  }
  const {button,label,summary,percentage,bar}=card;
  const pct=d.status==='offline'?null:Math.max(0,Math.min(100,d.progress));
  label.textContent=d.machine.name;
  summary.textContent=(d.machine.mode==='simulation'?T('Demo · ','Туршилт · '):'')+names()[d.status];
  percentage.textContent=pct===null?'—':Math.round(pct)+'%';
  button.dataset.id=d.id;button.dataset.phase=d.status;button.dataset.type=d.machine.type;
  button.setAttribute('aria-pressed',d.id===selected);
  button.title=typeName(d.machine.type)+' · '+d.machine.name+' · '+summary.textContent;
  bar.style.width=(pct||0)+'%';
 }
}
function render(data){
 latest=data;updateMachines(data);
 const s=pick(data);
 $('board').hidden=false;
 const machine=s.machine,phase=s.status,sim=machine.mode==='simulation';
 document.body.dataset.status=phase;document.body.dataset.machine=machine.type;
 write('mode',typeName(machine.type)+'  /  '+(sim?T('Simulation','Туршилт'):T('Read only','Зөвхөн унших')));
 write('name',machine.name);
 write('phase',names()[phase]||phase);
 const pct=phase==='offline'?null:Math.min(100,Math.max(0,s.progress));
 write('percent',pct===null?'—':Math.round(pct)+'%');
 $('progress').style.width=(pct||0)+'%';
 $('track').setAttribute('aria-valuenow',pct||0);
 write('remaining',['running','paused'].includes(phase)&&s.remaining!=null?
  duration(s.remaining)+T(' remaining',' үлдсэн'):'');
 write('job',s.runId?T('Run ','Ажил ')+s.runId:T('No active run','Идэвхтэй ажил алга'));
 write('last',T('Last reading ','Сүүлд ')+time(s.updatedAt));
 write('detail',s.detail||'');$('detail').hidden=!s.detail;
 if(phone)renderServices(data.serviceAlerts);
 const key=JSON.stringify([mn,data.events]);
 if(key===lastEventList)return;lastEventList=key;
 const list=$('events');list.replaceChildren();write('eventsCount',data.events.length);
 function append(where,tag,value,cls){
  const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;where.append(n);return n;
 }
 if(!data.events.length)append(list,'p',T('Completed jobs and faults will appear here.','Дууссан ажил болон алдааны мэдээлэл энд гарна.'));
 for(const e of data.events){
  const row=append(list,'div','','event '+e.kind);
  append(row,'span',e.kind==='fault'?'!':'✓','eventIcon');
  const label=append(row,'div');append(label,'b',deviceName(e)+' · '+(names()[e.kind]||e.kind));
  append(label,'small',(e.mode==='simulation'?T('Simulation','Туршилт'):T('Machine','Төхөөрөмж'))+' · '+e.runId);append(row,'time',time(e.at,true));
 }
}
function localize(){
 document.documentElement.lang=mn?'mn':'en';
 document.querySelectorAll('[data-t]').forEach(el=>el.textContent=T(...el.dataset.t.split('|')));
 write('lang',T('МН','EN'));connection(online);
 if(latest)render(latest);
}
$('lang').onclick=()=>{
 mn=!mn;try{localStorage.setItem('oyudent.lab.language',mn?'mn':'en')}catch{}
 localize();window.dispatchEvent(new Event('lab-language'));
};
async function request(path,token,body){
 const headers={};
 if(token)headers.Authorization='Bearer '+token;
 if(body)headers['Content-Type']='application/json';
 const controller=new AbortController(),id=setTimeout(()=>controller.abort(),6000);
 try{
  const response=await fetch(path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
   headers,cache:'no-store',redirect:'error',credentials:'omit',signal:controller.signal});
  const data=await response.json();
  if(!response.ok)throw Object.assign(Error(data.error||'Request failed'),{status:response.status});
  return data;
 }finally{clearTimeout(id)}
}
localize();window.Lab={$,T,write,pick,render,duration,time,connection,error,request};
if(!phone)return;
let code=location.hash.slice(1),token='',seen=null,sound=null,alive=true,pending=false,alarm=null;
history.replaceState(null,'',location.pathname);
const serviceStorage='oyudent.lab.services';
let serviceKey='',serviceIDs=new Set();
try{
 if(!code){
  token=sessionStorage.getItem('oyudent.lab.phone')||'';
  if(token)serviceIDs=new Set(JSON.parse(sessionStorage.getItem(serviceStorage)||'[]'));
 }else sessionStorage.removeItem(serviceStorage);
}catch{}
function validService(item){
 if(!item||typeof item.id!=='string'||!/^[a-f0-9]{32}$/.test(item.id)||!Number.isFinite(Date.parse(item.at)))return false;
 if(item.kind==='low_stock')return item.mode==='stock'&&[item.quantity,item.minimum].every(n=>Number.isSafeInteger(n)&&n>=0);
 const match=/^(mill|printer|furnace|other)(?:-([1-9][0-9]{0,4}))?$/.exec(item.device);
 return item.kind==='maintenance'&&!!match&&match[1]===item.type&&['file','simulation'].includes(item.mode);
}
function serviceDetail(item){
 if(item.kind==='low_stock')return '#'+item.id.slice(0,6).toUpperCase()+' · '+T(item.quantity+' usable · Minimum '+item.minimum,
  'Ашиглах нөөц '+item.quantity+' · Доод хэмжээ '+item.minimum);
 const number=item.device.split('-')[1];
 return typeName(item.type)+(number?' '+number:'')+' · '+(item.mode==='simulation'?T('Demo','Туршилт'):T('Machine','Төхөөрөмж'));
}
function renderServices(services){
 const panel=$('servicePanel');
 panel.hidden=!Array.isArray(services);
 if(panel.hidden)return;
 const active=services.filter(validService),key=JSON.stringify([mn,active]);
 if(key===serviceKey)return;
 serviceKey=key;
 const list=$('serviceList');
 list.replaceChildren();
 write('serviceCount',active.length);
 $('serviceCount').className='tag '+(active.length?'bad':'ok');
 $('serviceHint').hidden=!active.length;
 function add(parent,tag,cls='',text=''){
  const node=document.createElement(tag);node.className=cls;node.textContent=text;parent.append(node);return node;
 }
 if(!active.length)add(list,'p','clear',T('No active alerts on this phone.','Энэ утсанд идэвхтэй мэдэгдэл алга.'));
 for(const item of active){
  const row=add(list,'div','event '+item.kind),icon=add(row,'span','eventIcon');
  icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[item.kind]+'"/></svg>';
  const label=add(row,'div');
  add(label,'b','',names()[item.kind]);add(label,'small','',serviceDetail(item));
  add(row,'time','',time(item.at,true));
 }
}
function beep(){
 if(sound?.state!=='running')return;
 const wave=sound.createOscillator(),volume=sound.createGain(),t=sound.currentTime;
 wave.frequency.value=820;volume.gain.setValueAtTime(.075,t);volume.gain.exponentialRampToValueAtTime(.0001,t+.42);
 wave.connect(volume).connect(sound.destination);wave.start();wave.stop(t+.44);
}
$('sound').onclick=async()=>{
 try{
  sound??=new (window.AudioContext||window.webkitAudioContext)();await sound.resume();
  beep();write('sound',T('Sound enabled · Test again','Дуу асаалттай · Шалгах'));
 }catch{write('sound',T('Sound unavailable','Дуу тоглуулах боломжгүй'))}
};
const queued=[];
function updateServices(items){
 if(!Array.isArray(items))return [];
 const active=new Map(items.filter(validService).map(e=>[e.id,e]));
 const fresh=[...active.values()].filter(e=>!serviceIDs.has(e.id));
 if(fresh.length||serviceIDs.size!==active.size){
  serviceIDs=new Set(active.keys());
  try{sessionStorage.setItem(serviceStorage,JSON.stringify([...serviceIDs]))}catch{}
 }
 // Keep quantities current and remove alerts once a service is recorded or stock recovers.
 const update=event=>['maintenance','low_stock'].includes(event?.kind)?active.get(event.id):event;
 for(let i=queued.length-1;i>=0;i--){
  const current=update(queued[i]);
  if(current)queued[i]=current;else queued.splice(i,1);
 }
 if(alarm){
  alarm=update(alarm)||queued.shift()||null;
  $('alarm').hidden=!alarm;
  showAlarm();
 }
 return fresh;
}
function showAlarm(){
 if(!alarm)return;
 $('alarm').hidden=false;$('alarm').className=alarm.kind;
 write('alertTitle',names()[alarm.kind]);
 const detail=['maintenance','low_stock'].includes(alarm.kind)?serviceDetail(alarm):deviceName(alarm)+' · '+alarm.runId;
 write('alertDetail',detail+' · '+time(alarm.at));
 write('dismiss',queued.length?T('Next alert','Дараагийн мэдэгдэл')+' ('+queued.length+')':T('Dismiss','Хаах'));
}
window.addEventListener('lab-language',showAlarm);
$('dismiss').onclick=()=>{alarm=queued.shift()||null;$('alarm').hidden=!alarm;showAlarm()};
async function poll(){
 if(!alive||pending)return;pending=true;
 try{
  if(code){
   const paired=await request('/api/pair','',{code});
   token=paired.token;code='';
   try{sessionStorage.setItem('oyudent.lab.phone',token)}catch{}
  }
  if(!token)throw Object.assign(Error(),{status:401});
  const s=await request('/api/phone',token);connection(true);error('');render(s);
  const events=seen===null?[]:s.events.filter(e=>e.id>seen).reverse();
  seen=s.events[0]?.id||0;
  const fresh=updateServices(s.serviceAlerts);
  if(events.length||fresh.length){
   // Machine events are transient. Keep them ahead of services, which remain in the active list.
   if(events.length&&['maintenance','low_stock'].includes(alarm?.kind)){queued.unshift(alarm);alarm=null}
   const firstService=queued.findIndex(item=>['maintenance','low_stock'].includes(item.kind));
   queued.splice(firstService<0?queued.length:firstService,0,...events);
   queued.push(...fresh.slice(0,60));
   if(queued.length>60)queued.length=60;
   alarm??=queued.shift();showAlarm();
   try{beep();navigator.vibrate?.([220,90,220])}catch{ /* visual alert remains available */ }
   $('alarm').scrollIntoView({block:'center'});
  }
 }catch(e){
  connection(false);
  if(e.status&&e.status<500){
   alive=false;$('board').hidden=true;token='';latest=null;alarm=null;queued.length=0;
   try{sessionStorage.removeItem('oyudent.lab.phone');sessionStorage.removeItem(serviceStorage)}catch{}
   error(T('Pairing unavailable. Scan a new QR code from the lab dashboard.','Холболт идэвхгүй байна. Лабораторийн шинэ QR кодыг уншуулна уу.'));
  }else error(T('Connection lost. Retrying on the same Wi-Fi…','Холболт тасарлаа. Дахин холбож байна…'));
 }finally{pending=false}
}
setInterval(poll,2000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});poll();
})();
