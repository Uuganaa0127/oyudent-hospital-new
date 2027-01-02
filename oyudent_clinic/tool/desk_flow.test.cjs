'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const flow=require('../web/hub/desk-flow.js');
const en=(a,b)=>a,mn=(a,b)=>b;
function fixture(){
 const clinic={doctors:[{id:'d',name:'Dr Demo'}],patients:[{id:5,name:'Sample Five',phone:'00000005'}],
  visits:[
   {id:42,patient:5,dentist:'d',stage:'booked',start:'2026-12-19T10:00:00',minutes:30,service:'Private treatment'},
   {id:3,patient:5,dentist:'d',stage:'arrived',start:'2026-12-18T09:00:00',minutes:45},
   {id:50,patient:5,dentist:'d',stage:'booked',start:'2026-12-18T11:00:00',minutes:30},
   {id:7,patient:5,dentist:'d',stage:'cancelled',start:'2026-12-18T12:00:00',minutes:30}
  ],activeVisitIds:[3]};
 const state={revision:8,version:'1:2',day:'2026-12-18',now:'2026-12-18T10:05:02',tomorrow:'2026-12-19',
  confirmed:[42],reminded:[42],delays:[{doctor:'d',minutes:15,visits:[50]}],callbacks:[],messages:[],
  summary:{unconfirmed:0,callbacks:0,waiting:0,delayed:1,openings:0},branches:[{id:1,name:'Sample clinic'}]};
 return {clinic,state};
}
test('queue distinguishes confirmed, late, canceled and upcoming visits in order',()=>{
 const {clinic,state}=fixture(),queue=flow.queue(clinic,state);
 assert.deepEqual(queue.map(r=>[r.id,r.kind]),[[3,'followup'],[50,'delay'],[7,'followup'],[42,'reminder']]);
 assert.ok(queue.at(-1).confirmed&&queue.at(-1).reminded);
 assert.equal(queue[1].delay,15);
 assert.equal(queue[2].future,false);
 assert.doesNotMatch(JSON.stringify(queue),/Private treatment|00000005|Sample Five/);
});
test('draft rules are bilingual, specific to work type, and omit clinical/identity fields',()=>{
 for(const type of ['reminder','delay','offer','callback','followup']){
  const result=flow.draft(type,'2026-12-19 · 11:30',25,en);
  assert.doesNotMatch(result,/treatment|Demo|00000005/);
  assert.match(flow.draft(type,'2026-12-19 · 11:30',25,mn),/Сайн байна уу/);
  if(type==='delay')assert.match(result,/25 minutes/);
  if(['reminder','delay','offer'].includes(type))assert.match(result,/11:30/);
  if(type==='offer')assert.match(result,/confirm availability/);
 }
 assert.equal(flow.plus('2026-12-31T23:50',30),'2027-01-01T00:20');
});
test('overrun prompts are limited to active treatment and suppress already reported delays',()=>{
 const {clinic,state}=fixture();
 assert.deepEqual(flow.overruns(clinic,state),[]);
 state.delays=[];
 assert.deepEqual(flow.overruns(clinic,state),[{doctor:'d',minutes:20,day:state.day}]);
 clinic.activeVisitIds=[];
 assert.deepEqual(flow.overruns(clinic,state),[]);
});
test('non-reception roles cannot mount the inbox',()=>{
 for(const role of ['doctor','billing','stock','lab','patient']){
  const host={innerHTML:'pending'};
  flow.mount(host,{role,api:()=>assert.fail('unauthorized request')});
  assert.equal(host.innerHTML,'');
 }
});
test('a focused booking opens the correct draft, recording approval with metadata only',async()=>{
 const {clinic,state}=fixture(),requests=[];
 const nodes=new Map();
 function node(name){
  if(!nodes.has(name))nodes.set(name,{isConnected:true});
  return nodes.get(name);
 }
 const host={isConnected:true,setAttribute(){},removeAttribute(){},querySelector(k){
  const name=k.match(/^\[data-flow="(.+)"\]$/)?.[1];
  return name?node(name):null;
 }};
 const ctx={clinic,branch:{id:1,name:'Sample clinic'},role:'reception',T:en,E:s=>String(s),deskRevision:8,
  api:async(...args)=>{requests.push(args);return state}};
 const panel=flow.mount(host,ctx,{visit:42});
 try{
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(node('compose').innerHTML,/Sample Five/);
  assert.match(node('compose').innerHTML,/2026-12-19 · 10:00/);
  assert.doesNotMatch(node('compose').innerHTML,/Private treatment|data-flow="copy"/);
  node('draft').value='An edited draft';
  await host.onclick({target:{closest:()=>({tagName:'BUTTON',dataset:{flow:'approve'}})}});
  assert.equal(requests.length,2);
  assert.deepEqual(requests[1],['desk-flow','POST',{action:'approve',kind:'reminder',visit:42,item:0,
   patient:5,revision:8,version:'1:2',dayKey:state.day}]);
  assert.match(node('compose').innerHTML,/data-flow="copy"/);
  assert.match(node('compose').innerHTML,/An edited draft/);
  assert.ok(panel.dirty());
 }finally{panel.unmount()}
});
