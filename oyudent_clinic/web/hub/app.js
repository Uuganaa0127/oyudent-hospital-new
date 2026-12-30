/* The desktop shell owns the station. Credentials live in memory for this page only. */
(() => {
'use strict';
const M=window.OyudentClinic, ops=window.OyudentOps, studios=window.OyudentStudios, studies=window.OyudentStudies;
const query=new URLSearchParams(location.search);
const remote=location.protocol==='https:'||query.has('station')||query.get('chair')==='1';
const link=M.link(location.protocol==='https:'?location.origin:'http://127.0.0.1:8795');
let mn=localStorage.getItem('oyudent.language')==='mn', dark=localStorage.getItem('oyudent.dark')==='yes';
let chosenPhoto=null,rimView='front';
let c,session,meta,rev,raw,section='overview',pid=null,date=M.day(new Date()),tooth=null,filter='',caseName='',tab='timeline',stale=false,busy=false,refreshing=false,epoch=0,lastInput=Date.now();
const root=document.createElement('div');root.id='desk';
document.getElementById('loading').replaceWith(root);
const $=id=>document.getElementById(id);
const T=(en,mng)=>mn?mng:en;
const askUser=message=>window.oyudentConfirm(message,mn);
const E=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const shortDate=v=>new Date(v).toLocaleDateString(mn?'mn-MN':'en-GB',{day:'numeric',month:'short',year:'numeric'});
const money=v=>Number(v).toLocaleString('en-US')+' ₮';
const paths={
 overview:'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
 patients:'M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 7',
 appointments:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16 M8 14h2m4 0h2m-8 3h2',
 studios:'M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5',
 operations:'M3 21h18 M5 17v-5m5 5V8m5 9V3m5 14v-7',
 assistants:'M10 3q0 8-8 9 8 1 8 9 1-8 9-9-8-1-9-9 M19 2v6M16 5h6',
 settings:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h9m4 0h3M13 4v4M8 10v4M14 16v4',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 arrow:'M5 12h14m-6-6 6 6-6 6',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M6 18 18 6',
 refresh:'M20 11a8 8 0 1 0-2 7M20 5v6h-6',classic:'M3 4h18v13H3z M8 21h8 M12 17v4',
 moon:'M20 15A9 9 0 0 1 9 3 9 9 0 1 0 20 15z',time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 tooth:'M12 4C6 0 1 5 4 12c1 3 1 10 4 10s1-8 4-8 1 8 4 8 3-7 4-10C23 5 18 0 12 4z',
 smile:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M7 13q5 8 10 0M9 8v1m6-1v1',
 rim:'M3 6h18M3 15l18-4M3 20h18M12 3v18',
 arch:'M4 20C0-1 24-1 20 20h-4c2-15-10-15-8 0z',
 camera:'M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 logout:'M11 4H4v16h7M9 12h12m-5-5 5 5-5 5'
};
const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[n]+'"/></svg>';
const btn=(a,label,cl='',i='',id='')=>'<button type="button" class="hbtn '+cl+'" data-do="'+a+'" data-id="'+E(id)+'" title="'+E(label)+'">'+(i?icon(i):'')+'<span>'+E(label)+'</span></button>';
const opt=(v,label,val)=>'<option value="'+E(v)+'"'+(String(v)===String(val)?' selected':'')+'>'+E(label)+'</option>';
const input=(n,label,val='',attr='required')=>'<label>'+E(label)+'<input name="'+n+'" value="'+E(val)+'" '+attr+'></label>';
const select=(n,l,options,id='')=>'<label>'+E(l)+'<select '+(id?'id="'+id+'" ':'')+'name="'+n+'" required>'+options+'</select></label>';
const empty=s=>'<p class="empty">'+E(s)+'</p>';
const logo='<div class="logo"><img src="brand.svg" width="38" alt="">Oyudent</div>';
const avatar=p=>'<span class="avatar tone'+p.id%4+'">'+E(p.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase())+'</span>';
const patient=id=>c.patients.find(p=>p.id===+id);
const doctor=id=>c.doctors.find(d=>d.id===id)?.name||id;
const rows=k=>M.table(c,k);
const own=k=>rows(k).filter(r=>r.patient===pid);
const clinical=()=>session.role==='admin'||(session.role==='doctor'&&!!meta.doctorId);
const reception=()=>['admin','reception'].includes(session.role);
const branch=()=>meta.branches.find(b=>b.id===session.branch);
const names=()=>({overview:T('Overview','Өнөөдөр'),patients:T('Patients','Үйлчлүүлэгчид'),appointments:T('Schedule','Цаг захиалга'),studios:T('Dental studios','Шүдний студи'),operations:T('Operations','Үйл ажиллагаа'),assistants:T('Assistant','Туслах'),settings:T('Settings','Тохиргоо')});
const pages=()=>Object.keys(names()).filter(k=>!((k==='studios'&&!clinical())||(k==='patients'&&session.role==='stock')||(['appointments','overview','assistants'].includes(k)&&!(clinical()||reception()))));
function notice(s){
 let n=$('feedback');if(!n){n=document.createElement('div');n.id='feedback';n.setAttribute('role','status');document.body.append(n)}
 clearTimeout(notice.timer);n.textContent=s;notice.timer=setTimeout(()=>n.remove(),4700);
}
function error(e){if(e.status===401&&session){return lock()}if(e.status===409){stale=true;syncLabel()}const dest=Array.from(document.querySelectorAll?.('dialog[open] .warn')||[]).at(-1)||$('signinError');if(dest)dest.textContent=e.message;else notice(e.message)}
function modal(title,content,ok,submit){
 const d=document.createElement('dialog');d.className='hmodal';d.setAttribute('aria-label',title);
 d.innerHTML='<form><div class="hrow"><h2>'+E(title)+'</h2>'+btn('dismiss',T('Close','Хаах'),'square','close')+'</div>'+content+'<div class="warn" role="alert"></div>'+(ok?'<button class="hbtn primary" type="submit">'+E(ok)+'</button>':'')+'</form>';
 d.querySelector('[data-do=dismiss]').onclick=()=>{if(!busy)d.close()};
 d.oncancel=e=>{if(busy)e.preventDefault()};d.onclose=()=>d.remove();
 const form=d.firstChild;
 form.onsubmit=async e=>{e.preventDefault();if(!submit||busy)return;const ok=form.querySelector('[type=submit]');ok.disabled=true;form.querySelector('.warn').textContent='';
  try{await submit(Object.fromEntries(new FormData(form)),form);d.close()}catch(ex){error(ex)}finally{ok.disabled=false}};
 document.body.append(d);d.showModal();return d;
}
function context(){
 const owner=session,branchId=session.branch,chartId=pid,group=caseName;
 const active=()=>!!session&&session===owner&&session.branch===branchId&&pid===chartId&&caseName===group&&clinical();
 const sign=(data,files)=>saveStudy(data,files,active);
 return {sign,active,touch:()=>{lastInput=Date.now()},scope:session,clinic:c,role:session.role,doctorId:meta.doctorId,branch:branch(),branches:meta.branches,mn,now:new Date(),actor:session.user,
 openPatient,openSection:go,ask:showBrief,commit,commitMany,api:link.api,remote,modal,E,T,notice,error,patient:patient(pid),rows};
}
async function saveStudy(data,files,active){
 const check=()=>{
  if(!active()||data.patient!==pid||data.case!==caseName||
    !studies.bind(data.report,files,pid,caseName)||
    data.files.length!==files.length||data.files.some((id,i)=>id!==files[i].id)){
   throw Object.assign(Error(T('Reopen the original chart and case.','Анхны карт болон кейсээ дахин нээнэ үү.')),{status:409});
  }
 };
 check();
 if(busy)throw Object.assign(Error('Wait for the previous save.'),{status:409});
 busy=true;
 try{
  if(remote){
   // Append on the server instead of resubmitting an old snapshot after
   // staff at another station have changed the clinic during this study.
   let receipt;
   try{receipt=await link.api('study','POST',data)}
   catch(e){
    if(e.status===404||e.status===405)throw Object.assign(Error(T('Update the clinic server to 1.0.1 to save studies.','Хэмжилт хадгалахын тулд серверийг 1.0.1 хувилбар руу шинэчилнэ үү.')),{status:e.status});
    throw e;
   }
   check();
   if(!Number.isSafeInteger(receipt?.id)||receipt.id<1)throw Error('Missing receipt.');
   stale=true;
   try{
    const state=await link.api('state');check();
    ingest(state);render();
   }catch(e){
    if(e.status===401)throw e;
    stale=true;syncLabel();
    return {...receipt,refreshNeeded:true};
   }
   return receipt;
  }
  const append=()=>{
   check();
   const latest=M.decode(localStorage.getItem(M.key)),history=M.table(latest,'history');
   const originals=data.files.map(id=>M.table(latest,'files').find(f=>f.id===id));
   if(!studies.bind(data.report,originals,pid,caseName)||originals.some((r,i)=>r.blob!==files[i].blob)){
    throw Object.assign(Error('The source files changed. Open this case again.'),{status:409});
   }
   const match=history.find(r=>r.study?.requestId===data.requestId);
   const row=studies.demoRow(data,session.user,match?.id||M.next(history),session.branch);
   if(match&&(match.patient!==pid||match.case!==caseName||match.author!==session.user||
     JSON.stringify(match.study)!==JSON.stringify(row.study)))throw Object.assign(Error('This review has changed.'),{status:409});
   const next=match?latest:M.apply(latest,{history:[row]},session.role,meta.doctorId);
   const text=M.encode(next);
   if(!match)localStorage.setItem(M.key,text);
   raw=match?localStorage.getItem(M.key):text;c=next;epoch++;stale=false;
   render();
   return {id:row.id,duplicate:!!match};
  };
  return navigator.locks?await navigator.locks.request(M.key,append):append();
 }finally{busy=false}
}
function ingest(s){meta=s;c=s.clinic;rev=s.revision;stale=false;epoch++;if(!patient(pid))pid=null}
function syncLabel(){
 const node=$('sync');if(!node)return;
 node.textContent=stale?T('Refresh required','Шинэчилнэ үү'):remote?T('Synced','Холбогдсон')+' · '+rev:T('Demo · on device','Туршилт · дотоод');
 node.className=stale?'stale':'synced';
}
async function commitMany(changes){
 if(busy||stale)throw Error(T('Record changed. Close this form, refresh and review before saving.','Өгөгдөл өөрчлөгдсөн. Цонхыг хааж шинэчлээд шалгана уу.'));
 const next=M.apply(c,changes,session.role,meta.doctorId), stamp=epoch;
 busy=true;
 try{
  if(remote){
   await link.api('save','POST',{revision:rev,clinic:next});
   if(epoch!==stamp)throw Error('Workspace changed. Sign in again.');
   stale=true;
   let data;
   try{data=await link.api('state')}
   catch(e){
    // A successful write followed by a failed refresh is already saved.
    if(e.status===401)throw e;
    if(epoch===stamp){
     syncLabel();
     notice(T('Saved. Refresh the chart to see the latest records.','Хадгаллаа. Сүүлийн мэдээллийг харахын тулд картаа шинэчилнэ үү.'));
    }
    return;
   }
   if(epoch!==stamp)throw Error('Workspace changed. Sign in again.');
   ingest(data);
  }else{
   const save=()=>{if(raw!==localStorage.getItem(M.key))throw Object.assign(Error('Another window has saved a change. Refresh first.'),{status:409});
    const text=M.encode(next);localStorage.setItem(M.key,text);raw=text;c=next;epoch++};
   if(navigator.locks)await navigator.locks.request(M.key,save);else save();
  }
  render();notice(T('Saved','Хадгаллаа'));
 }catch(e){if(e.status===409||remote&&!e.status){stale=true;syncLabel()}
  if(remote&&!e.status&&epoch===stamp)throw Error(T('Save status unknown. Refresh and check for the change before entering it again.','Хадгалсан эсэх нь тодорхойгүй. Дахин оруулахын өмнө шинэчилж шалгана уу.'));
  throw e}
 finally{busy=false}
}
const commit=(k,rows)=>commitMany({[k]:rows});
function editing(){return !!document.querySelector('dialog[open],input:focus,select:focus,textarea:focus')||!!document.querySelector('#ops form')}
async function refresh(manual=false,id=null){
 if(id&&refreshing){$('branch').value=session.branch;return}
 if(!session||busy||refreshing||(!manual&&editing()))return;
 const stamp=epoch,prev=session.branch;
 refreshing=true;
 try{
  if(id){busy=true;link.use(id)}
  if(!manual&&remote&&!stale&&(await link.api('revision')).revision===rev)return;
  const state=remote?await link.api('state'):null;
  if(epoch!==stamp||busy&&!id)return;
  if(!manual&&editing()){stale=true;return}
  if(remote){ingest(state);if(id)session.branch=id}
  else {const data=localStorage.getItem(M.key);c=M.decode(data);raw=data;stale=false;epoch++}
  if(id){pid=null;chosenPhoto=null;rimView='front';caseName='';tooth=null;filter='';section='overview'}
  render();
 }catch(e){if(id){link.use(prev);if($('branch'))$('branch').value=prev}stale=true;if(manual||e.status===401)error(e)}
 finally{refreshing=false;if(id)busy=false;syncLabel()}
}
function classic(){sessionStorage.setItem('oyudent.classic','yes');location.reload()}
function lock(toClassic=false){
 epoch++;chosenPhoto=null;rimView='front';session=null;c=null;meta=null;pid=null;filter='';caseName='';tooth=null;stale=false;section='overview';
 document.querySelectorAll('dialog,#feedback').forEach(d=>{if(d.open)d.close();d.remove()});root.replaceChildren();
 if(remote)link.logout().catch(()=>{}).finally(()=>toClassic?classic():login());else if(toClassic)classic();else location.reload();
}
function appearance(){document.documentElement.lang=mn?'mn':'en';document.body.dataset.theme=dark?'dark':'light'}
async function login(){
 appearance();
 root.innerHTML='<main class="signin"><div class="panel">'+logo+'<h1>'+T('Clinic workspace','Эмнэлгийн систем')+'</h1><p id="signinError" role="alert">'+T('Connecting…','Холбогдож байна…')+'</p><form id="login"></form><div class="hrow">'+btn('classic',T('All Flutter apps','Бүх апп'),'quiet','classic')+btn('language',mn?'English':'Монгол','quiet')+'</div></div></main>';
 try{
  const {setup}=await link.api('status');if(!$('login'))return;
  $('signinError').textContent=setup?T('Create the administrator on the main computer. Use fictional data only.','Үндсэн компьютерт админ үүсгэнэ. Зөвхөн туршилтын мэдээлэл ашиглана уу.'):T('Sign in with your clinic account. Evaluation only.','Эмнэлгийн эрхээр нэвтэрнэ үү. Туршилтын хувилбар.');
  $('login').innerHTML=input('user',T('Username','Нэвтрэх нэр'),'','required autocomplete="username"')+input('password',T('Password','Нууц үг'),'','type="password" required autocomplete="'+(setup?'new':'current')+'-password"')+'<button class="hbtn primary">'+(setup?T('Set up clinic','Эмнэлэг үүсгэх'):T('Sign in','Нэвтрэх'))+'</button>';
  $('login').onsubmit=async ev=>{
   ev.preventDefault();const form=ev.target,button=form.querySelector('button');button.disabled=true;
   try{
    const actor=await link.login(setup,form.user.value.trim(),form.password.value);form.password.value='';
    const state=await link.api('state');
    if(actor.role==='patient'||(actor.role==='doctor'&&!state.doctorId)){await link.logout();throw Error(T('Open All Flutter apps to use the patient portal or finish doctor approval.','Бүх апп хэсгээс өвчтөний портал эсвэл эмчийн зөвшөөрлийг нээнэ үү.'))}
    session=actor;ingest(state);lastInput=Date.now();render();
   }catch(ex){error(ex)}finally{button.disabled=false}
  };
 }catch(ex){error(ex);$('login').innerHTML=btn('retry',T('Reconnect','Дахин холбогдох'))}
}
function go(k){if(!pages().includes(k))return;section=k;if(k==='patients')pid=null;render()}
function openPatient(id){if(!patient(id))return;chosenPhoto=null;rimView='front';pid=+id;section='patients';filter='';tooth=null;tab='timeline';caseName=own('files').slice(-1)[0]?.case||'Baseline';render()}
function render(){
 if(!session)return;
 appearance();if(!pages().includes(section))section='operations';
 const labels=names(),br=branch();
 root.innerHTML='<aside class="rail">'+logo+'<nav>'+pages().map(k=>btn('nav',labels[k],section===k?'current':'',k,k)).join('')+'</nav><div class="railfoot">'+btn('classic',T('All Flutter apps','Бүх апп'),'','classic')+'<small>HOSPITAL &nbsp; 1.0.1</small></div></aside>'+
 '<div class="surface"><header class="htop"><strong>'+labels[section]+'</strong>'+(session.role!=='stock'?btn('find',T('Find a patient   ⌘ K','Үйлчлүүлэгч хайх   ⌘ K'),'searchbar','search'):'')+
 '<div class="tools">'+(meta.branches.length>1?'<select id="branch" aria-label="Clinic">'+meta.branches.map(b=>opt(b.id,b.name,br.id)).join('')+'</select>':'<b class="branch">'+E(br.name)+'</b>')+
 '<button type="button" id="sync" data-do="refresh"></button>'+btn('language',mn?'EN':'MN','quiet')+btn('dark',T('Appearance','Өнгө'),'square','moon')+(remote?btn('signout',T('Sign out','Гарах'),'square','logout'):'')+'</div></header>'+
 '<main class="content" id="workspace"></main></div>';
 syncLabel();
 if($('branch'))$('branch').onchange=e=>refresh(true,+e.target.value);
 const view=$('workspace');
 if(section==='operations'){view.innerHTML='<div id="ops"></div>';ops.render($('ops'),context())}
 else if(section==='patients'&&pid)view.innerHTML=record(patient(pid));
 else if(section==='patients'){view.innerHTML=directory();wireFilter(view)}
 else if(section==='studios')view.innerHTML=heading(labels.studios,T('Open a study here, or choose Files inside a patient chart.','Студи нээх эсвэл өвчтөний картын файлыг сонгоно уу.'))+studioGrid(false);
 else if(section==='assistants')view.innerHTML=brief();
 else if(section==='settings')view.innerHTML=settings();
 else view.innerHTML=schedule(section==='overview');
}

function heading(title,note,actions=''){
 return '<div class="hrow heading"><div><h1>'+E(title)+'</h1><p>'+E(note)+'</p></div><div class="actions">'+actions+'</div></div>';
}
const addPatient=()=>reception()||clinical()?btn('new',T('Add patient','Бүртгэх'),'','patients'):'';
const booking=()=>reception()?btn('book',T('Book visit','Цаг өгөх'),'primary','plus'):'';
function visitLabel(v){
 const active=v.stage==='arrived'&&(v.startedAt||c.activeVisitIds?.includes(v.id));
 const status=active?'active':v.stage;
 const label={booked:T('Booked','Захиалсан'),arrived:T('Waiting','Хүлээж буй'),active:T('In chair','Үзлэгт'),finished:T('Finished','Дууссан'),cancelled:T('Cancelled','Цуцалсан')}[status];
 return '<span class="pill '+status+'">'+label+'</span>';
}
function visitRow(v,showDay=false){
 const p=patient(v.patient);if(!p)return '';
 const act=v.stage==='booked'&&reception()?btn('arrive',T('Check in','Ирсэн'),'mini','',v.id):v.stage==='arrived'&&clinical()?btn(v.startedAt?'finish':'start',v.startedAt?T('Finish','Дуусгах'):T('Start','Эхлэх'),'mini','',v.id):'';
 const mins=v.startedAt&&v.endedAt?Math.max(0,Math.round((Date.parse(v.endedAt)-Date.parse(v.startedAt))/60000)):v.minutes;
 return '<div class="visit"><time>'+M.clock(new Date(v.start))+'<small>'+(showDay?shortDate(v.start):mins+' '+T('min','мин'))+'</small></time><button class="identity" data-do="patient" data-id="'+p.id+'">'+avatar(p)+'<span><strong>'+E(p.name)+'</strong><small>'+E(v.service)+'</small></span></button><span class="dentist">'+E(doctor(v.dentist))+'</span>'+visitLabel(v)+'<div class="actions">'+act+(v.stage==='booked'&&reception()?btn('cancel',T('Cancel visit','Цуцлах'),'square','close',v.id):'')+'</div></div>';
}
function schedule(home){
 const day=home?M.day(new Date()):date;
 const events=c.visits.filter(r=>M.day(new Date(r.start))===day).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 const live=events.filter(x=>x.stage!=='cancelled');
 const active=live.filter(x=>x.stage==='arrived'&&(x.startedAt||c.activeVisitIds?.includes(x.id)));
 const waiting=live.filter(x=>x.stage==='arrived'&&!active.includes(x));
 const stats=[[T('Appointments','Цаг захиалга'),live.length,'appointments'],[T('Waiting','Хүлээж буй'),waiting.length,'time'],[T('In treatment','Эмчилгээ'),active.length,'tooth'],[T('Completed','Дууссан'),live.filter(x=>x.stage==='finished').length,'patients']];
 const title=home?T('Today at the clinic','Өнөөдрийн үзлэг'):T('Appointment book','Цаг захиалга');
 const bar=home?btn('nav',T('View calendar','Хуанли'),'quiet','arrow','appointments'):'<input type="date" id="date" value="'+day+'" aria-label="Date">';
 const agenda='<section class="panel agenda"><div class="hrow"><h2>'+T('Schedule','Хуваарь')+'</h2>'+bar+'</div>'+(events.map(v=>visitRow(v)).join('')||empty(T('No visits on this day.','Тухайн өдөр цаг захиалга алга.')))+'</section>';
 const next=waiting[0]||live.find(v=>v.stage==='booked');
 return heading(title,shortDate(day+'T12:00:00')+'  ·  '+branch().name,addPatient()+booking())+
 (home?'<div class="metrics">'+stats.map(([name,n,i],j)=>'<div class="panel"><span class="tile tone'+j+'">'+icon(i)+'</span><div><small>'+name+'</small><strong>'+n+'</strong></div></div>').join('')+'</div>':'')+
 (home?'<div class="split">'+agenda+'<div class="stack">'+(next?'<div class="spot"><div class="hrow"><small>'+T('UP NEXT','ДАРААГИЙН ҮЗЛЭГ')+'</small>'+M.clock(new Date(next.start))+'</div><h2>'+E(patient(next.patient)?.name)+'</h2><p>'+E(next.service)+' · '+E(doctor(next.dentist))+'</p>'+btn('patient',T('Open chart','Карт нээх'),'','arrow',next.patient)+'</div>':'')+
 (clinical()?'<section class="panel"><div class="hrow"><h2>'+T('Studios','Студи')+'</h2>'+btn('nav',T('All','Бүгд'),'quiet','arrow','studios')+'</div>'+studioGrid(false,true)+'</section>':'')+
 '<div class="evaluation">'+T('Evaluation build · Use fictional records only.','Туршилтын хувилбар · Бодит мэдээлэл бүү оруулна уу.')+'</div></div></div>':agenda);
}
function patientRows(){
 return c.patients.filter(p=>M.matches(p,filter)).sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<button class="person" data-do="patient" data-id="'+p.id+'">'+avatar(p)+'<span><strong>'+E(p.name)+'</strong><small>'+M.chart(p.id)+'</small></span><span>'+E(p.phone)+'</span>'+icon('arrow')+'</button>').join('')||empty(T('No matching records','Илэрц алга'));
}
const searchBox=()=>'<input id="lookup" type="search" autocomplete="off" placeholder="'+T('Name, phone or chart number','Нэр, утас, картын дугаар')+'" value="'+E(filter)+'"><div id="people">'+patientRows()+'</div>';
function wireFilter(view){const f=view.querySelector('#lookup');f.oninput=()=>{filter=f.value;view.querySelector('#people').innerHTML=patientRows()}}
function directory(){return heading(T('Patient directory','Үйлчлүүлэгчид'),c.patients.length+' '+T('records','бүртгэл'),addPatient()+booking())+'<section class="panel">'+searchBox()+'</section>'}
function find(){
 if(!pages().includes('patients')||document.querySelector('dialog[open]'))return;
 filter='';const d=modal(T('Find a patient','Үйлчлүүлэгч хайх'),searchBox());
 wireFilter(d);d.querySelector('#lookup').focus();
 d.onclick=e=>{const b=e.target.closest('[data-do=patient]');if(b){d.close();openPatient(b.dataset.id)}};
}
function chart(){
 const arc=nums=>'<div class="arch">'+nums.map(n=>{
  const shape=n%10>5?'M4 8C4 1 11 3 15 4C20 2 27 2 26 9L24 25Q22 35 18 27L15 19Q13 20 11 27Q8 34 6 25Z':n%10===3?'M7 9L15 2L23 9Q23 18 16 31Q14 34 12 25Z':'M7 5Q15 2 23 5Q21 26 15 31Q9 26 7 5Z';
  const marked=own('entries').some(r=>r.tooth===n)||own('history').some(r=>r.tooth===n);
  return '<button data-do="tooth" data-id="'+n+'" aria-pressed="'+(tooth===n)+'" class="'+(marked?'marked':'')+'"><svg viewBox="0 0 30 34" aria-hidden="true"><path d="'+shape+'"/></svg>'+n+'</button>';
 }).join('')+'</div>';
 return '<section class="panel teeth"><div class="hrow"><h2>'+T('Tooth chart','Шүдний зураг')+'</h2><b>'+(tooth?'FDI '+tooth:T('Select a tooth','Шүд сонгох'))+'</b></div><div class="arches">'+arc([18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28])+arc([48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38])+'</div><div class="actions">'+btn('note',T('Clinical note','Тэмдэглэл'),'','plus')+(tooth?btn('entry',T('Record service','Үйлчилгээ'),'primary','tooth')+btn('plan',T('Draft plan','Төлөвлөх')):'')+'</div></section>';
}
const canBill=()=>['admin','billing'].includes(session.role);
function item(title,detail,action=''){return '<div class="item"><div><strong>'+E(title)+'</strong><small>'+E(detail)+'</small></div><div class="actions">'+action+'</div></div>'}
function timeline(){
 const cards=[...own('entries'),...own('history')].filter(r=>!tooth||r.tooth===tooth).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 return chart()+'<div class="panel"><h2>'+T('Clinical timeline','Эмчилгээний түүх')+(tooth?' · '+tooth:'')+'</h2>'+
 (cards.map(r=>item((r.tooth?'#'+r.tooth+' · ':'')+(r.service||r.category),[shortDate(r.date),r.author||doctor(r.dentist),r.note||r.text].filter(Boolean).join(' · '),studies.valid(r.study?.report)?btn('study',T('Details','Дэлгэрэнгүй'),'mini','',r.id):'')).join('')||empty(T('No notes or treatments yet.','Тэмдэглэл, эмчилгээ алга.')))+'</div>';
}
function finance(){
 let html='<section class="panel"><h2>'+T('Care plans','Эмчилгээний төлөвлөгөө')+'</h2>';
 html+=own('plans').map(r=>item(r.title+' · '+money(r.amount),r.status+' · '+r.lines.map(l=>'#'+l.tooth+' '+l.service).join(', '),r.status==='draft'&&clinical()?btn('review',T('Review','Хянах'),'','',r.id):r.amount&&canBill()&&r.status==='approved'&&!rows('invoices').some(i=>i.plan===r.id)?btn('invoice',T('Invoice','Нэхэмжлэх'),'','',r.id):'')).join('')||empty(T('Select a tooth in the chart to draft a plan.','Картын шүд сонгож төлөвлөгөө үүсгэнэ үү.'));
 if(canBill())html+='<h2>'+T('Invoices & payments','Нэхэмжлэх, төлбөр')+'</h2>'+own('invoices').map(r=>{
  const due=balance(r);return item(r.description+' · '+money(r.amount),T('Remaining ','Үлдэгдэл ')+money(due),due>0?btn('pay',T('Record payment','Төлбөр бүртгэх'),'','',r.id):'');
 }).join('')+own('payments').map(r=>item(money(r.amount)+' · '+r.method,shortDate(r.date)+' · '+r.actor)).join('');
 return html+'</section>';
}
function balance(r){return r.amount-own('payments').filter(p=>p.invoice===r.id).reduce((a,p)=>a+p.amount,0)}
function record(p){
 const tabs={};
 if(clinical())tabs.timeline=T('Chart & notes','Үзлэг, түүх');
 if(reception()||clinical())tabs.visits=T('Visits','Цаг захиалга');
 if(clinical())tabs.files=T('Files & studios','Файл, студи');
 if(clinical()||canBill())tabs.plans=T('Care & billing','Төлөвлөгөө');
 if(!(tab in tabs))tab=Object.keys(tabs)[0];
 const active=own('visits').filter(v=>v.stage==='arrived');
 const appointmentList=own('visits').sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).map(v=>visitRow(v,true)).join('');
 return btn('nav',T('‹  Patient directory','‹  Үйлчлүүлэгчид'),'quiet','','patients')+heading(p.name,[M.chart(p.id),p.phone,p.birthDate?.slice(0,10),p.gender].filter(Boolean).join(' · '),(clinical()||reception()?btn('edit',T('Edit profile','Засах')):'')+booking())+
 (clinical()&&p.allergies?'<div class="alert">'+T('Allergies','Харшил')+' · '+E(p.allergies)+'</div>':'')+
 (clinical()&&p.medicalNotes?'<p>'+E(p.medicalNotes)+'</p>':'')+
 '<div class="tabs">'+Object.keys(tabs).map(k=>btn('tab',tabs[k],tab===k?'selected':'quiet','',k)).join('')+'</div><div class="stack">'+
 (tab==='visits'?'<section class="panel">'+(appointmentList||empty(T('No visits','Үзлэг алга')))+'</section>':tab==='files'?filePanel():tab==='plans'?finance():tab==='timeline'?(active.length?'<div class="panel">'+active.map(v=>visitRow(v,true)).join('')+'</div>':'')+timeline():btn('nav',T('Lab queue','Лаборатори'),'primary','operations','operations'))+'</div>';
}
function studioGrid(fromCase,small=false){
 const opts=studios.list(mn).filter(([id])=>!fromCase||id!=='jaw');
 return '<div class="studioGrid '+(small?'compact':'')+'">'+opts.slice(0,small?4:opts.length).map(([id,name,i,desc],j)=>'<button class="studio" data-do="'+(fromCase?'caseStudio':'studio')+'" data-id="'+id+'"><span class="tile tone'+j%4+'">'+icon(i)+'</span><span><strong>'+E(name)+'</strong>'+(small?'':'<small>'+E(desc)+'</small>')+'</span>'+icon('arrow')+'</button>').join('')+'</div>';
}
function filePanel(){
 const files=own('files'),cases=Array.from(new Set([caseName,...files.map(f=>f.case)])),cur=files.filter(f=>f.case===caseName);
 const photos=cur.filter(f=>f.kind==='photo');
 if(!photos.some(f=>f.id===chosenPhoto))chosenPhoto=photos.at(-1)?.id||null;
 const picker=photos.length?'<div class="photoChoice">'+
  select('photo',T('Photograph','Гэрэл зураг'),photos.map(p=>opt(p.id,'#'+p.id+' · '+p.name,chosenPhoto)).join(''),'photo')+
  select('rimView',T('Rim photo view','Хоршилтын зураг'),['front','left','right'].map((v,i)=>opt(v,T(['Front','Left profile','Right profile'][i],['Урд','Зүүн хажуу','Баруун хажуу'][i]),rimView)).join(''),'rimView')+
  btn('currentPhoto',T('Check photo','Зураг шалгах'),'','camera')+'</div>':'';

 return '<section class="panel"><div class="hrow"><h2>'+T('Case files','Кейсийн файл')+'</h2><div class="actions"><select id="case" aria-label="Case">'+cases.map(n=>opt(n,n,caseName)).join('')+'</select>'+btn('file',T('Attach','Файл нэмэх'),'','plus')+(remote?btn('phone',T('Phone','Утас'),'primary','camera'):'')+'</div></div>'+
 (cur.map(r=>item(r.name,r.kind+' · '+shortDate(r.date)+' · '+(r.size/1048576).toFixed(2)+' MB',r.kind==='photo'?btn('preview',T('View','Үзэх'),'mini','',r.id):'')).join('')||empty(T('Attach a photo, CBCT or scan before opening a case.','Кейс нээхийн өмнө зураг эсвэл скан нэмнэ үү.')))+'</section>'+
 studies.list(context(),caseName)+
 '<section class="panel"><div class="hrow"><h2>'+T('Use this case in','Кейс нээх')+'</h2></div>'+picker+
 '<p class="studyHelp">'+T('For a signed measurement, open an attached photo or STL and select Review for chart in the studio. Smile AI always uses a frontal view.','Зураг эсвэл STL нээж, студи дотор «Картанд оруулахын өмнө шалгах» товчийг дарна уу. Инээмсэглэл AI-д урдаас авсан зураг ашиглана.')+'</p>'+
 studioGrid(true)+'</section>';
}


function register(p=M.patient(M.next(c.patients),'','')){
 const edit=!!patient(p.id);
 modal(edit?T('Edit profile','Мэдээлэл засах'):T('Register patient','Үйлчлүүлэгч бүртгэх'),
 input('name',T('Full name','Овог нэр'),p.name,'required maxlength="150"')+input('phone',T('Phone','Утас'),p.phone,'required type="tel" maxlength="30"')+
 (clinical()?'<div class="pair">'+input('birthDate',T('Birth date','Төрсөн огноо'),p.birthDate?.slice(0,10),'type="date" max="'+M.day(new Date())+'"')+input('gender',T('Gender','Хүйс'),p.gender,'maxlength="60"')+'</div>'+input('allergies',T('Allergies','Харшил'),p.allergies,'maxlength="400"')+input('medicalNotes',T('Medical notes','Өвчний түүх'),p.medicalNotes,'maxlength="1500"')+input('address',T('Address','Хаяг'),p.address,'')+input('emergency',T('Emergency contact','Яаралтай үед холбогдох'),p.emergency,''):''),
 T('Save profile','Хадгалах'),async f=>{
  f.phone=f.phone.trim();f.name=f.name.trim();
  const phone=f.phone.replace(/[\s()+-]/g,'');if(!f.name||!/^\d{6,15}$/.test(phone))throw Error(T('Check the name and phone.','Нэр, утас шалгана уу.'));
  if(!f.birthDate)f.birthDate=null;
  if(c.patients.some(x=>x.id!==p.id&&phone===x.phone.replace(/\D/g,''))&&!await askUser(T('Another chart uses that number. Continue?','Дугаар давхцаж байна. Үргэлжлүүлэх үү?')))return;
  await commit('patients',[{...p,...f}]);openPatient(p.id);
 });
}
function dentists(){
 return select('dentist',T('Dentist','Эмч'),c.doctors.filter(d=>session.role!=='doctor'||meta.doctorId===d.id).map(d=>opt(d.id,d.name,meta.doctorId)).join(''));
}
const service=()=>select('service',T('Service','Үйлчилгээ'),c.catalog.map(x=>opt(x.id,x.name+' · '+money(x.price))).join(''));
function book(){
 if(!c.patients.length)return register();
 const d=modal(T('Book a visit','Цаг өгөх'),select('patient',T('Patient','Үйлчлүүлэгч'),(pid?'':opt('',T('Choose a patient','Үйлчлүүлэгч сонгох'),''))+c.patients.map(p=>opt(p.id,p.name+' · '+M.chart(p.id),pid)).join(''))+
 dentists()+service()+'<div class="pair">'+input('start',T('Start','Эхлэх'),(section==='appointments'?date:M.day(new Date()))+'T09:00','required type="datetime-local"')+
 select('duration',T('Duration','Хугацаа'),[15,30,45,60,90,120].map(n=>opt(n,n+' '+T('minutes','минут'),c.catalog[0].minutes)).join(''))+'</div>',
 T('Confirm booking','Захиалга хадгалах'),async f=>{
  const v=M.visit(M.next(c.visits),+f.patient,f.dentist,c.catalog.find(r=>r.id===+f.service).name,f.start+':00.000',+f.duration);
  await commit('visits',[v]);date=v.start.slice(0,10);section='appointments';render();
 });
 d.querySelector('[name=service]').onchange=e=>{d.querySelector('[name=duration]').value=c.catalog.find(x=>x.id===+e.target.value).minutes};
}
async function transition(act,id){
 const v=c.visits.find(r=>r.id===+id);
 if(!v||!await askUser(T('Confirm','Батлах')+' · '+patient(v.patient).name+' · '+v.service+' · '+({arrive:T('Check in','Ирсэн'),cancel:T('Cancel visit','Цуцлах'),start:T('Start visit','Эхлэх'),finish:T('Finish visit','Дуусгах')})[act]+'?'))return;
 const at=new Date().toISOString(),edit={arrive:{stage:'arrived',checkedInAt:at},cancel:{stage:'cancelled'},start:{startedAt:at},finish:{endedAt:at,stage:'finished'}}[act];
 await commit('visits',[{...v,...edit}]);if(act==='start')openPatient(v.patient);
}
function note(){
 const p=patient(pid);
 modal(p.name+(tooth?' · '+tooth:''),select('category',T('Note type','Төрөл'),['Clinical note','Assessment','Follow-up','Correction'].map(s=>opt(s,s)).join(''))+
 '<label>'+T('Clinical note','Тэмдэглэл')+'<textarea required name="text" rows="6" maxlength="5000"></textarea></label><p>'+T('Review before signing. Saved notes are locked.','Шалгаж батална уу. Хадгалсны дараа өөрчлөх боломжгүй.')+'</p>',
 T('Sign and save','Баталж хадгалах'),async f=>{
  if(!f.text.trim())throw Error('Enter a note.');
  const stamp=new Date().toISOString();await commit('history',[{...f,id:M.next(rows('history')),patient:p.id,tooth,author:session.user,date:stamp,createdAt:stamp}]);
 });
}
function treatment(plan){
 const p=patient(pid),t=tooth;
 const dialog=modal((plan?T('New draft','Шинэ төлөвлөгөө'):T('Record treatment','Эмчилгээ бүртгэх'))+' · '+t,
 '<b>'+E(p.name)+'</b>'+dentists()+service()+input('note',T('Note','Тэмдэглэл'),'','maxlength="800"'),T('Review & save','Шалгаж хадгалах'),async f=>{
  const svc=c.catalog.find(x=>x.id===+f.service), at=new Date().toISOString(), common={dentist:f.dentist,patient:p.id,date:at},line={tooth:t,serviceId:svc.id,service:svc.name};
  if(plan){
   await commit('plans',[{...common,id:M.next(rows('plans')),title:svc.name+' · '+t,status:'draft',lines:[{...line,phase:1,amount:svc.price}],amount:svc.price,history:[{actor:session.user,date:at,event:'Draft created',amount:svc.price,note:f.note}]}]);tab='plans';render();
  }else{
   const v=own('visits').find(x=>x.dentist===f.dentist&&x.stage==='arrived'&&x.startedAt);
   const changes={entries:[{...common,...line,visitId:v?.id??null,note:f.note,price:svc.price,id:M.next(c.entries),material:'',lot:''}]};
   if(v)changes.visits=[{...v,examined:[...new Set([...v.examined,t])]}];
   await commitMany(changes);
  }
 });
 const active=own('visits').find(v=>v.stage==='arrived'&&v.startedAt);
 if(active)dialog.querySelector('[name=dentist]').value=active.dentist;
}
function bill(action,id){
 const pay=action==='pay', r=own(pay?'invoices':'plans').find(x=>x.id===+id);
 if(!r)return;
 const heading=E(r.title||r.description)+' · '+money(pay?balance(r):r.amount);
 const detail='<b>'+heading+'</b><p>'+E(r.lines.map(x=>'#'+x.tooth+' '+x.service).join(' · '))+'</p>';
 if(action==='review')return modal(T('Review care plan','Төлөвлөгөө хянах'),detail+select('status',T('Decision','Шийдвэр'),opt('','—','')+opt('approved',T('Approve','Зөвшөөрөх'))+opt('declined',T('Decline','Татгалзах')))+input('note',T('Note','Тэмдэглэл'),'',''),T('Confirm','Батлах'),async f=>{
  const event={event:f.status==='approved'?'Approved':'Declined',date:new Date().toISOString(),actor:session.user,note:f.note,amount:r.amount};
  await commit('plans',[{...r,status:f.status,history:[...r.history,event]}]);
 });
 const person={dentist:r.dentist,patient:pid,actor:session.user};
 if(pay)return modal(T('Record payment','Төлбөр бүртгэх'),detail+input('amount','MNT',balance(r),'required type="number" min="1" step="1" max="'+balance(r)+'"')+select('method',T('Method','Хэлбэр'),['Cash','Card','Bank transfer','Other'].map(s=>opt(s,s)).join(''))+input('reference',T('Receipt reference','Баримтын дугаар'),'',''),T('Post payment','Төлбөр хадгалах'),async f=>{
  await commit('payments',[{...person,...f,amount:+f.amount,id:M.next(rows('payments')),date:new Date().toISOString(),invoice:r.id}]);
 });
 modal(T('New invoice','Нэхэмжлэх үүсгэх'),detail+input('due',T('Due date','Төлөх огноо'),M.day(new Date()),'required type="date"'),T('Issue invoice','Үүсгэх'),async f=>{
  await commit('invoices',[{...person,id:M.next(rows('invoices')),date:new Date().toISOString(),plan:r.id,description:r.title,amount:r.amount,due:f.due,lines:r.lines,installments:[{due:f.due,amount:r.amount}]}]);
 });
}
function settings(){
 return heading(T('Workspace settings','Тохиргоо'),session.user+' · '+session.role+' · '+branch().name)+
 '<section class="panel">'+item(T('Hospital 1.0.1 · evaluation','Hospital 1.0.1 · туршилт'),T('Use fictional data only. Imaging tools require independent professional review.','Зөвхөн жишээ өгөгдөл ашиглана уу. Хэмжилтийг мэргэжлийн хүнээр шалгуулна уу.'),btn('refresh',T('Refresh','Шинэчлэх'),'','refresh'))+
 item(T('Original Flutter workspace','Flutter систем'),T('Team access, Тайлан, full calendar, Smile design, gestures and advanced charting. Finish edits before switching.','Ажилтны эрх, тайлан, хуанли, инээмсэглэлийн загвар болон бусад. Солихоос өмнө хадгална уу.'),btn('classic',T('Open','Нээх'),'primary','classic'))+
 item(T('Display','Дэлгэц'),T('Language and appearance','Хэл, өнгө'),btn('language',mn?'English':'Монгол')+btn('dark',T('Switch theme','Өнгө солих'),'','moon'))+
 (remote&&session.role==='admin'?'<h2>'+T('Recent branch activity','Салбарын сүүлийн үйлдлүүд')+'</h2>'+meta.events.slice(0,12).map(e=>item(e.action,e.user+' · '+e.date)).join(''):'')+'</section>';
}
function brief(){
 return heading(T('Clinic assistant','Эмнэлгийн туслах'),T('Live counts for your role and current branch.','Таны эрхэд тохирсон салбарын дүн.'))+
 '<div class="stack"><section class="panel"><div class="hrow"><h2>'+T('Shift handover','Ээлж хүлээлцэх')+'</h2>'+btn('nav',T('Open operations','Үйл ажиллагаа'),'','operations','operations')+'</div>'+
 ops.brief(context()).split('\n').slice(1).map(s=>item(s.split(' ')[0].toUpperCase(),s.slice(s.indexOf(' ')+1).replaceAll('=','  ').replaceAll(', ','    ·    '))).join('')+
 '</section><section class="panel"><h2>'+T('Local AI draft','Дотоод AI ноорог')+'</h2><p>'+T('On request the server sends only appointment totals to its configured local Ollama model. Check the draft before use. No actions run automatically.','Хүсэлтээр зөвхөн цаг захиалгын тоог дотоод Ollama загварт илгээнэ. Нооргийг шалгана уу. Автомат өөрчлөлт хийхгүй.')+'</p>'+
 (remote?btn('draft',T('Draft handover','Ноорог бэлдэх'),'primary','assistants'):empty(T('Available on a configured clinic server.','Тохируулсан сервер шаардлагатай.')))+'<p id="draftOutput" role="status"></p></section></div>';
}
function showBrief(s){modal(T('Department summary','Хэсгийн тайлан'),'<p style="white-space:pre-wrap">'+E(s)+'</p><p>'+T('Review these counts in Operations before making changes.','Үйл ажиллагаа хэсэгт тоог шалгана уу.')+'</p>')}
root.addEventListener('change',e=>{
 if(e.target.id==='date'&&e.target.value){date=e.target.value;render()}
 if(e.target.id==='case'){caseName=e.target.value;chosenPhoto=null;rimView='front';render()}
 if(e.target.id==='photo')chosenPhoto=+e.target.value;
 if(e.target.id==='rimView')rimView=e.target.value;
});
root.onclick=async ev=>{
 const b=ev.target.closest('[data-do]');if(!b||busy||b.closest('#ops'))return;
 const {do:a,id}=b.dataset;
 try{
  if(a==='language'){mn=!mn;localStorage.setItem('oyudent.language',mn?'mn':'en');return session?render():login()}
  if(a==='classic'){if(!session||await askUser(T('Open the Flutter workspace? Complete edits first. Shared workspaces require another sign-in.','Flutter систем нээх үү? Засварыг хадгална уу. Дахин нэвтрэх шаардлагатай.')))lock(true);return}
  if(a==='retry')return login();
  if(!session)return;
  switch(a){
   case 'dark':dark=!dark;localStorage.setItem('oyudent.dark',dark?'yes':'no');appearance();break;
   case 'signout':lock();break;
   case 'nav':go(id);break;
   case 'find':find();break;
   case 'refresh':await refresh(true);break;
   case 'new':register();break;
   case 'edit':register(patient(pid));break;
   case 'patient':openPatient(id);break;
   case 'book':book();break;
   case 'tab':tab=id;render();break;
   case 'tooth':tooth=tooth===+id?null:+id;render();break;
   case 'note':note();break;
   case 'entry':case 'plan':treatment(a==='plan');break;
   case 'review':case 'invoice':case 'pay':bill(a,id);break;
   case 'arrive':case 'start':case 'cancel':case 'finish':await transition(a,id);break;
   case 'study':if(clinical())studies.inspect(context(),+id);break;
   case 'currentPhoto':if(clinical()&&chosenPhoto)await studios.action(context(),'preview',chosenPhoto,caseName);break;
   case 'file':case 'preview':case 'phone':case 'studio':case 'caseStudio':
    if(clinical())await studios.action(context(),a,id,caseName,name=>{caseName=name;chosenPhoto=null;rimView='front';render()});break;
   case 'draft':{
    const out=$('draftOutput');out.textContent=T('Preparing…','Бэлдэж байна…');b.disabled=true;
    try{const r=await link.api('briefing'+(mn?'/mn':''));out.textContent=r.draft}catch(e){out.textContent=e.message;if(e.status===401)lock()}finally{b.disabled=false}
    break;
   }
  }
 }catch(e){error(e)}
};
window.addEventListener('keydown',e=>{if(session&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();find()}});
for(const type of ['pointerdown','keydown','wheel'])window.addEventListener(type,()=>{lastInput=Date.now()},{passive:true,capture:true});
function checkIdle(){if(remote&&session&&Date.now()-lastInput>=15*60000){lock();return true}return false}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkIdle()});
setInterval(()=>{if(!checkIdle()&&remote&&!document.hidden)refresh()},10000);
window.addEventListener('storage',e=>{if(!remote&&e.key===M.key){stale=true;syncLabel();if(!editing())refresh(true)}});
if(remote)login();
else try{
 raw=localStorage.getItem(M.key);
 if(raw==null){raw=M.encode(M.seed(true));localStorage.setItem(M.key,raw)}
 c=M.decode(raw);session={user:'Local demo',role:'admin',branch:1};meta={doctorId:null,branches:[{id:1,name:T('Main clinic','Үндсэн салбар')}]};render();
}catch(e){root.innerHTML='<div class="panel">'+E(e.message)+btn('classic','Open Flutter workspace')+'</div>'}
})();
