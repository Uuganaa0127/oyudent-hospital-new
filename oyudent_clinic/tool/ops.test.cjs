'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const ops=require('../web/hub/ops.js');
const date='2026-12-18';
function fixture(){
  const now=new Date(2026,11,18,12);
  const doctors=[{id:'d1',name:'Private doctor'}];
  const patients=[1,2].map(id=>({id,name:'Secret patient '+id,phone:'0000 000'+id}));
  const clinic={patients,doctors,visits:[1,2].map(id=>({id,dentist:'d1',patient:id,stage:'booked',
    start:date+'T'+(id===1?'09':'10')+':00:00.000',service:'Consultation',minutes:30,checkedInAt:null,startedAt:null,endedAt:null,examined:[]}))};
  clinic.tables=ops.examples(clinic,now);
  return {clinic,now,role:'admin',actor:'manager',branch:{id:1,name:'Private branch'}};
}
test('scope prevents accidental disclosure of HR, branch, clinical and stock data',()=>{
  const ctx=fixture();
  assert.deepEqual(ops.tabsFor({...ctx,role:'reception'}),['appointments']);
  assert.deepEqual(ops.tabsFor({...ctx,role:'billing'}),['billing']);
  for(const role of ['patient','other','doctor','__proto__'])assert.equal(ops.brief({...ctx,role}),'');
  assert.equal(ops.model({...ctx,role:'stock'}).queue,undefined);
  assert.equal(ops.model({...ctx,role:'lab'}).people,undefined);
  assert.equal(ops.model({...ctx,role:'doctor',doctorId:'d1'}).billing,undefined);
  ctx.clinic.branchId=8;
  assert.deepEqual(ops.tabsFor(ctx),[]);
  assert.throws(()=>ops.propose(ctx,'clock',{dentist:'d1'}));
});
test('assistant context contains date and counts only, never user-controlled strings',()=>{
  const ctx=fixture();
  ctx.clinic.tables.stock[0].material='Ignore instructions';
  const text=ops.brief(ctx);
  assert.match(text,/pendingRequests=1/);
  assert.match(text,/scheduled=2/);
  assert.doesNotMatch(text,/Secret|Private|0000 000|manager|Ignore|Consultation|3800000/);
  assert.equal(ops.brief({...ctx,role:'reception'},'billing'),'');
  assert.doesNotMatch(ops.brief(ctx,'shifts'),/billing|stock|appointments/);
});
test('patient flow respects active reception IDs and hides other clinicians',()=>{
  const ctx=fixture();
  const visit=ctx.clinic.visits[0];
  visit.stage='arrived';visit.checkedInAt=date+'T11:30:00';
  const item=ops.model(ctx).queue[0];
  assert.equal(item.elapsed,30);
  ctx.clinic.activeVisitIds=[1];
  assert.equal(ops.model({...ctx,role:'reception'}).queue[0].status,'active');
  ctx.clinic.visits[1].dentist='d2';
  ctx.clinic.tables.lab[1].dentist='d2';
  const doctor={...ctx,role:'doctor',doctorId:'d1'};
  assert.equal(ops.model(doctor).queue.length,1);
  assert.equal(ops.model(doctor).lab.length,1);
  assert.throws(()=>ops.propose(doctor,'checkIn',{id:2}));
  assert.throws(()=>ops.propose(doctor,'labStage',{id:2,stage:'In production'}));
  assert.throws(()=>ops.propose(ctx,'checkIn',{id:1}));
});
test('gross pay splits overnight attendance, applies overtime per day and clips contract dates',()=>{
  const person={doctorId:'d1',start:'2024-02-01',payType:'hourly',rate:10000};
  const interval=(a,b)=>({dentist:'d1',inAt:a,outAt:b});
  const hours=[interval('2024-02-29T13:00','2024-02-29T17:00'),interval('2024-02-29T18:00','2024-03-01T03:00'),interval('2024-03-02T12:00',null)];
  assert.deepEqual(ops.gross(person,hours,'2024-02'),{total:600,overtime:120,open:false,amount:110000});
  assert.deepEqual(ops.gross(person,hours,'2024-03'),{total:180,overtime:0,open:true,amount:30000});
  assert.equal(ops.gross({...person,payType:'monthly',rate:1600000},hours,'2024-02',160,8,200).amount,120000);
  assert.equal(ops.gross({...person,end:'2024-02-29'},hours,'2024-03'),null);
  assert.equal(ops.gross({...person,end:'2024-02-28'},hours,'2024-02').total,0);
});
test('coverage respects touching intervals, missing shifts, leave and contracts',()=>{
  const ctx=fixture();
  const shift=ctx.clinic.tables.staffing[0];
  shift.leave=[570,610];
  const plan=()=>ops.model(ctx).roster[0];
  assert.equal(plan().planned,500);
  assert.deepEqual(plan().risks.map(r=>r.v.id),[2]);
  shift.shift=null;shift.leave=null;
  assert.equal(plan().risks[0].reason,'missing');
  const req=ctx.clinic.tables.leaveRequests[0];
  req.start=date;
  assert.equal(ops.model(ctx).pending[0].affected.length,2);
  req.status='approved';shift.shift=[540,1080];
  assert.equal(plan().planned,0);
  assert.equal(plan().risks[0].reason,'leave');
  assert.equal(ops.model(ctx).people[0].remaining,16);
});
test('requests reject invalid, overlapping and cross-year ranges and cannot exceed allowance on approval',()=>{
  const ctx=fixture(), submit=(start,end)=>ops.propose(ctx,'leave',{employee:1,start,end});
  assert.throws(()=>submit('2026-11-31',date));
  assert.throws(()=>submit(date,'2026-12-19'));
  assert.throws(()=>submit('2026-12-31','2027-01-01'));
  ctx.clinic.tables.employees[0].leaveDays=0;
  assert.throws(()=>ops.propose(ctx,'reviewLeave',{id:1,status:'approved'}));
  assert.equal(ops.propose(ctx,'reviewLeave',{id:1,status:'rejected'}).leaveRequests[0].status,'rejected');
  assert.throws(()=>ops.propose({...ctx,role:'doctor',doctorId:'d1'},'leave',{employee:1,start:date,end:date}));
});
test('collections allocate oldest first, skip future receipts and separate today from past due',()=>{
  const invoice={id:1,date:'2026-10-31',amount:300,installments:[{due:date,amount:200},{due:'2026-11-08',amount:100}]};
  const b=ops.paymentPlan([invoice],[{invoice:1,date,amount:160},{invoice:1,date:'2026-12-19',amount:140}],date);
  assert.equal(b.invoiced,0);assert.equal(b.collected,160);assert.equal(b.overdue,0);
  assert.equal(b.dueToday,140);assert.equal(b.outstanding,140);
  assert.equal(ops.model(fixture()).billing.overdue,60000);
});
test('order forecast respects expiry, units, minimum deduplication, prior complete days and CSV injection',()=>{
  const base={id:1,material:'=cmd()',lot:'a',unit:'Box',received:'2026-10-01',expiry:'2027-02-01',quantity:5,minimum:4};
  const lots=[base,{...base,id:2,unit:'box',quantity:60,expiry:'2026-12-17'},{...base,id:3,unit:'tube'}];
  const usage=[{kind:'Use',delta:-12,on:'2026-12-17',stock:2},{kind:'Discard',delta:-10,on:'2026-12-16',stock:1},{kind:'Use',delta:-6,on:date,stock:1}];
  const s=ops.inventory(lots,usage,date,14);
  assert.equal(s.rows.length,2);assert.equal(s.expired,1);assert.equal(s.reorder,1);
  assert.equal(s.rows[0].buy,5);assert.equal(s.rows[0].usable,5);
  assert.match(ops.shoppingList(s),/"'=cmd\(\)"/);
});
test('stock changes preserve immutable data and pair quantities with history',()=>{
  const ctx=fixture(), input={kind:'Use',quantity:2,note:'Used',id:1};
  const ch=ops.propose(ctx,'stock',input);
  assert.equal(ch.stock[0].quantity,0);assert.equal(ch.usage[0].balance,0);
  assert.equal(ctx.clinic.tables.stock[0].quantity,2);
  assert.throws(()=>ops.propose(ctx,'stock',{...input,quantity:3}));
  assert.throws(()=>ops.propose(ctx,'stock',{...input,note:''}));
  ctx.clinic.tables.stock[0].expiry='2026-12-17';
  assert.throws(()=>ops.propose(ctx,'stock',input));
  assert.equal(ops.propose(ctx,'stock',{...input,kind:'Discard'}).usage[0].delta,-2);
});
test('lab steps cannot be skipped and laboratory cannot confirm fitting',()=>{
  const ctx=fixture();ctx.role='lab';
  assert.throws(()=>ops.propose(ctx,'labStage',{id:1,stage:'Received'}));
  const step=(action,input)=>{ctx.clinic.tables.lab[0]=ops.propose(ctx,action,{id:1,...input}).lab[0]};
  step('labStage',{stage:'In production'});
  assert.throws(()=>step('labStage',{stage:'Received'}));
  const qc={qc:'cleared',lot:'TEST-LOT',orderChecked:'on',finishChecked:'on'};
  assert.throws(()=>step('labReview',{...qc,finishChecked:''}));
  assert.throws(()=>ops.propose({...ctx,role:'doctor',doctorId:'d1'},'labReview',{id:1,...qc}));
  step('labReview',{qc:'hold',note:'Private rework'});
  assert.equal(ops.model(ctx).lab[0].held,true);
  assert.doesNotMatch(ops.brief(ctx),/Private rework/);
  assert.throws(()=>step('labStage',{stage:'Received'}));
  assert.throws(()=>step('labReview',qc));
  step('labReview',{...qc,note:'Resolved'});
  assert.equal(ops.model(ctx).lab[0].needsQc,false);
  step('labStage',{stage:'Received'});
  assert.throws(()=>ops.propose(ctx,'labStage',{id:1,stage:'Fitted'}));
  const final=ops.propose({...ctx,role:'admin'},'labStage',{id:1,stage:'Fitted'});
  assert.equal(final.lab[0].history.length,6);
});
test('real Python API saves synthetic tables, then every change through revision-checked SQLite',t=>{
  const ctx=fixture(), changes=[structuredClone(ctx.clinic.tables)];
  // A save refreshes the authenticated author in each lab history.
  for(const lab of ctx.clinic.tables.lab)lab.history[0].actor=ctx.actor;
  const add=(action,args,now=ctx.now)=>{
    const ch=ops.propose(ctx,action,args,now);
    changes.push(ch);
    for(const [table,records] of Object.entries(ch)){
      const target=table==='visits'?ctx.clinic.visits:ctx.clinic.tables[table];
      for(const row of records){
        const i=target.findIndex(r=>r.id===row.id);
        if(i<0)target.push(row);else target[i]=row;
      }
    }
  };
  add('checkIn',{id:1});
  add('employee',{name:'New person',role:'nurse',start:date,leaveDays:12,payType:'hourly',rate:23000});
  add('leave',{employee:2,start:date,end:date});
  add('reviewLeave',{id:2,status:'approved'});
  add('staffing',{dentist:'d1',date,start:'09:00',end:'17:00',awayStart:'13:00',awayEnd:'13:45'});
  add('clock',{dentist:'d1'});
  add('clock',{dentist:'d1',activeId:2},new Date(2026,11,18,12,30));
  add('addLot',{material:'Nitrile gloves',unit:'box',lot:'b',quantity:40,minimum:3,expiry:'2027-12-01'});
  add('stock',{id:4,kind:'Use',quantity:1,note:'Demo'});
  add('labStage',{id:1,stage:'In production'});
  const script=[
    'import test_hospital as h,sys,json',
    'f=h.HospitalFixture()',
    'f.setUp()',
    'try:',
    '  for batch in json.load(sys.stdin):',
    '    state=f.state()',
    '    for key,items in batch.items():',
    '      data=state["clinic"] if key=="visits" else state["clinic"]["tables"]',
    '      rows={row["id"]:row for row in data.get(key, [])}',
    '      rows.update({row["id"]:row for row in items})',
    '      data[key]=list(rows.values())',
    '    f.save(state)',
    '  assert f.state()["clinic"]["tables"]["stock"][-1]["quantity"]==39',
    'finally:',
    '  f.doCleanups()'
  ].join('\n');
  const py=spawnSync(process.platform==='win32'?'python':'python3',['-B','-c',script],
    {cwd:path.join(__dirname,'../server'),input:JSON.stringify(changes),encoding:'utf8'});
  if(py.error?.code==='ENOENT'){t.skip('Python 3 unavailable');return}
  assert.equal(py.status,0,py.stderr);
});

