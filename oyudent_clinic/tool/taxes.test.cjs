'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const tx=require('../web/hub/taxes.js');
test('positive amounts and rates never silently truncate invalid input',()=>{
 assert.equal(tx.amount('12,345,678.90'),12345678.9);
 for(const bad of ['', '  ','1,23','7.001','-1','1e6','∞','12.30%','10000000000000'])assert.equal(tx.amount(bad),null);
 assert.equal(tx.amount('100.01',100),null);
 assert.equal(tx.percent(20.1,5),1.01);
 assert.equal(tx.percent(1000,null),null);
});
test('VAT requires an explicit selection and reconciles exact cents',()=>{
 assert.equal(tx.vat(120000,''),null);
 assert.deepEqual(tx.vat(110000,'included'),{net:100000,tax:10000,gross:110000});
 assert.deepEqual(tx.vat(100000,'excluded'),{net:100000,tax:10000,gross:110000});
 assert.deepEqual(tx.vat(119,'included'),{net:108.18,tax:10.82,gross:119});
 for(const mode of ['free','unregistered'])assert.deepEqual(tx.vat(110000,mode),{net:110000,tax:0,gross:110000});
});
test('2027 PIT and CIT use progressive bands only on entered taxable income',()=>{
 assert.equal(tx.annual(null,'pit'),null);
 for(const [income,tax] of [[0,0],[9504000,0],[9504010,1],[120000000,11049600],[120000100,11049615],[180000000,20049600],[180000100,20049620]]){
  assert.equal(tx.annual(income,'pit'),tax);
 }
 for(const [income,tax] of [[0,0],[6000000000,600000000],[6000000100,600000015],[10000000000,1200000000],[10000000100,1200000025]]){
  assert.equal(tx.annual(income,'cit'),tax);
 }
});
test('2027 insurance bases and manual health rates stay separate',()=>{
 assert.deepEqual(tx.insurance(1000000,2000000,10.4,1.5,2),{
  social:95000,company:208000,health:15000,companyHealth:40000,employeeTotal:110000,employerTotal:248000});
 assert.equal(tx.insurance(0,1000000,11.3,null,null).company,113000);
 assert.equal(tx.insurance(0,1000000,12.3,null,null).company,123000);
 const unknown=tx.insurance(1000000,2000000,null,null,null);
 for(const k of ['employeeTotal','employerTotal','company','health','companyHealth'])assert.equal(unknown[k],null);
});
function sample(){
 const today='2027-01-31';
 const invoices=Array.from({length:9},(_,i)=>({id:i+1,date:i===0?'2026-12-20':today,amount:11000,description:'private'}));
 const payments=invoices.map(({id})=>({invoice:id,amount:id===9?100:11000}));
 const receipts=['issued','issued','queued','draft','unknown','cancelled','issued','issued'].map((status,i)=>({
  invoice:i+1,amount:11000,taxType:i===1?'VAT_FREE':'VAT_ABLE',totalVAT:i===1?0:1000,status,
  updatedAt:i===7?'2027-02-01':today,result:{qrData:'sensitive'}}));
 return {today,invoices,payments,receipts};
}
test('issue date and invoice date reconcile independently without names or codes',()=>{
 const data=sample();
 const s=tx.reconcile(data,'2027-01');
 assert.deepEqual(s.sales.all,{count:3,gross:33000,tax:2000});
 assert.deepEqual(s.sales.free,{count:1,gross:11000,tax:0});
 assert.equal(s.rows.issued.count,3);
 for(const key of ['missing','check','draft','queued','open'])assert.equal(s.rows[key].count,1);
 assert.deepEqual(s.attention,[5,6]);
 assert.doesNotMatch(JSON.stringify(s),/sensitive|private/);
 assert.equal(tx.reconcile(data,'2027-02').sales.all.tax,1000);
 assert.equal(tx.reconcile({journal:[{kind:'invoice',date:data.today,id:8,amount:200}]},'2027-01').rows.missing.count,1);
 assert.throws(()=>tx.reconcile(data,'2027-99'),RangeError);
});
test('worksheet is bilingual and a new month does not retain an old input credit',()=>{
 const mock=()=>({
  nodes:{},setAttribute(){},value:'',
  querySelector(selector){
   return this.nodes[selector]??={value:selector==='[data-tx="month"]'?'2027-01':'',setAttribute(){}};
  }
 });
 global.document={createElement:mock};
 try{
  for(const mn of [false,true]){
   let root;
   tx.render({replaceChildren:node=>{root=node}},sample(),(en,mon)=>mn?mon:en);
   assert.match(root.innerHTML,mn?/НӨАТ-ын тулгалт/:/Monthly VAT check/);
   assert.doesNotMatch(root.innerHTML,/sensitive|private/);
   const credit=root.querySelector('[data-tx="credit"]'),net=root.querySelector('[data-out="net"]');
   credit.value='200.25';root.oninput({target:credit});assert.equal(net.textContent,'1,799.75 ₮');
   const month=root.querySelector('[data-tx="month"]');
   month.value='2027-02';root.oninput({target:month});assert.equal(credit.value,'');assert.equal(net.textContent,'—');
  }
 }finally{delete global.document}
});
