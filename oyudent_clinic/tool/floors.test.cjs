'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const floors=require('../web/hub/floors.js'),M=require('../web/hub/model.js');
const chairs=require('../web/hub/chairs.js');
const editor=require('../web/hub/layout-editor.js');
const T=x=>x, E=String;
const now=new Date('2027-01-02T10:15:00'),time=+now;
const room={id:'one',name:'North',type:'implant',doctorIds:['a'],x:2,z:2,angle:0,deviceId:''};
const empty={...room,id:'two',name:'West',x:6,doctorIds:[],type:'ortho'};
const visit={id:31,dentist:'a',stage:'booked',start:'2027-01-02T10:00:00',minutes:30};

test('a booking is not confirmation of presence, including a cancelled or overdue appointment',()=>{
 const read=(v=visit,checks=[],at=now)=>floors.presence({visits:[v]},room,checks,at);
 assert.equal(read().status,'scheduled');
 assert.equal(read(visit,[],time+900000).status,'unknown');
 for(const change of [{stage:'finished'},{stage:'cancelled'},{dentist:'b'}])assert.equal(read({...visit,...change}).status,'unknown');
 const waiting={...visit,stage:'arrived'},open={...waiting,startedAt:'2027-01-02T10:05:00'};
 assert.equal(read(waiting).status,'waiting');
 assert.equal(read(open,[],time+2400000).status,'active');
 assert.equal(floors.presence({visits:[waiting],activeVisitIds:[31]},room,[],now).status,'active');
 const checks=[{id:'one',status:'clear',checked:time/1000,expires:time/1000+1800}];
 const manual=read(open,checks);
 assert.equal(manual.status,'clear');assert.equal(manual.appointment,'active');
 assert.match(floors.occupancy({T,E},room,manual),/Treatment is still open/);
 assert.equal(read(open,checks,time+1800000).status,'active');
 assert.equal(floors.presence({visits:[open]},empty,checks,now).status,'unknown');
});

test('default lab layouts fit the real equipment roster and never persist readings',()=>{
 for(const n of [0,1,3,6,10,25,40]){
  const devices=Array.from({length:n},(_,i)=>({name:'Lab mill',id:'mill-'+(i+1),type:'mill',status:'running',progress:71}));
  const plan=floors.autoLab(devices);
  assert.equal(plan.items.length,n);
  assert.equal(new Set(plan.items.map(x=>x.deviceId)).size,n);
  assert.deepEqual(editor.validate(plan,[],devices),[]);
  assert.doesNotMatch(JSON.stringify(plan),/running|progress/);
 }
});

test('the new map selects unassigned chairs, preserves the booking review step and cleans up the live viewer',t=>{
 const clinic=M.seed(false,now);
 clinic.doctors=[{id:'a',name:'Doctor A',room:'North'}];clinic.visits=[visit];
 const layout={kind:'clinic',width:9,depth:6,items:[room,empty],walls:[]};
 let saved,disposed=0,edit,proposal;
 const ctx={role:'admin',clinic,now,T,E,floors:{clinic:layout,presence:[]},editFloor:p=>edit=p,
  setPresence:async(id,status)=>{saved={id,status}}};
 global.OyudentFloors=floors;
 global.ChairScene={mount:(canvas,pins,pick,plan)=>{
  assert.equal(plan,layout);
  return {dispose(){disposed++},select(){},control(){},setStatuses(){}};
 }};
 t.after(()=>{chairs.dispose();delete global.ChairScene;delete global.OyudentFloors});
 const fields=new Map(),pins=[1,2].map(()=>({dataset:{},setAttribute(){}}));
 function field(id){
  if(!fields.has(id))fields.set(id,{dataset:{},parentElement:{},querySelector:()=>({}),querySelectorAll:()=>pins});
  return fields.get(id);
 }
 const host={querySelector:field},state={day:'2027-01-02'};
 chairs.render(host,ctx,state,slot=>proposal=slot);
 const click=cm=>host.onclick({target:{closest:()=>({dataset:{cm}})}});
 assert.match(field('#cm-rooms').innerHTML,/Orthodontics/);
 click('room-1');assert.match(field('#cm-current').textContent,/No dentist/);
 click('edit');assert.equal(edit,layout);
 click('presence-occupied');assert.deepEqual(saved,{id:'two',status:'occupied'});
 click('room-0');click('time-600');click('book');assert.equal(proposal,undefined);
 click('time-630');click('book');assert.equal(proposal.doctorId,'a');
 assert.equal(proposal.start,'2027-01-02T10:30');
 assert.equal(clinic.visits.length,1);
 chairs.dispose();assert.equal(disposed,1);
});

test('lab uses registered equipment, updates readings and stops showing progress on disconnect',async t=>{
 const fields=new Map(),pins=[{dataset:{},setAttribute(){}}];
 function field(k){
  if(!fields.has(k))fields.set(k,{dataset:{},querySelector:()=>({}),querySelectorAll:()=>pins});
  return fields.get(k);
 }
 const host={isConnected:true,querySelector:field};
 let poll,fail=false,open,edit,disposed=0;
 const devices=[{id:'mill',type:'mill',name:'Bench',mode:'simulation',status:'idle'}];
 const ctx={T,E,floors:{lab:null},editFloor:(plan,rows)=>edit=[plan,rows],openMachine:key=>open=key,
  api:async path=>{assert.equal(path,'overview');if(fail)throw Error('unavailable');return {devices}}};
 global.document={addEventListener:(ev,handler)=>{poll=handler},removeEventListener:()=>{poll=null}};
 global.ChairScene={mount:()=>({select(){},dispose(){disposed++}})};
 t.after(()=>{floors.dispose();delete global.ChairScene;delete global.document});
 floors.lab(ctx,host);
 await new Promise(resolve=>setImmediate(resolve));
 const click=cm=>host.onclick({target:{closest:()=>({dataset:{cm}})}});
 const card=()=>field('#fp-device').innerHTML;
 assert.match(card(),/Ready/);assert.match(card(),/Simulation/);
 click('details');assert.equal(open,'mill');
 devices[0].status='running';devices[0].progress=42;
 await poll();
 assert.match(card(),/Running · 42%/);assert.equal(pins[0].dataset.phase,'running');
 click('edit');assert.equal(edit[0].items[0].deviceId,'mill');assert.equal(edit[1],devices);
 fail=true;await poll();
 assert.match(card(),/No recent data/);assert.doesNotMatch(card(),/42%/);
 assert.equal(field('[data-cm="edit"]').disabled,true);
 floors.dispose();assert.equal(disposed,1);assert.equal(host.onclick,null);assert.equal(poll,null);
});
