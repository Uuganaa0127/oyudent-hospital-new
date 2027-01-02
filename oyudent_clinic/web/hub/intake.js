/* Patient intake uses Clinic v4. Only explicit attendance outcomes contribute to the patient’s visit history. */
(function (root) {
'use strict';
const E=value=>String(value??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));

function phoneKey(value){
 const number=String(value??'').trim().replace(/[\s()+-]/g,'');
 if(!/^[0-9]{6,15}$/.test(number))return '';
 // Match local and country-prefixed Mongolian numbers without changing the saved text.
 return number.replace(/^(?:00)?976(?=\d{8}$)/,'');
}
function matches(patients,id,value){
 const key=phoneKey(value);
 return key?patients.filter(p=>p.id!==id&&phoneKey(p.phone)===key):[];
}
function prepare(patient,values,{edit,clinical,T}){
 const name=(values.name||'').trim(),phone=(values.phone||'').trim();
 if(!name||name.length>150||phone.length>30||!phoneKey(phone))
   throw Error(T('Enter a name and a phone number with 6–15 digits.','Нэр болон 6–15 оронтой утасны дугаар оруулна уу.'));
 const next={...patient,name,phone};
 if(edit&&clinical){
  for(const key of ['gender','allergies','medicalNotes','address','emergency']){
   if(typeof values[key]==='string')next[key]=values[key].trim();
  }
  next.birthDate=values.birthDate||null;
 }
 return next;
}
function registrationFields(patient,{edit,clinical,T,input,today}){
 const p=patient;
 const phone=input('phone',T('Phone number','Утасны дугаар'),p.phone,'required type="tel" inputmode="tel" maxlength="30" autocomplete="off" autofocus');
 const name=input('name',T('Full name','Овог нэр'),p.name,'required maxlength="150" autocomplete="off"');
 const personal=edit&&clinical?
  '<div class="pair">'+input('birthDate',T('Birth date','Төрсөн огноо'),p.birthDate?.slice(0,10),'type="date" max="'+today+'"')+
  input('gender',T('Gender','Хүйс'),p.gender,'maxlength="60"')+'</div>'+
  input('allergies',T('Allergies','Харшил'),p.allergies,'maxlength="400"')+
  '<label>'+T('Medical history','Өвчний түүх')+'<textarea name="medicalNotes" rows="3" maxlength="1500">'+E(p.medicalNotes)+'</textarea></label>'+
  input('address',T('Address','Хаяг'),p.address,'')+input('emergency',T('Emergency contact','Яаралтай үед холбогдох'),p.emergency,''):'';
 return phone+'<div class="intake-matches" aria-live="polite" hidden></div>'+name+personal+
  (edit?'':'<p class="intake-hint">'+T('A clinician can add medical history and check-up notes after registration.','Бүртгэсний дараа эмч өвчний түүх, үзлэгийн тэмдэглэл нэмж болно.')+'</p>');
}
function register(p,ctx){
 const {T,edit,modal,chart,patients,openPatient,save}=ctx;
 const duplicates=value=>edit&&phoneKey(p.phone)===phoneKey(value)?[]:matches(patients,p.id,value);
 const dialog=modal(edit?T('Edit profile','Мэдээлэл засах'):T('Register patient','Үйлчлүүлэгч бүртгэх'),
  registrationFields(p,ctx)+(!edit&&ctx.book?'<label class="rx-choice"><input type="checkbox" name="book" checked>'+
    T('Choose a doctor and time after registering','Бүртгэсний дараа эмч, цаг сонгох')+'</label>':''),
  edit?T('Save profile','Хадгалах'):T('Register patient','Бүртгэх'),async values=>{
   const next=prepare(p,values,ctx);
   if(duplicates(next.phone).length&&values.shared!==phoneKey(next.phone))
    throw Error(T('Open a matching patient or confirm a shared phone number.','Тохирох бүртгэлээ нээнэ үү эсвэл дундын дугаар болохыг батална уу.'));
   await save(next);
   if(dialog.open){
    if(!edit&&values.book&&ctx.book){dialog.close();ctx.book(next.id)}
    else openPatient(next.id);
   }
  });
 const field=dialog.querySelector('[name=phone]'),box=dialog.querySelector('.intake-matches');
 function checkPhone(){
  const found=duplicates(field.value);
  box.hidden=!found.length;
  box.innerHTML=!found.length?'':'<strong>'+T('This phone number is already in use','Энэ дугаар бүртгэлтэй байна')+'</strong>'+
   '<div class="intake-list">'+found.map(row=>
   '<button type="button" data-chart="'+E(row.id)+'"><span>'+E(row.name)+'<small>'+E(chart(row.id))+'</small></span><b>'+T('Open','Нээх')+' →</b></button>').join('')+'</div>'+
   '<label class="intake-share"><input type="checkbox" name="shared" value="'+phoneKey(field.value)+'" required>'+
    T('This patient shares that phone number.','Энэ үйлчлүүлэгч бусадтай нэг утасны дугаар ашигладаг.')+'</label>';
 }
 field.oninput=checkPhone;
 box.onclick=ev=>{
  const id=Number(ev.target.closest('button[data-chart]')?.dataset.chart);
  if(dialog.open&&!dialog.querySelector('[type=submit]').disabled&&duplicates(field.value).some(row=>row.id===id)){
   dialog.close();openPatient(id);
  }
 };
 checkPhone();
 return dialog;
}

function canMarkMissed(v,now=Date.now()){
 return v.stage==='booked'&&!v.checkedInAt&&!v.startedAt&&Date.parse(v.start)+v.minutes*60000<=now;
}
function attendance(visits){
 const resolved=visits.filter(v=>v.stage==='finished'||(v.stage==='cancelled'&&v.missed===true));
 resolved.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)||b.id-a.id);
 const completed=resolved.filter(v=>v.stage==='finished').length,missed=resolved.length-completed;
 return {completed,missed,rate:resolved.length?Math.round(100*completed/resolved.length):null,resolved};
}
function attendanceBanner(visits,{T,shortDate,clock,doctor,ownOnly}){
 const {completed,missed,rate,resolved}=attendance(visits);
 if(rate===null)return '';
 const title=T('Attendance history','Ирцийн түүх');
 return '<details class="intake-return"><summary><span class="att-rate">'+rate+'%</span><span><strong>'+title+
  '</strong><small>'+completed+T(' completed',' удаа ирсэн')+' · '+missed+T(' missed',' удаа ирээгүй')+' · '+
  (ownOnly?T('Your appointments only','Зөвхөн таны үзлэгүүд'):T('This branch','Энэ салбар'))+
  '</small></span><span class="att-arrow" aria-hidden="true">⌄</span></summary>'+
  '<p>'+T('Completed visits divided by completed and confirmed missed visits. Cancellations and open bookings are excluded.',
  'Дууссан үзлэгийн тоог дууссан болон ирээгүй гэж баталсан цагийн нийлбэрт хуваав. Цуцалсан болон хүлээгдэж буй цагийг тооцохгүй.')+'</p>'+
  '<div class="att-rows">'+resolved.map(v=>'<div><span>'+E(shortDate(v.start))+' · '+E(clock(new Date(v.start)))+' · '+E(doctor(v.dentist))+
   '</span><b class="pill '+(v.missed?'missed':'finished')+'">'+(v.missed?T('Missed','Ирээгүй'):T('Completed','Дууссан'))+'</b></div>').join('')+'</div></details>';
}
const api={phoneKey,matches,prepare,registrationFields,register,canMarkMissed,attendance,attendanceBanner};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentIntake=api;
})(typeof window==='undefined'?globalThis:window);
