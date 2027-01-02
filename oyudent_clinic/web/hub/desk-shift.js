// Reception sends a fixed visit roster to the next shift inside this branch.
((root)=>{
'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const statusLabels=t=>({active:t('In treatment','Эмчилгээнд'),arrived:t('Waiting','Хүлээж буй'),finished:t('Completed','Дууссан'),booked:t('Booked','Захиалсан'),missed:t('Missed','Ирээгүй'),cancelled:t('Cancelled','Цуцалсан')});
function groupVisits(visits,now){
 const groups={open:[],next:[],handled:[],exceptions:[]};
 for(const v of visits){
  if(v.status==='arrived'||v.status==='active')groups.open.push(v);
  else if(v.status==='booked'&&v.start>=now)groups.next.push(v);
  else if(v.status==='finished')groups.handled.push(v);
  else groups.exceptions.push(v);
 }
 groups.handled.sort((a,b)=>String(a.dentist).localeCompare(String(b.dentist))||a.start.localeCompare(b.start));
 return groups;
}
function summaryHTML(summary,t){
 if(!summary)return '';
 const {funds:f,records:r,followup:m}=summary;
 const money=amount=>Number(amount).toLocaleString('en-US')+' ₮';
 const row=(label,value)=>'<div><span>'+E(label)+'</span><b>'+E(value)+'</b></div>';
 const col=(title,html)=>'<div class="ds-figures"><h3>'+E(title)+'</h3>'+html+'</div>';
 return '<section class="ds-block ds-summary panel"><h2>'+t('Day totals at handover','Ээлж хүлээлцэх үеийн өдрийн дүн')+'</h2>'+
  '<div class="ds-totals">'+col(t('Payments','Төлбөр'),
   row(t('Cash','Бэлэн'),money(f.methods.Cash))+row(t('Card','Карт'),money(f.methods.Card))+
   row(t('Transfer','Шилжүүлэг'),money(f.methods['Bank transfer']))+row('QPay',money(f.methods.QPay))+
   (f.methods.Other?row(t('Other','Бусад'),money(f.methods.Other)):'')+row(t('Collected','Нийт орлого'),money(f.collected)))+
  col(t('Reception','Хүлээн авах'),row(t('Awaiting checkout','Тооцоо хүлээж буй'),summary.unchecked)+
   row(t('Callbacks','Эргэж залгах'),m.callbacks)+row(t('Waiting list','Хүлээлгийн жагсаалт'),m.waiting)+
   row(t('Affected by delays','Хоцролтод өртсөн'),m.delayed)+row(t('Tomorrow unconfirmed','Маргааш батлаагүй'),m.unconfirmed))+
  col(t('Health reports','Эрүүл мэндийн тайлан'),row(t('Need draft','Ноорог дутуу'),r.missing)+row(t('For review','Хянах'),r.drafts)+
   row(t('Reviewed','Хянасан'),r.reviewed)+row(t('eBarimt review','И-баримт хянах'),f.paid-f.issued)+
   row(t('eBarimt issued','И-баримт олгосон'),f.issued))+'</div><div class="ds-debt">'+
   t('All outstanding invoices','Үлдэгдэлтэй бүх нэхэмжлэх')+' · '+E(f.openInvoices)+'<strong>'+money(f.outstanding)+'</strong></div>'+
   '<small>'+t('Branch totals through this handover. Government reports still require staff review and submission.',
    'Ээлж хүлээлцэх үеийн салбарын дүн. Тайланг ажилтан хянаж илгээнэ.')+'</small></section>';
}
function reportHTML(view,t,lookup){
 const groups=groupVisits(view.visits,view.now),labels=statusLabels(t);
 const headings={open:t('Still at the clinic','Эмнэлэгт байгаа'),next:t('Coming next','Дараагийн захиалга'),
  handled:t('Completed by dentist','Эмчээр ангилсан үзлэг'),exceptions:t('Past bookings, missed and cancelled','Өнгөрсөн, ирээгүй, цуцалсан')};
 const counters=Object.entries(groups).map(([key,list])=>'<a href="#ds-'+key+'" data-jump="'+key+'"><b>'+list.length+'</b><span>'+headings[key]+'</span></a>').join('');
 const sections=Object.entries(groups).map(([key,list])=>{
  let previous=null;
  const rows=list.map(v=>{
   const first=key==='handled'&&previous!==v.dentist;previous=v.dentist;
   const time=(v.start.slice(0,10)===view.day?t('Today','Өнөөдөр'):v.start.slice(5,10))+' · '+v.start.slice(11,16);
   const dentist=E(lookup.doctor(v.dentist));
   return (first?'<h4>'+dentist+'</h4>':'')+'<div class="ds-line"><div><b>'+E(time)+'</b><small>'+E(v.minutes)+' '+t('min','мин')+'</small></div>'+
    '<div><strong>'+E(lookup.patient(v.patient))+'</strong><small>#'+E(v.id)+' · '+E(v.service)+'</small></div>'+
    '<div>'+dentist+'</div><span class="ds-stage ds-'+E(v.status)+'">'+(key==='exceptions'&&v.status==='booked'?t('Check arrival','Ирц шалгах'):labels[v.status]||'—')+'</span></div>';
  }).join('');
  return '<section class="ds-block panel" id="ds-'+key+'"><h2>'+headings[key]+' · '+list.length+'</h2>'+
   (rows||'<p>'+t('No visits in this group.','Энэ хэсэгт үзлэг алга.')+'</p>')+'</section>';
 }).join('');
 return '<div class="ds-counts">'+counters+'</div>'+summaryHTML(view.summary,t)+'<div class="ds-roster">'+sections+'</div>';
}
function mount(host,ctx){
 const {t,valid,request,branch,confirm}=ctx;
 if(!['admin','reception'].includes(ctx.role))return;
 let data,chosen=0,note='',working=false,message='',problem=false;
 const button=(key,label,primary=false)=>'<button type="button" data-shift="'+key+'" class="hbtn'+(primary?' primary':'')+'">'+E(label)+'</button>';
 const stamp=date=>date?.slice(0,16).replace('T',' ')||'';
 const pending=t('Awaiting confirmation','Баталгаажуулахыг хүлээж байна');
 const saved=t('Received','Хүлээн авсан');
 const selected=()=>data?.reports.find(r=>r.id===chosen);
 function render(){
  if(!valid())return;
  const r=selected();
  const title=r?t('Sent handover','Илгээсэн хүлээлцэх тайлан')+' #'+r.id:t('Shift handover','Ээлж хүлээлцэх');
  const head='<header class="hrow heading"><div><h1>'+title+'</h1><p>'+E(branch)+' · '+(r?E(stamp(r.at))+' · '+E(r.actor):t('Today and tomorrow · Clinic time','Өнөөдөр ба маргааш · Эмнэлгийн цаг')+' '+E(data?.now.slice(11,16)))+'</p></div><div class="actions">'+
    button('back',t('Today','Өнөөдөр'))+(data?button('print',t('Print','Хэвлэх')):'')+button('reload',t('Refresh','Шинэчлэх'))+'</div></header>';
  const info='<div role="status" class="ds-msg'+(problem?' ds-problem':'')+'">'+E(message)+'</div>';
  if(!data){host.innerHTML=head+info;return}
  const report=r?{day:r.day,now:r.at,visits:r.visits,summary:r.summary}:{day:data.today,now:data.now,visits:data.visits,summary:data.summary};
  const editor='<section class="panel ds-side">'+(r?
   '<h2>'+t('Desk instructions','Хүлээн авахын тэмдэглэл')+'</h2><p class="ds-copy">'+E(r.note||'—')+'</p><p>'+
    (r.ackAt?saved+' · '+E(r.ackBy)+' · '+E(stamp(r.ackAt)):pending)+'</p>'+
    (!r.ackAt?button('ack',t('Confirm received','Хүлээн авлаа'),true):'')+
    button('live',t('View current schedule','Одоогийн хуваарь')) :
   '<h2>'+t('To the next shift','Дараагийн ээлжид')+'</h2><label>'+t('Desk instructions · optional','Хүлээн авахын тэмдэглэл · заавал биш')+
    '<textarea rows="4" maxlength="500" data-note placeholder="'+t('e.g. Confirm tomorrow’s first booking','Маргаашийн эхний цагийг баталгаажуулах')+'">'+E(note)+'</textarea></label>'+
    '<small>'+t('Internal to this branch. Omit medical notes and personal contact details.','Зөвхөн энэ салбарт. Эмнэлгийн тэмдэглэл, хувийн холбоо барих мэдээлэл бүү оруул.')+'</small>'+
    button('send',t('Send to next shift','Дараагийн ээлжид илгээх'),true))+'</section>';
  const history='<section class="panel ds-side"><h2>'+t('Recent handovers','Сүүлийн тайлангууд')+'</h2>'+
   (data.reports.map(x=>'<button class="ds-history" data-shift="report" data-id="'+E(x.id)+'" aria-pressed="'+(chosen===x.id)+'"><b>#'+E(x.id)+' · '+E(stamp(x.at))+'</b><span>'+E(x.actor)+' · '+(x.ackAt?saved:pending)+'</span></button>').join('')||
    '<small>'+t('Sent reports appear here.','Илгээсэн тайлан энд харагдана.')+'</small>')+'</section>';
  host.innerHTML='<div class="ds-page">'+head+info+
    (r?'<p class="ds-snapshot">'+t('Saved at handover. Check the current schedule for later changes.','Илгээх үеийн хуваарь. Шинэ өөрчлөлтийг одоогийн хуваариас шалгана уу.')+'</p>':'')+
    '<div class="ds-layout"><div>'+reportHTML(report,t,ctx.lookup)+'</div><aside>'+editor+history+'</aside></div></div>';
 }
 async function load(action){
  if(working||!valid())return;
  working=true;host.setAttribute('aria-busy','true');
  try{
   const payload=action==='send'?{action,version:data.version,day:data.today,revision:data.revision,note,...(data.summary?{reviewedTotals:data.summary}:{})}:
    action==='ack'?{action,version:data.version,id:chosen}:undefined;
   const next=await request(payload);
   if(!valid())return;
   data=next;problem=false;message='';
   if(action==='send'){
    note='';chosen=data.reports[0].id;
    message=t('Sent to reception in this branch.','Энэ салбарын хүлээн авахад илгээлээ.');
   }else if(action==='ack')message=t('Receipt confirmed.','Хүлээн авсныг баталгаажууллаа.');
   else if(!selected())chosen=0;
  }catch(ex){
   if(!valid())return;
   if(ex.status===401){ctx.lock();return}
   problem=true;message=ex.message||t('Refresh the handover.','Тайланг шинэчилнэ үү.');
  }finally{
   working=false;
   if(valid()){host.removeAttribute('aria-busy');render()}
  }
 }
 host.oninput=ev=>{if(ev.target.hasAttribute('data-note'))note=ev.target.value};
 host.onclick=async ev=>{
  const jump=ev.target.closest('[data-jump]');
  if(jump){ev.preventDefault();host.querySelector('#ds-'+jump.dataset.jump)?.scrollIntoView({block:'start'});return}
  const b=ev.target.closest('[data-shift]');
  if(!b||!valid()||working)return;
  const op=b.dataset.shift;
  if(op==='back')return ctx.back();
  if(op==='reload')return load();
  if(!data)return;
  if(op==='print'){
   if(await confirm(t('This report contains patient names and financial totals. Print only on a private printer?',
    'Тайланд үйлчлүүлэгчийн нэр болон санхүүгийн дүн орсон. Зөвхөн хувийн хэвлэгчээр хэвлэх үү?'))&&valid())root.print();
   return;
  }
  if(op==='report'||op==='live'){chosen=op==='report'?Number(b.dataset.id):0;message='';render();return}
  if(op==='send'&&!selected()){
   if(await confirm(t('Send these visits, totals and desk instructions to Reception at ','Үзлэг, дүн, тэмдэглэлийг салбарын хүлээн авахад илгээх үү? ')+branch+(ctx.mn?'':'?')))return load(op);
  }
  if(op==='ack'&&selected()&&!selected().ackAt)return load(op);
 };
 message=t('Loading shift…','Ээлж уншиж байна…');render();load();
 return {dirty:()=>!!note.trim()};
}
const api={groupVisits,reportHTML,summaryHTML,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentDeskShift=api;
})(globalThis);
