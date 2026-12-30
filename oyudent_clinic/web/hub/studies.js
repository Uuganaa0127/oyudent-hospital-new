/* Only structured readings cross this boundary. Patient, case, author and file
   identity are assigned by the host, never copied from a studio message. */
(function(root){
'use strict';
const exact=(x,fields)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===fields.length&&fields.every(key=>Object.hasOwn(x,key));
const num=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const degree=v=>num(v,-90,90);
const sides=['left','right'];
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const EN=(a)=>a;
function valid(r){
 if(!r)return false;
 if(r.kind==='arch'){
  if(!exact(r,['kind','axis','tiltX','tiltY','step','distances','gap'])||
     !['+X','+Y','+Z','-X','-Y','-Z'].includes(r.axis)||
     ![r.tiltX,r.tiltY].every(v=>num(v,-30,30))||!num(r.step,0,10)||r.step<=1e-8||
     !Array.isArray(r.distances)||r.distances.length>8||
     !Array.from(r.distances).every(v=>num(v,0,4000)&&v>0))return false;
  const g=r.gap;
  if(g===null)return r.distances.length>0;
  return exact(g,['band','within','negative'])&&[.05,.1,.15,.2,.3,.5,1].includes(g.band)&&
   [g.within,g.negative].every(v=>num(v,0,4e6))&&g.within+g.negative<=4e6+0.001;
 }
 return exact(r,['kind','view','site','angle','first','sensitivity','radius'])&&
   (r.kind==='smile'?r.view==='smile':r.kind==='rim'&&['front',...sides].includes(r.view))&&
   (sides.includes(r.view)?['superior','middle','inferior'].includes(r.site):r.site==='')&&
   degree(r.angle)&&(r.first===null||degree(r.first))&&[1,2,4,8].includes(r.radius)&&
   (r.sensitivity===null||num(r.sensitivity,0,90));
}
function bind(r,files,patient,group){
 if(!valid(r)||!Array.isArray(files)||!files.every(f=>f&&Number.isSafeInteger(f.id)&&f.id>0&&
  f.patient===patient&&f.case===group))return false;
 if(r.kind!=='arch')return files.length===1&&files[0].kind==='photo';
 if(!files.every(f=>/\.stl$/i.test(f.name)))return false;
 return r.gap?files.length===2&&files[0].kind==='upper'&&files[1].kind==='lower'&&files[0].id!==files[1].id:
  files.length===1&&['upper','lower'].includes(files[0].kind);
}
function key(){
 return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
function number(v,precision=2){
 const x=v.toFixed(precision);
 return +x===0?Number(0).toFixed(precision):x;
}
const signed=v=>(+number(v)>0?'+':'')+number(v)+'°';
const separation=(a,b)=>Math.abs(((b-a+270)%180)-90);
function title(r,T=EN){
 if(r.kind==='arch')return r.gap?T('Paired STL','Хос STL'):T('STL calipers','STL хэмжилт');
 if(r.kind==='smile')return T('Smile line','Инээмсэглэлийн шугам');
 return T('Rim alignment','Хоршилтын хавтгай')+' · '+({
  left:T('Left profile','Зүүн хажуу'),right:T('Right profile','Баруун хажуу'),front:T('Front','Урд')
 })[r.view];
}
function description(r,T=EN){
 if(r.kind==='arch')return [r.axis,T('Tilt','Налуу')+' '+signed(r.tiltX)+' / '+signed(r.tiltY),
  T('Grid pitch','Торны алхам')+' '+(r.step<0.0001?r.step.toPrecision(3):number(r.step,4))+' mm',
  r.gap&&T('Band','Хязгаар')+' 0–'+number(r.gap.band)+' mm'].filter(Boolean).join(' · ');
 if(r.kind==='smile')return T('Lip corners vs pupils','Уруулын булан ба хүүхэн хараа');
 if(!r.site)return T('Fox vs interpupillary line','Фокс ба хүүхэн харааны шугам');
 return T('Fox vs Camper · Tragus ','Фокс ба Кампер · Чихний цэцэг ')+
   ({superior:T('upper','дээд'),middle:T('middle','дунд'),inferior:T('lower','доод')})[r.site];
}
function values(r,T=EN){
 if(r.kind==='arch'){
  const list=r.distances.map((v,i)=>[T('3D chord ','3D зай ')+(i+1),number(v)+' mm']);
  if(r.gap)list.unshift([T('In band','Хязгаар дотор'),number(r.gap.within)+' mm²'],
   [T('Negative projection','Сөрөг проекц'),number(r.gap.negative)+' mm²']);
  return list;
 }
 const list=[[T('Signed angle','Чиглэлтэй өнцөг'),signed(r.angle)]];
 if(r.first!==null)list.push([T('First trace','Эхний хэмжилт'),signed(r.first)],
   [T('Repeat difference','Давтан хэмжилтийн зөрүү'),number(separation(r.first,r.angle))+'°']);
 list.push([T('Sensitivity','Мэдрэг байдал')+' · '+r.radius+' px',r.sensitivity===null?T('Unbounded','Тодорхойгүй'):'±'+number(r.sensitivity)+'°']);
 return list;
}
function summary(r){
 if(!valid(r))throw Error('Invalid measurement.');
 return [title(r),description(r),...values(r).map(pair=>pair.join(' ')),'Evaluation only'].join(' · ');
}
function demoRow(input,actor,id,branchId,now=new Date()){
 const {requestId,files,report,comment}=input;
 return {id,patient:input.patient,case:input.case,category:'Studio measurement',author:actor,branchId,
  createdAt:now.toISOString(),date:now.toISOString(),text:summary(report)+(comment?'\n'+comment:''),
  study:{requestId,files,report,comment}};
}
// Compare repeat readings only on exactly the same source. The archive holds
// no landmark coordinates, so arbitrary pairs of caliper picks are never matched.
function comparable(a,b){
 if(a.patient!==b.patient||a.case!==b.case||!a.study||!b.study)return false;
 const x=a.study.report,y=b.study.report;
 if(!valid(x)||!valid(y)||x.kind!==y.kind||!Array.isArray(a.study.files)||!Array.isArray(b.study.files)||
  !same(a.study.files,b.study.files))return false;
 if(x.kind==='arch')return !!x.gap&&!!y.gap&&x.gap.band===y.gap.band&&
  ['axis','tiltX','tiltY','step'].every(k=>x[k]===y[k]);
 return x.view===y.view&&x.site===y.site&&x.radius===y.radius;
}
const stamp=(row,mn)=>new Date(row.createdAt||row.date).toLocaleString(mn?'mn-MN':'en-GB',
 {day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
function detail(r,{E,T}){
 return '<div class="studyReading"><h3>'+E(title(r,T))+'</h3><small>'+E(description(r,T))+'</small><dl>'+
  values(r,T).map(([name,value])=>'<div><dt>'+E(name)+'</dt><dd>'+E(value)+'</dd></div>').join('')+'</dl></div>';
}
function caution(r,T){
 return r.kind==='arch'?T('STL units assumed to be mm. Projected areas depend on registration and axis.','STL-ийн нэгжийг мм гэж үзсэн. Талбай нь тааруулалт, тэнхлэгээс хамаарна.'):
  T('Positive angles turn clockwise in this photo. Sensitivity reflects landmark placement only.','Зураг дээр цагийн зүүний дагуух өнцөг эерэг. Мэдрэг байдал нь зөвхөн цэгийн байрлалд хамаарна.');
}
function source(ctx,group,files){
 const {E,T,patient:p}=ctx;
 return '<div class="studySource"><strong>'+E(p.name)+' · '+E(root.OyudentClinic.chart(p.id))+'</strong><small>'+
  E(T('Case','Кейс'))+' · '+E(group)+'</small>'+files.map(f=>'<small>#'+E(f.id)+' · '+E(f.name)+'</small>').join('')+'</div>';
}
function previous(row,ctx){
 const {E,T,mn}=ctx;
 const prev=ctx.rows('history').filter(x=>x.id<row.id&&comparable(row,x)).sort((a,b)=>b.id-a.id)[0];
 if(!prev)return '';
 const r=row.study.report,o=prev.study.report;
 const delta=r.kind==='arch'?T('Absolute in-band area difference','Хязгаар доторх талбайн зөрүү')+'  '+number(Math.abs(r.gap.within-o.gap.within))+' mm²':
   T('Absolute angle difference','Өнцгийн зөрүү')+'  '+number(separation(r.angle,o.angle))+'°';
 return '<div class="studyPrior"><small>'+T('Previous reading on the same source','Ижил эх файлын өмнөх хэмжилт')+
  ' · #'+E(prev.id)+' · '+E(stamp(prev,mn))+' · '+E(prev.author)+' · '+E(values(o,T)[0][1])+'</small><b>'+E(delta)+'</b></div>';
}
function list(ctx,group){
 const {E,T,patient:p,mn}=ctx;
 const records=ctx.rows('history').filter(x=>x.patient===p.id&&x.case===group&&valid(x.study?.report)).sort((a,b)=>b.id-a.id);
 if(!records.length)return '';
 return '<section class="panel studies"><div class="hrow"><h2>'+T('Signed measurements','Баталгаажсан хэмжилт')+'</h2><span class="pill">'+records.length+'</span></div>'+
 records.map(row=>{
  const r=row.study.report,primary=values(r,T)[0];
  return '<button type="button" class="studyRow" data-do="study" data-id="'+E(row.id)+'"><span><strong>'+E(title(r,T))+
   '</strong><small>'+E(stamp(row,mn))+' · '+E(row.author)+'</small></span><span><b>'+E(primary[1])+'</b><small>'+E(primary[0])+'</small></span><span aria-hidden="true">›</span></button>';
 }).join('')+'</section>';
}
function inspect(ctx,id){
 const {E,T,mn}=ctx;
 const row=ctx.rows('history').find(x=>x.id===id&&x.patient===ctx.patient.id);
 if(!row||!valid(row.study?.report)||!Array.isArray(row.study.files))return;
 const r=row.study.report,files=row.study.files.map(n=>ctx.rows('files').find(f=>f.id===n&&f.patient===row.patient&&f.case===row.case));
 if(!bind(r,files,row.patient,row.case))throw Error(T('Source unavailable.','Эх файл олдсонгүй.'));
 const dlg=ctx.modal(T('Measurement','Хэмжилт')+' #'+row.id,source(ctx,row.case,files)+detail(r,ctx)+previous(row,ctx)+
   '<div><b>'+E(row.author)+'</b> · '+E(stamp(row,mn))+'<p class="studyComment">'+E(row.study.comment)+'</p></div>'+
   '<small>'+E(caution(r,T))+' '+T('Evaluation only.','Зөвхөн туршилтын зориулалттай.')+'</small>');
 dlg.classList.add('studyModal');
}
// One channel is created per studio opening. Keep the request key after an
// ambiguous network result. A retry uses the exact same body and author.
function channel(ctx,files,group,view){
 const {E,T}=ctx, linkId=key();
 let review=null;
 const attempts=new Map();
 const patient=ctx.patient.id,ids=files.map(f=>f.id);
 const signed=new Map();
 function receive(message){
  if(!ctx.active()||review?.open||!exact(message,['type','linkId','report'])||
    message.type!=='oyudent-study-review'||message.linkId!==linkId)return;
  const r=message.report;
  if(!bind(r,files,patient,group)||(view==='arch'?r.kind!=='arch':r.view!==view))return;
  const fingerprint=JSON.stringify(r);
  if(signed.has(fingerprint)){
   ctx.modal(T('Already signed','Баталгаажсан'),'<p>'+T('Saved to this chart','Картанд хадгалсан')+' · #'+E(signed.get(fingerprint))+'</p>');
   return;
  }
  const draft={patient,case:group,id:Infinity,study:{files:ids,report:r}};
  const confirmation=T('I checked the chart, source files and readings.','Карт, эх файл болон хэмжилтийг шалгасан.');
  const body=source(ctx,group,files)+detail(r,ctx)+previous(draft,ctx)+
   '<small>'+E(caution(r,T))+' '+T('For evaluation only. A signed record cannot be edited.','Зөвхөн туршилтад. Баталгаажсан хэмжилтийг засах боломжгүй.')+'</small>'+
   '<label>'+T('Review note · optional','Тайлбар · заавал биш')+'<textarea name="comment" maxlength="600" rows="2"></textarea></label>'+
   '<label class="studyCheck"><input required type="checkbox" name="checked">'+confirmation+'</label>'+
   '<small>'+T('Reviewer','Хянасан')+' · '+E(ctx.actor)+' · '+E(ctx.branch.name)+'</small>';
  const dlg=review=ctx.modal(T('Review for chart','Картанд хадгалах'),body,T('Sign and save','Баталж хадгалах'),async (fields,form)=>{
   if(!fields.checked||!ctx.active())throw Error(T('Check the selected patient first.','Үйлчлүүлэгчээ шалгана уу.'));
   const comment=fields.comment.trim();
   if([...comment].length>600||/<[^>]*>|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(comment))throw Error(T('Use plain text.','Энгийн текст бичнэ үү.'));
   const ref=JSON.stringify([fingerprint,comment]);
   const attempt=attempts.get(ref)||{requestId:key(),comment};
   attempts.set(ref,attempt);
   const data={patient,case:group,files:ids,report:r,comment,requestId:attempt.requestId};
   const pending=form.querySelector('textarea');
   pending.readOnly=true;
   let result;
   try{result=await ctx.sign(data,files)}
   catch(err){
    if(!ctx.active())throw err;
    if(!err.status||err.status>=500){
     form.querySelector('[type=submit]').textContent=T('Retry same submission','Дахин илгээх');
     throw Error(T('Receipt unavailable. Retry here to check the same submission, or check the chart before starting over.','Хариу ирээгүй. Ижил хүсэлтийг дахин илгээх эсвэл карт шалгана уу.'));
    }
    pending.readOnly=false;
    throw err;
   }
   if(!ctx.active())return;
   signed.set(fingerprint,result.id);
   ctx.modal(T('Saved to chart','Картанд хадгалсан'),source(ctx,group,files)+'<p>'+T('Signed measurement','Баталгаажсан хэмжилт')+' #'+E(result.id)+'</p>'+
    (result.refreshNeeded?'<p>'+T('Refresh the chart to view the saved result.','Хадгалсан хэмжилтийг харахын тулд шинэчилнэ үү.')+'</p>':''));
  });
  dlg.classList.add('studyModal');
  for(const [ref,attempt] of attempts){
   if(JSON.parse(ref)[0]===fingerprint)dlg.querySelector('textarea').value=attempt.comment;
  }
 }
 return {linkId,receive};
}
const api={valid,bind,comparable,summary,values,channel,list,inspect,demoRow,separation};
if(typeof module!=='undefined')module.exports=api;
else root.OyudentStudies=api;
})(globalThis);
