'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {counts,requests,available,unlinked,valid}=require('../web/hub/doctors.js');
const code='aFakeSingleUseInvitation';
const doc={id:'d1',name:'Dr <L>',room:'B',specialty:'Pediatric',phone:'123',email:'l@example.org'};
const sample={id:19,user:'drl',branch:1,branchName:'Main',mode:'inbox',name:'Dr L',room:'B',
  status:'pending',expires:'2100-01-01T00:00:00Z',created:'2026-09-20T00:00:00Z'};
const account={branch:1,active:true,role:'doctor',user:'drl'};
test('only show open bookings for this doctor in the local calendar day and future',()=>{
 const v={dentist:'d1',start:'2026-01-01T00:00:00',stage:'booked'};
 const map=counts({visits:[v,{...v,stage:'arrived'},{...v,stage:'cancelled'},{...v,stage:'done'},
  {...v,start:'2025-12-31T23:59:59'},{...v,start:'invalid'},{...v,start:'2026-01-02T00:00:00'},{...v,dentist:'d2'}]},
  new Date(2026,0,1,12));
 assert.deepEqual(map.get('d1'),{today:2,later:1});
 assert.deepEqual(map.get('d2'),{today:1,later:0});
});
test('directory, inbox and login options respect recipient, branch, role, activation and expiry',()=>{
 const c={branch:{id:1},user:'DRL',role:'doctor',doctorRequests:[sample,{...sample,user:'c'},{...sample,mode:'code'},{...sample,branch:2}],
  accounts:[account,{...account,role:'admin'},{...account,active:false},{...account,branch:2}]};
 assert.deepEqual(requests(c),[sample]);
 assert.equal(requests({...c,role:'admin'}).length,3);
 assert.equal(requests({...c,role:'reception'}).length,0);
 assert.deepEqual(available(c,[sample]),[]);
 const expired={...sample,expires:'2001-01-01T00:00:00Z'};
 assert.equal(valid(expired),'expired');
 assert.deepEqual(available(c,[expired]),[account]);
 assert.deepEqual(available(c,[{...expired,status:'approved'}]),[]);
});
test('existing profiles are excluded while linked or reserved',()=>{
 const c={clinic:{doctors:[doc]}};
 for(const status of ['pending','approved'])assert.deepEqual(unlinked(c,[{...sample,status,doctorId:'d1'}]),[]);
 for(const status of ['declined','expired','cancelled'])assert.deepEqual(unlinked(c,[{...sample,status,doctorId:'d1'}]),[doc]);
});

