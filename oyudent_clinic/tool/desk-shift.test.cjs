'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {groupVisits,reportHTML,mount}=require('../web/hub/desk-shift.js');
const t=x=>x;
const view={day:'2027-01-02',now:'2027-01-02T10:30:00',visits:['active','booked','booked','finished','cancelled','missed','arrived'].map((status,i)=>({
 id:1+i,dentist:'A',patient:7,minutes:30,status,service:'<check & review>',start:i===2?'2027-01-03T08:00:00':'2027-01-02T09:00:00',notes:'INTERNAL-NOTE'
}))};
test('reception groups open cases, handled cases, upcoming patients and exceptions without notes',()=>{
 const g=groupVisits(view.visits,view.now);
 assert.deepEqual(Object.values(g).map(list=>list.map(r=>r.id)),[[1,7],[3],[4],[2,5,6]]);
 const html=reportHTML(view,t,{doctor:()=>'<doctor>',patient:()=>'<name>'});
 assert.match(html,/Completed by dentist/);assert.match(html,/01-03 · 08:00/);assert.match(html,/Check arrival/);
 assert.match(html,/&lt;doctor&gt;/);assert.match(html,/&lt;name&gt;/);
 assert.doesNotMatch(html,/INTERNAL-NOTE|<name>|<doctor>|<check/);
});
test('clinical, billing and lab accounts cannot mount reception handovers',()=>{
 for(const role of ['doctor','lab','stock','billing','patient']){
  const host={};mount(host,{role,request:()=>assert.fail()});assert.deepEqual(host,{});
 }
});
test('send requires confirmation, leaves roster reconstruction to host, then reads back and acknowledges',async()=>{
 const host={setAttribute(){},removeAttribute(){}}, calls=[];
 const reply={...view,today:view.day,version:'1:0',revision:4,reports:[]};
 let allowed=false;
 const form=mount(host,{role:'reception',valid:()=>true,t,confirm:async()=>allowed,branch:'A',
  lookup:{doctor:()=>'<d>',patient:()=>'<p>'},request:async payload=>{
   if(payload){
    calls.push(payload);
    if(payload.action==='send')reply.reports=[{...view,at:view.now,actor:'sample',id:17,note:payload.note}];
    else Object.assign(reply.reports[0],{ackBy:'sample',ackAt:view.now});
    reply.version='1:'+calls.length;
   }
   return reply;
  }});
 await new Promise(r=>setImmediate(r));
 const press=shift=>host.onclick({target:{closest:sel=>sel==='[data-shift]'?{dataset:{shift}}:null}});
 host.oninput({target:{hasAttribute:()=>true,value:'Confirm <tomorrow>'}});
 await press('send');assert.equal(calls.length,0);assert.equal(form.dirty(),true);
 allowed=true;await press('send');
 assert.deepEqual(calls[0],{action:'send',day:view.day,revision:4,version:'1:0',note:'Confirm <tomorrow>'});
 assert.match(host.innerHTML,/Confirm &lt;tomorrow&gt;/);assert.equal(form.dirty(),false);
 await press('ack');assert.deepEqual(calls[1],{action:'ack',id:17,version:'1:1'});
 assert.doesNotMatch(host.innerHTML,/data-shift="ack"/);
});
