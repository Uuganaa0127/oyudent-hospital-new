'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../web/hub/model.js');

test('admin specialty changes use the roster ID and preserve bookings, profile fields and the original snapshot',()=>{
 const c=M.seed(true);
 const id='member-24';
 const prior={...c.doctors[1],id,name:c.doctors[0].name,phone:'00000000',email:'demo@example.invalid'};
 c.doctors[1]=prior;
 c.visits[1].dentist=id;
 const original=structuredClone(c);
 const next=M.apply(c,{doctors:[{id,specialty:'  Гажиг засал  '}]},'admin');
 const expected=structuredClone(original);
 expected.doctors[1].specialty='Гажиг засал';
 assert.deepEqual(c,original);
 assert.deepEqual(M.decode(M.encode(next)),expected);
 const cleared=M.apply(next,{doctors:[{id,specialty:''}]},'admin');
 assert.equal(cleared.doctors[1].specialty,'');
 assert.equal(next.doctors[1].specialty,'Гажиг засал');
});

test('no other role can change a specialty, including the linked dentist',()=>{
 const c=M.seed(false),id=c.doctors[0].id;
 for(const role of ['doctor','reception','lab','stock','billing','patient']){
  assert.throws(()=>M.apply(c,{doctors:[{id,specialty:'Orthodontics'}]},role,id),/Access denied/);
 }
});

test('specialty edits cannot add or replace doctors, change chairs or submit malformed data',()=>{
 const c=M.seed(false),row={id:c.doctors[0].id,specialty:'Orthodontics'};
 const save=doctors=>M.apply(c,{doctors},'admin');
 for(const input of [null,row,[],[null],[row,row],[row,{...row,id:c.doctors[1].id}],
    [{id:row.id}],[{...row,id:1}],[{...row,id:'other-branch'}],[{...row,room:'Chair 2'}],
    [{...row,name:'Replacement'}],[{...row,role:'admin'}]])assert.throws(()=>save(input),/doctor/);
 for(const specialty of [undefined,null,[],false,1,'Ortho\nCAD','Ortho\u0000','x'.repeat(121)]){
  assert.throws(()=>save([{...row,specialty}]),/120 printable/);
 }
 assert.equal(save([{...row,specialty:'x'.repeat(120)}]).doctors[0].specialty.length,120);
 assert.deepEqual(c,M.seed(false));
});
