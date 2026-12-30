"use strict";
(() => {
const $ = id => document.getElementById(id);
const G=window.RimGeometry;
const strings={
  previewSmile:['Preview tooth shapes','Шүдний хэлбэр үзэх'],
  shapeTitle:['Illustrative smile preview','Инээмсэглэлийн жишээ дүрслэл'],
  shapeNotice:['Six illustrated teeth follow your lip marks. This overlay may extend beyond the lips. It cannot predict treatment results or diagnose a condition.','Уруулын цэгүүдийн дагуу зургаан шүдийг жишээгээр харуулна. Дүрс уруулын хязгаараас гарч болно. Онош тавих, эмчилгээний үр дүнг урьдчилан хэлэх боломжгүй.'],
  shapeSoft:['Rounded','Дугуй'],shapeSquare:['Square','Дөрвөлжин'],shapeTaper:['Tapered','Нарийссан'],
  holdOriginal:['Hold for original','Дарж эх зургийг үзэх'],
  shapeWidth:['Combined width','Нийт өргөн'],shapeOpacity:['Opacity','Тодрол'],
  shapeX:['Left / right','Зүүн / баруун'],shapeY:['Up / down','Дээш / доош'],
  shapeScale:['Size and position use lip width as 100%. Changes are temporary.','Уруулын өргөнийг 100% гэж тооцно. Өөрчлөлт хадгалагдахгүй.'],
  shapeReset:['Reset preview','Дахин эхлэх'],
  smile:['Smile','Инээмсэглэл'],
  smileTitle:['Smile alignment','Инээмсэглэлийн шугам'],
  smileHint:['Use a front-facing smile photo with both pupils and both lip corners in view.','Инээмсэглэсэн эгц урд зурагт хоёр хүүхэн хараа болон уруулын хоёр булан харагдах ёстой.'],
  corners:['Lip corners','Уруулын булан'],
  markLeft:['Lip corner · screen left','Уруулын булан · зүүн'],
  markRight:['Lip corner · screen right','Уруулын булан · баруун'],
  smileGuide:['Parallel through lip midpoint','Уруулын дунд цэгээр зэрэгцээ шугам татах'],
  smileCW:['Lip line clockwise from pupil line','Уруулын шугам хүүхэн харааны шугамаас цагийн зүүний дагуу'],
  smileCCW:['Lip line counterclockwise from pupil line','Уруулын шугам хүүхэн харааны шугамаас цагийн зүүний эсрэг'],
  linkedAsk:['Check the selected test case and view before opening this hospital photo. Opening it clears the marks in this view and all practice images. Measurements are never saved automatically.','Эмнэлгийн зургийг нээхийн өмнө туршилтын кейс болон харагдацыг шалгана уу. Энэ харагдацын цэг болон бүх дасгалын зураг арилна. Хэмжилт автоматаар хадгалагдахгүй.'],
  chartReview:['Review for chart','Картанд оруулахын өмнө шалгах'],
  linkedSource:['Chart photo','Картын зураг'],
  suggest:['Suggest eyes','Нүдний цэг санал болгох'],suggestSmile:['Suggest eyes & lips','Нүд, уруулын цэг'],
  fitEdge:['Fit Fox edge','Фокс ирмэг тааруулах'],
  assist:['Check landmarks','Цэгүүдийг нягтлах'],
  analyzing:['Finding landmarks on this device…','Энэ төхөөрөмж дээр цэгүүдийг хайж байна…'],
  singleFace:['One clear, front-facing face is required. Mark the points manually.','Нэг хүний тод, эгц урд зураг шаардлагатай. Цэгээ гараар тавина уу.'],
  noModel:['The local face model could not run. Place the points manually.','Дотоод нүүрний загвар ажилласангүй. Цэгээ гараар тавина уу.'],
  faceReview:['Purple marks estimate iris centers. Verify against both pupil centers before accepting.','Ягаан цэг нь солонгон бүрхэвчийн төвийн таамаг юм. Зөвшөөрөхийн өмнө хүүхэн хараатай тулгаж шалгана уу.'],
  lipsReview:['Check both iris centers and lip corners in purple. Correct the points after accepting if needed.','Нүд, уруулын ягаан цэгүүдийг нягтална уу. Зөвшөөрсний дараа цэгийг засаж болно.'],
  edgeReview:['Check the purple edge against the same border of the plate. Support','Ягаан шугам хавтангийн сонгосон ирмэгтэй давхцаж буйг шалгана уу. Тохирсон цэг'],
  weak:['No unambiguous straight edge nearby. Check the image and place marks 3–4 farther apart on the same visible edge.','Ойролцоо тод шулуун ирмэг олдсонгүй. Зургаа шалгаад 3, 4-р цэгүүдийг нэг ирмэг дээр хол тавина уу.'],
  accept:['Use suggestion','Зөвшөөрөх'],reject:['Dismiss','Хаах'],
  radius:['Point movement','Цэгийн шилжилт'],
  sensitivity:['Possible angle range','Боломжит өнцөг'],
  ambiguous:['Marks too close for this pixel radius','Энэ радиуст цэгүүд хэт ойр'],
  repeat:['Trace again','Дахин тэмдэглэх'],restore:['Restore first trace','Эхнийхийг сэргээх'],
  repeatNow:['Second trace · same image and landmarks','Хоёр дахь хэмжилт · ижил зураг, ижил цэгүүд'],
  first:['First','Эхний'],second:['Second','Хоёр дахь'],gap:['Difference','Зөрүү'],
  summary:['Save summary','Хураангуй хадгалах'],
  noPhotos:['Measurements only · No photographs','Зөвхөн хэмжилт · Зураггүй'],
  method:['How to read','Утга'],
  methods:['Point movement models the maximum displacement of each of the four marks in original image pixels. The range describes sensitivity to that assumption alone. It cannot measure the effects of camera angle, head pose or plate seating. It is not a confidence interval.\n\nTrace again hides your first set of marks. Repeat all four placements on this photo. The gap compares signed tilts, allowing for reversed endpoints. It measures repeatability on this image, not accuracy. Restore first trace replaces the second and may be undone.\n\nFor a separate smile photo, use the Smile tab and mark both pupil centers and the two corners of the lips. A lip line cannot establish the occlusal plane. Local face suggestions use iris centers as approximations. A fitted edge can follow the wrong border. Always inspect proposed points before use.','Цэгийн шилжилт нь дөрвөн тэмдэглэгээ тус бүр эх зураг дээр өгсөн пикселийн радиуст өөрчлөгдвөл өнцөг ямар хязгаарт өөрчлөгдөхийг харуулна. Камер, толгой, хавтангийн байрлалыг тооцохгүй. Итгэлцлийн интервал биш.\n\nДахин тэмдэглэхэд эхний цэгүүд нуугдана. Ижил зураг дээр дөрвөн цэгийг давтан тавина. Зөрүү нь тухайн зураг дээрх хоёр удаагийн чиглэлтэй өнцгийн ялгаа. Эхнийхийг сэргээхэд хоёр дахь нь солигдоно. Буцаах боломжтой.\n\nИнээмсэглэлийг тусдаа зурагт хэмжихдээ хоёр хүүхэн хараа, уруулын хоёр буланг тэмдэглэнэ. Уруулын шугамаар хоршилтын хавтгайг тодорхойлохгүй. Дотоод загвар солонгон бүрхэвчийн төвийг санал болгоно. Хавтангийн ирмэгийг буруу тааруулж болзошгүй тул санал болгосон цэг бүрийг нягтална уу.'],
  name:['Rim alignment','Хоршилтын хавтгай'],
  help:['How to use','Заавар'],close:['Close','Хаах'],views:['Photograph views','Зургийн байрлал'],
  front:['Front','Урд'],left:['Left profile','Зүүн хажуу'],right:['Right profile','Баруун хажуу'],
  upload:['Open photo','Зураг нээх'],empty:['Add a test photo','Туршилтын зураг нэмэх'],
  frontHint:['Use a straight-on view showing both pupils and the full front edge of the seated Fox plane.','Хоёр хүүхэн хараа болон суурилуулсан Фокс хавтангийн урд ирмэг бүхэлдээ харагдах эгц урдаас авсан зураг сонгоно.'],
  sideHint:['Use a true side view with the nasal ala, tragus and Fox plane wing visible. Choose the patient’s side, not the screen side.','Хамрын угалз, чихний цэцэг ба Фокс хавтангийн хажуу жигүүр харагдах эгц хажуугийн зураг сонгоно. Талыг үйлчлүүлэгчийн байрлалаар сонгоно.'],
  canvas:['Mark landmarks. Select a point to move it with arrow keys.','Цэг тэмдэглэнэ. Цэгийг сонгож сумтай товчоор зөөнө.'],
  example:['Practice diagram','Дасгалын зураг'],local:['Local photo','Дотоод зураг'],waiting:['No photo','Зураггүй'],
  ref0:['Interpupillary line','Хүүхэн харааны шугам'],ref1:['Camper’s line','Камперын шугам'],
  fox:['Fox plane','Фокс хавтан'],parallel:['Parallel guide','Зэрэгцээ чиглүүр'],
  difference:['Angle between lines','Шугамын хоорондох өнцөг'],
  points:['Landmarks','Тулгуур цэгүүд'],clear:['Clear points','Цэг арилгах'],
  site:['Tragus point','Чихний цэцэг'],select:['Choose site','Цэг сонгох'],
  superior:['Superior border','Дээд ирмэг'],middle:['Midpoint','Дунд цэг'],inferior:['Inferior border','Доод ирмэг'],
  showGuide:['Parallel through Fox midpoint','Фокс хавтангийн дундуур зэрэгцээ шугам'],
  png:['Save image','Зураг хадгалах'],csv:['Angles CSV','Өнцөг CSV'],
  reset:['Clear photos & return to practice','Зураг арилгаад дасгал руу буцах'],
  start:['Start blank assessment','Шинээр эхлэх'],
  undo:['Undo','Буцаах'],redo:['Redo','Дахих'],fit:['Fit image','Зургийг багтаах'],in:['Zoom in','Томруулах'],out:['Zoom out','Жижигрүүлэх'],pan:['Pan zoomed image','Томруулсан зургийг зөөх'],hide:['Toggle markings','Тэмдэглэгээ харуулах'],
  safety:['Training only · 2D comparison. No 3D position or rim height is determined.','Зөвхөн сургалтад · 2D харьцуулалт. 3D байрлал, хоршилтын өндрийг тодорхойлохгүй.'],
  privacy:['On this device · no automatic photo storage','Энэ төхөөрөмж дээр · зураг автоматаар хадгалахгүй'],
  missing:['Mark all four points to compare.','Харьцуулахын тулд дөрвөн цэгийг тэмдэглэнэ үү.'],
  short:['Separate each pair of points.','Хос цэгүүдийн зайг нэмнэ үү.'],
  cw:['Fox edge clockwise from reference','Фокс ирмэг жишгээс цагийн зүүний дагуу'],
  ccw:['Fox edge counterclockwise from reference','Фокс ирмэг жишгээс цагийн зүүний эсрэг'],
  zero:['Same projected orientation','Зураг дээр ижил чиглэлтэй'],square:['Perpendicular in this view','Энэ зураг дээр перпендикуляр'],
  mark:['Click on the image to mark','Зураг дээр тэмдэглэх цэг'],
  tip:['Drag a point, or select it and use arrow keys. Shift moves 10 pixels.','Цэгийг чирнэ үү. Эсвэл сонгоод сумаар зөөнө. Shift дарвал 10 пикселээр зөөнө.'],
  tragusHint:['Choose the tragus landmark before marking the ear.','Чихний цэгийг тэмдэглэхийн өмнө чихний цэцгийн хэсгийг сонгоно уу.'],
  ask:['Open this photo?','Зургийг нээх үү?'],
  replaceDemo:['Opening a photo clears all practice views. Use fictional test material only.','Зураг нээхэд бүх дасгалын зураг арилна. Зөвхөн туршилтын материал ашиглана уу.'],
  replace:['This replaces the image and marks for this view. Check that all views belong to the same test case.','Энэ талын зураг болон цэгүүд солигдоно. Бүх зураг нэг туршилтын тохиолдлынх эсэхийг шалгана уу.'],
  sameCase:['Check that this photo belongs to the same test case as the other views. For a different case, cancel and clear all photos first.','Энэ зураг бусад зурагтай нэг туршилтын тохиолдлынх эсэхийг шалгана уу. Өөр тохиолдол бол цуцалж, бүх зургийг эхлээд арилгана уу.'],
  ok:['Continue','Үргэлжлүүлэх'],cancel:['Cancel','Цуцлах'],done:['Done','Болсон'],
  error:['Couldn’t open this image','Энэ зургийг нээж чадсангүй'],
  formats:['Use a valid JPEG, PNG or WebP file up to 16 MB, between 96 pixels per side and 25 megapixels. Other photos are unchanged.','JPEG, PNG эсвэл WebP файл сонгоно уу. 16 МБ, 25 мегапиксел хүртэл, тал бүр нь 96 пикселээс дээш байна. Бусад зураг хэвээр үлдсэн.'],
  exportAsk:['Save the annotated photo?','Тэмдэглэгээтэй зураг хадгалах уу?'],
  exportText:['The unencrypted PNG contains the entire photo and measurements. Only save authorized test images to a private location.','Шифрлээгүй PNG файлд зураг бүхэлдээ, хэмжилтүүдтэй орно. Зөвшөөрөлтэй туршилтын зургийг хувийн байршилд хадгална уу.'],
  discard:['Clear this assessment?','Хэмжилтийг арилгах уу?'],lose:['The photos and marks in every view will be cleared from memory. Saved files are unaffected.','Бүх зураг болон цэг санах ойгоос арилна. Өмнө хадгалсан файл өөрчлөгдөхгүй.'],
  helpText:['1. Choose a frontal or side view. Open a JPEG, PNG or WebP with the Fox plate seated against the upper rim. Check the head position, camera perspective and the plate seating first.\n\n2. Frontal view — mark both pupil centers and two ends of the same straight front edge of the Fox plate. Profile — mark the inferior nasal ala, select and mark the tragus site, then mark the same edge of the side wing twice, well apart.\n\n3. The dashed line is parallel to the facial reference through the midpoint of the marked Fox edge. The large angle is the smaller separation between the two lines. Individual slopes use screen horizontal and clockwise is positive. Perspective and landmark choice can change the readings.\n\nThese photos cannot determine vertical dimension, depth, instrument seating or clinical acceptability. Chart review is available only for a photo opened from a chart. Measurements are never saved automatically. CSV exports only completed views and contains no photos.','1. Фокс хавтанг дээд хоршилтын лавт байрлуулсан эгц урд эсвэл хажуугийн JPEG, PNG, WebP зураг сонгоно. Толгой, камер, хавтангийн байрлалыг шалгана.\n\n2. Урд зурагт хоёр хүүхэн харааны төв ба хавтангийн урд ирмэгийн хоёр үзүүрийг тэмдэглэнэ. Хажуу зурагт хамрын угалзын доод ирмэг, чихний цэцгийн сонгосон цэг, хажуу жигүүрийн нэг ирмэг дээр хоорондоо зайтай хоёр цэг тэмдэглэнэ.\n\n3. Тасархай шугам нь Фокс ирмэгийн дундуур дайрч, нүүрний жишиг шугамтай зэрэгцэнэ. Том тоо нь хоёр шугамын бага өнцөг. Тус бүрийн налалтыг дэлгэцийн хэвтээ шугамтай харьцуулна. Цагийн зүүний дагуу эерэг байна.\n\nЗургаас өндөр, гүн, хавтангийн суулт, эмчилгээний тохиромжийг дүгнэхгүй. Картад автоматаар хадгалахгүй. CSV-д зөвхөн дууссан хэмжилт орно.']
};
const pointLabels=[
  [['Pupil · screen left','Зүүн талын хүүхэн хараа'],['Pupil · screen right','Баруун талын хүүхэн хараа'],['Fox · front edge A','Фокс · урд ирмэг A'],['Fox · front edge B','Фокс · урд ирмэг B']],
  [['Inferior nasal ala','Хамрын угалзын доод ирмэг'],['Tragus','Чихний цэцэг'],['Fox · wing edge A','Фокс · хажуу ирмэг A'],['Fox · wing edge B','Фокс · хажуу ирмэг B']]
];
const names=['front','left','right','smile'];
const openSmile=location.hash==='#smile'||location.hash==='#smile-mn';
let lang=+(location.hash==='#mn'||location.hash==='#smile-mn'||new URLSearchParams(location.search).get('lang')==='mn');
const t=k=>strings[k][lang], pointName=i=>smile()&&i>1?t(i===2?'markLeft':'markRight'):pointLabels[+profile()][i][lang];
const demoPoints=[[[399,308],[601,308],[207,487],[793,509]],[[318,434],[651,380],[120,529],[750,464]]];
const canvas=$('canvas'),ctx=canvas.getContext('2d');
const colors=['#45e8d0','#ffbe62'];
const fmt=n=>n===null?'—':n.toFixed(1)+'°';
const zero=()=>({img:null,first:null,refMethod:'manual',targetMethod:'manual',points:[null,null,null,null],site:'',active:0,undo:[],redo:[],zoom:1,panX:0,panY:0});
let views=names.map(zero), view=openSmile?3:0, practice=!openSmile, seq=0, drag=null,pan=false,hidden=false;
const current=()=>views[view];
const ready=v=>v.img && G.measure(v.points).absolute!==null;
const prompt=(title,body,confirm=true,viewName='')=>new Promise(resolve=>{
  const m=$('modal');
  $('modalTitle').textContent=t(title)+(viewName?' · '+t(viewName):'');$('message').textContent=t(body);
  $('cancel').hidden=!confirm;$('cancel').textContent=t('cancel');$('ok').textContent=t(confirm?'ok':'done');
  m.returnValue='';m.onclose=()=>resolve(m.returnValue==='ok');
  $('cancel').onclick=()=>m.close('cancel');$('ok').onclick=()=>m.close('ok');m.showModal();
});
function translate(){
  document.documentElement.lang=lang?'mn':'en';
  for(const el of document.querySelectorAll('[data-t]'))el.textContent=t(el.dataset.t);
  for(const el of document.querySelectorAll('[data-a]')){
    el.title=t(el.dataset.a);el.setAttribute('aria-label',el.title);
  }
  $('lang').textContent=lang?'EN':'MN';
}
function controls(){
  names.forEach((key,i)=>{
    const b=document.createElement('button');b.onclick=()=>change(i);$('tabs').append(b);
  });
  for(let i=0;i<4;i++){
    const b=document.createElement('button');b.className='point';b.innerHTML='<span></span><div></div><b></b>';
    b.onclick=()=>{
      const v=current();
      if(profile()&&i===1&&!v.site){$('site').focus();return}
      v.active=i;hidden=pan=false;render();canvas.focus({preventScroll:true});
    };
    $('points').append(b);
  }
}
function clearAll(){
  dismiss();seq++;drag=null;pan=hidden=false;
  for(const v of views)if(v.img)v.img.src='';
  views=names.map(zero);
}
async function imageFrom(src){
  const img=new Image();
  img.src=src;await img.decode();return img;
}
async function sample(){
  clearAll();practice=true;view=0;const token=seq;
  render();
  let images;
  try{images=await Promise.all(names.slice(0,3).map((_,i)=>imageFrom(i?'rim-profile.png':'rim-front.png')))}
  catch{if(token===seq){practice=false;render()}return}
  if(token!==seq)return;
  for(const [i,v]of views.slice(0,3).entries()){
    v.img=images[i];v.site=i?'middle':'';
    v.points=demoPoints[+!!i].map(([x,y])=>({x:i===2?1000-x:x,y}));
    v.active=-1;
  }
  render();
}
let pendingLoad=null;
async function openFile(file,linked=null){
  if(!file||$('modal').open||$('shapeDialog').open)return;
  const target=view,token=++seq;
  pendingLoad=token;
  updateReview();
  try{await importImage(file,linked,target,token)}
  finally{
    if(pendingLoad===token){
      pendingLoad=null;
      updateReview();
      // An early declined handoff can interrupt the initial sample decode.
      if(practice&&token===seq&&!views.some(v=>v.img))sample();
    }
  }
}
async function importImage(file,linked,target,token){
  let url,img;
  try{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error();
    const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
    const mime=(b[0]===255&&b[1]===216&&b[2]===255)?'image/jpeg':
      (b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)?'image/png':
      (String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')?'image/webp':null;
    if(mime!==file.type)throw Error();
    url=URL.createObjectURL(file);img=await imageFrom(url);
    if(Math.min(img.naturalWidth,img.naturalHeight)<96 || img.naturalWidth*img.naturalHeight>25000000)throw Error();
  }catch{
    if(seq===token&&!$('modal').open)await prompt('error','formats',false);
    return;
  }finally{if(url)URL.revokeObjectURL(url)}
  if(token!==seq||view!==target||$('modal').open||$('shapeDialog').open)return;
  if((linked||practice||views.some(v=>v.img))&&!await prompt('ask',linked?'linkedAsk':practice?'replaceDemo':current().img?'replace':'sameCase',true,linked?.view))return;
  if(token!==seq||view!==target)return;
  if(practice)clearAll();
  // The chart link belongs only to the confirmed image. Loading any other
  // file replaces the view object. Undo and repeat only restore mark state.
  if(linked)view=names.indexOf(linked.view);
  dismiss();drag=null;practice=false;views[view]={...zero(),img,linkId:linked?.linkId};hidden=pan=false;render();
}
const radius=()=>[1,2,4,8].includes(Number($('radius').value))?Number($('radius').value):2;
const spanText=s=>!s?'—':s.saturated?t('ambiguous'):fmt(s.low)+' – '+fmt(s.high);
const smile=()=>view===3;
const profile=(i=view)=>i===1||i===2;
const auxiliaryName=i=>t(i===3?'corners':'fox');
const hint=()=>t(smile()?'smileHint':profile()?'sideHint':'frontHint');
let proposal=null,workerJob=null,linkedPhotoSeen=false;
function reviewable(v){
  if(!v.linkId||practice||pendingLoad!==null||workerJob||proposal||drag||!ready(v))return false;
  if(profile()?!['superior','middle','inferior'].includes(v.site):v.site!=='')return false;
  return !v.first||G.repeatGap(v.first,v)!==null;
}
function updateReview(){
  const v=current();
  $('chartReview').hidden=!v.linkId;
  $('chartReview').disabled=!reviewable(v);
}
function chartReview(){
  const v=current();
  if(parent===window||location.origin==='null'||$('modal').open||$('shapeDialog').open||!reviewable(v))return;
  const movement=radius(),range=G.sensitivity(v.points,movement);
  const report={kind:smile()?'smile':'rim',view:names[view],site:v.site,angle:G.measure(v.points).delta,
    first:v.first?G.measure(v.first.points).delta:null,radius:movement,sensitivity:range&&!range.saturated?range.limit:null};
  parent.postMessage({type:'oyudent-study-review',linkId:v.linkId,report},location.origin);
}
function dismiss(){
  if($('shapeDialog').open)closeShape();
  if(workerJob){
    clearTimeout(workerJob.timer);workerJob.worker.terminate();workerJob=null;
  }
  proposal=null;
}
function reviewMessage(){
  if(workerJob)return t('analyzing');
  if(!proposal)return '';
  if(proposal.key!=='edgeReview')return t(proposal.key);
  const {support,total,rms}=proposal;
  return t('edgeReview')+' '+support+'/'+total+' · RMS '+rms.toFixed(2)+' px';
}
function checks(v){
  $('toolName').textContent=t(smile()?'smileTitle':'name');
  $('targetKey').textContent=$('targetName').textContent=auxiliaryName(view);
  $('guideName').textContent=t(smile()?'smileGuide':'showGuide');
  $('detect').hidden=profile();
  $('detect').textContent=t(smile()?'suggestSmile':'suggest');
  $('previewSmile').hidden=!smile();
  $('previewSmile').disabled=!smile()||!v.img||!!workerJob||!!proposal?.points||G.orientation(...v.points.slice(2))===null;
  $('edge').hidden=smile();
  $('edge').disabled=!!workerJob||!v.img||G.orientation(...v.points.slice(2))===null;
  $('detect').disabled=!!workerJob||!v.img||practice;
  $('proposal').hidden=!proposal&&!workerJob;
  $('proposalText').textContent=reviewMessage();
  $('accept').hidden=!proposal?.points;
  $('range').textContent=spanText(G.sensitivity(v.points,radius()));
  $('repeat').textContent=t(v.first?'restore':'repeat');
  $('repeat').disabled=(!v.first&&!ready(v))||!!workerJob;
  $('repeats').hidden=!v.first;
  const gap=G.repeatGap(v.first,v);
  $('repeats').textContent=!v.first?'':gap===null?t('repeatNow'):
    t('first')+' '+fmt(G.measure(v.first.points).delta)+'   ·   '+t('second')+' '+fmt(G.measure(v.points).delta)+'   ·   '+t('gap')+' '+fmt(gap);
  $('summary').disabled=!views.some(ready);
  updateReview();
}
function repeat(){
  const v=current();
  if(!v.first&&!ready(v))return;
  remember();
  if(v.first)Object.assign(v,v.first);
  else{
    v.first=state(v);
    v.points=[null,null,null,null];v.active=0;
    v.targetMethod=v.refMethod='manual';
  }
  hidden=pan=false;drag=null;render();
}
function suggestEdge(){
  const v=current(),[a,b]=v.points.slice(2);
  if(!v.img||smile())return;
  dismiss();hidden=pan=false;
  let fit;
  const frame=G.stripFrame(a,b);
  if(frame)try{
    const strip=document.createElement('canvas');
    strip.width=frame.width;strip.height=frame.height;
    const c=strip.getContext('2d',{willReadFrequently:true});
    c.setTransform(...frame.transform);
    if(practice&&view===2){c.translate(v.img.naturalWidth,0);c.scale(-1,1)}
    c.drawImage(v.img,0,0);
    const rgba=c.getImageData(0,0,strip.width,strip.height).data;
    fit=G.fitEdge(a,b,rgba,v.img.naturalWidth,v.img.naturalHeight);
  }catch{/* Drawing failures leave manual tracing available. */}
  proposal=fit?{...fit,key:'edgeReview',index:2}:{key:'weak'};render();
}
async function suggestFace(){
  const v=current();
  if(!v.img||profile()||practice)return;
  dismiss();hidden=pan=false;
  const job={};
  const done=value=>{
    if(workerJob!==job||current()!==v)return;
    dismiss();proposal=value;render();
  };
  try{
    const worker=job.worker=new Worker('rim-landmarks-worker.js');
    workerJob=job;
    job.timer=setTimeout(()=>done({key:'noModel'}),30000);
    render();
    worker.onerror=()=>done({key:'noModel'});
    worker.onmessage=({data})=>{
      if(workerJob!==job)return;
      if(data.error){done({key:data.error==='singleFace'?'singleFace':'noModel'});return}
      const points=G.facePoints(data.points,v.img.naturalWidth,v.img.naturalHeight,smile());
      done(points?{key:smile()?'lipsReview':'faceReview',points,index:0}:{key:'singleFace'});
    };
    // Limit inference resolution without changing any original image or
    // committing suggested positions until a user has reviewed the result.
    const c=document.createElement('canvas');
    const scale=Math.min(1,1600/Math.max(v.img.naturalWidth,v.img.naturalHeight));
    c.width=Math.round(v.img.naturalWidth*scale);c.height=Math.round(v.img.naturalHeight*scale);
    c.getContext('2d').drawImage(v.img,0,0,c.width,c.height);
    const bitmap=await createImageBitmap(c);
    if(workerJob!==job){bitmap.close();return}
    worker.postMessage({bitmap,smile:smile()},[bitmap]);
  }catch{
    if(workerJob===job)done({key:'noModel'});
    else if(!job.worker){proposal={key:'noModel'};render()}
  }
}
function accept(){
  if(!proposal?.points||hidden)return;
  const v=current(),candidate=proposal;
  remember();
  v.points.splice(candidate.index,candidate.points.length,...candidate.points);
  if(candidate.index===2)v.targetMethod='edge-reviewed';
  else{
    v.refMethod='iris-reviewed';
    if(smile())v.targetMethod='lips-reviewed';
  }
  v.active=v.points.indexOf(null);render();
}
function showDraft(c,vp){
  if(!proposal?.points)return;
  c.save();c.setLineDash([5,4]);
  for(let i=0;i<proposal.points.length;i+=2){
    const pair=proposal.points.slice(i,i+2).map(vp.project),[p,q]=pair;
    c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
    c.strokeStyle='#1b0f43';c.lineWidth=5;c.stroke();
    c.strokeStyle='#ce9bff';c.lineWidth=2;c.stroke();
    for(const point of pair){
      c.save();c.setLineDash([]);
      c.beginPath();c.arc(point.x,point.y,10,0,2*Math.PI);
      c.strokeStyle='#211148';c.lineWidth=5;c.stroke();
      c.strokeStyle='#d5b6ff';c.lineWidth=3;c.stroke();c.restore();
    }
  }
  c.restore();
}

// Illustration only. The crop and overlay have a separate canvas and no
// access to the measurement, history or export writers.
const shapes=['shapeSoft','shapeSquare','shapeTaper'];
const sliders={toothWidth:[72,'widthValue'],toothOpacity:[75,'opacityValue'],toothX:[0,'xValue'],toothY:[-3,'yValue']};
let shapeIndex=0,showOriginal=false;
function toothSilhouette(c,width,height,kind){
  c.save();
  c.scale(width,height);
  const neck=[.31,.41,.235][shapeIndex],round=[.24,.076,.135][shapeIndex];
  const tip=kind===2 ? .13 : 0;
  c.beginPath();
  c.moveTo(-neck,-.38);
  c.bezierCurveTo(-neck*.9,-.57,neck*.85,-.57,neck,-.38);
  c.bezierCurveTo(.46,-.19,.50,.08,.485,.5-round-tip);
  c.quadraticCurveTo(.48,.5-tip,.48-round,.5-tip*.55);
  c.lineTo(.04,.5);
  c.lineTo(-.48+round,.5-tip*.55);
  c.quadraticCurveTo(-.48,.5-tip,-.485,.5-round-tip);
  c.bezierCurveTo(-.5,.05,-.46,-.19,-neck,-.38);
  c.closePath();
  const ivory=c.createLinearGradient(0,-.5,0,.5);
  ivory.addColorStop(0,'#d3b9a5');ivory.addColorStop(.4,'#f9f2e4');
  ivory.addColorStop(.86,'#fffefa');ivory.addColorStop(1,'#dce6ec');
  c.fillStyle=ivory;c.fill();
  const shade=c.createLinearGradient(-.5,0,.5,0);
  shade.addColorStop(0,'#81614d55');shade.addColorStop(.32,'#ffffff33');shade.addColorStop(.68,'#fff8eb00');shade.addColorStop(1,'#795a424d');
  c.fillStyle=shade;c.fill();c.strokeStyle='#78593d77';c.lineWidth=.007;c.stroke();
  c.restore();
}
function drawShape(){
  if(!$('shapeDialog').open)return;
  const v=current(),[p,q]=v.points.slice(2);
  const tilt=G.orientation(p,q);
  if(!smile()||!v.img||tilt===null){closeShape();return}
  const picture=$('shapeCanvas'),c=picture.getContext('2d');
  const span=Math.hypot(p.x-q.x,p.y-q.y),midX=(p.x+q.x)/2,midY=(p.y+q.y)/2;
  const lipWidth=picture.width*.61,scale=lipWidth/span;
  c.fillStyle='#152b46';c.fillRect(0,0,picture.width,picture.height);
  c.save();
  c.translate(picture.width/2,picture.height/2);
  c.drawImage(v.img,-midX*scale,-midY*scale,v.img.naturalWidth*scale,v.img.naturalHeight*scale);
  if(!showOriginal){
    c.rotate(tilt*Math.PI/180);
    c.translate(+$('toothX').value*lipWidth/100,+$('toothY').value*lipWidth/100);
    const width=+$('toothWidth').value*lipWidth/100;
    c.globalAlpha=+$('toothOpacity').value/100;
    for(const side of [-1,1]){
      let x=0;
      for(const [i,fraction] of [.201,.16,.139].entries()){
        const w=fraction*width;
        c.save();
        c.translate(side*(x+w/2),-[0,.007,.017][i]*width);
        c.rotate(-side*[.012,.038,.084][i]);
        toothSilhouette(c,w,[.231,.194,.201][i]*width,i);
        c.restore();
        x+=w;
      }
    }
  }
  c.restore();
}
function refreshShape(){
  shapes.forEach((id,i)=>$(id).setAttribute('aria-pressed',String(shapeIndex===i)));
  $('holdOriginal').setAttribute('aria-pressed',String(showOriginal));
  for(const [id,[,out]] of Object.entries(sliders))$(out).textContent=$(id).value+'%';
  drawShape();
}
function resetShape(){
  shapeIndex=0;showOriginal=false;
  for(const [id,[value]] of Object.entries(sliders))$(id).value=String(value);
  refreshShape();
}
function closeShape(){
  if($('shapeDialog').open)$('shapeDialog').close();
  $('shapeCanvas').width=$('shapeCanvas').height=1;
  resetShape();
}
$('previewSmile').onclick=()=>{
  if($('previewSmile').disabled||!smile()||$('modal').open)return;
  $('shapeCanvas').width=1440;$('shapeCanvas').height=624;
  $('shapeDialog').showModal();
  resetShape();
};
$('shapeDialog').oncancel=e=>{e.preventDefault();closeShape()};
$('shapeDone').onclick=closeShape;
$('shapeReset').onclick=resetShape;
shapes.forEach((id,i)=>$(id).onclick=()=>{shapeIndex=i;refreshShape()});
for(const id of Object.keys(sliders))$(id).oninput=refreshShape;
const hold=$('holdOriginal');
function compare(original){
  if(showOriginal!==original&&$('shapeDialog').open){showOriginal=original;refreshShape()}
}
hold.onpointerdown=e=>{if(e.isPrimary&&e.button===0){hold.setPointerCapture(e.pointerId);compare(true)}};
hold.onpointerup=hold.onpointercancel=hold.onlostpointercapture=hold.onblur=()=>compare(false);
hold.onkeydown=hold.onkeyup=e=>{
  if(e.key===' '||e.key==='Enter'){e.preventDefault();compare(e.type==='keydown')}
};
window.addEventListener('blur',()=>compare(false));

function change(i){dismiss();drag=null;view=i;hidden=pan=false;render()}
function state(v){return {points:v.points.map(p=>p?{...p}:null),active:v.active,site:v.site,first:v.first,refMethod:v.refMethod,targetMethod:v.targetMethod}}
function remember(){
  dismiss();
  const v=current();v.undo.push(state(v));if(v.undo.length>60)v.undo.shift();v.redo=[];
}
function reverse(key,opposite){
  dismiss();
  const v=current();if(!v[key].length)return;drag=null;
  v[opposite].push(state(v));Object.assign(v,v[key].pop());hidden=false;render();
}
function setPoint(i,p,advance){
  const v=current();
  if(i<0||!p||(profile()&&i===1&&!v.site))return;
  v.points[i]=p;v[i<2?'refMethod':'targetMethod']='manual';v.active=advance?v.points.indexOf(null):i;render();
}
function render(){
  const v=current(),{ref,fox,absolute,delta}=G.measure(v.points);
  const refName=t(profile()?'ref1':'ref0');
  Array.from($('tabs').children).forEach((b,i)=>{
    b.textContent=t(names[i]);b.classList.toggle('done',!!ready(views[i]));
    b.setAttribute('aria-pressed',String(view===i));
  });
  $('source').textContent=t(!v.img?'waiting':practice?'example':v.linkId?'linkedSource':'local');
  $('empty').hidden=!!v.img;$('emptyHint').textContent=hint();
  $('refKey').textContent=$('slopeName').textContent=refName;
  $('refSlope').textContent=fmt(ref);$('foxSlope').textContent=fmt(fox);
  $('angle').textContent=fmt(absolute);
  $('direction').textContent=t(absolute===null?(v.points.includes(null)?'missing':'short'):absolute===0?'zero':absolute===90?'square':delta>0?(smile()?'smileCW':'cw'):(smile()?'smileCCW':'ccw'));
  $('deltaRay').setAttribute('transform','rotate('+(delta||0)+' 55 27)');
  $('deltaRay').style.visibility=delta===null?'hidden':'visible';
  $('tragus').hidden=!profile();$('site').value=v.site;$('site').disabled=!v.img||!!v.first;
  Array.from($('points').children).forEach((b,i)=>{
    b.children[0].textContent=String(i+1);b.children[1].textContent=pointName(i);
    b.children[2].textContent=v.points[i]?'✓':'';
    b.setAttribute('aria-pressed',String(v.active===i));b.disabled=!v.img;
  });
  $('hint').textContent=!v.img?hint():v.active===1&&profile()&&!v.site?t('tragusHint'):v.active<0||v.points[v.active]?t('tip'):t('mark')+' · '+pointName(v.active);
  $('reset').disabled=!v.points.some(Boolean);$('undo').disabled=!v.undo.length;$('redo').disabled=!v.redo.length;
  $('png').disabled=!ready(v);$('csv').disabled=!views.some(ready);
  $('new').textContent=t(practice?'start':'reset');
  $('fit').textContent=Math.round(v.zoom*100)+'%';
  $('hud').hidden=!v.img;
  $('pan').setAttribute('aria-pressed',String(pan));$('hide').setAttribute('aria-pressed',String(hidden));
  $('minus').disabled=v.zoom<=1;$('plus').disabled=v.zoom>=6;$('pan').disabled=v.zoom<=1;
  checks(v);canvas.classList.toggle('moving',pan);draw();
}
function viewport(v=current()){
  const {width,height}=canvas.getBoundingClientRect();
  const vp=G.viewport(v.img.naturalWidth,v.img.naturalHeight,width,height,v.zoom,v.panX,v.panY);
  v.panX=vp.panX;v.panY=vp.panY;return vp;
}
function draw(){
  const {width:w,height:h}=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2.5);
  if(!w||!h)return;
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
  }
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  const v=current();if(v.img)paint(ctx,v,viewport(v),1,hidden);
}
function paint(c,v,vp,k,hide,exporting=false){
  const w=v.img.naturalWidth*vp.scale,h=v.img.naturalHeight*vp.scale;
  c.save();
  if(practice&&view===2){c.translate(vp.x+w,vp.y);c.scale(-1,1);c.drawImage(v.img,0,0,w,h)}
  else c.drawImage(v.img,vp.x,vp.y,w,h);
  c.restore();if(hide)return;
  const points=v.points.map(p=>p&&vp.project(p));
  const {ref,fox}=G.measure(v.points);
  function path(a,b,color,width,dashed=false){
    c.save();c.lineWidth=width*k;c.lineCap='round';c.strokeStyle=color;
    if(dashed)c.setLineDash([7*k,6*k]);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.restore();
  }
  c.save();c.beginPath();c.rect(vp.x,vp.y,w,h);c.clip();
  if(ref!==null&&fox!==null&&$('parallel').checked){
    const [a,b]=points.slice(2),x=(a.x+b.x)/2,y=(a.y+b.y)/2,r=ref*Math.PI/180;
    const dx=Math.cos(r)*Math.hypot(w,h),dy=Math.sin(r)*Math.hypot(w,h);
    for(const [color,width] of [['#1521349c',4],['white',1.7]])path({x:x-dx,y:y-dy},{x:x+dx,y:y+dy},color,width,true);
  }
  for(const i of [0,2]){
    const a=points[i],b=points[i+1];if(!a||!b)continue;
    const color=colors[i/2];path(a,b,'#182335b3',5);path(a,b,color,2.5);
  }
  c.restore();
  points.forEach((p,i)=>{
    if(!p)return;
    const color=colors[i<2?0:1];
    const circle=(r,fill,stroke,thick)=>{
      c.beginPath();c.arc(p.x,p.y,r*k,0,Math.PI*2);c.fillStyle=fill;c.fill();c.lineWidth=thick*k;c.strokeStyle=stroke;c.stroke();
    };
    if(v.active===i&&!exporting)circle(13,'#17385666','white',1.6);
    circle(6.5,'#0e2438',color,2.5);circle(1.6,'white',color,.5);
    c.save();c.translate(p.x,p.y);c.scale(k,k);
    const dy=p.y>32*k?-24:24;
    c.beginPath();c.arc(0,dy,9,0,2*Math.PI);c.fillStyle=color;c.fill();
    c.fillStyle='#10263f';c.textAlign='center';c.textBaseline='middle';c.font='bold 11px sans-serif';c.fillText(String(i+1),0,dy+.5);c.restore();
  });
  if(!exporting)showDraft(c,vp);
}
function zoom(mult,anchor){
  const v=current();if(!v.img)return;
  const vp=viewport(v),z=Math.max(1,Math.min(6,v.zoom*mult)),f=z/v.zoom;
  const dx=anchor?anchor.x-canvas.clientWidth/2:0,dy=anchor?anchor.y-canvas.clientHeight/2:0;
  v.panX=(vp.panX-dx)*f+dx;v.panY=(vp.panY-dy)*f+dy;v.zoom=z;
  if(z===1)pan=false;render();
}
function mouse(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
canvas.addEventListener('pointerdown',e=>{
  const v=current();if(!e.isPrimary||!v.img||hidden||drag||e.button!==0)return;
  const pos=mouse(e),vp=viewport(),p=vp.local(pos);
  const distances=v.points.map((point,i)=>{if(!point)return {i,d:Infinity};const a=vp.project(point);return {i,d:Math.hypot(a.x-pos.x,a.y-pos.y)}});
  distances.sort((a,b)=>a.d-b.d);
  const hit=distances[0].d<(e.pointerType==='touch'?22:14)?distances[0].i:-1;
  if(!p&&hit<0)return;
  if(pan||(hit<0&&v.active===-1&&v.zoom>1))drag={id:e.pointerId,pos,x:v.panX,y:v.panY,i:-1};
  else {
    const i=hit<0?v.active:hit;
    if(i<0)return;
    if(profile()&&i===1&&!v.site){$('site').focus();return}
    remember();drag={id:e.pointerId,i,placed:hit===-1};
    setPoint(i,hit<0?p:v.points[i],false);
  }
  canvas.setPointerCapture(e.pointerId);canvas.classList.add('grabbed');
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const p=mouse(e),v=current();
  if(drag.i<0){v.panX=drag.x+p.x-drag.pos.x;v.panY=drag.y+p.y-drag.pos.y;draw()}
  else setPoint(drag.i,viewport().local(p,true),false);
});
function end(e){
  if(!drag||drag.id!==e.pointerId)return;
  const d=drag;drag=null;canvas.classList.remove('grabbed');
  if(e.type==='pointercancel'&&d.i>=0){reverse('undo','redo');return}
  if(d.placed)current().active=current().points.indexOf(null);
  render();
}
canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
canvas.addEventListener('wheel',e=>{if(current().img&&!e.ctrlKey&&!e.metaKey){e.preventDefault();zoom(e.deltaY>0?1/1.14:1.14,mouse(e))}},{passive:false});
canvas.addEventListener('keydown',e=>{
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  const v=current(),i=v.active,p=v.points[i];if(!p||!delta||hidden)return;
  e.preventDefault();if(!e.repeat)remember();const n=e.shiftKey?10:1;
  setPoint(i,{x:Math.max(0,Math.min(v.img.naturalWidth,p.x+n*delta[0])),y:Math.max(0,Math.min(v.img.naturalHeight,p.y+n*delta[1]))},false);
});
function download(blob,filename){
  if(!blob)return;const link=document.createElement('a');const url=URL.createObjectURL(blob);
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function csv(){
  const data=[['source','view','reference','tragus','reference_clockwise_deg','target_clockwise_deg','acute_difference_deg',
    'target','signed_difference_deg','movement_px','sensitivity_min_deg','sensitivity_max_deg','first_signed_deg',
    'repeat_gap_deg','reference_method','target_method','first_reference_method','first_target_method','first_reference_deg','first_target_deg']];
  const n=x=>Number.isFinite(x)?x.toFixed(3):'';
  views.forEach((v,i)=>{
    if(!ready(v))return;
    const {ref,fox,absolute,delta}=G.measure(v.points),s=G.sensitivity(v.points,radius());
    const first=v.first?G.measure(v.first.points):null;
    data.push([practice?'practice':'local',names[i],profile(i)?'ala-tragus':'interpupillary',v.site,n(ref),n(fox),n(absolute),
      i===3?'lip-corners':'fox',n(delta),radius(),n(s.low),n(s.high),n(first?.delta),n(G.repeatGap(v.first,v)),v.refMethod,
      v.targetMethod,v.first?.refMethod||'',v.first?.targetMethod||'',n(first?.ref),n(first?.fox)]);
  });
  download(new Blob([data.map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'}),'Oyudent-Rim-'+(practice?'practice':'test')+'.csv');
}
function summary(){
  if(!views.some(ready))return;
  const rows=views.map((v,i)=>({...v,i})).filter(ready);
  const sheet=document.createElement('canvas');
  sheet.width=1500;sheet.height=275+rows.length*175;
  const c=sheet.getContext('2d');
  const line=(str,x,y,size=24,color='#1b385b',bold=false,width=1372)=>{
    c.fillStyle=color;c.font=(bold?'bold ':'')+size+'px sans-serif';c.fillText(str,x,y,width);
  };
  c.fillStyle='#eff3f9';c.fillRect(0,0,sheet.width,sheet.height);
  c.fillStyle='#112f4e';c.fillRect(0,0,1500,144);
  line('OYUDENT     /     '+t('name')+'     +     '+t('smileTitle'),52,62,35,'white',true);
  line(t(practice?'example':'local')+'   ·   '+t('noPhotos'),52,110,24,'#b2d7e7');
  rows.forEach((v,j)=>{
    const y=168+j*175, i=v.i, m=G.measure(v.points),s=G.sensitivity(v.points,radius());
    c.fillStyle='white';c.fillRect(40,y,1420,155);
    line(t(names[i])+(v.site?'   /   '+t(v.site):''),66,y+42,28,'#122845',true,680);
    line(t('difference')+'   '+fmt(m.absolute),795,y+42,27,'#2258cb',true,620);
    line(t(profile(i)?'ref1':'ref0')+'   '+fmt(m.ref)+'      /      '+auxiliaryName(i)+'   '+fmt(m.fox),66,y+87,24,'#16374e',false,675);
    line(t('sensitivity')+'   ('+radius()+' px)   '+spanText(s),795,y+87,22,'#16374e',false,620);
    if(v.first)line(t('first')+'   '+fmt(G.measure(v.first.points).delta)+'      /      '+t('second')+'   '+fmt(m.delta)+'      /      '+t('gap')+'   '+fmt(G.repeatGap(v.first,v)),66,y+127,23,'#006e69');
  });
  line(t('safety'),52,sheet.height-61,21,'#415572');
  sheet.toBlob(blob=>download(blob,'Oyudent-Rim-'+(practice?'practice':'test')+'-summary.png'),'image/png');
}
async function png(){
  const v=current();if(!ready(v))return;
  if(!practice&&!await prompt('exportAsk','exportText'))return;
  if(v!==current()||!ready(v))return;
  const pic=document.createElement('canvas'),c=pic.getContext('2d');
  const scale=Math.min(2400/v.img.naturalWidth,2400/v.img.naturalHeight,Math.max(1,1100/v.img.naturalWidth));
  const w=v.img.naturalWidth*scale,h=v.img.naturalHeight*scale;
  pic.width=Math.ceil(Math.max(950,w));pic.height=Math.ceil(h+128);
  c.fillStyle='#10253e';c.fillRect(0,0,pic.width,pic.height);
  const vp=G.viewport(v.img.naturalWidth,v.img.naturalHeight,pic.width,h);
  paint(c,v,vp,Math.max(1,w/1100),false,true);
  const {ref,fox,absolute}=G.measure(v.points);
  c.fillStyle='white';c.font='bold 24px sans-serif';c.fillText($('toolName').textContent+'   /   '+t(names[view])+'   /   '+fmt(absolute),24,h+36);
  c.font='18px sans-serif';c.fillStyle=colors[0];c.fillText(t(profile()?'ref1':'ref0')+'  '+fmt(ref)+(profile()?'  ·  '+t(v.site):''),24,h+73);
  c.fillStyle=colors[1];c.fillText(auxiliaryName(view)+'  '+fmt(fox),535,h+73);
  c.fillStyle='#c8d7e9';c.font='14px sans-serif';c.fillText(t(practice?'example':'local')+'    ·    '+t('safety'),24,h+105);
  const filename='Oyudent-Rim-'+(practice?'practice-':'test-')+names[view]+'.png';
  pic.toBlob(blob=>download(blob,filename),'image/png');
}
async function close(){
  if($('shapeDialog').open)closeShape();
  if(!practice&&views.some(v=>v.img)&&!await prompt('discard','lose'))return;
  clearAll();render();
  if(parent!==window)parent.postMessage({type:'oyudent-close-rim'},location.origin);
  else sample();
}
$('site').onchange=e=>{
  const v=current();if(v.first||v.site===e.target.value)return;
  remember();v.site=e.target.value;v.refMethod='manual';
  v.points[1]=practice&&v.site?{x:view===2?349:651,y:{superior:367,middle:380,inferior:393}[v.site]}:null;
  v.active=v.points.indexOf(null);hidden=false;render();
};
$('new').onclick=async()=>{
  if(practice){clearAll();practice=false;render()}
  else if(!views.some(v=>v.img)||await prompt('discard','lose'))sample();
};
$('lang').onclick=()=>{lang=1-lang;translate();render()};
$('reset').onclick=()=>{remember();current().refMethod=current().targetMethod='manual';current().points=[null,null,null,null];current().active=0;hidden=pan=false;render()};
$('upload').onclick=$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';openFile(file)};
const area=document.querySelector('.canvasArea');
for(const name of ['dragover','drop'])window.addEventListener(name,e=>e.preventDefault());
area.ondragover=e=>{e.preventDefault();area.classList.add('drop')};area.ondragleave=()=>area.classList.remove('drop');
area.ondrop=e=>{e.preventDefault();area.classList.remove('drop');openFile(e.dataTransfer.files[0])};
$('undo').onclick=()=>reverse('undo','redo');$('redo').onclick=()=>reverse('redo','undo');
$('parallel').onchange=draw;$('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);$('fit').onclick=()=>zoom(0);
$('hide').onclick=()=>{dismiss();hidden=!hidden;render()};$('pan').onclick=()=>{pan=!pan;hidden=false;render()};
$('close').onclick=close;$('guide').onclick=()=>prompt('help',smile()?'methods':'helpText',false);$('png').onclick=png;$('csv').onclick=csv;
$('edge').onclick=suggestEdge;$('detect').onclick=suggestFace;$('repeat').onclick=repeat;
$('accept').onclick=accept;$('reject').onclick=()=>{dismiss();render()};
$('radius').onchange=render;$('method').onclick=()=>prompt('method','methods',false);$('summary').onclick=summary;
$('chartReview').onclick=chartReview;
window.addEventListener('message',e=>{
  if(parent===window||e.source!==parent||e.origin!==location.origin||e.origin==='null'||linkedPhotoSeen||
    e.data?.type!=='oyudent-rim-photo'||view!==(openSmile?3:0))return;
  const {bytes,mime,view:requested,linkId}=e.data;
  // Older hosts can still offer a photo without a return path.
  if(requested!==undefined||linkId!==undefined){
    if(!names.includes(requested)||(requested==='smile')!==openSmile||
      typeof linkId!=='string'||!/^[a-f0-9]{32}$/i.test(linkId))return;
  }
  linkedPhotoSeen=true;
  if(!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>16*1024*1024||!['image/jpeg','image/png','image/webp'].includes(mime)){
    if(!$('modal').open)prompt('error','formats',false);
    return;
  }
  openFile(new Blob([bytes],{type:mime}),{view:requested??names[view],linkId});
});
window.addEventListener('message',e=>{if(e.source===parent&&e.origin===location.origin&&e.data?.type==='oyudent-request-close-rim'&&!$('modal').open)close()});
window.addEventListener('keydown',e=>{
 if($('modal').open||$('shapeDialog').open)return;
 if(e.key==='Escape'){e.preventDefault();close()}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?$('redo').click():$('undo').click()}
});
if(parent===window)$('close').hidden=true;
controls();translate();render();new ResizeObserver(draw).observe(canvas);
if(!openSmile)sample();
if(parent!==window)parent.postMessage({type:'oyudent-rim-ready'},location.origin);
})();
