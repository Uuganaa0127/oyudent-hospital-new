'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {matrix}=require('./qr.js');
const read=p=>readFileSync(require.resolve('./'+p),'utf8');

test('pairing QR handles both supported sizes and only a local single-use URL',()=>{
 const good='http://192.168.100.140:59222/phone#abcdefghijklmnopqrstuv';
 for(const [link,side] of [[good,33],['http://10.0.0.1:1234/phone#abcdefghijklmnopqrstuv',29]]){
  const m=matrix(link);assert.equal(m.length,side);
  assert.ok(m.every(r=>r.length===side&&r.every(bit=>typeof bit==='boolean')));
 }
 for(const invalid of [good.replace('192.168','100.100'),good.replace('/phone','/admin'),good.replace('#','?'),good.split('#')[0]])
  assert.equal(matrix(invalid),null);
});

function runClient(phone,{initial={},storage=new Map(),reload=false}={}){
 const nodes={},requests=[],timers=[],vibrations=[];
 class Element{
  constructor(){this.dataset={};this.style={};this.children=[];this.classList={contains:cls=>cls==='phone'&&phone,toggle(){}}}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=els}
  setAttribute(k,v){this[k]=v}
  removeAttribute(k){delete this[k]}
  scrollIntoView(){}
 }
 for(const m of read(phone?'phone.html':'dashboard.html').matchAll(/ id="([^"]+)"/g))nodes[m[1]]=new Element();
 const document={body:new Element(),documentElement:{},getElementById:id=>nodes[id],
  createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener(){}};
 const s={status:'idle',machine:{type:'mill',name:'Mill 1',mode:'simulation',duration:45},
  progress:0,events:[],phone:{addresses:[],active:false,paired:false,url:''},...initial};
 const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 let revoked=false;
 const fetch=async(url,opts)=>{
  requests.push([url,opts]);
  const code=url==='/api/pair';
  const data=revoked?{error:'revoked'}:code?{token:'test-session'}:JSON.parse(JSON.stringify(s));
  return {ok:!revoked,status:revoked?401:200,json:async()=>data};
 };
 const handlers={};
 const context=vm.createContext({Event,window:{
  addEventListener:(key,fn)=>(handlers[key]??=[]).push(fn),
  dispatchEvent:e=>(handlers[e.type]||[]).forEach(fn=>fn()),
  oyudentQR:(url,el,channel)=>!!matrix(url,channel)
 },document,location:{hash:reload?'':'#sample-code',pathname:'/phone'},
  history:{replaceState(){}},localStorage:sessionStorage,sessionStorage,fetch,AbortController,clearTimeout,setTimeout,
  navigator:{vibrate:v=>vibrations.push(v)},setInterval:fn=>timers.push(fn)});
 vm.runInContext(read('phone.js'),context);
 if(!phone)vm.runInContext(read('dashboard.js'),context);
 return {nodes,s,requests,storage,vibrations,poll:()=>timers[0](),revoke(){revoked=true}};
}
const next=()=>new Promise(done=>setImmediate(done));

test('phone pairs once, alerts on a new event, deduplicates and forgets revoked sessions',async()=>{
 const f=runClient(true);await next();
 assert.deepEqual(f.requests.map(([p])=>p),['/api/pair','/api/phone']);
 assert.equal(f.requests[1][1].headers.Authorization,'Bearer test-session');
 assert.equal(f.vibrations.length,0);
 f.s.status='complete';f.s.progress=100;
 f.s.events.unshift({id:1,kind:'complete',mode:'simulation',runId:'M1',at:new Date().toISOString()});
 await f.poll();await f.poll();
 assert.equal(f.nodes.alertTitle.textContent,'Cycle complete');
 assert.equal(f.nodes.alarm.hidden,false);assert.equal(f.vibrations.length,1);
 f.nodes.dismiss.onclick();await f.poll();assert.equal(f.nodes.alarm.hidden,true);
 f.s.events.unshift({...f.s.events[0],id:2,kind:'fault',runId:'M2'});await f.poll();
 assert.equal(f.nodes.alertTitle.textContent,'Fault detected');assert.equal(f.vibrations.length,2);
 f.revoke();await f.poll();assert.equal(f.nodes.board.hidden,true);
 assert.equal(f.storage.has('oyudent.lab.phone'),false);
 const count=f.requests.length;await f.poll();assert.equal(f.requests.length,count);
});

