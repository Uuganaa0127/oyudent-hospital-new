'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/hub/supply.js'),'utf8');
const ops=require('../web/hub/ops.js');

function fixture(role='admin',mn=false){
 const today='2027-01-01';
 const lot={id:1,material:'Gloves',unit:'box',lot:'Lot <One>',minimum:4,quantity:2,expiry:'2027-01-14',received:'2026-10-10'};
 const order={id:7,material:' gloves ',unit:'Box',quantity:6,received:2,status:'partial',expected:'2026-12-30',createdAt:today,
  supplier:'<Supplier>',note:'Admin note',requestedBy:'User',history:[{action:'receive',lot:'LOT <X>',expiry:'2028-01-01',
   quantity:2,at:today,actor:'Clerk'}]};
 const state={version:4,revision:18,today,orders:[order],stock:[lot,{...lot,id:2,quantity:98,lot:'Old',expiry:'2026-12-31'}],
  usage:[{stock:1,kind:'Use',delta:-10,on:'2026-12-29'},{stock:1,kind:'Discard',delta:-20,on:'2026-12-30'}]};
 const nodes=new Map(),posts=[],errors=[],notices=[];
 class Node{
  isConnected=true;open=false;
  setAttribute(name,value){this[name]=value}
  querySelector(query){if(!nodes.has(query))nodes.set(query,new Node());return nodes.get(query)}
  close(){this.open=false}
  remove(){this.isConnected=false}
  focus(){}
 }
 let pane,modal,calls=0,openStock=0;
 const window={OyudentOps:ops};
 vm.runInNewContext(source,{document:{createElement:()=>new Node()},window});
 const ctx={role,mn,doctorId:role==='doctor'?1:null,T:(en,mo)=>mn?mo:en,
  E:s=>String(s??'').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
  supplyRequest:async body=>{calls++;if(body)posts.push({...body});return structuredClone(state)},
  openStock:()=>openStock++,error:e=>errors.push(e),notice:n=>notices.push(n),
  modal:(title,content,ok,submit)=>{
   const d=modal=Object.assign(new Node(),{title,content,ok,open:true});
   d.save=async fields=>{await submit(fields);d.close()};
   return d;
  }};
 const api=window.OyudentSupply;
 return {ctx,state,order,posts,errors,notices,api,
  mount:()=>api.mount(ctx,{replaceChildren:n=>{pane=n}}),
  get pane(){return pane},get dialog(){return modal},get calls(){return calls},get stockVisits(){return openStock},
  list:()=>pane.querySelector('#sp-results').innerHTML,
  click:(sp,id='')=>pane.onclick({target:{closest:()=>({dataset:{sp,id:String(id)}})}}),
  type:value=>pane.oninput({target:{id:'sp-search',value}}),
  select:(name,value)=>pane.onchange({target:{id:'sp-'+name,value}})};
}

