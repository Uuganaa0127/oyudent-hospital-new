'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {analytics,mount}=require('../web/hub/desk-payments.js');
const {summaryHTML}=require('../web/hub/desk-shift.js');
const t=s=>s;
const funds={methods:{Cash:8000,Card:0,'Bank transfer':0,QPay:22000,Other:0},outstanding:1100,openInvoices:1,collected:30000,invoiced:30000,paid:1,issued:0};
const records={reviewed:3,drafts:2,missing:1};
const report={start:'2027-01-02',end:'2027-01-02',funds,records,feedback:{count:2,average:4.5},
 doctors:[{name:'<D>',finished:4,missed:1,cancelled:1,invoiced:30000,collected:30000}],
 chairs:[{room:'<chair>',used:20,available:40},{room:'Empty',used:0,available:0}],
 services:[{name:'<service>',finished:4,missed:1,cancelled:1}]};
test('aggregate report escapes text, distinguishes zero capacity, prints amounts and survey totals',()=>{
 const html=analytics(report,t);
 for(const value of ['&lt;D&gt;','&lt;chair&gt;','&lt;service&gt;','20.0%','50%','30,000 ₮','4.5','22,000 ₮'])assert.ok(html.includes(value),value);
 assert.doesNotMatch(html,/<D>|<chair>|<service>|NaN|Infinity/);
 assert.match(analytics(report,(_,s)=>s),/Орлого/);
 const shift=summaryHTML({funds,records,followup:{callbacks:4,waiting:2,delayed:1,unconfirmed:2},unchecked:1},t);
 for(const value of ['22,000 ₮','8,000 ₮','1,100 ₮','30,000 ₮','Tomorrow unconfirmed','eBarimt review'])assert.ok(shift.includes(value),value);
 assert.equal(summaryHTML(null,t),'');
});
test('non-desk roles cannot mount a payment screen',()=>{
 for(const role of ['lab','patient','billing','stock','doctor']){
  const host={};assert.equal(mount(host,{role}),undefined);assert.deepEqual(host,{});
 }
});
function fixture(focus={}){
 const events={},calls=[],host={addEventListener:(k,f)=>events[k]=f,removeEventListener:k=>delete events[k],setAttribute(){},removeAttribute(){}};
 const base={branch:1,today:'2027-01-02',revision:3,charges:{2:{amount:30000,basis:'catalog'}},visits:{},payments:[],invoices:[]};
 const invoice={id:3,patient:7,dentist:'D',visit:2,day:base.today,amount:30000,balance:30000};
 const ctx={T:t,branch:{id:1,name:'Demo'},role:'reception',activeDesk:()=>true,revision:3,
  clinic:{patients:[{id:7,name:'<Patient>'}],doctors:[{id:'D',name:'Demo doctor'}],visits:[
   {id:2,start:'2027-01-02T09:00:00',stage:'finished',patient:7,service:'Consultation',dentist:'D'}]},
  confirm:async()=>ctx.ok,publicLink:(id,mode)=>calls.push([mode,id]),openMessages:opts=>calls.push(opts),
  api:async(path,method,data)=>{
   assert.equal(path,'desk-payments');
   if(!data)return base;
   calls.push(data);
   if(data.action==='report')return {branch:1,report};
   return {...base,revision:4,visits:{2:{invoice:3,status:'due'}},invoices:[invoice],saved:{invoice:3}};
  }};
 const controller=mount(host,ctx,focus);
 const click=(pay,id='')=>events.click({target:{closest:()=>({dataset:{pay,id}})}});
 return {host,calls,ctx,controller,click,events};
}
const tick=()=>new Promise(ok=>setImmediate(ok));
test('checkout verifies staff approval, keeps invoice focus, links survey and callback to the right visit',async()=>{
 const {ctx,host,calls,click,events,controller}=fixture({visit:2});
 await tick();
 assert.match(host.innerHTML,/&lt;Patient&gt;/);
 assert.match(host.innerHTML,/data-pay="issue"/);
 await click('issue');assert.equal(calls.length,0);
 ctx.ok=true;await click('issue');
 assert.deepEqual(calls.shift(),{action:'issue',branch:1,revision:3,confirm:true,patient:7,visit:2,amount:30000});
 assert.equal(ctx.revision,4);
 assert.match(host.innerHTML,/data-pay="pay"/);
 await click('survey');await click('followup');
 assert.deepEqual(calls,[['survey',2],{tab:'callbacks',patient:7,visit:2}]);
 await click('pay');assert.match(host.innerHTML,/name="method"/);
 controller.unmount();assert.deepEqual(events,{});
});
test('reports use clinic dates even when the workstation has a different date',async()=>{
 const {host,calls,click}=fixture({tab:'analytics'});await tick();
 assert.match(host.innerHTML,/Clinic report/);
 assert.doesNotMatch(host.innerHTML,/Patient/);
 assert.deepEqual(calls.shift(),{action:'report',branch:1,start:'2027-01-02',end:'2027-01-02'});
 await click('month');
 assert.equal(calls[0].start,'2027-01-01');
});
