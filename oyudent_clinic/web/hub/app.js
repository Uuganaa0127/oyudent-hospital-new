/* The desktop shell owns the station. Credentials live in memory for this page only. */
(() => {
'use strict';
const M=window.OyudentClinic, ops=window.OyudentOps, studios=window.OyudentStudios, studies=window.OyudentStudies;
const query=new URLSearchParams(location.search);
const remote=location.protocol==='https:'||query.has('station')||query.get('chair')==='1';
const tour=query.get('station')==='tour'&&location.hostname==='127.0.0.1'&&location.protocol==='http:'&&typeof window.oyudentTour==='string';
const link=M.link(tour||location.protocol==='https:'?location.origin:'http://127.0.0.1:8795');
let mn=localStorage.getItem('oyudent.language')==='mn', dark=localStorage.getItem('oyudent.dark')==='yes';
let chosenPhoto=null,rimView='front';
const launcher=window.OyudentLauncher;
const tourKey=tour?window.oyudentTour:null;
const openFinance=tour&&window.oyudentOpenFinance===true;
const openChairs=tour&&window.oyudentOpenChairs===true;
const openDesk=tour&&window.oyudentOpenDesk===true;
const openDoctor=tour&&window.oyudentOpenDoctor===true;
const openHandover=tour&&window.oyudentOpenHandover===true;
delete window.oyudentOpenHandover;
delete window.oyudentOpenDoctor;
delete window.oyudentOpenDesk;
delete window.oyudentOpenChairs;
if(tour){delete window.oyudentTour;delete window.oyudentOpenFinance}
let hrTab='people',scheduleDoctor='',labMap=false,layoutEditor=null;
let deskView={},reportView={},deskShift=null;
let deskPanel=null,flowFocus={},paymentFocus={};
let autoDemo=tour,chairState={},scheduleView='agenda',equipmentFocus,overviewPoll=0;
function releasePanels(){
 deskPanel?.unmount?.();deskPanel=null;
 deskShift=null;
 ++overviewPoll;
 layoutEditor?.dispose();layoutEditor=null;
 window.OyudentFloors?.dispose();
 window.OyudentChairs?.dispose();
 window.OyudentEquipment?.unmount();
 window.OyudentCare?.unmount();
 window.OyudentSupply?.unmount();
 window.OyudentFinance?.unmount();
 window.OyudentHR?.unmount();
}
function resetPanels(){
 flowFocus={};paymentFocus={};
 releasePanels();deskView={};reportView={};hrTab='people';scheduleDoctor='';chairState={};scheduleView='agenda';equipmentFocus=undefined;labMap=false;
}
let passportView={},directoryState={},department=null,lastScreen='';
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
 ...launcher.glyphs,
 overview:'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
 patients:'M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 7',
 appointments:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16 M8 14h2m4 0h2m-8 3h2',
 studios:'M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5',
 passports:'M5 3h12a2 2 0 0 1 2 2v6M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7M7 8h8M7 12h4M17 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8M15 18v4l2-1 2 1v-4',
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
 cad:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v5',
 nightguard:'M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11ZM17 3v6m-3-3h6',
 camera:'M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 logout:'M11 4H4v16h7M9 12h12m-5-5 5 5-5 5'
};
const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[n]+'"/></svg>';
const btn=(a,label,cl='',i='',id='')=>'<button type="button" class="hbtn '+cl+'" data-do="'+a+'" data-id="'+E(id)+'" title="'+E(label)+'">'+(i?icon(i):'')+'<span>'+E(label)+'</span></button>';
const opt=(v,label,val)=>'<option value="'+E(v)+'"'+(String(v)===String(val)?' selected':'')+'>'+E(label)+'</option>';
const input=(n,label,val='',attr='required')=>'<label>'+E(label)+'<input name="'+n+'" value="'+E(val)+'" '+attr+'></label>';
const select=(n,l,options,id='')=>'<label>'+E(l)+'<select '+(id?'id="'+id+'" ':'')+'name="'+n+'" required>'+options+'</select></label>';
const empty=s=>'<p class="empty">'+E(s)+'</p>';
const logo='<div class="logo"><img src="brand.svg" width="38" alt=""><span>Oyudent<small>Hospital</small></span></div>';
const avatar=p=>'<span class="avatar tone'+p.id%4+'">'+E(p.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase())+'</span>';
const patient=id=>c.patients.find(p=>p.id===+id);
const doctor=id=>c.doctors.find(d=>d.id===id)?.name||id;
const rows=k=>M.table(c,k);
const own=k=>rows(k).filter(r=>r.patient===pid);
const linkedDoctor=()=>session.role==='doctor'&&meta.doctorId?c.doctors.find(d=>d.id===meta.doctorId):null;
const clinical=()=>session.role==='admin'||!!linkedDoctor();
const reception=()=>['admin','reception'].includes(session.role);
const liveDesk=()=>!!(remote&&session&&reception()&&meta?.receptionAvailable&&window.OyudentReception&&
 window.OyudentDeskFlow&&window.OyudentDeskPayments&&window.OyudentDeskPublic);
const branch=()=>meta.branches.find(b=>b.id===session.branch);
function workspace(){
 const profile=linkedDoctor();
 return launcher.workspace(session.role,session.role==='admin'||!!profile,ops.tabsFor({clinic:c,role:session.role,doctorId:meta.doctorId,branch:branch()}),
  T,equipment(),care(),supply(),finance(),hr(),!!window.OyudentFrontDesk,!!window.OyudentReporting,profile?.specialty,liveDesk());
}
const pages=()=>Object.keys(workspace().names).filter(key=>key!=='specialty');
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
const equipment=()=>!!(remote&&session&&meta?.equipmentAvailable&&window.OyudentEquipment&&['admin','lab'].includes(session.role));
const care=()=>!!(equipment()&&meta.careAvailable&&window.OyudentCare);
const supply=()=>!!(remote&&session&&meta?.supplyAvailable&&window.OyudentSupply&&
 (session.role==='admin'||session.role==='stock'||session.role==='reception'&&window.OyudentFrontDesk));
const finance=()=>!!(remote&&session&&meta?.financeAvailable&&window.OyudentFinance&&canBill());
const hr=()=>!!(remote&&session?.role==='admin'&&meta?.hrAvailable&&window.OyudentHR&&window.OyudentDoctors);
async function serviceRequest(owner,branchId,page,body){
 const check=()=>{
  if(!session||owner!==session||section!==page||branchId!==session.branch||($('branch')&&+$('branch').value!==branchId)||
     !(page==='care'?care():page==='finance'?finance():page==='hr'?hr():supply()))throw Error(T('Reopen the current workspace.','Одоогийн хэсгийг дахин нээнэ үү.'));
 };
 check();
 if(body&&busy)throw Object.assign(Error(T('Wait for the previous save.','Өмнөх бүртгэлийг хадгалж байна.')),{status:409});
 if(body)busy=true;
 try{
  const data=body?await link.api(page,'POST',body):await link.api(page);
  check();
  if(page==='care')return data;
  // A receipt commits to the same stock ledger as the chart and Operations.
  // Refresh reads only. Never replay an order action after a failed response.
  if(data.revision!==rev||stale){
   const state=await link.api('state');
   check();ingest(state);syncLabel();
  }
   if(page==='hr')return data;
   if(page==='finance')return {...data,invoices:rows('invoices'),payments:rows('payments')};
   // Reception receives only the supply service's limited stock and daily usage view.
   if(owner.role==='reception')return data;
   return {...data,stock:rows('stock'),usage:rows('usage')};
 }finally{if(body)busy=false}
}
function equipmentRequest(owner,branchId,body){
 if(!equipment()||owner!==session||branchId!==session.branch||$('branch')&&+$('branch').value!==branchId)
  throw Error(T('Workspace changed. Reopen Equipment.','Салбар солигдлоо. Төхөөрөмжийг дахин нээнэ үү.'));
 return body?link.api('equipment','POST',body):link.api('equipment');
}
const machineId=id=>typeof id==='string'&&/^(mill|printer|furnace|other)(?:-[1-9][0-9]*)?$/.test(id);
let pollingHome=-1;
function renderReadings(devices){
 const node=$('labReading');
 if(!node)return;
 const labels={mill:T('Mill','Фрезер'),printer:T('3D printer','3D хэвлэгч'),furnace:T('Furnace','Зуух')};
 const phases={idle:T('Ready','Бэлэн'),running:T('Running','Ажиллаж байна'),paused:T('Paused','Түр зогссон'),fault:T('Fault','Алдаа'),offline:T('Offline','Холболтгүй'),complete:T('Complete','Дууссан')};
 const html=devices.filter(d=>machineId(d.id)).map(d=>{
  const p=Math.max(0,Math.min(100,Math.round(d.progress)||0)),live=d.status==='running';
  const status=phases[d.status]||phases.offline;
  const name=d.name||d.machine?.name||labels[d.id]||d.id;
  return '<button type="button" class="lab-reading" data-do="focusLab" title="'+E(name)+'" data-id="'+E(d.id)+'" data-state="'+E(d.status)+'">'+
    '<span class="lamp"></span><span><b>'+E(name)+'</b><small>'+((d.mode||d.machine?.mode)==='simulation'?T('Demo · ','Демо · '):'')+E(status)+(live?' '+p+'%':'')+'</small></span>'+
    (live?'<span class="inline-progress"><i style="width:'+p+'%"></i></span>':'')+'</button>';
 }).join('');
 if(node.dataset.last!==html){node.innerHTML=html;node.dataset.last=html}
}
function updateCondition(id,summary,attention){
 const node=$(id);
 if(node){node.dataset.due=attention?'yes':'no';node.textContent=summary}
}
async function homeStatus(){
 if(!session||section!=='overview'||document.hidden||pollingHome===overviewPoll||(!equipment()&&!supply()))return;
 const generation=overviewPoll,site=session.branch,owner=session;
 const current=()=>session===owner&&site===session.branch&&section==='overview'&&generation===overviewPoll;
 pollingHome=generation;
 try{
  if(!meta.overviewAvailable){
   // Workstations can still open older installations during a host upgrade.
   const [machines,plans,orders]=await Promise.all([equipment()?equipmentRequest(owner,site):null,care()?link.api('care'):null,supply()?link.api('supply'):null]);
   if(!current())return;
   if(machines)renderReadings(machines.devices);
   if(plans)showCare(plans.devices.flatMap(d=>d.plans).filter(p=>['due','overdue'].includes(p.due)).length,
    plans.devices.flatMap(d=>d.issues).filter(i=>i.status==='open').length);
   if(orders)showSupply(ops.inventory(orders.stock??rows('stock'),orders.usage??rows('usage'),M.day(new Date())).low,
    orders.orders.filter(o=>['requested','approved','ordered','partial'].includes(o.status)).length);
   return;
  }
  const result=await link.api('overview');
  if(!current())return;
  if(equipment()&&result.devices)renderReadings(result.devices);
  if(care()&&result.care)showCare(result.care.due,result.care.issues);
  if(supply()&&result.supply)showSupply(result.supply.low,result.supply.orders);
  if((result.revision!==rev||stale)&&!editing())await refresh(true);
 }catch(ex){
  if(!current())return;
  if(ex.status===401)return lock();
  const message=T('Status unavailable','Төлөв авах боломжгүй');
  if($('labReading')){$('labReading').textContent=message;delete $('labReading').dataset.last}
  for(const id of ['careCount','supplyCount'])updateCondition(id,message,false);
 }finally{if(pollingHome===generation)pollingHome=-1}
}
function showCare(due,issues){
 const values=[due?T(due+' service'+(due===1?'':'s')+' due','Хугацаа болсон '+due):'',
  issues?T(issues+' issue'+(issues===1?'':'s'),'Асуудал '+issues):''].filter(Boolean);
 updateCondition('careCount',values.join(' · ')||T('Service up to date','Үйлчилгээ хэвийн'),due||issues);
}
function showSupply(low,orders){
 const values=[low?T(low+' low on stock','Нөөц бага '+low):'',orders?T(orders+' open order'+(orders===1?'':'s'),'Захиалга '+orders):''].filter(Boolean);
 updateCondition('supplyCount',values.join(' · ')||T('Stock above minimum','Нөөц хангалттай'),low);
}
setInterval(homeStatus,6000);
async function updateFloor(owner,site,screen,body){
 const here=()=>session===owner&&session?.branch===site&&section===screen;
 if(!here()||busy||refreshing)throw Error(T('Wait for the current update and retry.','Шинэчлэл дууссаны дараа дахин оролдоно уу.'));
 busy=true;
 try{
  await link.api('floorplans','POST',{...body,revision:rev});
  if(!here())return;
  stale=true;
  const next=await link.api('state');
  if(!here())return;
  ingest(next);render();
  notice(body.action==='presence'?T('Chair status updated','Сандлын төлөв шинэчлэгдлээ'):T('Floor plan saved','Зураглал хадгалагдлаа'));
 }catch(ex){
  if(ex.status===409){stale=true;syncLabel()}
  if(ex.status===401)lock();
  throw ex;
 }finally{busy=false}
}
function editFloor(layout,devices=[]){
 if(session.role!=='admin'||!window.OyudentLayoutEditor||busy)return;
 const view=$('workspace'),owner=session,site=session.branch,screen=section;
 const here=()=>session===owner&&session?.branch===site&&section===screen;
 releasePanels();view.replaceChildren();
 const host=document.createElement('div');view.append(host);
 const back=()=>{if(here()&&!busy)render()};
 layoutEditor=window.OyudentLayoutEditor.mount(host,{layout:JSON.parse(JSON.stringify(layout)),devices,
  doctors:c.doctors,T,E,mn,onSave:data=>updateFloor(owner,site,screen,{action:'save',layout:data}),
  onClose:back,openEquipment:()=>{if(here()&&!busy){labMap=false;go('equipment')}}});
 window.scrollTo?.(0,0);
}
const financeEditing=()=>!!window.OyudentFinance?.dirty?.();
async function canLeaveWorkspace(){
 if(deskPanel?.dirty?.())return askUser(T('Leave this page and discard unsaved changes?','Хадгалаагүй өөрчлөлтийг орхиод гарах уу?'));
 if(deskShift?.dirty())return askUser(T('Discard the unsent reception note?','Илгээгээгүй тэмдэглэлийг орхих уу?'));
 if(financeEditing())return askUser(T('Discard unsaved Finance changes?','Санхүүгийн хадгалаагүй өөрчлөлтийг орхих уу?'));
 return !layoutEditor?.dirty()||await askUser(T('Discard unsaved layout changes?','Хадгалаагүй зураглалын өөрчлөлтийг цуцлах уу?'));
}
function context(){
 const owner=session,branchId=session.branch,chartId=pid,group=caseName;
 const active=()=>!!session&&session===owner&&session.branch===branchId&&pid===chartId&&caseName===group&&clinical();
 const sign=(data,files)=>saveStudy(data,files,active);
 const here=()=>owner===session&&session.branch===branchId&&!busy;
 const machine=(page,id)=>{if(here()&&machineId(id)){equipmentFocus=id;labMap=false;go(page)}};
 const screen=section;
 return {equipment:equipment(),equipmentFocus,equipmentRequest:body=>equipmentRequest(owner,branchId,body),
  floors:meta.floors,editFloor:owner.role==='admin'&&meta.floors?editFloor:undefined,
  setPresence:(id,status)=>updateFloor(owner,branchId,screen,{action:'presence',id,status}),
  openLabMap:meta.floors&&Object.hasOwn(meta.floors,'lab')&&equipment()?()=>{if(here()){labMap=true;go('equipment')}}:undefined,
  showEquipment:()=>{if(here()){labMap=false;go('equipment')}},
  openLabCase:id=>{if(here()&&section===screen){department={tab:'lab',labId:id};go('operations')}},
  hasSupply:supply(),supplyRequest:body=>serviceRequest(owner,branchId,'supply',body),
  careRequest:body=>serviceRequest(owner,branchId,'care',body),
  openCare:care()?id=>machine('care',id):undefined,openMachine:id=>machine('equipment',id),
  returnToDesk:screen==='supply'&&reception()&&window.OyudentFrontDesk?()=>{if(here()&&section===screen)go('frontdesk')}:undefined,
  openStock:supply()&&owner.role!=='reception'?()=>{
   if(!here()||section!==screen)return;
   department={tab:'stock',flag:false};go('operations');
  }:undefined,
  onChairDay:day=>{if(session===owner&&session.branch===branchId)date=day},sign,active,touch:()=>{lastInput=Date.now()},scope:session,clinic:c,role:session.role,doctorId:meta.doctorId,branch:branch(),branches:meta.branches,mn,now:new Date(),actor:session.user,
 openPatient:pages().includes('patients')?openPatient:undefined,openSection:go,openPassports:pages().includes('passports')?openPassports:undefined,ask:showBrief,commit,commitMany,api:link.api,remote,modal,E,T,notice,error,patient:patient(pid),rows};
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
    if(e.status===404||e.status===405)throw Object.assign(Error(T('Update the clinic server to save studies.','Хэмжилт хадгалахын тулд серверийг шинэчилнэ үү.')),{status:e.status});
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
function editing(){return !!layoutEditor||deskPanel?.dirty?.()||deskShift?.dirty()||financeEditing()||!!document.querySelector('dialog[open],input:focus,select:focus,textarea:focus')||!!document.querySelector('#ops form,[data-invite-busy]')}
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
  if(id){resetPanels();pid=null;chosenPhoto=null;rimView='front';caseName='';tooth=null;filter='';passportView={};directoryState={};department=null;date=M.day(new Date());section='overview'}
  render();
 }catch(e){if(id){link.use(prev);if($('branch'))$('branch').value=prev}stale=true;if(manual||e.status===401)error(e)}
 finally{refreshing=false;if(id)busy=false;syncLabel()}
}
function classic(){sessionStorage.setItem('oyudent.classic','yes');location.reload()}
function lock(toClassic=false){
 resetPanels();
 passportView={};directoryState={};department=null;lastScreen='';date=M.day(new Date());
 epoch++;chosenPhoto=null;rimView='front';session=null;c=null;meta=null;pid=null;filter='';caseName='';tooth=null;stale=false;section='overview';
 document.querySelectorAll('dialog,#feedback').forEach(d=>{if(d.open)d.close();d.remove()});root.replaceChildren();
 if(remote)link.logout().catch(()=>{}).finally(()=>toClassic?classic():login());else if(toClassic)classic();else location.reload();
}
function appearance(){document.documentElement.lang=mn?'mn':'en';document.body.dataset.theme=dark?'dark':'light'}
function doctorAccess(){
 if(session||!window.OyudentDoctors)return;
 root.innerHTML='<main class="content"><div id="doctorJoin" style="max-width:740px;margin:4vh auto"></div></main>';
 const target=$('doctorJoin');
 window.OyudentDoctors.join(target,{T,E,mn,api:link.api,tour,onClose:user=>{
  if(target.isConnected&&!session)login(user||'');
 }});
}
async function login(username=null){
 appearance();
 root.innerHTML='<main class="signin"><div class="entry panel"><div class="entry-art">'+logo+
  '<img class="scene-logo" src="hub/clinic.png" alt=""><p>'+T('One clinic. One schedule.','Нэг эмнэлэг. Нэг хуваарь.')+'</p></div>'+
  '<div class="entry-main"><div class="hrow"><h1>'+(tour&&username===null?T('Choose a demo role','Туршилтын эрх сонгох'):T('Sign in','Нэвтрэх'))+'</h1>'+btn('language',mn?'English':'Монгол','quiet')+'</div>'+
  '<p id="signinError" role="status">'+T('Connecting…','Холбогдож байна…')+'</p><form id="login"></form>'+
  (window.OyudentDoctors?btn('doctorAccess',T('Join with code','Кодоор нэгдэх'),'quiet','workforce'):'')+
  (tour?btn(username===null?'doctorLogin':'retry',username===null?T('Doctor sign in','Эмчээр нэвтрэх'):T('Demo roles','Туршилтын эрх'),'quiet'):btn('classic',T('Patient portal','Үйлчлүүлэгчийн портал'),'quiet','classic'))+'</div></div></main>';
 try{
  if(tour&&username===null){
 const roles={preview:T('Administrator','Удирдлага'),reception:T('Reception','Хүлээн авах'),dentist:T('Dentist','Шүдний эмч'),lab:T('Laboratory','Лаборатори'),billing:T('Finance','Санхүү'),stock:T('Inventory','Агуулах')};
   const icons={preview:'overview',reception:'patients',dentist:'tooth',lab:'lab',billing:'billing',stock:'stock'};
   const form=$('login');
   $('signinError').textContent=T('Sample clinic · Fictional records only','Туршилтын эмнэлэг · Зөвхөн зохиомол мэдээлэл');
   form.className='tour-grid';
   form.innerHTML=Object.entries(roles).map(([id,name])=>btn('tourRole',name,'',icons[id],id)).join('');
   const enter=async id=>{
    if(busy||!Object.hasOwn(roles,id))return;
    busy=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
     const actor=await link.login(false,id,tourKey);
     const state=await link.api('state');
     session=actor;ingest(state);lastInput=Date.now();if(actor.role==='reception'&&window.OyudentFrontDesk)section='frontdesk';render();
    }catch(ex){error(ex)}
    finally{busy=false;form.querySelectorAll('button').forEach(b=>b.disabled=false)}
   };
   form.onclick=e=>{const choice=e.target.closest('[data-do=tourRole]');if(choice)enter(choice.dataset.id)};
   if(autoDemo){
    autoDemo=false;
    if(openDesk){section='frontdesk';deskView={}}
    if(openFinance)section='finance';
    if(openChairs){section='appointments';scheduleView='map'}
    if(openDoctor)section='studios';
    if(openHandover)section='assistants';
    await enter(openDoctor?'dentist':openDesk?'reception':'preview');
   }
   return;
  }
  const {setup}=tour?{setup:false}:await link.api('status');if(!$('login'))return;
  $('signinError').textContent=setup?T('Create the administrator on the main computer. Use fictional data only.','Үндсэн компьютерт админ үүсгэнэ. Зөвхөн туршилтын мэдээлэл ашиглана уу.'):T('Sign in with your clinic account. Evaluation only.','Эмнэлгийн эрхээр нэвтэрнэ үү. Туршилтын хувилбар.');
  $('login').innerHTML=input('user',T('Username','Нэвтрэх нэр'),username||'','required autocomplete="username"')+input('password',T('Password','Нууц үг'),'','type="password" required autocomplete="'+(setup?'new':'current')+'-password"')+'<button class="hbtn primary">'+(setup?T('Set up clinic','Эмнэлэг үүсгэх'):T('Sign in','Нэвтрэх'))+'</button>';
  $('login').onsubmit=async ev=>{
   ev.preventDefault();const form=ev.target,button=form.querySelector('button');button.disabled=true;
   try{
    const actor=await link.login(setup,form.user.value.trim(),form.password.value);form.password.value='';
    const state=await link.api('state');
    if(actor.role==='patient'||(actor.role==='doctor'&&!state.doctorId&&!window.OyudentDoctors)){await link.logout();throw Error(T('Open All Flutter apps to use the patient portal or finish doctor approval.','Бүх апп хэсгээс өвчтөний портал эсвэл эмчийн зөвшөөрлийг нээнэ үү.'))}
    session=actor;ingest(state);lastInput=Date.now();if(actor.role==='reception'&&window.OyudentFrontDesk)section='frontdesk';
    if(query.get('station')==='passports'&&pages().includes('passports'))section='passports';
    render();
   }catch(ex){error(ex)}finally{button.disabled=false}
  };
 }catch(ex){error(ex);$('login').innerHTML=btn('retry',T('Reconnect','Дахин холбогдох'))}
}
function chairView(kind,ask=false){
 if(!pages().includes('appointments'))return;
 scheduleView=kind==='map'?'map':kind==='week'&&session.role==='doctor'?'week':'agenda';
 chairState.openSecretary=ask;
 go('appointments');
}
function doctorContext(host){
 const owner=session,site=session.branch;
 const valid=()=>owner===session&&session.branch===site&&host.isConnected;
 return {...context(),tour,accounts:meta.accounts,doctorRequests:meta.doctorRequests,user:owner.user,
  api:async (...args)=>{
   if(!valid()||busy)throw Error(T('Reopen the invitation.','Урилгыг дахин нээнэ үү.'));
   busy=true;
   try{return await link.api(...args)}finally{busy=false}
  },
  onClose:()=>{if(valid())owner.role==='doctor'?lock():go('overview')},
  onChanged:()=>{if(valid())return refresh(true)},
  openBookings:id=>{
   if(!valid()||!c.doctors.some(d=>d.id===id))return;
   scheduleDoctor=id;scheduleView='agenda';
   const today=M.day(new Date());
   const next=c.visits.filter(v=>v.dentist===id&&v.stage!=='cancelled'&&M.day(new Date(v.start))>=today)
    .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
   date=next?M.day(new Date(next.start)):today;go('appointments');
  }
 };
}
function staffWorkspace(view){
 const owner=session,site=session.branch;
 const current=()=>owner===session&&owner.branch===site&&section==='hr'&&view.isConnected;
 const legacy=(host,key)=>{
  if(!current())return;
  const panel=document.createElement('div');panel.id='ops';host.replaceChildren(panel);
  ops.render(panel,{...context(),hrOnly:key},{tab:key});
 };
 const payrollMonth=department?.payrollMonth;department=null;
 window.OyudentHR.mount({...context(),hrTab,payrollMonth,onHRTab:key=>{if(current())hrTab=key},
  hrRequest:body=>serviceRequest(owner,site,'hr',body),
  renderShifts:host=>legacy(host,'shifts'),
  renderDoctors:(host,startInvite=false)=>{if(current())window.OyudentDoctors.render(host,{...doctorContext(host),startInvite})}
 },view);
}
function showDesk(id){
 if(!session||!reception()||!window.OyudentFrontDesk||!c.visits.some(v=>v.id===id))return;
 deskView={visit:id};go('frontdesk');
}
function openMessages(focus={}){
 if(!liveDesk())return;
 flowFocus={...focus};go('deskMessages');
}
function openPayments(focus={}){
 if(!liveDesk())return;
 paymentFocus={...focus};go(focus.tab==='analytics'?'deskReports':'deskPayments');
}
function deskContext(host){
 const owner=session,site=owner.branch,screen=section;
 const valid=()=>session===owner&&owner.branch===site&&section===screen&&host.isConnected&&liveDesk();
 const use=fn=>(...args)=>{if(valid()&&!busy)return fn(...args)};
 const ctx={...context(),revision:rev,deskRevision:rev,waitingCalls:meta.waitingCalls||{},reachableDentists:meta.reachableDentists,tour,valid,activeDesk:valid,
  deskAvailability:meta.deskAvailability,icon,confirm:askUser,
  goToday:use(()=>{deskView={};go('frontdesk')}),
  refreshDesk:use(()=>refresh(true)),openMessages:use(openMessages),openPayments:use(openPayments),
  register:use(()=>register(undefined,true)),book:use((id,proposal)=>book(id,proposal||{})),move:use(moveVisit),
  openPatient:use(id=>openPatient(id,'visits')),openVisit:use(showDesk),openSchedule:use(row=>{
   if(row){date=M.day(new Date(row.at));chairState={day:date,doctorId:row.doctorId,minute:+row.time.slice(0,2)*60 + +row.time.slice(3)}}
   chairView('map');
  }),
  report:owner.role==='admin'&&window.OyudentReporting?use(showReport):null,
  transition:use((action,id)=>{if(['arrive','missed','undoMissed','cancel'].includes(action))return transition(action,id)}),
  pageDoctor:use(id=>waitingAlert('send',id)),
  api:async(...args)=>{
   if(!valid())throw Error(T('Reopen the front desk.','Хүлээн авах хэсгийг дахин нээнэ үү.'));
   const response=await link.api(...args);
   if(!valid())throw Error(T('Workspace changed.','Ажлын хэсэг өөрчлөгдсөн.'));
   if(args[0]==='desk-payments'&&args[1]==='POST'&&response.saved&&response.revision!==rev){
    try{
     const latest=await link.api('state');
     if(valid()){ingest(latest);ctx.revision=rev;ctx.deskRevision=rev;syncLabel()}
    }catch(ex){
     if(valid()){stale=true;syncLabel();notice(T('Saved. Refresh the clinic before continuing.','Хадгаллаа. Мэдээллээ шинэчилнэ үү.'))}
    }
   }
   return response;
  }};
 ctx.publicLink=use((id,mode)=>window.OyudentDeskPublic.open(ctx,id,mode));
 return ctx;
}
async function waitingAlert(action,id){
 const owner=session,site=owner.branch;
 const v=c.visits.find(x=>x.id===+id&&x.stage==='arrived'&&!x.startedAt&&!c.activeVisitIds?.includes(x.id));
 if(!v||busy||stale)return notice(T('Refresh the waiting list.','Хүлээлгийн жагсаалтыг шинэчилнэ үү.'));
 if(action==='send'?!reception():v.dentist!==linkedDoctor()?.id)return;
 busy=true;
 try{
  await link.api('desk-page','POST',{action,visit:v.id,revision:rev});
 }finally{busy=false}
 if(session!==owner||owner.branch!==site)return;
 await refresh(true);
 notice(action==='send'?T('Alert sent to the dentist’s Hospital inbox.','Эмчийн Hospital цонх руу мэдэгдэл илгээлээ.'):T('Reception notified.','Хүлээн авахад мэдэгдлээ.'));
}
function doctorInbox(){
 if(!linkedDoctor())return '';
 const pending=c.visits.filter(v=>v.dentist===meta.doctorId&&meta.waitingCalls?.[v.id]==='sent'&&v.stage==='arrived'&&!v.startedAt);
 if(!pending.length)return '';
 return '<aside class="rx-inbox" role="status">'+pending.map(v=>'<div>'+icon('time')+'<strong>'+E(patient(v.patient)?.name)+
  ' · '+T('Waiting at reception','Хүлээж байна')+'</strong>'+btn('seen',T('Acknowledge','Хүлээн авлаа'),'mini','',v.id)+
  btn('patient',T('Open chart','Карт нээх'),'mini','',v.patient)+'</div>').join('')+'</aside>';
}
function showReport(id){
 if(session?.role!=='admin'||!window.OyudentReporting||!c.visits.some(v=>v.id===id&&v.stage==='finished'))return;
 reportView={visit:id};go('reporting');
}
function shiftWorkspace(view){
 const owner=session,site=owner.branch;
 const valid=()=>session===owner&&site===owner.branch&&section==='deskShift'&&view.isConnected&&reception();
 const request=async body=>{
  if(!valid()||busy)throw Error(T('Reopen the handover.','Тайланг дахин нээнэ үү.'));
  if(body)busy=true;
  try{
   const data=await link.api('shift-handover',body?'POST':'GET',body);
   if(valid()&&data.revision!==rev){
    const latest=await link.api('state');
    if(valid()){ingest(latest);syncLabel()}
   }
   return data;
  }finally{if(body)busy=false}
 };
 deskShift=window.OyudentDeskShift.mount(view,{valid,request,role:owner.role,t:T,mn,branch:branch().name,
  confirm:askUser,lock,lookup:{doctor,patient:id=>patient(id)?.name||'#'+id},
  back:async()=>{if(await canLeaveWorkspace()&&valid()&&!busy)go('frontdesk')}});
}
function deskWorkspace(view){
 if(liveDesk()){
  deskPanel=window.OyudentReception.mount(view,deskContext(view),deskView);
  checkInbox();return;
 }
 const owner=session,site=session.branch,stamp=epoch;
 const current=()=>session===owner&&site===owner.branch&&stamp===epoch&&section==='frontdesk'&&!busy&&reception();
 window.OyudentFrontDesk.mount({...context(),deskAvailability:meta.deskAvailability,
  openSupply:supply()?()=>{if(current())go('supply')}:undefined,
  openShift:remote&&window.OyudentDeskShift?()=>{if(current())go('deskShift')}:undefined,
  deskRegister:()=>{if(current())register()},
  deskBook:(id,proposal)=>{if(current()&&(id==null||patient(id)))book(id,proposal||{})},
  deskMove:id=>{if(current())moveVisit(id)},
  deskTransition:(action,id)=>{if(current()&&['arrive','missed','undoMissed'].includes(action))return transition(action,id)},
  deskReport:owner.role==='admin'&&window.OyudentReporting?id=>{if(current())showReport(id)}:undefined,
  openPatient:id=>{if(current())openPatient(id)}
 },view,deskView);
 checkInbox();
}
async function checkInbox(){
 if(!remote||!session||!reception()||(!liveDesk()&&section!=='frontdesk')||document.hidden||!window.OyudentDeskShift)return;
 const owner=session,site=session.branch,host=$('workspace');
 try{
  const data=await link.api('shift-inbox');
  if(session!==owner||site!==owner.branch||!host.isConnected)return;
  const button=liveDesk()?root.querySelector('#mainDock [data-id=deskShift]'):host.querySelector('[data-fd="shift"]');
  if(!button)return;
  button.querySelector('.desk-unread')?.remove();
  $('dockToggle')?.classList.toggle('rx-unread',!!data.unread&&!!button.closest('#dockExtra'));
  if(data.unread>0){
   const chip=document.createElement('b');chip.className='desk-unread';chip.textContent=data.unread;
   chip.title=T('Awaiting confirmation','Хүлээн авахыг хүлээж буй');button.append(chip);
  }
 }catch(e){if(e.status===401&&session===owner)lock()}
}
setInterval(checkInbox,30000);
function visitHandoff(v){
 if(v.stage!=='finished')return '';
 if(reception()&&window.OyudentFrontDesk)return btn('deskVisit',T('Check-out','Үдэлт'),'mini','frontdesk',v.id);
 if(!window.OyudentReporting||!Array.isArray(meta.dentalSources)||!clinical()||v.dentist!==meta.doctorId)return '';
 if(meta.reviewedDentalVisits?.includes(v.id))return '<small>'+T('Reviewed','Хянасан')+'</small>';
 const saved=meta.dentalSources.some(s=>s.visit===v.id);
 return btn('dentalDraft',saved?T('Edit draft','Ноорог засах'):'ЭММ-18','mini','reporting',v.id);
}
function reviewReminder(){
 if(!window.OyudentReporting||!clinical())return '';
 const admin=session.role==='admin';
 if(!admin&&!Array.isArray(meta.dentalSources))return '';
 const prepared=new Set([...(meta.reviewedDentalVisits||[]),...(meta.dentalSources||[]).map(x=>x.visit)]);
 const ids=admin?window.OyudentReporting.pending(c):c.visits.filter(v=>v.dentist===meta.doctorId&&v.stage==='finished'&&!prepared.has(v.id)).map(v=>v.id);
 if(!ids.length)return '';
 return '<div class="hrow panel dental-review"><div><strong>'+T('Dental records to review','Шалгах амны хөндийн бүртгэл')+' · '+ids.length+
  '</strong><small>'+T('All periods in this branch','Салбарын бүх хугацаа')+'</small></div>'+
  btn(admin?'reviewVisit':'dentalDraft',T('Review next','Дараагийнхыг шалгах'),'mini','reporting',ids[0])+'</div>';
}
function clinicianDraft(id){
 if(session?.role!=='doctor'||!clinical()||!window.OyudentReporting||!Array.isArray(meta.dentalSources))return;
 const visit=c.visits.find(v=>v.id===id&&v.dentist===meta.doctorId&&v.stage==='finished');
 if(!visit||meta.reviewedDentalVisits?.includes(id))return;
 const owner=session,site=session.branch,stamp=epoch;
 const same=()=>owner===session&&owner.branch===site&&stamp===epoch;
 const save=async(key,rows)=>{
  if(key!=='tailan'||rows.length!==1||rows[0].visit!==id||!same()||stale||busy||refreshing)
   throw Error(T('Refresh and reopen the visit.','Мэдээллийг шинэчилж үзлэгээ дахин нээнэ үү.'));
  busy=true;
  try{
   await link.api('dental-source','POST',{revision:rev,record:rows[0]});
   if(!same())return;
   stale=true;
   const fresh=await link.api('state');
   if(!same())return;
   ingest(fresh);render();
   notice(T('Draft saved for administrator review','Нооргийг удирдлагын хяналтад хадгаллаа'));
  }catch(ex){
   if(same()&&(!ex.status||ex.status===409||stale)){stale=true;syncLabel()}
   if(!ex.status)throw Error(T('Refresh to check the saved draft before retrying.','Дахин оролдохын өмнө нооргийг шинэчилж шалгана уу.'));
   throw ex;
  }finally{busy=false}
 };
 window.OyudentReporting.record({...context(),clinic:{...c,tables:{...c.tables,
  tailan:meta.dentalSources.filter(s=>s.visit===id)}},commit:save},visit);
}
function appointmentWorkspace(view){
 const owner=session,branchId=session.branch;
 const map=scheduleView==='map'&&!!window.OyudentChairs;
 const dentist=owner.role==='doctor'&&clinical(),week=dentist&&scheduleView==='week';
 const selectors='<div class="schedule-tabs" role="group" aria-label="'+T('Schedule view','Харагдац')+'">'+
  btn('chairView',T('Agenda','Жагсаалт'),map||week?'':'selected','agenda','agenda')+
  (dentist?btn('chairView',T('Week','7 хоног'),week?'selected':'','','week'):'')+
  btn('chairView',T('3D chairs','3D сандал'),map?'selected':'','chairs','map')+'</div>';
 view.innerHTML='<div class="day-tools">'+selectors+'<div class="actions">'+
  (liveDesk()?btn('flow',T('Find across branches','Салбараас цаг хайх'),'','search','branches')+btn('flow',T('Wait list','Хүлээлгийн жагсаалт'),'','time','waitlist'):'')+
  btn('secretary',T('AI Secretary','AI нарийн бичиг'),'secretary-link','secretary')+
  (map?'':booking())+'</div></div>'+(map?'<div id="chairDesk"></div>':week?'<div id="ops"></div>':schedule(false));
 if(week){
  ops.render($('ops'),{...context(),departments:['appointments'],onScheduleDay:day=>{
   if(owner===session&&branchId===session.branch&&section==='appointments'&&scheduleView==='week')date=day;
  }},{tab:'appointments',date});
  return;
 }
 if(!map){
  const picker=$('scheduleDoctor');
  if(picker)picker.onchange=()=>{scheduleDoctor=picker.value;render()};
  return;
 }
 chairState.day=date;
 window.OyudentChairs.render($('chairDesk'),context(),chairState,proposal=>{
  if(owner!==session||section!=='appointments'||branchId!==session.branch||!reception()||busy)return;
  date=proposal.day;book(null,proposal);
 });
}
function go(k){
 if(!pages().includes(k))return;
 if(k==='overview'||k==='patients'&&!pid)directoryState={};
 section=k;pid=null;caseName='';chosenPhoto=null;tooth=null;
 if(k==='passports')passportView={};
 render();
}
function openPassports(focus){
 if(!pages().includes('passports'))return;
 passportView={...focus};pid=null;section='passports';render();
}
function openPatient(id,initialTab='timeline'){
 if(!pages().includes('patients')||!patient(id))return;
 chosenPhoto=null;rimView='front';pid=+id;section='patients';filter='';tooth=null;tab=initialTab==='plans'&&canBill()?'plans':'timeline';
 caseName=own('files').slice(-1)[0]?.case||'Baseline';render();
}
function directory(view){
 const ctx=context();
 const current=()=>!busy&&ctx.scope===session&&ctx.branch.id===session.branch;
 window.OyudentDirectory.render(view,{...ctx,
  register:()=>{if(current()&&(reception()||clinical()))register(undefined,liveDesk())},
  book:id=>{if(current()&&reception()&&patient(id))book(id)},
  arrive:id=>{if(current()&&reception())return transition('arrive',id)}
 },directoryState);
}
function dockMarkup(model){
 return launcher.dock(model,section,window.innerWidth||1600,{E,T},icon);
}
function moreMenu(open){
 const control=$('dockToggle'),extra=$('dockExtra');
 if(!control||!extra)return;
 extra.hidden=!open;control.setAttribute('aria-expanded',String(open));
}
document.addEventListener('click',ev=>{if(!ev.target.closest?.('#mainDock'))moreMenu(false)});
document.addEventListener('keydown',ev=>{
 if(ev.key==='Escape'&&$('dockExtra')&&!$('dockExtra').hidden){moreMenu(false);$('dockToggle')?.focus()}
});
let resizeTimer;
window.addEventListener('resize',()=>{
 clearTimeout(resizeTimer);
 resizeTimer=setTimeout(()=>{if(session&&$('mainDock'))$('mainDock').innerHTML=dockMarkup(workspace())},100);
});
function roleOverview(){
 const m=ops.model(context()),role=session.role;
 let stats=[],items=[];
 if(role==='stock'&&m.stock){
  const {stock:s}=m;
  stats=[[T('Materials','Материал'),s.rows.length,'stock'],[T('At minimum or below','Доод хэмжээнд хүрсэн'),s.low,'supply'],
    [T('Expiring soon','Дуусах дөхсөн'),s.soon,'time'],[T('Expired lots','Хугацаа дууссан'),s.expired,'review']];
  items=s.rows.filter(g=>g.review).map(g=>[g.material,g.usable+' '+g.unit,T('Minimum ','Доод хэмжээ ')+g.min]);
 }else if(role==='lab'&&m.lab){
  const open=m.lab.filter(x=>x.active);
  stats=[[T('Open cases','Нээлттэй ажил'),open.length,'lab'],[T('Due today','Өнөөдөр'),open.filter(x=>x.r.due===m.today).length,'time'],
    [T('Overdue','Хоцорсон'),open.filter(x=>x.late).length,'review'],[T('QC holds','Шалгалтаар саатсан'),open.filter(x=>x.held).length,'flow']];
  items=open.map(({r,held,needsQc})=>['#'+r.id+' · '+r.work,held?T('QC hold','Саатсан'):needsQc?T('Review required','Хянах шаардлагатай'):r.stage,r.due]);
 }else if(role==='billing'&&m.billing){
  const b=m.billing;
  stats=[[T('Invoiced','Нэхэмжилсэн'),money(b.invoiced),'billing'],[T('Collected','Төлсөн'),money(b.collected),'flow'],
    [T('Outstanding','Үлдэгдэл'),money(b.outstanding),'time'],[T('Past due','Хоцорсон'),money(b.overdue),'review']];
  items=b.rows.filter(x=>x.late||x.dueNow).map(x=>['#'+x.r.id,money(x.balance),x.next]);
 }else return '';
 return '<div class="metrics">'+stats.map(([name,n,i],j)=>'<div class="panel"><span class="tile tone'+j+'">'+icon(i)+'</span><div><small>'+name+'</small><strong>'+E(n)+'</strong></div></div>').join('')+'</div>'+
 '<section class="panel work-list"><div class="hrow"><h2>'+T('Needs attention','Анхаарах зүйл')+'</h2>'+btn('priority',T('Review','Шалгах'),'mini','arrow',role)+'</div>'+
 (items.slice(0,8).map(([name,value,due])=>'<div class="work-row"><strong>'+E(name)+'</strong><span>'+E(value)+'</span><small>'+E(due)+'</small></div>').join('')||empty(T('Nothing to review today.','Өнөөдөр шалгах зүйлгүй.')))+'</section>';
}
function render(){
 if(!session)return;
 releasePanels();
 appearance();
 const model=workspace(),labels=model.names,br=branch();
 if(!Object.hasOwn(labels,section)){section=model.deskOnly?'frontdesk':'overview';pid=null}
 const route=[session.branch,section,pid,section==='patients'&&pid?tab:''].join('/');
 const enter=lastScreen!==route;
 lastScreen=route;
 const profile='<div class="role-line"><span class="initial">'+E(Array.from(session.user)[0].toUpperCase())+'</span><div><b>'+E(session.user)+'</b><small>'+E(model.badge)+'</small></div></div>';
 const search=labels.patients?'<button type="button" data-do="find" class="hbtn searchbar" aria-label="'+T('Find a patient','Үйлчлүүлэгч хайх')+'">'+icon('search')+'<span>'+T('Find a patient','Үйлчлүүлэгч хайх')+'</span><kbd>'+(/Mac/.test(navigator.platform)?'⌘ K':'Ctrl K')+'</kbd></button>':'';
 root.innerHTML='<div class="surface"><header class="htop">'+logo+search+
 (tour?'<button type="button" class="tour-role" data-do="signout" title="'+T('Switch demo role','Туршилтын эрх солих')+'">'+icon('patients')+E(model.badge)+'</button>':profile)+
 '<div class="tools">'+(meta.branches.length>1?'<select id="branch" aria-label="Clinic">'+meta.branches.map(b=>opt(b.id,b.name,br.id)).join('')+'</select>':'<b class="branch">'+E(br.name)+'</b>')+
 '<button type="button" id="sync" data-do="refresh"></button>'+btn('language',mn?'EN':'MN','quiet')+btn('dark',T('Appearance','Өнгө'),'square','moon')+(remote&&!tour?btn('signout',T('Sign out','Гарах'),'square','logout'):'')+
 '<button type="button" class="hbtn square top-settings" data-do="nav" data-id="settings" title="'+E(labels.settings)+'" aria-label="'+E(labels.settings)+'"'+(section==='settings'?' aria-current="page"':'')+'>'+icon('settings')+'</button></div></header>'+
 doctorInbox()+'<main class="content" id="workspace"></main></div>'+
 '<nav id="mainDock" aria-label="'+T('Main menu','Үндсэн цэс')+'">'+dockMarkup(model)+'</nav>';
 syncLabel();
 window.OyudentVersion?.start?.();
 if(liveDesk()&&section!=='frontdesk')checkInbox();
 if($('branch'))$('branch').onchange=async e=>{
  if(busy||!await canLeaveWorkspace()){e.target.value=session.branch;return}
  refresh(true,+e.target.value);
 };
 const view=$('workspace');
 if(enter){
  view.className+=' screen-enter'+(section==='overview'?' home-enter':'');
  window.scrollTo?.(0,0);

 }
 if(session.role==='doctor'&&!clinical()&&window.OyudentDoctors){
  window.OyudentDoctors.inbox(view,doctorContext(view));
 }
 else if(section==='overview'){
  view.innerHTML=launcher.home(model,context(),icon)+reviewReminder()+'<div class="home-detail" id="today">'+
   (clinical()||reception()?schedule(true):roleOverview())+'</div>';
  homeStatus();
 }
 else if(section==='equipment'&&equipment()){
  if(labMap&&window.OyudentFloors)window.OyudentFloors.lab(context(),view);
  else window.OyudentEquipment.mount(context(),view);
 }
 else if(section==='care'&&care())window.OyudentCare.mount(context(),view);
 else if(section==='supply'&&supply())window.OyudentSupply.mount(context(),view);
 else if(section==='hr'&&hr())staffWorkspace(view);
 else if(section==='finance'&&finance()){
  const ctx=context(),owner=session,site=session.branch,review=department?.tab==='billing',financeTab=department?.financeTab;
  department=null;
  const valid=()=>session===owner&&session.branch===site&&section==='finance'&&view.isConnected&&finance();
  const lookup=async (key,body)=>{
   if(!valid()||owner.role!=='admin')throw Error('Reopen Finance.');
   const result=await link.api(key,body?'POST':'GET',body);
   if(!valid())throw Error('Reopen Finance.');
   return result;
  };
  const open=id=>{if(valid()&&!busy)openPatient(id,'plans')};
  window.OyudentFinance.mount({...ctx,tour,financeTab:review?'collections':financeTab||'reports',
   financeRequest:body=>serviceRequest(owner,site,'finance',body),
   taxCodes:()=>lookup('finance-codes'),posInfo:()=>lookup('finance-pos'),
   findTin:registration=>lookup('finance-tin',{registration}),
   openBill:id=>{const invoice=rows('invoices').find(r=>r.id===+id);if(invoice)open(invoice.patient)},
   renderCollections:(host,dueOnly)=>ops.render(host,{...context(),collectionsOnly:true,openPatient:open},{tab:'billing',flag:review||dueOnly}),
   renderTaxes:(host,data)=>window.HospitalTaxes.render(host,data,T)
  },view);
 }
 else if(section==='frontdesk'&&reception())deskWorkspace(view);
 else if(section==='deskMessages'&&liveDesk())deskPanel=window.OyudentDeskFlow.mount(view,deskContext(view),flowFocus);
 else if((section==='deskPayments'||section==='deskReports')&&liveDesk()){
  deskPanel=window.OyudentDeskPayments.mount(view,deskContext(view),section==='deskReports'?{tab:'analytics'}:paymentFocus);
 }
 else if(section==='deskShift'&&reception())shiftWorkspace(view);
 else if(section==='reporting'&&session.role==='admin')window.OyudentReporting.mount({...context(),sources:meta.dentalSources||[]},view,reportView);
 else if(section==='appointments')appointmentWorkspace(view);
 else if(section==='operations'){
  view.innerHTML='<div id="ops"></div>';
  ops.render($('ops'),{...context(),departments:model.departments},department);
  department=null;
 }
 else if(section==='passports')window.OyudentPassports.render(view,context(),passportView,()=>refresh(true));
 else if(section==='patients'&&pid){view.innerHTML=record(patient(pid));if(liveDesk())patientDesk(view,pid)}
 else if(section==='patients')directory(view);
 else if(section==='studios'){
  const hint=model.studioId?T(labels.specialty+' is on your bottom menu. For patient files, open Files & studios in the chart.',
   labels.specialty+' доод цэсэнд байна. Үйлчлүүлэгчийн файлыг картын «Файл, студи» хэсгээс нээнэ үү.'):
   T('Open a study here, or choose Files inside a patient chart.','Студи нээх эсвэл өвчтөний картын файлыг сонгоно уу.');
  view.innerHTML=heading(labels.studios,hint)+studioGrid(false,model.studioId);
 }
 else if(section==='assistants')handover(view);
 else if(section==='settings'){
  view.innerHTML=settings();
  window.OyudentVersion?.mount($('buildInfo'),{T,server:meta?.desktopVersion,shared:remote&&!tour,confirm:askUser});
 }
 else view.innerHTML=schedule(false);
}