test('A low material is searchable by phone reference including when a purchase is pending',async()=>{
 const h=fixture();h.state.lowReferences={'1':'83ABED'};await h.mount();
 h.type('#83abed');assert.match(h.list(),/Low stock #83ABED/);
 h.type('83ABED');assert.match(h.list(),/Gloves/);
 h.type('');h.select('filter','low');assert.match(h.list(),/Gloves/);
 h.state.stock[0].quantity=5;await h.click('reload');assert.doesNotMatch(h.list(),/83ABED/);
});

test('Forecast excludes expired stock, deducts outstanding balances and filters locally',async()=>{
 const h=fixture();await h.mount();
 assert.match(h.list(),/2 \/ 9/);
 assert.match(h.list(),/\+3 box/); // 5 projected + 4 minimum − 2 usable − 4 outstanding.
 assert.doesNotMatch(h.list(),/data-sp="suggest"/);
 h.select('days','7');assert.match(h.list(),/\+1 box/);
 h.click('tab','watch');assert.match(h.list(),/Lot &lt;One&gt;/);assert.match(h.list(),/Expired/);
 h.select('filter','expired');assert.doesNotMatch(h.list(),/One/);
 h.type('other');assert.match(h.list(),/No matches/);
 h.click('clear');h.click('stock');assert.equal(h.stockVisits,1);assert.equal(h.calls,1);
});

test('Reception requests only, with no privileged metadata even from a stale manager snapshot',async()=>{
 const h=fixture('reception');await h.mount();h.click('tab','orders');
 assert.doesNotMatch(h.list(),/Supplier|data-sp="receive"/);
 h.click('receive',7);assert.equal(h.dialog,undefined);
 h.click('details',7);assert.doesNotMatch(h.dialog.content,/Supplier|Admin note|Clerk|cancel|User/);h.dialog.close();
 h.click('request');
 await assert.rejects(h.dialog.save({material:'GLOVES',unit:'box',quantity:'5'}),/open order/);
 await h.dialog.save({material:'Resin',unit:'ml',quantity:'50',note:''});
 assert.deepEqual(h.posts,[{action:'request',version:4,material:'Resin',unit:'ml',quantity:50,note:''}]);
 for(const role of ['doctor','lab','billing']){
  const denied=fixture(role);await denied.mount();assert.equal(denied.calls,0);
 }
});

test('Reception requests materials and returns to the desk without ledger or order controls',async()=>{
 const h=fixture('reception');let returned=0;
 h.ctx.returnToDesk=()=>returned++;
 await h.mount();
 assert.match(h.pane.innerHTML,/Back to Front desk/);
 assert.doesNotMatch(h.pane.innerHTML,/data-sp="stock"/);
 h.click('stock');assert.equal(h.stockVisits,0);
 h.click('tab','orders');
 assert.doesNotMatch(h.list(),/Supplier|data-sp="(order|receive|approve|cancel)"/);
 h.click('request');
 await h.dialog.save({material:'Resin',unit:'ml',quantity:'50',note:''});
 assert.deepEqual(h.posts,[{action:'request',version:4,material:'Resin',unit:'ml',quantity:50,note:''}]);
 h.click('desk');assert.equal(returned,1);
});

test('Approvals are admin only, stock records orders and receipts against the latest version',async()=>{
 const staff=fixture('stock');staff.order.status='requested';await staff.mount();
 staff.click('tab','orders');staff.click('approve',7);
 assert.equal(staff.dialog,undefined);assert.doesNotMatch(staff.list(),/data-sp="approve"/);
 const h=fixture();h.order.status='requested';await h.mount();
 h.click('tab','orders');h.click('approve',7);
 h.order.status='approved';h.state.version++;await h.dialog.save({});
 h.click('order',7);h.order.status='ordered';h.state.version++;
 await h.dialog.save({supplier:'Vendor',expected:'2027-01-03'});
 assert.deepEqual(h.posts,[{id:7,action:'approve',version:4},{id:7,action:'order',version:5,supplier:'Vendor',expected:'2027-01-03'}]);
 staff.order.status='partial';await staff.click('reload');staff.click('receive',7);
 assert.match(staff.dialog.content,/max="4"/);
 const lot=staff.dialog.querySelector('[name=lot]');lot.value=' lot <ONE> ';lot.oninput();
 assert.equal(staff.dialog.querySelector('[name=minimum]').disabled,true);
 staff.state.version=5;staff.order.received=4;
 await staff.dialog.save({quantity:'2',lot:'Lot <One>',expiry:'2027-01-14'});
 staff.click('receive',7);assert.match(staff.dialog.content,/max="2"/);
 staff.state.version=6;staff.order.received=6;staff.order.status='received';
 await staff.dialog.save({quantity:'2',lot:'L2',expiry:'2028-03-01',minimum:'3'});
 assert.deepEqual(staff.posts,[{id:7,version:4,action:'receive',quantity:2,lot:'Lot <One>',expiry:'2027-01-14'},
  {id:7,version:5,action:'receive',quantity:2,lot:'L2',expiry:'2028-03-01',minimum:3}]);
 assert.match(staff.list(),/6 \/ 6/);
 staff.click('details',7);assert.match(staff.dialog.content,/LOT &lt;X&gt;/);assert.doesNotMatch(staff.dialog.content,/data-sp="cancel"/);
});

test('Cancel requires confirmation, then reopens recommendations with no pending deduction',async()=>{
 const h=fixture();await h.mount();h.click('details',7);
 h.dialog.querySelector('[data-sp=cancel]').onclick();
 assert.match(h.dialog.content,/Received lots stay/);assert.equal(h.posts.length,0);
 h.order.status='cancelled';h.state.version++;await h.dialog.save({});
 assert.deepEqual(h.posts,[{action:'cancel',version:4,id:7}]);
 h.click('tab','plan');assert.match(h.list(),/\+7 box/);h.click('suggest',0);
 assert.match(h.dialog.content,/value="7"/);
});

test('Conflict or ambiguous receipt clears stale controls until refresh',async()=>{
 for(const status of [409,0]){
  const h=fixture();await h.mount();const get=h.ctx.supplyRequest;
  h.ctx.supplyRequest=async()=>{throw Object.assign(Error('Failed'),{status})};
  h.click('receive',7);await h.dialog.save({quantity:'2',lot:'X',expiry:'2029-01-01',minimum:''});
  assert.match(h.pane.innerHTML,/Refresh/);assert.doesNotMatch(h.pane.innerHTML,/data-sp="request"/);
  h.ctx.supplyRequest=get;await h.click('reload');assert.match(h.pane.innerHTML,/Smart Supply/);
  h.ctx.supplyRequest=async()=>{throw Object.assign(Error('Denied'),{status:403})};
  await h.click('reload');assert.equal(h.errors.length,1);assert.equal(h.pane.isConnected,false);
 }
});

test('Unmount during a save prevents duplicate actions and keeps a later session untouched',async()=>{
 const h=fixture('stock',true);await h.mount();assert.match(h.pane.innerHTML,/Ухаалаг хангамж/);
 let resolve,calls=0;h.ctx.supplyRequest=()=>{calls++;return new Promise(r=>{resolve=r})};
 h.click('receive',7);
 const stale=h.dialog,fields={quantity:'2',lot:'L3',expiry:'2028-01-01',minimum:''};
 const pending=stale.save(fields);await stale.save(fields);assert.equal(calls,1);
 h.api.unmount();assert.equal(h.pane.onclick,null);
 resolve(h.state);await pending;await stale.save(fields);assert.equal(calls,1);assert.equal(h.notices.length,0);
});
