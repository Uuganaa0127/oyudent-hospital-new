/* Equipment Care shares the signed-in hospital session and machine IDs.
   Service entries record work already done. No commands go to equipment. */
((window)=>{
'use strict';
const paths={
 other:'M4 4h16v16H4zM8 9h8m-8 4h4m4 3h.2',
 mill:'M3 4h18v16H3zM9 4v6h6V4m-3 6v3m-5 3h10',
 printer:'M5 8V3h14v5M7 16H3V8h18v8h-4M7 13h10v8H7zM17 10h1',
 furnace:'M12 3c1 5-5 6-2 11 1-4 5-4 5-7 5 4 6 12-2 14C4 22 2 12 8 8c-1 4 1 4 1 4-1-4 2-6 3-9Z',
 refresh:'M20 10a8 8 0 1 0-2 8M20 4v6h-6',
 add:'M5 12h14M12 5v14',report:'M3 21 12 3l9 18ZM12 10v4m0 3v.2',
 service:'M21 7a6 6 0 0 1-8 7L6 21l-3-3 7-7a6 6 0 0 1 7-8l-4 4 4 4Z',
 monitor:'M3 4h18v14H3zM9 21h6M12 18v3M6 11h3l2-4 2 7 2-4h3',
 edit:'m4 16 12-12 4 4L8 20H4ZM14 6l4 4',
 resolve:'M4 12l5 5L20 6',archive:'M4 9h16v11H4zM3 4h18v5H3zM10 13h4',
 plan:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5h3m3 0h2',
 history:'M3 12a9 9 0 1 1 2 6M3 6v6h6m3-5v5l4 2'
};
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
const opened=d=>d.issues.filter(i=>i.status==='open');
const rank={overdue:0,due:1,soon:2,ok:3};
const ordered=d=>d.plans.slice().sort((a,b)=>rank[a.due]-rank[b.due]);
const firstDevice=devices=>devices.find(d=>opened(d).some(i=>i.priority==='urgent'))
 ||devices.find(d=>d.plans.some(p=>rank[p.due]<2))||devices.find(d=>opened(d).length)||devices[0];
const elapsed=(p,today)=>Math.round(100*Math.max(0,Math.min(1,Math.max(
 p.days?(Date.parse(today)-Date.parse(p.baseDate))/(86400000*p.days):0,
 p.cycles?1-p.remainingCycles/p.cycles:0))));
let dispose;
function unmount(){dispose?.();dispose=null}
function mount(ctx,view){
 unmount();
 if(!['admin','lab','doctor'].includes(ctx.role))return;
 const {E,T,mn}=ctx;
 const page=document.createElement('section');
 page.className='ec-page';
 view.replaceChildren(page);
 let state=null,selected=ctx.equipmentFocus,historyLimit=6,dialog=null,busy=false,stopped=false,epoch=0;
 const alive=()=>!stopped&&page.isConnected!==false;
 const canManage=()=>state.manage&&['admin','lab'].includes(ctx.role);
 const current=()=>state.devices.find(d=>d.id===selected);
 const due={overdue:T('Overdue','Хугацаа хэтэрсэн'),due:T('Due now','Хугацаа болсон'),soon:T('Due soon','Хугацаа дөхсөн'),ok:T('On track','Хэвийн')};
 const phase={idle:T('Ready','Бэлэн'),paused:T('Paused','Түр зогссон'),running:T('Running','Ажиллаж байна'),complete:T('Complete','Дууссан'),
  fault:T('Fault','Алдаа гарлаа'),offline:T('No recent data','Шинэ мэдээлэл алга')};
 const verbs={plan:T('Add plan','Хуваарь нэмэх'),edit:T('Edit','Засах'),service:T('Record service','Үйлчилгээ бүртгэх'),
  report:T('Report issue','Асуудал мэдээлэх'),resolve:T('Resolve','Шийдвэрлэх'),archive:T('Archive','Архивлах')};
 const events={plan:T('Plan added','Хуваарь нэмсэн'),edit:T('Plan updated','Хуваарь шинэчилсэн'),service:T('Service recorded','Үйлчилгээ бүртгэсэн'),
  report:T('Issue reported','Асуудал мэдээлсэн'),resolve:T('Issue resolved','Асуудал шийдвэрлэсэн'),archive:T('Plan archived','Хуваарь архивласан')};
 const source=d=>d.mode==='simulation'?T('Demo','Туршилт'):T('Status file','Төлөвийн файл');
 const date=(s,time=false)=>Number.isFinite(Date.parse(s))?new Date(s).toLocaleString(mn?'mn-MN':'en-GB',{
  day:'numeric',month:'short',year:'numeric',...(time?{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}:{timeZone:'UTC'})
 }):'—';
 const count=(n,en,mo)=>`${n} ${T(en+(n===1?'':'s'),mo)}`;
 const cycles=n=>count(n,'cycle','мөчлөг');
 const badge=(k,label)=>`<span class="ec-badge" data-tone="${E(k)}">${E(label)}</span>`;
 const button=(action,label=verbs[action],id='',style='',target='')=>`<button type="button" data-ec="${action}" data-key="${E(id)}" id="ec-${action}-${E(id)}"
  class="ec-button ${style}" ${target?'aria-label="'+E(label+' · '+target)+'"':''}>${paths[action]?icon(action):''}${E(label)}</button>`;
 const note=value=>value?`<p class="ec-note">${E(value)}</p>`:'';
 const title=T('Equipment Care','Төхөөрөмжийн арчилгаа');
 page.innerHTML=`<div class="ec-row ec-head"><h1>${title}</h1>${button('refresh',T('Refresh','Шинэчлэх'))}</div>
  <div id="ec-alert" role="alert" hidden></div><div id="ec-board"><p role="status">${T('Loading service records…','Бүртгэл уншиж байна…')}</p></div>`;
 const alert=page.querySelector('#ec-alert'),board=page.querySelector('#ec-board');
 function setAlert(message){alert.textContent=message;alert.hidden=!message}
 function tile(d){
  const issues=opened(d),priority=issues.some(i=>i.priority==='urgent');
  const flags=['overdue','due','soon'].map(k=>{
   const n=d.plans.filter(p=>p.due===k).length;
   return n?badge(k,n+' '+due[k].toLowerCase()):'';
  }).join('')||(d.plans.length?badge('ok',due.ok):badge('',T('No plans','Хуваарь алга')));
  return `<button type="button" class="ec-device" id="ec-select-${E(d.id)}" data-ec="select" data-key="${E(d.id)}" aria-pressed="${d.id===selected}">
   <span class="ec-icon">${icon(d.type||d.id)}</span><span class="ec-summary"><strong>${E(d.name)}</strong>
   <small>${source(d)} · <span class="${d.status==='fault'?'ec-fault':''}">${E(phase[d.status])}</span></small></span>
   <span class="ec-tags">${flags}
   ${issues.length?badge(priority?'urgent':'soon',count(issues.length,'issue','асуудал')):''}</span></button>`;
 }
 function planCard(p){
  const pct=elapsed(p,state.today);
  const dayText=p.days?T(p.days===1?'Every day':`Every ${p.days} days`,`${p.days} хоног тутам`):'';
  const cycleText=p.cycles?T(p.cycles===1?(p.days?'every cycle':'Every cycle'):(p.days?'':'Every ')+cycles(p.cycles),`${p.cycles} мөчлөг тутам`):'';
  const remaining=p.remainingCycles;
  const cycleDue=remaining<0?T(`${cycles(-remaining)} over`,`${-remaining} мөчлөг хэтэрсэн`)
   :T(`${cycles(remaining)} left`,`${remaining} мөчлөг үлдсэн`);
  return `<article class="ec-record"><div class="ec-row"><h3>${E(p.title)}</h3>${badge(p.due,due[p.due])}</div>
   <small>${[dayText,cycleText].filter(Boolean).join(T(' or ',' эсвэл '))}</small>
   <div class="ec-track" data-tone="${p.due}" aria-hidden="true"><span style="width:${pct}%"></span></div>
   <div class="ec-row ec-when"><span>${T('From','Эхэлсэн')} ${date(p.baseDate)}</span>
   <strong>${[p.days?T('Due ','Хугацаа ')+date(p.nextDate):'',p.cycles?cycleDue:''].filter(Boolean).join(' · ')}</strong></div>
   ${note(p.note)}${canManage()?`<div class="ec-actions">${button('service',verbs.service,p.id,'ec-soft',p.title)}
    ${button('edit',verbs.edit,p.id,'ec-link',p.title)}${button('archive',verbs.archive,p.id,'ec-link',p.title)}</div>`:''}</article>`;
 }
 function issueCard(i){
  return `<article class="ec-record"><div class="ec-row"><h3>${E(i.title)}</h3>${i.priority==='urgent'?badge('urgent',T('Urgent','Яаралтай')):badge('soon',T('Open','Нээлттэй'))}</div>
   <small>${E(i.actor)} · ${date(i.at,true)}</small>${note(i.note)}
   ${canManage()?`<div class="ec-actions">${button('resolve',verbs.resolve,i.id,'ec-soft',i.title)}</div>`:''}</article>`;
 }
 function history(d){
  const rows=d.history.slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||b.id-a.id);
  return `<section class="ec-panel"><div class="ec-label">${icon('history')}<h2>${T('Care history','Арчилгааны түүх')}</h2></div>
   ${rows.length?`<ol class="ec-time">${rows.slice(0,historyLimit).map(item=>`<li>
    <span class="ec-dot">${icon(item.action)}</span><strong>${E(events[item.action])}</strong><small>${date(item.at,true)} · ${E(item.actor)}</small>
    <div>${E(item.title)}</div>${note(item.note)}<small>${cycles(item.cycles)}</small></li>`).join('')}</ol>`:
    `<p class="ec-empty">${T('Service records and reported issues will appear here.','Үйлчилгээ, асуудлын бүртгэл энд харагдана.')}</p>`}
   ${rows.length>historyLimit?button('more',T('Show earlier entries','Өмнөх бүртгэлийг харах'),'','ec-more'):''}</section>`;
 }
 function render(next=state){
  const focus=page.contains(document.activeElement)?document.activeElement.id:'';
  state=next;
  if(!state.devices.length){board.innerHTML=`<p>${T('No equipment available.','Төхөөрөмж алга.')}</p>`;return}
  const d=current()||firstDevice(state.devices);
  selected=d.id;
  const incidents=opened(d).sort((a,b)=>Number(b.priority==='urgent')-Number(a.priority==='urgent'));
  const plans=ordered(d);
  const panel=(k,heading,rows,empty)=>`<section class="ec-panel"><div class="ec-label">${icon(k)}<h2>${heading}</h2>
   <span class="ec-count">${rows.length}</span></div>${rows.join('')||`<p class="ec-empty">${empty}</p>`}</section>`;
  board.innerHTML=`<div class="ec-devices" role="group" aria-label="${T('Choose equipment','Төхөөрөмж сонгох')}">${state.devices.map(tile).join('')}</div>
   <div class="ec-row ec-machine">
    <div><h2>${E(d.name)}</h2><small>${source(d)} · ${cycles(d.cycles)} · ${count(d.faults,'fault','алдаа')}</small></div>
    <div class="ec-actions">${button('monitor',T('Monitor','Хяналт'))}${button('report')}
     ${canManage()?button('plan',verbs.plan,'','ec-primary'):''}</div>
   </div>
   <div class="ec-grid"><div class="ec-stack">
    ${incidents.length?panel('report',T('Open issues','Шийдээгүй асуудлууд'),incidents.map(issueCard)):''}
    ${panel('plan',T('Maintenance plans','Үйлчилгээний хуваарь'),plans.map(planCard),canManage()?
     T('Add a plan to track service by date, cycle count or both.','Хугацаа эсвэл мөчлөгийн тоогоор үйлчилгээний хуваарь нэмнэ үү.'):
     T('No maintenance plans for this machine.','Энэ төхөөрөмжид үйлчилгээний хуваарь алга.'))}
    ${!incidents.length?`<p class="ec-clear">${icon('resolve')}${T('No open issues','Шийдээгүй асуудал алга')}</p>`:''}</div>${history(d)}
   </div>`;
  if(focus)focusButton(focus);
 }
 function focusButton(id){
  (page.querySelector('#'+id)||page.querySelector('#ec-select-'+selected))?.focus({preventScroll:true});
 }
 function formContent(d,action,row){
  const plan=action==='plan'||action==='edit',report=action==='report',archive=action==='archive';
  const prompt={service:T('Record completed work. The next interval starts today at the current cycle count.','Хийсэн ажлаа бүртгэнэ үү. Дараагийн хугацаа өнөөдрөөс, мөчлөг одоогийн тооноос эхэлнэ.'),
   resolve:T('Describe the fix to close this issue.','Асуудлыг хаахын тулд хэрхэн шийдсэнээ бичнэ үү.'),
   archive:T('Remove this plan from the schedule? Past records will remain in the history.','Хуваариас хасах уу? Өмнөх бүртгэлүүд түүхэнд үлдэнэ.')};
  const interval=(name,text,max)=>`<label>${text}<input type="number" min="0" max="${max}" inputmode="numeric" name="${name}" placeholder="0" value="${E(row?.[name]||'')}"></label>`;
  const noteLabel=action==='service'?T('Work performed','Хийсэн ажил'):action==='resolve'?T('Resolution','Шийдвэрлэлт'):T('Notes (optional)','Тэмдэглэл (заавал биш)');
  return `<div class="ec-context"><strong>${E(d.name)}</strong><small>${source(d)} · ${cycles(d.cycles)}</small>
   ${row&&!plan?`<b>${E(row.title)}</b>${note(row.note)}`:''}</div>
   ${plan||report?`<label>${plan?T('Plan name','Хуваарийн нэр'):T('Issue title','Асуудлын гарчиг')}
    <input required maxlength="96" name="title" value="${E(row?.title||'')}" autofocus></label>`:`<p>${prompt[action]}</p>`}
   ${plan?`<div class="pair">${interval('days',T('Interval in days','Хоногийн зай'),3650)}
    ${interval('cycles',T('Interval in cycles','Мөчлөгийн зай'),100000)}</div>
    <small>${T('Use one or both intervals. Service is due at the first limit reached.','Аль нэг эсвэл хоёр утгыг оруулна уу. Аль түрүүлж хүрсэн хязгаараар үйлчилгээ хийнэ.')}</small>
    <label>${T('Last service or start date','Сүүлийн үйлчилгээ эсвэл эхлэх огноо')}
    <input type="date" name="baseDate" required max="${E(state.today)}" value="${E(row?.baseDate||state.today)}"></label>
    <small>${action==='edit'?T('Changing the date restarts the cycle count. Choosing today starts it now.','Огноог өөрчилбөл мөчлөгийг дахин тоолно. Өнөөдрийг сонговол одооноос тоолно.'):
    T('Choosing today starts the cycle count now. Earlier dates include the entire day.','Өнөөдрийг сонговол одооноос тоолно. Өмнөх огноонд тухайн өдрийг бүтэн тооцно.')}</small>`:''}
   ${report?`<label>${T('Priority','Зэрэглэл')}<select name="priority"><option value="normal">${T('Normal','Энгийн')}</option>
    <option value="urgent">${T('Urgent','Яаралтай')}</option></select></label>`:''}
   ${archive?'':`<label>${noteLabel}<textarea name="note" maxlength="600" rows="3" ${plan||report?'':'required autofocus'}>${E(plan?row?.note||'':'')}</textarea></label>`}`;
 }
 function payload(action,f){
  if(action==='archive')return {};
  const note=f.note.trim();
  if(action==='service'||action==='resolve'){
   if(!note)throw Error(T('Enter the work performed.','Хийсэн ажлаа оруулна уу.'));
   return {note};
  }
  const title=f.title.trim();
  if(!title)throw Error(T('Enter a title.','Гарчиг оруулна уу.'));
  if(action==='report')return {title,priority:f.priority,note};
  const days=Number(f.days),cycles=Number(f.cycles);
  if(!Number.isInteger(days)||days<0||days>3650||!Number.isInteger(cycles)||cycles<0||cycles>100000||!(days||cycles))
   throw Error(T('Enter a positive interval in days or cycles.','Хоног эсвэл мөчлөгийн эерэг утга оруулна уу.'));
  return {title,days,cycles,baseDate:f.baseDate,note};
 }
 function denied(e){
  if(e.status!==401&&e.status!==403)return false;
  unmount();ctx.error(e);return true;
 }
 function edit(action,id){
  if(!Object.hasOwn(verbs,action)||(!canManage()&&action!=='report'))return;
  const d=current(),version=state.version;
  const row=(action==='resolve'?opened(d):d.plans).find(r=>String(r.id)===id);
  if(!row&&action!=='plan'&&action!=='report')return;
  ++epoch;
  page.removeAttribute('aria-busy');
  const heading=action==='edit'?T('Edit plan','Хуваарь засах'):verbs[action];
  const ok=action==='edit'?T('Save changes','Хадгалах'):verbs[action];
  const modal=ctx.modal(heading,formContent(d,action,row),ok,async f=>{
   if(!alive()||dialog!==modal||busy)return;
   const body={action,device:d.id,mode:d.mode,version,...(row?{id:row.id}:{}),...payload(action,f)};
   const records=action==='report'?opened(d):d.plans;
   if(body.title&&records.some(item=>item!==row&&item.title.toLowerCase()===body.title.toLowerCase()))
    throw Error(T('There is already an active record with this title.','Энэ гарчигтай идэвхтэй бүртгэл байна.'));
   busy=true;
   try{
    const next=await ctx.careRequest(body);
    if(!alive())return;
    setAlert('');render(next);
    ctx.notice(events[action]);
   }catch(e){
    if(!alive()||denied(e))return;
    if(e.status!==409)throw e;
    ctx.notice(T('Equipment records changed. Review the latest data and try again.','Төхөөрөмжийн бүртгэл өөрчлөгдлөө. Шинэ мэдээллийг шалгаад дахин оролдоно уу.'));
    await refresh(true);
   }finally{busy=false}
  });
  dialog=modal;
  modal.addEventListener('close',()=>{
   if(dialog!==modal)return;
   dialog=null;
   if(alive())focusButton('ec-'+action+'-'+id);
  });
  modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  modal.addEventListener('click',e=>{if(busy&&e.target.closest('[data-do=dismiss]'))e.stopPropagation()},true);
 }
 async function refresh(force=false){
  if(!alive()||!force&&(busy||dialog||document.hidden))return;
  const token=++epoch;
  page.setAttribute('aria-busy','true');
  try{
   const data=await ctx.careRequest();
   if(!alive()||token!==epoch)return;
   setAlert('');
   if(JSON.stringify(data)!==JSON.stringify(state))render(data);
  }catch(e){
   if(!alive()||token!==epoch||denied(e))return;
   if(!state)board.innerHTML='';
   setAlert(T('Could not load care records. Information may be outdated. Try refreshing.','Бүртгэл уншиж чадсангүй. Мэдээлэл хуучирсан байж болно. Шинэчилнэ үү.'));
  }finally{if(token===epoch)page.removeAttribute('aria-busy')}
 }
 page.onclick=e=>{
  const control=e.target.closest('[data-ec]');
  if(!alive()||!control||busy||dialog)return;
  const {ec:action,key}=control.dataset;
  if(action==='refresh')return refresh(true);
  if(!state)return;
  if(action==='select'){selected=key;historyLimit=6;return render()}
  if(action==='monitor')return ctx.openMachine(selected);
  if(action==='more'){historyLimit+=6;return render()}
  edit(action,key);
 };
 const poll=()=>refresh();
 const interval=setInterval(poll,30000);
 document.addEventListener('visibilitychange',poll);
 dispose=()=>{
  stopped=true;epoch++;clearInterval(interval);document.removeEventListener('visibilitychange',poll);
  dialog?.close();dialog=null;state=null;page.remove();
 };
 return refresh(true);
}
window.OyudentCare={mount,unmount};
})(window);