test('the selected machine controls progress and actions',async()=>{
 const f=runClient(false);await next();
 const {nodes:n,s}=f;
 s.devices=['mill','printer','furnace'].map((id,i)=>({id,machine:{...s.machine,name:id,type:id},
  status:i===1?'running':'idle',progress:i===1?47:0}));
 await f.poll();assert.equal(n.machines.children.length,3);
 n.machines.children[1].onclick();assert.equal(n.name.textContent,'printer');
 assert.equal(n.percent.textContent,'47%');assert.equal(n.buttons.children[0].textContent,'Pause');
 await n.buttons.children[0].onclick();
 assert.deepEqual(JSON.parse(f.requests.at(-1)[1].body),{device:'printer',action:'pause'});
 n.machines.children[2].onclick();await n.buttons.children[0].onclick();
 assert.deepEqual(JSON.parse(f.requests.at(-1)[1].body),{device:'furnace',action:'start'});
});
test('phone queues simultaneous alerts from different machines',async()=>{
 const f=runClient(true);await next();
 const base={kind:'complete',at:new Date().toISOString(),runId:'M1',mode:'simulation'};
 f.s.events=[{...base,id:2,name:'Kiln',kind:'fault'},{...base,id:1,name:'Printer'}];
 await f.poll();await f.poll();
 assert.match(f.nodes.alertDetail.textContent,/Printer/);
 f.nodes.dismiss.onclick();assert.match(f.nodes.alertDetail.textContent,/Kiln/);
 assert.equal(f.nodes.alertTitle.textContent,'Fault detected');
 f.nodes.dismiss.onclick();assert.equal(f.nodes.alarm.hidden,true);
 assert.equal(f.vibrations.length,1);
});
const care={id:'01'.repeat(16),kind:'maintenance',device:'mill-2',type:'mill',mode:'simulation',
 at:'2027-01-01T10:17:00Z',title:'private_plan',name:'private_name'};
const low={id:'abcdef'+'22'.repeat(13),kind:'low_stock',mode:'stock',quantity:2,minimum:5,
 at:'2027-01-01T10:17:00Z',material:'private_material'};
