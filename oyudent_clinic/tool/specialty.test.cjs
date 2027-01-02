'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {workspace,dock}=require('../web/hub/launcher.js');
const en=s=>s,mn=(_,s)=>s;
function menu(specialty,role='doctor',linked=true,T=en){
 // An older host may advertise every service even for clinical accounts.
 return workspace(role,linked,['appointments','lab','stock'],T,true,true,true,true,true,true,true,specialty);
}
test('a linked dentist gets one studio matching the profile specialty',()=>{
 for(const [specialty,id,label] of [
  ['Orthodontics','ortho','Ortho Studio'],
  ['  ORTHO  ','ortho','Ortho Studio'],
  ['Гажиг засал','ortho','Ortho Studio'],
  ['Prosthodontics','cad','Oyudent CAD'],
  ['TMJ/TMD','jaw','Jaw Studio'],
  ['Cosmetic dentistry','smile','Smile AI']
 ]){
  const model=menu(specialty);
  assert.equal(model.studioId,id,specialty);
  assert.equal(model.names.specialty,label,specialty);
 }
});
test('the specialty shortcut stays visible and other clinical tools stay reachable in either language',()=>{
 for(const T of [en,mn]){
  const model=menu('Orthodontics','doctor',true,T);
  for(const width of [360,1600]){
   const rail=dock(model,'specialty',width,{T,E:en},name=>name);
   const primary=rail.split('id="dockExtra"')[0];
   assert.match(primary,/<button [^>]*data-do="specialty" data-id="specialty"/);
   assert.ok(primary.includes('<span>'+model.names.specialty+'</span>'));
   const ids=Array.from(rail.matchAll(/data-do="(?:nav|specialty)" data-id="(\w+)"/g),m=>m[1]);
   assert.deepEqual(ids.sort(),['appointments','operations','overview','passports','patients','specialty','studios']);
  }
 }
});
test('specialty cannot promote a tool for another role, an unlinked account or an unrelated profile',()=>{
 for(const model of [
  ...['admin','reception','billing','stock','lab'].map(role=>menu('Orthodontics',role)),
  menu('Orthodontics','doctor',false),
  ...[undefined,'','General dentistry','Orthopedic surgery','Cardiology'].map(s=>menu(s))
 ]){
  assert.equal(model.names.specialty,undefined);
  assert.ok(model.studioId==null);
 }
});
