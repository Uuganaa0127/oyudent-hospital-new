'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const S=require('./schedule.js'),Scene=require('./scene.js'),R=require('./renderer.js');
test('3D picking follows the dental chairs at different angles, sizes and zoom levels',()=>{
 const data=Scene.clinic();
 assert.equal(data.length%18,0);assert.ok(data.every(Number.isFinite));
 for(const [w,h] of [[750,530],[350,238],[1140,600]])for(const a of [0,.365,-.95,Math.PI,5.8]){
  const camera=R.camera(w,h,a,.813);
  for(const r of Scene.rooms){
   const [x,y]=camera.project(r.x,1,r.z);
   assert.equal(Scene.hit(data,camera,x,y),r.id);
   const zoom=R.camera(w,h,a,Math.PI/2,1.9,r.x,r.z);
   assert.equal(Scene.hit(data,zoom,w/2,h/2),r.id);
  }
  assert.equal(Scene.hit(data,camera,-1,-1),null);
 }
});
test('fallback draws opaque seats, a transparent surround, and a visibly different floor plan',()=>{
 const data=Scene.clinic(),angled=R.raster(data,R.camera(400,308,.365,.813));
 assert.equal(angled[3],0);
 const area=angled.filter((n,i)=>i%4===3&&n>0).length;
 assert.ok(area>32000&&area<120000);
 const plan=R.raster(data,R.camera(400,308,0,Math.PI/2));
 assert.notDeepEqual(angled,plan);
});
const storeName='oyudent.chairs.demo.v1';
function ui(store=new Map(),desk=false){
 const nodes={},listeners={},appListeners={},html=read('index.html');
 class Element{
  constructor(){this.dataset={};this.style={setProperty(){}};this.children=[];this.open=false;this.validity={valid:true}}
  setAttribute(k,v){this[k]=String(v)}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  focus(){}
  querySelector(){return {focus(){}}}
  querySelectorAll(){return []}
  showModal(){this.open=true}
  close(){this.open=false}
 }
 for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes[id]=new Element();
 const document={body:new Element(),documentElement:{},getElementById:id=>nodes[id],createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener:(k,fn)=>{
  const prev=listeners[k]; listeners[k]=prev?e=>{prev(e);fn(e)}:fn;
 }};
 const window={ChairSchedule:S,ChairScene:{...Scene,mount:()=>({select(){},control(){}})},addEventListener:(k,fn)=>appListeners[k]=fn};
 const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 const navigator={locks:{request:async(k,run)=>run()}};
 const messages=[];
 if(desk){
  window.chrome={webview:{addEventListener:(k,fn)=>appListeners[k]=fn,postMessage:m=>messages.push(m)}};
  vm.runInNewContext(read('secretary.js'),{window});
  vm.runInNewContext(read('desk.js'),{window,document,localStorage,setInterval(){}});
 }
 vm.runInNewContext(read('ui.js'),{window,document,navigator,localStorage,console,setTimeout(){},clearTimeout(){}});
 const click=async(action,fields={})=>{
  const target={dataset:{action,...fields},closest(){return this}};
  listeners.click({target});await new Promise(done=>setImmediate(done));
 };
 const change=(id,value)=>{nodes[id].value=value;nodes[id].onchange({target:nodes[id]})};
 return {nodes,click,change,document,messages,message:appListeners.message,storage:appListeners.storage,records:()=>JSON.parse(store.get(storeName)||'[]')};
}
test('secretary search to booking requires review and explicit confirmation',async()=>{
 const db=new Map(),f=ui(db,true);
 assert.equal(f.nodes.days.children.length,7);
 await f.click('assistant');
 assert.equal(f.nodes.secretaryPane.open,true);
 f.nodes.prompt.value='Earliest cleaning tomorrow morning';
 f.nodes.promptForm.onsubmit({preventDefault(){}});
 const reply=f.nodes.chatLog.children.at(-1).children[1];
 assert.ok(reply.children.length>0);
 reply.children[0].onclick();
 assert.equal(f.nodes.secretaryPane.open,false);
 assert.match(f.nodes.dialog.innerHTML,/Review booking/);
 assert.equal(f.records().length,0);
 await f.click('confirm');
 assert.equal(f.records().length,1);
 const g=ui(db,true);await g.click('language');await g.click('assistant');
 g.nodes.questions.children[2].onclick();
 const show=g.nodes.chatLog.children.at(-1).children[1].children[0];
 show.onclick();
 assert.ok(g.nodes.dialog.innerHTML.includes(f.records()[0].id));
});
test('theme persists, day strip changes date, machine status only displays validated readings',async()=>{
 const db=new Map(),f=ui(db,true);
 assert.deepEqual(f.messages,['equipment:status']);
 f.message({data:{kind:'equipment',status:'running',progress:37,mode:'simulation'}});
 assert.equal(f.nodes.labStatus.textContent,'Demo · Running 37%');
 assert.equal(f.nodes.labProgress.style.width,'37%');
 f.message({data:{kind:'equipment',status:'unrecognized'}});
 assert.equal(f.nodes.labStatus.textContent,'Demo · Running 37%');
 await f.click('equipment');assert.deepEqual(f.messages,['equipment:status','equipment:open']);
 const today=f.nodes.day.value;
 f.nodes.days.children[2].onclick();
 assert.notEqual(f.nodes.day.value,today);
 await f.click('theme');
 assert.equal(ui(db,true).document.body.dataset.theme,'dark');
});
test('complete visit review, booking, restart, reschedule, usage, cancellation and language change',async()=>{
 const store=new Map(),f=ui(store);
 assert.equal(f.nodes.freeCount.textContent,'3/4 free');
 assert.equal(f.nodes.times.children.length,17);
 await f.click('review');assert.match(f.nodes.dialog.innerHTML,/Review booking/);
 assert.equal(f.records().length,0);
 await f.click('confirm');
 assert.match(f.nodes.dialog.innerHTML,/Booking confirmed/);
 const [saved]=f.records();
 assert.equal(saved.room,'A');assert.equal(saved.end,630);
 assert.equal(f.nodes.freeCount.textContent,'2/4 free');
 const g=ui(store);assert.equal(g.nodes.total.textContent,1);
 await g.click('bookings');assert.ok(g.nodes.dialog.innerHTML.includes(saved.id));
 await g.click('change',{id:saved.id});await g.click('',{start:'960'});
 await g.click('review');assert.equal(g.records()[0].start,600);
 await g.click('confirm');assert.equal(g.records()[0].start,960);assert.equal(g.records()[0].id,saved.id);
 await g.click('usage');assert.match(g.nodes.dialog.innerHTML,/My visits 30 min/);
 await g.click('bookings');await g.click('cancel',{id:saved.id});assert.equal(g.records().length,1);
 await g.click('remove');assert.deepEqual(g.records(),[]);
 await g.click('language');assert.equal(g.nodes.headline.textContent,'Цаг захиалах');
 assert.equal(ui(store).nodes.headline.textContent,'Цаг захиалах');
});
test('busy chair, locked dentist, lunch and next-day alternatives',async()=>{
 const f=ui();
 await f.click('',{room:'B'});assert.match(f.nodes.reason.textContent,/chair is booked/);
 f.change('doctor','bold');await f.click('',{room:'C'});assert.match(f.nodes.reason.textContent,/dentist is booked/);
 await f.click('resetDoctor');assert.equal(f.nodes.doctor.value,'saraa');
 await f.click('',{start:'780'});assert.match(f.nodes.reason.textContent,/lunch/);
 await f.click('',{start:'1020'});f.change('service','implant');
 assert.match(f.nodes.reason.textContent,/earlier time/);
 const old=f.nodes.day.value;
 await f.click('review');assert.match(f.nodes.dialog.innerHTML,/Available visits/);
 await f.click('option',{pos:'0'});assert.notEqual(f.nodes.day.value,old);
 await f.click('confirm');assert.equal(f.records()[0].service,'implant');
});
test('a second window cannot confirm a stale booking, and corrupt storage is preserved',async()=>{
 const db=new Map(),first=ui(db),other=ui(db);
 await first.click('review');await other.click('review');await first.click('confirm');await other.click('confirm');
 assert.match(other.nodes.dialog.innerHTML,/Booking unchanged/);assert.equal(other.records().length,1);
 db.set(storeName,'{broken');const corrupt=ui(db);
 assert.equal(corrupt.nodes.review.disabled,true);assert.equal(corrupt.nodes.storageNote.hidden,false);
 assert.equal(db.get(storeName),'{broken');
});