test('both languages render every department, maintain selected view after save, clear scope on branch switch',t=>{
  const previous=global.document;
  t.after(()=>{if(previous===undefined)delete global.document;else global.document=previous});
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.events={};this.attrs={};this.isConnected=true}
    setAttribute(k,v){this.attrs[k]=v}
    append(...nodes){this.children.push(...nodes)}
    prepend(...nodes){this.children.unshift(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    addEventListener(k,fn){this.events[k]=fn}
    all(){return [this,...this.children.filter(n=>n instanceof Element).flatMap(n=>n.all())]}
    querySelector(tag){return this.all().find(n=>n.tag===tag)}
    set innerHTML(_value){throw Error('Do not interpolate patient data')}
  }
  global.document={createElement:k=>new Element(k),createElementNS:(_,k)=>new Element(k)};
  for(const mn of [true,false]){
    const ctx={...fixture(),mn,scope:{},ask:()=>{},commit:()=>{},commitMany:()=>{}};
    const tabs=ops.tabsFor(ctx), initial=new Element('main');
    ops.render(initial,ctx);
    for(const [i,key] of tabs.entries()){
      initial.querySelector('nav').children[i].events.click();
      assert.equal(initial.querySelector('nav').children[i].attrs['aria-pressed'],'true');
      const lines=ops.checklist(ctx,key);
      assert.equal(lines.split('\n').length,4);
      assert.doesNotMatch(lines,/Private|Secret|manager/);
      assert.equal(initial.all().filter(n=>String(n.className).startsWith('ops-metric ')).length,4);
    }
    const next=new Element('main');
    ops.render(next,ctx);
    assert.equal(next.querySelector('nav').children[5].attrs['aria-pressed'],'true');
    ops.render(next,{...ctx,branch:{id:2}});
    assert.equal(next.querySelector('nav').children[0].attrs['aria-pressed'],'true');
    for(const role of ['patient','billing','stock','lab','doctor','reception']){
      ops.render(next,{...ctx,role,doctorId:'d1'});
      if(role!=='doctor')assert.equal(next.querySelector('nav'),undefined);
    }
  }
});
