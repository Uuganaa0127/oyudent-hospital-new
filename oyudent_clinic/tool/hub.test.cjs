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
 for(const s of ['','?station=main','?station=join','?station=passports','?chair=1'])assert.deepEqual(route(s),['hub/qr.js','hub/ops.js','hub/model.js','hub/studies.js','hub/studios.js','hub/passports.js','hub/directory.js','hub/launcher.js','hub/renderer.js','hub/scene.js','hub/lab-qr.js','hub/chairs.js','hub/equipment.js','hub/care.js','hub/supply.js','hub/receipt-qr.js','hub/finance-reports.js','hub/taxes.js','hub/finance.js','hub/doctors.js','hub/hr.js','hub/floors.js','hub/layout-editor.js','hub/intake.js','hub/frontdesk.js','hub/reporting.js','hub/handover.js','hub/desk-shift.js','hub/reception.js','hub/desk-flow.js','hub/desk-payments.js','hub/desk-public.js','hub/version.js','hub/app.js']);
});
function ui(role,monitor){
 // Run the shipped controllers against an event fixture, without a browser.
 const nodes={},data=new Map(),listeners={};
 class Node{
  constructor(tag){this.dataset={};this.children=[];this.tag=tag;this.className=''}
  prepend(...a){this.children.unshift(...a)}
  replaceChildren(...a){this.children=a}
  find(tag){if(this.tag===tag)return this;for(const c of this.children){const found=c.find?.(tag);if(found)return found}}
  set innerHTML(v){this.html=v;for(const match of v.matchAll(/ id="([^"]+)"/g))nodes[match[1]]=new Node()}
  get innerHTML(){return this.html}
  setAttribute(k,v){this[k]=v}
  addEventListener(k,fn){this[k]=fn}
  replaceWith(n){nodes.desk=n}
  append(...a){this.children.push(...a)}
  remove(){}
  querySelector(k){return k.startsWith('#')?nodes[k.slice(1)]:this.find(k)}
 }
 nodes.loading=new Node();
 const w={document:{getElementById:k=>nodes[k],createElement:tag=>new Node(tag),createElementNS:(_,tag)=>new Node(tag),body:new Node(),documentElement:new Node(),
   querySelector:()=>null,addEventListener(){}},addEventListener(k,f){listeners[k]=f},URLSearchParams,location:{protocol:'http:',search:role?'?station=home':''},
   localStorage:{getItem:k=>data.get(k)??null,setItem:(k,s)=>data.set(k,s)},navigator:{},setTimeout(){},clearTimeout(){},setInterval(){},oyudentConfirm:async()=>true};
 if(monitor)w.OyudentEquipment={
  mount(ctx,view){monitor.push('mounted:'+ctx.equipmentFocus);view.innerHTML='Embedded lab'},
  unmount(){}
 };
 if(monitor?.services){
  w.OyudentHR={mount(ctx,view){monitor.hr=ctx;view.innerHTML='HR test'},unmount(){}};
  w.OyudentDoctors={render(host,ctx){monitor.doctors=ctx},inbox(host,ctx){monitor.inbox=ctx;host.innerHTML='Doctor inbox'}};
  w.OyudentFinance={mount(ctx,view){monitor.finance=ctx;view.innerHTML='Finance test'},unmount(){}};
  for(const feature of ['Care','Supply'])w['Oyudent'+feature]={
   mount(ctx,view){monitor.context=ctx;view.innerHTML='Embedded '+feature},unmount(){}
  };
 }
 if(monitor?.desk){
  w.OyudentFrontDesk={mount(ctx,view,state){monitor.front=ctx;view.innerHTML='Desk '+(state.visit||'today')}};
  w.OyudentReporting={mount(ctx,view,state){monitor.report=ctx;view.innerHTML='Report '+(state.visit||'month')},
    pending:()=>[1],record(ctx,v){monitor.draft={ctx,v}}};
 }
 w.OyudentChairs={
  render(view,ctx,state){view.innerHTML=(state.openSecretary?'Secretary':'Chair map')+' '+ctx.clinic.doctors.length;state.openSecretary=false},
  dispose(){}
 };
 w.window=w;
 if(role){
  const clinic=M.seed(true);
  w.AbortController=AbortController;
  w.fetch=async url=>{
   const responses={status:{setup:false},login:{role,branch:1,user:'Example'},
    state:{clinic,revision:1,branches:[{id:1,name:'Demo'}],events:[],doctorId:role==='doctor'?clinic.doctors[0].id:null}};
   const action=url.split('/').at(-1);
   if(monitor?.desk){
    responses.state.deskAvailability=[{dentist:'D',day:'2027-01-02',shift:[540,690],leave:null}];
    if(role==='doctor'||role==='admin')responses.state.dentalSources=[{visit:1,id:2},{visit:21,id:1}];
   }
   if(monitor){
    if(monitor.specialties)clinic.doctors.forEach((d,i)=>d.specialty=monitor.specialties[i]||'');
    responses.state.equipmentAvailable=['admin','doctor','lab'].includes(role);
    if(monitor.services){
     // Simulate a host that advertises both services to verify the client role guards independently.
     responses.state.careAvailable=responses.state.supplyAvailable=true;
      responses.state.financeAvailable=true;
      responses.state.hrAvailable=true;
      responses.hr={employees:[],runs:[],revision:1};
      if(monitor.unlinked)responses.state.doctorId=null;
      responses.finance={version:0,revision:1,expenses:[],receipts:[],settings:null};
     responses.state.overviewAvailable=true;
     responses.overview={revision:1,devices:[{id:'mill-2',name:'Second mill',type:'mill',mode:'simulation',status:'idle',progress:0}],
      care:{due:1,issues:1},supply:{low:2,orders:1}};
     if(action==='overview')monitor.push('summary');
     responses.care={devices:[{plans:[{due:'due'},{due:'soon'}],issues:[{status:'open'}]}]};
     responses.supply={orders:[{status:'partial'},{status:'received'}],revision:2};
     if(role==='reception')Object.assign(responses.supply,{stock:[{id:43,material:'Desk lot'}],usage:[{stock:43,delta:-3}]});
     if(action==='state'&&monitor.received){
      responses.state.revision=2;clinic.tables.stock=[{id:84,material:'New lot',quantity:12}];
     }
     if(action==='supply'&&monitor.context)monitor.received=true;
    }
    if(action==='equipment'){
     monitor.push('queried');
     responses.equipment={devices:['mill','printer','furnace'].map(id=>({id,status:'idle',machine:{mode:'simulation'},progress:0}))};
    }
   }
   assert.ok(action in responses,action);return {ok:true,json:async()=>responses[action]};
  };
 }
 vm.createContext(w);
 for(const f of ['qr','ops','model','studies','studios','passports','directory','launcher','intake','handover','app'])vm.runInContext(read(f),w,{filename:f+'.js'});
 const click=async(a,id='')=>nodes.desk.onclick({target:{closest:()=>({dataset:{do:a,id:String(id)},closest(){return null}})}});
 return {nodes,click,data,w,view:()=>nodes.workspace.innerHTML,listeners};
}
async function signedIn(role,monitor){
 const app=ui(role,monitor);
 await new Promise(done=>setImmediate(done));
 const form={user:{value:'Example'},password:{value:'test'},querySelector:()=>({})};
 await app.nodes.login.onsubmit({target:form,preventDefault(){}});
 assert.ok(app.nodes.workspace,app.nodes.signinError.textContent);
 return app;
}
test('the dock launches the current dentist’s studio without attaching a patient or losing chart tools',async()=>{
 const log=Object.assign([],{specialties:['Orthodontics','Cosmetic dentistry']});
 const {nodes,click,view,w}=await signedIn('doctor',log);
 const calls=[];
 w.OyudentStudios.action=async(ctx,a,id,name)=>calls.push([a,id,name]);
 assert.match(nodes.desk.innerHTML,/data-do="specialty"[^>]+title="Ortho Studio"/);
 await click('nav','studios');
 assert.doesNotMatch(view(),/data-do="studio" data-id="ortho"/);
 assert.match(view(),/data-do="studio" data-id="smile"/);
 await click('specialty','smile');
 await click('patient',2);await click('tab','files');
 assert.match(view(),/data-do="caseStudio" data-id="ortho"/);
 await click('specialty','specialty');
 assert.deepEqual(calls,[['studio','ortho',''],['studio','ortho','']]);
 log.specialties[0]='Гоо сайхны шүдний эмчилгээ';await click('refresh');
 await click('specialty','specialty');
 assert.deepEqual(calls[2],['studio','smile','']);
 log.specialties[0]='General dentistry';await click('refresh');
 assert.doesNotMatch(nodes.desk.innerHTML,/data-do="specialty"/);
 await click('specialty','specialty');
 assert.equal(calls.length,3);
 await click('nav','studios');assert.match(view(),/data-do="studio" data-id="ortho"/);
});
test('the front desk handles check-out, sources are clinician-only and reports are admin-only',async()=>{
 for(const role of ['admin','reception','doctor','lab','billing','stock']){
  const log=Object.assign([],{desk:true});
  const {click,view,nodes}=await signedIn(role,log);
  const isDesk=['admin','reception'].includes(role);
  assert.equal(nodes.desk.innerHTML.includes('data-id="frontdesk"'),isDesk);
  assert.equal(nodes.desk.innerHTML.includes('data-id="reporting"'),role==='admin');
  if(role==='reception')assert.equal(view(),'Desk today');
  await click('deskVisit',1);
  if(isDesk){
   assert.equal(view(),'Desk 1');
   assert.equal(log.front.deskAvailability[0].shift[1],690);
   assert.equal(typeof log.front.deskReport,role==='admin'?'function':'undefined');
  }else assert.equal(log.front,undefined);
  if(role==='admin')log.front.deskReport(1);else await click('reviewVisit',1);
  assert.equal(view()==='Report 1',role==='admin');
  await click('dentalDraft',1);
  if(role==='doctor'){
   assert.equal(log.draft.v.id,1);
   assert.equal(log.draft.ctx.clinic.tables.tailan.length,1);
   await assert.rejects(log.draft.ctx.commit('tailan',[{visit:7}]),/Refresh/);
  }else assert.equal(log.draft,undefined);
 }
});
test('only the administrator can append report classifications and census revisions',()=>{
 const c=M.seed(true,instant);
 for(const key of ['tailan','annualResources']){
  const data={[key]:[{id:1}]};
  const saved=M.apply(c,data,'admin');
  assert.throws(()=>M.apply(saved,data,'admin'),/locked/);
  for(const role of ['doctor','reception','lab','billing','stock'])
   assert.throws(()=>M.apply(c,data,role,'D'),/Access/);
 }
});
test('equipment opens inside Hospital with a shared session and authorized roles only',async()=>{
 for(const role of ['admin','doctor','lab','billing','stock','reception']){
  const sent=[],allowed=['admin','lab'].includes(role);
  const {nodes,click,view}=await signedIn(role,sent);
  await new Promise(done=>setImmediate(done));
  assert.equal(view().includes('id="labStrip"'),allowed);
  if(allowed)assert.match(nodes.labReading.innerHTML,/3D printer/);
  await click('focusLab','printer');
  assert.deepEqual(sent,allowed?['queried','mounted:printer']:[]);
  if(allowed)assert.equal(view(),'Embedded lab');
  else assert.match(view(),/hospital-hero/);
 }
 assert.doesNotMatch((await signedIn('admin')).view(),/id="labStrip"/);
});
test('HR admin menu, tab restoration and roster bookings are scoped to the session',async()=>{
 for(const role of ['admin','billing','reception','lab','stock','doctor']){
  const monitor=Object.assign([],{services:true});
  const {nodes,click,view}=await signedIn(role,monitor);
  assert.equal((nodes.desk.innerHTML.match(/data-id="hr"/g)||[]).length,Number(role==='admin'));
  await click('nav','hr');
  assert.equal(view()==='HR test',role==='admin');
  if(role!=='admin')continue;
  const ctx=monitor.hr;
  assert.equal((await ctx.hrRequest()).revision,1);
  nodes.workspace.isConnected=true;
  ctx.onHRTab('doctors');
  ctx.renderDoctors({isConnected:true},true);
  assert.equal(monitor.doctors.startInvite,true);
  monitor.doctors.openBookings(ctx.clinic.doctors[1].id);
  assert.match(view(),/scheduleDoctor/);
  assert.match(view(),/Appointment book/);
  await assert.rejects(ctx.hrRequest(),/Reopen/);
  await click('nav','hr');
  assert.equal(monitor.hr.hrTab,'doctors');
 }
});
test('unlinked doctor lands in their invitation inbox before getting a schedule',async()=>{
 const monitor=Object.assign([],{services:true,unlinked:true});
 const {nodes,click,view}=await signedIn('doctor',monitor);
 assert.equal(view(),'Doctor inbox');
 assert.doesNotMatch(nodes.desk.innerHTML,/data-id="(appointments|patients|hr|finance)"/);
 await click('nav','appointments');
 assert.equal(view(),'Doctor inbox');
});
test('Finance replaces Collections in one dock slot for finance staff and admin only',async()=>{
 for(const role of ['admin','billing','reception','lab','stock','doctor']){
  const monitor=Object.assign([],{services:true});
  const {nodes,click,view}=await signedIn(role,monitor);
  const allowed=role==='admin'||role==='billing';
  assert.equal((nodes.desk.innerHTML.match(/data-id="finance"/g)||[]).length,Number(allowed));
  if(role==='billing')assert.doesNotMatch(nodes.desk.innerHTML,/data-id="operations"/);
  await click('nav','finance');
  assert.equal(view()==='Finance test',allowed);
  if(!allowed)continue;
  const data=await monitor.finance.financeRequest();
  assert.ok(Array.isArray(data.invoices)&&Array.isArray(data.payments));
  await click('nav','overview');
  await assert.rejects(monitor.finance.financeRequest(),/Reopen/);
  await click('priority','billing');
  assert.equal(monitor.finance.financeTab,'collections');
 }
});
test('Smart Supply opens inside Front desk, preserves visit selection and avoids duplicate menus',async()=>{
 for(const role of ['reception','admin']){
  const log=Object.assign([],{desk:true,services:true});
  const {nodes,click,view}=await signedIn(role,log);
  await click('deskVisit',1);
  assert.equal(view(),'Desk 1');
  log.front.openSupply();
  assert.equal(view(),'Embedded Supply');
  const rail=nodes.desk.innerHTML;
  assert.match(rail,/data-id="frontdesk"[^>]*aria-current="page"/);
  assert.doesNotMatch(rail,/data-id="supply"|Patient flow/);
  if(role==='reception')assert.doesNotMatch(rail,/data-id="operations"/);
  const ctx=log.context,data=await ctx.supplyRequest();
  if(role==='reception'){
   assert.equal(data.stock[0].id,43);assert.equal(data.usage[0].delta,-3);
   assert.equal(ctx.openStock,undefined);
  }else assert.equal(typeof ctx.openStock,'function');
  ctx.returnToDesk();assert.equal(view(),'Desk 1');
  await assert.rejects(ctx.supplyRequest(),/Reopen/);
 }
});
test('dentists see one schedule and direct lab cases with no inventory, machines or shift reports',async()=>{
 const log=Object.assign([],{desk:true,services:true});
 const {nodes,click,view}=await signedIn('doctor',log);
 const rail=nodes.desk.innerHTML;
 assert.match(rail,/data-id="operations" title="Lab cases"/);
 assert.match(rail,/data-id="studios"/);
 assert.equal((rail.match(/data-id="appointments"/g)||[]).length,1);
 assert.doesNotMatch(rail,/data-id="(supply|care|equipment|deskShift|assistants)"/);
 assert.doesNotMatch(view(),/labReading|labStrip|supplyCount|careCount/);
 assert.doesNotMatch(rail,/data-id="(stockLedger|frontdesk)"|Patient flow|title="Operations"/);
 await click('nav','operations');
 assert.equal(nodes.ops.find('h2').children[0],'Lab handoffs');
 assert.equal(nodes.ops.find('nav'),undefined);
 for(const id of ['appointments','stock']){
  await click('department',id);
  assert.equal(nodes.ops.find('h2').children[0],'Lab handoffs');
 }
 await click('nav','appointments');
 assert.match(view(),/data-id="week"/);
 await click('chairView','week');
 assert.equal(nodes.ops.find('nav'),undefined);
 const all=n=>n?.children?[n,...n.children.flatMap(all)]:[];
 const days=all(nodes.ops).filter(n=>n.className==='ops-cta weekday');
 assert.equal(days.length,7);
 const selected=days.find(b=>b['aria-pressed']==='false');
 selected.click();
 await click('chairView','agenda');
 assert.ok(view().includes('id="date" value="'+selected.title+'"'));
 const before=view();
 for(const key of ['equipment','care','supply','stockLedger','deskShift','assistants']){
  await click('nav',key);assert.equal(view(),before);
 }
 assert.deepEqual([...log],[]);
 await click('nav','operations');
 assert.equal(nodes.ops.find('h2').children[0],'Lab handoffs');
});
test('dentists have only their clinical destinations in both languages even with legacy host flags',async()=>{
 const {workspace,dock}=require('../web/hub/launcher.js');
 const tabs=['appointments','lab','stock'];
 for(const mn of [true,false]){
  const T=(en,mo)=>mn?mo:en,E=s=>s;
  assert.deepEqual(workspace('doctor',true,tabs,T).departments,['lab']);
  const service=workspace('doctor',true,tabs,T,true,true,true);
  assert.deepEqual(service.departments,['lab']);
  for(const width of [360,1600]){
   const rail=dock(service,'appointments',width,{E,T},name=>name);
   assert.doesNotMatch(rail,/data-id="(stockLedger|settings|equipment|care|assistants|deskShift|supply)"/);
   assert.match(rail,/data-id="appointments"[^>]*aria-current="page"/);
   assert.equal((rail.match(/aria-current="page"/g)||[]).length,1);
  }
 }
 for(const role of ['doctor','admin','billing','lab','stock','reception']){
  const {click,view}=await signedIn(role,Object.assign([],{desk:true,services:true,unlinked:true}));
  const initial=view();await click('nav','stockLedger');assert.equal(view(),initial);
  await click('chairView','week');assert.doesNotMatch(view(),/data-id="week"|id="ops"/);
 }
});
test('equipment care and supply use role-filtered Hospital menus, machine focus and the current stock ledger',async()=>{
 for(const role of ['admin','doctor','lab','stock','reception','billing']){
  const monitor=Object.assign([],{services:true});
  const {nodes,click,view}=await signedIn(role,monitor);
  await new Promise(done=>setImmediate(done));
  const care=['admin','lab'].includes(role),supply=['admin','stock'].includes(role);
  for(const [page,allowed] of [['care',care],['supply',supply]]){
   assert.equal(nodes.desk.innerHTML.includes('data-id="'+page+'"'),allowed);
   assert.equal(view().includes('data-id="'+page+'"'),allowed);
  }
  assert.deepEqual([...monitor],care||supply?['summary']:[]);
  if(care){
   assert.equal(nodes.careCount.textContent,'1 service due · 1 issue');
   assert.match(nodes.labReading.innerHTML,/Second mill/);
   await click('focusLab','mill-2');
   assert.equal(monitor.at(-1),'mounted:mill-2');
  }
  if(supply)assert.equal(nodes.supplyCount.textContent,'2 low on stock · 1 open order');
  await click('nav','care');
  if(care){
   assert.equal(view(),'Embedded Care');
   const ctx=monitor.context;
   ctx.openMachine('furnace');
   assert.equal(monitor.at(-1),'mounted:furnace');
   await assert.rejects(ctx.careRequest(),/Reopen/);
  }else assert.match(view(),/hospital-hero/);
  await click('nav','overview');
  await click('nav','supply');
  if(supply){
   assert.equal(view(),'Embedded Supply');
   const ctx=monitor.context;
   const data=await ctx.supplyRequest({action:'receive'});
   assert.equal(data.stock[0].quantity,12);
   ctx.openStock();
   assert.match(view(),/id="ops"/);
   await assert.rejects(ctx.supplyRequest(),/Reopen/);
  }else assert.match(view(),/hospital-hero/);
 }
});
test('map and secretary share the existing appointment book, gated by role',async()=>{
 for(const role of ['admin','doctor','reception','lab','billing','stock']){
  const {nodes,click,view}=await signedIn(role);
  const allowed=['admin','doctor','reception'].includes(role);
  assert.equal(view().includes('data-do="chairView"'),allowed);
  await click('chairView','map');
  if(allowed){
   assert.equal(nodes.chairDesk.innerHTML,'Chair map 3');
   await click('secretary');
   assert.equal(nodes.chairDesk.innerHTML,'Secretary 3');
   await click('chairView','agenda');
   assert.match(view(),role==='doctor'?/My bookings/:/Appointment book/);
  }else assert.match(view(),/hospital-hero/);
 }
});
test('booking checks a shared room even if different doctors and patients are selected',()=>{
 const c=M.seed(true);
 c.doctors[1].room='  cHAIR 1  ';
 const visit=M.visit(90,5,c.doctors[1].id,'Cleaning',c.visits[0].start,15);
 assert.throws(()=>M.apply(c,{visits:[visit]},'reception'),/chair/);
 c.doctors[1].room='Chair 2';
 assert.ok(M.apply(c,{visits:[visit]},'reception'));
});
test('compact dock keeps every destination accessible exactly once in either language',()=>{
 const {workspace,dock}=require('../web/hub/launcher.js');
 for(const mn of [true,false]){
  const T=(en,mo)=>mn?mo:en,E=s=>s;
  const model=workspace('admin',true,['appointments','lab','stock'],T,true,true,true);
  for(const width of [360,740,1090,1580]){
   const html=dock(model,'care',width,{T,E},name=>name);
   const ids=Array.from(html.matchAll(/data-do="nav" data-id="(\w+)"/g),a=>a[1]);
   assert.deepEqual(ids.sort(),Object.keys(model.names).filter(k=>k!=='settings').sort());
   assert.equal(html.includes('id="dockExtra"'),width<1200);
   assert.equal(html.match(/aria-current="page"/g).length,1);
  }
 }
});
test('each role gets one bottom dock, quick actions and permitted department routes',async()=>{
 const menu={
  admin:'overview patients appointments studios passports operations assistants',
  doctor:'overview patients appointments studios passports operations',
  reception:'overview patients appointments operations',
  stock:'overview operations',lab:'overview passports operations',billing:'overview patients operations'
 };
 const departments={admin:'appointments workforce shifts billing stock lab',doctor:'lab',
  reception:'appointments',billing:'billing',lab:'lab',stock:'stock'};
 for(const [role,pages] of Object.entries(menu)){
  const {nodes,click,view,listeners}=await signedIn(role),rail=nodes.desk.innerHTML;
  const [header,dock]=rail.split('<nav id="mainDock"');
  assert.equal((header.match(/data-id="settings"/g)||[]).length,1);
  assert.doesNotMatch(dock,/data-id="settings"/);
  const links=Array.from(dock.matchAll(/data-do="nav" data-id="(\w+)"/g),a=>a[1]);
  assert.equal(links.join(' '),pages,role);
  assert.equal(rail.includes('data-do="find"'),pages.includes('patients'));
  assert.equal(rail.includes('data-do="classic"'),false);
  assert.match(rail,/id="mainDock"/);
  assert.doesNotMatch(rail,/class="rail"/);
  assert.doesNotMatch(view(),/data-do="nav"|class="launchpad/);
  assert.equal(new Set(links).size,links.length);
  assert.equal(view().includes('data-do="book"'),['admin','reception'].includes(role));
  assert.doesNotMatch(view(),/d="undefined"/);
  if(!pages.includes('patients')){
   await click('patient',1);await click('find');
   listeners.keydown({key:'k',ctrlKey:true,preventDefault(){throw Error('Search unavailable')}});
   assert.match(view(),/hospital-hero/);
  }
  if(role!=='admin'){
   await click('department','workforce');assert.match(view(),/hospital-hero/);
   if(role!=='doctor'){await click('nav','studios');assert.match(view(),/hospital-hero/)}
  }
  await click('department',departments[role].split(' ').at(-1));
  assert.match(view(),/id="ops"/);assert.doesNotMatch(view(),/hospital-hero/);
  assert.equal(nodes.ops.find('h2').children[0],{
   admin:'Lab handoffs',doctor:'Lab handoffs',billing:'Payments & installments',lab:'Lab handoffs',
   stock:'Stock & reordering',reception:'Today’s patient flow'
  }[role]);
  if(['stock','lab','billing'].includes(role)){
   await click('nav','overview');await click('priority',role);
   const filter=nodes.ops.find('section').children.find(n=>n.className==='ops-card');
   assert.equal(filter.children[0].children[1].children.find(n=>n.className==='ops-cta filter')['aria-pressed'],'true');
  }
 }
});
test('reception sees the whole directory, the waiting list, and only visit details',async()=>{
 const {nodes,view,click}=await signedIn('reception');
 assert.match(view(),/Check in/);
 assert.match(view(),/Waiting room · 1/);
 await click('nav','patients');
 assert.equal((view().match(/data-pd="open"/g)||[]).length,6);
 await click('nav','overview');
 await click('waiting');
 assert.match(view(),/Bilguun/);assert.doesNotMatch(view(),/Ariunaa/);
 await click('patient',2);await click('tab','files');
 assert.match(view(),/Visits/);assert.doesNotMatch(view(),/data-do="tooth"|Files & studios|Care & billing|Passports/);
 await click('nav','patients');assert.match(view(),/Bilguun/);assert.doesNotMatch(view(),/Ariunaa/);
 await click('nav','patients');assert.match(view(),/Ariunaa/);
 await click('waiting');await click('nav','overview');assert.match(view(),/Ariunaa/);
 await click('nav','patients');await click('language');assert.match(view(),/Бүх үйлчлүүлэгч/);
});
test('demo dashboard, chart, files, billing, navigation, translation and treatment cycle',async()=>{
 const {view,nodes,click,data}=ui();
 assert.match(view(),/Today at the clinic/);assert.doesNotMatch(view(),/Rim alignment/);
 await click('nav','studios');assert.match(view(),/Rim alignment/);
 await click('nav','patients');assert.match(view(),/PT-0002/);
 await click('patient',2);assert.match(view(),/Bilguun/);assert.equal((view().match(/data-do="tooth"/g)||[]).length,32);
 await click('start',2);assert.ok(M.decode(data.get(M.key)).visits[1].startedAt);
 await click('tooth',27);assert.match(view(),/FDI 27/);
 await click('finish',2);assert.equal(M.decode(data.get(M.key)).visits[1].stage,'finished');
 await click('tab','files');assert.match(view(),/Attach/);assert.match(view(),/Rim alignment/);
 for(const tool of ['cad','splint','nightguard','alignment'])assert.equal((view().match(new RegExp('data-do="caseStudio" data-id="'+tool+'"','g'))||[]).length,1);
 assert.doesNotMatch(view(),/data-do="caseStudio" data-id="(rim|arch|gap)"/);
 await click('tab','plans');assert.match(view(),/Record payment/);
 await click('nav','assistants');assert.match(view(),/Branch summary/);
 await click('nav','studios');assert.match(view(),/Smile AI/);
 await click('language');assert.match(view(),/Хоршилтын хавтгай/);assert.match(view(),/Шөнийн капп/);
 await click('nav','settings');assert.match(view(),/data-build="installed"/);
 assert.match(view(),/data-build="check"/);assert.match(view(),/data-do="refresh"/);assert.ok(nodes.sync);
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
