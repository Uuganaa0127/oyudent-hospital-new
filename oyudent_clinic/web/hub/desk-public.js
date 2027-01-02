/* Reception controls. The separate patient page has no staff application state. */
((root)=>{
'use strict';
const labels={
 tv:['Waiting room TV','Хүлээлгийн дэлгэц'],checkin:['Self check-in','Өөрөө бүртгүүлэх'],
 survey:['Visit feedback','Үзлэгийн үнэлгээ'],consent:['Consent form','Зөвшөөрлийн маягт'],
 results:['Patient responses','Үйлчлүүлэгчийн хариу']
};
function open(ctx,visitId,mode){
 const {T,E,clinic}=ctx;
 if(!Object.hasOwn(labels,mode)||!['admin','reception'].includes(ctx.role)||!ctx.valid())return;
 const visit=+visitId||0;
 const row=clinic.visits.find(v=>v.id===visit);
 const title=k=>T(...labels[k]);
 const name=id=>{
  const v=clinic.visits.find(v=>v.id===id),p=clinic.patients.find(p=>p.id===v?.patient);
  return p?p.name+' · '+v.start.slice(0,16).replace('T',' '):'#'+id;
 };
 if(!row&&!['tv','results'].includes(mode))return ctx.notice(T('Select an appointment.','Цаг сонгоно уу.'));
 const btn=(a,label,primary=false,id='')=>'<button type="button" class="hbtn '+(primary?'primary':'')+'" data-dp="'+a+'" data-key="'+E(id)+'">'+E(label)+'</button>';
 const d=ctx.modal(title(mode),'<div class="dp-panel"></div>');d.classList.add('dp-modal');
 const el=d.querySelector('.dp-panel'),one=k=>d.querySelector(k);
 const good=()=>d.open&&ctx.valid();
 const api=data=>ctx.api('desk-links','POST',data);
 let link,busy=false,timer=null;
 const local=()=>link?.url.startsWith('http://127.0.0.1:');
 const time=v=>new Date(v).toLocaleString(ctx.mn?'mn-MN':'en-GB',{dateStyle:'short',timeStyle:'short'});
 const warn=e=>{if(good())one('.warn').textContent=e.message};
 const heading='<strong>'+E(ctx.branch.name)+(row?' · '+E(name(visit)):'')+'</strong>';
 const stageMessage=()=>{
  if(mode==='tv')return T('Only ticket numbers appear on the TV. Creating a new display link replaces the previous one.','Дэлгэц дээр зөвхөн тасалбарын дугаар гарна. Шинэ холбоос өмнөхийг хүчингүй болгоно.');
  if(mode==='checkin')return T('For returning patients booked today. They confirm their registered number and tap “I have arrived”.','Өнөөдөр цагтай давтан үйлчлүүлэгч бүртгүүлсэн дугаараа баталгаажуулж «Би ирсэн» дарна.');
  if(mode==='survey')return T('One satisfaction rating per completed visit. The response stays linked to this appointment.','Дууссан үзлэг бүрт нэг үнэлгээ авна. Хариулт уг үзлэгт холбогдоно.');
  return T('Use your clinic’s approved wording. Review it with the patient before sharing. This records their response only.','Эмнэлгийн баталсан эхийг ашиглана уу. Илгээхээс өмнө үйлчлүүлэгчтэй танилцана уу. Зөвхөн хариултыг бүртгэнэ.');
 };
 function review(){
  el.innerHTML=heading+'<p>'+stageMessage()+'</p>'+
   (mode==='consent'?'<label>'+T('Exact wording for the patient','Үйлчлүүлэгчид харуулах эх')+
    '<textarea name="prompt" rows="6" maxlength="3500"></textarea></label><label class="studyCheck"><input type="checkbox" name="reviewed">'+
    T('I reviewed this exact wording.','Би энэ эхийг шалгасан.')+'</label>':'')+
   (mode==='tv'?'<div class="dp-tickets"></div>':'<small>'+T('This replaces any previous link for the same task and visit.','Энэ үзлэгийн ижил төрлийн өмнөх холбоос хүчингүй болно.')+'</small>')+
   '<div class="dp-actions">'+btn('issue',mode==='tv'?T('Create TV link','Дэлгэцийн холбоос үүсгэх'):T('Create private link','Хувийн холбоос үүсгэх'),true)+
    (mode==='tv'?btn('tickets',T('Refresh queue','Дараалал шинэчлэх')):btn('results',title('results')))+'</div>';
  if(mode==='consent')one('[name=prompt]').oninput=()=>{one('[name=reviewed]').checked=false};
 }
 function tickets(q){
  if(!good()||!one('.dp-tickets'))return;
  one('.dp-tickets').innerHTML='<b>'+T('Staff view · tell each patient their number','Ажилтны харагдац · дугаарыг үйлчлүүлэгчид хэлнэ үү')+'</b>'+
   (q.map(r=>'<div class="dp-entry"><strong>'+E(r.ticket)+'</strong><span>'+E(name(r.visit))+'</span>'+
    btn('call',r.called?T('Call again','Дахин дуудах'):T('Call','Дуудах'),false,r.visit)+'<input type="hidden" value="'+E(r.ticket)+'"></div>').join('')||
   '<p>'+T('No one waiting.','Хүлээж буй хүн байхгүй.')+'</p>');
 }
 async function results(){
  const data=await api({action:'results',visit});
  if(!good())return;
  const answer=r=>r.kind==='checkin'?T('Arrived','Ирсэн'):r.kind==='survey'?r.score+' / 5':
   r.decision==='accepted'?T('Accepted','Зөвшөөрсөн'):T('Declined','Татгалзсан');
  clearTimeout(timer);
  el.innerHTML=heading+'<div class="dp-actions">'+btn('results',T('Refresh','Шинэчлэх'))+
   (!row?'<strong>'+T('Branch rating','Салбарын үнэлгээ')+' · '+(data.surveys.average??'—')+' / 5 ('+data.surveys.count+')</strong>':'')+'</div>'+
   data.links.map(r=>'<div class="dp-entry"><span>'+E(title(r.kind))+' · '+(r.visit?E(name(r.visit))+' · ':'')+T('Expires ','Дуусах ')+time(r.expires*1000)+'</span>'+
    btn('revoke',T('Revoke','Цуцлах'),false,r.uid)+'</div>').join('')+
   '<b>'+T('Latest responses','Сүүлийн хариултууд')+'</b>'+
   (data.items.map(r=>'<article class="dp-record"><b>'+E(title(r.kind))+' · '+E(answer(r))+'</b><small>'+E(name(r.visit))+' · '+E(time(r.submitted))+'</small>'+
    (r.prompt?'<details><summary>'+T('View exact form','Эхийг харах')+'</summary><p>'+E(r.prompt)+'</p><small>'+T('Reviewed by ','Шалгасан ')+E(r.issuer)+'</small></details>':'')+
    (r.signedBy?'<p>'+T('Entered name · ','Бичсэн нэр · ')+E(r.signedBy)+'</p>':'')+(r.note?'<p>'+E(r.note)+'</p>':'')+'</article>').join('')||
    '<p>'+T('No responses yet.','Хариулт ирээгүй.')+'</p>');
 }
 async function poll(){
  if(!good()||!link||!one('.dp-status'))return;
  try{
   const status=await api({action:'status',uid:link.uid});
   if(!good()||!one('.dp-status'))return;
   if(!status.active){
    one('.dp-status').textContent=status.saved?T('Response received','Хариулт ирлээ'):T('Link expired or revoked','Холбоос хүчингүй');
    one('.dp-share')?.remove();return;
   }
   if(mode==='tv')tickets((await api({action:'tickets'})).queue);
  }catch(e){warn(e)}
  if(good())timer=setTimeout(poll,6000);
 }
 async function issue(){
  const req={action:'issue',kind:mode,visit,revision:ctx.revision};
  if(mode==='consent'){
   req.prompt=one('[name=prompt]').value.trim();req.reviewed=one('[name=reviewed]').checked;
   if(!req.reviewed||req.prompt.length<15)throw Error(T('Enter at least 15 characters and confirm your review.','15-аас доошгүй тэмдэгт оруулж, шалгаснаа батална уу.'));
  }
  link=await api(req);
  if(!good())return;
  if(!/^https:\/\/[a-zA-Z0-9.:-]+\/api\/desk-screen#[\w-]{22}$/.test(link.url)&&
     !/^http:\/\/127\.0\.0\.1:\d+\/api\/desk-screen#[\w-]{22}$/.test(link.url))throw Error(T('Check the clinic address.','Хаягаа шалгана уу.'));
  const preview=local()||new URL(link.url).origin===location.origin;
  el.innerHTML=heading+'<b class="dp-status">'+T('Expires ','Дуусах ')+time(link.expires*1000)+'</b>'+
   '<div class="dp-share"><p>'+(local()?T('This computer only. For phones or a separate TV, use the main clinic server on trusted Wi-Fi.','Зөвхөн энэ компьютер. Утас эсвэл тусдаа дэлгэц ашиглах бол итгэмжлэгдсэн сүлжээнд үндсэн сервер ажиллуулна уу.'):
    T('Open on the clinic network with a trusted connection. Share privately.','Эмнэлгийн сүлжээнд итгэмжлэгдсэн холболтоор нээнэ үү. Нууцлалтай дамжуулна уу.'))+'</p>'+
   '<div class="dp-qr"></div><input readonly aria-label="'+T('Private link','Хувийн холбоос')+'" value="'+E(link.url)+'">'+
   '<div class="dp-actions">'+(preview?btn('preview',mode==='tv'?T('View TV','Дэлгэц харах'):T('Open form here','Энд нээх'),true):'')+
    btn('copy',T('Copy link','Холбоос хуулах'))+btn('revoke',T('Revoke','Цуцлах'),false,link.uid)+'</div></div>'+
   '<div class="dp-frame"></div>'+(mode==='tv'?'<div class="dp-tickets"></div>':btn('results',title('results')));
  if(!local())root.oyudentQR?.(link.url,one('.dp-qr'));
  if(mode==='tv')tickets((await api({action:'tickets'})).queue);
  if(good())timer=setTimeout(poll,3500);
 }
 async function run(action,b){
  if(busy||!good())return;
  busy=true;one('.warn').textContent='';
  if(b)b.disabled=true;
  try{
   if(action==='issue')await issue();
   if(action==='tickets')tickets((await api({action:'tickets'})).queue);
   if(action==='call')tickets((await api({action:'call',visit:+b.dataset.key,ticket:b.parentNode.querySelector('input').value})).queue);
   if(action==='results')await results();
   if(action==='revoke'){await api({action:'revoke',uid:b.dataset.key});if(good())await results()}
   if(action==='copy'){
    try{await navigator.clipboard.writeText(link.url);b.textContent=T('Copied','Хууллаа')}
    catch{one('.dp-share input').select();b.textContent=T('Press Ctrl/Cmd + C','Ctrl/Cmd + C дарна уу')}
   }
   if(action==='preview'){
    const frame=document.createElement('iframe');
    frame.dataset.dp='screen';frame.title=title(mode);frame.referrerPolicy='no-referrer';frame.src=link.url;
    one('.dp-frame').replaceChildren(frame);frame.scrollIntoView({block:'center'});b.remove();
   }
  }catch(e){warn(e)}
  finally{busy=false;if(b)b.disabled=false}
 }
 el.onclick=e=>{const b=e.target.closest('button[data-dp]');if(b)run(b.dataset.dp,b)};
 d.addEventListener('close',()=>{clearTimeout(timer);if(link?.kind==='checkin'&&ctx.valid())ctx.refreshDesk()});
 if(mode==='results')run('results');
 else{review();if(mode==='tv')run('tickets')}
}
root.OyudentDeskPublic={open};
})(globalThis);
