// Shift handover. Only counts and fixed labels leave the working snapshot.
((root)=>{
'use strict';
const count=(rows,test)=>rows.filter(test).length;
function financeSummary(data){
 const latest=data.counts?.find(c=>c.date===data.today);
 const close=!Array.isArray(data.counts)?'unknown':!latest?'open':latest.changed?'changed':
  Object.values(latest.difference).some(Boolean)?'variance':'matched';
 return {close,
  bills:count(data.expenses,x=>x.balance>0&&x.due&&x.due<=data.today),
  verify:count(data.receipts,x=>['unknown','sending'].includes(x.status))};
}
function staffSummary(data){
 const byMonth=new Map();
 for(const run of data.runs){
  if(!['draft','approved'].includes(run.status))continue;
  const month=run.month,record=byMonth.get(month)||{month,draft:0,approved:0};
  record[run.status]++;byMonth.set(month,record);
 }
 return {pay:[...byMonth.values()].sort((a,b)=>a.month.localeCompare(b.month)),
  overnight:count([...data.timesheets,...data.attendance],x=>!x.outAt&&x.inAt.slice(0,10)<data.today)};
}
function equipmentSummary(data){
 return {unavailable:count(data.devices,x=>['fault','offline'].includes(x.status)),
  running:count(data.devices,x=>x.status==='running'),due:data.care.due,issues:data.care.issues};
}
function summary(m,role,t,extra={}){
 const groups=[];
 const group=(icon,title)=>{const g={icon,title,rows:[]};groups.push(g);
  return (key,label,value,flag=!!value)=>g.rows.push({key,label,value,flag})};
 if(!m.tabs.includes('appointments')||!['reception','doctor','admin'].includes(role))return groups;
 const visits=group('appointments',t('Today’s visits','Өнөөдрийн үзлэг'));
 visits('schedule',t('Waiting for treatment','Эмчилгээ хүлээж буй'),count(m.queue,x=>x.status==='arrived'));
 visits('schedule',t('In treatment','Эмчилгээ хийж буй'),count(m.queue,x=>x.status==='active'),false);
 visits('schedule',t('Completed today','Өнөөдөр дууссан'),count(m.queue,x=>x.status==='finished'),false);
 if(role==='reception')return groups;
 if(m.lab){
  const lab=group('lab',t('Laboratory','Лаборатори'));
  lab('lab-hold',t('On quality hold','Чанарын шалгалтаар түр зогссон'),count(m.lab,x=>x.held));
  lab('lab-late',t('Open past due','Хугацаа хэтэрсэн'),count(m.lab,x=>x.late));
  lab('lab-today',t('Due today','Өнөөдөр хүлээлгэх'),count(m.lab,x=>x.active&&x.r.due===m.today));
  lab('lab-Received',t('Received for fitting','Тааруулахаар хүлээн авсан'),count(m.lab,x=>x.r.stage==='Received'));
 }
 if(role==='admin'&&m.billing){
  const fin=group('billing',t('Finance','Санхүү'));
  fin('collections',t('Invoices due or overdue','Төлөх хугацаа болсон нэхэмжлэл'),count(m.billing.rows,x=>x.late||x.dueNow));
  if(extra.finance){
   const f=extra.finance;
   fin('expenses',t('Supplier bills due or overdue','Нийлүүлэгчид төлөх өглөг'),f.bills);
   fin('receipts',t('Check issuance with POS','POS дээр шалгах баримт'),f.verify);
   const close={changed:t('Recheck','Дахин шалгах'),open:t('Open','Нээлттэй'),variance:t('Difference','Зөрүүтэй'),matched:t('Matched','Таарсан'),unknown:t('Unavailable','Тодорхойгүй')};
   fin('reconcile',t('Today’s reconciliation','Өнөөдрийн тулгалт'),close[f.close],f.close!=='matched');
  }
 }
 if(role==='admin'&&m.pending){
  const hr=group('workforce',t('HR','Хүний нөөц'));
  hr('workforce',t('Leave awaiting review','Шалгах чөлөөний хүсэлт'),m.pending.length);
  hr('workforce',t('Leave requests affecting bookings','Захиалгатай давхцсан хүсэлт'),count(m.pending,p=>p.affected.length));
  if(extra.hr){
   hr('attendance',t('Time logs open overnight','Өчигдрөөс хаагдаагүй ирц'),extra.hr.overnight);
   for(const x of extra.hr.pay){
    if(x.draft)hr('payroll-'+x.month,t('Draft payslips','Цалингийн ноорог')+' · '+x.month,x.draft);
    if(x.approved)hr('payroll-'+x.month,t('Approved, awaiting payment','Баталсан, төлөөгүй цалин')+' · '+x.month,x.approved);
   }
   if(!extra.hr.pay.length)hr('payroll',t('Payslips awaiting action','Хүлээгдэж буй цалин'),0);
  }
 }
 if(m.stock){
  const stock=group('stock',t('Stock lots','Барааны цуврал'));
  stock('stock',t('Materials at or below minimum','Доод хэмжээнд хүрсэн материал'),m.stock.low);
  stock('stock',t('Expired lots with stock','Үлдэгдэлтэй хугацаа дууссан'),m.stock.expired);
  stock('stock',t('Expiring within 30 days','30 хоногт хугацаа дуусах'),m.stock.soon);
 }
 if(role==='admin'&&extra.overview){
  const service=group('equipment',t('Equipment','Төхөөрөмж'));
  const s=extra.overview;
  service('equipment',t('Running now','Одоо ажиллаж буй'),s.running,false);
  service('equipment',t('Fault or offline','Алдаатай эсвэл холболтгүй'),s.unavailable);
  service('care',t('Maintenance due','Үйлчилгээний хугацаа болсон'),s.due);
  service('care',t('Open issues','Шийдээгүй асуудал'),s.issues);
 }
 return groups;
}
function csv(groups,date,branch,t){
 const lines=[[t('Date','Огноо'),t('Branch ID','Салбарын дугаар'),t('Area','Хэсэг'),t('Check','Шалгах зүйл'),t('Result','Үр дүн')]];
 for(const g of groups)for(const row of g.rows)lines.push([date,Number(branch),g.title,row.label,row.value]);
 const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
 return '\uFEFF'+lines.map(row=>row.map(quote).join(',')).join('\r\n');
}
async function mount(host,ctx){
 const {m,role,t,e,icon,read,rev,branch,valid,open}=ctx;
 const extra={},missing=[];
 const services=role==='admin'?['hr','finance','overview'].filter(key=>ctx[key]):[];
 if(services.length)host.textContent=t('Checking branch records…','Салбарын бүртгэлийг шалгаж байна…');
 await Promise.all(services.map(async key=>{
  try{
   const data=await read(key);
   if(!valid())return;
   // Do not present numbers from different clinic revisions or different days together.
   if(data.revision!==rev||(key!=='overview'&&data.today!==m.today))throw Error('Refresh');
   extra[key]=({hr:staffSummary,finance:financeSummary,overview:equipmentSummary})[key](data);
  }catch(err){if(err.status===401&&valid())return ctx.lock();missing.push(key)}
 }));
 if(!valid())return;
 const groups=summary(m,role,t,extra);
 const cards=groups.map(g=>'<section class="panel ho-card"><div>'+icon(g.icon)+'<h2>'+e(g.title)+'</h2></div>'+
  g.rows.map(r=>'<button type="button" class="ho-row" data-review="'+e(r.key)+'"><span>'+e(r.label)+'</span><b'+(r.flag?' class="ho-alert"':'')+'>'+e(r.value)+'</b>'+icon('arrow')+'</button>').join('')+'</section>').join('');
 const failed=missing.map(k=>({finance:t('Finance','Санхүү'),hr:t('HR','Хүний нөөц'),overview:t('Equipment','Төхөөрөмж')})[k]).join(', ');
 host.innerHTML='<div class="ho-tools"><span>'+e(m.today)+' · '+t('Select a row to review it. Some items appear in more than one row.','Мөрийг сонгож шалгана уу. Нэг ажил хэд хэдэн мөрөнд багтаж болно.')+'</span>'+
 '<div class="actions"><button class="hbtn" data-do="refresh">'+t('Refresh','Шинэчлэх')+'</button>'+
 (missing.length?'':'<button class="hbtn primary" data-export>'+t('Save summary CSV','Тойм CSV татах')+'</button>')+'</div></div>'+
 (missing.length?'<p class="ho-error" role="alert">'+e(failed)+' · '+t('Partial results. Refresh and verify the clinic date before export.','Мэдээлэл дутуу байна. Огноог шалгаж дахин шинэчилнэ үү.')+'</p>':'')+
 '<div class="ho-grid">'+cards+'</div>';
 host.onclick=ev=>{
  if(!valid())return;
  const button=ev.target.closest('button');
  if(button?.dataset.review)return open(button.dataset.review);
  if(!button?.hasAttribute('data-export')||missing.length)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv(groups,m.today,branch,t)],{type:'text/csv;charset=utf-8'}));
  a.download='handover-'+Number(branch)+'-'+m.today+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 };
}
const api={mount,summary,csv,financeSummary,staffSummary};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentHandover=api;
})(globalThis);
