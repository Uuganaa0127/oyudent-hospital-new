'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../web/hub/reporting.js');
const M=require('../web/hub/model.js');
const T=x=>x,branch={id:1,name:'North'};
function setup(){
 const clinic=M.seed(false);
 const visit=(id,stage,start='2027-01-31T12:00:00')=>({...M.visit(id,1,'d1','Confidential consultation',start,30),stage});
 clinic.doctors=[{id:'d1',name:'Private practitioner'}];
 clinic.patients=[{...M.patient(1,'Internal <img>','88665900'),gender:'Female',birthDate:'2015-01-31'}];
 clinic.visits=[
  {...visit(1,'finished','2026-12-31T23:00:00'),startedAt:'2027-01-31T12:00:00',examined:[11,11,12]},
  {...visit(2,'finished'),checkedInAt:'2027-01-31T12:00:00'},visit(3,'booked'),visit(4,'arrived'),
  {...visit(5,'cancelled'),missed:true},visit(6,'finished','2027-02-01T00:00:00')];
 const entry={id:1,visitId:1,patient:1,tooth:11,service:'Secret <script>',date:'2027-01-31T12:14:00',lot:'DentalLot1'};
 clinic.entries=[entry,{...entry,id:2,visitId:null}];
 clinic.tables.attendance=[{inAt:'2027-01-14T15:30:00',outAt:'2027-01-14T17:02:00',dentist:'d1'},
  {inAt:'2027-01-31T23:00:00',outAt:null,dentist:'d1'}];
 return {T,clinic,role:'admin',actor:'Confidential staff',branch,now:new Date(2027,0,31)};
}
const fields={confirmed:'on',kind:'general',initial:'initial',icd:' k02.1 ',rehabilitation:'yes',caries:'on',decayed:'on'};
test('local calendar respects transition, leap year and December boundaries',()=>{
 assert.equal(R.deadline('2026-12'),'');
 assert.equal(R.deadline('2026'),'');
 assert.equal(R.deadline('2027-01'),'2027-02-02');
 assert.equal(R.deadline('2028-02'),'2028-03-02');
 assert.equal(R.deadline('2028-12'),'2029-01-02');
 assert.equal(R.deadline('2027'),'2028-01-10');
 assert.equal(R.ageGroup('2015-01-31','2027-01-30'),'otherAges');
 assert.equal(R.ageGroup('2015-01-31','2027-01-31'),'twelve');
 assert.equal(R.ageGroup('2027-01-31','2027-01-30'),'unknown');
 assert.equal(R.ageGroup('2022-02-31','2027-03-01'),'unknown');
});
test('automatic queue uses actual local dates, only finished visits and independent counts',()=>{
 const {clinic}=setup();
 const r=R.summary(clinic,'2027-01');
 assert.deepEqual([r.completed,r.unique,r.examined,r.pending,r.openVisits,r.unlinked,r.treatments,r.minutes,r.openShifts],[2,1,2,2,1,1,1,92,1]);
 assert.deepEqual(R.pending(clinic),[6,2,1]);
 assert.deepEqual(R.summary(clinic,'2027-02').visits[0].gaps,['kind','icd','tags','rehabilitation','fallback']);
 assert.equal(R.summary(clinic,'2027').completed,3);
 assert.equal(R.summary(clinic,'2026').completed,0);
});
test('explicit Mongolian gender entries are counted and blank values remain unspecified',()=>{
 const {clinic}=setup();
 for(const [entry,label] of [[' Эрэгтэй ','Male'],['эмэгтэй','Female'],['','unspecified'],['other','unspecified']]){
  clinic.patients[0].gender=entry;
  assert.equal(R.summary(clinic,'2027-01').visits[0].sex,label);
 }
});
test('corrections append, highest ID wins, patient and rehabilitation totals deduplicate',()=>{
 const ctx=setup(),v=ctx.clinic.visits,c=ctx.clinic;
 c.tables.tailan=[R.visitRow(ctx,v[0],fields)];
 const second=R.visitRow(ctx,v[0],{...fields,kind:'prevention',fluoride:'on',icd:'Z01.2',initial:'repeat'});
 assert.equal(second.id,2);
 assert.deepEqual(second.actions,['fluoride']);
 c.tables.tailan.unshift(second);
 c.tables.tailan.push(R.visitRow(ctx,v[1],fields));
 const r=R.summary(c,'2027-01');
 assert.equal(r.pending,0);assert.equal(r.classified,2);assert.equal(r.rehabilitated,1);
 assert.equal(r.byCode.get('K02.1'),1);
 assert.equal(r.byCode.get('Z01.2'),1);
 assert.equal(r.byKind.prevention,1);
 assert.equal(r.byKind.general,1);
 assert.equal(r.visits[1].history.length,2);
 assert.deepEqual(R.pending(c),[6]);
 c.patients[0].birthDate=null;
 assert.deepEqual(R.pending(c),[6,2,1]);
});
test('aggregate export never includes personal data, chart text or unknown spreadsheet expressions',()=>{
 const ctx=setup(),c=ctx.clinic;
 c.tables.tailan=[R.visitRow(ctx,c.visits[0],fields)];
 const r=R.summary(c,'2027-01');
 const data=R.csv(r,{id:1,name:'\n =CMD("x")'});
 assert.ok(data.startsWith('\uFEFF'));
 assert.match(data,/"'=CMD\(""x""\)"/);
 assert.match(data,/2027-02-02/);
 assert.match(data,/K02\.1/);
 assert.doesNotMatch(data,/Confidential|Internal|88665900|Private practitioner|Secret|DentalLot|PT-0001/);
 assert.match(R.csv(r,branch,(_,mn)=>mn),/Ноорог/);
 const html=R.individual(ctx,r.visits[1]);
 assert.match(html,/PT-0001/);
 assert.match(html,/Secret &lt;script&gt;/);
 assert.doesNotMatch(html,/<script>|<img>|88665900|DentalLot/);
});
test('source entry validates roles, confirmed finished visit, patient link and ICD syntax',()=>{
 const ctx=setup(),v=ctx.clinic.visits[0];
 const doctor={...ctx,role:'doctor',doctorId:'d1'};
 for(const role of ['reception','lab','patient','billing','doctor'])assert.throws(()=>R.visitRow({...ctx,role},v,fields));
 assert.throws(()=>R.visitRow(doctor,ctx.clinic.visits[2],fields));
 assert.throws(()=>R.visitRow(doctor,{...v,patient:2},fields));
 for(const icd of ['=QUERY()', 'K.2','123'])assert.throws(()=>R.visitRow(doctor,v,{...fields,icd}));
 for(const key of ['confirmed','kind','initial','rehabilitation'])assert.throws(()=>R.visitRow(ctx,v,{...fields,[key]:undefined}));
 const row=R.visitRow(doctor,v,{...fields,icd:'',rehabilitation:'',patient:3,visit:6,implant:true});
 assert.deepEqual([row.patient,row.visit,row.icd,row.rehabilitated],[1,1,'',null]);
 assert.deepEqual(row.actions,['caries']);
});
test('annual review keeps missing counts separate from measured zero and ignores earlier versions',()=>{
 const ctx=setup(),c=ctx.clinic;
 c.tables.annualResources=[R.censusRow(ctx,2027,{dentists:'4'})];
 c.tables.annualResources.unshift(R.censusRow(ctx,2027,{assistants:'0',chairs:'2',staffChecked:'on'}));
 const r=R.summary(c,'2027');
 assert.equal(r.census.assistants,0);assert.equal(r.census.dentists,null);assert.equal(r.census.staffChecked,true);
 assert.equal(R.lines(r).filter(([group])=>group.startsWith('Missing count')).length,5);
 assert.equal(R.summary(c,'2027-01').census,null);
 for(const chairs of ['-1','1.4','1000000','1e3'])assert.throws(()=>R.censusRow(ctx,2027,{chairs}));
});
test('branch review deep-links, shows clinician draft for admin verification, and supports private correction',async()=>{
 const ctx=setup(),host={isConnected:true,querySelector:()=>list},list={},state={visit:1},v=ctx.clinic.visits[0];
 R.mount({...ctx,role:'reception'},host,state);assert.equal(host.innerHTML,'');
 ctx.sources=[R.visitRow(ctx,v,fields)];
 R.mount(ctx,host,state);
 assert.equal(state.period,'2027-01');
 assert.match(list.innerHTML,/trp-focus/);
 assert.match(list.innerHTML,/Clinician draft/);
 assert.doesNotMatch(list.innerHTML,/<img>/);
 let content,submit,saved;
 ctx.modal=(title,markup,action,fn)=>{content=markup;submit=fn;return {classList:{add(){}},querySelector:()=>({})}};
 ctx.commit=(table,rows)=>{saved=[table,rows]};
 host.onclick({target:{closest:()=>({dataset:{rp:'edit',key:'1'}})}});
 assert.match(content,/Clinician draft for verification/);
 assert.match(content,/value="K02\.1"/);
 assert.match(content,/name="caries" checked/);
 await submit(fields);
 assert.equal(saved[0],'tailan');assert.equal(saved[1][0].visit,1);
 ctx.clinic.tables.tailan=saved[1];
 R.record(ctx,1);assert.doesNotMatch(content,/Clinician draft for verification/);
 assert.match(content,/Previous records/);
 state.q='Internal';R.mount({...ctx,branch:{id:2,name:'West'}},host,state);assert.equal(state.q,'');
});
