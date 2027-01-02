'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const hr=require('../web/hub/hr.js');
const employee={id:9,doctorId:null,start:'2025-12-12',name:'<admin>',role:'lab',rate:12345,payType:'hourly'};
test('Monthly attendance clips overnight entries and overtime across month boundaries',()=>{
 const state={timesheets:[{employee:9,inAt:'2025-12-31T22:00',outAt:'2026-01-01T01:00',overtime:75},
 {employee:4,inAt:'2025-12-20T10:00',outAt:null},{employee:9,inAt:'2026-01-02T10:00',outAt:null}]};
 assert.deepEqual(hr.hours(employee,'2025-12',state),{minutes:105,overtime:15,open:false});
 assert.deepEqual(hr.hours(employee,'2026-01',state),{minutes:0,overtime:60,open:true});
});
test('Linking a doctor retains earlier staff shifts and respects employment dates',()=>{
 const state={timesheets:[{employee:9,inAt:'2025-12-12T09:00',outAt:'2025-12-12T13:00',overtime:10}],
 attendance:[{dentist:'a',inAt:'2025-12-11T09:00',outAt:'2025-12-11T11:00'},
 {dentist:'b',inAt:'2025-12-13T08:00',outAt:'2025-12-13T14:00'},
 {dentist:'a',inAt:'2025-12-13T09:00:05',outAt:'2025-12-13T11:00:12'}]};
 assert.deepEqual(hr.hours({...employee,doctorId:'a'},'2025-12',state),{minutes:350,overtime:10,open:false});
});
test('CSV escapes values and omits confidential fields',()=>{
 const out=hr.csv([{name:' \n=cmd("bad")',note:'private',net:321,status:'paid'}]);
 assert.ok(out.startsWith('\uFEFF'));assert.ok(out.includes("'  =cmd("));assert.ok(out.includes('""bad""'));assert.ok(out.includes('"321","paid"'));assert.ok(!out.includes('private'));
});
test('Exports reconcile to displayed totals and exclude cancelled replacements',()=>{
 const csv=hr.csv([{name:'Old',status:'cancelled',net:35000},{name:'New',status:'approved',net:37000}]);
 assert.equal(csv.split('\r\n').length,2);
 assert.doesNotMatch(csv,/Old|35000/);assert.match(csv,/37000/);
});
test('Annual balance counts inclusive days, excluding rejected and still pending requests',()=>{
 const requests=[
  {employee:9,start:'2026-02-27',end:'2026-03-01',status:'approved'},
  {employee:9,start:'2026-05-21',end:'2026-05-21',status:'pending'},
  {employee:9,start:'2026-08-01',end:'2026-08-01',status:'rejected'},
  {employee:8,start:'2026-07-01',end:'2026-07-05',status:'approved'},
  {employee:9,start:'2027-01-01',end:'2027-01-04',status:'approved'}
 ];
 const person={...employee,leaveDays:10};
 assert.deepEqual(hr.balance(person,requests,'2026'),{approved:3,pending:1,remaining:7});
 assert.deepEqual(hr.balance(person,requests,'2027'),{approved:4,pending:0,remaining:6});
});
test('Worklist prioritizes stale pay and booking conflicts and retains cross-month actions',()=>{
 const state={today:'2026-05-02',employees:[
  {...employee,licenseExpiry:'2026-06-01'},
  {...employee,id:10,doctorId:'d1',role:'doctor',licenseExpiry:'2026-04-30'},
  {...employee,id:11,end:'2026-05-01',licenseExpiry:'2026-05-01'}
 ],timesheets:[{employee:9,id:4,inAt:'2026-05-01T08:00'}],
 attendance:[{dentist:'d1',inAt:'2026-05-02T08:00',outAt:null}],
 leaveRequests:[{id:2,employee:10,status:'pending',start:'2026-05-07'},
  {id:3,employee:10,status:'approved',start:'2026-06-07'}],
 bookingConflicts:{2:['2026-05-07T09:00'],3:['2026-06-07T09:00']},
 runs:[{id:1,month:'2026-04',name:'test',status:'approved'},
  {id:2,month:'2026-03',name:'test',status:'paid'},
  {id:3,month:'2026-05',name:'test',status:'cancelled'}],payrollBlocks:{1:'changed'}};
 const queue=hr.worklist(state);
 assert.deepEqual(queue.map(x=>x.kind),['blocked','expired','cover','clock','shift','affected','license']);
 assert.equal(queue[0].action,'slip:1');assert.equal(queue[3].action,'clock:4');
 assert.equal(queue[5].action,'leave:2');
});
test('HR does not load admin data for non-admin roles',async()=>{
 const root={};
 await hr.mount({role:'doctor',hrRequest(){assert.fail('unexpected request')}},root);
 assert.match(root.textContent,/Administrator/);
});
test('HR switches tabs and renders bilingual data without interpolating HTML',async t=>{
 const host={innerHTML:'',replaceChildren(){this.innerHTML=''},querySelector(k){return k==='[data-list]'?list:k==='[name=search]'?field:null}};
 const list={},field={value:''},notice={};
 const shell={isConnected:true,querySelector:k=>k==='.hr-host'?host:notice,querySelectorAll:()=>[],setAttribute(){},remove(){this.isConnected=false}};
 global.document={createElement:()=>shell};
 t.after(()=>{hr.unmount();delete global.document});
 const ctx={role:'admin',mn:true,renderDoctors(el,startInvite){el.innerHTML=startInvite?'invite':'doctors'},hrRequest:async()=>({employees:[employee],today:'2026-01-01',profiles:[],timesheets:[],leaveRequests:[],runs:[]})};
 await hr.mount(ctx,{replaceChildren(){}});
 assert.match(shell.innerHTML,/Хүний нөөц/);assert.match(list.innerHTML,/&lt;admin&gt;/);
 const click=hr=>shell.onclick({target:{closest:()=>({dataset:{hr}})}});
 click('invite');assert.equal(host.innerHTML,'invite');
 click('doctors');assert.equal(host.innerHTML,'doctors');
 click('attendance');assert.match(host.innerHTML,/start:9/);
 click('payroll');assert.match(host.innerHTML,/draft:9/);
});

