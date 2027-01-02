// Oyudent operations. This module reads a single authorized snapshot.
// It delegates every change to the host's revision-checked save operation.
(function (root) {
'use strict';
const MS = 86400000;
const pad = n => String(n).padStart(2, '0');
const dayOf = d => [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-');
const localTime = d => dayOf(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':00';
const plain = value => {
  const s=String(value||'');
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return '';
  return /T.*(?:Z|[-+]\d\d:\d\d)$/.test(s) ? localTime(new Date(s)) : s;
};
const day = value => plain(value).slice(0,10);
const shift = (d,n) => new Date(Date.parse(d+'T00:00:00Z')+MS*n).toISOString().slice(0,10);
const days = (a,b) => Math.round((Date.parse(b)-Date.parse(a))/MS);
const minute = s => 60*Number(plain(s).slice(11,13)) + Number(plain(s).slice(14,16));
const tick = s => Date.parse(day(s)+'T00:00:00Z')/60000+minute(s);
const time = value => pad(Math.floor(value/60))+':'+pad(value%60);
const clock = mins => Math.floor(mins/60)+'h '+pad(mins%60)+'m';
const overlaps = (a,b,c,d) => a<d && c<b;
const dateIn = (d,a,b) => d>=a && d<=b;
const list = arr => Array.isArray(arr) ? arr : [];
const sum = (arr,f) => arr.reduce((total,item)=>total+f(item),0);
const nextId = arr => arr.reduce((id,r)=>Math.max(id,r.id),0)+1;
const by = field => (a,b)=>String(a[field]).localeCompare(String(b[field]));
const translate = m => (en,mn)=>m?mn:en;
const clinicMoney = money => new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(money)+' ₮';
const roles = new Map([
  ['admin',['appointments','workforce','shifts','billing','stock','lab']],
  ['doctor',['appointments','lab']],
  ['reception',['appointments']],
  ['billing',['billing']],
  ['stock',['stock']],
  ['lab',['lab']]
]);
const following = new Map([['Prescribed','In production'],['In production','Received'],['Received','Fitted']]);
// A hold or release is an inspection of the same job, never a new case or a receipt.
function labStatus(r,today){
  const latest=list(r.history).at(-1), active=following.has(r.stage), production=r.stage==='In production';
  const held=production&&latest?.qc==='hold', reviewed=production&&latest?.qc==='cleared';
  return {r,active,held,reviewed,latest,needsQc:production&&!reviewed,
    late:active&&r.due<today,dueToday:active&&r.due===today};
}
const activeVisit = v => v.stage==='booked'||v.stage==='arrived';
function tabsFor(ctx) {
  if (!ctx?.clinic || (ctx.role==='doctor' && (!ctx.doctorId ||
      !list(ctx.clinic.doctors).some(d=>d.id===ctx.doctorId)))) return [];
  if (ctx.clinic.branchId && String(ctx.clinic.branchId)!==String(ctx.branch?.id)) return [];
  return (roles.get(ctx.role)||[]).slice();
}
// Convert clock intervals to local wall-clock minutes. Calendar boundaries split
// overnight attendance, including the first/last day of an employment contract.
function gross(person, attendance, month, standardHours=160, regularHours=8, premium=150) {
  const start=month+'-01', end=shift(start,32).slice(0,7)+'-01';
  if (person.start>=end || person.end && person.end<start) return null;
  const first=person.start>start?person.start:start;
  const after=person.end && person.end<end?shift(person.end,1):end;
  const minutes = new Map();
  let open=false;
  if(person.doctorId) for (const row of attendance){
    if(row.dentist!==person.doctorId) continue;
    const a=tick(row.inAt), b=tick(row.outAt);
    if(!row.outAt){ if(day(row.inAt)<after) open=true; continue; }
    const last=Math.min(b,tick(after));
    for(let t=Math.max(a,tick(first));t<last;){
      const index=Math.floor(t/1440), stop=Math.min(last,(index+1)*1440);
      minutes.set(index,(minutes.get(index)||0)+(stop-t));t=stop;
    }
  }
  const total=sum([...minutes.values()],n=>n);
  const overtime=sum([...minutes.values()],n=>Math.max(0,n-regularHours*60));
  return {total, overtime, open, amount:Math.round(person.rate*(total*100+overtime*(premium-100))/
    (6000*(person.payType==='monthly'?standardHours:1)))};
}
function paymentPlan(invoices,payments,today){
  const paid = new Map(), month=today.slice(0,7);
  const posted=payments.filter(p=>day(p.date)<=today);
  for(const p of posted)paid.set(p.invoice,(paid.get(p.invoice)||0)+p.amount);
  const rows=invoices.filter(r=>day(r.date)<=today).map(r=>{
    let remaining=paid.get(r.id)||0,late=0,dueNow=0,next='';
    for(const item of list(r.installments).slice().sort(by('due'))){
      const amount=Math.max(0,item.amount-remaining), due=day(item.due);
      remaining=Math.max(0,remaining-item.amount);
      if(!amount)continue;
      if(!next)next=due;
      if(due<today) late+=amount;
      if(due===today)dueNow+=amount;
    }
    return {r,late,dueNow,next,balance:Math.max(0,r.amount-(paid.get(r.id)||0))};
  }).sort((a,b)=>(a.next||'~').localeCompare(b.next||'~'));
  return {rows, invoiced:sum(rows,x=>day(x.r.date).startsWith(month)?x.r.amount:0),
    collected:sum(posted,p=>day(p.date).startsWith(month)?p.amount:0), outstanding:sum(rows,x=>x.balance),
    overdue:sum(rows,x=>x.late), dueToday:sum(rows,x=>x.dueNow)};
}
// Do not sum syringes and boxes or duplicate a safety buffer across lots.
// Project demand from the prior 28 complete days, excluding discard transfers.
function inventory(lots,usage,today,horizon=14){
  const groups=new Map(),lotMap=new Map();
  const clean=s=>String(s).trim().toLowerCase();
  for(const lot of lots){
    const key=JSON.stringify([clean(lot.material),clean(lot.unit)]);
    if(!groups.has(key))groups.set(key,{material:lot.material,unit:lot.unit,lots:[],used:0,usable:0,min:0});
    const g=groups.get(key);
    g.lots.push(lot);lotMap.set(lot.id,g);
    g.min=Math.max(g.min,lot.minimum);
    if(lot.expiry>=today && lot.received<=today)g.usable+=lot.quantity;
  }
  const from=shift(today,-28);
  for(const use of usage){
    const g=lotMap.get(use.stock);
    if(g && use.on>=from && use.on<today && ['Treatment','Use'].includes(use.kind))g.used+=Math.max(0,-use.delta);
  }
  const rows=[...groups.values()];
  for(const g of rows){
    g.lots.sort(by('expiry'));
    g.buy=Math.max(0,Math.ceil(g.used*horizon/28)+g.min-g.usable);
    g.expired=g.lots.filter(l=>l.expiry<today && l.quantity>0).length;
    g.soon=g.lots.filter(l=>dateIn(l.expiry,today,shift(today,30)) && l.quantity>0).length;
    g.review=!!(g.expired||g.soon||g.buy||g.usable<=g.min);
  }
  rows.sort((a,b)=>b.expired-a.expired||b.buy-a.buy||b.soon-a.soon||by('material')(a,b));
  return {rows,reorder:rows.filter(g=>g.buy).length,expired:sum(rows,g=>g.expired),soon:sum(rows,g=>g.soon),
    low:rows.filter(g=>g.usable<=g.min).length};
}
function capacity(doctor, date, visits, shifts, employees, requests){
  const linked=employees.find(e=>e.doctorId===doctor.id);
  const plan=shifts.find(x=>x.dentist===doctor.id && x.day===date);
  const away=linked && requests.some(l=>l.status==='approved'&&l.employee===linked.id&&dateIn(date,l.start,l.end));
  const outside=linked && (date<linked.start||linked.end&&date>linked.end);
  const hours=plan?.shift, leave=away?[0,1440]:plan?.leave;
  const planned=hours&&!outside?hours[1]-hours[0]-(leave?Math.max(0,Math.min(hours[1],leave[1])-Math.max(hours[0],leave[0])):0):0;
  const schedule=visits.filter(v=>v.dentist===doctor.id&&activeVisit(v)&&day(v.start)===date);
  const risks=schedule.map(v=>{
    const a=minute(v.start),b=a+v.minutes;
    const reason=outside?'contract':leave && overlaps(a,b,...leave)?'leave':
      !hours?'missing':a<hours[0]||b>hours[1]?'outside':'';
    return {v,reason};
  }).filter(c=>c.reason);
  return {doctor,plan,away,outside,leave,planned,risks,schedule};
}
function model(ctx,options={}){
  const tabs=tabsFor(ctx), today=dayOf(ctx.now instanceof Date?ctx.now:new Date());
  if(!tabs.length)return {tabs,today};
  const clinic=ctx.clinic, rows=k=>list(clinic.tables?.[k]), linked=ctx.role==='doctor';
  const date=options.date||today, month=options.month||today.slice(0,7);
  const m={tabs,today,date,month};
  if(tabs.includes('appointments')){
    const active = new Set(list(clinic.activeVisitIds));
    m.visits=list(clinic.visits).filter(v=>!linked||v.dentist===ctx.doctorId);
    m.queue=m.visits.filter(v=>day(v.start)===date).sort(by('start')).map(v=>({
      v,status:v.missed?'missed':v.stage==='arrived'&&(v.startedAt||active.has(v.id))?'active':v.stage,
      elapsed:v.checkedInAt && !v.startedAt && !active.has(v.id) && v.stage==='arrived' ?
        Math.max(0,tick(localTime(ctx.now||new Date()))-tick(v.checkedInAt)):0
    }));
  }
  if(tabs.includes('workforce')){
    m.employees=rows('employees');m.requests=rows('leaveRequests');m.attendance=rows('attendance');
    m.people=m.employees.map(person=>{
      const pay=gross(person,m.attendance,month,options.standard,options.regular,options.premium);
      const remaining=person.leaveDays-sum(m.requests.filter(r=>r.employee===person.id&&r.status==='approved'&&r.start.slice(0,4)===month.slice(0,4)),r=>days(r.start,r.end)+1);
      const expiry=person.licenseExpiry && days(today,person.licenseExpiry);
      const ends=person.end && days(today,person.end);
      const warnings=[];
      if(person.role==='doctor'&&!person.licenseExpiry)warnings.push('missingLicense');
      if(person.licenseExpiry && expiry<=30)warnings.push(expiry<0?'expired':'expiring');
      if(person.end&&ends<=30)warnings.push(ends<0?'ended':'ending');
      return {person,pay,remaining,warnings};
    });
    m.pending=m.requests.filter(r=>r.status==='pending').sort(by('start')).map(r=>{
      const person=m.employees.find(e=>e.id===r.employee);
      const affected=m.visits.filter(v=>activeVisit(v)&&v.dentist===person?.doctorId&&dateIn(day(v.start),r.start,r.end));
      return {r,person,affected};
    });
    m.roster=list(clinic.doctors).map(d=>capacity(d,date,m.visits,rows('staffing'),m.employees,m.requests));
  }
  if(tabs.includes('billing'))m.billing=paymentPlan(rows('invoices'),rows('payments'),today);
  if(tabs.includes('stock'))m.stock=inventory(rows('stock'),rows('usage'),today,options.horizon);
  if(tabs.includes('lab'))m.lab=rows('lab').filter(l=>!linked||l.dentist===ctx.doctorId)
    .map(r=>labStatus(r,today)).sort((a,b)=>Number(b.held)-Number(a.held)||Number(b.active)-Number(a.active)||
      (a.active?by('due')(a.r,b.r):by('due')(b.r,a.r))||a.r.id-b.r.id);
  return m;
}
// Only fixed labels, dates, counts and monetary totals enter the assistant.
// Keep free text, rates, names, identifiers and leave details outside prompts.
function brief(ctx, department){
  const m=model(ctx);
  if(!m.tabs.length)return '';
  const n=(arr,test)=>arr.filter(test).length;
  const metrics=a=>Object.entries(a).map(([k,v])=>k+'='+ (Number.isSafeInteger(v)?String(v):'unavailable')).join(', ');
  const lines=[];
  for(const tab of m.tabs){
    if(department&&department!==tab)continue;
    let stats;
    if(tab==='appointments')stats={scheduled:m.queue.length-n(m.queue,x=>x.v.stage==='cancelled'),waiting:n(m.queue,x=>x.status==='arrived'),active:n(m.queue,x=>x.status==='active'),completed:n(m.queue,x=>x.status==='finished')};
    if(tab==='workforce')stats={employees:m.people.length,pendingRequests:m.pending.length,profilesToReview:n(m.people,x=>x.warnings.length)};
    if(tab==='shifts')stats={plannedMinutes:sum(m.roster,x=>x.planned),coverageFlags:sum(m.roster,x=>x.risks.length)};
    if(tab==='billing')stats={invoicedMonthMNT:m.billing.invoiced,collectedMonthMNT:m.billing.collected,outstandingMNT:m.billing.outstanding,pastDueMNT:m.billing.overdue};
    if(tab==='lab')stats={open:n(m.lab,x=>x.active),pastDue:n(m.lab,x=>x.late),received:n(m.lab,x=>x.r.stage==='Received'),holds:n(m.lab,x=>x.held)};
    if(tab==='stock')stats={pastExpiryLots:m.stock.expired,expiringIn30Days:m.stock.soon,atOrBelowMinimum:m.stock.low,reorderGroups14Days:m.stock.reorder};
    lines.push(tab+' '+metrics(stats));
  }
  return lines.length?['Current branch · '+m.today,...lines].join('\n'):'';
}
// A local checklist works even without a language model or network.
function checklist(ctx,key){
  const t=translate(ctx.mn),m=model(ctx);
  if(!m.tabs.includes(key)||!['admin','reception','doctor'].includes(ctx.role))return '';
  const count=(items,match)=>items.filter(match).length;
  const lines=[t('Current branch','Одоогийн салбар')+' · '+m.today];
  const item=(n,en,mn)=>lines.push('• '+t(en,mn)+' · '+n);
  if(key==='appointments'){
    const waiting=m.queue.filter(x=>x.status==='arrived');
    item(waiting.length,'Check waiting patients','Хүлээж буй хүмүүсийг шалгах');
    item(count(waiting,x=>x.elapsed>=30),'Wait of 30 min or longer','30 минут ба түүнээс удаан хүлээсэн');
    item(count(m.queue,x=>x.status==='booked'),'Confirm bookings still marked as booked','Захиалсан төлөвтэй цагийг баталгаажуулах');
  }
  if(key==='workforce'){
    item(m.pending.length,'Review pending requests','Хүсэлтийг хянах');
    item(count(m.pending,x=>x.affected.length),'Requests affecting bookings','Захиалгатай давхцсан хүсэлт');
    item(count(m.people,x=>x.warnings.length),'Review contract or license dates','Гэрээ, лицензийн хугацааг шалгах');
  }
  if(key==='shifts'){
    item(sum(m.roster,x=>x.risks.length),'Verify coverage for flagged bookings','Ээлжтэй зөрсөн захиалгыг шалгах');
    item(count(m.roster,x=>!x.plan?.shift),'Confirm missing shift plans','Ээлжгүй эмчийг шалгах');
    item(count(m.attendance,x=>!x.outAt&&day(x.inAt)<m.today),'Verify shifts open overnight','Өчигдрөөс хойш хаагдаагүй ээлжийг шалгах');
  }
  if(key==='billing'){
    item(clinicMoney(m.billing.overdue),'Reconcile overdue installments','Хугацаа хэтэрсэн төлбөрийг тулгах');
    item(clinicMoney(m.billing.dueToday),'Check installments due today','Өнөөдрийн төлөх дүнг шалгах');
    item(count(m.billing.rows,x=>x.balance),'Invoices with a balance','Үлдэгдэлтэй нэхэмжлэл');
  }
  if(key==='stock'){
    item(m.stock.expired,'Separate expired lots','Хугацаа дууссан цувралыг тусгаарлах');
    item(m.stock.soon,'Check lots expiring within 30 days','30 хоногт дуусах цувралыг шалгах');
    item(m.stock.reorder,'Review suggested orders over 14 days','14 хоногийн захиалгын саналыг хянах');
  }
  if(key==='lab'){
    const holds=count(m.lab,x=>x.held);
    if(holds)item(holds,'Resolve inspection holds with the lab','Шалгалтаар саатсан ажлыг лабораторитой шийдэх');
    item(count(m.lab,x=>x.late),'Check delayed cases with the lab','Хоцорсон ажлыг лабораторитой тулгах');
    item(count(m.lab,x=>x.r.stage==='Received'),'Confirm next visits for received work','Хүлээн авсан ажлын дараагийн цагийг шалгах');
    item(count(m.lab,x=>x.r.stage==='Prescribed'),'Verify handoffs to production','Үйлдвэрлэлд шилжсэн эсэхийг шалгах');
  }
  return lines.join('\n');
}
function examples(clinic,now=new Date()){
  const today=dayOf(now), prev=shift(today,-1), next=shift(today,1);
  const ds=list(clinic.doctors), pts=list(clinic.patients);
  const actor='Local demo';
  const employees=ds.map((d,i)=>({id:i+1,name:d.name,role:'doctor',doctorId:d.id,
    start:shift(today,-180),end:null,licenseExpiry:shift(today,i===1?18:190),payType:i===1?'hourly':'monthly',rate:i===1?24000:3800000,leaveDays:18}));
  const leaveRequests=ds.length?[{id:1,employee:1,start:next,end:next,status:'pending',actor}]:[];
  const staffing=ds.map((d,i)=>({id:i+1,dentist:d.id,day:today,shift:[540,1080],leave:i===1?[780,840]:null}));
  const attendance=ds.map((d,i)=>{
    const inAt=prev+'T09:00:00',outAt=prev+(i===0?'T18:00:00':'T17:00:00');
    return {id:i+1,dentist:d.id,inAt,outAt,history:[{actor,at:now.toISOString(),inAt,outAt,reason:'Demo'}]};
  });
  const stock=[
    ['Composite A2','CB-24','syringe',2,4,22],
    ['Nitrile gloves','NG-19','box',12,3,130],
    ['Impression material','IM-08','pack',4,3,65]
  ].map(([material,lot,unit,quantity,minimum,until],i)=>({id:i+1,material,lot,unit,quantity,minimum,received:shift(today,-50),expiry:shift(today,until)}));
  const usage=stock.flatMap((lot,i)=>[
    {id:i*2+1,stock:lot.id,delta:lot.quantity+6,kind:'Opening count',on:lot.received,actor,balance:lot.quantity+6,note:''},
    {id:i*2+2,stock:lot.id,delta:-6,kind:'Use',on:prev,actor,balance:lot.quantity,note:'Demo'}
  ]);
  const invoices=[],payments=[],lab=[];
  if(ds.length)pts.slice(0,3).forEach((p,i)=>{
    const record={id:i+1,patient:p.id,dentist:ds[i%ds.length].id};
    const due=shift(today,i*4-1),amount=240000+i*80000;
    invoices.push({...record,actor,amount,date:prev,description:'Demo treatment',due,installments:[{amount:amount/2,due},{amount:amount/2,due:shift(due,30)}],lines:[],plan:null});
    payments.push({...record,actor,invoice:record.id,amount:i===2?amount:60000,date:today,method:'Card',reference:''});
    const stage='Prescribed';
    lab.push({...record,stage,work:['Crown','Bridge','Retainer'][i],tooth:11+i,shade:'',instructions:'',lab:'Demo lab',due,created:shift(today,-3),
      history:[{actor,stage,at:now.toISOString()}]});
  });
  return {employees,leaveRequests,staffing,attendance,stock,usage,invoices,payments,lab};
}

const jobNames={
  doctor:['Doctor','Эмч'],assistant:['Assistant','Туслах'],nurse:['Nurse','Сувилагч'],
  reception:['Reception','Хүлээн авах'],billing:['Finance','Санхүү'],lab:['Laboratory','Лаборатори'],
  stock:['Inventory','Агуулах'],admin:['Administration','Захиргаа'],other:['Other','Бусад']
};
const validDay = d=>{
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<'1900-01-01'||d>'2100-12-31')return false;
  const dt=new Date(d+'T00:00:00Z');
  return Number.isFinite(+dt)&&dt.toISOString().startsWith(d);
};
const validClock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
// Build a minimal change set. The server still owns authorization, merge,
// conflict handling, schema checks, attribution and the audit log.
function propose(ctx,action,input={},now=ctx.now||new Date()){
  const t=translate(ctx.mn), role=ctx.role;
  function check(value,en,mn){if(!value)throw new Error(en?t(en,mn):t('Check the selected record.','Сонгосон мэдээллээ шалгана уу.'))}
  const guard=(allowed)=>check(allowed && tabsFor(ctx).length,'This action is unavailable.','Энэ үйлдэл боломжгүй.');
  const today=dayOf(now), stamp=now.toISOString(), actor=ctx.actor||'Local demo';
  const rows=k=>list(ctx.clinic.tables?.[k]);
  function person(id){const row=rows('employees').find(e=>e.id===id);check(row);return row}
  function doctor(id){check(list(ctx.clinic.doctors).some(d=>d.id===id));return id}
  const text=(v,max=100)=>{check(typeof v==='string' && v.trim() && v.trim().length<=max);return v.trim()};
  const number=(v,min,max)=>{check(/^\d+$/.test(String(v))&&Number(v)>=min&&Number(v)<=max);return Number(v)};
  if(action==='checkIn'){
    guard(role==='admin'||role==='reception');
    const entry=list(ctx.clinic.visits).find(v=>v.id===input.id);
    check(entry?.stage==='booked'&&day(entry.start)===today);
    return {visits:[{...entry,stage:'arrived',checkedInAt:localTime(now)}]};
  }
  if(action==='labReview'){
    guard(role==='admin'||role==='lab');
    const r=rows('lab').find(x=>x.id===input.id);
    check(r?.stage==='In production'&&['hold','cleared'].includes(input.qc));
    const {held,reviewed}=labStatus(r,today), hold=input.qc==='hold';
    check(hold?!held:!reviewed);
    const event={stage:r.stage,actor,at:stamp,qc:input.qc,note:hold||held||input.note?text(input.note,240):''};
    if(!hold){
      check(input.orderChecked==='on'&&input.finishChecked==='on','Confirm both inspection steps.','Хоёр шалгалтыг баталгаажуулна уу.');
      Object.assign(event,{orderChecked:true,finishChecked:true,lot:text(input.lot)});
    }
    return {lab:[{...r,history:[...r.history,event]}]};
  }
  if(action==='labStage'){
    guard(role==='admin'||role==='lab'||role==='doctor');
    const r=rows('lab').find(x=>x.id===input.id);
    check(r && following.has(r.stage) && following.get(r.stage)===input.stage);
    guard((role!=='doctor'||r.dentist===ctx.doctorId)&&(role!=='lab'||input.stage!=='Fitted'));
    check(!labStatus(r,today).needsQc,'Resolve the lab review before receipt.','Хүлээн авахаас өмнө шалгалтыг дуусгана уу.');
    return {lab:[{...r,stage:input.stage,history:[...r.history,{stage:input.stage,actor,at:stamp}]}]};
  }
  if(action==='addLot'||action==='stock'){
    guard(role==='admin'||role==='stock');
    const quantity=number(input.quantity,1,999999999);
    let lot,kind,delta=quantity,note='';
    if(action==='addLot'){
      check(validDay(input.expiry)&&input.expiry>=today);
      const material=text(input.material),code=text(input.lot);
      check(!rows('stock').some(l=>l.material.toLowerCase().trim()===material.toLowerCase()&&l.lot.toLowerCase().trim()===code.toLowerCase()),
        'Material and lot must be unique.','Ижил материал, цуврал бүртгэгдсэн байна.');
      lot={id:nextId(rows('stock')),material,unit:text(input.unit,30),lot:code,expiry:input.expiry,received:today,quantity,minimum:number(input.minimum,0,999999999)};
      kind='Opening count';
    }else{
      const old=rows('stock').find(l=>l.id===input.id);
      kind=input.kind;
      check(old && old.received<=today && ['Receive','Use','Discard'].includes(kind));
      if(kind!=='Receive'){delta=-quantity;note=text(input.note,200)}
      check(old.expiry>=today||kind==='Discard','An expired lot can only be discarded.','Хугацаа дууссан цувралыг зөвхөн актална.');
      check(old.quantity+delta>=0 && old.quantity+delta<=999999999,'Check the available quantity.','Үлдэгдэл тоо хэмжээг шалгана уу.');
      lot={...old,quantity:old.quantity+delta};
    }
    const movement={id:nextId(rows('usage')),stock:lot.id,kind,delta,on:today,actor,balance:lot.quantity,note};
    return {stock:[lot],usage:[movement]};
  }
  guard(role==='admin');
  if(action==='employee'){
    const name=text(input.name),link=input.doctorId?doctor(input.doctorId):null;
    check(!link||!rows('employees').some(e=>e.doctorId===link),'That doctor is already linked.','Энэ эмч аль хэдийн холбогдсон байна.');
    check(Object.hasOwn(jobNames,input.role) && ['monthly','hourly'].includes(input.payType));
    check(validDay(input.start)&&(!input.end||validDay(input.end)&&input.start<=input.end)&&(!input.licenseExpiry||validDay(input.licenseExpiry)));
    return {employees:[{id:nextId(rows('employees')),name,doctorId:link,role:input.role,payType:input.payType,rate:number(input.rate,0,999999999),
      start:input.start,end:input.end||null,licenseExpiry:input.licenseExpiry||null,leaveDays:number(input.leaveDays,0,366)}]};
  }
  if(action==='leave'){
    const e=person(input.employee),{start,end}=input;
    check(validDay(start)&&validDay(end)&&start<=end&&start.slice(0,4)===end.slice(0,4)&&start>=e.start&&(!e.end||end<=e.end),
      'Stay within the contract and a single calendar year.','Гэрээний хугацаа болон нэг ондоо багтаана уу.');
    check(!rows('leaveRequests').some(r=>r.employee===e.id && r.status!=='rejected'&&start<=r.end && r.start<=end),
      'This leave overlaps another request.','Амралтын хүсэлт давхцаж байна.');
    return {leaveRequests:[{id:nextId(rows('leaveRequests')),employee:e.id,start,end,status:'pending',actor}]};
  }
  if(action==='reviewLeave'){
    const r=rows('leaveRequests').find(l=>l.id===input.id);
    check(r?.status==='pending'&&['approved','rejected'].includes(input.status));
    const e=person(r.employee);
    const used=sum(rows('leaveRequests').filter(l=>l.status==='approved'&&l.employee===e.id&&l.start.slice(0,4)===r.start.slice(0,4)),l=>days(l.start,l.end)+1);
    check(input.status==='rejected'||used+days(r.start,r.end)+1<=e.leaveDays,'Not enough leave days.','Амралтын үлдэгдэл хүрэхгүй байна.');
    return {leaveRequests:[{...r,status:input.status,actor}]};
  }
  if(action==='clock'){
    const dentist=doctor(input.dentist),log=rows('attendance'),current=log.find(r=>r.dentist===dentist&&!r.outAt);
    check((current?.id||null)===(input.activeId||null),'Clock state changed. Review attendance.','Ирц өөрчлөгдсөн тул шалгана уу.');
    const at=localTime(now),inAt=current?current.inAt:at,outAt=current?at:null;
    check(current?tick(current.inAt)<tick(at):!log.some(r=>r.dentist===dentist && tick(r.outAt)>tick(at)),
      'Check the clock time. The shift must last at least one minute.','Ээлжийн хугацаа нэг минутаас багагүй байна.');
    const entry={actor,at:stamp,inAt,outAt,reason:current?'Clock out':'Clock in'};
    return {attendance:[{id:current?.id||nextId(log),dentist,inAt,outAt,history:[...list(current?.history),entry]}]};
  }
  if(action==='staffing'){
    const dentist=doctor(input.dentist),date=input.date; check(validDay(date));
    const rowsInBranch=rows('staffing'),existing=rowsInBranch.find(r=>r.dentist===dentist&&r.day===date);
    const interval=(s,e)=>{
      check(validClock(s)&&validClock(e)&&s<e,'Select a valid start and end time.','Эхлэх, дуусах цагийг зөв сонгоно уу.');
      return [s,e].map(x=>Number(x.slice(0,2))*60+Number(x.slice(3)));
    };
    const shift=input.start||input.end?interval(input.start,input.end):null;
    const leave=input.allDay?[0,1440]:input.awayStart||input.awayEnd?interval(input.awayStart,input.awayEnd):null;
    check(existing||shift||leave);
    return {staffing:[{id:existing?.id||nextId(rowsInBranch),dentist,day:date,shift,leave}]};
  }
  throw new Error(t('Unsupported action.','Энэ үйлдлийг дэмжихгүй.'));
}
function shoppingList(stock){
  const csv=v=>{
    let s=String(v);
    if(/^[\s\uFEFF]*[=+\-@]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  return '\uFEFF'+[['Material','Unit','Usable','Minimum','Used past 28d','Suggested quantity'],...stock.rows.filter(g=>g.buy)
     .map(g=>[g.material,g.unit,g.usable,g.min,g.used,g.buy])].map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n';
}

// DOM helpers deliberately insert user data as text, never markup.
function el(tag,cls,...children){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  for(const child of children.flat()){
    if(child!=null && child!==false)n.append(typeof child==='number'?String(child):child);
  }
  return n;
}
const div=(cls,...items)=>el('div',cls,...items);
const words=(value,details)=>div('ops-copy',el('strong','',value),details?el('span','',details):null);
const tag=(label,type='neutral')=>el('span','ops-tag '+type,label);
const stat=(name,value,description,style='')=>div('ops-metric '+style,el('span','ops-muted',name),el('b','',value),el('small','',description));
function button(text,cb,type='alt'){
  const b=el('button','ops-cta '+type,text);
  b.type='button';b.addEventListener('click',cb);return b;
}
function icon(key){
  const paths={
    appointments:'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM7 3v4m10-4v4M3 10h18M7 14h3m3 0h4m-10 3h3',
    workforce:'M17 21v-2c0-3-2-5-5-5H8c-3 0-5 2-5 5v2M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-3a4 4 0 0 1 0 7m0 4c2 1 3 2 3 5',
    shifts:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
    billing:'M4 5a2 2 0 0 1 2-2h13v4H6a2 2 0 0 1-2-2Zm0 0v13a2 2 0 0 0 2 2h15V7h-2m2 4h-5a2 2 0 0 0 0 5h5',
    lab:'M8 3h8m-6 0v7L4 19a1.4 1.4 0 0 0 1 2h14a1.4 1.4 0 0 0 1-2l-6-9V3M8 14h8',
    stock:'m3 7 9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10m-4.5-17.5 9 5',
    spark:'M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z'
  };
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[key]);svg.append(path);return svg;
}
const switches=new WeakMap();
function render(element,ctx,initial){
  const t=translate(ctx.mn), role=ctx.role, tabs=tabsFor(ctx).filter(k=>
    ctx.collectionsOnly?k==='billing':ctx.hrOnly?k===ctx.hrOnly:
    !ctx.departments||ctx.departments.includes(k));
  const scope=ctx.scope||element;
  const previous=switches.get(scope);
  previous?.modal?.close();
  const stateKey=JSON.stringify([ctx.actor,role,ctx.doctorId,ctx.branch?.id,tabs]);
  const state=previous?.key===stateKey?previous.state:{tab:tabs[0],query:'',flag:false,standard:160,regular:8,premium:150,horizon:14};
  if(initial&&tabs.includes(initial.tab))Object.assign(state,{tab:initial.tab,flag:!!initial.flag,query:''});
  if(initial?.tab==='lab')Object.assign(state,{labFilter:initial.labFilter||'',labId:initial.labId});
  if(initial?.tab==='appointments'&&initial.date&&tabs.includes('appointments'))state.date=initial.date;
  if(!tabs.includes(state.tab))state.tab=tabs[0];
  const session={key:stateKey,state,modal:null};switches.set(scope,session);
  const root=el('section','ops-desk');
  element.replaceChildren(root);
  if(!tabs.length){
    root.append(div('ops-empty',t('No operations access for this account.','Энэ бүртгэлээр үйл ажиллагаа харах эрхгүй.')));return;
  }
  const names={
    appointments:t('Front desk','Хүлээн авах'),workforce:t('Workforce','Ажилтнууд'),
    shifts:t('Shifts & time','Ээлж, ирц'),billing:t('Collections','Төлбөр'),stock:t('Supplies','Материал'),lab:t('Laboratory','Лаборатори')
  };
  const readOnly=typeof ctx.commit!=='function',stockEdit=['admin','stock'].includes(role)&&typeof ctx.commitMany==='function';
  const doctor=role==='doctor';
  const stageLabels={
    booked:t('Booked','Захиалсан'),arrived:t('Waiting','Хүлээж буй'),active:t('In treatment','Эмчилгээнд'),
    finished:t('Completed','Дууссан'),missed:t('Missed','Ирээгүй'),cancelled:t('Cancelled','Цуцалсан'),
    Prescribed:t('Prescribed','Захиалсан'),'In production':t('In production','Хийгдэж буй'),Received:t('Received','Хүлээн авсан'),Fitted:t('Fitted','Суулгасан'),Cancelled:t('Cancelled','Цуцалсан')
  };
  const people=new Map(list(ctx.clinic.patients).map(p=>[p.id,p.name]));
  const doctors=new Map(list(ctx.clinic.doctors).map(d=>[d.id,d.name]));
  const personName=id=>people.get(id)||'PT-'+String(id).padStart(4,'0');
  const clinician=id=>doctors.get(id)||t('Unassigned','Оноогоогүй');
  const visitLink=id=>typeof ctx.openPatient==='function'&&people.has(id)?
    button(personName(id),()=>ctx.openPatient(id),'plain'):el('strong','',personName(id));
  const dcount=n=>n+' '+t('days','хоног');
  const duration=n=>ctx.mn?Math.floor(n/60)+'ц '+pad(n%60)+'м':clock(n);
  const number=(name,label,value,min=0,max=999999999)=>({name,label,type:'number',value,min,max,required:true});
  const select=(name,label,options,value)=>({name,label,options,value});
  const textField=(name,label,required=true,maxLength=100,value='')=>({name,label,required,maxLength,value});
  const dateField=(name,label,value='',required=true)=>({name,type:'date',min:'1900-01-01',max:'2100-12-31',value,required,label});
  function change(values){
    Object.assign(state,values);
    if(values.date&&state.tab==='appointments')ctx.onScheduleDay?.(values.date);
    render(element,ctx);
  }
  const m=model(ctx,state);
  const headings={
    appointments:t('Today’s patient flow','Өнөөдрийн үзлэгийн явц'),
    workforce:t('People & pay planning','Хүний нөөц ба цалин'),
    shifts:t('Coverage & attendance','Ээлжийн хүрэлцээ, ирц'),
    billing:t('Payments & installments','Төлбөр ба хуваарь'),
    stock:t('Stock & reordering','Нөөц ба захиалга'),
    lab:t('Lab handoffs','Лабораторийн хяналт')
  };
  if(m.date!==m.today)headings.appointments=t('Patient flow','Үзлэгийн явц');
  const tabsRow=el('nav','ops-tabs');
  tabsRow.setAttribute('aria-label',t('Operations departments','Үйл ажиллагааны хэсгүүд'));
  for(const key of tabs){
    const b=button([icon(key),names[key]],()=>change({tab:key,query:'',flag:false}),'tab');
    b.setAttribute('aria-pressed',String(key===state.tab));
    tabsRow.append(b);
  }
  if(tabs.length>1)root.append(tabsRow);
  const toolbar=div('ops-actions');
  if(['admin','reception','doctor'].includes(role)&&typeof ctx.ask==='function')toolbar.append(button([icon('spark'),t('Ask assistant','Туслахаас асуух')],()=>{
    ctx.ask(checklist(ctx,state.tab));
  }));
  root.append(div('ops-heading',div('ops-title',el('small','',ctx.branch?.name||t('Current clinic','Одоогийн эмнэлэг')),el('h2','',headings[state.tab])),toolbar));
  const status=el('p','ops-muted');
  status.setAttribute('role','status');
  function fieldsForModal(field){
    const box=el('label','ops-field',el('span','',field.label));
    const input=el(field.options?'select':'input','');
    input.name=field.name;
    if(!field.options)input.type=field.type||'text';
    for(const [value,label] of field.options||[]){
      const option=el('option','',label);option.value=String(value);input.append(option);
    }
    if(field.value!=null)input.value=String(field.value);
    if(field.type==='checkbox'){
      input.checked=!!field.value;
      if(field.review)box.classList.add('ops-inspect');
    }
    for(const prop of ['min','max','required','maxLength'])if(field[prop]!=null)input[prop]=field[prop];
    box.append(input);return box;
  }
  function form(title,description,fields,buttonText,action,initial={},localSave=null){
    if(!root.isConnected||session.modal)return;
    const popup=el('dialog','ops-sheet');session.modal=popup;
    popup.setAttribute('aria-label',title);
    const form=el('form','',el('small','ops-muted',ctx.branch?.name||names[state.tab]),el('h3','',title),el('p','ops-muted',description));
    const grid=div('ops-formgrid'+(action==='labReview'?' ops-qc-form':''),fields.map(fieldsForModal));
    const errors=el('p','ops-muted ops-error');
    errors.setAttribute('role','alert');
    const cancel=button(t('Cancel','Болих'),()=>popup.close());
    const save=el('button','ops-cta primary',buttonText);save.type='submit';
    form.append(grid,errors,div('ops-actions',cancel,save));popup.append(form);
    let busy=false;
    popup.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
    popup.addEventListener('close',()=>{popup.remove();session.modal=null},{once:true});
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(busy||!root.isConnected||switches.get(scope)!==session)return;
      const values={...initial,...Object.fromEntries(new FormData(form))};
      busy=true;save.disabled=cancel.disabled=true;
      try{
        if(localSave){localSave(values);popup.close();return}
        const changes=propose(ctx,action,values,new Date());
        const keys=Object.keys(changes);
        if(keys.length>1)await ctx.commitMany(changes);
        else await ctx.commit(keys[0],changes[keys[0]]);
        popup.close();
        if(root.isConnected){
          status.textContent=t('Saved. Refresh to see the updated list.','Хадгаллаа. Жагсаалтыг шинэчилнэ үү.');
          root.prepend(status);
        }
      }catch(e){errors.textContent=e.message||t('Could not save. Review and try again.','Хадгалж чадсангүй. Шалгаад дахин оролдоно уу.')}
      finally{busy=false;save.disabled=cancel.disabled=false}
    });
    root.append(popup);popup.showModal();
  }
  function stats(...nodes){root.append(div('ops-metrics',nodes))}
  function block(title,...actions){
    const box=el('section','ops-card');
    box.append(div('ops-bar',el('h3','',title),div('ops-actions',actions)));
    root.append(box);return box;
  }
  function row(title,details,meta,actions=[]){
    return div('ops-row',div('ops-copy',title,details?el('span','',details):null),div('ops-rowinfo',meta),div('ops-actions',actions));
  }
  function listing(title,data,show,flagLabel,...actions){
    const search=el('input','ops-search');search.type='search';search.placeholder=t('Filter list','Жагсаалтаас хайх');search.value=state.query;
    if(state.tab==='lab')search.placeholder=t('Case, tooth, lot, shade…','Ажил, шүд, цуврал, өнгө…');
    search.setAttribute('aria-label',search.placeholder);
    const flag=button(flagLabel,()=>{state.flag=!state.flag;display();flag.setAttribute('aria-pressed',String(state.flag))},'filter');
    flag.setAttribute('aria-pressed',String(state.flag));
    const group=block(title,...actions,flag,search), body=div('ops-list');
    const listCount=el('span','ops-total');group.querySelector('h3').append(listCount);
    const more=button(t('Show more','Цааш үзэх'),()=>{limit+=40;display()},'plain');
    group.append(body,more);let limit=40;
    function display(){
      const q=state.query.trim().toLowerCase();
      const matches=data.filter(x=>(!state.flag||x.flag)&&String(x.search||'').toLowerCase().includes(q));
      listCount.textContent=String(matches.length);
      more.hidden=limit>=matches.length;
      body.replaceChildren(...matches.slice(0,limit).map(show));
      if(!matches.length)body.append(div('ops-empty',data.length?t('No matches. Try another filter.','Тохирох зүйл алга. Шүүлтүүрээ солино уу.'):t('No records for this view.','Одоогоор бүртгэл алга.')));
    }
    search.addEventListener('input',()=>{state.query=search.value;limit=40;display()});
    display();return group;
  }
  function datePicker(month=false){
    const p=el('input','ops-picker');
    p.type=month?'month':'date';p.value=month?m.month:m.date;
    p.setAttribute('aria-label',month?t('Pay month','Цалингийн сар'):t('Schedule date','Хуваарийн огноо'));
    p.min=month?'1900-01':'1900-01-01';p.max=month?'2100-12':'2100-12-31';
    p.addEventListener('change',()=>{if(p.value&&p.checkValidity())change({[month?'month':'date']:p.value})});
    toolbar.prepend(p);
    if(!month&&m.date!==m.today)toolbar.prepend(button(t('Today','Өнөөдөр'),()=>change({date:m.today}),'plain'));
  }
  const count=(arr,match)=>arr.filter(match).length;
  const note=(box,copy)=>box.append(el('p','ops-foot',copy));
  const saveLabel=t('Save','Хадгалах');
  const startLabel=t('Start','Эхлэх'),endLabel=t('End','Дуусах');
  if(state.tab==='appointments'){
    datePicker();
    if(!doctor&&typeof ctx.openSection==='function')toolbar.append(button(t('Open booking','Цаг авах'),()=>ctx.openSection('appointments'),'primary'));
    const waiting=m.queue.filter(x=>x.status==='arrived');
    stats(stat(t('Appointments','Цаг захиалга'),count(m.queue,x=>x.v.stage!=='cancelled'),m.date),
      stat(t('Waiting','Хүлээж буй'),waiting.length,t('Checked in','Ирсэн'),waiting.length?'amber':''),
      stat(t('In treatment','Эмчилгээтэй'),count(m.queue,x=>x.status==='active'),t('Active sessions','Идэвхтэй үзлэг'),'blue'),
      stat(t('Completed','Дууссан'),count(m.queue,x=>x.status==='finished'),t('Finished visits','Дууссан үзлэг'),'teal'));
    const week=div('ops-week');
    const start=shift(m.date,-((new Date(m.date+'T00:00:00Z').getUTCDay()+6)%7));
    const daysOfWeek=t(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],['Да','Мя','Лх','Пү','Ба','Бя','Ня']);
    for(let i=0;i<7;i++){
      const d=shift(start,i),num=count(m.visits,v=>day(v.start)===d&&v.stage!=='cancelled');
      const btn=button([el('span','',daysOfWeek[i]+' '+d.slice(-2)),el('b','',String(num))],()=>change({date:d,query:''}),'weekday');
      btn.setAttribute('aria-pressed',String(m.date===d));btn.title=d;week.append(btn);
    }
    block(t('Weekly load','Долоо хоногийн ачаалал'),el('small','ops-muted',start+' – '+shift(start,6))).append(week);
    listing(t('Daily queue','Өдрийн дараалал'),m.queue.map(x=>({...x,flag:['arrived','active'].includes(x.status),
      search:[personName(x.v.patient),clinician(x.v.dentist),x.v.service,stageLabels[x.status]].join(' ')})),x=>{
      const v=x.v,actions=[];
      if(!readOnly&&!doctor&&x.status==='booked'&&m.date===m.today)actions.push(button(t('Check in','Ирсэн'),
        ()=>form(t('Confirm arrival','Ирцийг батлах'),personName(v.patient)+' · '+time(minute(v.start))+' · '+clinician(v.dentist),[],t('Check in','Ирсэн'),'checkIn',{id:v.id}),'primary'));
      const when=time(minute(v.start))+' – '+time(minute(v.start)+v.minutes);
      return row(visitLink(v.patient),v.service+' · '+clinician(v.dentist),
        [el('b','',when),tag(stageLabels[x.status],x.status==='arrived'?'warn':x.status==='active'?'blue':x.status==='finished'?'good':'neutral'),
          x.elapsed?el('small','ops-muted',duration(x.elapsed)+' '+t('waiting','хүлээсэн')):null],actions);
    },t('On site','Эмнэлэгт'));
  }

  if(state.tab==='workforce'){
    datePicker(true);
    const active=m.people.filter(x=>x.pay);
    const roleText=key=>jobNames[key]?.[ctx.mn?1:0]||key;
    const jobs=Object.keys(jobNames).map(role=>[role,roleText(role)]);
    const unlinked=list(ctx.clinic.doctors).filter(d=>!m.employees.some(e=>e.doctorId===d.id));
    if(!readOnly)toolbar.append(button(t('Add employee','Ажилтан нэмэх'),()=>form(
      t('Employee profile','Ажилтны мэдээлэл'),
      t('A profile has no login access. Link a doctor to use completed attendance.','Ажилтны бүртгэл нэвтрэх эрх олгохгүй. Ирц тооцох бол эмчтэй холбоно уу.'),
      [textField('name',t('Name','Нэр')),select('role',t('Position','Албан тушаал'),jobs),
        select('doctorId',t('Linked doctor','Холбох эмч'),[['',t('No link','Холбохгүй')],...unlinked.map(d=>[d.id,d.name])]),
        dateField('licenseExpiry',t('License expiry','Лиценз дуусах'),'',false),dateField('start',t('Contract starts','Гэрээ эхлэх'),m.today),
        dateField('end',t('Contract ends','Гэрээ дуусах'),'',false),number('leaveDays',t('Annual leave days','Жилийн амралтын хоног'),0,0,366),
        select('payType',t('Pay basis','Цалингийн хэлбэр'),[['monthly',t('Monthly','Сар')],['hourly',t('Hourly','Цаг')]]),
        number('rate',t('Rate · ₮','Дүн · ₮'),0)],saveLabel,'employee'),'primary'));
    stats(
      stat(t('On contract','Гэрээтэй'),active.length,m.month),
      stat(t('Pending leave','Шийдээгүй хүсэлт'),m.pending.length,t('All dates','Бүх огноо'),m.pending.length?'amber':''),
      stat(t('Closed shifts','Хаасан ээлж'),duration(sum(active,x=>x.pay.total)),t('Linked doctors','Холбосон эмч нар'),'blue'),
      stat(t('Projected gross','Тооцоолсон цалин'),clinicMoney(sum(active,x=>x.pay.amount)),t('Before deductions','Суутгалын өмнө'),'teal'));
    const review=block(t('Leave requests','Амралтын хүсэлт'),el('small','ops-muted',t('Pending only','Шийдээгүй хүсэлт')));
    if(!m.pending.length)review.append(div('ops-empty',t('No leave requests to review.','Шинэ хүсэлт алга.')));
    for(const item of m.pending){
      const {person,r,affected}=item;
      const summary=r.start+' – '+r.end+' · '+dcount(days(r.start,r.end)+1);
      const impact=affected.length+' '+t('bookings affected','цаг давхцсан');
      const actions=[];
      if(!readOnly)for(const status of ['rejected','approved']){
        const label=status==='approved'?t('Approve','Батлах'):t('Reject','Татгалзах');
        actions.push(button(label,()=>form(label+' · '+person.name,summary+' · '+impact+'. '+
          t('This decision is final. Review conflicting bookings separately.','Шийдвэр эцсийнх. Давхцсан захиалгыг тусад нь шалгана уу.'),
          [],label,'reviewLeave',{id:r.id,status}),status==='approved'?'primary':'alt'));
      }
      review.append(row(el('strong','',person.name),summary,[tag(impact,affected.length?'warn':'neutral')],actions));
    }
    const assumptions=button(t('Pay assumptions','Цалингийн тохиргоо'),()=>form(
      t('Gross pay preview','Цалин урьдчилан тооцох'),
      t('Local planning assumptions only. Overtime is the portion above regular hours on each day.','Зөвхөн төлөвлөлтөд. Өдөрт ажилласан цагийн энгийн цагаас давсан хэсгийг илүү цагаар тооцно.'),
      [number('standard',t('Standard hours / month','Сарын нормт цаг'),state.standard,1,744),
        number('regular',t('Regular hours / day','Өдрийн энгийн цаг'),state.regular,1,24),
        number('premium',t('Overtime rate · %','Илүү цагийн хувь · %'),state.premium,100,500)],t('Apply preview','Тооцох'),null,{},v=>
        change({standard:+v.standard,regular:+v.regular,premium:+v.premium})));
    const warn={
      missingLicense:t('No license date','Лицензийн огноогүй'),expired:t('License expired','Лиценз дууссан'),
      expiring:t('License due','Лиценз дуусах'),ended:t('Contract ended','Гэрээ дууссан'),ending:t('Contract due','Гэрээ дуусах')
    };
    const group=listing(t('Employees','Ажилтнууд'),m.people.map(x=>({...x,flag:!!(x.warnings.length||x.pay?.open),
        search:x.person.name+' '+roleText(x.person.role)})),x=>{
      const e=x.person,personTitle=roleText(e.role)+' · '+String(m.month.slice(0,4))+' · '+dcount(x.remaining)+' '+t('leave left','амралт үлдсэн');
      const actions=[],info=x.warnings.map(w=>tag(warn[w]+(w==='missingLicense'?'':' · '+(w.startsWith('end')?e.end:e.licenseExpiry)),'warn'));
      if(x.pay?.open)info.push(tag(t('Open shift excluded','Хаагаагүй ээлж ороогүй'),'warn'));
      if(x.pay&&e.doctorId){
        info.push(words(clinicMoney(x.pay.amount),duration(x.pay.total)+' · '+t('OT ','Илүү ')+duration(x.pay.overtime)));
      }else info.push(tag(x.pay?t('No attendance link','Ирц холбоогүй'):t('Outside contract','Гэрээний гадна')));
      if(!readOnly)actions.push(button(t('Request leave','Амралт хүсэх'),()=>form(e.name,
        t('Both dates and weekends count. The balance changes on approval.','Амралтын өдөр болон эхлэх, дуусах өдрийг тоолно. Батлагдах үед үлдэгдэл өөрчлөгдөнө.'),
        [dateField('start',startLabel,m.today),dateField('end',endLabel,m.today)],t('Submit','Илгээх'),'leave',{employee:e.id})));
      return row(el('strong','',e.name),personTitle,info,actions);
    },t('Review','Шалгах'),assumptions);
    note(group,t('Estimates use closed attendance in the selected month and contract. Monthly rates use ','Сонгосон сарын гэрээт хугацааны хаасан ирцээр тооцно. Сарын цалинг ')+
      state.standard+t(' standard hours. Hours above ',' цагт хуваана. Өдөрт ')+state.regular+
      t(' per day are weighted at ',' цагаас илүү хэсгийг ')+state.premium+
      t('%. No taxes, deductions or unlinked time included. No payment is posted.','% тооцно. Татвар, суутгал болон холбоогүй ирц ороогүй. Цалин олгохгүй.'));
  }
  if(state.tab==='shifts'){
    datePicker();
    const flags={contract:t('Outside contract','Гэрээний гадна'),leave:t('On leave','Чөлөөтэй'),missing:t('No shift','Ээлжгүй'),outside:t('Outside shift','Ээлжийн гадна')};
    const live=m.attendance.filter(x=>!x.outAt);
    const minutes=sum(m.roster,x=>x.planned);
    stats(stat(t('Planned hours','Төлөвлөсөн цаг'),duration(minutes),m.date,'teal'),
      stat(t('Booked hours','Захиалсан цаг'),duration(sum(m.roster,x=>sum(x.schedule,v=>v.minutes))),t('Open bookings','Идэвхтэй цаг')),
      stat(t('Review bookings','Шалгах цаг'),sum(m.roster,x=>x.risks.length),t('Coverage flags','Давхцал ба ээлж'),'amber'),
      stat(t('Clocked in','Ажиллаж буй'),live.length,t('Open shifts now','Хаагаагүй ээлж'),'blue'));
    const hours=interval=>interval?time(interval[0])+' – '+time(interval[1]):flags.missing;
    function planShift(item){
      const p=item.plan, leave=p?.leave,full=leave?.[1]===1440;
      const current=p?p.shift:[540,1080];
      const picker=(key,title,value)=>({type:'time',name:key,label:title,value:value==null?'':time(value)});
      form(item.doctor.name+' · '+m.date,t('Clear both times to remove an interval. Approved leave takes precedence.','Цагийн хосыг хоосолбол арилна. Батлагдсан амралт давуу үйлчилнэ.'),
        [picker('start',t('Shift starts','Ээлж эхлэх'),current?.[0]),picker('end',t('Shift ends','Ээлж дуусах'),current?.[1]),
          picker('awayStart',t('Away from','Чөлөө эхлэх'),full?null:leave?.[0]),picker('awayEnd',t('Away until','Чөлөө дуусах'),full?null:leave?.[1]),
          {name:'allDay',type:'checkbox',label:t('Away all day','Бүтэн өдрийн чөлөө'),value:!!full}],
        saveLabel,'staffing',{dentist:item.doctor.id,date:m.date});
    }
    const group=listing(t('Dentist coverage','Эмчийн ээлж'),m.roster.map(x=>({...x,flag:x.risks.length>0,search:x.doctor.name})),x=>{
      const active=live.find(a=>a.dentist===x.doctor.id);
      let details=hours(x.plan?.shift);
      if(x.away||x.outside)details+=' · '+(x.away?flags.leave:flags.contract);
      else if(x.leave)details+=' · '+flags.leave+' '+hours(x.leave);
      const actions=[];
      if(!readOnly){
        actions.push(button(t('Edit shift','Ээлж засах'),()=>planShift(x)));
        if(m.date===m.today){
          const label=active?t('Clock out','Гарсан цаг'):t('Clock in','Ирсэн цаг');
          actions.push(button(label,()=>form(label,x.doctor.name+' · '+t('Record the current workstation time?','Энэ компьютерийн цагаар бүртгэх үү?'),
            [],label,'clock',{dentist:x.doctor.id,activeId:active?.id||null}),'primary'));
        }
      }
      const item=div('ops-shift',row(el('strong','',x.doctor.name),details,
        [words(duration(x.planned),x.schedule.length+' '+t('bookings','захиалга')),
          active?tag(t('Since ','Ирсэн ')+plain(active.inAt).slice(0,16).replace('T',' '),'good'):null],actions));
      for(const {v,reason} of x.risks)item.append(div('ops-conflict',tag(flags[reason],'warn'),time(minute(v.start)),visitLink(v.patient)));
      return item;
    },t('Conflicts','Давхцал'));
    note(group,t('Flags cover upcoming and checked-in bookings on this date. Changing a shift does not move bookings.','Сонгосон өдрийн захиалсан болон ирсэн цагийг шалгана. Ээлж засахад цагийн захиалга шилжихгүй.'));
  }
  if(state.tab==='billing'){
    const b=m.billing;
    stats(stat(t('Invoiced','Нэхэмжилсэн'),clinicMoney(b.invoiced),m.today.slice(0,7)),
      stat(t('Collected','Орсон төлбөр'),clinicMoney(b.collected),m.today.slice(0,7),'teal'),
      stat(t('Open balance','Авлага'),clinicMoney(b.outstanding),t('All invoices','Бүх нэхэмжлэх')),
      stat(t('Past due','Хугацаа хэтэрсэн'),clinicMoney(b.overdue),t('Unpaid installments','Төлөөгүй хэсэг'),'amber'));
    const box=listing(t('Invoice ledger','Нэхэмжлэлийн бүртгэл'),b.rows.map(x=>({...x,flag:x.late>0||x.dueNow>0,
      search:[x.r.id,personName(x.r.patient),clinician(x.r.dentist),x.r.description].join(' ')})),x=>{
      const r=x.r,meta=[words(clinicMoney(x.balance),t('Remaining','Үлдэгдэл'))];
      if(x.late)meta.push(tag(t('Overdue ','Хэтэрсэн ')+clinicMoney(x.late),'warn'));
      if(x.dueNow)meta.push(tag(t('Due today ','Өнөөдөр ')+clinicMoney(x.dueNow),'blue'));
      if(!x.late&&!x.dueNow)meta.push(tag(x.balance?x.next||t('No schedule','Хуваарьгүй'):t('Paid','Төлсөн'),x.balance?'neutral':'good'));
      return row(visitLink(r.patient),'#'+r.id+' · '+day(r.date)+' · '+r.description,meta);
    },t('Due now','Төлөх хугацаа болсон'));
    note(box,t('Payments reduce the earliest installment first. Due today ','Төлбөрийг хамгийн эхний хуваариас хасна. Өнөөдөр төлөх ')+clinicMoney(b.dueToday)+
      t('. Collected includes earlier invoices paid this month.','. Энэ сард орсон өмнөх нэхэмжлэлийн төлбөр багтсан.'));
  }
  if(state.tab==='lab'){
    const jobs=m.lab,tech=role==='lab'||role==='admin';
    const holdTitle=t('QC hold','Шалгалтаар саатсан'),signed=t('QC signed','Шалгалт баталсан');
    const overdue=t('Overdue','Хугацаа хэтэрсэн'),today=t('Due today','Өнөөдөр дуусах');
    if(ctx.remote&&ctx.openPassports&&!readOnly&&role!=='lab'){
      toolbar.append(button(t('New lab order','Шинэ захиалга'),()=>ctx.openPassports({newOrder:true}),'primary'));
    }
    const options=[
      ['',t('All stages','Бүх үе шат'),()=>true],
      ['hold',holdTitle,x=>x.held],
      ['late',overdue,x=>x.late],
      ['today',today,x=>x.dueToday],
      ['review',t('Needs QC','Шалгах шаардлагатай'),x=>x.needsQc],
      ...[...following.keys(),'Fitted','Cancelled'].map(k=>[k,stageLabels[k],x=>x.r.stage===k])
    ];
    const focus=jobs.find(x=>x.r.id===state.labId);
    const filter=options.find(([key])=>key===state.labFilter)||options[0];
    const stagePicker=el('select','ops-picker');
    stagePicker.setAttribute('aria-label',t('Case stage or priority','Ажлын үе шат, төлөв'));
    for(const [key,label,predicate] of options){
      const option=el('option','',label+' · '+count(jobs,predicate));option.value=key;stagePicker.append(option);
    }
    stagePicker.value=filter[0];
    const choose=key=>change({labFilter:key,labId:null,query:'',flag:false});
    stagePicker.addEventListener('change',()=>choose(stagePicker.value));
    const metric=(key,title,caption,style)=>{
      const k=options.find(([v])=>v===key);
      const b=button([el('span','ops-muted',title),el('b','',count(jobs,k[2])),el('small','',caption)],
        ()=>choose(filter[0]===key?'':key));
      b.className='ops-metric ops-cta lab-metric '+style;
      b.setAttribute('aria-pressed',String(!focus&&filter[0]===key));
      return b;
    };
    stats(metric('review',t('Needs QC','Шалгах шаардлагатай'),t('Review before receipt','Хүлээн авахаас өмнө шалгах'),'blue'),
      metric('today',today,m.today,'teal'),
      metric('late',overdue,t('Past due date','Дуусах өдөр өнгөрсөн'),'amber'),
      metric('hold',holdTitle,t('Action required','Шийдэх шаардлагатай'),'amber'));
    const data=(focus?[focus]:jobs.filter(filter[2])).map(x=>{
      const r=x.r;
      return {...x,flag:x.active,search:['#'+r.id,r.lab,r.work,r.shade,personName(r.patient),clinician(r.dentist),
        stageLabels[r.stage],...(r.teeth||[r.tooth]),...r.history.map(e=>e.lot)].join(' ')};
    });
    const list=listing(t('Case tracking','Ажлын явц'),data,x=>{
      const {r,latest,held,reviewed,needsQc}=x,stage=following.get(r.stage),actions=[];
      const work='#'+r.id+' · '+r.work+' · FDI '+(r.teeth||[r.tooth]).join(', ');
      const subtitle=[clinician(r.dentist),r.lab,r.shade?t('Shade ','Өнгө ')+r.shade:''].filter(Boolean).join(' · ');
      const label=personName(r.patient)+' · '+work+' · '+subtitle;
      const producing=r.stage==='In production';
      if(!readOnly&&tech&&producing){
        if(!reviewed){
          const move=held?t('Resolve hold','Шалтгаан арилсан'):t('Sign QC','Шалгалт батлах');
          const confirm=(name,label)=>({type:'checkbox',name,label,required:true,review:true});
          actions.push(button(move,()=>form(move,label+(held?' · '+latest.note:''),
            [textField('lot',t('Material lot · private','Материалын цуврал · дотоод')),
              textField('note',held?t('How was the issue resolved?','Асуудлыг хэрхэн шийдсэн бэ?'):t('Private note (optional)','Дотоод тайлбар (заавал биш)'),held,240),
              confirm('orderChecked',t('I checked the order, FDI teeth and requested shade.','Захиалга, шүдний дугаар болон өнгийг тулгасан.')),
              confirm('finishChecked',t('I checked the finished work and packaging for handover.','Бэлэн ажил, хүлээлгэн өгөх савлагааг шалгасан.'))],
            t('Sign QC','Шалгалт батлах'),'labReview',{id:r.id,qc:'cleared'}),'primary'));
        }
        if(!held){
          const move=t('Put on hold','Түр саатуулах');
          actions.push(button(move,()=>form(move,label,[textField('note',t('Reason and next step · private','Шалтгаан ба дараагийн алхам · дотоод'),true,240)],
            move,'labReview',{id:r.id,qc:'hold'})));
        }
      }
      if(stage&&!readOnly&&!needsQc&&(role!=='lab'||stage!=='Fitted')){
        const move=stage==='In production'?t('Start production','Үйлдвэрлэл эхлэх'):stage==='Received'?
          t('Confirm receipt','Хүлээн авсныг батлах'):t('Record fitting','Суулгалт бүртгэх');
        const hint=stage==='Received'?t('Confirm only after the clinic receives this work.','Эмнэлэг хүлээн авсны дараа батална уу.'):
          stage==='Fitted'?t('Confirm only after fitting.','Суулгасны дараа батална уу.'):t('Check the prescription before starting.','Эхлэхийн өмнө захиалгыг шалгана уу.');
        actions.push(button(move,()=>form(move,label+' · '+hint,[],t('Confirm','Батлах'),'labStage',{id:r.id,stage}),'primary'));
      }
      if(ctx.remote&&ctx.openPassports&&['Received','Fitted'].includes(r.stage)){
        actions.push(button(t('Passport','Паспорт'),()=>ctx.openPassports({labId:r.id})));
      }
      const priority=x.late?overdue+' · '+r.due:x.dueToday?today:r.due;
      const tags=[tag(stageLabels[r.stage],x.active?'blue':'neutral'),tag(priority,x.late?'warn':x.dueToday?'good':'neutral')];
      if(held)tags.push(tag(holdTitle,'warn'));
      else if(reviewed)tags.push(tag(signed,'good'));
      else if(needsQc)tags.push(tag(t('Needs QC','Шалгах шаардлагатай'),'warn'));
      const summary=el('summary','',t('Order & history','Захиалга ба түүх')+' · '+r.history.length);
      const events=r.history.map(event=>{
        const text=event.qc==='hold'?holdTitle:event.qc==='cleared'?signed:stageLabels[event.stage];
        return el('li','',el('b','',text),' · '+event.actor+' · '+plain(event.at).slice(0,16).replace('T',' '),
          event.lot?el('span','',t('Lot ','Цуврал ')+event.lot):null,event.note?el('span','',event.note):null);
      });
      const details=el('details','ops-case-history',summary,
        el('p','',r.instructions||t('No additional instructions.','Нэмэлт заавар алга.')),
        el('ol','',events));
      details.open=!!focus;
      const top=row([el('strong','',work),visitLink(r.patient)],subtitle,tags,actions);
      return el('article','ops-case'+(held?' is-held':''),top,
        held?div('ops-hold-note',el('b','',holdTitle+' · '),latest.note):null,details);
    },t('Open only','Нээлттэй'),focus?button(t('Show all cases','Бүгдийг харах'),()=>choose('')):stagePicker);
    note(list,t('Holds appear first. Review instructions and record the material lot before handover. The clinical team records fitting.',
      'Саатсан ажлууд эхэнд харагдана. Зааврыг шалгаж, материалын цувралыг хүлээлгэн өгөхөөс өмнө бүртгэнэ. Суулгалтыг эмнэлгийн баг бүртгэнэ.'));
  }
  if(state.tab==='stock'){
    const s=m.stock,windowLabel=t('Forecast','Тооцох хугацаа');
    const period=el('select','ops-picker');
    period.setAttribute('aria-label',windowLabel);
    for(const n of [7,14,30]){
      const option=el('option','',windowLabel+' · '+dcount(n));option.value=String(n);period.append(option);
    }
    period.value=String(state.horizon);
    period.addEventListener('change',()=>change({horizon:+period.value}));
    toolbar.prepend(period);
    if(stockEdit)toolbar.append(button(t('Add lot','Цуврал нэмэх'),()=>form(t('New inventory lot','Шинэ цуврал'),
      t('Create one batch. Use consistent material and unit names across lots.','Ижил материал, нэгжийг бүх цувралд нэг нэрээр бүртгэнэ.'),
      [textField('material',t('Material','Материал')),textField('lot',t('Lot code','Цувралын дугаар')),textField('unit',t('Unit','Нэгж'),true,30),
        dateField('expiry',t('Expiry','Хугацаа дуусах')),number('quantity',t('Quantity','Тоо ширхэг'),1,1),
        number('minimum',t('Minimum stock','Доод үлдэгдэл'),0)],saveLabel,'addLot'),'primary'));
    stats(stat(t('Materials','Материал'),s.rows.length,t('Grouped by unit','Нэгжээр бүлэглэв')),
      stat(t('Reorder','Захиалах'),s.reorder,dcount(state.horizon),'blue'),
      stat(t('Expiring lots','Дуусах цуврал'),s.soon,t('Within 30 days','30 хоногийн дотор'),'amber'),
      stat(t('Expired lots','Хугацаа дууссан'),s.expired,t('Excluded from stock','Үлдэгдэлд ороогүй'),s.expired?'amber':''));
    const exportBtn=button(t('Order list · CSV','Захиалга · CSV'),()=>{
      const link=el('a','');
      link.href=URL.createObjectURL(new Blob([shoppingList(s)],{type:'text/csv;charset=utf-8'}));
      link.download='order-'+m.today+'-'+state.horizon+'d.csv';
      root.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),5000);
    });
    exportBtn.disabled=!s.reorder;
    const expired=t('Expired','Хугацаа дууссан'),soon=t('Due soon','Дуусах дөхсөн');
    const group=listing(t('Lots by expiry','Цуврал ба хугацаа'),s.rows.map(g=>({...g,flag:g.review,
      search:[g.material,g.unit,...g.lots.map(l=>l.lot)].join(' ')})),g=>{
      const summary=g.usable+' '+g.unit+' · '+t('Min. ','Доод ')+g.min+' · '+t('Used in 28 days ','28 хоногт хэрэглэсэн ')+g.used;
      const info=[];
      if(g.usable<=g.min)info.push(tag(t('Low stock','Бага нөөц'),'warn'));
      if(g.buy)info.push(tag(t('Order ','Захиалах ')+g.buy+' '+g.unit,'blue'));
      const section=div('ops-lots',row(el('strong','',g.material),summary,info));
      for(const lot of g.lots){
        const isExpired=lot.expiry<m.today;
        const details=[el('span','ops-muted',lot.expiry),el('b','',lot.quantity+' '+g.unit)];
        if(isExpired||lot.expiry<=shift(m.today,30))details.unshift(tag(isExpired?expired:soon,'warn'));
        const actions=[];
        if(stockEdit&&lot.received<=m.today&&(!isExpired||lot.quantity>0)){
          const kinds=[['Discard',t('Discard','Актлах')]];
          if(!isExpired)kinds.unshift(['Receive',t('Receive','Хүлээн авах')],['Use',t('Use','Зарлага')]);
          actions.push(button(t('Record movement','Хөдөлгөөн'),()=>form(g.material+' · '+lot.lot,
            lot.quantity+' '+g.unit+' · '+t('A reason is required for use or discard. Omit patient information.','Зарлага ба актлахад шалтгаан бичнэ. Үйлчлүүлэгчийн мэдээлэл бүү оруул.'),
            [select('kind',t('Movement','Хөдөлгөөн'),kinds),number('quantity',t('Quantity','Тоо ширхэг'),1,1),
              textField('note',t('Reason','Шалтгаан'),false,200)],saveLabel,'stock',{id:lot.id})));
        }
        section.append(row(el('span','ops-muted',lot.lot),'',details,actions));
      }
      return section;
    },t('Review','Шалгах'),exportBtn);
    note(group,t('Order suggestion uses 28 complete days of use, scaled to your forecast and rounded up, plus the highest minimum for each material and unit, less usable stock. Check expiry and orders in transit before buying.',
      'Өмнөх бүтэн 28 хоногийн зарцуулалтыг сонгосон хугацаанд шилжүүлэн дээш тоймлож, материал ба нэгжийн хамгийн өндөр доод үлдэгдлийг нэмээд ашиглах боломжтой нөөцийг хасна. Захиалахаас өмнө хугацаа, замд яваа захиалгыг шалгана уу.'));
  }
}
const api=Object.freeze({render,model,brief,checklist,examples,propose,shoppingList,gross,paymentPlan,capacity,inventory,tabsFor});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentOps=api;
})(globalThis);
