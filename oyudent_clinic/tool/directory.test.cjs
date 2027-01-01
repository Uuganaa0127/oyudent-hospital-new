'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const directory=require('../web/hub/directory.js');

function fixture(role='reception'){
 const patients=Array.from({length:250},(_,i)=>({id:i+1,name:'Person '+(i+1),phone:'5550 1234'}));
 patients[249]={id:250,name:'Өлзий Бат',phone:'+976 (8811) 2211'};
 const doctors=[{id:'A',name:'Doctor A'},{id:'B',name:'Doctor B'}];
 const visit=(id,patient,stage,dentist='A',day=12)=>({id,patient,dentist,stage,start:new Date(2026,10,day,8+id).toISOString()});
 const visits=[visit(1,1,'finished'),visit(2,2,'arrived'),visit(3,1,'booked'),
  visit(4,3,'arrived'),visit(5,4,'cancelled'),visit(6,4,'booked','B',13),
  visit(7,5,'arrived','B'),visit(8,5,'booked','B'),{...visit(9,6,'arrived'),startedAt:'2026-11-12T17:05:00'}];
 const calls=[];
 const action=name=>(...args)=>calls.push([name,...args]);
 const ctx={role,doctorId:'A',now:new Date(2026,10,12,10),clinic:{patients,doctors,visits,activeVisitIds:[4]},
  T:en=>en,E:s=>String(s).replaceAll('<','&lt;').replaceAll('"','&quot;'),register:action('add'),
  arrive:action('arrive'),openPatient:action('open'),book:action('book'),error:err=>{throw err}};
 const fields={'#pd-search':{focus(){}},'#pd-group':{},'#pd-results':{}};
 const view={querySelector:key=>fields[key]};
 const click=(pd,key)=>view.onclick({target:{closest:()=>({dataset:{pd,key:String(key)}})}});
 return {ctx,calls,view,fields,click};
}

test('A busy branch can reach each chart once, including the last page',()=>{
 const {ctx}=fixture();
 const rows=directory.index(ctx);
 const {all,pages}=directory.select(rows,{});
 assert.equal(all,250);
 assert.ok(pages>1);
 const ids=[];
 for(let page=1;page<=pages;page++){
  const r=directory.select(rows,{page});
  assert.equal(r.start,ids.length);
  ids.push(...r.items.map(item=>item.p.id));
 }
 assert.deepEqual(ids.sort((a,b)=>a-b),ctx.clinic.patients.map(p=>p.id));
 assert.equal(directory.select(rows,{page:500}).page,pages);
 for(const q of ['Өлзий бат','PT-0250','250','+976 88112211','8811-2211']){
  assert.deepEqual(directory.select(rows,{q}).items.map(item=>item.p.id),[250]);
 }
 assert.equal(directory.select(rows,{letter:'Ө'}).all,1);
});

test('Counts people once and excludes other days, cancellations and active chairs from waiting',()=>{
 const rows=directory.index(fixture().ctx);
 const today=directory.select(rows,{filter:'today'});
 assert.deepEqual([today.all,today.today,today.waiting,today.total],[250,5,2,5]);
 assert.deepEqual(today.items.map(item=>item.visit.id),[3,2,4,7,9]);
 assert.deepEqual(directory.select(rows,{filter:'waiting'}).items.map(item=>item.p.id),[2,5]);
 assert.equal(directory.select(rows,{q:'pt-0004',filter:'today'}).total,0);
});

test('Reception can register, open, book and check in an eligible appointment',async()=>{
 const {ctx,view,fields,click,calls}=fixture(),state={};
 directory.render(view,ctx,state);
 assert.match(view.innerHTML,/All patients/);
 assert.match(view.innerHTML,/Check in/);
 await click('add');
 await click('open',1);
 await click('book',250);
 for(const id of [1,2,3,4,5,6,7,8,9])await click('arrive',id);
 await click('open',999);
 assert.deepEqual(calls,[['add'],['open',1],['book',250],['arrive',3]]);
 await click('page',2);
 assert.equal(state.page,2);
 const search=fields['#pd-search'],letters=fields['#pd-group'],results=fields['#pd-results'];
 search.value='88112211';search.oninput();
 assert.equal(state.page,1);
 assert.match(results.innerHTML,/Өлзий Бат/);
 letters.value='P';letters.onchange();
 assert.match(results.innerHTML,/No patients found/);
 await click('reset');
 await click('filter','waiting');
 assert.match(results.innerHTML,/1–2 \/ 2/);
 assert.doesNotMatch(results.innerHTML,/Check in/);
});

test('Only a linked doctor can add patients and see own appointments, with no desk actions',async()=>{
 const {ctx,view,click,calls}=fixture('doctor');
 directory.render(view,ctx,{filter:'today'});
 assert.match(view.innerHTML,/Add patient/);
 assert.doesNotMatch(view.innerHTML,/Doctor B|data-pd="book"|data-pd="arrive"/);
 assert.equal(directory.select(directory.index(ctx),{}).today,4);
 await click('book',1);await click('arrive',3);await click('add');
 assert.deepEqual(calls,[['add']]);
 ctx.doctorId='missing';
 directory.render(view,ctx);
 assert.equal(view.innerHTML,'');
 assert.equal(view.onclick,null);
});

test('Billing has no phone search or visit data. Other unsupported roles have no directory.',async()=>{
 const {ctx,view,click,calls}=fixture('billing');
 directory.render(view,ctx,{filter:'waiting'});
 assert.doesNotMatch(view.innerHTML,/5550|Doctor A|Waiting|phone or chart|data-pd="add"/);
 assert.equal(directory.select(directory.index(ctx),{q:'88112211'}).total,0);
 await click('open',1);await click('book',1);await click('add');await click('arrive',3);
 assert.deepEqual(calls,[['open',1]]);
 for(const role of ['lab','stock','patient','unknown']){
  ctx.role=role;
  assert.deepEqual(directory.index(ctx),[]);
  directory.render(view,ctx);
  assert.equal(view.innerHTML,'');
 }
});

test('Mongolian labels render and patient names and search values are escaped',()=>{
 const {ctx,view}=fixture();
 ctx.mn=true;ctx.T=(_,mn)=>mn;
 ctx.clinic.patients[0].name='<img src="bad">';
 directory.render(view,ctx,{q:'"'});
 assert.match(view.innerHTML,/Бүх үйлчлүүлэгч/);
 assert.match(view.innerHTML,/&lt;img/);
 assert.doesNotMatch(view.innerHTML,/<img/);
 assert.match(view.innerHTML,/value="&quot;"/);
});
