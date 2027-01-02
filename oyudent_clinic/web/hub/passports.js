/* Patient 360 — private lab ledger. Only the printed card and /p/ page are public. */
((root)=>{
'use strict';
const kinds=['Crown','Bridge','Implant restoration','Denture'];
const kindsMn=['Бүрээс','Гүүрэлсэн шүдэлбэр','Имплантын шүдэлбэр','Хиймэл шүд'];
const ready=r=>r.stage==='Received'||r.stage==='Fitted';
const pending=p=>p?.claims.find(c=>c.status==='Pending');
const allowed=(role,id)=>role==='admin'||role==='lab'||(role==='doctor'&&!!id);
function cases(ctx,passports){
 const byOrder=new Map(passports.map(p=>[p.labId,p]));
 return ctx.rows('lab').filter(r=>r.stage!=='Cancelled'&&(ctx.role!=='doctor'||r.dentist===ctx.doctorId))
  .map(r=>({r,p:byOrder.get(r.id)})).sort((a,b)=>Number(!!pending(b.p))-Number(!!pending(a.p))||
   Number(!!b.p)-Number(!!a.p)||Number(ready(b.r))-Number(ready(a.r))||b.r.id-a.r.id);
}
function certificateLink(base,id){
 const origin=new URL(base);
 if(origin.origin!==base||!/^https?:$/.test(origin.protocol)||!/^[\w-]{22}$/.test(id))throw Error('Invalid certificate link.');
 return base+'/p/'+id;
}
function parseTeeth(value){
 const list=value.trim().split(/[\s,]+/);
 if(!list.every(v=>/^[1-4][1-8]$/.test(v))||new Set(list).size!==list.length)return null;
 return list.map(Number);
}
const icons={
 print:'M6 9V3h12v6m-12 9H3V9h18v9h-3M6 14h12v7H6zM17 11.5h1',
 plus:'M12 5v14M5 12h14',
 link:'M8 7H5a5 5 0 0 0 0 10h3M16 7h3a5 5 0 0 1 0 10h-3M7 12h10',
 eye:'M2 12q10-16 20 0-10 16-20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
 tick:'M5 12l5 5L20 6',right:'M9 5l7 7-7 7',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 file:'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7M9 17h5'
};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
// The card receives only the fields actually printed, never the clinical record.
function card({id,kind,brand,produced},ctx,local){
 const {T,E}=ctx;
 const lines=Array.from({length:17},(_,i)=>'<path d="M-40 '+(140+i*5)+' Q110 '+(36+i*9)+' 197 '+(124+i*4)+' T430 '+(62+i*6)+'"/>').join('');
 return '<article class="rp-card"><svg class="rp-lines" viewBox="0 0 385 227" aria-hidden="true">'+lines+'</svg>'+
  '<div class="rp-brand"><img src="brand.svg" alt="">Oyudent</div>'+
  '<strong class="rp-title">'+T('Restoration Passport','Шүдэлбэрийн паспорт')+'</strong>'+
  '<div class="rp-type">'+E(T(kind,kindsMn[kinds.indexOf(kind)]||kind))+'</div>'+
  '<div class="rp-material">'+E(brand)+'</div><div class="rp-date">'+E(produced)+'</div>'+
  '<div class="rp-code"></div><div class="rp-scan">'+(local?T('PC preview','Дотоод туршилт'):T('Scan to view','Уншуулах'))+'</div>'+
  '<div class="rp-card-id">ID &nbsp; '+E(id)+'</div></article>';
}
async function render(view,ctx,state,refresh){
 const {T,E,role,modal,notice,mn}=ctx, M=root.OyudentClinic;
 const tech=role==='admin'||role==='lab',clinical=role==='admin'||role==='doctor';
 if(!allowed(role,ctx.doctorId))return;
 const btn=(key,label,style='',image='')=>'<button type="button" class="hbtn '+style+'" data-rp="'+key+'">'+(image?icon(image):'')+E(label)+'</button>';
 const heading='<div class="hrow heading"><div><h1>'+T('Restoration passports','Шүдэлбэрийн паспорт')+'</h1><p>'+
  T('A free certificate for each finished restoration.','Бэлэн болсон шүдэлбэр бүрд үнэгүй гэрчилгээ олгоно.')+'</p></div>';
 if(!ctx.remote){
  view.innerHTML=heading+'</div><section class="panel rp-gate"><h2>'+T('Clinic sign-in required','Эмнэлгийн бүртгэлээр нэвтэрнэ үү')+'</h2><p>'+
   T('Passports and warranty requests belong to the shared clinic. Sign in as a technician, dentist or administrator. Demo charts stay on this device.',
   'Паспорт, баталгааны хүсэлтийг эмнэлгийн системд хадгална. Техникч, эмч эсвэл админы эрхээр нэвтэрнэ үү.')+'</p>'+
   btn('signin',T('Open clinic sign-in','Нэвтрэх'),'primary','lock')+'</section>';
  view.querySelector('[data-rp=signin]').onclick=()=>{location.assign('/?station=passports')};return;
 }
 const current=()=>view.isConnected;
 view.innerHTML=heading+'</div><p role="status">'+T('Loading lab orders…','Захиалга уншиж байна…')+'</p>';
 let payload;
 try{payload=await ctx.api('passports')}
 catch(e){
  if(!current())return;
  if(e.status===401)return ctx.error(e);
  view.innerHTML=heading+'</div><div class="panel rp-gate"><p role="alert">'+E(e.message)+'</p>'+btn('retry',T('Retry','Дахин оролдох'))+'</div>';
  view.querySelector('button').onclick=refresh;return;
 }
 if(!current())return;
 const ledger=cases(ctx,payload.passports),base=payload.baseUrl;
 const local=/^https?:\/\/(127\.|localhost[:/])/.test(base);
 const name=id=>ctx.clinic.patients.find(p=>p.id===id)?.name||M.chart(id);
 const doctor=id=>ctx.clinic.doctors.find(d=>d.id===id)?.name||id;
 const kind=v=>T(v,kindsMn[kinds.indexOf(v)]||v);
 const date=v=>new Date(v).toLocaleDateString(mn?'mn-MN':'en-GB',{year:'numeric',month:'short',day:'numeric'});
 const tag=(value,style='')=>'<span class="rp-tag '+style+'">'+E(value)+'</span>';
 const definition=(k,v)=>'<div><dt>'+E(k)+'</dt><dd>'+E(v)+'</dd></div>';
 const order=r=>'#'+r.id+' · '+kind(r.work)+' · FDI '+(r.teeth||[r.tooth]).join(', ');
 const status=({r,p})=>r.stage==='In production'&&r.history.at(-1)?.qc==='hold'?tag(T('QC hold','Шалгалтаар саатсан'),'wait'):
  pending(p)?tag(T('Review due','Хүлээгдэж буй'),'wait'):p?tag(T('Issued','Олгосон')):ready(r)?
  tag(T('Ready','Бэлэн'),'blue'):tag(r.stage==='Prescribed'?T('Prescribed','Захиалсан'):T('In production','Хийгдэж буй'),'muted');
 const opts=(v,l,selected)=>'<option value="'+E(v)+'"'+(v===selected?' selected':'')+'>'+E(l)+'</option>';
 const choose=(title,key,items)=>'<label>'+E(title)+'<select name="'+key+'" required>'+opts('',T('Select…','Сонгох…'))+items+'</select></label>';
 const input=(title,key,attr='')=>'<label>'+E(title)+'<input name="'+key+'" required '+attr+'></label>';
 const area=(title,key,max=1000)=>'<label>'+E(title)+'<textarea name="'+key+'" rows="3" required maxlength="'+max+'"></textarea></label>';
 const kindOptions=selected=>kinds.map(v=>opts(v,kind(v),selected)).join('');
 const today=M.day(new Date());
 const reset=id=>Object.assign(state,{labId:id,q:'',filter:'all'});
 const all=ledger.filter(x=>!state.patientId||x.r.patient===state.patientId);
 const filters={
  all:[T('All cases','Бүгд'),()=>true],
  ready:[T('Ready to issue','Бэлэн'),x=>!x.p&&ready(x.r)],
  issued:[T('Issued','Олгосон'),x=>!!x.p],
  pending:[T('To review','Хянах'),x=>!!pending(x.p)]
 };
 state.filter??='all';
 state.q??='';
 const addOrder=T('New lab order','Шинэ захиалга');
 view.innerHTML=heading+'<div class="actions">'+(clinical?btn('new',addOrder,'','plus'):'')+
  (tech&&all.some(x=>ready(x.r)&&!x.p)?btn('ready',T('Issue passport','Паспорт олгох'),'primary','file'):'')+'</div></div>'+
  '<div class="rp" id="passportDesk">'+(state.patientId?'<div class="rp-scope">'+E(name(state.patientId))+' · '+E(M.chart(state.patientId))+btn('all',T('Show all cases','Бүгдийг харах'),'mini')+'</div>':'')+
  '<div class="rp-filters">'+Object.entries(filters).map(([k,[label,test]])=>'<button type="button" data-filter="'+k+'" aria-pressed="'+(k===state.filter)+'">'+label+' <b>'+all.filter(test).length+'</b></button>').join('')+'</div>'+
  '<div class="rp-layout"><section class="panel rp-queue"><label class="rp-search">'+icon('search')+'<input type="search" placeholder="'+T('Passport ID, lot, case or patient','Паспорт, цуврал, захиалга, нэр')+'" aria-label="'+T('Find a restoration','Шүдэлбэр хайх')+'" value="'+E(state.q)+'"></label><div class="rp-list"></div></section><section class="panel rp-detail"></section></div></div>';
 const desk=view.querySelector('#passportDesk'),list=desk.querySelector('.rp-list'),detail=desk.querySelector('.rp-detail');
 let selected;
 function draw(){
  const query=state.q.trim().toLowerCase().split('/p/').pop();
  const visible=all.filter(x=>filters[state.filter][1](x)&&(!query||
   [x.p?.id,x.p?.lot,x.p?.brand,name(x.r.patient),M.chart(x.r.patient),order(x.r),x.r.lab,doctor(x.r.dentist)].some(s=>s?.toLowerCase().includes(query))));
  selected=visible.find(x=>x.r.id===state.labId)||visible[0];
  state.labId=selected?.r.id;
  list.innerHTML=visible.map(x=>'<button type="button" data-case="'+x.r.id+'" class="rp-row" aria-pressed="'+(x===selected)+'"><span class="rp-rowhead"><strong>'+E(name(x.r.patient))+'</strong>'+status(x)+'</span><span>'+E(order(x.r))+'</span><small>'+E(x.p?x.p.brand+' · '+x.p.lot:doctor(x.r.dentist)+' · '+x.r.lab)+'</small></button>').join('')||
   '<p class="empty">'+T('No matching cases.','Илэрц алга.')+'</p>';
  if(!selected){
   detail.innerHTML='<div class="rp-empty">'+icon('file')+'<h2>'+T('No cases here','Захиалга алга')+'</h2><p>'+
    (all.length?T('Clear the search or choose a different filter.','Хайлтыг арилгах эсвэл өөр шүүлтүүр сонгоно уу.'):
     clinical?T('Create a lab order to start a restoration.','Эхлээд лабораторийн захиалга үүсгэнэ үү.'):T('A dentist must place a lab order first.','Эмч лабораторийн захиалга үүсгэнэ.'))+'</p>'+
    (all.length?btn('clear',T('Show all','Бүгдийг харах')):clinical?btn('new',addOrder,'primary','plus'):'')+'</div>';return;
  }
  const {r,p}=selected;
  const header='<div class="hrow"><div><small>'+E(order(r))+'</small><h2>'+E(name(r.patient))+'</h2></div>'+status(selected)+'</div>';
  const trace='<section class="rp-block"><div class="hrow"><h3>'+icon('lock')+T('Lab traceability','Захиалгын мэдээлэл')+'</h3>'+
   (clinical?btn('chart',T('Open chart','Карт нээх'),'mini','right'):'')+'</div><dl>'+
   definition(T('Lab order','Захиалга'),'#'+r.id+' · '+r.lab)+definition(T('Dentist','Эмч'),doctor(r.dentist))+
   (p?definition(T('Material lot','Материалын цуврал'),p.lot)+definition(T('Issued by','Олгосон'),p.issuedBy+' · '+date(p.issuedAt)):
    definition(T('Ordered','Захиалсан'),r.created)+definition(T('Due date','Хугацаа'),r.due))+'</dl>'+
    (r.shade?'<p>'+T('Shade','Өнгө')+' · '+E(r.shade)+'</p>':'')+
    (r.instructions?'<details><summary>'+T('Original order instructions','Анхны захиалгын заавар')+'</summary><p>'+E(r.instructions)+'</p></details>':'')+'</section>';
  if(!p){
   const done=ready(r);
   const next=T('Open lab case','Ажлын явцыг нээх');
   detail.innerHTML=header+'<div class="rp-empty">'+icon('file')+'<h2>'+(done?T('Ready for a passport','Паспорт олгоход бэлэн'):T('Waiting for completion','Дуусгахыг хүлээж байна'))+'</h2><p>'+
    (done?(tech?T('Add the material, production date, care and warranty details.','Материал, огноо, арчилгаа, баталгааны мэдээлэл оруулна уу.'):T('The lab can now issue this certificate.','Лаборатори гэрчилгээ олгох боломжтой.')):
     T('Review production, quality checks and receipt in Lab cases.','Лабораторийн ажил дотроос үйлдвэрлэлт, шалгалт, хүлээн авалтыг хянана уу.'))+'</p>'+
    (done?(tech?btn('issue',T('Issue passport','Паспорт олгох'),'primary','file'):''):btn('advance',next,'primary','right'))+'</div>'+trace;return;
  }
  const url=certificateLink(base,p.id);
  const history=p.claims.map(cl=>{
   const open=cl.status==='Pending';
   return '<div class="rp-claim"><div class="hrow"><b>#'+cl.id+' · '+E(cl.submittedBy)+' · '+E(date(cl.submittedAt))+'</b>'+
    tag(open?T('Pending','Хүлээгдэж буй'):cl.status==='Approved'?T('Approved','Зөвшөөрсөн'):T('Declined','Татгалзсан'),open?'wait':cl.status==='Approved'?'':'muted')+'</div><p>'+E(cl.reason)+'</p>'+
    (open?(tech?btn('review',T('Review request','Хүсэлт хянах'),'primary'):''):'<small>'+E(cl.reviewedBy)+' · '+E(date(cl.reviewedAt))+'</small><p>'+E(cl.decision)+'</p>')+'</div>';
  }).join('');
  detail.innerHTML=header+'<div class="rp-preview">'+card(p,ctx,local)+'</div>'+
   '<div class="actions rp-tools">'+btn('print',T('Print card','Карт хэвлэх'),'primary','print')+btn('copy',T('Copy NFC link','NFC холбоос хуулах'),'','link')+
   btn('preview',T('Patient view','Өвчтөний харагдац'),'','eye')+'</div>'+
   '<small class="rp-reach">'+(local?T('Preview on this PC only. Start the main clinic server for phone scans.','Зөвхөн энэ компьютерт. Утсаар уншуулахын тулд үндсэн серверийг асаана уу.'):
    T('For phone scans, use the clinic network. Write the copied link as a URL on the NFC tag.','Утсаа эмнэлгийн сүлжээнд холбоно уу. Хуулсан холбоосыг NFC дээр URL хэлбэрээр бичнэ.'))+'</small>'+
   '<section class="rp-block"><div class="hrow"><h3>'+T('Warranty requests','Баталгааны хүсэлт')+'</h3>'+
   (clinical&&!pending(p)?btn('claim',T('Submit request','Хүсэлт гаргах'),'mini','plus'):'')+'</div>'+
   (history||'<p>'+T('No requests for this restoration.','Энэ шүдэлбэрт хүсэлт алга.')+'</p>')+'</section>'+trace+
   '<details class="rp-block"><summary>'+T('Public details','Нийтэд харагдах мэдээлэл')+'</summary><dl>'+
   definition(T('Material brand','Материалын брэнд'),p.brand)+definition(T('Production date','Үйлдвэрлэсэн огноо'),p.produced)+
   definition(T('Warranty','Баталгаа'),p.terms)+definition(T('Care','Арчилгаа'),p.care)+definition(T('Contact','Холбоо барих'),p.contact)+
   definition(T('Certificate link','Гэрчилгээний холбоос'),url)+'</dl></details>';
  if(!root.oyudentQR(url,detail.querySelector('.rp-code'))){
   detail.querySelector('.rp-code').textContent=T('QR unavailable','QR байхгүй');
   detail.querySelector('[data-rp=print]').disabled=true;
   detail.querySelector('.rp-reach').textContent=T('This address is too long for the card. Use the NFC link.','Хаяг хэт урт байна. NFC холбоосыг ашиглана уу.');
  }
 }
 async function send(path,data,labId){
  if(!current())throw Error(T('Reopen this case.','Захиалгаа дахин нээнэ үү.'));
  let result;
  try{result=await ctx.api('passports'+path,'POST',data)}
  catch(e){
   if(!e.status)throw Error(T('Save not confirmed. Refresh before retrying.','Хадгалалт баталгаажаагүй. Дахин оролдохын өмнө шинэчилнэ үү.'));
   throw e;
  }
  if(!current())return;
  if(!result?.id)throw Error('Missing passport receipt.');
  reset(labId);
  await refresh();
  if(view.ownerDocument.getElementById('passportDesk'))notice(path?T('Warranty record saved','Баталгааны бүртгэл хадгалагдлаа'):T('Passport issued','Паспорт олголоо'));
 }
 function issue(r){
  if(!tech||!ready(r))return;
  const signed=r.history.filter(event=>event.qc==='cleared').at(-1);
  const d=modal(T('Issue restoration passport','Шүдэлбэрийн паспорт олгох'),
   '<div class="rp-note">'+icon('lock')+'<div>'+E(name(r.patient))+' · '+E(order(r))+'<small>'+T('Private lab record','Лабораторийн дотоод бүртгэл')+'</small></div></div>'+
   input(T('Material lot number · private','Материалын цуврал · дотоод'),'lot',signed?'readonly value="'+E(signed.lot)+'"':'maxlength="100"')+
   '<div class="rp-public"><b>'+T('Visible to anyone with the link','Холбоостой хүн бүрд харагдана')+'</b><small>'+
   T('Do not enter patient names, case details or clinical notes. The issued certificate is locked.','Нэр, захиалгын мэдээлэл, эмчилгээний тэмдэглэл бүү оруул. Олгосон гэрчилгээг засах боломжгүй.')+'</small></div>'+
   '<div class="pair">'+(kinds.includes(r.work)?
     '<label>'+T('Restoration','Шүдэлбэр')+'<input readonly value="'+E(kind(r.work))+'"><input type="hidden" name="kind" value="'+E(r.work)+'"></label>':
     choose(T('Restoration','Шүдэлбэр'),'kind',kindOptions(r.work)))+
   input(T('Production date','Үйлдвэрлэсэн өдөр'),'produced','type="date" min="'+E(r.created)+'" max="'+today+'" value="'+today+'"')+'</div>'+
   '<div class="pair">'+input(T('Material brand','Материалын брэнд'),'brand','maxlength="100"')+
   input(T('Warranty email or phone','Баталгааны и-мэйл эсвэл утас'),'contact','maxlength="150"')+'</div>'+
   area(T('Applicable warranty terms','Баталгааны нөхцөл'),'terms')+area(T('Care information','Арчилгааны заавар'),'care')+
   '<label class="rp-check"><input type="checkbox" required>'+T('I checked the details and removed private information.','Мэдээллийг шалгаж, хувийн мэдээллийг хассан.')+'</label>',
   T('Issue passport','Паспорт олгох'),data=>send('',{...data,labId:r.id},r.id));
  d.classList.add('rp-form');
 }
 function newOrder(){
  if(!clinical)return;
  if(!ctx.clinic.patients.length){
   notice(T('Register a patient first.','Эхлээд үйлчлүүлэгч бүртгэнэ үү.'));return ctx.openSection('patients');
  }
  modal(addOrder,
   choose(T('Patient','Үйлчлүүлэгч'),'patient',ctx.clinic.patients.map(p=>opts(p.id,p.name+' · '+M.chart(p.id),state.patientId)).join(''))+
   choose(T('Dentist','Эмч'),'dentist',ctx.clinic.doctors.filter(d=>role!=='doctor'||ctx.doctorId===d.id).map(d=>opts(d.id,d.name,ctx.doctorId)).join(''))+
   '<div class="pair">'+choose(T('Restoration','Шүдэлбэр'),'work',kindOptions())+input(T('FDI teeth','Шүдний дугаар'),'teeth','placeholder="11, 12" maxlength="126"')+'</div>'+
   '<div class="pair">'+input(T('Laboratory','Лаборатори'),'lab','maxlength="100" value="Oyudent"')+
   '<label>'+T('Shade (optional)','Өнгө (заавал биш)')+'<input name="shade" maxlength="40" placeholder="A2"></label></div>'+
   input(T('Due date','Дуусах өдөр'),'due','type="date" min="'+today+'"')+
   '<label>'+T('Private instructions (optional)','Дотоод заавар (заавал биш)')+'<textarea name="instructions" maxlength="1000"></textarea></label>',
   T('Create order','Захиалга үүсгэх'),async f=>{
    const teeth=parseTeeth(f.teeth);
    if(!teeth||!f.lab.trim())throw Error(T('Enter a lab and valid permanent FDI numbers, separated by commas.','Лаборатори болон байнгын шүдний дугаарыг таслалаар оруулна уу.'));
    const id=Math.max(M.next(ctx.rows('lab')),ctx.clinic.nextLabId||1),stage='Prescribed';
    const row={...f,id,patient:+f.patient,teeth,tooth:teeth[0],shade:(f.shade||'').trim(),stage,created:today,
     history:[{actor:ctx.actor,stage,at:new Date().toISOString()}]};
    reset(id);
    if(+f.patient!==state.patientId)delete state.patientId;
    await ctx.commit('lab',[row]);
   });
 }
 function preview(p,url){
  const canFrame=base===location.origin||local||/^http:\/\/[\d.]+:8797$/.test(base);
  const d=modal(T('Patient view','Өвчтөний харагдац'),canFrame?
   '<iframe title="'+T('Public certificate','Нийтийн гэрчилгээ')+'" sandbox="" referrerpolicy="no-referrer" src="/p/'+E(p.id)+'"></iframe>':
   '<p>'+T('Use the certificate link on the clinic network.','Эмнэлгийн сүлжээнд гэрчилгээний холбоосыг ашиглана уу.')+'</p><p class="rp-url">'+E(url)+'</p>');
  d.classList.add('rp-phone');
 }
 function filter(key){
  state.filter=key;state.q='';desk.querySelector('input').value='';
  desk.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===key)));
  draw();
 }
 desk.querySelector('input').oninput=e=>{state.q=e.target.value;draw()};
 view.addEventListener('click',async event=>{
  const b=event.target.closest('button');
  if(!b||!current())return;
  if(b.dataset.filter)return filter(b.dataset.filter);
  if(b.dataset.case){
   state.labId=Number(b.dataset.case);draw();
   if(window.matchMedia('(max-width: 860px)').matches)detail.scrollIntoView({block:'nearest'});
   return;
  }
  const action=b.dataset.rp;
  if(!action)return;
  try{
   if(action==='all')return ctx.openPassports({});
   if(action==='clear')return filter('all');
   if(action==='new')return newOrder();
   if(action==='ready'){
    filter('ready');
    if(all.filter(filters.ready[1]).length===1)issue(selected.r);
    else notice(T('Select a finished case to issue its passport.','Бэлэн захиалгаа сонгон паспорт олгоно уу.'));
    return;
   }
   if(!selected)return;
   const {r,p}=selected;
   if(action==='chart'&&clinical)return ctx.openPatient(r.patient);
   if(action==='issue'&&!p)return issue(r);
   if(action==='advance'&&!p&&!ready(r))return ctx.openLabCase(r.id);
   if(!p)return;
   const url=certificateLink(base,p.id);
   if(action==='print')return window.print();
   if(action==='preview')return preview(p,url);
   if(action==='copy'){
    try{await navigator.clipboard.writeText(url);if(current())notice(T('Certificate URL copied for NFC','NFC холбоос хуулагдлаа'))}
    catch{if(current())modal(T('NFC link','NFC холбоос'),'<label>URL<input readonly value="'+E(url)+'"></label>').querySelector('input').select()}
   }
   const claim=pending(p);
   if(action==='claim'&&clinical&&!claim){
    modal(T('Warranty request','Баталгааны хүсэлт'),'<div class="rp-note">'+E(order(r))+' · '+E(p.lot)+'</div>'+
     '<p>'+T('Only authorized staff see this request. Describe the issue for the lab.','Зөвхөн эрхтэй ажилтнууд харна. Асуудлыг тайлбарлана уу.')+'</p>'+
     area(T('Issue and requested action','Асуудал болон хүсэлт'),'reason',1500),
     T('Send to laboratory','Лабораторид илгээх'),f=>send('/claim',{id:p.id,reason:f.reason},r.id));
   }
   if(action==='review'&&tech&&claim){
    modal(T('Review warranty request','Баталгааны хүсэлт хянах'),'<div class="rp-note">'+E(order(r))+' · '+E(p.lot)+'</div>'+
     '<div class="rp-review"><b>'+T('Request','Хүсэлт')+'</b><p>'+E(claim.reason)+'</p><b>'+T('Applicable terms','Баталгааны нөхцөл')+'</b><p>'+E(p.terms)+'</p></div>'+
     choose(T('Decision','Шийдвэр'),'status',opts('Approved',T('Approve','Зөвшөөрөх'))+opts('Declined',T('Decline','Татгалзах')))+
     area(T('Reason and next step for the dentist','Шалтгаан болон эмчид өгөх мэдээлэл'),'decision',1500),
     T('Save final decision','Шийдвэр хадгалах'),f=>send('/review',{id:p.id,claimId:claim.id,...f},r.id));
   }
  }catch(e){if(current())ctx.error(e)}
 });
 draw();
 if(state.newOrder&&clinical){delete state.newOrder;newOrder()}
}
// Route both Ctrl+P and the print button through the same public projection.
root.addEventListener?.('beforeprint',()=>{
 const card=document.querySelector('#passportDesk .rp-card');
 if(!card||document.getElementById('rp-print')||!card.querySelector('.rp-code svg'))return;
 const print=document.createElement('div');print.id='rp-print';
 print.append(card.cloneNode(true));document.body.append(print);
});
root.addEventListener?.('afterprint',()=>document.getElementById('rp-print')?.remove());
if(typeof module!=='undefined'&&module.exports)module.exports={cases,allowed,card,parseTeeth,certificateLink};
else root.OyudentPassports={render};
})(globalThis);