test('HR leave inbox discloses schedule impact before confirmation and opens blocked pay in its own month',async t=>{
 const host={innerHTML:'',replaceChildren(){this.innerHTML=''},querySelector(k){return k==='[data-list]'?list:k==='[name=search]'?field:null}};
 const list={},field={value:''},notice={},recorded=[],tabs=[];
 const shell={isConnected:true,querySelector:k=>k==='.hr-host'?host:notice,querySelectorAll:()=>[],setAttribute(){},remove(){this.isConnected=false}};
 let shown;
 const fakeDialog=()=>{
  const form={actions:{},querySelector(){return this.actions}};
  return {setAttribute(){},querySelector(){return {}},firstChild:form,close(){this.open=false},remove(){},showModal(){this.open=true}};
 };
 const oldForm=global.FormData;
 global.document={createElement:key=>key==='dialog'?fakeDialog():shell,body:{append(d){shown=d}}};
 global.FormData=class extends Array{};
 t.after(()=>{hr.unmount();delete global.document;global.FormData=oldForm});
 const employee9={...employee,leaveDays:5};
 const state={today:'2026-05-01',employees:[employee9],profiles:[],timesheets:[],
  leaveRequests:[{id:42,employee:9,start:'2026-05-02',end:'2026-05-03',status:'pending',actor:'staff'}],
  bookingConflicts:{42:['2026-05-03T10:00']},
  runs:[{id:77,name:employee.name,employee:9,status:'approved',month:'2026-04',minutes:480,overtime:0,
   gross:80000,net:72000,advance:8000,bonus:0,deductions:0,base:80000,premium:100,overtimePay:0,
   payType:employee.payType,rate:employee.rate,history:[]}],payrollBlocks:{77:'changed'}};
 const ctx={role:'admin',actor:'manager',hrRequest:async()=>state,
  onHRTab:key=>tabs.push(key),commit:async(key,updates)=>{recorded.push([key,updates]);state.leaveRequests=updates}};
 await hr.mount(ctx,{replaceChildren(){}});
 const event=hr=>({target:{closest:()=>({dataset:{hr}})}});
 const click=hr=>shell.onclick(event(hr));
 assert.match(host.innerHTML,/Needs attention/);
 assert.doesNotMatch(host.innerHTML,/<admin>/);
 click('workforce');
 assert.match(host.innerHTML,/1 affected booking/);assert.match(host.innerHTML,/5 \/ 5/);
 assert.doesNotMatch(host.innerHTML,/Add employee|Projected gross/);
 click('leave:42');assert.match(shown.innerHTML,/2026-05-03 10:00/);
 shown.firstChild.actions.onclick(event('approve'));
 assert.match(shown.innerHTML,/This decision is final/);assert.equal(recorded.length,0);
 shown.firstChild.onsubmit({preventDefault(){}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(recorded[0][0],'leaveRequests');
 assert.equal(recorded[0][1][0].actor,'manager');assert.equal(recorded[0][1][0].status,'approved');
 assert.match(host.innerHTML,/3 \/ 5/);
 click('people');click('slip:77');assert.equal(tabs.at(-1),'payroll');
 assert.match(host.innerHTML,/value="2026-04"/);assert.match(host.innerHTML,/72,000/);
 assert.match(shown.innerHTML,/Time entries or approved leave changed/);
 assert.match(shown.innerHTML,/Cancel run/);assert.doesNotMatch(shown.innerHTML,/Mark paid/);
 for(const [target,expected] of [['2026-04','2026-04'],['2026-06','2026-05'],['2025-14','2026-05']]){
  shell.isConnected=true;
  await hr.mount({...ctx,hrTab:'payroll',payrollMonth:target},{replaceChildren(){shell.isConnected=true}});
  assert.ok(host.innerHTML.includes('value="'+expected+'"'));
 }
});