test('active phone alerts appear at enrollment, update in place, recover and re-arm across reloads',async()=>{
 const initial={serviceAlerts:[care,low]};
 const f=runClient(true,{initial});await next();
 assert.equal(f.nodes.serviceList.children.length,2);
 assert.equal(f.vibrations.length,1);
 assert.equal(f.nodes.alertTitle.textContent,'Maintenance due');
 assert.match(f.nodes.alertDetail.textContent,/Milling machine 2 · Demo/);
 assert.doesNotMatch(JSON.stringify(f.nodes.serviceList),/private_/);
 f.s.serviceAlerts=[{...low,quantity:1}];
 await f.poll();await f.poll();
 assert.equal(f.vibrations.length,1);
 assert.equal(f.nodes.alertTitle.textContent,'Low stock');
 assert.match(f.nodes.alertDetail.textContent,/#ABCDEF · 1 usable · Minimum 5/);
 f.nodes.dismiss.onclick();await f.poll();
 assert.equal(f.nodes.alarm.hidden,true);
 assert.equal(f.nodes.serviceList.children.length,1);
 const g=runClient(true,{initial:{serviceAlerts:[low]},storage:f.storage,reload:true});await next();
 assert.equal(g.requests[0][0],'/api/phone');
 assert.equal(g.vibrations.length,0);
 g.s.serviceAlerts=[];await g.poll();
 assert.equal(g.nodes.serviceCount.textContent,0);
 assert.match(g.nodes.serviceList.children[0].textContent,/No active alerts/);
 g.s.serviceAlerts=[{...low,id:'fe'.repeat(16)}];await g.poll();
 assert.equal(g.vibrations.length,1);
 assert.match(g.nodes.alertDetail.textContent,/#FEFEFE/);
 g.nodes.lang.onclick();
 assert.equal(g.nodes.alertTitle.textContent,'Нөөц багаслаа');
 g.revoke();await g.poll();g.nodes.lang.onclick();
 assert.equal(g.nodes.board.hidden,true);
 assert.equal(g.storage.has('oyudent.lab.services'),false);
});
test('phone can show new machines and queues valid services alongside cycle alerts',async()=>{
 const f=runClient(true);await next();
 const s=f.s;
 s.devices=[{id:'other-1',status:'idle',progress:0,machine:{...s.machine,type:'other',name:'Unit 1'}}];
 s.events=[{id:1,kind:'complete',device:'other-1',type:'other',mode:'simulation',at:care.at,runId:'T1'}];
 s.serviceAlerts=[{...low,quantity:'private_text'},{...care,device:'private_device'},low];
 await f.poll();
 assert.equal(f.nodes.serviceList.children.length,1);
 assert.equal(f.nodes.alertTitle.textContent,'Cycle complete');
 f.nodes.dismiss.onclick();
 assert.equal(f.nodes.alertTitle.textContent,'Low stock');
 f.nodes.machines.children[0].onclick();
 assert.equal(f.nodes.name.textContent,'Unit 1');
 assert.match(f.nodes.mode.textContent,/Equipment/);
 assert.equal(f.vibrations.length,1);
 s.serviceAlerts=[];await f.poll();
 assert.equal(f.nodes.alarm.hidden,true);
});
test('Telegram QR is isolated from LAN pairing, token is cleared and revoke is explicit',async()=>{
 const link='https://t.me/lab_demo_bot?start=abcdefghijklmnopqrstuv';
 assert.equal(matrix(link),null);assert.ok(matrix(link,'telegram'));
 assert.equal(matrix(link.replace('t.me','example.org'),'telegram'),null);
 const f=runClient(false);await next();const n=f.nodes;
 assert.equal(f.requests.length,1);
 n.telegramTab.onclick();assert.equal(n.telegram.hidden,false);
 n.botToken.value='fake-token';n.bot.onsubmit({preventDefault(){}});await next();
 assert.equal(n.botToken.value,'');
 assert.deepEqual(JSON.parse(f.requests.at(-1)[1].body),{action:'telegramPair',token:'fake-token'});
 assert.ok(![...f.storage.values()].includes('fake-token'));
 f.s.telegram={status:'waiting',link,code:'abcdefghijklmnopqrstuv'};await f.poll();
 assert.equal(n.botPair.hidden,false);assert.equal(n.botCode.textContent,'/start abcdefghijklmnopqrstuv');
 f.s.telegram={status:'active'};await f.poll();
 assert.equal(n.botPair.hidden,true);assert.equal(n.botCode.textContent,'');
 await n.botStop.onclick();assert.equal(JSON.parse(f.requests.at(-1)[1].body).action,'telegramRevoke');
});
test('desktop controls are simulation-only and file mode has no machine actions',async()=>{
 const f=runClient(false);await next();
 assert.equal(f.requests[0][0],'/api/state');
 assert.equal(f.nodes.buttons.children[0].textContent,'Start demo cycle');
 f.s.status='running';f.s.progress=37;f.s.remaining=28;
 await f.nodes.buttons.children[0].onclick();
 assert.deepEqual(JSON.parse(f.requests[1][1].body),{action:'start'});
 assert.equal(f.nodes.percent.textContent,'37%');
 assert.equal(f.nodes.remaining.textContent,'00:28 remaining');
 f.s.machine.mode='file';f.s.status='offline';await f.poll();
 assert.equal(f.nodes.controls.hidden,true);
 assert.equal(f.nodes.buttons.children.length,0);
 assert.equal(f.nodes.percent.textContent,'—');
});
