'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../web/hub/reception.js'),M=require('../web/hub/model.js'),L=require('../web/hub/launcher.js');
const today='2027-01-02',now=new Date(today+'T10:30'),T=en=>en;
function desk(){
 const clinic=M.seed(false);
 clinic.doctors=[{id:'a',room:'Chair A',name:'Dr A'}];
 clinic.patients=[1,2,3,4].map(i=>M.patient(i,'Visitor '+i,'88112233'));
 const visit=(id,p,start,stage)=>({...M.visit(id,p,'a','Private service','2027-01-'+start,30),stage});
 clinic.visits=[
  visit(1,1,'02T09:00','finished'),{...visit(2,2,'02T10:00','arrived'),checkedInAt:today+'T10:03'},
  visit(3,3,'02T10:30','arrived'),visit(4,4,'02T11:00','booked'),visit(5,1,'03T14:00','booked'),
  {...visit(6,1,'01T09:00','cancelled'),missed:true},visit(7,1,'02T13:00','cancelled')];
 clinic.activeVisitIds=[3];
 return {clinic,role:'reception',branch:{id:1},T,now};
}
test('Today reflects staff-confirmed treatment, waiting time, confirmation and verified checkout',()=>{
 const ctx=desk(),rows=R.queue(ctx,today,now,null,{confirmed:[4]});
 assert.deepEqual(rows.map(r=>r.action),['pay','page','chair','arrive']);
 assert.equal(rows[1].elapsed,27);
 const unlinked=R.queue({...ctx,reachableDentists:[]},today,now)[1];
 assert.ok(unlinked.offline);
 assert.equal(unlinked.action,'chart');
 assert.equal(rows[1].room,'Chair A');
 assert.equal(rows[3].confirmed,true);
 assert.doesNotMatch(JSON.stringify(rows),/88112233|Private service/);
 assert.deepEqual(R.counts(rows),{booked:1,waiting:1,active:1,finished:1,closed:0,missed:0});
 for(const status of ['paid','waived','partial','unissued']){
  const next=R.queue({...ctx,waitingCalls:{2:'seen'}},today,now,{visits:{1:{status}}});
  assert.equal(next[0].action,['paid','waived'].includes(status)?'rebook':'pay');
  assert.equal(next[1].action,'chart');
 }
 assert.equal(R.queue(ctx,'2027-01-03',now)[0].action,'message');
 for(const role of ['lab','billing','patient','doctor','stock'])assert.deepEqual(R.queue({...ctx,role},today,now),[]);
});
test('Reception prioritizes overdue patients and outstanding tasks. Attendance excludes regular cancellations.',()=>{
 const ctx=desk(),h=R.patientSummary(ctx.clinic,1,now);
 assert.deepEqual([h.last.id,h.next.id,h.completed,h.missed,h.rate],[1,5,1,1,50]);
 assert.equal(R.patientSummary(ctx.clinic,2,now).rate,null);
 const tasks=R.priority(R.queue(ctx,today,now),{summary:{openings:1,delayed:2,callbacks:1,unconfirmed:5}},T);
 assert.deepEqual(tasks.map(t=>t.kind),['visit','delays','waitlist','callbacks','confirm','checkout']);
 assert.equal(tasks[0].id,2);
});
test('Reception dock has a single route for each action and keeps Settings in the header',()=>{
 const workspace=role=>L.workspace(role,false,['appointments'],T,true,true,true,true,true,true,true,'Orthodontics',true);
 for(const width of [375,800,1440]){
  const html=L.dock(workspace('reception'),'frontdesk',width,{E:T,T},T);
  const keys=Array.from(html.matchAll(/data-id="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(keys,['frontdesk','appointments','patients','deskPayments','deskMessages','deskShift','supply','deskReports']);
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
 }
 const dentist=workspace('doctor');
 for(const key of ['deskPayments','deskMessages','deskShift','deskReports','supply','equipment','care'])assert.ok(!dentist.names[key]);
});
