'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../web/hub/equipment.js'),'utf8');
const now='2027-01-01T11:20:00Z', devices=['mill','printer','furnace'];
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function sample(role){
 const s={admin:role==='admin',operate:['admin','lab'].includes(role),now,totals:{complete:2,fault:1},
  devices:devices.map(id=>({id,status:'idle',progress:0,remaining:45,updatedAt:now,runId:'',
   machine:{name:'Unit '+id,type:id,mode:'simulation',duration:45}})),
  events:devices.map((device,id)=>({id,device,at:now,mode:'simulation',kind:id===2?'fault':'complete',runId:device+'-only'}))};
 if(s.admin){
  s.phone={active:false,paired:false,addresses:['192.168.1.12'],url:''};
  s.telegram={status:'off',code:'',link:''};
 }
 return s;
}
// Mount the real controller in a DOM fixture, with isolated listeners and an
// asynchronous clinic API. No computer, Telegram bot or machine is contacted.
function harness(role,focus,mn=false){
 let state=sample(role),nextGet=null,view;
 const nodes={},posts=[],qr=[],listeners=new Map(),timers=new Set(),errors=[];
 class Node{
  constructor(){this.value='';this.dataset={};this.style={};this.textContent='';this.isConnected=true}
  set innerHTML(html){
   this.html=html;
   for(const m of html.matchAll(/ id="eq-([^"]+)"([^>]*)>/g)){
    const el=nodes[m[1]]=new Node();el.hidden=m[2].includes(' hidden');
   }
  }
  querySelector(id){return nodes[id.slice(4)]||null}
  setAttribute(k,v){this[k]=String(v)}
  removeAttribute(k){delete this[k]}
  replaceChildren(child){this.child=child}
  focus(){}
  remove(){this.isConnected=false}
 }
 const document={createElement:()=>new Node(),addEventListener:(k,f)=>listeners.set(k,f),
  removeEventListener:(k,f)=>{if(listeners.get(k)===f)listeners.delete(k)}};
 const window={labPairQR:(url,element,kind)=>{qr.push({url,kind});return true}};
 vm.runInNewContext(source,{document,window,setInterval:f=>{timers.add(f);return f},clearInterval:f=>timers.delete(f)});
 const ctx={role,mn,T:(en,mo)=>mn?mo:en,E:s=>String(s).replaceAll('<','&lt;'),equipmentFocus:focus,
  error:e=>errors.push(e),notice:()=>{},equipmentRequest:async body=>{
   if(body)posts.push({...body});
   else if(nextGet){const wait=nextGet;nextGet=null;return wait}
   return structuredClone(state);
  }};
 const api=window.OyudentEquipment;
 const mount=()=>api.mount(ctx,{replaceChildren:n=>{view=n}});
 return {state,nodes,posts,qr,errors,ctx,mount,unmount:api.unmount,get view(){return view},
  counts:()=>[timers.size,listeners.size],poll:()=>[...timers][0](),
  delay:()=>{let resolve;nextGet=new Promise(r=>{resolve=r});return resolve},
  action:a=>nodes.actions.onclick({target:{closest:()=>({dataset:{eqAction:a}})}})};
}

