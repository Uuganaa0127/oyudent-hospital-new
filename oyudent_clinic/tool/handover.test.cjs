'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const H=require('../web/hub/handover.js');
const ops=require('../web/hub/ops.js');
const t=x=>x;
const now=new Date(2027,0,2,11,0);
const clinic={branchId:1,doctors:[{id:'d',name:'Dr Private'}],
 visits:[{id:4,dentist:'d',start:'2027-01-02T08:00:00',stage:'arrived',minutes:45},{id:5,dentist:'x',start:'2027-01-02T09:00:00',stage:'finished'}],
 tables:{
  lab:[{id:1,stage:'In production',work:'Secret crown',dentist:'d',due:'2027-01-01'},{id:2,stage:'Received',dentist:'x',due:'2027-01-02'}],
  invoices:[{id:4,amount:54000,date:'2026-12-05',installments:[{amount:4000,due:'2026-12-15'},{amount:50000,due:'2027-01-02'}]}],
  payments:[{invoice:4,amount:4000,date:'2027-01-01'}],
  employees:[{id:2,name:'Private person',doctorId:'d',role:'doctor',start:'2026-09-26',rate:950000,leaveDays:12}],
  leaveRequests:[{employee:2,start:'2027-01-02',end:'2027-01-02',status:'pending'}]
 }};
const model=role=>ops.model({clinic,role,doctorId:'d',branch:{id:1},now});
test('Handover isolates roles, doctor assignments and branches',()=>{
 const all=model('admin');
 assert.deepEqual(H.summary(all,'reception',t).map(x=>x.icon),['appointments']);
 assert.deepEqual(H.summary(all,'lab',t),[]);
 assert.deepEqual(H.summary(ops.model({role:'admin',clinic,branch:{id:2},now}),'admin',t),[]);
 const doc=H.summary(model('doctor'),'doctor',t);
 assert.deepEqual(doc.map(x=>x.icon),['appointments','lab']);
 assert.equal(doc[0].rows[2].value,0);
 assert.equal(doc[1].rows.at(-1).value,0);
 assert.equal(doc[1].rows[1].value,1);
});
test('Handover uses latest daily check, counts unsettled bills and suppresses names and values',()=>{
 const data={today:'2027-01-02',expenses:[{balance:40,due:'2027-01-02'},{balance:0,due:'2027-01-01'}],receipts:[{status:'unknown'},{status:'issued'}],counts:[]};
 assert.deepEqual(H.financeSummary(data),{bills:1,verify:1,close:'open'});
 for(const [changed,difference,name] of [[false,90,'variance'],[true,0,'changed'],[false,0,'matched']]){
  data.counts.unshift({date:data.today,changed,difference:{Cash:difference}});
  assert.equal(H.financeSummary(data).close,name);
 }
 const hr=H.staffSummary({today:data.today,runs:[{month:'2026-12',status:'draft',net:89000},{month:'2027-01',status:'approved'},{status:'paid'}],
  timesheets:[{inAt:'2026-12-31T18:00'},{inAt:'2027-01-02T01:00'}],attendance:[{inAt:'2027-01-01T15:00',outAt:'2027-01-01T19:00'}]});
 assert.deepEqual(hr,{pay:[{month:'2026-12',draft:1,approved:0},{month:'2027-01',draft:0,approved:1}],overnight:1});
 const groups=H.summary(model('admin'),'admin',t,{finance:H.financeSummary(data),hr});
 assert.equal(groups.find(g=>g.icon==='billing').rows[0].value,1);
 assert.equal(groups.find(g=>g.icon==='workforce').rows[1].value,1);
 const csv=H.csv(groups,data.today,1,t);
 assert.doesNotMatch(csv,/950000|89000|54000|Private|Secret|crown/);
 assert.match(csv,/Matched/);
});
test('Handover prevents mixed revision export and ignores a reply after a branch change',async()=>{
 const host={innerHTML:''};
 const ctx={m:model('admin'),role:'admin',valid:()=>true,rev:6,finance:true,hr:true,read:async key=>({revision:5,today:'2027-01-02'}),t,e:String,icon:()=>''};
 await H.mount(host,ctx);
 assert.match(host.innerHTML,/Partial results/);
 assert.doesNotMatch(host.innerHTML,/data-export/);
 const old={innerHTML:'untouched'};
 await H.mount(old,{...ctx,valid:()=>false});
 assert.equal(old.innerHTML,'untouched');
 let reads=0;
 await H.mount(host,{...ctx,role:'reception',m:model('reception'),read:()=>reads++});
 assert.equal(reads,0);
 assert.doesNotMatch(host.innerHTML,/Finance|Laboratory|Payroll/);
 assert.match(host.innerHTML,/data-export/);
});
