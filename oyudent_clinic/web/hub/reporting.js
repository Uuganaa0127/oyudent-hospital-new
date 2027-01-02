/* Draft branch reports for the Hospital workspace. Field names mirror
   lib/tailan/register.dart and the shared server's append-only ledgers. */
(function(root){
'use strict';
const common=typeof module!=='undefined'&&module.exports;
const M=common?require('./model.js'):root.OyudentClinic;
const english=x=>x;
const codes=/^[A-Z][0-9]{2}(?:\.[A-Z0-9]{1,4})?$/;
const treatment=['caries','pulp','apical','periodontal','hardTissue','mucosa','other'];
const actions={
 general:treatment,child:treatment,
 surgery:['primaryExtraction','permanentExtraction','implant','complication','other'],
 prosthetics:['removable','crown','bridge','veneer','inlay','onlay','implantCrown','other'],
 orthodontics:['removableAppliance','fixedAppliance','aligner','retainer','monitoring','other'],
 prevention:['education','sealant','fluoride','plaque','scaling','polish','other']
};
const kinds=Object.keys(actions);
const dmf=['decayed','filled','missing'];
const counts=['dentists','nurses','assistants','otherStaff','chairs','xray','sterilizers'];
const checks=['staffChecked','buildingChecked','equipmentChecked','infrastructureChecked'];
const labels=T=>({
 general:T('General dentistry','Нүүр амны эмчилгээ'),child:T('Paediatric dentistry','Хүүхдийн нүүр амны эмчилгээ'),
 surgery:T('Oral surgery','Нүүр амны мэс засал'),prosthetics:T('Prosthodontics','Согог засал'),
 orthodontics:T('Orthodontics','Гажиг засал'),prevention:T('Prevention','Урьдчилан сэргийлэлт'),
 decayed:T('Decayed','Цоорсон'),filled:T('Filled','Ломбодсон'),missing:T('Extracted','Авхуулсан'),
 caries:T('Caries','Цоорол'),pulp:T('Pulpitis','Зөөлцийн үрэвсэл'),apical:T('Apical periodontitis','Холбоосын үрэвсэл'),
 periodontal:T('Periodontal care','Тулгуур эдийн эмчилгээ'),hardTissue:T('Non-carious lesion','Цоорлын бус эмгэг'),
 mucosa:T('Mucosa','Салст'),primaryExtraction:T('Primary extraction','Сүүн шүд авах'),
 permanentExtraction:T('Permanent extraction','Байнгын шүд авах'),implant:T('Implant','Имплант'),
 complication:T('Extraction complication','Шүд авалтын хүндрэл'),removable:T('Removable prosthesis','Авагддаг шүдэлбэр'),
 crown:T('Crown','Бүрээс'),bridge:T('Bridge','Гүүр'),veneer:T('Veneer','Нүүрэвч'),inlay:T('Inlay','Зоомол'),
 onlay:T('Onlay / overlay','Onlay / Overlay'),implantCrown:T('Implant crown','Имплант бүрээс'),
 removableAppliance:T('Removable appliance','Авагддаг зэмсэг'),fixedAppliance:T('Fixed appliance','Авагддаггүй зэмсэг'),
 aligner:T('Aligner','Тунгалаг зэмсэг'),retainer:T('Retainer','Бэхжүүлэгч зэмсэг'),monitoring:T('Monitoring','Хяналт'),
 education:T('Counselling','Зөвлөгөө'),sealant:T('Sealant','Сийлант'),fluoride:T('Fluoride','Фторт түрхлэг'),
 plaque:T('Plaque removal','Өнгөр цэвэрлэх'),scaling:T('Scaling','Чулуу цэвэрлэх'),polish:T('Polishing','Өнгөлгөө'),other:T('Other','Бусад'),
 dentists:T('Dentists','Шүдний эмч'),nurses:T('Nurses','Сувилагч'),assistants:T('Assistants','Туслах ажилтан'),
 otherStaff:T('Other staff','Бусад ажилтан'),chairs:T('Dental chairs','Шүдний сандал'),xray:T('X-ray units','Рентген аппарат'),
 sterilizers:T('Sterilizers','Ариутгагч'),staffChecked:T('Staffing','Хүний нөөц'),buildingChecked:T('Building','Барилга'),
 equipmentChecked:T('Equipment','Тоног төхөөрөмж'),infrastructureChecked:T('Infrastructure','Дэд бүтэц'),
 kind:T('Classification','Үзлэгийн төрөл'),icd:T('Primary ICD','Үндсэн оношийн код'),tags:T('Treatment tags','Ажилбар'),
 rehabilitation:T('Oral health status','Эрүүлжсэн эсэх'),age:T('Age','Нас'),sex:T('Sex','Хүйс'),
 fallback:T('Scheduled date used','Захиалгын огноогоор тооцсон'),
 young:'5–6',twelve:'12',eighteen:'18',otherAges:T('Other ages','Бусад нас'),unknown:T('Unknown age','Нас тодорхойгүй'),
 Female:T('Female','Эмэгтэй'),Male:T('Male','Эрэгтэй'),unspecified:T('Other / unspecified','Бусад / тодорхойгүй'),
 initial:T('Initial','Анхан'),repeat:T('Repeat','Давтан'),completed:T('Completed visits','Дууссан үзлэг'),
 unique:T('Unique patients','Үйлчлүүлэгчийн тоо'),examined:T('Teeth examined','Үзсэн шүд'),pending:T('Visits to review','Шалгах үзлэг'),
 unlinked:T('Unlinked tooth entries','Үзлэгтэй холбоогүй бүртгэл'),openVisits:T('Open visits','Дуусаагүй үзлэг'),
 openShifts:T('Open shifts','Хаагаагүй ээлж'),resources:T('31 December resources','12 сарын 31-ний нөөц'),
 draft:T('Draft · not submitted','Ноорог · Илгээгээгүй'),download:T('Export draft CSV','Ноорог CSV татах')
});
function visitDay(v){return M.day(new Date(v.startedAt||v.checkedInAt||v.start))}
function ageGroup(birth,date){
 const b=birth?.slice(0,10);
 if(!b||!/^\d{4}-\d{2}-\d{2}$/.test(b)||b>date||M.day(new Date(b+'T00:00:00'))!==b)return 'unknown';
 const age=Number(date.slice(0,4))-Number(b.slice(0,4))-(date.slice(5)<b.slice(5)?1:0);
 return ({5:'young',6:'young',12:'twelve',18:'eighteen'})[age]||'otherAges';
}
function encounter(v,person,history,date){
 const info=history.at(-1),age=ageGroup(person?.birthDate,date);
 const gender=String(person?.gender||'').trim().toLowerCase();
 const sex=['male','эрэгтэй'].includes(gender)?'Male':['female','эмэгтэй'].includes(gender)?'Female':'unspecified';
 const gaps=[];
 if(!info)gaps.push('kind');
 if(!codes.test(info?.icd||''))gaps.push('icd');
 if(!info?.actions.length)gaps.push('tags');
 if(info?.rehabilitated==null)gaps.push('rehabilitation');
 if(age==='unknown')gaps.push('age');
 if(sex==='unspecified')gaps.push('sex');
 if(!v.startedAt&&!v.checkedInAt)gaps.push('fallback');
 return {v,person,date,age,sex,history,info,gaps,entries:[]};
}
function deadline(period){
 const [year,month]=period.split('-').map(Number);
 if(year<2027)return '';
 return M.day(month?new Date(year,month,2):new Date(year+1,0,10));
}
function pending(clinic){
 const people=new Map(clinic.patients.map(p=>[p.id,p])),latest=new Map();
 for(const row of M.table(clinic,'tailan')){
  if((latest.get(row.visit)?.id||0)<row.id)latest.set(row.visit,row);
 }
 return clinic.visits.filter(v=>v.stage==='finished').map(v=>{
  const prev=latest.get(v.id);
  return encounter(v,people.get(v.patient),prev&&prev.patient===v.patient?[prev]:[],visitDay(v));
 }).filter(e=>e.gaps.length).sort((a,b)=>b.date.localeCompare(a.date)||b.v.id-a.v.id).map(e=>e.v.id);
}
function summary(clinic,period=M.day(new Date()).slice(0,7)){
 if(!/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(period))throw Error('Invalid report period');
 const annual=period.length===4,year=Number(period.slice(0,4));
 const people=new Map(clinic.patients.map(p=>[p.id,p])),history=new Map(),finished=new Map();
 const unique=new Set(),rehabilitated=new Set(),doctors=new Set(),staff=new Set();
 const visits=[],byKind=Object.fromEntries(kinds.map(k=>[k,0])),byCode=new Map();
 let openVisits=0,examined=0,pending=0,classified=0,treatments=0,unlinked=0,openShifts=0,minutes=0,census=null;
 for(const row of M.table(clinic,'tailan')){
  if(!history.has(row.visit))history.set(row.visit,[]);
  history.get(row.visit).push(row);
 }
 for(const v of clinic.visits){
  if(!['arrived','finished'].includes(v.stage))continue;
  const date=visitDay(v);
  if(!date.startsWith(period))continue;
  if(v.stage==='arrived'){openVisits++;continue}
  const versions=(history.get(v.id)||[]).filter(r=>r.patient===v.patient).sort((a,b)=>a.id-b.id);
  const e=encounter(v,people.get(v.patient),versions,date);
  visits.push(e);finished.set(v.id,e);
  unique.add(v.patient);doctors.add(v.dentist);
  examined+=new Set(v.examined).size;
  if(e.gaps.length)pending++;
  if(e.info){
   classified++;byKind[e.info.kind]++;
   if(e.info.rehabilitated)rehabilitated.add(v.patient);
   if(codes.test(e.info.icd))byCode.set(e.info.icd,(byCode.get(e.info.icd)||0)+1);
  }
 }
 visits.sort((a,b)=>b.date.localeCompare(a.date)||b.v.id-a.v.id);
 for(const entry of clinic.entries){
  const e=finished.get(entry.visitId);
  if(e&&entry.patient===e.v.patient){treatments++;e.entries.push(entry)}
  else if((entry.visitId==null||e)&&M.day(new Date(entry.date)).startsWith(period))unlinked++;
 }
 for(const shift of M.table(clinic,'attendance')){
  if(!shift.inAt.startsWith(period))continue;
  if(!shift.outAt){openShifts++;continue}
  staff.add(shift.dentist);
  minutes+=Math.round((Date.parse(shift.outAt)-Date.parse(shift.inAt))/60000);
 }
 if(annual)for(const row of M.table(clinic,'annualResources')){
  if(row.year===year&&(!census||row.id>census.id))census=row;
 }
 return {period,annual,year,due:deadline(period),census,visits,completed:visits.length,pending,classified,byKind,byCode,
  examined,treatments,unique:unique.size,rehabilitated:rehabilitated.size,openVisits,unlinked,openShifts,
  minutes,staff:staff.size,doctors:doctors.size};
}
function lines(report,T=english){
 const l=labels(T),r=report,out=[],add=(group,key,value)=>out.push([group,key,value]);
 const n=fn=>r.visits.filter(fn).length;
 const activity=T('Activity','Үйл ажиллагаа'),hr=T('Doctor activity','Эмчийн ажил'),review=T('Review','Шалгах');
 for(const key of ['completed','unique','examined'])add(activity,l[key],r[key]);
 add(activity,T('Linked tooth entries','Үзлэгтэй холбосон шүдний бүртгэл'),r.treatments);
 add(activity,T('Patients marked rehabilitated','Амны хөндий эрүүлжсэн хүн'),r.rehabilitated);
 add(hr,T('Doctors with completed visits','Үзлэг дуусгасан эмч'),r.doctors);
 add(hr,T('Doctors with closed shifts','Ээлжээ хаасан эмч'),r.staff);
 add(hr,T('Closed shift minutes','Хаасан ээлжийн минут'),r.minutes);
 for(const key of ['pending','openVisits','openShifts','unlinked'])add(review,l[key],r[key]);
 for(const key of ['kind','icd','tags','rehabilitation','age','sex','fallback']){
  add(key==='fallback'?review:T('Missing or unspecified','Дутуу / тодорхойгүй'),l[key],n(e=>e.gaps.includes(key)));
 }
 add(l.kind,l.initial,n(e=>e.info?.initial===true));add(l.kind,l.repeat,n(e=>e.info?.initial===false));
 for(const key of kinds)add('ЭММ-18',l[key],r.byKind[key]);
 for(const age of ['young','twelve','eighteen','otherAges','unknown']){
  add(T('Visits by age','Үзлэг насаар'),l[age],n(e=>e.age===age));
  for(const sex of ['Female','Male','unspecified'])add(l[age],l[sex],n(e=>e.age===age&&e.sex===sex));
 }
 for(const flag of dmf)add(T('DMF flags by visit','ЦЛА үзлэгээр'),l[flag],n(e=>e.info?.dmf.includes(flag)));
 for(const k of kinds)for(const tag of actions[k]){
  const total=n(e=>e.info?.kind===k&&e.info.actions.includes(tag));
  if(total)add(l[k],l[tag],total);
 }
 for(const code of [...r.byCode.keys()].sort())add(l.icd,code,r.byCode.get(code));
 if(r.annual){
  for(const key of counts){
   const value=r.census?.[key];
   add(value==null?T('Missing count (1=yes)','Дутуу тоо (1=тийм)'):l.resources,l[key],value??1);
  }
  for(const key of checks)add(T('Reviewed (1=yes)','Хянасан (1=тийм)'),l[key],r.census?.[key]?1:0);
 }
 return out;
}
// Do not export the review queue. CSV is assembled only from branch metadata,
// fixed indicator labels, verified code syntax and numeric aggregate values.
function csv(r,branch,T=english){
 const cell=value=>{
  const clean=String(value).replace(/[\x00-\x1f]/g,' ').trim();
  return '"'+(/^[=+@-]/.test(clean)?"'":'')+clean.replace(/"/g,'""')+'"';
 };
 const prefix=[labels(T).draft,branch.name,branch.id,r.period,r.due];
 const header=[T('Status','Төлөв'),T('Clinic','Эмнэлэг'),T('Branch ID','Салбарын ID'),T('Period','Хугацаа'),
  T('Due · private clinic','Хугацаа · хувийн эмнэлэг'),T('Section','Бүлэг'),T('Indicator','Үзүүлэлт'),T('Value','Тоо')];
 return '\uFEFF'+[header.map(cell).join(','),...lines(r,T).map(([group,label,count])=>[...prefix,group,label].map(cell).join(',')+','+count)].join('\r\n')+'\r\n';
}

const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(value,label,chosen)=>'<option value="'+E(value)+'"'+(value===chosen?' selected':'')+'>'+E(label)+'</option>';
const checkbox=(key,label,checked,required=false)=>'<label class="trp-check"><input type="checkbox" name="'+key+'"'+
 (checked?' checked':'')+(required?' required':'')+'>'+label+'</label>';
const listChecks=(keys,l,chosen=[])=>keys.map(k=>checkbox(k,l[k],chosen.includes(k))).join('');
const button=(key,label,id='',cl='')=>'<button type="button" class="hbtn '+cl+'" data-rp="'+key+'" data-key="'+E(id)+'">'+label+'</button>';
const sourceRow=(ctx,e)=>!e.info&&ctx.sources?.find(row=>row.visit===e.v.id&&row.patient===e.v.patient);
const who=(ctx,e)=>ctx.clinic.doctors.find(d=>d.id===e.v.dentist)?.name||e.v.dentist;
const title=(e)=>E(e.person?.name||M.chart(e.v.patient))+' · '+M.chart(e.v.patient);
function visitDetails(ctx,e){
 const teeth=[...new Set(e.v.examined||[])];
 return '<div class="trp-details"><b>'+title(e)+'</b><small>'+e.date+' · '+E(who(ctx,e))+' · '+E(e.v.service)+'</small>'+
 (teeth.length?'<small>'+ctx.T('Teeth examined','Үзсэн шүд')+' · '+E(teeth.join(', '))+'</small>':'')+
 (e.entries.length?'<ul>'+e.entries.map(row=>'<li>'+E(M.day(new Date(row.date)))+' · #'+E(row.tooth)+' · '+E(row.service)+'</li>').join('')+'</ul>':'')+'</div>';
}
function visitRow(ctx,v,f){
 const {T,role,doctorId,clinic}=ctx;
 if(!['admin','doctor'].includes(role)||role==='doctor'&&(!doctorId||doctorId!==v.dentist)||
    v.stage!=='finished'||!clinic.visits.includes(v))throw Error(T('Choose an authorized finished visit.','Эрх бүхий дууссан үзлэг сонгоно уу.'));
 const icd=(f.icd||'').trim().toUpperCase();
 if(icd&&!codes.test(icd))throw Error(T('Check the ICD code format against the source record.','ӨОУА кодын хэлбэрийг эх баримттай тулгана уу.'));
 if(!f.confirmed||!kinds.includes(f.kind)||!['initial','repeat'].includes(f.initial)||!['','yes','no'].includes(f.rehabilitation))
  throw Error(T('Check the visit type and confirm the source.','Үзлэгийн төрөл, эх баримтыг шалгана уу.'));
 return {id:M.next(M.table(clinic,'tailan')),visit:v.id,patient:v.patient,kind:f.kind,initial:f.initial==='initial',
  rehabilitated:f.rehabilitation===''?null:f.rehabilitation==='yes',icd,dmf:dmf.filter(k=>f[k]),actions:actions[f.kind].filter(k=>f[k]),
  actor:ctx.actor,at:new Date().toISOString()};
}
function record(ctx,visit){
 const {clinic,role,doctorId,T}=ctx,l=labels(T),doctor=role==='doctor';
 const v=clinic.visits.find(v=>v.id===(visit?.id??visit));
 if(!v||v.stage!=='finished'||(role!=='admin'&&(!doctor||!doctorId||doctorId!==v.dentist)))return;
 const e=summary(clinic,visitDay(v).slice(0,7)).visits.find(e=>e.v.id===v.id);
 if(!e)return;
 const src=sourceRow(ctx,e);
 const old=e.info||src||{};
 const options=(keys,chosen)=>option('',T('Select…','Сонгох…'))+keys.map(k=>option(k,l[k],chosen)).join('');
 const actionsFor=key=>!kinds.includes(key)?'<small>'+T('Select a dental specialty first.','Эхлээд үзлэгийн төрлөө сонгоно уу.')+'</small>':
    listChecks(actions[key],l,old.kind===key?old.actions:[]);
 const history=e.history.length?'<details><summary>'+T('Previous records','Өмнөх бүртгэл')+' · '+e.history.length+'</summary>'+
   e.history.slice().reverse().map(row=>'<p class="trp-revision">'+E(row.actor)+' · '+E(M.day(new Date(row.at)))+
   '<small>'+E([l[row.kind],row.initial?l.initial:l.repeat,row.icd,...row.actions.map(k=>l[k]),...row.dmf.map(k=>l[k])].filter(Boolean).join(' · '))+
   '</small></p>').join('')+'</details>':'';
 const content=visitDetails(ctx,e)+
   (src?'<small class="trp-source">'+T('Clinician draft for verification','Эмчийн нягтлах ноорог')+' · '+E(src.actor)+' · '+E(M.day(new Date(src.at)))+'</small>':'')+
   '<small>'+T('Transcribe the clinician’s record. Leave unavailable details blank. The code check verifies format only.',
   'Эмчийн бүртгэлээс хуулна уу. Мэдээлэлгүй талбарыг хоосон үлдээнэ. Кодын хэлбэрийг л шалгана.')+'</small>'+
   '<div class="pair"><label>'+l.kind+'<select required name="kind">'+options(kinds,old.kind)+'</select></label>'+
   '<label>'+T('Visit','Үзлэг')+'<select required name="initial">'+options(['initial','repeat'],old.initial===true?'initial':old.initial===false?'repeat':'')+'</select></label></div>'+
   '<div class="pair"><label>'+l.icd+'<input name="icd" autocomplete="off" spellcheck="false" maxlength="8" value="'+E(old.icd)+'"></label>'+
   '<label>'+T('Rehabilitated','Эрүүлжсэн эсэх')+'<select name="rehabilitation">'+option('',T('Unknown','Тодорхойгүй'))+
   option('yes',T('Yes','Тийм'),old.rehabilitated===true?'yes':'')+option('no',T('No','Үгүй'),old.rehabilitated===false?'no':'')+'</select></label></div>'+
   '<fieldset><legend>'+l.tags+'</legend><div class="trp-choice" data-trp-tags>'+actionsFor(old.kind)+'</div></fieldset>'+
   '<fieldset><legend>'+T('DMF flags','ЦЛА тэмдэглэгээ')+'</legend><div class="trp-choice">'+listChecks(dmf,l,old.dmf)+'</div></fieldset>'+history+
   checkbox('confirmed',T('I checked these entries against the treatment record.','Мэдээллийг эмчилгээний бүртгэлтэй тулгаж шалгасан.'),false,true);
 const dialog=ctx.modal('ЭММ-18 · '+(doctor?T('Clinician draft','Эмчийн ноорог'):T('Visit review','Үзлэгийн хяналт')),content,
   doctor?T('Save for review','Хянуулахаар хадгалах'):e.info?T('Append correction','Залруулга нэмэх'):T('Save classification','Ангилал хадгалах'),
   f=>ctx.commit('tailan',[visitRow(ctx,v,f)]));
 dialog.classList.add('trp-modal');
 dialog.querySelector('[name=kind]').onchange=ev=>{dialog.querySelector('[data-trp-tags]').innerHTML=actionsFor(ev.target.value)};
 return dialog;
}
function censusRow(ctx,year,fields){
 const row={id:M.next(M.table(ctx.clinic,'annualResources')),actor:ctx.actor,at:new Date().toISOString(),year};
 if(ctx.role!=='admin'||!Number.isInteger(year)||year<1900||year>9999)throw Error(ctx.T('Review the census year.','Бүртгэлийн оноо шалгана уу.'));
 for(const k of counts){
  const value=String(fields[k]??'').trim();
  if(value&&!/^\d{1,6}$/.test(value))throw Error(ctx.T('Use whole counts from 0 to 999999.','0–999999 хооронд бүхэл тоо оруулна уу.'));
  row[k]=value===''?null:Number(value);
 }
 for(const k of checks)row[k]=!!fields[k];
 return row;
}
function editCensus(ctx,r){
 const {T}=ctx,l=labels(T),old=r.census||{};
 const content='<small>'+T('Count each employee once by main role. Leave unknown counts blank and use 0 only for a verified zero.',
  'Ажилтныг үндсэн үүргээр нь нэг удаа тоолно. Тодорхойгүй тоог хоосон үлдээж, баталгаажуулсан бол 0 гэж оруулна.')+'</small>'+
  '<div class="pair">'+counts.map(k=>'<label>'+l[k]+'<input name="'+k+'" type="number" min="0" max="999999" step="1" value="'+E(old[k])+'"></label>').join('')+'</div>'+
  '<fieldset><legend>'+T('Reviewed','Хянасан')+'</legend><div class="trp-choice">'+checks.map(k=>checkbox(k,l[k],old[k])).join('')+'</div></fieldset>';
 const dialog=ctx.modal(r.year+' · '+l.resources,content,T('Save census','Бүртгэл хадгалах'),
  fields=>ctx.commit('annualResources',[censusRow(ctx,r.year,fields)]));
 dialog.classList.add('trp-modal');
}
function individual(ctx,e){
 const {T}=ctx,l=labels(T),info=e.info;
 const row=(label,value)=>'<div class="trp-pair"><span>'+label+'</span><b>'+E(value||'—')+'</b></div>';
 const yes=info?.rehabilitated;
 return '<h2>ЭММ-18 · '+T('Individual visit draft','Үзлэгийн ноорог')+'</h2><p>'+E(ctx.branch.name)+' · '+l.draft+'</p>'+
  visitDetails(ctx,e)+row(l.kind,info&&l[info.kind])+row(T('Visit','Үзлэг'),info&&(info.initial?l.initial:l.repeat))+
  row(l.icd,info?.icd)+row(l.tags,info?.actions.map(k=>l[k]).join(', '))+
  row(T('DMF flags','ЦЛА тэмдэглэгээ'),info?.dmf.map(k=>l[k]).join(', '))+
  row(T('Rehabilitated','Эрүүлжсэн эсэх'),yes==null?'':yes?T('Yes','Тийм'):T('No','Үгүй'))+
  (e.gaps.length?row(T('To verify','Шалгах'),e.gaps.map(k=>l[k]).join(', ')):'')+
  '<p>'+T('Confidential working copy. Verify all entries, remaining fields and signatures in the authorized treatment record.',
  'Нууцлалтай ажлын хувилбар. Мэдээлэл, үлдсэн талбар, гарын үсгийг албан ёсны эмчилгээний бүртгэлд тулгана уу.')+'</p>';
}
function printDraft(ctx,content,title){
 const dialog=ctx.modal(title,'<section class="trp-sheet">'+content+'</section>'+button('print',ctx.T('Print draft','Ноорог хэвлэх'),'','primary'));
 dialog.classList.add('trp-modal','trp-print');
 dialog.querySelector('[data-rp=print]').onclick=()=>{
  if(!dialog.open)return;
  const paper=dialog.querySelector('.trp-sheet').cloneNode(true);
  paper.classList.add('trp-paper');
  const remove=()=>{paper.remove();root.removeEventListener('afterprint',remove);dialog.removeEventListener('close',remove)};
  document.body.append(paper);
  root.addEventListener('afterprint',remove);
  dialog.addEventListener('close',remove);
  try{root.print()}catch(error){remove();throw error}
 };
}
function exportFile(ctx,r){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([csv(r,ctx.branch,ctx.T)],{type:'text/csv;charset=utf-8'}));
 a.download='Oyudent-Tailan-'+ctx.branch.id+'-'+r.period+'-draft.csv';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

function mount(ctx,host,state={}){
 host.onclick=host.onchange=host.oninput=null;
 if(ctx.role!=='admin'){host.innerHTML='';return}
 const {T,clinic,branch}=ctx,l=labels(T),now=ctx.now||new Date(),current=M.day(now).slice(0,7);
 if(state.site!==undefined&&state.site!==branch.id){
  Object.assign(state,{visit:null,period:current,filter:'all',focus:null,page:1,q:''});
 }
 state.site=branch.id;
 if(state.visit){
  const v=clinic.visits.find(v=>v.stage==='finished'&&v.id===+state.visit);
  if(v)Object.assign(state,{period:visitDay(v).slice(0,7),filter:'all',focus:v.id,page:1,q:''});
  delete state.visit;
 }
 if(!/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(state.period||''))state.period=current;
 const r=summary(clinic,state.period),all=r.visits,annual=r.annual;
 const progress=r.completed?Math.floor(100*r.classified/r.completed):0;
 const countUnknown=counts.filter(k=>r.census?.[k]==null).length;
 const periodRule=r.due?
  T('Private clinic reminder','Хувийн эмнэлгийн санамж')+' · '+r.due+' · '+(annual?
    T('Annual return to provincial or capital health department','Жилийн тайланг аймаг, нийслэлийн ЭМГ-т'):
    T('Monthly figures to next reporting level','Сарын мэдээг дараагийн шатанд'))+' · А/123':
  T('Before 2027, confirm transitional reporting dates with your health department.','2027 оноос өмнөх тайлангийн шилжилтийн хугацааг ЭМГ-аас тодруулна уу.');
 const month=annual?(r.year===now.getFullYear()?current:r.period+'-12'):r.period;
 const sourceMap=new Map((ctx.sources||[]).map(s=>[s.visit,s]));
 const hasSource=e=>!e.info&&sourceMap.get(e.v.id)?.patient===e.v.patient;
 const nsource=all.filter(hasSource).length;
 const filters={all:T('All','Бүгд')+' '+r.completed,pending:T('To review','Шалгах')+' '+r.pending,
   sources:T('Clinician drafts','Эмчийн ноорог')+' '+nsource,done:T('No gaps','Бүрэн')+' '+(r.completed-r.pending)};
 const key=Object.hasOwn(filters,state.filter)?state.filter:'all';
 const visible=all.filter(e=>key==='all'||(key==='pending'?e.gaps.length:key==='sources'?hasSource(e):!e.gaps.length));
 if(state.focus)visible.sort((a,b)=>Number(b.v.id===state.focus)-Number(a.v.id===state.focus));
 const select=(k,label,values,chosen)=>'<select data-field="'+k+'" aria-label="'+label+'">'+Object.entries(values).map(([k,v])=>option(k,v,chosen)).join('')+'</select>';
 const toolbar='<div class="trp-toolbar"><div class="actions">'+select('mode',T('Frequency','Давтамж'),
  {month:T('Monthly','Сараар'),year:T('Annual','Жилээр')},annual?'year':'month')+
  (annual?'<input type="number" data-field="period" min="1900" max="'+now.getFullYear()+'" aria-label="'+T('Year','Он')+'" value="'+r.year+'">':
  '<input type="month" data-field="period" min="1900-01" max="'+current+'" aria-label="'+T('Month','Сар')+'" value="'+r.period+'">')+'</div><small>'+periodRule+'</small></div>';
 const review='<section class="panel"><div class="hrow"><h2>'+T('Visit review','Үзлэгийн хяналт')+'</h2>'+
  select('filter',T('Filter visits','Үзлэг шүүх'),filters,key)+'</div>'+
  '<input type="search" data-field="q" aria-label="'+T('Search by chart or patient','Карт эсвэл нэрээр хайх')+'" placeholder="'+T('Search by chart or patient','Карт эсвэл нэрээр хайх')+'" value="'+E(state.q)+'">'+
  '<div data-list aria-live="polite"></div></section>';
 const breakdown='<section class="panel"><div class="hrow"><h2>ЭММ-18</h2><strong>'+r.classified+' / '+r.completed+'</strong></div>'+
  '<small>'+T('Classified visits','Ангилсан үзлэг')+'</small><progress value="'+progress+'" max="100"></progress>'+
  kinds.map(k=>'<div class="trp-pair"><span>'+l[k]+'</span><b>'+r.byKind[k]+'</b></div>').join('')+
  '<div class="trp-pair"><span>'+T('Unclassified','Ангилаагүй')+'</span><b>'+(r.completed-r.classified)+'</b></div></section>';
 const checksPanel='<section class="panel"><h2>'+T('Before reporting','Тайлагнахын өмнө')+'</h2>'+
  ['openVisits','openShifts','unlinked'].map(k=>'<div class="trp-pair"><span>'+l[k]+'</span><b>'+r[k]+'</b></div>').join('')+
  '<small>'+T('Confirm source records, required forms and reporting entity with your health department. Small counts can identify patients. Share through approved channels only.',
   'Эх бүртгэл, шаардлагатай маягт, тайлагнах нэгжээ ЭМГ-тай тулгана уу. Цөөн тохиолдлын нууцлалыг хамгаалж, зөвшөөрсөн сувгаар хуваалцана уу.')+'</small></section>';
 const resources=annual?'<section class="panel"><h2>'+l.resources+'</h2><p>'+T('Missing counts','Дутуу тоо')+' · '+countUnknown+'<br>'+
  T('Reviews','Хяналт')+' · '+checks.filter(k=>r.census?.[k]).length+' / '+checks.length+'</p>'+button('census',T('Review resources','Нөөц шалгах'))+'</section>':'';
 host.innerHTML='<section class="trp"><header class="hrow heading"><div><h1>'+T('Health reporting','Эрүүл мэндийн тайлан')+'</h1>'+
  '<p>'+E(branch.name)+' · '+l.draft+'</p></div><div class="actions">'+button('preview',T('View totals','Нэгтгэл харах'))+button('csv',l.download,'','primary')+'</div></header>'+
  toolbar+'<div class="trp-metrics">'+['completed','unique','examined','pending'].map(k=>'<div class="panel"><small>'+l[k]+'</small><b>'+r[k]+'</b></div>').join('')+
  '</div><div class="trp-grid">'+review+'<aside class="stack">'+breakdown+resources+checksPanel+'</aside></div></section>';
 const draw=()=>{
  const q=(state.q||'').toLowerCase().trim(),size=10;
  const result=q?visible.filter(e=>[M.chart(e.v.patient),e.person?.name].some(k=>k?.toLowerCase().includes(q))):visible;
  const pages=Math.max(1,Math.ceil(result.length/size));
  state.page=Math.min(pages,Math.max(1,state.page||1));
  const start=(state.page-1)*size;
  host.querySelector('[data-list]').innerHTML=(result.slice(start,start+size).map(e=>{
   const id=e.v.id;
   return '<article class="trp-entry'+(id===state.focus?' trp-focus':'')+'"><div><b>'+title(e)+'</b><small>'+
    e.date+' · '+E(who(ctx,e))+' · '+E(e.v.service)+'</small>'+
    (hasSource(e)?'<span class="pill">'+T('Clinician draft','Эмчийн ноорог')+'</span>':'')+
    (e.info?'<small>'+l[e.info.kind]+(e.info.icd?' · '+E(e.info.icd):'')+'</small>':'')+
    (e.gaps.length?'<small class="trp-gap">'+T('Check','Шалгах')+' · '+e.gaps.map(k=>l[k]).join(', ')+'</small>':
      '<span class="pill finished">'+T('No gaps','Бүрэн')+'</span>')+'</div><div class="actions">'+
    button('edit',e.info?T('Review / correct','Хянах / засах'):T('Review','Шалгах'),id,'mini')+
    (ctx.openPatient?button('chart',T('Chart','Карт'),id,'quiet'):'')+
    button('printVisit',T('Print visit','Үзлэг хэвлэх'),id,'quiet')+'</div></article>';
  }).join('')||'<p class="empty">'+(all.length?T('No matching visits.','Тохирох үзлэг олдсонгүй.'):
   T('Finished visits appear here automatically.','Дууссан үзлэг энд автоматаар харагдана.'))+'</p>')+
   (pages>1?'<div class="hrow">'+(state.page>1?button('prev',T('Previous','Өмнөх')):'')+state.page+' / '+pages+
    (state.page<pages?button('next',T('Next','Дараах')):'')+'</div>':'');
 };
 draw();
 host.oninput=ev=>{if(ev.target.dataset.field==='q'){state.q=ev.target.value;state.page=1;draw()}};
 host.onchange=ev=>{
  const {value,dataset}=ev.target;
  if(!['period','mode','filter'].includes(dataset.field))return;
  if(dataset.field==='filter')state.filter=value;
  else{
   if(!ev.target.checkValidity()||!value){ev.target.value=r.period;return}
   state.period=dataset.field==='period'?value:value==='year'?r.period.slice(0,4):month;
   state.q='';state.filter='all';
  }
  state.page=1;state.focus=null;mount(ctx,host,state);
 };
 host.onclick=ev=>{
  const b=ev.target.closest('button[data-rp]');
  if(!b||!host.isConnected)return;
  const {rp,key}=b.dataset,e=all.find(e=>e.v.id===+key);
  if(rp==='edit'&&e)return record(ctx,e.v);
  if(rp==='chart'&&e)return ctx.openPatient(e.v.patient);
  if(rp==='printVisit'&&e)return printDraft(ctx,individual(ctx,e),T('Confidential draft','Нууцлалтай ноорог'));
  if(rp==='census'&&annual)return editCensus(ctx,r);
  if(rp==='csv')return exportFile(ctx,r);
  if(rp==='preview')return printDraft(ctx,'<h2>'+E(branch.name)+' · '+r.period+'</h2><p>'+l.draft+'</p><small>'+periodRule+'</small>'+
   lines(r,T).map(([group,label,n])=>'<div class="trp-pair"><span>'+E(group)+' · '+E(label)+'</span><b>'+n+'</b></div>').join(''),
   T('Aggregate review','Нэгтгэлийн хяналт'));
  if(rp==='next'||rp==='prev'){state.page+=rp==='next'?1:-1;draw()}
 };
}
const api={mount,record,summary,pending,lines,csv,individual,deadline,visitRow,censusRow,ageGroup};
if(common)module.exports=api;else root.OyudentReporting=api;
})(globalThis);
