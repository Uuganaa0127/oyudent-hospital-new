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
