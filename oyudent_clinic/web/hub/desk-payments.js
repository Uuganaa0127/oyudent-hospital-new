/* Branch checkout. All balances and posting permissions are owned by the server. */
((root)=>{
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const money=n=>Number(n).toLocaleString('en-US')+' ₮';
const methods=t=>({'Cash':t('Cash','Бэлэн'),'Card':t('Card','Карт'),'Bank transfer':t('Transfer','Шилжүүлэг'),'QPay':'QPay','Other':t('Other','Бусад')});
const btn=(key,text,primary=false,id='')=>'<button type="button" class="hbtn'+(primary?' primary':'')+'" data-pay="'+key+'" data-id="'+esc(id)+'">'+esc(text)+'</button>';
const tile=(label,value)=>'<div><small>'+esc(label)+'</small><b>'+esc(value)+'</b></div>';
const line=(label,value)=>'<div class="dp-line"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
const box=(title,html)=>'<section class="panel dp-box"><h2>'+esc(title)+'</h2>'+html+'</section>';
function table(head,rows,t){
 if(!rows.length)return '<p>'+t('No activity in this period.','Энэ хугацаанд хөдөлгөөн алга.')+'</p>';
 return '<div class="dp-scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function analytics(r,t){
 const f=r.funds, labels=methods(t), count=key=>r.doctors.reduce((s,d)=>s+d[key],0);
 const done=count('finished'), missed=count('missed'), rate=done+missed?(100*missed/(done+missed)).toFixed(1)+'%':'—';
 const paid=t('Collected','Орлого'),billed=t('Invoiced','Нэхэмжилсэн'),complete=t('Completed','Дууссан'),absent=t('Missed','Ирээгүй'),cancel=t('Cancelled','Цуцалсан');
 return '<div class="dp-metrics">'+tile(paid,money(f.collected))+tile(billed,money(f.invoiced))+
  tile(t('Outstanding now','Одоогийн үлдэгдэл'),money(f.outstanding))+tile(complete,done)+'</div>'+
  '<div class="dp-report">'+box(t('Collections','Төлбөрийн задаргаа'),
   Object.entries(f.methods).map(([key,value])=>line(labels[key],money(value))+
    '<div class="dp-meter"><i style="width:'+Math.min(100,value*100/(f.collected||1))+'%"></i></div>').join('')+
   '<p>'+t('QPay is included in bank transfers in Finance.','Санхүү хэсэгт QPay нь шилжүүлэгт багтана.')+'</p>')+
  box(t('Visit outcomes','Үзлэгийн үр дүн'),line(absent,missed)+line(cancel,count('cancelled'))+
   line(t('Missed / completed and missed','Ирээгүй / дууссан ба ирээгүй'),rate)+
   line(t('Survey responses','Санал асуулгын тоо'),r.feedback.count)+line(t('Average score','Дундаж үнэлгээ'),r.feedback.average??'—'))+
  box(t('Health report preparation','Эрүүл мэндийн тайлангийн бэлтгэл'),
   line(t('Reviewed','Хянасан'),r.records.reviewed)+line(t('Awaiting review','Хяналт хүлээж буй'),r.records.drafts)+
   line(t('Need dentist draft','Эмчийн ноорог дутуу'),r.records.missing)+
   '<p>'+t('Visit records only. No government submission.','Зөвхөн үзлэгийн бүртгэл. Тайлан илгээгээгүй.')+'</p>')+
  box(t('eBarimt review','И-баримтын хяналт'),line(t('Fully paid invoices','Бүрэн төлсөн'),f.paid)+
   line(t('Issued','Олгосон'),f.issued)+line(t('For Finance review','Санхүү хянах'),f.paid-f.issued)+
   '<p>'+t('By final payment date. Review exceptions in Finance.','Бүрэн төлсөн өдрөөр. Санхүү хэсгээс шалгана уу.')+'</p>')+'</div>'+
  box(t('Dentists','Эмч нар'),table([t('Dentist','Эмч'),complete,absent,cancel,billed,paid],
   r.doctors.map(d=>[d.name,d.finished,d.missed,d.cancelled,money(d.invoiced),money(d.collected)]),t))+
  '<div class="dp-report">'+box(t('Services','Үйлчилгээ'),table([t('Service','Үйлчилгээ'),complete,absent,cancel],
   r.services.map(s=>[s.name,s.finished,s.missed,s.cancelled]),t))+
  box(t('Chair use','Сандлын ашиглалт'),table([t('Room','Өрөө'),t('Used min','Ашигласан мин'),t('Shift min','Ээлжийн мин'),'%'],
   r.chairs.map(s=>[s.room,s.available?s.used:'—',s.available||'—',s.available?Math.round(100*s.used/s.available)+'%':'—']),t)+
   '<p>'+t('Completed treatment within recorded shifts, using current room assignments. Missing shifts have no percentage.',
    'Одоогийн өрөөний хуваарилалтаар бүртгэлтэй ээлжид дууссан эмчилгээ. Ээлжгүй бол хувь тооцохгүй.')+'</p>')+'</div>';
}
function mount(host,ctx,focus={}){
 if(!['reception','admin'].includes(ctx.role))return;
 const t=ctx.T, labels=methods(t),branch=ctx.branch.id;
 const patients=new Map(ctx.clinic.patients.map(p=>[p.id,p.name])),doctors=new Map(ctx.clinic.doctors.map(d=>[d.id,d.name]));
 const patient=id=>patients.get(id)||'#'+id,doctor=id=>doctors.get(id)||id;
 const done=ctx.clinic.visits.filter(v=>v.stage==='finished').sort((a,b)=>b.start.localeCompare(a.start));
 const byId=new Map(done.map(v=>[v.id,v]));
 let state,active=true,busy=false,dirty=false,selection=focus.visit?'v'+focus.visit:focus.invoice?'i'+focus.invoice:'',
  filter=focus.filter||'',search='',paying=false,report=null,message='',error=false;
 const valid=()=>active&&ctx.activeDesk();
 const find=s=>host.querySelector(s);
 const api=data=>ctx.api('desk-payments',data?'POST':'GET',data);
 const heading=()=>'<header class="hrow heading"><div><h1>'+t(report?'Clinic report':'Payments',report?'Эмнэлгийн тайлан':'Төлбөр')+'</h1><p>'+
  esc(ctx.branch.name)+' · '+esc(report?report.start+' – '+report.end:state?.today||'')+'</p></div><div class="actions">'+
  btn('today',t('Today','Өнөөдөр'))+(report?btn('print',t('Print report','Тайлан хэвлэх')):'')+
  btn('reload',t('Refresh','Шинэчлэх'))+'</div></header>';
 const alert=()=>'<div class="dp-alert'+(error?' dp-error':'')+'" role="status">'+esc(message)+'</div>';
 function showReport(){
  host.innerHTML='<div class="dp-page dp-print">'+heading()+alert()+'<form class="dp-days">'+
   '<label>'+t('From','Эхлэх')+'<input type="date" name="start" required value="'+esc(report.start)+'"></label>'+
   '<label>'+t('Through','Дуусах')+'<input type="date" name="end" required value="'+esc(report.end)+'"></label>'+
   '<button class="hbtn primary">'+t('Apply','Харах')+'</button>'+btn('month',t('This month','Энэ сар'))+
   btn('reset',t('Today only','Зөвхөн өнөөдөр'))+'</form>'+analytics(report,t)+'</div>';
 }
 function queue(){
  const linked=state.visits;
  const bills=state.invoices.map(i=>({key:'i'+i.id,patient:i.patient,day:i.day,amount:i.balance,subtitle:'#'+i.id+' · '+doctor(i.dentist),
   status:i.balance?'due':'paid',detail:i}));
  const review=done.filter(v=>!linked[v.id]).map(v=>({key:'v'+v.id,patient:v.patient,day:v.start.slice(0,10),subtitle:v.service,amount:state.charges[v.id]?.amount,status:'review',visit:v}));
  const zero=done.filter(v=>linked[v.id]?.status==='waived').map(v=>({key:'v'+v.id,patient:v.patient,day:v.start.slice(0,10),subtitle:v.service,amount:0,status:'paid',visit:v}));
  return [...review,...bills.reverse(),...zero];
 }
 function list(rows){
  const q=search.trim().toLowerCase();
  return rows.filter(r=>r.status===filter&&(!focus.patient||r.patient===focus.patient)&&
   (!q||[patient(r.patient),'#'+r.patient,r.subtitle].join(' ').toLowerCase().includes(q)))
   .map(r=>'<button type="button" data-pay="choose" data-id="'+r.key+'" aria-pressed="'+(r.key===selection)+'"><span><strong>'+
    esc(patient(r.patient))+'</strong><small>'+esc(r.day+' · '+r.subtitle)+'</small></span><b>'+esc(r.amount==null?'—':money(r.amount))+'</b></button>').join('')||
    '<p>'+t('No matching records.','Тохирох бүртгэл олдсонгүй.')+'</p>';
 }
 function visitDetail(visit){
  const quote=state.charges[visit.id], amount=quote?.amount;
  const matches=state.invoices.filter(i=>!i.visit&&i.patient===visit.patient&&i.dentist===visit.dentist&&i.day<=state.today);
  const blocked=matches.some(i=>i.day===visit.start.slice(0,10));
  if(state.visits[visit.id]?.status==='waived')return '<p>'+t('Closed at zero charge.','Төлбөргүй хаасан.')+'</p>';
  return line(t('Visit','Үзлэг'),'#'+visit.id+' · '+visit.service)+line(t('Dentist','Эмч'),doctor(visit.dentist))+
   (matches.length?'<h3>'+t('Check existing invoices first','Эхлээд өмнөх нэхэмжлэхийг шалгана уу')+'</h3>'+
    matches.map(i=>'<div class="dp-line"><span>#'+i.id+' · '+esc(i.day)+' · '+money(i.amount)+'<small>'+t('Balance','Үлдэгдэл')+' '+money(i.balance)+'</small></span>'+
     btn('link',t('Link invoice','Холбох'),false,i.id)+'</div>').join(''):'')+
   '<h3>'+t('Visit charge','Үзлэгийн төлбөр')+'</h3>'+
   (amount==null?'<p>'+t('Ask Finance to verify the price and create an invoice.','Үнийг шалгаж нэхэмжлэх үүсгэхийг санхүүд мэдэгдэнэ үү.')+'</p>':
   line(quote.basis==='recorded'?t('Recorded services','Бүртгэсэн үйлчилгээ'):t('Catalog price','Үнийн жагсаалт'),money(amount))+
   (blocked?'<p>'+t('Review the existing same-day invoice before billing.','Тухайн өдрийн нэхэмжлэхийг эхлээд шалгана уу.')+'</p>':
   amount?btn('issue',t('Create invoice','Нэхэмжлэх үүсгэх'),true):btn('waive',t('Confirm zero charge','Төлбөргүйг батлах'),true)));
 }
 function entry(i){
  return '<form class="dp-entry"><label>'+t('Received · MNT','Хүлээн авсан · ₮')+
   '<input name="amount" type="number" min="1" max="'+i.balance+'" value="'+i.balance+'" required step="1"></label>'+
   '<label>'+t('Method','Хэлбэр')+'<select name="method" required><option value="">'+t('Select method','Хэлбэр сонгох')+'</option>'+
   Object.entries(labels).filter(([k])=>k!=='Other').map(([k,label])=>'<option value="'+k+'">'+label+'</option>').join('')+'</select></label>'+
   '<label>'+t('Transaction reference','Гүйлгээний дугаар')+'<input name="reference" maxlength="64" autocomplete="off"></label>'+
   '<small>'+t('Required for QPay and bank transfers. Verify funds first. Do not enter card details.','QPay болон шилжүүлэгт заавал оруулна. Орлогыг эхлээд шалгана уу. Картын мэдээлэл бүү оруул.')+'</small>'+
   '<div class="actions">'+btn('cancel',t('Back','Буцах'))+'<button type="submit" class="hbtn primary" data-pay="record">'+
   t('Record payment','Төлбөр бүртгэх')+'</button></div></form>';
 }
 function bill(i){
  const receipts={issued:t('Issued','Олгосон'),draft:t('Draft','Ноорог'),queued:t('Queued','Дараалалд'),sending:t('Sending','Илгээж байна'),cancelled:t('Cancelled','Цуцалсан')};
  return line(t('Invoice','Нэхэмжлэх'),'#'+i.id+' · '+i.day)+line(t('Dentist','Эмч'),doctor(i.dentist))+
   line(t('Total','Нийт'),money(i.amount))+line(t('Paid','Төлсөн'),money(i.amount-i.balance))+
   (i.due?line(t('Next due','Төлөх огноо'),i.due):'')+
   '<div class="dp-emphasis">'+line(t('Outstanding','Үлдэгдэл'),money(i.balance))+'</div>'+
   (i.balance?(paying?entry(i):btn('pay',t('Record payment','Төлбөр бүртгэх'),true)) :
    line('eBarimt',receipts[i.receipt]||t('Finance review','Санхүү хянах'))+
    (i.receipt==='issued'?'':'<p>'+t('Paid invoices are available in Finance for authorized review. This screen never sends a fiscal receipt.','Төлсөн нэхэмжлэхийг эрх бүхий ажилтан Санхүү хэсэгт хянана. Эндээс и-баримт илгээхгүй.')+'</p>'))+
   '<h3>'+t('Payment history','Төлбөрийн түүх')+'</h3>'+
   (state.payments.filter(p=>p.invoice===i.id).map(p=>line('#'+p.id+' · '+p.date.replace('T',' ')+' · '+labels[p.method],money(p.amount))).join('')||'—');
 }
 function render(){
  if(!valid())return;
  if(report)return showReport();
  if(!state){host.innerHTML='<div class="dp-page">'+heading()+alert()+'</div>';return}
  const rows=queue(),count=k=>rows.filter(r=>r.status===k&&(!focus.patient||r.patient===focus.patient)).length;
  const tabs={review:t('Check out','Тооцоо хийх'),due:t('Outstanding','Үлдэгдэлтэй'),paid:t('Settled','Төлсөн')};
  let row=rows.find(r=>r.key===selection);
  if(row)filter=row.status;
  if(!filter)filter=Object.keys(tabs).find(k=>count(k))||'review';
  if(!row)row=rows.find(r=>r.status===filter&&(!focus.patient||r.patient===focus.patient));
  selection=row?.key||'';
  const detail=row?'<small>'+esc(row.day)+'</small>'+(row.detail?bill(row.detail):visitDetail(row.visit))+
   (paying?'':'<div class="dp-bottom">'+btn('chart',t('Patient visits','Үзлэгүүд'))+btn('followup',t('Follow up','Эргэн холбогдох'))+
   (row.detail?.visit||row.visit?btn('survey',t('Survey','Санал асуулга')):'')+'</div>'):'<p>'+t('No records to review.','Хянах бүртгэл алга.')+'</p>';
  host.innerHTML='<div class="dp-page">'+heading()+alert()+
   (ctx.tour?'<p>'+t('Sample only · Use fictional payments.','Туршилт · Зохиомол төлбөр ашиглана уу.')+'</p>':'')+
   '<div class="dp-layout"><div class="panel dp-box"><div class="dp-tabs">'+Object.entries(tabs).map(([key,title])=>
    '<button type="button" data-pay="filter" data-id="'+key+'" aria-pressed="'+(key===filter)+'">'+title+' · '+count(key)+'</button>').join('')+'</div>'+
   (focus.patient?'<div class="dp-line"><b>'+esc(patient(focus.patient))+'</b>'+btn('all',t('All patients','Бүх үйлчлүүлэгч'))+'</div>':'')+
   '<input type="search" data-pay-search '+(paying?'disabled ':'')+'value="'+esc(search)+'" placeholder="'+t('Find patient or invoice','Үйлчлүүлэгч, нэхэмжлэх хайх')+'" aria-label="'+t('Search','Хайх')+'">'+
   '<div class="dp-list">'+list(rows)+'</div></div>'+box(row?patient(row.patient):t('Checkout','Тооцоо'),detail)+'</div></div>';
 }

 async function load(kind='',payload){
  if(!valid()||busy)return;
  busy=true;message='';error=false;host.setAttribute('aria-busy','true');
  try{
   const response=await api(payload);
   if(!valid())return;
   if(response.branch!==branch)throw Error(t('Reopen this branch.','Салбарыг дахин нээнэ үү.'));
   if(response.report)report=response.report;
   else{
    state=response;
    if(kind==='analytics'){
     const next=await api({action:'report',branch,start:state.today,end:state.today});
     if(!valid()||next.branch!==branch)return;
     report=next.report;
    }
    const saved=state.saved;
    if(saved){
     if(state.revision>ctx.revision)ctx.revision=ctx.deskRevision=state.revision;
     selection=saved.invoice?'i'+saved.invoice:'v'+saved.visit;
     focus.invoice=saved.invoice;focus.visit=saved.invoice?null:saved.visit;
     search='';paying=dirty=false;
     message=(saved.payment?t('Payment saved','Төлбөр хадгалагдлаа')+' #'+saved.payment:
      saved.invoice?t('Invoice','Нэхэмжлэх')+' #'+saved.invoice:t('Closed at zero charge','Төлбөргүй хаагдлаа'));
     ctx.notice?.(message);
    }else if(selection.startsWith('v')){
     const invoice=state.visits[selection.slice(1)]?.invoice;
     if(invoice)selection='i'+invoice;
    }
   }
  }catch(e){
   if(!valid())return;
   error=true;
   if(e.status===401){ctx.error(e);return}
   if(kind==='post'&&(!e.status||e.status===409||e.status>=500)){
    paying=dirty=false;state=null;
    message=t('Refresh and check the invoice before trying again. ','Дахин оролдохоосоо өмнө шинэчилж, нэхэмжлэхээ шалгана уу. ')+e.message;
   }else message=e.message;
  }finally{
   busy=false;
   if(valid()){host.removeAttribute('aria-busy');render()}
  }
 }
 function range(start,end){return load('report',{action:'report',branch,start,end})}
 async function post(row,action,values,description){
  if(!row||!valid()||busy)return;
  const revision=state.revision;
  const confirmed=await ctx.confirm(patient(row.patient)+' · '+description+' · '+t('Confirm?','Батлах уу?'));
  if(confirmed&&valid()&&revision===state?.revision)return load('post',{action,revision,branch,confirm:true,patient:row.patient,...values});
 }
 async function click(ev){
  const b=ev.target.closest('[data-pay]');if(!b||!valid()||busy)return;
  const k=b.dataset.pay,id=b.dataset.id;
  if(k==='record')return;
  if(dirty&&!await ctx.confirm(t('Discard the unposted payment?','Хадгалаагүй төлбөрийг орхих уу?')))return;
  if(!valid())return;
  dirty=paying=false;
  if(k==='reload')return report?range(report.start,report.end):load(focus.tab==='analytics'?'analytics':'');
  if(k==='today')return ctx.goToday();
  if(k==='print')return root.print();
  if(k==='month')return range(state.today.slice(0,8)+'01',state.today);
  if(k==='reset')return range(state.today,state.today);
  const row=queue().find(r=>r.key===selection);
  if(k==='chart')return ctx.openPatient(row.patient);
  if(k==='followup')return ctx.openMessages({tab:'callbacks',patient:row.patient,visit:row.visit?.id||row.detail?.visit});
  if(k==='survey')return ctx.publicLink(row.visit?.id||row.detail?.visit,'survey');
  if(k==='link')return post(row,'link',{visit:row.visit.id,invoice:+id},t('Link invoice','Нэхэмжлэх холбох')+' #'+id+' · '+t('Visit','Үзлэг')+' #'+row.visit.id);
  if(k==='issue')return post(row,'issue',{visit:row.visit.id,amount:row.amount},t('Create invoice','Нэхэмжлэх үүсгэх')+' · '+money(row.amount));
  if(k==='waive')return post(row,'waive',{visit:row.visit.id},t('Close at zero charge','Төлбөргүй хаах')+' #'+row.visit.id);
  if(k==='pay')paying=true;
  if(k==='choose'){selection=id;focus.visit=id[0]==='v'?+id.slice(1):null;focus.invoice=id[0]==='i'?+id.slice(1):null}
  if(k==='all'){focus.patient=null;selection='';search='';filter=''}
  if(k==='filter'){filter=id;selection='';search=''}
  message='';error=false;render();
 }
 function submit(ev){
  ev.preventDefault();if(!valid()||busy)return;
  const values=Object.fromEntries(new FormData(ev.target));
  if(report)return range(values.start,values.end);
  const row=queue().find(r=>r.key===selection);
  if(!paying||!row?.detail)return;
  const amount=Number(values.amount),method=values.method,reference=values.reference.trim();
  if(!Number.isSafeInteger(amount)||amount<=0||amount>row.amount||!labels[method]||(['Bank transfer','QPay'].includes(method)&&!reference)){
   find('.dp-alert').textContent=t('Check the amount, payment method and transaction reference.','Дүн, төлбөрийн хэлбэр, гүйлгээний дугаарыг шалгана уу.');return;
  }
  return post(row,'pay',{invoice:row.detail.id,method,reference,amount},
   t('Funds received','Орлого хүлээн авсан')+' #'+row.detail.id+' · '+labels[method]+' · '+money(amount)+(reference?' · '+reference:''));
 }
 function input(ev){
  if(!valid()||busy)return;
  if(ev.target.hasAttribute('data-pay-search')){
   search=ev.target.value;
   find('.dp-list').innerHTML=list(queue());
   const detail=find('.dp-layout>.dp-box:last-child');
   if(detail)detail.hidden=!!search.trim()&&!find('.dp-list [aria-pressed=true]');
   return;
  }
  if(paying){
   dirty=true;
   if(ev.target.name==='method')find('[name=reference]').required=['QPay','Bank transfer'].includes(ev.target.value);
  }
 }
 host.addEventListener('input',input);host.addEventListener('submit',submit);host.addEventListener('click',click);
 message=t('Loading…','Уншиж байна…');render();load(focus.tab==='analytics'?'analytics':'');
 return {dirty:()=>dirty||busy&&paying,unmount(){
  active=false;
  host.removeEventListener('input',input);host.removeEventListener('submit',submit);host.removeEventListener('click',click);
 }};
}
const api={mount,analytics};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentDeskPayments=api;
})(globalThis);