// Drive the actual UI callbacks with isolated, in-memory controls and API stubs.
function run(mode,context={},responses=[]){
 const attrs=new Set(),calls=[],view={
  set innerHTML(value){this.html=value;this.controls=new Map()},
  querySelector(k){
   if(!this.controls.has(k))this.controls.set(k,{value:k==='[name=mode]'?'code':'',parentElement:{}});
   return this.controls.get(k);
  },
  querySelectorAll(){return []},isConnected:true,contains(){return false},
  setAttribute(k){attrs.add(k)},removeAttribute(k){attrs.delete(k)},hasAttribute(k){return attrs.has(k)},
  toggleAttribute(k,on){if(on)attrs.add(k);else attrs.delete(k)}
 };
 const sandbox={document:{createElement(){return view}},confirm:()=>true,FormData:class{constructor(f){return Object.entries(f)}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../web/hub/doctors.js'),'utf8'),sandbox);
 const host={replaceChildren(n){assert.equal(n,view)}};
 const c={branch:{id:1},role:'admin',clinic:{doctors:[doc]},openBookings:id=>calls.push(['book',id]),
  onChanged:()=>calls.push(['changed']),onClose:user=>calls.push(['close',user]),
  api:async(path,method,body)=>{calls.push([path,method,JSON.parse(JSON.stringify(body))]);return responses.shift()},...context};
 sandbox.OyudentDoctors[mode](host,c);
 return {view,attrs,calls,query:k=>view.querySelector(k),click:(di,i=0)=>view.onclick({preventDefault(){},target:{closest:()=>({dataset:{di,i}})}}),
  submit:async target=>{view.onsubmit({target,preventDefault(){}});await new Promise(resolve=>setImmediate(resolve))}};
}
test('the administrator can update a specialty from a booking profile without issuing a new invitation',async()=>{
 const changes=[];
 const result=run('render',{commit:async(k,rows)=>changes.push([k,JSON.parse(JSON.stringify(rows))])});
 assert.match(result.query('.di-list').innerHTML,/data-di="specialty"/);
 result.click('specialty');
 assert.match(result.view.html,/Edit specialty/);
 await result.submit({specialty:' Orthodontics ',name:'Do not change',room:'C'});
 assert.deepEqual(changes,[['doctors',[{id:doc.id,specialty:'Orthodontics'}]]]);
 assert.deepEqual(result.calls,[]);
 const pending=run('render',{commit:()=>assert.fail('pending invitation'),doctorRequests:[{...sample,doctorId:doc.id}]});
 assert.doesNotMatch(pending.query('.di-list').innerHTML,/data-di="specialty"/);
});
test('admin can open bookings, tie a login to existing bookings and access a code once',async()=>{
 const result={request:{...sample,mode:'code'},code};
 const {view,attrs,calls,query,click,submit}=run('render',{},[result]);
 assert.match(query('.di-list').innerHTML,/Dr &lt;L&gt;/);
 assert.match(query('.di-list').innerHTML,/aria-label="Bookings → · Dr &lt;L&gt;"/);
 click('book');assert.deepEqual(calls.shift(),['book','d1']);
 click('invite');assert.ok(attrs.has('data-invite-busy'));
 const roster=query('[name=doctorId]');roster.value='d1';roster.onchange();
 assert.equal(query('[name=name]').value,doc.name);
 assert.equal(query('[name=room]').readOnly,true);
 assert.equal(query('[name=specialty]').readOnly,false);
 await submit({...doc,name:'Bad name',room:'Wrong room',mode:'code',login:'drx',doctorId:'d1'});
 const {id,...profile}=doc;
 assert.deepEqual(calls.shift(),['doctor-requests','POST',{...profile,user:'drx',doctorId:id}]);
 assert.equal(query('.di-code').value,code);
 assert.ok(!result.code&&!view.html.includes(code));
 click('done');assert.equal(view.html,'');assert.ok(!attrs.has('data-invite-busy'));
 assert.deepEqual(calls,[['changed']]);
});
test('public preview and approval post only allowed contact fields, with password confirmation',async()=>{
 const {view,calls,click,submit,query}=run('join',{role:undefined},[{request:sample},{status:'approved'}]);
 await submit({code:' '+code+' '});
 assert.deepEqual(calls.shift(),['doctor-invitation/preview','POST',{code}]);
 assert.ok(!view.html.includes(code));
 const password='a placeholder password';
 await submit({...doc,password,confirmation:'mistyped'});
 assert.equal(calls.length,0);assert.match(query('.di-error').textContent,/match/);
 await submit({...doc,password,confirmation:password});
 const {email,specialty,phone}=doc;
 assert.deepEqual(calls.shift(),['doctor-invitation/respond','POST',{code,decision:'approved',password,profile:{email,specialty,phone}}]);
 click('login');assert.deepEqual(calls,[['close','drl']]);
});
test('doctor can decline an inbox request without sending profile, username or password',async()=>{
 const {view,click,calls}=run('inbox',{role:'doctor',user:'drl',doctorRequests:[sample]},[{status:'declined'}]);
 click('review');assert.doesNotMatch(view.html,/password/);
 click('decline');await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[['doctor-requests/respond','POST',{id:sample.id,decision:'declined'}],['changed']]);
});
test('existing login receives an inbox invitation without revealing a code and can approve its own profile',async()=>{
 const admin=run('render',{startInvite:true,accounts:[account]},[{request:sample}]);
 const mode=admin.query('[name=mode]');
 mode.value='inbox';mode.onchange();
 assert.equal(admin.query('[name=login]').disabled,true);
 assert.equal(admin.query('[name=existing]').disabled,false);
 const {id,...profile}=doc;
 await admin.submit({...profile,existing:'drl',mode:'inbox'});
 assert.deepEqual(admin.calls.shift(),['doctor-requests','POST',{...profile,user:'drl'}]);
 assert.doesNotMatch(admin.view.html,/di-code/);
 const inbox=run('inbox',{role:'doctor',user:'drl',doctorRequests:[sample]},[{status:'approved'}]);
 inbox.click('review');
 await inbox.submit({...doc,user:'someone-else',doctorId:'d2',password:'rejected'});
 const {email,specialty,phone}=doc;
 assert.deepEqual(inbox.calls,[['doctor-requests/respond','POST',{id:19,decision:'approved',profile:{email,specialty,phone}}],['changed']]);
});
test('failed code review stays on the form with a recoverable error and no reflected code',async()=>{
 const {view,submit,query}=run('join',{api:async()=>{throw Object.assign(new Error(code),{status:404})}});
 await submit({code});
 assert.match(query('.di-error').textContent,/Check the code/);
 assert.ok(!view.html.includes(code));
 assert.ok(!view.hasAttribute('aria-busy'));
});
test('Mongolian shortcut, immediate invite, permission denied and cancellation',async()=>{
 const {view}=run('render',{startInvite:true,mn:true});
 assert.match(view.html,/Эмч урих/);
 assert.equal(run('render',{role:'doctor'}).view.textContent,'Access denied');
 const {click,calls}=run('render',{doctorRequests:[sample]},[{}]);
 click('cancel');assert.deepEqual(calls,[]);
 click('cancel');await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[['doctor-requests/cancel','POST',{id:19}],['changed']]);
});
