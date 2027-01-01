'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const intake=require('../web/hub/intake.js');
const M=require('../web/hub/model.js');
const T=(en,mn)=>en;
const presentation={T,input:(key,label,value)=>'<label>'+label+'<input name="'+key+'"></label>',today:'2027-01-02'};
const patient=M.patient(1,'Example','88112233');

test('first registration needs only phone and name, even for the administrator',()=>{
 for(const clinical of [true,false]){
  const ctx={...presentation,clinical,edit:false};
  const html=intake.registrationFields(patient,ctx);
  assert.deepEqual(Array.from(html.matchAll(/name="([^"]+)"/g),m=>m[1]),['phone','name']);
  const record=intake.prepare(M.patient(2,'',''),{name:'  A B ',phone:' 12345678 ',medicalNotes:'discard',id:17,shared:'12345678'},ctx);
  assert.deepEqual(record,M.patient(2,'A B','12345678'));
  assert.throws(()=>intake.prepare(patient,{name:' ',phone:'12345678'},ctx));
  assert.throws(()=>intake.prepare(patient,{name:'A',phone:'12 3'},ctx));
 }
});
test('only clinical profile editing exposes medical history; escaped text cannot inject new fields',()=>{
 const p={...patient,medicalNotes:'</textarea><img src=x>',allergies:'private'};
 const ctx={...presentation,edit:true};
 const admin={...ctx,clinical:true};
 const profile=intake.registrationFields(p,admin);
 assert.match(profile,/name="medicalNotes"/);
 assert.doesNotMatch(profile,/<img/);
 assert.doesNotMatch(intake.registrationFields(p,ctx),/birthDate|allergies|medicalNotes|emergency/);
 const values={name:'A',phone:'11223344',medicalNotes:'updated',birthDate:'2000-01-01'};
 assert.equal(intake.prepare(p,values,admin).medicalNotes,'updated');
 assert.equal(intake.prepare(p,values,ctx).medicalNotes,p.medicalNotes);
 assert.equal(intake.prepare(p,values,ctx).birthDate,null);
});
test('find shared local phones even with Mongolia’s country prefix and skip the current chart',()=>{
 const rows=[patient,M.patient(2,'Second','+976 (88) 112-233')];
 for(const number of ['+976 88112233','8811-2233','00976 8811 2233']){
  assert.deepEqual(intake.matches(rows,1,number).map(p=>p.id),[2]);
 }
 for(const number of ['8811223A','555','01..22145','1234567890123456'])assert.equal(intake.phoneKey(number),'');
 assert.equal(intake.matches(rows,3,'77112233').length,0);
});
test('matching a shared phone offers the existing chart and requires explicit confirmation to create another',async()=>{
 let submit,newRow,opened;
 const phone={value:'88112233'},box={},dialog={open:true,close(){this.open=false},querySelector:key=>key==='[name=phone]'?phone:key==='.intake-matches'?box:{disabled:false}};
 intake.register(M.patient(2,'',''),{...presentation,modal:(a,b,c,handler)=>{submit=handler;return dialog},
  patients:[{...patient,name:'<script>'}],chart:M.chart,save:async row=>{newRow=row},openPatient:id=>{opened=id}});
 assert.match(box.innerHTML,/PT-0001/);
 assert.doesNotMatch(box.innerHTML,/<script>/);
 const fields={name:'New person',phone:phone.value};
 await assert.rejects(submit(fields),/confirm a shared/);
 assert.equal(newRow,undefined);
 await submit({...fields,shared:phone.value});
 assert.deepEqual(newRow,M.patient(2,fields.name,phone.value));
 assert.equal(opened,2);
 box.onclick({target:{closest:()=>({dataset:{chart:'1'}})}});
 assert.equal(opened,1);assert.equal(dialog.open,false);
});

const visit={id:9,stage:'finished',start:'2024-02-01T09:00:00Z',minutes:30,service:'Example',dentist:'d1'};
const missed={...visit,id:10,stage:'cancelled',missed:true,start:'2024-03-01T09:00:00Z'};
const display={T,shortDate:x=>x.slice(0,10),clock:()=> '09:00',doctor:()=>'<img>'};
test('attendance includes only finished visits and explicitly marked absences',()=>{
 const open=['arrived','booked','cancelled'].map((stage,i)=>({...visit,stage,id:i}));
 assert.equal(intake.attendance(open).rate,null);
 assert.equal(intake.attendanceBanner(open,display),'');
 const visits=[visit,missed,{...visit,id:11},...open];
 const a=intake.attendance(visits);
 assert.equal(a.completed,2);
 assert.equal(a.missed,1);
 assert.equal(a.rate,67);
 assert.deepEqual(a.resolved.map(v=>v.id),[10,11,9]);
 assert.equal(intake.attendance([missed]).rate,0);
 assert.equal(intake.attendance([visit]).rate,100);
 assert.equal(visits[0],visit);
 const banner=intake.attendanceBanner(visits,{...display,ownOnly:true});
 assert.match(banner,/67%.*2 completed.*1 missed.*Your appointments only/);
 assert.match(banner,/2024-03-01.*Missed.*2024-02-01.*Completed/);
 assert.doesNotMatch(banner,/<img>/);
});
test('only an unattended booking at or after its end offers Mark missed',()=>{
 const v={...visit,stage:'booked'},end=Date.parse(v.start)+1800000;
 assert.equal(intake.canMarkMissed(v,end-1),false);
 assert.equal(intake.canMarkMissed(v,end),true);
 for(const x of [visit,missed,{...v,checkedInAt:v.start},{...v,stage:'arrived'}])assert.equal(intake.canMarkMissed(x,end),false);
});
test('restoring a missed appointment cannot take a rebooked slot in local mode',()=>{
 const c=M.seed(false),v={...missed,patient:1};
 c.visits=[v,{...v,patient:2,id:12,stage:'booked',missed:undefined}];
 const restored={...v,stage:'booked'};delete restored.missed;
 assert.throws(()=>M.apply(c,{visits:[restored]},'reception'),/already has an appointment/);
 c.visits.pop();
 assert.deepEqual(M.apply(c,{visits:[restored]},'reception').visits,[restored]);
});
