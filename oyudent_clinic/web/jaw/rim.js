"use strict";
(() => {
const $ = id => document.getElementById(id);
const G=window.RimGeometry;
const strings={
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
  discard:['Clear this assessment?','Хэмжилтийг арилгах уу?'],lose:['All photos and points in these three views will be cleared from memory. Saved files are unaffected.','Гурван талын зураг болон цэг санах ойгоос арилна. Өмнө хадгалсан файл өөрчлөгдөхгүй.'],
  helpText:['1. Choose a frontal or side view. Open a JPEG, PNG or WebP with the Fox plate seated against the upper rim. Check the head position, camera perspective and the plate seating first.\n\n2. Frontal view — mark both pupil centers and two ends of the same straight front edge of the Fox plate. Profile — mark the inferior nasal ala, select and mark the tragus site, then mark the same edge of the side wing twice, well apart.\n\n3. The dashed line is parallel to the facial reference through the midpoint of the marked Fox edge. The large angle is the smaller separation between the two lines. Individual slopes use screen horizontal and clockwise is positive. Perspective and landmark choice can change the readings.\n\nThese photos cannot determine vertical dimension, depth, instrument seating or clinical acceptability. Nothing is saved to a patient chart. CSV exports only completed views and contains no photos.','1. Фокс хавтанг дээд хоршилтын лавт байрлуулсан эгц урд эсвэл хажуугийн JPEG, PNG, WebP зураг сонгоно. Толгой, камер, хавтангийн байрлалыг шалгана.\n\n2. Урд зурагт хоёр хүүхэн харааны төв ба хавтангийн урд ирмэгийн хоёр үзүүрийг тэмдэглэнэ. Хажуу зурагт хамрын угалзын доод ирмэг, чихний цэцгийн сонгосон цэг, хажуу жигүүрийн нэг ирмэг дээр хоорондоо зайтай хоёр цэг тэмдэглэнэ.\n\n3. Тасархай шугам нь Фокс ирмэгийн дундуур дайрч, нүүрний жишиг шугамтай зэрэгцэнэ. Том тоо нь хоёр шугамын бага өнцөг. Тус бүрийн налалтыг дэлгэцийн хэвтээ шугамтай харьцуулна. Цагийн зүүний дагуу эерэг байна.\n\nЗургаас өндөр, гүн, хавтангийн суулт, эмчилгээний тохиромжийг дүгнэхгүй. Картад автоматаар хадгалахгүй. CSV-д зөвхөн дууссан хэмжилт орно.']
};
const pointLabels=[
  [['Pupil · screen left','Зүүн талын хүүхэн хараа'],['Pupil · screen right','Баруун талын хүүхэн хараа'],['Fox · front edge A','Фокс · урд ирмэг A'],['Fox · front edge B','Фокс · урд ирмэг B']],
  [['Inferior nasal ala','Хамрын угалзын доод ирмэг'],['Tragus','Чихний цэцэг'],['Fox · wing edge A','Фокс · хажуу ирмэг A'],['Fox · wing edge B','Фокс · хажуу ирмэг B']]
];
const names=['front','left','right'];
let lang=+(location.hash==='#mn'||new URLSearchParams(location.search).get('lang')==='mn');
const t=k=>strings[k][lang], pointName=i=>pointLabels[+!!view][i][lang];
const demoPoints=[[[399,308],[601,308],[207,487],[793,509]],[[318,434],[651,380],[120,529],[750,464]]];
const canvas=$('canvas'),ctx=canvas.getContext('2d');
const colors=['#45e8d0','#ffbe62'];
const fmt=n=>n===null?'—':n.toFixed(1)+'°';
const zero=()=>({img:null,points:[null,null,null,null],site:'',active:0,undo:[],redo:[],zoom:1,panX:0,panY:0});
let views=names.map(zero), view=0, practice=true, seq=0, drag=null,pan=false,hidden=false;
const current=()=>views[view];
const ready=v=>v.img && G.measure(v.points).absolute!==null;
const prompt=(title,body,confirm=true)=>new Promise(resolve=>{
  const m=$('modal');
  $('modalTitle').textContent=t(title);$('message').textContent=t(body);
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
      if(view&&i===1&&!v.site){$('site').focus();return}
      v.active=i;hidden=pan=false;render();canvas.focus({preventScroll:true});
    };
    $('points').append(b);
  }
}
function clearAll(){
  seq++;drag=null;pan=hidden=false;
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
  try{images=await Promise.all(names.map((_,i)=>imageFrom(i?'rim-profile.png':'rim-front.png')))}
  catch{if(token===seq){practice=false;render()}return}
  if(token!==seq)return;
  for(const [i,v]of views.entries()){
    v.img=images[i];v.site=i?'middle':'';
    v.points=demoPoints[+!!i].map(([x,y])=>({x:i===2?1000-x:x,y}));
    v.active=-1;
  }
  render();
}
async function openFile(file){
  if(!file||$('modal').open)return;
  const target=view,token=++seq;
  let url,img;
  try{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error();
    const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
    if(!((b[0]===255&&b[1]===216&&b[2]===255)||(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)||
      (String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP')))throw Error();
    url=URL.createObjectURL(file);img=await imageFrom(url);
    if(Math.min(img.naturalWidth,img.naturalHeight)<96 || img.naturalWidth*img.naturalHeight>25000000)throw Error();
  }catch{
    if(seq===token&&!$('modal').open)await prompt('error','formats',false);
    return;
  }finally{if(url)URL.revokeObjectURL(url)}
  if(token!==seq||view!==target||$('modal').open)return;
  if((practice||views.some(v=>v.img))&&!await prompt('ask',practice?'replaceDemo':current().img?'replace':'sameCase'))return;
  if(token!==seq||view!==target)return;
  if(practice)clearAll();
  drag=null;practice=false;views[view]={...zero(),img};hidden=pan=false;render();
}
function change(i){drag=null;view=i;hidden=pan=false;render()}
function state(v){return {points:v.points.map(p=>p?{...p}:null),active:v.active,site:v.site}}
function remember(){
  const v=current();v.undo.push(state(v));if(v.undo.length>60)v.undo.shift();v.redo=[];
}
function reverse(key,opposite){
  const v=current();if(!v[key].length)return;drag=null;
  v[opposite].push(state(v));Object.assign(v,v[key].pop());hidden=false;render();
}
function setPoint(i,p,advance){
  const v=current();
  if(i<0||!p||(view&&i===1&&!v.site))return;
  v.points[i]=p;v.active=advance?v.points.indexOf(null):i;render();
}
function render(){
  const v=current(),{ref,fox,absolute,delta}=G.measure(v.points);
  const refName=t(view?'ref1':'ref0');
  Array.from($('tabs').children).forEach((b,i)=>{
    b.textContent=t(names[i]);b.classList.toggle('done',!!ready(views[i]));
    b.setAttribute('aria-pressed',String(view===i));
  });
  $('source').textContent=t(!v.img?'waiting':practice?'example':'local');
  $('empty').hidden=!!v.img;$('emptyHint').textContent=t(view?'sideHint':'frontHint');
  $('refKey').textContent=$('slopeName').textContent=refName;
  $('refSlope').textContent=fmt(ref);$('foxSlope').textContent=fmt(fox);
  $('angle').textContent=fmt(absolute);
  $('direction').textContent=t(absolute===null?(v.points.includes(null)?'missing':'short'):absolute===0?'zero':absolute===90?'square':delta>0?'cw':'ccw');
  $('deltaRay').setAttribute('transform','rotate('+(delta||0)+' 55 27)');
  $('deltaRay').style.visibility=delta===null?'hidden':'visible';
  $('tragus').hidden=!view;$('site').value=v.site;$('site').disabled=!v.img;
  Array.from($('points').children).forEach((b,i)=>{
    b.children[0].textContent=String(i+1);b.children[1].textContent=pointName(i);
    b.children[2].textContent=v.points[i]?'✓':'';
    b.setAttribute('aria-pressed',String(v.active===i));b.disabled=!v.img;
  });
  $('hint').textContent=!v.img?t(view?'sideHint':'frontHint'):v.active===1&&view&&!v.site?t('tragusHint'):v.active<0||v.points[v.active]?t('tip'):t('mark')+' · '+pointName(v.active);
  $('reset').disabled=!v.points.some(Boolean);$('undo').disabled=!v.undo.length;$('redo').disabled=!v.redo.length;
  $('png').disabled=!ready(v);$('csv').disabled=!views.some(ready);
  $('new').textContent=t(practice?'start':'reset');
  $('fit').textContent=Math.round(v.zoom*100)+'%';
  $('hud').hidden=!v.img;
  $('pan').setAttribute('aria-pressed',String(pan));$('hide').setAttribute('aria-pressed',String(hidden));
  $('minus').disabled=v.zoom<=1;$('plus').disabled=v.zoom>=6;$('pan').disabled=v.zoom<=1;
  canvas.classList.toggle('moving',pan);draw();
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
    if(view&&i===1&&!v.site){$('site').focus();return}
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
  const data=[['source','view','reference','tragus','reference_clockwise_deg','fox_clockwise_deg','acute_difference_deg']];
  views.forEach((v,i)=>{
    if(!ready(v))return;const {ref,fox,absolute}=G.measure(v.points);
    data.push([practice?'practice':'local',names[i],i?'ala-tragus':'interpupillary',v.site,...[ref,fox,absolute].map(x=>x.toFixed(3))]);
  });
  download(new Blob([data.map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'}),'Oyudent-Rim-'+(practice?'practice':'test')+'.csv');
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
  c.fillStyle='white';c.font='bold 24px sans-serif';c.fillText(t('name')+'   /   '+t(names[view])+'   /   '+fmt(absolute),24,h+36);
  c.font='18px sans-serif';c.fillStyle=colors[0];c.fillText(t(view?'ref1':'ref0')+'  '+fmt(ref)+(view?'  ·  '+t(v.site):''),24,h+73);
  c.fillStyle=colors[1];c.fillText(t('fox')+'  '+fmt(fox),535,h+73);
  c.fillStyle='#c8d7e9';c.font='14px sans-serif';c.fillText(t(practice?'example':'local')+'    ·    '+t('safety'),24,h+105);
  const filename='Oyudent-Rim-'+(practice?'practice-':'test-')+names[view]+'.png';
  pic.toBlob(blob=>download(blob,filename),'image/png');
}
async function close(){
  if(!practice&&views.some(v=>v.img)&&!await prompt('discard','lose'))return;
  clearAll();render();
  if(parent!==window)parent.postMessage({type:'oyudent-close-rim'},location.origin);
  else sample();
}
$('site').onchange=e=>{
  const v=current();if(v.site===e.target.value)return;
  remember();v.site=e.target.value;
  v.points[1]=practice&&v.site?{x:view===2?349:651,y:{superior:367,middle:380,inferior:393}[v.site]}:null;
  v.active=v.points.indexOf(null);hidden=false;render();
};
$('new').onclick=async()=>{
  if(practice){clearAll();practice=false;render()}
  else if(!views.some(v=>v.img)||await prompt('discard','lose'))sample();
};
$('lang').onclick=()=>{lang=1-lang;translate();render()};
$('reset').onclick=()=>{remember();current().points=[null,null,null,null];current().active=0;hidden=pan=false;render()};
$('upload').onclick=$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';openFile(file)};
const area=document.querySelector('.canvasArea');
for(const name of ['dragover','drop'])window.addEventListener(name,e=>e.preventDefault());
area.ondragover=e=>{e.preventDefault();area.classList.add('drop')};area.ondragleave=()=>area.classList.remove('drop');
area.ondrop=e=>{e.preventDefault();area.classList.remove('drop');openFile(e.dataTransfer.files[0])};
$('undo').onclick=()=>reverse('undo','redo');$('redo').onclick=()=>reverse('redo','undo');
$('parallel').onchange=draw;$('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);$('fit').onclick=()=>zoom(0);
$('hide').onclick=()=>{hidden=!hidden;render()};$('pan').onclick=()=>{pan=!pan;hidden=false;render()};
$('close').onclick=close;$('guide').onclick=()=>prompt('help','helpText',false);$('png').onclick=png;$('csv').onclick=csv;
window.addEventListener('message',e=>{if(e.source===parent&&e.origin===location.origin&&e.data?.type==='oyudent-request-close-rim'&&!$('modal').open)close()});
window.addEventListener('keydown',e=>{
 if($('modal').open)return;
 if(e.key==='Escape'){e.preventDefault();close()}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?$('redo').click():$('undo').click()}
});
if(parent===window)$('close').hidden=true;
controls();translate();render();new ResizeObserver(draw).observe(canvas);
if(parent!==window)parent.postMessage({type:'oyudent-rim-ready'},location.origin);
sample();
})();
