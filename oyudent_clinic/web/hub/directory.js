((root)=>{
'use strict';
const pageSize=16;
function access({clinic,role,doctorId}){
 const desk=['admin','reception'].includes(role);
 const doctor=role==='doctor'&&doctorId&&clinic.doctors.some(d=>d.id===doctorId);
 return {desk,register:desk||doctor,read:desk||doctor||role==='billing'};
}
function index(ctx){
 const {clinic:c,role,doctorId}=ctx;
 const {read,desk}=access(ctx);
 if(!read)return [];
 const now=ctx.now,day=d=>[d.getFullYear(),d.getMonth(),d.getDate()].join('/');
 const active=new Set(c.activeVisitIds||[]),byPatient=new Map();
 const today=day(now),doctors=new Map(c.doctors.map(d=>[d.id,d.name]));
 for(const v of role==='billing'?[]:c.visits){
  if((!desk&&v.dentist!==doctorId)||v.stage==='cancelled'||day(new Date(v.start))!==today)continue;
  if(!byPatient.has(v.patient))byPatient.set(v.patient,[]);
  byPatient.get(v.patient).push(v);
 }
 const collate=new Intl.Collator(ctx.mn?'mn':'en',{sensitivity:'base',numeric:true});
 return c.patients.map(patient=>{
  const p={id:patient.id,name:patient.name,phone:role==='billing'?'':patient.phone};
  const visits=byPatient.get(p.id)||[];
  visits.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const waiting=visits.find(v=>v.stage==='arrived'&&!v.startedAt&&!active.has(v.id));
  const visit=waiting||visits.find(v=>v.stage==='arrived')||visits.find(v=>v.stage==='booked')||visits.at(-1);
  return {p,visit,clinician:doctors.get(visit?.dentist),waiting:!!waiting,letter:[...p.name.trim()][0]?.toUpperCase()||'#'};
 }).sort((a,b)=>collate.compare(a.p.name,b.p.name)||a.p.id-b.p.id);
}
function select(rows,state){
 const q=(state.q||'').trim().toLowerCase(),digits=q.replace(/\D/g,'');
 const phoneQuery=/^[+\s()\d-]+$/.test(q)&&digits;
 const matches=rows.filter(({p,letter})=>(!state.letter||letter===state.letter)&&
  (!q||p.name.toLowerCase().includes(q)||('pt-'+String(p.id).padStart(4,'0')).includes(q)||
   String(p.id)===q||(phoneQuery&&(p.phone||'').replace(/\D/g,'').includes(digits))));
 const today=matches.filter(x=>x.visit),waiting=today.filter(x=>x.waiting);
 const filtered=state.filter==='waiting'?waiting:state.filter==='today'?today:matches;
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),page=Math.min(pages,Math.max(1,state.page||1));
 const start=(page-1)*pageSize;
 return {all:matches.length,today:today.length,waiting:waiting.length,total:filtered.length,page,pages,start,items:filtered.slice(start,start+pageSize)};
}
function render(view,ctx,s={}){
 const {E,T,role}=ctx,{desk,register,read}=access(ctx);
 if(!read){
  view.onclick=null;view.innerHTML='';return;
 }
 const rows=index(ctx);
 const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
 const plus=icon('M12 4v16M4 12h16'),book=icon('M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-7 8h6m-3-3v6'),tick=icon('M4 12l5 5L20 6');
 const btn=(action,id,label,cl='',extra='')=>'<button type="button" class="hbtn '+cl+'" data-pd="'+action+'" data-key="'+E(id)+'" '+extra+'>'+label+'</button>';
 const letters=[...new Set(rows.map(x=>x.letter))];
 if(!letters.includes(s.letter))s.letter='';
 if(role==='billing'||!['today','waiting'].includes(s.filter))s.filter='all';
 const names={all:T('All','Бүгд'),today:T('Today','Өнөөдөр'),waiting:T('Waiting','Хүлээж буй')};
 function body(){
  const r=select(rows,s);s.page=r.page;
  const tabs=Object.keys(names).filter(k=>role!=='billing'||k==='all').map(k=>btn('filter',k,names[k]+' <b>'+r[k]+'</b>',k===s.filter?'selected':'quiet','aria-pressed="'+(k===s.filter)+'"')).join('');
  const results=r.items.map(({p,visit:v,waiting,clinician})=>{
   const initials=p.name.trim().split(/\s+/).slice(0,2).map(x=>[...x][0]).join('').toUpperCase();
   const chart='PT-'+String(p.id).padStart(4,'0');
   const action=(key,id,label,cl='',glyph='')=>btn(key,id,glyph+label,cl,'aria-label="'+E(label+' · '+p.name+' · '+chart)+'"');
   const when=v?new Date(v.start).toTimeString().slice(0,5):'';
   const status=!v?'':waiting?names.waiting:v.stage==='booked'?T('Booked','Захиалсан'):v.stage==='arrived'?T('In chair','Үзлэгт'):T('Finished','Дууссан');
   return '<div class="pd-row"><button type="button" data-pd="open" data-key="'+E(p.id)+'"><span aria-hidden="true" class="avatar tone'+p.id%4+'">'+E(initials)+'</span><span><strong>'+E(p.name)+'</strong><small>'+E(chart)+'</small></span></button>'+
    '<span class="pd-phone">'+(role!=='billing'?E(p.phone||''):'')+'</span><span class="pd-status">'+
    (v?'<span class="pill '+(waiting?'arrived':v.stage==='booked'?'booked':'')+'">'+E(when)+' · '+status+'</span>'+(clinician?'<small>'+E(clinician)+'</small>':''):'')+'</span><div class="actions">'+
    (desk&&v?.stage==='booked'?action('arrive',v.id,T('Check in','Ирсэн'),'primary',tick):'')+
    (desk?action('book',p.id,T('Book','Цаг өгөх'),'',book):action('open',p.id,T('Open','Нээх'),'mini'))+'</div></div>';
  }).join('');
  const page=(n,label)=>btn('page',n,label,'quiet',n<1||n>r.pages?'disabled':'');
  return '<div class="hrow pd-filters"><div class="actions">'+tabs+'</div><small role="status">'+(r.total?r.start+1:0)+'–'+(r.start+r.items.length)+' / '+r.total+'</small></div>'+
   (results||'<div class="empty">'+T('No patients found','Үйлчлүүлэгч олдсонгүй')+' '+btn('reset','',T('Clear filters','Шүүлтүүр арилгах'),'mini')+'</div>')+
   (r.pages>1?'<nav class="pd-pages" aria-label="'+T('Patient pages','Үйлчлүүлэгчийн хуудас')+'">'+page(r.page-1,T('‹ Previous','‹ Өмнөх'))+'<b>'+r.page+' / '+r.pages+'</b>'+page(r.page+1,T('Next ›','Дараах ›'))+'</nav>':'');
 }
 const label=role==='billing'?T('Name or chart number','Нэр, картын дугаар'):T('Name, phone or chart number','Нэр, утас, картын дугаар');
 view.innerHTML='<div class="hrow heading"><h1>'+T('All patients','Бүх үйлчлүүлэгч')+'</h1>'+(register?btn('add','',plus+T('Add patient','Бүртгэх'),'primary'):'')+'</div>'+
  '<section class="panel pd"><div class="pd-controls"><label>'+icon('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6')+'<input type="search" id="pd-search" autocomplete="off" placeholder="'+label+'" aria-label="'+label+'" value="'+E(s.q||'')+'"></label>'+
  '<select id="pd-group" aria-label="'+T('First letter','Эхний үсэг')+'"><option value="">'+T('All initials','Бүх үсэг')+'</option>'+letters.map(l=>'<option '+(l===s.letter?'selected':'')+'>'+E(l)+'</option>').join('')+'</select></div><div id="pd-results">'+body()+'</div></section>';
 const input=view.querySelector('#pd-search'),group=view.querySelector('#pd-group');
 const draw=()=>{view.querySelector('#pd-results').innerHTML=body()};
 input.oninput=()=>{s.q=input.value;s.page=1;draw()};
 group.onchange=()=>{s.letter=group.value;s.page=1;draw()};
 view.onclick=async e=>{
  const b=e.target.closest('[data-pd]');if(!b)return;
  const {pd,key}=b.dataset;
  try{
   if(pd==='add'&&register)return await ctx.register();
   if(pd==='open'&&rows.some(x=>x.p.id===+key))return await ctx.openPatient(+key);
   if(pd==='book'&&desk&&rows.some(x=>x.p.id===+key))return await ctx.book(+key);
   if(pd==='arrive'&&desk&&rows.some(x=>x.visit?.id===+key&&x.visit.stage==='booked'))return await ctx.arrive(+key);
   if(pd==='reset'){s.q=input.value='';s.letter=group.value='';s.filter='all'}
   if(pd==='filter')s.filter=key;
   s.page=pd==='page'?+key:1;draw();
   const target=pd==='reset'?input:view.querySelector(pd==='filter'?'[aria-pressed=true]':'[data-pd=open]');
   (target||input).focus();
  }catch(err){ctx.error(err)}
 };
}
if(typeof module!=='undefined'&&module.exports)module.exports={index,select,render};
else root.OyudentDirectory={render};
})(globalThis);