test('home selection, per-machine event history and simulation commands',async()=>{
 const h=harness('admin','printer'),n=h.nodes;await h.mount();
 assert.equal(n.name.textContent,'Unit printer');
 assert.equal(n['tile-printer']['aria-pressed'],'true');
 assert.match(n.events.html,/printer-only/);assert.doesNotMatch(n.events.html,/mill-only/);
 h.state.devices[1].status='running';h.state.devices[1].progress=35;
 h.action('start');await flush();
 assert.deepEqual(h.posts,[{action:'start',device:'printer'}]);
 assert.equal(n.percent.textContent,'35%');assert.match(n.actions.html,/pause/);
 n['tile-furnace'].onclick();assert.equal(n.name.textContent,'Unit furnace');
 assert.match(n.events.html,/furnace-only/);assert.doesNotMatch(n.events.html,/printer-only/);
 h.state.devices[2].machine.mode='file';h.state.devices[2].status='offline';await h.poll();
 assert.equal(n.percent.textContent,'—');assert.equal(n.actions.hidden,true);
 h.action('start');assert.equal(h.posts.length,1);h.unmount();
});
test('Only admin and lab mount equipment or start requests and timers',async()=>{
 for(const role of ['doctor','reception','stock','billing','patient','unknown']){
  const h=harness(role,'mill');
  let calls=0;
  h.ctx.equipmentRequest=async()=>{calls++;return sample('admin')};
  await h.mount();
  assert.equal(h.view,undefined);
  assert.equal(calls,0);
  assert.deepEqual(h.counts(),[0,0]);
 }
});
test('lab cannot configure or pair, server downgrade closes settings',async()=>{
 {
  const h=harness('lab','mill',true);await h.mount();
  assert.equal(h.nodes.settings,undefined);assert.equal(h.nodes.token,undefined);
  assert.equal(h.nodes.phase.textContent,'Бэлэн');
  h.action('start');await flush();assert.equal(h.posts.length,1);
  h.state.devices[0].machine.mode='file';h.state.devices[0].detail='Private host path';await h.poll();
  assert.doesNotMatch(h.nodes.detail.textContent,/Private/);h.unmount();
 }
 const h=harness('admin');await h.mount();
 h.state.admin=false;h.state.operate=false;await h.poll();
 assert.doesNotMatch(h.nodes.board.html,/id="eq-token"|eq-settings/);h.unmount();
});
test('polling preserves unsaved configuration, selected device and token, both QR channels work',async()=>{
 const h=harness('admin','furnace'),n=h.nodes;await h.mount();
 n.settings.onclick();n.machineName.value='Edited';n.source.value='file';n.source.onchange();
 n.path.value='C:\\Lab\\example.json';n.telegramTab.onclick();n.token.value='example-test-only';
 await h.poll();n['tile-mill'].onclick();
 assert.equal(n.token.value,'example-test-only');assert.equal(n.machineName.value,'Edited');
 n.config.onsubmit({preventDefault(){}});await flush();
 assert.deepEqual(h.posts[0],{device:'furnace',action:'configure',type:'furnace',name:'Edited',mode:'file',path:'C:\\Lab\\example.json',duration:45});
 n.bot.onsubmit({preventDefault(){}});await flush();assert.equal(n.token.value,'');
 assert.deepEqual(h.posts[1],{action:'telegramPair',token:'example-test-only'});
 Object.assign(h.state.telegram,{status:'waiting',link:'https://t.me/exampleBot?start=aaaaaaaaaaaaaaaa',code:'aaaaaaaaaaaaaaaa'});
 Object.assign(h.state.phone,{active:true,url:'http://192.168.1.12:8797/phone#abcdefghijklmnop',expiresAt:'2027-01-01T11:25:00Z'});
 await h.poll();await h.poll();
 assert.deepEqual(h.qr.map(q=>q.kind),['wifi','telegram']);
 assert.equal(n.botCode.textContent,'/start aaaaaaaaaaaaaaaa');assert.match(n.expiry.textContent,/05:00/);
 n.wifiTab.onclick();n.disconnect.onclick();await flush();n.revokeBot.onclick();await flush();
 assert.deepEqual(h.posts.slice(-2),[{action:'revoke'},{action:'telegramRevoke'}]);h.unmount();
});
test('ignore stale reads after writes and release timers and secrets on unmount',async()=>{
 const h=harness('admin');await h.mount();const resolve=h.delay(),poll=h.poll();
 h.state.devices[0].status='running';h.action('start');await flush();
 resolve(sample('admin'));await poll;assert.equal(h.nodes.phase.textContent,'Running');
 const again=h.delay(),later=h.poll();h.nodes.token.value='unsent';h.unmount();
 again(sample('admin'));await later;
 assert.deepEqual(h.counts(),[0,0]);assert.equal(h.nodes.token.value,'');assert.equal(h.view.isConnected,false);
 assert.equal(h.nodes.phase.textContent,'Running');
});
test('keep input as text and clear the page on access loss',async()=>{
 const h=harness('admin');h.state.devices[0].machine.name='<svg onload=alert()>';
 h.state.events[0].runId='<img src=x>';await h.mount();
 assert.equal(h.nodes.name.textContent,'<svg onload=alert()>');assert.doesNotMatch(h.nodes.events.html,/<img/);
 h.ctx.equipmentRequest=async()=>{throw Object.assign(Error('Session expired'),{status:401})};
 await h.poll();assert.equal(h.errors[0].status,401);assert.deepEqual(h.counts(),[0,0]);assert.equal(h.view.isConnected,false);
});

