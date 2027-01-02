/* HR. Only the authenticated clinic host records payroll and attendance. */
(function(global){
'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v).toLocaleString('en-US')+' ₮';
const time=n=>Math.floor(n/60)+'h '+n%60+'m';
const now=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const btn=(k,label,p=false)=>'<button type="button" data-hr="'+E(k)+'" class="hbtn'+(p?' primary':'')+'">'+E(label)+'</button>';
const input=(k,label,v='',attr='')=>'<label>'+E(label)+'<input name="'+k+'" value="'+E(v)+'" '+attr+'></label>';
const num=(k,l,v=0,min=0,max=999999999999)=>input(k,l,v,'type="number" required step="1" min="'+min+'" max="'+max+'"');
const pick=(k,l,options,v)=>'<label>'+E(l)+'<select name="'+k+'">'+Object.entries(options).map(([key,label])=>'<option value="'+E(key)+'"'+(String(v)===key?' selected':'')+'>'+E(label)+'</option>').join('')+'</select></label>';
const pair=(...a)=>'<div class="pair">'+a.join('')+'</div>';
const info=(a,b)=>'<div><b>'+E(a)+'</b><small>'+E(b)+'</small></div>';
const note=s=>'<p class="hr-note">'+E(s)+'</p>';
const stats=items=>'<div class="hr-stats">'+items.map(([k,v])=>info(v,k)).join('')+'</div>';
const row=(parts,actions)=>'<article class="hr-item">'+parts.join('')+'<div class="actions">'+actions+'</div></article>';
const box=(title,actions,content)=>'<section class="hr-card"><div class="hrow"><h2>'+E(title)+'</h2><div class="actions">'+actions+'</div></div>'+content+'</section>';
const total=(rows,k)=>rows.reduce((a,r)=>a+r[k],0);
const calendarDays=(start,end)=>(Date.parse(end)-Date.parse(start))/86400000+1;
function balance(person,requests,year){
 let approved=0,pending=0;
 for(const r of requests){
  if(r.employee!==person.id||r.start.slice(0,4)!==year)continue;
  if(r.status==='approved')approved+=calendarDays(r.start,r.end);
  if(r.status==='pending')pending+=calendarDays(r.start,r.end);
 }
 return {approved,pending,remaining:person.leaveDays-approved};
}
function worklist(state){
 const tasks=[],today=state.today,soon=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
 const people=new Map(state.employees.map(r=>[r.id,r]));
 const doctors=new Map(state.employees.filter(r=>r.doctorId).map(r=>[r.doctorId,r]));
 const task=(priority,kind,action,name,when='')=>tasks.push({priority,kind,action,name,when});
 for(const r of state.employees){
  if(r.start>today||r.end&&r.end<today)continue;
  const edit='edit:'+r.id;
  if(r.licenseExpiry&&r.licenseExpiry<=soon){
   if(r.licenseExpiry<today)task(0,'expired',edit,r.name,r.licenseExpiry);
   else task(3,'license',edit,r.name,r.licenseExpiry);
  }else if(!r.licenseExpiry&&r.role==='doctor')task(3,'missing',edit,r.name);
  if(r.end&&r.end<=soon)task(3,'contract',edit,r.name,r.end);
 }
 for(const x of state.timesheets)if(!x.outAt)task(1,'clock','clock:'+x.id,people.get(x.employee)?.name,x.inAt);
 for(const x of state.attendance||[])if(!x.outAt)task(1,'shift','shifts',doctors.get(x.dentist)?.name||x.dentist,x.inAt);
 for(const r of state.leaveRequests){
  const clashes=state.bookingConflicts?.[r.id]?.length;
  if(r.status==='pending')task(clashes?1:2,clashes?'affected':'leave','leave:'+r.id,people.get(r.employee)?.name,r.start);
  if(r.status==='approved'&&clashes)task(0,'cover','shifts',people.get(r.employee)?.name,r.start);
 }
 for(const x of state.runs)if(['approved','draft'].includes(x.status)){
  const blocked=state.payrollBlocks?.[x.id];
  task(blocked?0:2,blocked?'blocked':x.status,'slip:'+x.id,x.name,x.month);
 }
 return tasks.sort((a,b)=>a.priority-b.priority||a.when.localeCompare(b.when));
}
function hours(r,month,state){
 const doc=r.doctorId,first=new Date(month+'-01T00:00Z'),next=new Date(first);
 next.setUTCMonth(next.getUTCMonth()+1);
 const start=Math.max(+first,Date.parse(r.start))/60000,end=Math.min(+next,r.end?Date.parse(r.end)+86400000:Infinity)/60000;
 const tick=x=>Date.parse(x.slice(0,16)+'Z')/60000;
 let minutes=0,overtime=0,open=false;
 const logs=state.timesheets.filter(x=>x.employee===r.id);
 if(doc)logs.push(...state.attendance.filter(x=>x.dentist===doc));
 for(const x of logs){
  const from=tick(x.inAt);
  if(!x.outAt){if(from<end)open=true;continue}
  const to=tick(x.outAt),a=Math.max(start,from),b=Math.min(end,to);
  if(b<=a)continue;
  const extra=Math.max(0,b-Math.max(a,to-(x.overtime||0)));
  minutes+=b-a-extra;overtime+=extra;
 }
 return {minutes,overtime,open};
}
function csv(runs){
 const keys=['month','name','minutes','overtime','base','overtimePay','bonus','gross','advance','deductions','net','status'];
 const esc=v=>{let s=String(v??'').replace(/[\t\r\n]+/g,' ');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 return '\uFEFF'+[keys,...runs.filter(r=>r.status!=='cancelled').map(r=>keys.map(k=>r[k]))].map(a=>a.map(esc).join(',')).join('\r\n');
}
let dispose;
function unmount(){dispose?.();dispose=null}
function mount(ctx,root){
 unmount();
 const t=(a,b)=>ctx.mn?b:a;
 if(ctx.role!=='admin'){root.textContent=t('Administrator access required.','Админ эрх шаардлагатай.');return}
 const tabs={people:t('Staff','Ажилтнууд'),doctors:t('Doctors','Эмч нар'),workforce:t('Leave','Чөлөө'),shifts:t('Doctor shifts','Эмчийн ээлж'),attendance:t('Time log','Ирц'),payroll:t('Payroll','Цалин')};
 const roles={doctor:t('Doctor','Эмч'),assistant:t('Assistant','Туслах'),nurse:t('Nurse','Сувилагч'),reception:t('Reception','Хүлээн авах'),billing:t('Finance','Санхүү'),stock:t('Inventory','Агуулах'),lab:t('Lab','Лаборатори'),admin:t('Administration','Захиргаа'),other:t('Other','Бусад')};
 const stages={onboarding:t('Onboarding','Шинэ ажилтан'),active:t('Active','Ажиллаж буй'),offboarding:t('Offboarding','Ажил хүлээлцэж буй'),departed:t('Departed','Гарсан')};
 const statuses={draft:t('Draft','Ноорог'),approved:t('Approved','Баталсан'),paid:t('Paid','Олгосон'),cancelled:t('Cancelled','Цуцалсан')};
 const basis={monthly:t('Monthly','Сарын'),hourly:t('Hourly','Цагийн')},save=t('Save','Хадгалах'),add=t('Add employee','Ажилтан нэмэх');
 let state,dialog,active=true,busy=false,month,year,tab=Object.hasOwn(tabs,ctx.hrTab)?ctx.hrTab:'people';
 const shell=document.createElement('section');shell.className='hr-space';root.replaceChildren(shell);
 shell.innerHTML='<header class="hrow heading"><h1>'+t('Human resources','Хүний нөөц')+'</h1>'+btn('refresh',t('Refresh','Шинэчлэх'))+'</header><nav class="hr-tabs">'+Object.entries(tabs).map(([k,l])=>btn(k,l)).join('')+'</nav><div role="status" class="hr-status"></div><div class="hr-host"></div>';
 const host=shell.querySelector('.hr-host'),notice=shell.querySelector('.hr-status');
 const alive=()=>active&&shell.isConnected;
 function close(){dialog?.close();dialog?.remove();dialog=null}
 dispose=()=>{active=false;close();shell.remove();state=null};
 function activity(on){
  busy=on;shell.setAttribute('aria-busy',String(on));host.inert=on;
  shell.querySelectorAll('.hr-tabs button,[data-hr=refresh]').forEach(b=>b.disabled=on);
  if(dialog)dialog.inert=on;
 }
 async function request(action,p){
  if(!alive()||busy)return;
  activity(true);notice.textContent=action?'':t('Loading…','Уншиж байна…');
  try{
   const table=action==='contract'?'employees':action==='leave'?'leaveRequests':null;
   if(table){await ctx.commit(table,[p]);if(!alive())return}
   const fresh=await ctx.hrRequest(action&&!table?{action,revision:state.revision,version:state.version,...p}:undefined);
   if(!alive())return;
   state=fresh;
   const currentMonth=state.today.slice(0,7),target=ctx.payrollMonth;
   if(!month)month=typeof target==='string'&&/^\d{4}-(0[1-9]|1[012])$/.test(target)&&
    target>='1900-01'&&target<=currentMonth?target:currentMonth;
   year=year||state.today.slice(0,4);close();render();
   notice.textContent=action?t('Saved','Хадгаллаа'):'';
  }catch(err){
   if(alive())(dialog?.querySelector('[role=alert]')||notice).textContent=err.message||t('Refresh and try again.','Шинэчлээд дахин оролдоно уу.');
  }finally{if(alive())activity(false)}
 }
 function modal(title,body,label,submit){
  close();const d=document.createElement('dialog');d.className='hmodal hr-modal';d.setAttribute('aria-label',title);
  d.innerHTML='<form autocomplete="off"><div class="hrow"><h2>'+E(title)+'</h2>'+btn('close',t('Close','Хаах'))+'</div>'+body+'<div role="alert"></div>'+(label?'<button class="hbtn primary" type="submit">'+E(label)+'</button>':'')+'</form>';
  dialog=d;document.body.append(d);const form=d.firstChild;
  d.querySelector('[data-hr=close]').onclick=()=>{if(!busy)close()};
  d.oncancel=ev=>{if(busy)ev.preventDefault()};
  d.onclose=()=>{if(dialog===d)dialog=null;d.remove()};
  form.onsubmit=ev=>{ev.preventDefault();if(submit&&!busy&&alive()&&d===dialog&&d.open)submit(Object.fromEntries(new FormData(form)),form)};
  d.showModal();return form;
 }
 const person=id=>state.employees.find(r=>r.id===id);
 const profile=id=>state.profiles.find(r=>r.employee===id)||{};
 function render(startInvite=false){
  shell.querySelectorAll('.hr-tabs button').forEach(b=>{if(b.dataset.hr===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  host.replaceChildren();
  if(tab==='workforce')leave();
  if(tab==='shifts')ctx.renderShifts(host);
  if(tab==='doctors')ctx.renderDoctors(host,startInvite);
  if(tab==='people')people();
  if(tab==='attendance')attendance();
  if(tab==='payroll')payroll();
 }
 const contractLabel=t('Employment','Ажлын гэрээ'),details=t('Profile','Хувийн мэдээлэл'),clockIn=t('Clock in','Ирсэн'),clockOut=t('Clock out','Тарсан'),draft=t('Create draft','Ноорог үүсгэх');
 const stamp=x=>x?x.slice(0,16).replace('T',' '):'—';
 const empty=()=>note(t('No entries yet.','Бүртгэл алга.'));
 const picker=()=>input('month',t('Month','Сар'),month,'type="month" required min="1900-01" max="'+E(state.today.slice(0,7))+'"');
 const current=r=>r.start<=state.today&&(!r.end||r.end>=state.today);
 function nextActions(tasks){
  if(!tasks.length)return '';
  const labels={
   expired:t('License date passed','Лицензийн хугацаа дууссан'),
   license:t('License due within 30 days','Лиценз 30 хоногт дуусна'),
   missing:t('Missing license date','Лицензийн огноо дутуу'),
   contract:t('Contract ends within 30 days','Гэрээ 30 хоногт дуусна'),
   clock:t('Open staff shift','Ажилтны нээлттэй ээлж'),shift:t('Open doctor shift','Эмчийн нээлттэй ээлж'),
   leave:t('Leave request','Чөлөөний хүсэлт'),affected:t('Leave affects appointments','Чөлөө үзлэгтэй давхцсан'),
   cover:t('Approved leave overlaps bookings','Баталсан чөлөө үзлэгтэй давхцсан'),
   draft:t('Review draft payslip','Цалингийн ноорог хянах'),approved:t('Check payment status','Олголтыг нягтлах'),
   blocked:t('Payroll needs correction','Цалин засварлах шаардлагатай')
  };
  const actions={clock:clockOut,shifts:tabs.shifts,edit:contractLabel,leave:tabs.workforce,slip:tabs.payroll};
  const line=x=>'<div class="hr-task" data-priority="'+x.priority+'">'+info(x.name,stamp(x.when))+
   '<span>'+E(labels[x.kind])+'</span>'+btn(x.action,actions[x.action.split(':')[0]])+'</div>';
  const more=tasks.length>3?'<details class="hr-more"><summary>'+t('More tasks','Бусад ажил')+' · '+(tasks.length-3)+'</summary>'+tasks.slice(3).map(line).join('')+'</details>':'';
  return box(t('Needs attention','Анхаарах ажил')+' · '+tasks.length,'',tasks.slice(0,3).map(line).join('')+more);
 }
 function people(){
  const list=state.employees,tasks=worklist(state);
  host.innerHTML=stats([[t('Active contracts','Идэвхтэй гэрээ'),list.filter(current).length],
   [t('Open shifts','Нээлттэй ээлж'),tasks.filter(x=>['clock','shift'].includes(x.kind)).length],
   [t('Pending leave','Чөлөөний хүсэлт'),state.leaveRequests.filter(x=>x.status==='pending').length],
   [t('Unpaid payslips','Олгоогүй цалин'),tasks.filter(x=>x.action.startsWith('slip:')).length]])+nextActions(tasks)+
   box(t('Team directory','Ажилтны лавлах'),btn('invite',t('Invite doctor','Эмч урих'))+btn('new',add,true),
    note(t('After a doctor accepts, link them under Add employee or Employment.','Эмч урилгаа зөвшөөрсний дараа Ажилтан нэмэх эсвэл Ажлын гэрээ хэсэгт холбоно уу.'))+
    input('search',t('Search by name, role or department','Нэр, үүрэг эсвэл хэлтсээр хайх'),'','type="search"')+'<div data-list></div>');
  const field=host.querySelector('[name=search]');
  field.oninput=()=>{
   const q=field.value.trim().toLowerCase();
   host.querySelector('[data-list]').innerHTML=list.filter(r=>[r.name,roles[r.role],profile(r.id).department,profile(r.id).title].join(' ').toLowerCase().includes(q)).map(r=>{
    const p=profile(r.id);
    return row([info(r.name,[roles[r.role],p.department,p.title].filter(Boolean).join(' · ')),info(current(r)?stages[p.stage||'active']:r.start>state.today?t('Upcoming','Удахгүй'):t('Ended','Дууссан'),r.start+' — '+(r.end||'∞')),info(money(r.rate),basis[r.payType])],btn('edit:'+r.id,contractLabel)+btn('profile:'+r.id,details));
   }).join('')||note(list.length?t('No results','Олдсонгүй'):t('Add the first employee to manage time and pay.','Ирц, цалин бүртгэхийн тулд ажилтан нэмнэ үү.'));
  };field.oninput();
 }
 const leaveLabel=t('Request leave','Чөлөө хүсэх'),reject=t('Reject','Татгалзах');
 const days=n=>n+' '+t('days','хоног');
 const span=r=>r.start+' – '+r.end+' · '+days(calendarDays(r.start,r.end));
 const bookings=r=>state.bookingConflicts?.[r.id]||[];
 const bookingLabel=r=>bookings(r).length+' '+t(bookings(r).length===1?'affected booking':'affected bookings','давхцсан захиалга');
 const warn=s=>'<p class="hr-warning">'+E(s)+'</p>';
 function leave(){
  const people=state.employees;
  if(!people.length){
   host.innerHTML=box(tabs.workforce,btn('people',tabs.people,true),note(t('Add an employee in Staff first.','Эхлээд Ажилтнууд хэсэгт бүртгэнэ үү.')));
   return;
  }
  const requests=state.leaveRequests,pending=requests.filter(r=>r.status==='pending').sort((a,b)=>a.start.localeCompare(b.start));
  const decided=requests.filter(r=>r.status!=='pending'&&r.start.slice(0,4)===year).sort((a,b)=>b.start.localeCompare(a.start));
  const scoped=people.filter(r=>r.start.slice(0,4)<=year&&(!r.end||r.end.slice(0,4)>=year));
  const years=[year,state.today.slice(0,4),String(+state.today.slice(0,4)-1),String(+state.today.slice(0,4)+1),...requests.map(r=>r.start.slice(0,4))];
  const picker=pick('year',t('Year','Он'),Object.fromEntries(years.map(y=>[y,y])),year);
  const item=r=>row([info(person(r.employee)?.name,span(r)),info(r.status==='pending'?t('Pending','Хүлээгдэж байна'):r.status==='approved'?approveLabel:rejectedLabel,r.actor),
   bookings(r).length?warn(bookingLabel(r)):info('—',t('Booking conflicts','Цагийн давхцал'))],btn('leave:'+r.id,t('Review','Хянах'),r.status==='pending'));
  const approveLabel=t('Approved','Баталсан'),rejectedLabel=t('Rejected','Татгалзсан');
  host.innerHTML=box(t('Pending requests · all dates','Шийдээгүй хүсэлт · бүх огноо')+' · '+pending.length,'',
   pending.map(item).join('')||note(t('No requests awaiting review.','Хянах хүсэлт алга.')))+
   box(t('Annual leave balances','Жилийн амралтын үлдэгдэл'),picker,
    note(t('Both dates and weekends count. Pending days are shown separately.','Эхлэх, дуусах өдөр болон амралтын өдрүүд орно. Хүлээгдэж буй хоногийг тусад нь харуулав.'))+
    (scoped.map(r=>{
     const b=balance(r,requests,year);
     return row([info(r.name,roles[r.role]),info(b.remaining+' / '+r.leaveDays,t('Days left / allowance','Үлдсэн / нийт хоног')),
      info(days(b.approved),approveLabel+' · '+b.pending+' '+t('pending','хүлээгдэж буй'))],btn('request:'+r.id,leaveLabel));
    }).join('')||empty()))+
   box(t('Decision history','Шийдвэрийн түүх')+' · '+year,'',decided.map(item).join('')||empty());
 }
 function requestLeave(r){
  const first=[r.start,year+'-01-01'].sort().pop(),last=[r.end||year+'-12-31',year+'-12-31'].sort()[0];
  const start=state.today>=first&&state.today<=last?state.today:first;
  const dates='type="date" required min="'+E(first)+'" max="'+E(last)+'"';
  const form=modal(r.name+' · '+leaveLabel,pair(input('start',t('From','Эхлэх'),start,dates),input('end',t('Through','Дуусах'),start,dates))+
   '<div data-preview aria-live="polite"></div>'+note(t('Use a separate request for each year.','Жил бүрээр тусдаа хүсэлт илгээнэ үү.')),t('Submit request','Хүсэлт илгээх'),f=>{
    request('leave',{...f,id:state.leaveRequests.reduce((n,x)=>Math.max(n,x.id+1),1),employee:r.id,status:'pending',actor:ctx.actor});
   });
  const available=balance(r,state.leaveRequests,year).remaining;
  form.oninput=()=>{
   const a=form.elements.start.value,b=form.elements.end.value;
   const n=calendarDays(a,b),overlaps=state.leaveRequests.some(x=>x.employee===r.id&&x.status!=='rejected'&&x.start<=b&&x.end>=a);
   const error=!(n>0)?t('Check the date range.','Огноогоо шалгана уу.'):overlaps?t('These dates overlap existing leave.','Өмнөх чөлөөтэй давхцсан.'):'';
   form.elements.end.setCustomValidity(error);
   form.querySelector('[data-preview]').innerHTML=error?warn(error):stats([[t('Requested','Хүссэн'),days(n)],[t('Available','Үлдэгдэл'),days(available)]])+
    (n>available?warn(t('Approval would exceed the balance.','Батлахад амралтын үлдэгдэл хүрэлцэхгүй.')):'');
  };form.oninput();
 }
 function reviewLeave(r){
  const employee=person(r.employee),available=balance(employee,state.leaveRequests,r.start.slice(0,4)).remaining;
  const pending=r.status==='pending',enough=available>=calendarDays(r.start,r.end);
  const conflict=bookings(r).length?warn(bookingLabel(r)+' · '+bookings(r).map(stamp).join(' · ')):'';
  const body=note(span(r))+
   note(t('Available days','Үлдсэн хоног')+' · '+available+'   /   '+r.actor)+conflict+
   (conflict?note(t('Review these times in Doctor shifts. Bookings stay in place.','Эмчийн ээлж хэсэгт эдгээр цагийг шалгана уу. Захиалга хэвээр үлдэнэ.')):'');
  const title=employee.name+' · '+tabs.workforce;
  if(!pending){modal(title,body+note(r.status==='approved'?statuses.approved:t('Rejected','Татгалзсан')));return}
  const form=modal(title,body+(enough?'':warn(t('Not enough days to approve this request.','Батлахад хоног хүрэлцэхгүй байна.')))+
   '<div class="actions">'+btn('reject',reject)+(enough?btn('approve',approve,true):'')+'</div>');
  form.querySelector('.actions').onclick=e=>{
   const action=e.target.closest('[data-hr]')?.dataset.hr;
   if(action!=='reject'&&!(action==='approve'&&enough))return;
   modal(title,body+warn(t('This decision is final.','Энэ шийдвэр эцсийнх байна.')),action==='approve'?approve:reject,
    ()=>request('leave',{...r,status:action==='approve'?'approved':'rejected',actor:ctx.actor}));
  };
 }
 function contract(r={}){
  const doctors={'':t('Unlinked','Холбоогүй')};
  for(const d of ctx.clinic.doctors)if(!state.employees.some(x=>x.id!==r.id&&x.doctorId===d.id))doctors[d.id]=d.name;
  if(r.doctorId&&!doctors[r.doctorId])doctors[r.doctorId]=r.name;
  const date='type="date" min="1900-01-01" max="2100-12-31"';
  const form=modal(r.id?contractLabel:add,input('name',t('Full name','Овог нэр'),r.name,'required maxlength="100"')+
   pair(pick('role',t('Position','Албан тушаал'),roles,r.role||'other'),pick('doctorId',t('Link doctor','Эмч холбох'),doctors,r.doctorId||''))+
   pair(input('start',t('Start date','Эхлэх өдөр'),r.start||state.today,date+' required'),input('end',t('End date','Дуусах өдөр'),r.end,date))+
   pair(input('licenseExpiry',t('License expiration','Лиценз дуусах'),r.licenseExpiry,date),num('leaveDays',t('Annual leave days','Жилийн амралт (өдөр)'),r.leaveDays??15,0,366))+
   pair(pick('payType',t('Pay basis','Цалингийн хэлбэр'),basis,r.payType),num('rate',t('Rate (₮)','Цалин (₮)'),r.rate,0,999999999)),save,f=>{
    request('contract',{...f,id:r.id??state.employees.reduce((n,p)=>Math.max(n,p.id+1),1),name:f.name.trim(),role:f.doctorId?'doctor':f.role,doctorId:f.doctorId||null,end:f.end||null,licenseExpiry:f.licenseExpiry||null,rate:+f.rate,leaveDays:+f.leaveDays});
   });
  form.elements.doctorId.onchange=()=>{if(form.elements.doctorId.value)form.elements.role.value='doctor'};
  form.elements.role.onchange=()=>{if(form.elements.role.value!=='doctor')form.elements.doctorId.value=''};
 }
 function editProfile(r){
  const p=profile(r.id);
  modal(r.name,pair(input('department',t('Department','Хэлтэс'),p.department,'maxlength="100"'),input('title',t('Job title','Албан тушаал'),p.title,'maxlength="100"'))+
   pair(input('phone',t('Phone','Утас'),p.phone,'type="tel" maxlength="48"'),input('email',t('Email','Цахим шуудан'),p.email,'type="email" maxlength="160"'))+
   pair(input('contract',t('Contract reference','Гэрээний дугаар'),p.contract,'maxlength="160"'),pick('stage',t('Employment stage','Төлөв'),stages,p.stage||'active'))+
   note(t('To end employment, also set the end date under Employment.','Гэрээ дуусах өдрийг Ажлын гэрээ хэсэгт оруулна уу.')),save,f=>request('profile',{...f,employee:r.id}));
 }
 const overtime=t('Overtime (min)','Илүү цаг (мин)'),reason=t('Reason for correction','Засварын шалтгаан');
 function attendance(){
  const list=state.employees.filter(r=>!r.doctorId),logs=state.timesheets.filter(x=>!x.outAt||x.inAt.startsWith(month)||x.outAt.startsWith(month));
  host.innerHTML=box(t('Staff attendance','Ажилтны ирц'),picker()+btn('shifts',tabs.shifts),
   note(t('Use Doctor shifts for linked doctors. Open shifts appear in every month.','Холбосон эмчийн ирцийг Эмчийн ээлжид бүртгэнэ. Нээлттэй ээлж бүх сард харагдана.'))+
   (list.map(r=>{
    const x=logs.find(y=>y.employee===r.id&&!y.outAt),h=hours(r,month,state);
    return row([info(r.name,x?stamp(x.inAt):roles[r.role]),info(time(h.minutes),t('Regular','Үндсэн')),info(time(h.overtime),t('Overtime','Илүү цаг'))],x?btn('clock:'+x.id,clockOut,true):btn('start:'+r.id,clockIn+' / '+t('Log time','Ирц нэмэх')));
   }).join('')||empty()))+
   box(t('Time entries','Ирцийн түүх'),'',logs.map(x=>row([info(person(x.employee)?.name,stamp(x.inAt)+' → '+stamp(x.outAt)),info(time(x.overtime),t('Overtime','Илүү цаг'))],btn('clock:'+x.id,t('Review','Хянах')))).join('')||empty());
 }
 function clock(r,x={}){
  const attr='type="datetime-local" max="'+now()+'"';
  modal(r.name,pair(input('inAt',clockIn,x.inAt||now(),attr+' required'),input('outAt',clockOut,x.id?(x.outAt||now()):'',attr+(x.id?' required':'')))+
   num('overtime',overtime,x.overtime,0,1440)+(x.id?input('reason',reason,'','maxlength="240"'+(x.outAt?' required':'')):note(t('Leave clock out blank to start a shift.','Ээлж эхлүүлэх бол тарах цагийг хоосон үлдээнэ үү.')))+
   (x.history||[]).map(a=>note([stamp(a.inAt),stamp(a.outAt),time(a.overtime),a.reason,a.actor,a.at].filter(Boolean).join(' · '))).join(''),save,f=>request('clock',{...f,employee:r.id,id:x.id,outAt:f.outAt||null,overtime:+f.overtime}));
 }
 const gross=t('Gross pay','Нийт цалин'),net=t('Net pay','Гарт олгох'),bonus=t('Bonus','Урамшуулал'),advance=t('Advance','Урьдчилгаа'),deductions=t('Deductions','Суутгал'),approve=t('Approve','Батлах'),cancel=t('Cancel run','Цуцлах'),paid=t('Mark paid','Олгосноор тэмдэглэх');
 const runs=()=>state.runs.filter(x=>x.month===month);
 const blockers={
  contract:t('Contract, pay rate or employee details changed.','Гэрээ, цалин эсвэл ажилтны мэдээлэл өөрчлөгдсөн.'),
  open:t('Close the open shift and check the time log.','Ээлжийг хааж ирцээ шалгана уу.'),
  overlap:t('Doctor and staff time entries overlap. Correct the logs.','Эмч болон ажилтны ирц давхцсан. Ирцээ засна уу.'),
  changed:t('Time entries or approved leave changed.','Ирц эсвэл баталсан амралт өөрчлөгдсөн.')
 };
 function checkHours(r,h,slip){
  const leave=state.leaveRequests.filter(x=>x.employee===r.id&&x.status!=='rejected'&&x.start.slice(0,7)<=month&&x.end.slice(0,7)>=month);
  const pending=leave.some(x=>x.status==='pending');
  const entries=leave.map(x=>note((x.status==='pending'?t('Pending leave','Хүлээгдэж буй чөлөө'):t('Approved leave','Баталсан чөлөө'))+' · '+span(x))).join('');
  const difference=slip&&(h.minutes!==slip.minutes||h.overtime!==slip.overtime);
  return note([t('Recorded regular time','Үндсэн ирц'),time(h.minutes),t('Overtime','Илүү цаг'),time(h.overtime)].join(' · '))+
   (difference?warn(t('Payslip hours differ from closed shifts. Check adjustments and paid leave.','Цалингийн цаг хаасан ээлжээс зөрүүтэй байна. Засвар болон цалинтай чөлөөг шалгана уу.')):'')+
   (pending?warn(t('Review pending requests under Leave before finalizing pay.','Цалин батлахаас өмнө Чөлөө хэсэгт хүлээгдэж буй хүсэлтийг шалгана уу.')):'')+entries;
 }
 function payroll(){
  const all=runs(),live=all.filter(x=>x.status!=='cancelled'),payable=state.employees.filter(r=>r.start.slice(0,7)<=month&&(!r.end||r.end.slice(0,7)>=month)&&!live.some(x=>x.employee===r.id));
  const review=(x)=>row([info(x.name,statuses[x.status])+(state.payrollBlocks?.[x.id]?warn(t('Needs correction','Засвар шаардлагатай')):''),info(money(x.gross),gross),info(money(x.net),net)],btn('review:'+x.id,t('Review payslip','Цалингийн задаргаа')));
  host.innerHTML=box(t('Monthly payroll','Сарын цалин'),picker()+(live.length?btn('csv',t('Export active CSV','Идэвхтэйг CSV татах')):''),
   stats([[t('Draft net','Ноорог дүн'),money(total(live.filter(x=>x.status==='draft'),'net'))],
    [t('Approved, unpaid','Баталсан, олгоогүй'),money(total(live.filter(x=>x.status==='approved'),'net'))],
    [statuses.paid,money(total(live.filter(x=>x.status==='paid'),'net'))],
    [t('Total net','Нийт гарт олгох'),money(total(live,'net'))]])+
   note(t('Review hours, paid leave and deductions manually. This register does not file taxes or transfer funds.','Ажилласан цаг, цалинтай чөлөө, суутгалыг гараар хянана уу. Татвар тайлагнахгүй, мөнгө шилжүүлэхгүй.'))+
   (live.map(review).join('')||empty()))+
   (payable.length?box(t('Prepare payroll','Цалин бодох'),'',payable.map(r=>{
    const h=hours(r,month,state);
    const open=state.timesheets.find(x=>x.employee===r.id&&!x.outAt&&x.inAt.slice(0,7)<=month);
    return row([info(r.name,basis[r.payType]+' · '+money(r.rate)),info(time(h.minutes+h.overtime),h.open?t('Open shift','Нээлттэй ээлж'):t('Recorded time','Бүртгэсэн цаг'))],
     h.open?(open?btn('clock:'+open.id,clockOut):btn('shifts',tabs.shifts)):btn('draft:'+r.id,draft));
   }).join('')):'')+(all.length>live.length?box(statuses.cancelled,'',all.filter(x=>x.status==='cancelled').map(review).join('')):'');
 }
 function prepare(r){
  const h=hours(r,month,state);
  const form=modal(r.name+' · '+month,note(basis[r.payType]+' · '+money(r.rate)+' · '+t('Closed shifts only. Adjust regular hours for any paid leave.','Зөвхөн хаагдсан ээлж. Цалинтай чөлөөний цагийг нэмж оруулна уу.'))+
   checkHours(r,h)+pair(num('hours',t('Regular hours','Үндсэн цаг'),Math.floor(h.minutes/60),0,744),num('mins',t('Extra regular minutes','Үндсэн минут'),h.minutes%60,0,59))+
   pair(num('overtime',overtime,h.overtime,0,44640),num('premium',t('Overtime rate (%)','Илүү цаг (%)'),150,100,500))+
   (r.payType==='monthly'?num('standard',t('Hours for full monthly pay','Бүтэн сарын ажлын цаг'),160,1,744):'')+
   pair(num('bonus',bonus),num('advance',advance),num('deductions',deductions),input('note',t('Note','Тэмдэглэл'),'','maxlength="240"'))+
   '<div data-preview aria-live="polite"></div>',draft,f=>request('draft',{employee:r.id,month,minutes:60*f.hours+(+f.mins),overtime:+f.overtime,standard:+f.standard||160,premium:+f.premium,bonus:+f.bonus,advance:+f.advance,deductions:+f.deductions,note:f.note}));
  form.oninput=()=>{
   const f=Object.fromEntries(new FormData(form)),divisor=60*(+f.standard||1);
   const value=Math.round(r.rate*(60*f.hours+(+f.mins))/divisor)+Math.round(r.rate*f.overtime*f.premium/(100*divisor))+(+f.bonus);
   const takeHome=value-f.advance-f.deductions;
   form.querySelector('[data-preview]').innerHTML=stats([[gross,money(value)],[net,money(takeHome)]])+
    (takeHome<0?warn(t('Advance and deductions exceed gross pay.','Урьдчилгаа болон суутгал нийт цалингаас хэтэрсэн.')):'');
  };form.oninput();
 }
 function review(x){
  const canPay=x.status==='approved',canApprove=x.status==='draft';
  const block=state.payrollBlocks?.[x.id],r=person(x.employee);
  const live=canPay||canApprove;
  const check=block?warn(blockers[block]+' '+t('Check the original payment first. Cancel and recreate this run if necessary.','Өмнөх гүйлгээг шалгана уу. Шаардлагатай бол цуцлаад шинээр үүсгэнэ үү.')):'';
  const form=modal(x.name+' · '+month,note([statuses[x.status],basis[x.payType],money(x.rate),x.payType==='monthly'?x.standard+'h':''].filter(Boolean).join(' · '))+
   check+(live&&r?checkHours(r,hours(r,x.month,state),x):'')+
   pair(info(money(x.base),time(x.minutes)),info(money(x.overtimePay),time(x.overtime)+' × '+x.premium+'%'),info(money(x.bonus),bonus),info(money(x.advance),advance),info(money(x.deductions),deductions),info(money(x.gross),gross))+
   stats([[net,money(x.net)]])+note(x.note)+x.history.map(a=>note([statuses[a.status],a.actor,a.at,a.reference].filter(Boolean).join(' · '))).join('')+
   '<div class="actions">'+btn('print',t('Print','Хэвлэх'))+(live?btn('cancel',cancel)+(block?'':btn(canPay?'paid':'approve',canPay?paid:approve,true)):'')+'</div>');
  form.querySelector('.actions').onclick=e=>{
   const action=e.target.dataset.hr;
   if(action==='print'){window.print();return}
   if(!['paid','approve','cancel'].includes(action))return;
   const title={paid,approve,cancel}[action];
   modal(title,note([x.name,x.month,money(x.net)].join(' · '))+
    (action==='paid'?note(t('Confirm payment has already been made. This only records the payment.','Төлбөрийг хийснээ баталгаажуулна уу. Зөвхөн төлбөрийг бүртгэнэ.')):'')+
    input('reference',action==='paid'?t('Payment reference','Гүйлгээний дугаар'):t('Note','Тэмдэглэл'),'','maxlength="240"'+(action==='paid'?' required':'')),title,f=>request(action,{id:x.id,reference:f.reference}));
  };
 }
 shell.onchange=e=>{
  if(e.target.name==='year'&&tab==='workforce'){year=e.target.value;render();return}
  if(e.target.name==='month'&&['attendance','payroll'].includes(tab)){
   if(!e.target.validity.valid||!/^\d{4}-(0[1-9]|1[012])$/.test(e.target.value))return;
   month=e.target.value;render();
  }
 };
 shell.onclick=e=>{
  const key=e.target.closest('[data-hr]')?.dataset.hr;
  if(!key||busy||!alive())return;
  if(host.querySelector('[data-invite-busy][aria-busy=true]'))return;
  if(host.querySelector('[data-invite-busy]')&&!confirm(t('Leave this page and discard the open invitation or code?','Нээлттэй урилга эсвэл кодыг хааж гарах уу?')))return;
  if(key==='refresh')return request();
  if(!state)return;
  const [k,s]=key.split(':'),id=+s;
  notice.textContent='';
  if(Object.hasOwn(tabs,k)||k==='invite'){tab=k==='invite'?'doctors':k;ctx.onHRTab?.(tab);render(k==='invite');return}
  if(k==='new')contract();
  if(k==='edit')contract(person(id));
  if(k==='profile')editProfile(person(id));
  if(k==='request')requestLeave(person(id));
  if(k==='leave')reviewLeave(state.leaveRequests.find(x=>x.id===id));
  if(k==='slip'){
   const slip=state.runs.find(x=>x.id===id);
   month=slip.month;tab='payroll';ctx.onHRTab?.(tab);render();review(slip);
  }
  if(k==='start')clock(person(id));
  if(k==='clock'){const x=state.timesheets.find(a=>a.id===id);clock(person(x.employee),x)}
  if(k==='draft')prepare(person(id));
  if(k==='review')review(state.runs.find(a=>a.id===id));
  if(k==='csv'){
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([csv(runs())],{type:'text/csv;charset=UTF-8'}));
   a.download='Oyudent-payroll-'+month+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
 };
 return request();
}
const api=Object.freeze({mount,unmount,hours,csv,worklist,balance});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.OyudentHR=api;
})(globalThis);