function heading(title,note,actions=''){
 return '<div class="hrow heading"><div><h1>'+E(title)+'</h1><p>'+E(note)+'</p></div><div class="actions">'+actions+'</div></div>';
}
const addPatient=()=>reception()||clinical()?btn('new',T('Add patient','Бүртгэх'),'','patients'):'';
const booking=()=>reception()?btn('book',T('Book visit','Цаг өгөх'),'primary','plus'):'';
function visitLabel(v){
 const active=v.stage==='arrived'&&(v.startedAt||c.activeVisitIds?.includes(v.id));
 const status=active?'active':v.missed?'missed':v.stage;
 const label={booked:T('Booked','Захиалсан'),arrived:T('Waiting','Хүлээж буй'),active:T('In chair','Үзлэгт'),finished:T('Finished','Дууссан'),cancelled:T('Cancelled','Цуцалсан'),missed:T('Missed','Ирээгүй')}[status];
 return '<span class="pill '+status+'">'+label+'</span>';
}
function visitRow(v,showDay=false){
 const p=patient(v.patient);if(!p)return '';
 const act=v.stage==='booked'&&reception()?btn('arrive',T('Check in','Ирсэн'),'mini','',v.id):v.stage==='arrived'&&clinical()?btn(v.startedAt?'finish':'start',v.startedAt?T('Finish','Дуусгах'):T('Start','Эхлэх'),'mini','',v.id):'';
 const outcome=!reception()?'':v.missed?btn('undoMissed',T('Undo missed','Буцаах'),'mini att-change','',v.id):
  window.OyudentIntake?.canMarkMissed(v)?btn('missed',T('Mark missed','Ирээгүй'),'mini att-change','',v.id):'';
 const mins=v.startedAt&&v.endedAt?Math.max(0,Math.round((Date.parse(v.endedAt)-Date.parse(v.startedAt))/60000)):v.minutes;
 return '<div class="visit"><time>'+M.clock(new Date(v.start))+'<small>'+(showDay?shortDate(v.start):mins+' '+T('min','мин'))+'</small></time><button class="identity" data-do="patient" data-id="'+p.id+'">'+avatar(p)+'<span><strong>'+E(p.name)+'</strong><small>'+E(v.service)+'</small></span></button><span class="dentist">'+E(doctor(v.dentist))+'<small>'+E(c.doctors.find(d=>d.id===v.dentist)?.room||'')+'</small></span>'+visitLabel(v)+'<div class="actions">'+act+outcome+visitHandoff(v)+(v.stage==='booked'&&reception()?btn('moveVisit',T('Reschedule','Цаг солих'),'square','moveVisit',v.id)+btn('cancel',T('Cancel visit','Цуцлах'),'square','close',v.id):'')+'</div></div>';
}
function schedule(home){
 const day=home?M.day(new Date()):date;
 const selected=!home&&reception()&&c.doctors.some(d=>d.id===scheduleDoctor)?scheduleDoctor:'';
 const events=c.visits.filter(r=>(!selected||r.dentist===selected)&&M.day(new Date(r.start))===day).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 const live=events.filter(x=>x.stage!=='cancelled');
 const active=live.filter(x=>x.stage==='arrived'&&(x.startedAt||c.activeVisitIds?.includes(x.id)));
 const waiting=live.filter(x=>x.stage==='arrived'&&!active.includes(x));
 const stats=[[T('Appointments','Цаг захиалга'),live.length,'appointments'],[T('Waiting','Хүлээж буй'),waiting.length,'time'],[T('In treatment','Эмчилгээ'),active.length,'tooth'],[T('Completed','Дууссан'),live.filter(x=>x.stage==='finished').length,'patients']];
 const me=linkedDoctor();
 const title=me?T('My bookings','Миний цаг захиалга'):home?T('Today at the clinic','Өнөөдрийн үзлэг'):T('Appointment book','Цаг захиалга');
 const bar=home&&session.role==='reception'?btn('waiting',T('Waiting room','Хүлээлгийн хэсэг')+' · '+waiting.length,'quiet','time'):home?'':'<input type="date" id="date" value="'+day+'" aria-label="Date">';
 const picker=home||!reception()?'':'<select id="scheduleDoctor" aria-label="'+T('Filter by dentist','Эмчээр шүүх')+'">'+
  opt('',T('All dentists','Бүх эмч'),selected)+c.doctors.map(d=>opt(d.id,d.name,selected)).join('')+'</select>';
 const agenda='<section class="panel agenda"><div class="hrow"><h2>'+(home?T('Today’s visits','Өнөөдрийн цаг'):T('Schedule','Хуваарь'))+'</h2><div class="actions">'+picker+bar+'</div></div>'+(events.map(v=>visitRow(v)).join('')||empty(T('No visits on this day.','Тухайн өдөр цаг захиалга алга.')))+'</section>';
 const next=waiting[0]||live.find(v=>v.stage==='booked');
 return (me?'<section class="panel"><strong>'+E(me.name)+'</strong><small>'+E([me.specialty,me.room,me.phone,me.email].filter(Boolean).join(' · '))+'</small></section>':'')+
  (home?heading(title,''):heading(title,shortDate(day+'T12:00:00')+'  ·  '+branch().name,addPatient()))+
 (home?'<div class="metrics">'+stats.map(([name,n,i],j)=>'<div class="panel"><span class="tile tone'+j+'">'+icon(i)+'</span><div><small>'+name+'</small><strong>'+n+'</strong></div></div>').join('')+'</div>':'')+
 (home?'<div class="split">'+agenda+'<div class="stack">'+(next?'<div class="spot"><div class="hrow"><small>'+T('UP NEXT','ДАРААГИЙН ҮЗЛЭГ')+'</small>'+M.clock(new Date(next.start))+'</div><h2>'+E(patient(next.patient)?.name)+'</h2><p>'+E(next.service)+' · '+E(doctor(next.dentist))+'</p>'+btn('patient',T('Open chart','Карт нээх'),'','arrow',next.patient)+'</div>':'')+
 '<div class="evaluation">'+T('Evaluation build · Use fictional records only.','Туршилтын хувилбар · Бодит мэдээлэл бүү оруулна уу.')+'</div></div></div>':agenda);
}
function patientRows(){
 const visible=p=>session.role==='billing'?{id:p.id,name:p.name,phone:''}:p;
 return c.patients.map(visible).filter(p=>M.matches(p,filter)).sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<button class="person" data-do="patient" data-id="'+p.id+'">'+avatar(p)+'<span><strong>'+E(p.name)+'</strong><small>'+M.chart(p.id)+'</small></span><span>'+E(p.phone)+'</span>'+icon('arrow')+'</button>').join('')||empty(T('No matching records','Илэрц алга'));
}
const searchBox=()=>'<input id="lookup" type="search" autocomplete="off" placeholder="'+(session.role==='billing'?T('Name or chart number','Нэр, картын дугаар'):T('Name, phone or chart number','Нэр, утас, картын дугаар'))+'" value="'+E(filter)+'"><div id="people">'+patientRows()+'</div>';
function wireFilter(view){const f=view.querySelector('#lookup');f.oninput=()=>{filter=f.value;view.querySelector('#people').innerHTML=patientRows()}}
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
function chartFinance(){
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
 if(clinical()&&remote)tabs.passports=T('Passports','Паспорт');
 if(clinical()||canBill())tabs.plans=T('Care & finance','Төлөвлөгөө, санхүү');
 if(!Object.hasOwn(tabs,tab))tab=Object.keys(tabs)[0];
 const active=own('visits').filter(v=>v.stage==='arrived');
 const appointmentList=own('visits').sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).map(v=>visitRow(v,true)).join('');
 return btn('nav',T('All patients','Бүх үйлчлүүлэгч'),'quiet','back','patients')+heading(p.name,[M.chart(p.id),session.role!=='billing'&&p.phone,clinical()&&p.birthDate?.slice(0,10),clinical()&&p.gender].filter(Boolean).join(' · '),(clinical()||reception()?btn('edit',T('Edit profile','Засах')):'')+booking())+
 (clinical()&&p.allergies?'<div class="alert">'+T('Allergies','Харшил')+' · '+E(p.allergies)+'</div>':'')+
 (clinical()&&p.medicalNotes?'<p>'+E(p.medicalNotes)+'</p>':'')+
  (window.OyudentIntake&&(clinical()||reception())&&['timeline','visits'].includes(tab)?window.OyudentIntake.attendanceBanner(own('visits'),{T,shortDate,clock:M.clock,doctor,ownOnly:session.role==='doctor'}):'')+
 '<div class="tabs">'+Object.keys(tabs).map(k=>btn('tab',tabs[k],tab===k?'selected':'quiet',({timeline:'tooth',visits:'appointments',files:'files',plans:'plans',passports:'passports'})[k],k)).join('')+'</div><div class="stack">'+
 (tab==='visits'?'<section class="panel">'+(appointmentList||empty(T('No visits','Үзлэг алга')))+'</section>':tab==='files'?filePanel():tab==='plans'?chartFinance():tab==='timeline'?(active.length?'<div class="panel">'+active.map(v=>visitRow(v,true)).join('')+'</div>':'')+timeline():btn('nav',T('Lab queue','Лаборатори'),'primary','operations','operations'))+'</div>';
}
function studioGrid(fromCase,pinned){
 // Keep every compatible chart action even when the unlinked tool is on the dock.
 const opts=studios.list(mn).filter(([id])=>fromCase?id!=='jaw':id!==pinned);
 const group=(title,items,style)=>'<section class="studio-group"><h2>'+title+'</h2><div class="studioGrid '+style+'">'+
  items.map(([id,name,i,desc],j)=>'<button type="button" class="studio" data-do="'+(fromCase?'caseStudio':'studio')+'" data-id="'+id+'"><span class="tile tone'+j%4+'">'+icon(i)+'</span><span><strong>'+E(name)+'</strong><small>'+E(desc)+'</small></span>'+icon('arrow')+'</button>').join('')+'</div></section>';
 const design=([id])=>['cad','splint','nightguard'].includes(id);
 return group(T('Design','Загварчлал'),opts.filter(design),'design-tools')+
  group(T('Measurements and imaging','Хэмжилт ба дүрслэл'),opts.filter(item=>!design(item)),'scan-tools');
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


function patientDesk(view,id){
 const person=patient(id),ctx=deskContext(view);
 const summary=window.OyudentReception.patientSummary(c,id,new Date());
 const info=document.createElement('section');info.className='panel rx-history';
 const status=summary.next;
 const last=summary.last;
 info.innerHTML=(last?'<span>'+T('Previous doctor','Өмнөх эмч')+' <strong>'+E(doctor(last.dentist))+'</strong></span>':'')+
  (status?'<span>'+T('Next visit','Дараагийн цаг')+' <strong>'+E(shortDate(status.start))+' · '+M.clock(new Date(status.start))+'</strong></span>':'')+
  '<span class="rx-balance"></span><div class="actions">'+
  (last?btn('repeatVisit',T('Rebook','Дахин цаг өгөх'),'mini','book',last.id):'')+
  btn('patientBalance',T('Payments','Төлбөр'),'mini','billing',person.id)+
  btn('patientCallback',T('Call back','Эргэж залгах'),'mini','time',person.id)+'</div>';
 view.querySelector('.heading')?.after(info);
 ctx.api('desk-balances').then(x=>{
  if(ctx.valid()&&info.isConnected&&x.revision===rev&&x.branch===session.branch)
   info.querySelector('.rx-balance').textContent=T('Outstanding · ','Үлдэгдэл · ')+money(x.balances[id]||0);
 }).catch(e=>{if(ctx.valid())info.querySelector('.rx-balance').textContent=T('Balance unavailable','Үлдэгдэл харах боломжгүй')});
}
function register(p=M.patient(M.next(c.patients),'',''),offerBooking=false){
 if(!p||!(reception()||clinical()))return;
 return window.OyudentIntake.register(p,{T,modal,input,openPatient,patients:c.patients,edit:!!patient(p.id),
  book:offerBooking&&liveDesk()?id=>{if(!stale&&patient(id))book(id)}:null,
  clinical:clinical(),chart:M.chart,today:M.day(new Date()),save:row=>commit('patients',[row])});
}
function dentists(){
 return select('dentist',T('Dentist','Эмч'),c.doctors.filter(d=>session.role!=='doctor'||meta.doctorId===d.id).map(d=>opt(d.id,d.name,meta.doctorId)).join(''));
}
const service=()=>select('service',T('Service','Үйлчилгээ'),c.catalog.map(x=>opt(x.id,x.name+' · '+money(x.price))).join(''));
function book(forPatient=pid,proposal={},original=null){
 if(!reception())return;
 if(!c.patients.length)return register(undefined,liveDesk());
 if(!c.doctors.length||!c.catalog.length)return notice(T('Add a dentist and service before booking.','Эмч, үйлчилгээ бүртгэсний дараа цаг өгнө үү.'));
 const choice=c.catalog.find(x=>x.id===proposal.serviceId)||c.catalog[0];
 const when=proposal.start||(section==='appointments'?date:M.day(new Date()))+'T09:00';
 const provider=proposal.doctorId||(section==='appointments'&&scheduleView==='agenda'&&c.doctors.find(d=>d.id===scheduleDoctor)?.id)||c.doctors[0].id;
 const durations=[15,30,45,60,90,120];
 const details=original?'<div class="move-note">'+T('Moving','Цаг солих')+' · '+E(patient(original.patient).name)+' · '+E(shortDate(original.start))+' '+M.clock(new Date(original.start))+'</div>':
  select('patient',T('Patient','Үйлчлүүлэгч'),(forPatient?'':opt('',T('Choose a patient','Үйлчлүүлэгч сонгох'),''))+c.patients.map(p=>opt(p.id,p.name+' · '+M.chart(p.id),forPatient)).join(''));
 const d=modal(original?T('Reschedule visit','Цаг солих'):T('Book a visit','Цаг өгөх'),details+
  select('dentist',T('Dentist and chair','Эмч, сандал'),c.doctors.map(doc=>opt(doc.id,doc.name+(doc.room?' · '+doc.room:''),provider)).join(''))+
  select('service',T('Service','Үйлчилгээ'),c.catalog.map(x=>opt(x.id,x.name+' · '+money(x.price),choice.id)).join(''))+
  '<div class="pair">'+input('start',T('Start','Эхлэх'),when,'required type="datetime-local"')+
  select('duration',T('Duration','Хугацаа'),durations.map(n=>opt(n,n+' '+T('minutes','минут'),proposal.duration||choice.minutes)).join(''))+'</div>'+
  '<div class="slot-check" role="status"></div>'+
  (!original&&liveDesk()?'<label class="rx-choice"><input type="checkbox" name="arrived">'+
   T('Patient is here · check in after booking','Үйлчлүүлэгч ирсэн · цаг өгсний дараа бүртгэх')+'</label>':''),
  original?T('Confirm new time','Шинэ цагийг батлах'):T('Confirm booking','Захиалга хадгалах'),async f=>{
   const v=makeVisit(f);
   if(overlap(v))throw Error(blocked());
   if(f.arrived&&M.day(new Date(v.start))!==M.day(new Date()))throw Error(T('Check in on the appointment date.','Захиалсан өдөр ирц бүртгэнэ.'));
   if(original&&original.start.slice(0,16)===f.start&&original.minutes===v.minutes&&original.dentist===v.dentist&&original.service===v.service)
    throw Error(T('Choose a different time or dentist.','Өөр цаг эсвэл эмч сонгоно уу.'));
   await commit('visits',original?[{...original,stage:'cancelled'},v]:[v]);
   if(f.arrived&&!original&&liveDesk()){
    if(stale)return;
    try{
     await commit('visits',[{...v,stage:'arrived',checkedInAt:new Date().toISOString()}]);
    }catch(ex){
     notice(T('Booking saved. Check-in needs review. ','Цаг хадгалагдсан. Ирцийг шалгана уу. ')+ex.message);
    }
    showDesk(v.id);return;
   }
   date=v.start.slice(0,10);scheduleView='agenda';chairState={day:date,minute:+f.start.slice(11,13)*60 + +f.start.slice(14,16),doctorId:v.dentist,serviceId:+f.service,duration:v.minutes};
   go('appointments');
  });
 const makeVisit=f=>M.visit(M.next(c.visits),original?.patient||+f.patient||null,f.dentist,c.catalog.find(r=>r.id===+f.service).name,f.start+':00.000',+f.duration);
 const overlap=v=>M.collision(v,original?c.visits.filter(r=>r.id!==original.id):c.visits,c);
 const blocked=()=>T('This chair, dentist or patient is already booked. Choose a different time.','Сандал, эмч эсвэл үйлчлүүлэгчийн цаг давхцаж байна. Өөр цаг сонгоно уу.');
 const form=d.firstChild;
 function verify(){
  const fields=Object.fromEntries(new FormData(form));
  const status=form.querySelector('.slot-check');
  if(!fields.start){status.textContent='';return}
  const v=makeVisit(fields),taken=overlap(v);
  status.dataset.blocked=taken;
  status.textContent=taken?blocked():T('Available','Сул')+' · '+M.clock(new Date(v.start))+' – '+M.clock(new Date(Date.parse(v.start)+v.minutes*60000));
 }
 form.addEventListener('change',e=>{
  if(e.target.name==='service')form.querySelector('[name=duration]').value=c.catalog.find(x=>x.id===+e.target.value).minutes;
  verify();
 });
 verify();
}
function moveVisit(id){
 const v=c.visits.find(x=>x.id===+id&&x.stage==='booked');
 if(!v||!reception())return;
 const time=new Date(v.start);
 const service=c.catalog.find(s=>s.name===v.service);
 if(!service)return notice(T('This service is missing from the catalog.','Үйлчилгээ жагсаалтад байхгүй байна.'));
 book(v.patient,{doctorId:v.dentist,start:M.day(time)+'T'+M.clock(time),duration:v.minutes,serviceId:service.id},v);
}
async function transition(act,id){
 const v=c.visits.find(r=>r.id===+id);
 if(!v||act==='missed'&&!window.OyudentIntake?.canMarkMissed(v)||act==='undoMissed'&&!v.missed)return;
 if(!await askUser(T('Confirm','Батлах')+' · '+patient(v.patient).name+' · '+shortDate(v.start)+' '+M.clock(new Date(v.start))+' · '+v.service+' · '+({arrive:T('Check in','Ирсэн'),cancel:T('Cancel visit','Цуцлах'),missed:T('Mark missed and update attendance','Ирээгүй гэж бүртгэж ирцийг шинэчлэх'),undoMissed:T('Restore booking and update attendance','Захиалгыг сэргээж ирцийг шинэчлэх'),start:T('Start visit','Эхлэх'),finish:T('Finish visit','Дуусгах')})[act]+'?'))return;
 const at=new Date().toISOString(),edit={arrive:{stage:'arrived',checkedInAt:at},cancel:{stage:'cancelled'},missed:{stage:'cancelled',missed:true},undoMissed:{stage:'booked'},start:{startedAt:at},finish:{endedAt:at,stage:'finished'}}[act];
 const row={...v,...edit};if(act==='undoMissed')delete row.missed;
 await commit('visits',[row]);if(act==='start')openPatient(v.patient);
 if(act==='finish'&&!stale&&session&&c.visits.some(r=>r.id===v.id&&r.stage==='finished')){
  if(session.role==='admin')showDesk(v.id);
  else clinicianDraft(v.id);
 }
}
function note(){
 const p=patient(pid);
 if(!p||!clinical())return;
 const categories=[['Clinical note','Эмнэлгийн тэмдэглэл'],['Check-up','Үзлэг'],['Assessment','Үнэлгээ'],['Follow-up','Давтан үзлэг'],['Correction','Залруулга']];
 modal(p.name+(tooth?' · '+tooth:''),select('category',T('Note type','Төрөл'),categories.map(([key,label])=>opt(key,T(key,label))).join(''))+
 '<label>'+T('Clinical note','Тэмдэглэл')+'<textarea required name="text" rows="6" maxlength="5000"></textarea></label><p>'+T('Review before signing. Saved notes are locked.','Шалгаж батална уу. Хадгалсны дараа өөрчлөх боломжгүй.')+'</p>',
 T('Sign and save','Баталж хадгалах'),async f=>{
  if(!f.text.trim())throw Error(T('Enter a note.','Тэмдэглэл оруулна уу.'));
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
 '<section class="panel" id="buildInfo"><div class="item"><div><strong data-build="installed">Oyudent Hospital</strong>'+
 '<small data-build="server"></small><small>'+T('Check GitHub for source changes and published desktop packages.','GitHub-аас кодын шинэчлэлт болон нийтэлсэн багцыг шалгана.')+'</small></div>'+
 '<button type="button" class="hbtn primary" data-build="check" disabled>'+icon('refresh')+T('Check for updates','Шинэ хувилбар шалгах')+'</button></div>'+
 '<div data-build="desktop" hidden><div class="item"><label><input data-build="auto" type="checkbox"> '+
 T('Download and prepare updates automatically on startup','Асаах үед шинэ хувилбарыг автоматаар татаж бэлдэх')+'</label>'+
 '<button type="button" class="hbtn primary" data-build="apply" hidden></button></div>'+
 '<progress data-build="progress" hidden></progress></div>'+
 '<p role="status" data-build="result"></p><input readonly hidden data-build="link" aria-label="'+T('Copy this release URL into your browser','Холбоосыг хуулж хөтөч дээр нээнэ үү')+'"></section>'+
 '<section class="panel">'+item(T('Evaluation workspace','Туршилтын орчин'),T('Use fictional data only. Imaging tools require independent professional review.','Зөвхөн жишээ өгөгдөл ашиглана уу. Хэмжилтийг мэргэжлийн хүнээр шалгуулна уу.'),btn('refresh',T('Refresh clinic data','Эмнэлгийн мэдээлэл шинэчлэх'),'','refresh'))+
 (!tour&&session.role==='admin'?item(T('Advanced workspace','Нэмэлт хэрэгслүүд'),T('Team access, Тайлан, full calendar, Smile design, gestures and advanced charting. Finish edits before switching.','Ажилтны эрх, тайлан, хуанли, инээмсэглэлийн загвар болон бусад. Солихоос өмнө хадгална уу.'),btn('classic',T('Open','Нээх'),'primary','classic')):'')+
 item(T('Display','Дэлгэц'),T('Language and appearance','Хэл, өнгө'),btn('language',mn?'English':'Монгол')+btn('dark',T('Switch theme','Өнгө солих'),'','moon'))+
 (remote&&session.role==='admin'?'<h2>'+T('Recent branch activity','Салбарын сүүлийн үйлдлүүд')+'</h2>'+meta.events.slice(0,12).map(e=>item(e.action,e.user+' · '+e.date)).join(''):'')+'</section>';
}
function handover(view){
 const ctx=context(),site=session.branch,owner=session;
 view.innerHTML=heading(T('Branch summary','Салбарын тойм'),T('Exports exclude names and pay amounts.','Экспортод нэр, цалингийн дүн орохгүй.'))+
 '<div id="handover"></div><section class="panel"><h2>'+T('Local AI draft','Дотоод AI ноорог')+'</h2><p>'+T('On request the server sends only appointment totals to its configured local Ollama model. Check the draft before use. No actions run automatically.','Хүсэлтээр зөвхөн цаг захиалгын тоог дотоод Ollama загварт илгээнэ. Нооргийг шалгана уу. Автомат өөрчлөлт хийхгүй.')+'</p>'+
 (remote?btn('draft',T('Draft visit summary','Үзлэгийн тойм бэлдэх'),'primary','assistants'):empty(T('Available on a configured clinic server.','Тохируулсан сервер шаардлагатай.')))+'<p id="draftOutput" role="status"></p></section>';
 const host=$('handover');
 const valid=()=>session===owner&&site===owner.branch&&section==='assistants'&&host.isConnected;
 const open=key=>{
  if(!valid()||busy)return;
  if(key==='schedule'){date=M.day(new Date());scheduleDoctor='';return chairView('agenda')}
  if(key==='stock'&&ctx.openStock)return ctx.openStock();
  if((key==='equipment'&&equipment())||(key==='care'&&care())){
   equipmentFocus=undefined;labMap=false;return go(key);
  }
  if(/^lab-(hold|late|today|Received)$/.test(key)&&workspace().departments.includes('lab')){
   department={tab:'lab',labFilter:key.slice(4)};return go('operations');
  }
  if(/^payroll-\d{4}-\d\d$/.test(key)&&hr()){
   hrTab='payroll';department={payrollMonth:key.slice(8)};return go('hr');
  }
  if(['workforce','payroll','attendance'].includes(key)&&hr()){hrTab=key;return go('hr')}
  if(['collections','expenses','receipts','reconcile'].includes(key)&&finance()){
   department=key==='collections'?{tab:'billing',flag:true}:{financeTab:key};
   return go('finance');
  }
  const tab=key==='collections'?'billing':key;
  if(workspace().departments.includes(tab)){department={tab,flag:true};go('operations')}
 };
 if(host)window.OyudentHandover.mount(host,{role:ctx.role,branch:site,rev,valid,lock,open,icon,t:T,e:E,
  m:ops.model(ctx),finance:finance(),hr:hr(),overview:care()&&meta.overviewAvailable,read:key=>link.api(key)}).catch(ex=>{if(valid())error(ex)});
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
  if((layoutEditor||deskPanel?.dirty?.()||deskShift?.dirty()||financeEditing())&&['nav','find','refresh','language','signout','chairView','secretary'].includes(a)&&!await canLeaveWorkspace())return;
  if(a==='language'){mn=!mn;localStorage.setItem('oyudent.language',mn?'mn':'en');return session?render():login()}
  if(a==='classic'){if(session&&session.role!=='admin')return;if(tour)return;if(!session||await askUser(T('Open the advanced workspace? Complete edits first. Shared workspaces require another sign-in.','Flutter систем нээх үү? Засварыг хадгална уу. Дахин нэвтрэх шаардлагатай.')))lock(true);return}
  if(a==='retry')return login();
  if(a==='doctorAccess'&&!session)return doctorAccess();
  if(a==='doctorLogin'&&!session&&tour)return login('');
  if(!session)return;
  if(['new','edit'].includes(a)&&!reception()&&!clinical())return;
  if(['book','arrive','cancel','missed','undoMissed','waiting'].includes(a)&&!reception())return;
  if(['start','finish','review','tooth','note','entry','plan'].includes(a)&&!clinical())return;
  if(['pay','invoice'].includes(a)&&!canBill())return;
  if(['patient','find','tab'].includes(a)&&!pages().includes('patients'))return;
  if(a==='draft'&&(!pages().includes('assistants')||section!=='assistants'))return;
  switch(a){
   case 'department':case 'priority':
    if(id==='billing'&&finance()){department={tab:id,flag:a==='priority'};go('finance');break}
    if(workspace().departments.includes(id)){
     department={tab:id,flag:a==='priority'};go('operations');
    }
    break;
   case 'waiting':directoryState={filter:'waiting'};pid=null;section='patients';render();break;
   case 'dark':dark=!dark;localStorage.setItem('oyudent.dark',dark?'yes':'no');appearance();break;
   case 'signout':lock();break;
   case 'more':moreMenu(!!$('dockExtra')?.hidden);break;
   case 'specialty':{
    // Resolve from the current signed-in profile. A dock click never attaches a chart.
    const studio=workspace().studioId;
    if(studio){
     moreMenu(false);
     await studios.action({...context(),icon},'studio',studio,'');
    }
    break;
   }
   case 'condition':
    if(id==='care'&&care()){equipmentFocus=undefined;go('care')}
    if(id==='supply'&&supply())go('supply');
    break;
   case 'nav':
    if(id==='deskMessages')flowFocus={};
    if(id==='deskPayments')paymentFocus={};
    if(id==='frontdesk'&&liveDesk())deskView={};
    labMap=false;
    if(id==='equipment'||id==='care')equipmentFocus=undefined;
    if(id==='appointments')scheduleView='agenda';
    go(id);break;
   case 'flow':openMessages({tab:id});break;
   case 'seen':if(linkedDoctor())await waitingAlert('seen',id);break;
   case 'focusLab':
    if(equipment()&&machineId(id)){labMap=false;equipmentFocus=id;go('equipment')}break;
   case 'chairView':chairView(id);break;
   case 'secretary':chairView('map',true);break;
   case 'find':find();break;
   case 'refresh':await refresh(true);break;
   case 'deskVisit':showDesk(+id);break;
   case 'reviewVisit':showReport(+id);break;
   case 'dentalDraft':clinicianDraft(+id);break;
   case 'new':register(undefined,liveDesk());break;
   case 'patientBalance':if(liveDesk()&&+id===pid)openPayments({patient:pid,filter:'due'});break;
   case 'patientCallback':if(liveDesk()&&+id===pid)openMessages({patient:pid,tab:'callbacks'});break;
   case 'repeatVisit':{
    const v=liveDesk()&&pid&&own('visits').find(v=>v.id===+id&&v.stage==='finished');
    if(v)book(pid,{doctorId:v.dentist,serviceId:c.catalog.find(s=>s.name===v.service)?.id});
    break;
   }
   case 'edit':register(patient(pid));break;
   case 'patient':openPatient(id);break;
   case 'book':book();break;
   case 'moveVisit':moveVisit(id);break;
   case 'tab':if(!pid)return;if(id==='passports')openPassports({patientId:pid});else{tab=id;render()}break;
   case 'tooth':tooth=tooth===+id?null:+id;render();break;
   case 'note':note();break;
   case 'entry':case 'plan':treatment(a==='plan');break;
   case 'review':case 'invoice':case 'pay':bill(a,id);break;
   case 'arrive':case 'start':case 'cancel':case 'missed':case 'undoMissed':case 'finish':await transition(a,id);break;
   case 'study':if(clinical())studies.inspect(context(),+id);break;
   case 'currentPhoto':if(clinical()&&chosenPhoto)await studios.action(context(),'preview',chosenPhoto,caseName);break;
   case 'file':case 'preview':case 'phone':case 'studio':case 'caseStudio':
    if(clinical())await studios.action({...context(),icon},a,id,caseName,name=>{caseName=name;chosenPhoto=null;rimView='front';render()});break;
   case 'draft':{
    const out=$('draftOutput');out.textContent=T('Preparing…','Бэлдэж байна…');b.disabled=true;
    try{const r=await link.api('briefing'+(mn?'/mn':''));out.textContent=r.draft}catch(e){out.textContent=e.message;if(e.status===401)lock()}finally{b.disabled=false}
    break;
   }
  }
 }catch(e){error(e)}
};
window.addEventListener('keydown',e=>{
 if(session&&pages().includes('appointments')&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='j'&&!editing()){
  e.preventDefault();chairView('map',true);
 }
});
window.addEventListener('keydown',e=>{if(session&&pages().includes('patients')&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!editing())find()}});
for(const type of ['pointerdown','keydown','wheel'])window.addEventListener(type,()=>{lastInput=Date.now()},{passive:true,capture:true});
function checkIdle(){if(remote&&session&&Date.now()-lastInput>=15*60000){lock();return true}return false}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!checkIdle())homeStatus()});
setInterval(()=>{if(!checkIdle()&&remote&&!document.hidden&&!(section==='overview'&&meta?.overviewAvailable&&(equipment()||supply())))refresh()},10000);
window.addEventListener('storage',e=>{if(!remote&&e.key===M.key){stale=true;syncLabel();if(!editing())refresh(true)}});
if(remote)login();
else try{
 raw=localStorage.getItem(M.key);
 if(raw==null){raw=M.encode(M.seed(true));localStorage.setItem(M.key,raw)}
 c=M.decode(raw);session={user:'Local demo',role:'admin',branch:1};meta={doctorId:null,branches:[{id:1,name:T('Main clinic','Үндсэн салбар')}]};render();
}catch(e){root.innerHTML='<div class="panel">'+E(e.message)+btn('classic','Open Flutter workspace')+'</div>'}
})();
