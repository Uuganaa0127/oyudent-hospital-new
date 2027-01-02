/* Branch doctor directory and one-time invitations. No persistence in the client. */
(function(global){
'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=v=>String(v??'').toLowerCase();
const btn=(k,title,i='',style='',person='')=>'<button type="button" class="di-btn '+style+'" data-di="'+k+'" data-i="'+i+'"'+
 (person?' aria-label="'+E(title+' · '+person)+'"':'')+'>'+E(title)+'</button>';
const submit=title=>'<button class="di-btn main" type="submit">'+title+'</button>';
const field=(k,title,value,max,attrs='')=>'<label>'+title+'<input name="'+k+'" maxlength="'+max+'" value="'+E(value)+'" '+attrs+'></label>';
const err='<p class="di-error" role="alert"></p>';
const valid=r=>r.status==='pending'&&Date.parse(r.expires)<=Date.now()?'expired':r.status;
const branch=(r,c)=>String(r.branch)===String(c.branch?.id??c.branch);
function requests(c){
 return (c.doctorRequests||[]).filter(r=>branch(r,c)&&(c.role==='admin'||c.role==='doctor'&&r.mode==='inbox'&&c.user&&key(r.user)===key(c.user)));
}
function available(c,rows){
 const blocked=new Set(rows.filter(r=>['pending','approved'].includes(valid(r))).map(r=>key(r.user)));
 return (c.accounts||[]).filter(a=>branch(a,c)&&a.active&&a.role==='doctor'&&!blocked.has(key(a.user)));
}
function unlinked(c,rows){
 const blocked=new Set(rows.filter(r=>r.doctorId&&['pending','approved'].includes(valid(r))).map(r=>String(r.doctorId)));
 return c.clinic.doctors.filter(d=>d.id&&!blocked.has(String(d.id)));
}
function counts(clinic,now){
 const start=new Date(now);start.setHours(0,0,0,0);
 const end=new Date(start);end.setDate(end.getDate()+1);
 const out=new Map();
 for(const v of clinic.visits||[]){
  const at=Date.parse(v.start);
  if(!Number.isFinite(at)||at<start||!['booked','arrived'].includes(v.stage))continue;
  const n=out.get(v.dentist)||{today:0,later:0};
  n[at<end?'today':'later']++;out.set(v.dentist,n);
 }
 return out;
}
function mount(host,c,mode){
 const t=c.T||((a,b)=>c.mn?b:a),node=document.createElement('section');
 node.className='di-root di-'+mode;host.replaceChildren(node);
 if(mode==='admin'&&c.role!=='admin'||mode==='inbox'&&c.role!=='doctor'){node.textContent=t('Access denied','Хандах эрхгүй');return}
 const rows=requests(c),accounts=available(c,rows);
 const date=s=>new Date(s).toLocaleString(c.mn?'mn-MN':'en-GB',{dateStyle:'medium',timeStyle:'short'});
 const labels={pending:t('Pending','Хүлээгдэж буй'),approved:t('Accepted','Зөвшөөрсөн'),cancelled:t('Cancelled','Цуцалсан'),declined:t('Declined','Татгалзсан'),expired:t('Expired','Хугацаа дууссан')};
 const demo=c.tour?'<p class="di-warning">'+t('Sample clinic · Use fictional details only.','Туршилтын эмнэлэг · Зохиомол мэдээлэл ашиглана уу.')+'</p>':'';
 const intro=(title,detail='')=>'<h2>'+E(title)+'</h2>'+(detail?'<p>'+E(detail)+'</p>':'');
 const desc=r=>'<div class="di-person"><b>'+E(r.name)+'</b><small>'+E([r.user,r.branchName,r.room].filter(Boolean).join(' · '))+'</small></div>';
 const specialties=global.OyudentLauncher?.specialtyOptions(t)||[];
 const shortcut=value=>global.OyudentLauncher?.specialtyShortcut(value);
 const shortcutLabel=value=>{
  const item=shortcut(value);
  return item?t(...item.label):t('Standard dentist menu','Эмчийн үндсэн цэс');
 };
 const specialtyField=value=>field('specialty',t('Specialty','Мэргэшил'),value,120,'list="di-specialties"')+
  '<datalist id="di-specialties">'+specialties.map(s=>'<option value="'+E(s)+'"></option>').join('')+'</datalist>';
 const contact=r=>specialtyField(r.specialty)+field('phone',t('Phone','Утас'),r.phone,40,'type="tel"')+field('email',t('Email','Цахим шуудан'),r.email,254,'type="email"');
 const actions=v=>'<div class="di-actions">'+v+'</div>',back=btn('back',t('Back','Буцах'));
 const post=(route,data)=>c.api(route,'POST',data),find=k=>node.querySelector(k);
 const fail=msg=>{const p=find('.di-error');if(p)p.textContent=msg};
 let busy=false,handle,save;
 function show(content,click,form,protect=false){
  const focus=node.contains(document.activeElement);
  node.toggleAttribute('data-invite-busy',protect);
  node.innerHTML=content;handle=click;save=form;
  if(focus){
   const heading=find('h2');
   if(heading){heading.tabIndex=-1;heading.focus()}
  }
 }
 async function work(fn){
  if(busy)return;
  const protectedView=node.hasAttribute('data-invite-busy');
  const fields=Array.from(node.querySelectorAll('button:enabled,input:enabled,select:enabled'));
  busy=true;node.setAttribute('aria-busy','true');node.setAttribute('data-invite-busy','');
  fields.forEach(el=>el.disabled=true);fail('');
  try{await fn()}catch(e){
   if(node.isConnected)fail(e.status===404?t('Check the code and clinic.','Код болон эмнэлгээ шалгана уу.'):
    e.status===409&&mode==='join'?t('Invitation unavailable or expired. Ask the administrator for a new code.','Урилга хүчингүй эсвэл хугацаа дууссан. Админаас шинэ код авна уу.'):e.message);
  }
  finally{fields.forEach(el=>el.disabled=false);busy=false;node.removeAttribute('aria-busy');if(!protectedView&&fields.some(el=>node.contains(el)))node.removeAttribute('data-invite-busy')}
 }
 node.onclick=e=>{
  const b=e.target.closest('[data-di]');if(!b||busy)return;
  e.preventDefault();handle?.(b.dataset.di,Number(b.dataset.i));
 };
 node.onsubmit=e=>{e.preventDefault();if(!busy&&save)save(Object.fromEntries(new FormData(e.target)))};
 function changed(){show('',null,null);return c.onChanged()}
 const pendingLink=d=>rows.some(r=>r.doctorId===d.id&&valid(r)==='pending');
 function editSpecialty(d){
  if(!d||c.role!=='admin'||!c.commit||pendingLink(d))return;
  show('<form class="di-card di-specialty" autocomplete="off">'+intro(t('Edit specialty','Мэргэшил засах'),[d.name,c.branch?.name].filter(Boolean).join(' · '))+
   specialtyField(d.specialty)+
   '<div class="di-options">'+specialties.map((s,i)=>btn('choose',s,i)).join('')+'</div>'+
   '<p class="di-warning" aria-live="polite"></p><p>'+
   t('Choose a specialty or type your own. Other tools stay in Dental studios. Clear the field to restore the standard menu.',
    'Мэргэшил сонгох эсвэл бичнэ үү. Бусад хэрэгсэл Шүдний студид үлдэнэ. Үндсэн цэсийг сэргээхийн тулд талбарыг хоосолно уу.')+
   '</p>'+err+actions(back+submit(t('Save specialty','Мэргэшил хадгалах')))+'</form>',(k,i)=>{
    if(k==='back')return directory();
    if(k==='choose'&&specialties[i]){input.value=specialties[i];preview()}
   },f=>{
    const specialty=f.specialty.trim();
    if(specialty===(d.specialty||''))return directory();
    work(async()=>{await c.commit('doctors',[{id:d.id,specialty}])});
   },true);
  const input=find('[name=specialty]');
  function preview(){
   find('.di-warning').textContent=t('Bottom menu · ','Доод цэс · ')+shortcutLabel(input.value);
   node.querySelectorAll('[data-di=choose]').forEach(b=>b.setAttribute('aria-pressed',String(key(input.value.trim())===key(specialties[b.dataset.i]))));
  }
  input.oninput=preview;preview();
 }
 function directory(){
  const docs=c.clinic.doctors||[],countsById=counts(c.clinic,c.now||new Date());
  const pending=rows.filter(r=>valid(r)==='pending').length;
  const reserved=new Set(rows.filter(r=>['pending','approved'].includes(valid(r))).map(r=>key(r.user)));
  function row(r,i){
   const status=valid(r),who=r.name+' · '+r.user;
   const replaced=status!=='pending'&&reserved.has(key(r.user));
   return '<article class="di-request">'+desc(r)+'<small>'+E((r.mode==='code'?t('Private code','Нууц код'):t('Inbox','Урилгын хайрцаг'))+' · '+
    (status==='pending'?t('Expires ','Дуусах ')+date(r.expires):date(r.created)))+'</small><span class="di-pill">'+E(labels[status])+'</span>'+
    (status==='approved'||replaced?'':status==='pending'?btn('cancel',t('Cancel','Цуцлах'),i,'',who):btn('again',t('Invite again','Дахин урих'),i,'',who))+'</article>';
  }
  show('<header class="di-bar"><div>'+intro(t('Doctors','Эмч нар')+' · '+docs.length,c.branch?.name)+'</div>'+
   btn('invite',t('+ Invite doctor','+ Эмч урих'),'','main')+'</header>'+demo+
   '<input class="di-search" type="search" aria-label="'+t('Find doctor','Эмч хайх')+'" placeholder="'+t('Name, specialty, room or phone','Нэр, мэргэшил, өрөө, утас')+'">'+
   '<div class="di-list"></div><section class="di-card">'+intro(t('Invitations','Урилга')+' · '+pending+' '+t('pending','хүлээгдэж буй'))+err+
   (rows.map(row).join('')||'<p>'+t('New invitations appear here.','Шинэ урилгууд энд харагдана.')+'</p>')+'</section>',(k,i)=>{
    if(k==='book')c.openBookings(docs[i].id);
    if(k==='specialty')editSpecialty(docs[i]);
    if(k==='invite')invite({});
    if(k==='again')invite(rows[i]);
    if(k==='cancel')cancel(rows[i]);
   });
  const q=find('.di-search'),list=find('.di-list');
  q.oninput=()=>{list.innerHTML=docs.map((d,i)=>{
   if(!key([d.name,d.specialty,d.room,d.phone,d.email].join(' ')).includes(key(q.value.trim())))return '';
   const n=countsById.get(d.id)||{today:0,later:0};
   const initials=d.name.replace(/^Dr[.]?\s+/i,'').split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
   return '<article class="di-card di-doctor"><header><span aria-hidden="true" class="di-initial">'+E(initials)+'</span><div class="di-person"><b>'+E(d.name)+'</b><small>'+
    E([d.specialty,d.room].filter(Boolean).join(' · ')||t('Doctor','Эмч'))+'</small></div></header><p>'+E([d.phone,d.email].filter(Boolean).join(' · ')||t('No contact details','Холбоо барих мэдээлэлгүй'))+'</p>'+
    '<footer><small>'+t('Today','Өнөөдөр')+' <b>'+n.today+'</b> · '+t('Later','Дараа')+' <b>'+n.later+'</b></small>'+
    btn('book',t('Bookings →','Цагууд →'),i,'',d.name)+'</footer>'+
    (c.commit&&!pendingLink(d)?'<div class="di-shortcut"><small>'+E(shortcutLabel(d.specialty))+'</small>'+
     btn('specialty',t('Edit specialty','Мэргэшил засах'),i,'',d.name)+'</div>':'')+'</article>';
  }).join('')||'<p>'+t('No doctors found.','Эмч олдсонгүй.')+'</p>'};q.oninput();
 }
 function cancel(r){
  show('<div class="di-card">'+intro(t('Cancel this invitation?','Энэ урилгыг цуцлах уу?'))+desc(r)+err+
   actions(back+btn('cancel',t('Cancel invitation','Урилга цуцлах'),'','danger'))+'</div>',k=>{
    if(k==='back')return directory();
    work(async()=>{await post('doctor-requests/cancel',{id:r.id});if(node.isConnected)await changed()});
   },null,true);
 }

 function invite(prev){
  const old=accounts.some(a=>key(a.user)===key(prev.user));
  const roster=unlinked(c,rows),linked=roster.find(d=>d.id===prev.doctorId);
  show('<form class="di-card" autocomplete="off">'+intro(t('Invite doctor','Эмч урих'),c.branch?.name)+demo+
   '<label>'+t('Booking profile','Цаг захиалгын бүртгэл')+'<select name="doctorId"><option value="">'+t('Create a new profile','Шинэ бүртгэл үүсгэх')+'</option>'+
   roster.map(d=>'<option value="'+E(d.id)+'"'+(d===linked?' selected':'')+'>'+E([d.name,d.room,d.specialty].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label>'+
   '<p class="di-warning" data-linked hidden>'+t('This doctor will have access to the selected profile’s bookings after accepting. Verify their identity before sharing the invitation.','Урилгыг зөвшөөрсний дараа эмч сонгосон бүртгэлийн захиалгыг харах эрхтэй болно. Урилгыг дамжуулахын өмнө эмчийн мэдээллийг нягтална уу.')+'</p>'+
   '<div class="di-grid"><label>'+t('Delivery','Урилга хүргэх')+'<select name="mode"><option value="code">'+t('New login · private code','Шинэ эрх · нууц код')+'</option>'+
   (accounts.length?'<option value="inbox"'+(old?' selected':'')+'>'+t('Existing login · inbox','Бүртгэлтэй · урилгын хайрцаг')+'</option>':'')+'</select></label>'+
   field('login',t('New username','Шинэ нэвтрэх нэр'),old?'':prev.user,64,'minlength="2" required')+
   '<label>'+t('Doctor account','Эмчийн бүртгэл')+'<select name="existing" required><option value="">—</option>'+
   accounts.map(a=>'<option value="'+E(a.user)+'"'+(key(a.user)===key(prev.user)?' selected':'')+'>'+E(a.user)+'</option>').join('')+'</select></label>'+
   field('name',t('Full name','Овог нэр'),prev.name,120,'required')+field('room',t('Room','Өрөө'),prev.room,80)+contact(prev)+'</div><p>'+
   t('Invitations expire in 72 hours. Doctors appear in the booking list after accepting.','Урилга 72 цагийн дараа хүчингүй болно. Эмч урилгыг зөвшөөрсний дараа цаг захиалгад харагдана.')+'</p>'+
   err+actions(back+submit(t('Create invitation','Урилга үүсгэх')))+'</form>',directory,f=>{
    const user=(f.mode==='code'?f.login:f.existing).trim();
    if(f.mode==='code'&&(c.accounts||[]).some(a=>key(a.user)===key(user)))return fail(t('Choose a new username or an existing doctor login.','Шинэ нэр эсвэл эмчийн бүртгэлийг сонгоно уу.'));
    work(async()=>{
     const doctor=roster.find(d=>String(d.id)===f.doctorId);
     const payload={user,name:f.name.trim(),specialty:f.specialty,phone:f.phone,email:f.email,room:f.room};
     if(doctor)Object.assign(payload,{doctorId:doctor.id,name:doctor.name,room:doctor.room||''});
     const result=await post('doctor-requests',payload);
     if(node.isConnected)created(result);
    });
   },true);
  const mode=find('[name=mode]');
  mode.onchange=()=>{
   for(const k of ['login','existing']){
    const el=find('[name='+k+']');
    el.disabled=el.parentElement.hidden=(k==='login')!==(mode.value==='code');
   }
  };mode.onchange();
  const profile=find('[name=doctorId]'),keys=['name','room','specialty','phone','email'];
  let draft=prev.doctorId?{}:prev,wasLinked=!!prev.doctorId;
  profile.onchange=()=>{
   const doctor=roster.find(d=>String(d.id)===profile.value);
   if(!wasLinked)draft=Object.fromEntries(keys.map(k=>[k,find('[name='+k+']').value]));
   for(const k of keys){
    const input=find('[name='+k+']');
    input.value=(doctor||draft)[k]||'';
    input.readOnly=!!doctor&&['name','room'].includes(k);
   }
   find('[data-linked]').hidden=!doctor;wasLinked=!!doctor;
  };profile.onchange();
 }
 function created(result){
  const r=result.request,byCode=!!result.code;
  show('<div class="di-card">'+intro(byCode?t('Invitation ready','Урилга бэлэн'):t('Delivered to doctor inbox','Эмчийн урилгын хайрцагт илгээлээ'),
    t('Expires ','Дуусах ')+date(r.expires))+desc(r)+(byCode?
    '<p>'+t('Share this one-time code privately with the doctor. On this clinic’s sign-in screen, choose Join with code. Once closed, cancel and reissue to get a new code.','Кодыг зөвхөн эмчид дамжуулна уу. Эмч энэ эмнэлгийн нэвтрэх дэлгэцээс кодоор нэгдэнэ. Хаасны дараа шинэ код авахын тулд урилгыг цуцалж дахин үүсгэнэ үү.')+'</p>'+
    '<label>'+t('One-time code','Нэг удаагийн код')+'<input class="di-code" readonly autocomplete="off" spellcheck="false"></label>':'<p>'+t('The doctor can sign in and review the invitation.','Эмч өөрийн эрхээр нэвтрээд урилгаа хянана.')+'</p>')+
    '<p role="status"></p>'+actions((byCode?btn('copy',t('Copy code','Код хуулах')):'')+btn('done',t('Done','Дуусгах'),'','main'))+'</div>',async k=>{
     if(k==='done')return changed();
     const input=find('.di-code'),reply=find('[role=status]');
     try{await navigator.clipboard.writeText(input.value);reply.textContent=t('Copied. Share privately.','Хууллаа. Зөвхөн эмчид дамжуулна уу.')}
     catch{input.focus();input.select();reply.textContent=t('Press Ctrl+C or use Copy.','Ctrl+C дарж хуулна уу.')}
    },null,true);
  if(byCode){find('.di-code').value=result.code;delete result.code}
 }
 function join(){
  show('<form class="di-card" autocomplete="off">'+intro(t('Join with code','Кодоор нэгдэх'),t('Use the invitation from your clinic administrator.','Эмнэлгийн админаас авсан урилгын кодыг оруулна уу.'))+demo+
    field('code',t('Private invitation code','Урилгын нууц код'),'',128,'required spellcheck="false" autocapitalize="off"')+err+
    actions(btn('close',t('Sign in','Нэвтрэх')),submit(t('Review invitation','Урилга харах')))+'</form>',
    ()=>c.onClose(),({code})=>work(async()=>{
      const result=await post('doctor-invitation/preview',{code:code.trim()});
      if(node.isConnected)review(result.request,code.trim());
    }),true);
 }
 function review(r,code){
  const publicJoin=mode==='join';
  function respond(decision,f){
   if(decision==='approved'&&publicJoin&&f.password!==f.confirmation)return fail(t('Passwords do not match.','Нууц үг таарахгүй байна.'));
   const data=publicJoin?{code,decision}:{id:r.id,decision};
   if(decision==='approved'){
    data.profile={specialty:f.specialty,email:f.email,phone:f.phone};
    if(publicJoin)data.password=f.password;
   }
   work(async()=>{
    const result=await post(publicJoin?'doctor-invitation/respond':'doctor-requests/respond',data);
    if(!node.isConnected)return;
    if(!publicJoin)return changed();
    show('<div class="di-card">'+intro(labels[result.status],result.status==='approved'?
     t('Sign in with your username and new password to view your bookings.','Нэвтрэх нэр болон шинэ нууц үгээ ашиглаж захиалсан цагуудаа харна уу.'):
     t('This invitation is now closed.','Урилга хаагдлаа.'))+actions(btn('login',t('Sign in','Нэвтрэх'),'','main'))+'</div>',
     ()=>c.onClose(result.status==='approved'?r.user:undefined));
   });
  }
  show('<form class="di-card" autocomplete="off">'+intro(t('Review your invitation','Урилгаа хянах'),t('Expires ','Дуусах ')+date(r.expires))+
   desc(r)+demo+'<div class="di-grid">'+contact(r)+(publicJoin?
   field('password',t('Password · 12+ characters','Нууц үг · 12+ тэмдэгт'),'',256,'type="password" autocomplete="new-password" minlength="12" required')+
   field('confirmation',t('Confirm password','Нууц үг давтах'),'',256,'type="password" autocomplete="new-password" minlength="12" required'):'')+'</div>'+
   '<p>'+t('Accept to join this branch and share the details above with your clinic.','Зөвшөөрвөл энэ салбарт нэгдэж дээрх мэдээллээ эмнэлэгтэйгээ хуваалцана.')+'</p>'+err+
   actions(back+btn('decline',t('Decline','Татгалзах'),'','danger')+submit(t('Accept invitation','Зөвшөөрөх')))+'</form>',k=>{
    if(k==='back')return publicJoin?join():inbox();
    if(global.confirm(t('Decline this invitation?','Энэ урилгаас татгалзах уу?')))respond('declined');
   },f=>respond('approved',f),true);
 }
 function inbox(){
  const pending=rows.filter(r=>valid(r)==='pending');
  show('<section class="di-card">'+intro(t('Doctor invitations','Эмчийн урилга'))+(pending.map((r,i)=>
    '<article class="di-request">'+desc(r)+btn('review',t('Review','Хянах'),i,'main',r.name)+'</article>').join('')||
    '<p>'+t('No pending invitations. Ask your clinic administrator to invite this username.','Хүлээгдэж буй урилга алга. Эмнэлгийн админаас энэ нэрээр урилга хүснэ үү.')+'</p>')+
    actions(btn('close',t('Back','Буцах')))+'</section>',(k,i)=>k==='review'?review(pending[i]):c.onClose());
 }
 if(mode==='admin')c.startInvite?invite({}):directory();
 else if(mode==='join')join();
 else inbox();
}
const api=Object.freeze({render:(h,c)=>mount(h,c,'admin'),join:(h,c)=>mount(h,c,'join'),inbox:(h,c)=>mount(h,c,'inbox')});
if(typeof module!=='undefined'&&module.exports)module.exports={...api,counts,requests,available,unlinked,valid};
else global.OyudentDoctors=api;
})(globalThis);
