'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const desk=require('../web/hub/frontdesk.js'),M=require('../web/hub/model.js');
const day='2027-01-04',tomorrow='2027-01-05';
const T=x=>x,mn=(en,mn)=>mn;
function setup(){
 const visit=(id,p,doc,start,stage='booked')=>({...M.visit(id,p,doc,'Private code',start,30),stage});
 const c=M.seed(false);
 c.doctors=[{id:'a',room:'Chair A',name:'Dr A'},{id:'b',room:'Chair A',name:'Dr B'},{id:'c',room:'Chair C',name:'Dr C'}];
 c.patients=[1,2,3].map(id=>M.patient(id,'Person '+id,'88112233'));
 c.visits=[
  visit(1,1,'a',day+'T09:00','finished'),
  visit(2,2,'b',day+'T09:30','arrived'),
  visit(3,3,'c',day+'T10:00','arrived'),
  visit(4,2,'a',day+'T12:00'),
  visit(5,1,'b',day+'T14:00','cancelled'),
  {...visit(6,3,'a',day+'T08:00','cancelled'),missed:true},
  visit(7,1,'c',tomorrow+'T09:30'),
  visit(8,2,'b',tomorrow+'T09:00')
 ];
 c.activeVisitIds=[3];
 return {clinic:c,T,E:x=>String(x).replaceAll('<','&lt;'),role:'reception',now:new Date(day+'T10:05'),branch:{id:1}};
}
const fields={doctorId:'a',day:tomorrow,serviceId:1};
test('front desk queue includes explicit missed, skips cancellations and preserves the redacted treatment state',()=>{
 const ctx=setup(),rows=desk.queue(ctx,day);
 assert.deepEqual(rows.map(x=>x.phase),['missed','finished','waiting','active','booked']);
 assert.doesNotMatch(JSON.stringify(rows),/88112233|Private code/);
 assert.deepEqual(desk.nextVisit(ctx,rows[1]),{id:7,day:tomorrow,time:'09:30'});
 assert.equal(desk.nextVisit(ctx,rows[0]),null);
 for(const role of ['billing','lab','doctor','patient','stock']){
  const forbidden={...ctx,role};
  assert.deepEqual(desk.queue(forbidden,day),[]);
  assert.equal(desk.nextVisit(forbidden,rows[1]),null);
  assert.deepEqual(desk.openings(forbidden,rows[1],fields),[]);
  const host={innerHTML:'old'};desk.mount(forbidden,host);assert.equal(host.innerHTML,'');
 }
});
test('messages avoid personal information, include the real next visit and do not recommend treatment',()=>{
 const ctx=setup(),rows=desk.queue(ctx,day);
 for(const r of rows){
  const next=desk.nextVisit(ctx,r);
  for(const tr of [T,mn]){
   const [tip,body]=desk.help(r,next,ctx.now,tr);
   assert.ok(tip&&body);assert.doesNotMatch(body,/88112233|Private code|Person|Dr [ABC]|Chair [AC]|₮/);
   if(tr===mn)assert.match(body,/[А-Яа-я]/);
  }
 }
 const r=rows[1],existing=desk.help(r,desk.nextVisit(ctx,r),ctx.now,T)[1];
 assert.match(existing,/2027-01-05 · 09:30/);assert.doesNotMatch(existing,/choosing a time/);
 assert.match(desk.help(r,null,ctx.now,T)[1],/If your dentist recommended/);
 assert.match(desk.help(rows.at(-1),null,new Date(day+'T12:30'),T)[0],/attendance/);
});
test('openings respect dentist, shared chairs, patient, duration, rejected dates and known working windows',()=>{
 const ctx=setup(),r=desk.queue(ctx,day)[1];
 const slots=()=>desk.openings(ctx,r,fields);
 assert.equal(slots()[0].start,tomorrow+'T10:00');
 assert.equal(slots()[0].shiftKnown,false);
 assert.deepEqual(desk.openings(ctx,r,{...fields,day:'2027-02-30'}),[]);
 assert.deepEqual(desk.openings(ctx,r,{...fields,day:'2027-01-01'}),[]);
 assert.ok(desk.openings(ctx,r,{...fields,day})[0].start>=day+'T10:15');
 ctx.deskAvailability=[{day:tomorrow,dentist:'a',shift:[600,705],leave:[630,675]}];
 assert.deepEqual(slots().map(x=>x.start.slice(-5)),['10:00','11:15']);
 assert.ok(slots().every(x=>x.shiftKnown));
 ctx.deskAvailability[0].shift=null;
 assert.equal(slots().length,0);
 delete ctx.deskAvailability;
 ctx.floors={clinic:{items:[{doctorIds:['b']}]}};
 assert.equal(slots().length,0);
});
test('admin skips known absences and expired contracts',()=>{
 const ctx=setup(),r=desk.queue(ctx,day)[1];ctx.role='admin';
 ctx.clinic.tables.employees=[{id:4,doctorId:'a',start:'2026-01-01'}];
 ctx.clinic.tables.leaveRequests=[{employee:4,status:'approved',start:tomorrow,end:tomorrow}];
 assert.deepEqual(desk.openings(ctx,r,fields),[]);
 ctx.clinic.tables.leaveRequests[0].status='pending';
 assert.ok(desk.openings(ctx,r,fields).length);
 ctx.deskAvailability=[];
 ctx.clinic.tables.staffing=[{dentist:'a',day:tomorrow,shift:[780,840]}];
 assert.equal(desk.openings(ctx,r,fields)[0].start,tomorrow+'T13:00');
 ctx.clinic.tables.employees[0].end=day;
 assert.deepEqual(desk.openings(ctx,r,fields),[]);
});
function mount(ctx,s){
 const nodes={};
 const host={isConnected:true,querySelector(q){
  return nodes[q]||(nodes[q]={scrollTop:0,querySelector:()=>null});
 },querySelectorAll:()=>[]};
 desk.mount(ctx,host,s);
 const fd=k=>host.querySelector('[data-fd="'+k+'"]');
 const click=(fd,key)=>host.onclick({target:{closest:()=>({dataset:{fd,key}})}});
 return {host,fd,click};
}
test('one Smart Supply button is shown when the desk can request stock',async()=>{
 const ctx=setup();
 assert.doesNotMatch(mount(ctx,{}).host.innerHTML,/data-fd="supply"/);
 let opened=0;
 ctx.openSupply=()=>opened++;
 const {host,click}=mount(ctx,{});
 assert.equal((host.innerHTML.match(/data-fd="supply"/g)||[]).length,1);
 await click('supply');
 assert.equal(opened,1);
});
test('checkout routes by role and selection, never leaking a previous draft or markup',async()=>{
 const ctx=setup(),s={visit:1};let report;
 ctx.clinic.patients[0].name='<img onerror=bad>';
 ctx.deskReport=id=>report=id;
 let {host,fd,click}=mount(ctx,s);
 assert.doesNotMatch(host.innerHTML+fd('detail').innerHTML,/<img|data-fd="report"|data-fd="find"/);
 await click('report');assert.equal(report,undefined);
 host.oninput({target:{dataset:{fd:'draft'},value:'Staff edit'}});
 assert.match(mount(ctx,s).fd('detail').innerHTML,/Staff edit/);
 await click('select','2');
 assert.doesNotMatch(fd('detail').innerHTML,/Staff edit/);
 assert.match(fd('detail').innerHTML,/data-fd="next"/);
 await click('next');assert.equal(s.visit,4);
 ctx.role='admin';
 const admin=mount(ctx,{visit:1});
 assert.match(admin.fd('detail').innerHTML,/data-fd="report"/);
 await admin.click('report');assert.equal(report,1);
});
test('slot selection opens the booking review only after a requested service is chosen',async()=>{
 const ctx=setup();let proposed;
 ctx.deskBook=(person,slot)=>proposed={person,slot};
 const {host,fd,click}=mount(ctx,{visit:6});
 await click('find');
 assert.equal(fd('times').innerHTML,'');
 host.onchange({target:{dataset:{fd:'service'},value:'1'}});
 assert.match(fd('times').innerHTML,/Shift unconfirmed/);
 assert.equal(proposed,undefined);
 await click('slot-0');
 assert.equal(proposed.person,3);
 assert.equal(proposed.slot.start,tomorrow+'T09:30');
 assert.equal(ctx.clinic.visits.length,8);
});