test('administrators add a separate file source and land on the new equipment with independent controls',async()=>{
 const h=harness('admin'),n=h.nodes;
 const fields={};let send;
 h.ctx.modal=(title,content,ok,submit)=>{
  assert.equal(title,'Add equipment');
  assert.equal(title,ok);
  assert.match(content,/Other equipment/);
  assert.match(content,/docs\/machine-example.json/);
  send=submit;
  return {open:true,querySelector:key=>fields[key]??={},close(){this.open=false}};
 };
 await h.mount();
 n.add.onclick();
 fields['[name=mode]'].value='file';fields['[name=mode]'].onchange();
 assert.equal(fields['[name=path]'].disabled,false);
 assert.equal(fields['[name=duration]'].disabled,true);
 const form={name:'Scanner bench',type:'other',mode:'file',path:'C:\\Lab\\scanner.json'};
 await assert.rejects(send({...form,name:' unit MILL '}),/unique/);
 assert.equal(h.posts.length,0);
 h.state.addedDevice='other-1';
 h.state.devices.push({...h.state.devices[0],id:'other-1',machine:{...form,duration:45}});
 await send(form);
 assert.deepEqual(h.posts[0],{action:'add',...form,duration:45});
 assert.equal(n.name.textContent,'Scanner bench');
 assert.equal(n['tile-other-1']['aria-pressed'],'true');
 assert.equal(n.hero.dataset.machine,'other');
 assert.equal(n.actions.hidden,true);
 n.settings.onclick();n.machineName.value='Scanner bench 02';
 n.config.onsubmit({preventDefault(){}});await flush();
 assert.deepEqual(h.posts[1],{action:'configure',...form,duration:45,device:'other-1',name:'Scanner bench 02'});
 h.unmount();
});

test('dynamic roster refresh preserves selected custom device, edits and pending phone credentials',async()=>{
 const h=harness('admin','mill-2'),n=h.nodes;
 h.state.devices.push({...h.state.devices[0],id:'mill-2',machine:{...h.state.devices[0].machine,name:'Second mill'}});
 await h.mount();
 assert.equal(n.name.textContent,'Second mill');
 n.settings.onclick();n.machineName.value='New name';
 n.telegramTab.onclick();n.token.value='unsubmitted';
 h.state.devices.push({...h.state.devices[1],id:'printer-2'});
 await h.poll();
 assert.equal(n.machineName.value,'New name');
 assert.equal(n.token.value,'unsubmitted');
 assert.equal(n['tile-mill-2']['aria-pressed'],'true');
 assert.equal(n['tile-printer-2'].disabled,true);
 n.cancel.onclick();n['tile-printer-2'].onclick();
 assert.equal(n.hero.dataset.machine,'printer');
 h.action('start');await flush();
 assert.deepEqual(h.posts,[{action:'start',device:'printer-2'}]);
 h.unmount();
});

test('phone service preferences show active counts, toggle independently and require admin',async()=>{
 const h=harness('admin'),n=h.nodes;
 h.state.servicePrefs={maintenance:true,stock:true};
 h.state.serviceAlerts=[{kind:'maintenance'},{kind:'low_stock'},{kind:'low_stock'}];
 await h.mount();
 assert.match(n['preview-maintenance'].textContent,/· 1$/);
 assert.match(n['preview-stock'].textContent,/· 2$/);
 assert.match(n.serviceGuide.textContent,/Pair below/);
 h.state.servicePrefs={maintenance:false,stock:true};
 h.state.telegram.status='active';
 n['pref-maintenance'].onclick();await flush();
 assert.equal(n['pref-maintenance']['aria-checked'],'false');
 assert.equal(n['preview-maintenance'].textContent,'Off');
 assert.match(n.serviceGuide.textContent,/Telegram/);
 n['pref-stock'].onclick();await flush();
 assert.deepEqual(h.posts,[{action:'servicePrefs',maintenance:false,stock:true},{action:'servicePrefs',maintenance:false,stock:false}]);
 h.unmount();
 for(const role of ['lab','doctor']){
  const other=harness(role);await other.mount();
  assert.equal(other.nodes.add,undefined);
  assert.equal(other.nodes['pref-maintenance'],undefined);
  assert.equal(other.nodes['pref-stock'],undefined);
  other.unmount();
 }
});
