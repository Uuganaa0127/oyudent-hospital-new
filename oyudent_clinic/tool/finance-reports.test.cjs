'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {snapshot,csv,render,closeStatus,closeCsv,reconcile}=require('../web/hub/finance-reports.js');

const fixture={
 today:'2027-01-15',
 invoices:[
  {id:41,date:'2026-12-01',amount:100000,description:'SECRET treatment',installments:[
    {amount:40000,due:'2026-12-04'},{amount:40000,due:'2027-01-07'},{amount:20000,due:'2027-01-15'}]},
  {id:42,date:'2027-01-05',amount:20000,installments:[{amount:20000,due:'2027-01-05'}]},
  {id:43,date:'2027-01-20',amount:40000,due:'2027-01-20'}
 ],
 payments:[
  {id:7,invoice:41,date:'2026-12-14',amount:10000,method:'Cash'},
  {id:8,invoice:41,date:'2026-12-19',amount:5000,method:'Cash'},
  {id:9,invoice:41,date:'2027-01-07',amount:35000,method:'Card',actor:'SECRET clinician',reference:'=1+1'},
  {id:10,invoice:42,date:'2027-01-08',amount:8000,method:'Bank transfer'},
  {id:11,invoice:43,date:'2027-01-20',amount:40000,method:'Cash'}
 ],
 expenses:[
  {id:4,date:'2026-12-04',amount:90000,method:'Payable',due:'2027-01-06',status:'paid',paid:90000,balance:0,supplier:'SECRET supplier',
   settlements:[{date:'2026-12-10',amount:15000,method:'Cash'},{date:'2027-01-03',amount:30000,method:'Card'},{date:'2027-01-16',amount:45000,method:'Other'}]},
  {id:5,date:'2027-01-14',amount:8000,method:'Cash',due:'',settlements:[{date:'2027-01-14',amount:8000,method:'Cash'}]},
  {id:6,date:'2027-01-01',amount:7000,method:'Payable',due:'2027-01-20',settlements:[]}
 ]
};

