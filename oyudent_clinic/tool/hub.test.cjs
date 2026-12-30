'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const M=require('../web/hub/model.js');
const read=name=>fs.readFileSync(path.join(__dirname,'../web/hub',name+'.js'),'utf8');
const instant=new Date(2026,11,30,9);
test('Clinic v4 uses the Flutter demo key and survives one or two JSON encodings',()=>{
 const c=M.seed(true,instant);
 assert.equal(M.key,'oyudent.clinic.demo.v1');
 assert.equal(M.chart(c.patients[0].id),'PT-0001');
 assert.equal(M.decode(M.encode(c)).doctors.length,3);
 assert.deepEqual(M.decode(JSON.stringify(c)),c);
 assert.equal(Matches(c,'PT-0002'),2);assert.equal(Matches(c,'0000-0005'),5);
 assert.equal(Matches(c,' BILgUUN '),2);
 assert.throws(()=>M.decode('{"version":5}'));
 assert.deepEqual(M.seed(false).patients,[]);
 function Matches(c,k){return c.patients.find(p=>M.matches(p,k)).id}
});
test('half-open bookings, cancelled slots, one active chair, no change to input snapshot',()=>{
 const c=M.seed(true,instant),base=c.visits[0],r={...base,id:7,stage:'booked',start:'2026-12-30T09:29:00'};
 assert.throws(()=>M.apply(c,{visits:[r]},'admin'),/already/);
 assert.throws(()=>M.apply(c,{visits:[{...r,patient:2}]},'reception'),/already/);
 assert.throws(()=>M.apply(c,{visits:[{...r,dentist:'another'}]},'reception'),/already/);
 assert.equal(M.collision(r,[{...base,stage:'cancelled'}]),false);
 r.start='2026-12-30T09:30:00';
 assert.equal(M.apply(c,{visits:[r]},'admin').visits.length,7);
 assert.equal(c.visits.length,6);
 assert.throws(()=>M.apply(c,{visits:[r]},'doctor','d1'));
 const active={...r,stage:'arrived',startedAt:r.start};
 const a=M.apply(c,{visits:[active]},'admin');
 assert.throws(()=>M.apply(a,{visits:[{...base,stage:'arrived',startedAt:base.start}]},'admin'),/current/);
});
test('one save can link a tooth to a visit, signed notes stay locked and restricted tabs cannot edit',()=>{
 const c=M.seed(true,instant),v=c.visits[1];
 const d=M.apply(c,{visits:[{...v,examined:[44]}],entries:[{id:1,visitId:v.id,tooth:44}],history:[{id:1,patient:2,text:'Synthetic'}]},'doctor',v.dentist);
 assert.equal(d.entries[0].tooth,d.visits[1].examined[0]);
 assert.equal(c.entries.length,0);
 assert.throws(()=>M.apply(d,{history:[{id:1,text:'edited'}]},'admin'),/locked/);
 for(const role of ['billing','reception','lab','stock','patient'])assert.throws(()=>M.apply(c,{history:[{id:2}]},role),/Access/);
});
test('studio handoff sends only the requested photo or supported scan kinds',()=>{
 const w={window:{}};vm.runInNewContext(read('studios'),w);
 const files=['a.png','b.jpg','c.stl','d.stl','e.zip','f.pdf'].map((name,i)=>({id:i+1,kind:['photo','photo','upper','lower','cbct','document'][i],name}));
 const pick=(key,id)=>w.window.OyudentStudios.selectFiles(key,files,id).map(x=>x.id);
 assert.deepEqual(pick('smile',2),[2]);assert.deepEqual(pick('rim',1),[1]);assert.deepEqual(pick('rim',33),[]);
 assert.deepEqual(pick('ortho'),[3,4,5]);assert.deepEqual(pick('gap'),[3,4]);assert.deepEqual(pick('splint'),[3,4]);
});
test('station routing preserves original patient portal, invitation and Flutter mode',()=>{
 function route(search,classic){
  const loaded=[];
  vm.runInNewContext(read('start'),{URLSearchParams,location:{search,hash:''},window:{addEventListener(){}},
   sessionStorage:{getItem(){return classic?'yes':null}},document:{createElement:()=>({}),head:{append(){}},body:{append:s=>{loaded.push(s.src);s.onload?.()}}}});
  return loaded;
 }
 for(const s of ['?portal=1','?invite=synthetic','?doctor-invitation=x'])assert.deepEqual(route(s),['flutter_bootstrap.js']);
 assert.deepEqual(route('?station=local',true),['flutter_bootstrap.js']);
 for(const s of ['','?station=main','?station=join','?chair=1'])assert.deepEqual(route(s),['hub/qr.js','hub/ops.js','hub/model.js','hub/studies.js','hub/studios.js','hub/app.js']);
});
function ui(){
 // Run the shipped controllers against an event fixture, without a browser.
 const nodes={},data=new Map(),listeners={};
 class Node{
  constructor(){this.dataset={};this.children=[]}
  set innerHTML(v){this.html=v;for(const match of v.matchAll(/ id="([^"]+)"/g))nodes[match[1]]=new Node()}
  get innerHTML(){return this.html}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,fn){this[k]=fn}
  replaceWith(n){nodes.desk=n}
  append(...a){this.children.push(...a)}
  remove(){}
  querySelector(k){return k.startsWith('#')?nodes[k.slice(1)]:null}
 }
 nodes.loading=new Node();
 const w={document:{getElementById:k=>nodes[k],createElement:()=>new Node(),body:new Node(),documentElement:new Node(),
   querySelector:()=>null,addEventListener(){}},addEventListener(k,f){listeners[k]=f},URLSearchParams,location:{protocol:'http:',search:''},
   localStorage:{getItem:k=>data.get(k)??null,setItem:(k,s)=>data.set(k,s)},navigator:{},setTimeout(){},clearTimeout(){},setInterval(){},oyudentConfirm:async()=>true};
 w.window=w;
 vm.createContext(w);
 for(const f of ['qr','ops','model','studies','studios','app'])vm.runInContext(read(f),w,{filename:f+'.js'});
 const click=async(a,id='')=>nodes.desk.onclick({target:{closest:()=>({dataset:{do:a,id:String(id)},closest(){return null}})}});
 return {nodes,click,data,w,view:()=>nodes.workspace.innerHTML};
}
test('demo dashboard, chart, files, billing, navigation, translation and treatment cycle',async()=>{
 const {view,nodes,click,data}=ui();
 assert.match(view(),/Today at the clinic/);assert.match(view(),/Rim alignment/);
 await click('nav','patients');assert.match(view(),/PT-0002/);
 await click('patient',2);assert.match(view(),/Bilguun/);assert.equal((view().match(/data-do="tooth"/g)||[]).length,32);
 await click('start',2);assert.ok(M.decode(data.get(M.key)).visits[1].startedAt);
 await click('tooth',27);assert.match(view(),/FDI 27/);
 await click('finish',2);assert.equal(M.decode(data.get(M.key)).visits[1].stage,'finished');
 await click('tab','files');assert.match(view(),/Attach/);assert.match(view(),/Splint clearance/);
 await click('tab','plans');assert.match(view(),/Record payment/);
 await click('nav','assistants');assert.match(view(),/HANDOVER|Shift handover/);
 await click('nav','studios');assert.match(view(),/Smile AI/);
 await click('language');assert.match(view(),/Нумын хэмжилт/);
 await click('nav','settings');assert.match(view(),/1\.0\.1/);assert.ok(nodes.sync);
});
test('remote edits in the same demo cannot silently replace a stale chart, names are escaped',async()=>{
 const {data,view,click}=ui(),other=M.decode(data.get(M.key));other.patients[1].name='<img src=x onerror=malicious()>';
 data.set(M.key,M.encode(other));await click('start',2);
 assert.equal(M.decode(data.get(M.key)).visits[1].startedAt,null);
 await click('refresh');await click('patient',2);
 assert.match(view(),/&lt;img/);assert.doesNotMatch(view(),/<img src=x/);
});
test('real loopback clinic, one owner and four clients, chart, appointment, plan, invoice, payment and stale save',async t=>{
 const script=String.raw`
import tempfile,sys
from pathlib import Path
from desktop import serve
with tempfile.TemporaryDirectory() as root,serve(Path(root)/'test.sqlite',0) as port:
    print(port,flush=True)
    sys.stdin.readline()
`;
 const proc=spawn(process.env.PYTHON||'python3',['-B','-c',script],{cwd:path.join(__dirname,'../server'),stdio:['pipe','pipe','inherit']});
 t.after(()=>{proc.stdin.end()});
 const received=await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>[0])]);
 const port=Number(received[0]);assert.ok(port);
 const endpoint='http://127.0.0.1:'+port;
 const owner=M.link(endpoint),pass='synthetic-test-only-123';
 await owner.login(true,'manager',pass);
 const users=[owner];for(let i=1;i<=4;i++){
  const name='desk'+i;
  await owner.api('account','POST',{user:name,password:pass,role:'reception',branch:1,patient:null});
  const client=M.link(endpoint);await client.login(false,name,pass);users.push(client);
 }
 let state=await owner.api('state');
 const save=async changes=>{
  state.clinic=M.apply(state.clinic,changes,'admin');
  await owner.api('save','POST',{revision:state.revision,clinic:state.clinic});state=await owner.api('state');
 };
 const p=M.patient(1,'Synthetic Test','00001234');p.medicalNotes='Private';
 const dentist=state.clinic.doctors[0].id,stamp='2026-12-30T11:00:00.000';
 const visit=M.visit(1,p.id,dentist,'Consultation',stamp,30);
 await save({patients:[p],visits:[visit]});
 const old=await users[1].api('state');
 assert.equal(old.clinic.patients[0].medicalNotes,'');
 const blob=await owner.api('blob','POST',new Uint8Array([1,2,3]));
 const file={id:1,patient:p.id,author:'manager',case:'Test',kind:'upper',blob:blob.key,name:'synthetic.stl',date:stamp,size:3};
 const arrived={...visit,stage:'arrived',checkedInAt:stamp};
 await save({visits:[arrived],files:[file]});
 assert.deepEqual(await owner.api('blob/'+blob.key),new Uint8Array([1,2,3]));
 await assert.rejects(users[1].api('blob/'+blob.key),{status:403});
 await assert.rejects(users[1].api('save','POST',old),{status:409});
 const service=state.clinic.catalog[0],common={patient:p.id,dentist,date:stamp},line={tooth:11,serviceId:1,service:service.name};
 await save({visits:[{...arrived,startedAt:stamp,examined:[11]}],entries:[{id:1,...common,...line,price:30000,visitId:1,note:'',material:'',lot:''}]});
 const event={event:'Draft created',date:stamp,actor:'manager',amount:30000,note:''};
 const draft={id:1,...common,status:'draft',title:'Test',lines:[{...line,amount:30000,phase:1}],history:[event],amount:30000};
 await save({plans:[draft]});
 await save({plans:[{...draft,status:'approved',history:[event,{...event,event:'Approved'}]}]});
 await save({invoices:[{id:1,...common,actor:'manager',amount:30000,plan:1,lines:draft.lines,description:'Test',due:stamp,installments:[{due:stamp,amount:30000}]}]});
 await save({payments:[{id:1,...common,actor:'manager',invoice:1,amount:5000,method:'Cash',reference:''}]});
 const snapshots=await Promise.all(users.map(x=>x.api('state')));
 assert.equal(new Set(snapshots.map(x=>x.revision)).size,1);
 assert.ok(snapshots.every(x=>x.clinic.patients[0].name===p.name));
 assert.equal(snapshots[0].clinic.tables.payments[0].amount,5000);
 await Promise.all(users.map(x=>x.logout()));
});