test('month to date compares equal elapsed days across the year boundary',()=>{
 const s=snapshot(fixture);
 assert.equal(s.month,'2027-01');
 assert.equal(s.previousEnd,'2026-12-15');
 assert.deepEqual(s.now,{invoiced:20000,received:43000,spent:38000,net:5000});
 assert.deepEqual(s.previous,{invoiced:100000,received:10000,spent:15000,net:-5000});
 assert.deepEqual(s.mix,{Cash:0,Card:35000,'Bank transfer':8000,Other:0});
 assert.deepEqual(s.ar,[20000,42000,0,0,0]);
 assert.deepEqual(s.ap,[7000,45000,0,0,0]);
 assert.deepEqual(s.due,{collections:62000,bills:45000});
 assert.equal(s.ledger.length,4);
 assert.equal(s.ledger[0].date,'2027-01-14');
});
test('closed month disregards subsequent payments and supplier settlements',()=>{
 const s=snapshot(fixture,'2026-12');
 assert.equal(s.cutoff,'2026-12-31');
 assert.equal(s.previousEnd,'2026-11-30');
 assert.deepEqual(s.now,{invoiced:100000,received:15000,spent:15000,net:0});
 assert.deepEqual(s.ar,[60000,25000,0,0,0]);
 assert.deepEqual(s.ap,[75000,0,0,0,0]);
 assert.deepEqual(s.due,{collections:25000,bills:0});
 assert.equal(s.ledger.length,3);
});
test('receivables age per installment, earliest applied first, including 30-day cutoffs',()=>{
 const today='2026-06-30';
 const installments=[0,1,30,31,60,61,90,91].map(days=>({due:new Date(Date.parse(today)-days*86400000).toISOString().slice(0,10),amount:100}));
 const original=JSON.stringify(installments);
 const s=snapshot({today,invoices:[{id:1,amount:800,date:'2026-01-01',installments}],payments:[{invoice:1,date:today,amount:25,method:'Cash'}]});
 assert.equal(s.previousEnd,'2026-05-31');
 assert.deepEqual(s.ar,[100,200,200,200,75]);
 assert.equal(JSON.stringify(installments),original);
});
test('missing or future months default to current period and empty branch shows zero totals',()=>{
 const s=snapshot({today:'2024-03-30'},'2027-01');
 assert.equal(s.month,'2024-03');
 assert.equal(s.previousEnd,'2024-02-29');
 assert.deepEqual(s.now,{invoiced:0,received:0,spent:0,net:0});
 assert.deepEqual(s.ledger,[]);
 assert.equal(snapshot({today:'2024-03-30'},'blah').month,'2024-03');
});
test('cashbook export uses restricted fields, neutralizes spreadsheet formulas and excludes names',()=>{
 const current=snapshot(fixture);
 const data=csv(current.ledger);
 assert.equal(data[0],'\uFEFF');
 assert.equal(data.split('\r\n').length,6);
 assert.match(data,/"Payment #9","Card","35000",""/);
 assert.match(data,/"Expense #4","Card","","30000"/);
 assert.doesNotMatch(data,/SECRET|=1\+1/);
 const mn=csv(current.ledger,(_,mn)=>mn);
 assert.match(mn,/Төлбөр #9/);
 assert.match(mn,/Карт/);
 const injection=csv([{kind:'spent',date:' =2+2',method:'=1',amount:'@evil',id:'name'}]);
 assert.match(injection,/"' =2\+2"/);
 assert.match(injection,/"'@evil"/);
 assert.doesNotMatch(injection,/=1|name/);
});
test('dates with explicit time zones use the PC reporting day like Hospital Operations',()=>{
 const localNoon=new Date(2027,0,1,12);
 const localLate=new Date(2026,11,31,23,59);
 const s=snapshot({today:'2027-01-01',payments:[
  {date:localNoon.toISOString(),amount:3,method:'Cash'},
  {date:localLate.toISOString(),amount:9,method:'Card'}
 ]});
 assert.equal(s.now.received,3);
 assert.equal(s.ledger[0].date,'2027-01-01');
});
test('opening cash, negative bank net, missing and offsetting counts are distinct',()=>{
 const movements={Cash:{received:12000,spent:7000,entries:2},'Bank transfer':{received:0,spent:8000,entries:1}};
 const actual={'Cash':54900,Card:100,'Bank transfer':-8000,Other:0};
 const rows=reconcile(movements,50000,actual);
 assert.deepEqual(rows.map(r=>r.expected),[55000,0,-8000,0]);
 assert.deepEqual(rows.map(r=>r.gap),[-100,100,0,0]);
 assert.equal(reconcile(movements,'',actual)[0].gap,null);
 assert.deepEqual(reconcile(movements,'0',{Cash:-1,Card:'','Bank transfer':-0.5}).map(r=>r.gap),[null,null,null,null]);
 const count={date:'2027-01-10',id:4,movements,opening:50000,actual,difference:Object.fromEntries(rows.map(r=>[r.method,r.gap])),
   actor:'SECRET',note:'=SECRET'};
 assert.equal(closeStatus(null),'open');
 assert.equal(closeStatus(count),'variance');
 assert.equal(closeStatus({...count,changed:true}),'changed');
 assert.equal(closeStatus({...count,difference:{Cash:0,Card:0,Other:0,'Bank transfer':0}}),'matched');
 const result=closeCsv(count);
 assert.match(result,/"Cash","50000","12000","7000","55000","54900","-100"/);
 assert.match(result,/"Bank transfer","","0","8000","-8000","-8000","0"/);
 assert.doesNotMatch(result,/SECRET/);
 assert.match(closeCsv(count,(_,mn)=>mn),/Тулгалтын дугаар/);
});
test('renders both languages and pages large cashbooks without using HTML injection',()=>{
 class Element {
   constructor(tag){this.tag=tag;this.children=[];this.dataset={}}
   append(...nodes){this.children.push(...nodes)}
   replaceChildren(...nodes){this.children=nodes}
   setAttribute(key,value){this[key]=value}
   walk(){return [this,...this.children.flatMap(n=>n.walk())]}
 }
 global.document={createElement:tag=>new Element(tag)};
 try{
  for(const mongolian of [true,false]){
   const root=new Element('section'),seen=[];
   const payments=Array.from({length:17},(_,i)=>({...fixture.payments[2],id:i+1,amount:1}));
   const tasks=[];
   render(root,{...fixture,payments,t:(en,mn)=>mongolian?mn:en,onMonth:m=>seen.push(m),movements:{},onTask:k=>tasks.push(k)});
   root.walk().find(n=>n.className==='fr-tasks').children.forEach(b=>b.onclick());
   assert.deepEqual(tasks,['collections','expenses','reconcile']);
   const find=tag=>root.walk().find(n=>n.tag===tag);
   assert.equal(find('tbody').children.length,15);
   const pager=root.walk().find(n=>n.className==='fr-pager');
   pager.children[2].onclick();
   assert.equal(find('tbody').children.length,4); // 17 payments plus two settlements, 15 on page one
   assert.ok(root.walk().some(n=>n.textContent===(mongolian?'Төлбөр #1':'Payment #1')));
   assert.ok(!root.walk().some(n=>String(n.textContent).includes('SECRET')));
   const month=find('input');month.value='2026-12';month.onchange();
   assert.deepEqual(seen,['2026-12']);
   assert.ok(!root.walk().some(n=>n.className==='fr-tasks'));
   assert.equal(find('tbody').children.length,1);
  }
 }finally{delete global.document}
});
