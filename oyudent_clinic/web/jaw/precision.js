'use strict';
(()=>{
 const $=id=>document.getElementById(id), P=window.Precision;
 let mn=location.hash.endsWith('mn'),splint=location.hash.startsWith('#splint');
 const labels={
 title:splint?['Splint clearance','Чигийн зай']:['Arch measurements','Нумын хэмжилт'],help:['How to use','Заавар'],exit:['Close','Хаах'],
 surface:['3D calipers','3D хэмжүүр'],map:['Axial gaps','Тэнхлэгийн зай'],demo:['Practice','Дасгал'],
 openA:['Open STL','STL нээх'],openB:['+ Opposing STL','+ Эсрэг STL'],image:['Arch measurement canvas','Нумын зураг'],
 minus:['Zoom out','Жижигрүүлэх'],plus:['Zoom in','Томруулах'],
 profile:['Cross section','Хөндлөн огтлол'],scale:['Width and height use different scales','Өргөн ба өндөр өөр масштабтай'],
 negative:['Negative','Сөрөг'],above:['Above band','Хязгаараас дээш'],missing:['No opposing ray','Эсрэг цэггүй'],
 caliper:['Landmark pairs','Цэгийн хосууд'],undo:['Undo','Буцаах'],
 settings:['Projection','Тусгал'],reset:['Reset view','Дахин тохируулах'],axis:['Axis toward opposing','Эсрэг тал руу чиглэх'],grid:['Sampling grid','Торны нягтрал'],
 threshold:['Display band','Харуулах хязгаар'],tiltX:['Tilt U','Налуу U'],tiltY:['Tilt V','Налуу V'],
 confirm:['I verified millimetres, common coordinates and axis direction for both test scans.','Хоёр туршилтын загварын мм нэгж, координат болон тэнхлэгийн чиглэлийг шалгасан.'],
 export:['Export measurements CSV','Хэмжилт CSV хадгалах'],cancel:['Cancel','Цуцлах'],done:['Done','Болсон'],
 review:['Review for chart','Картанд оруулахын өмнө шалгах'],
 reviewHint:['Review the numbers in the chart before saving.','Хадгалахын өмнө карт дахь хэмжилтийг шалгана уу.'],
 unfinished:['Finish the last pair or undo point A.','Сүүлийн хосыг гүйцээх эсвэл А цэгийг буцаана уу.'],
 needPair:['Measure a pair of points first.','Эхлээд хоёр цэгийн хоорондох зайг хэмжинэ үү.'],
 safety:['Training only · Axial gaps do not establish contact, pressure or appliance safety.','Зөвхөн сургалтад · Тэнхлэгийн зайгаар контакт, даралт, аюулгүй байдлыг дүгнэхгүй.'],
 local:['Local session · No automatic saving','Энэ төхөөрөмж дээр · Автоматаар хадгалахгүй'],
 practice:['Practice pair','Дасгалын хос'],test:['Test STL','Туршилтын STL'],case:['Hospital STL','Эмнэлгийн STL'],
 upper:['Upper','Дээд'],lower:['Lower','Доод'],arch:['Reference','Үндсэн'],
 reading:['A–B distance','A–B зай'],area:['Area within band','Хязгаар доторх талбай'],
 bandNote:['Projected area · Also shown for −0.10 / +0.10 mm simulated axial shifts','Тусгалын талбай · −0.10 / +0.10 мм тэнхлэгийн шилжилтийн жишээ'],
 overlap:['Negative area','Сөрөг талбай'],min:['Minimum','Хамгийн бага'],coverage:['paired','хосолсон'],
 choose:['Click two surface points to measure their straight 3D distance. Drag to pan when zoomed.','Гадаргуу дээр хоёр цэг сонгож 3D зайг хэмжинэ. Томруулаад чирж зөөнө.'],
 next:['Select point B on the visible surface.','Ил гадаргуу дээр B цэгийг сонгоно уу.'],
 pointLimit:['Eight pairs recorded. Undo to replace the latest pair.','Найман хос бүртгэсэн. Сүүлийн хосыг буцаан солих боломжтой.'],
 measureNote:['STL has no unit metadata. All input coordinates are treated as millimetres.','STL нэгжийн мэдээлэлгүй. Бүх координатыг мм гэж үзнэ.'],
 projection:['Projected span','Тусгалын урт'],repeat:['Previous difference','Өмнөхөөс зөрүү'],
 oppTip:['Opposing envelope in reference coordinates. Check the alignment in your source application before confirming.','Үндсэн загварын координат дахь эсрэг нум. Баталгаажуулахын өмнө эх програм дээр тааруулалтыг шалгана уу.'],
 mapTip:['Click to move the section and inspect a ray. Switch to 3D calipers to record landmarks.','Дарж огтлолыг зөөн зайг шалгана. Цэг бүртгэхдээ 3D хэмжүүр сонгоно.'],
 ext:['Reference extent','Үндсэн хэмжээ'],step:['Grid','Тор'],ray:['Axial gap','Тэнхлэгийн зай'],
 ref:['Reference','Үндсэн'],opp:['Opposing','Эсрэг'],mark:['Pick a surface point.','Гадаргуу дээр цэг сонгоно уу.'],
 noOverlap:['No paired rays. Check the common frame and axis.','Хосолсон цэг алга. Координат болон тэнхлэгээ шалгана уу.'],
 inverted:['Most paired rays are negative. Check the model order and axis before interpreting.','Ихэнх зай сөрөг. Загварын дараалал болон тэнхлэгийг шалгана уу.'],
 awaiting:['Check both models and confirm below to see paired measurements.','Хоёр загварыг шалгаад доор баталгаажуулж хэмжилтийг үзнэ үү.'],
 skip:['Ignored degenerate facets','Алгассан талст'],working:['Sampling surfaces…','Гадаргууг тооцоолж байна…'],
 format:['Open one complete binary or ASCII STL for each arch.','Нум бүрт бүтэн binary эсвэл ASCII STL нээнэ үү.'],
 size:['File too large. Limit 32 MiB binary or 12 MiB ASCII.','Файл том байна. Binary 32 МиБ, ASCII 12 МиБ хүртэл.'],
 coordinate:['Unexpected coordinates. Check scale and file.','Координат буруу. Нэгж болон файлыг шалгана уу.'],
 empty:['No usable triangles.','Ашиглах боломжтой гурвалжин алга.'],
 extent:['No measurable surface in this projection. Check the axis or scale.','Хэмжих гадаргуу олдсонгүй. Тэнхлэг эсвэл нэгжийг шалгана уу.'],
 complex:['Too much overlap to sample. Reduce grid size or simplify the mesh.','Давхцал хэт их байна. Торны нягтрал эсвэл загварыг багасгана уу.'],
 change:['Change projection?','Тусгалыг өөрчлөх үү?'],lose:['Changing the projection clears the current landmark pairs.','Тусгал өөрчлөхөд тэмдэглэсэн цэгүүд арилна.'],
 leave:['Clear this session?','Хэмжилтийг арилгах уу?'],clear:['All open models and measurements will be cleared from this view. CSV files already saved are unaffected.','Загварууд болон хэмжилтүүд эндээс арилна. Хадгалсан CSV файл хэвээр үлдэнэ.'],
 add:['Add the opposing model?','Эсрэг загвар нэмэх үү?'],
 same:['Use the opposing STL from the same test case and the same coordinate frame. This replaces any previous opposing model.','Ижил туршилтын тохиолдлын нэг координат дахь эсрэг STL ашиглана. Өмнөх эсрэг загварыг солино.'],
 loading:['Loading the case…','Загварыг нээж байна…'],continue:['Continue','Үргэлжлүүлэх'],
 helpText:[
 'Open a test STL first. Use a second STL only when registered in the same frame. The program assumes millimetres and never guesses the bite. Choose the axis from the reference towards the opposing arch. Test different directions before confirming.\n\n3D calipers record straight distances between sampled points. For a repeat check, mark the same two landmarks again. The horizontal section follows your last click or the slider. Blue is the reference and orange is the opposing envelope.\n\nAxial gaps subtract the highest reference surface from the lowest opposing surface along each ray. Negative rays can indicate alignment errors, overlap or the wrong axis. The display band is adjustable and has no clinical cutoff. Projected area is sensitive to the grid and pose. The shift preview moves the opposing envelope along this axis only.\n\nThe CSV excludes filenames, IDs, raw coordinates and mesh data. Use only synthetic models.',
 'Туршилтын STL нээнэ. Зөвхөн ижил координатад урьдчилж тохируулсан эсрэг нумыг нэмнэ. Мм нэгжээр тооцно. Үндсэн нумаас эсрэг нум руу чиглэсэн тэнхлэгийг шалган баталгаажуулна.\n\n3D хэмжүүрээр хоёр цэгийн шулуун зайг хэмжинэ. Давтан шалгахдаа ижил цэгүүдийг дахин сонгоно. Зураг дээр дарж эсвэл гулсуураар хөндлөн огтлолыг зөөнө. Цэнхэр нь үндсэн, улбар шар нь эсрэг гадаргуу.\n\nШугам бүрийн дагуу эсрэг нумын хамгийн доод цэгээс үндсэн нумын хамгийн дээд цэгийг хасна. Сөрөг зай нь давхцал, тэнхлэг эсвэл тохируулгын алдаанаас үүсэж болно. Хязгаар нь эмчилгээний шалгуур биш. Талбай нь тор, байрлалаас хамаарна. Шилжилтийн жишээ нь эсрэг нумыг зөвхөн тэнхлэг дагуу зөөнө.\n\nCSV-д файлын нэр, ID, координат, загвар орохгүй. Зөвхөн хиймэл загвар ашиглана уу.']
 };
 const t=k=>labels[k]?.[+mn]||labels.format[+mn], fmt=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
 let model=null,mode=splint?'map':'surface',row=0,col=0,picks=[],busy=false,activeDrag=null,job=0;
 let zoom=1,panX=0,panY=0,transform,bitmap,acceptCase=true,slot='a';
 const view=$('view'), profile=$('section'),grid=()=>model.g;
 const prefs=()=>({direction:$('axis').value,resolution:+$('res').value,tiltX:+$('tiltX').value,tiltY:+$('tiltY').value});
 const band=()=>+$('threshold').value;
 function choices(id,values,suffix=''){
   for(const v of values){const op=document.createElement('option');op.value=String(v);op.textContent=v+suffix;$(id).append(op)}
 }
 choices('axis',['+Z','-Z','+X','-X','+Y','-Y']);
 for(const id of ['tiltX','tiltY'])choices(id,[-30,-20,-15,-10,-5,-2,-1,0,1,2,5,10,15,20,30],'°');
 choices('threshold',[.05,.1,.15,.2,.3,.5,1],' mm');$('threshold').value='0.1';
 function translate(){
  document.documentElement.lang=mn?'mn':'en';
  for(const node of document.querySelectorAll('[data-t]'))node.textContent=t(node.dataset.t);
  for(const node of document.querySelectorAll('[data-a]')){node.title=t(node.dataset.a);node.setAttribute('aria-label',node.title)}
  $('language').textContent=mn?'EN':'MN';$('where').textContent=mn?'Oyudent   /   Хоршилтын хавтгай':'Oyudent   /   Rim alignment';
 }
 function ask(title,text,yes=true){
  const d=$('info');
  return new Promise(resolve=>{
    $('msgTitle').textContent=t(title);$('msgText').textContent=t(text);
    $('cancel').hidden=!yes;$('proceed').textContent=t(yes?'continue':'done');
    d.returnValue='';d.onclose=()=>resolve(d.returnValue==='yes');
    $('proceed').onclick=()=>d.close('yes');$('cancel').onclick=()=>d.close('no');d.showModal();
  });
 }
 function message(key){$('alert').textContent=key?t(key):'';$('alert').hidden=!key}
 function syncPrefs(){
   const g=grid();$('axis').value=g.direction;$('tiltX').value=g.tiltX;$('tiltY').value=g.tiltY;$('res').value=g.resolution;
 }
 function center(){
   zoom=1;panX=panY=0;activeDrag=null;
 }
 function selectRow(){
   const g=grid(),x=(g.width-1)/2,y=(g.height-1)/2;
   let score=Infinity;
   for(let i=0;i<g.front.length;i++){
     if(!Number.isFinite(g.front[i]))continue;
     const col1=i%g.width,row1=Math.floor(i/g.width),r=(col1-x)**2+.55*(row1-y)**2;
     if(r<score){col=col1;row=row1;score=r}
   }
   $('row').max=g.height-1;$('row').value=row;
 }
 function put(a,b,source,kind,config,{keep=false,linkId=null}={}){
   const g=P.scan(a,b,config);
   // Reprojection of the same case can keep the link. No local file can inherit it.
   model={a,b,source,kind,g,linkId};syncPrefs();
   if(!keep){picks=[];center();selectRow()}
   $('confirmed').checked=source==='practice';
   if(!b||mode==='opposing'&&!keep)mode='surface';
   activeDrag=null;message('');render();
 }
 const defaults=direction=>({resolution:640,tiltX:0,tiltY:0,direction});
 function demo(){
   mode=splint?'map':'surface';const [a,b]=P.example();
   put(a,b,'practice','arch',defaults('+Z'));
 }
 function paired(){return !!model.b&&$('confirmed').checked}
 function opposing(){return mode==='opposing'&&!!model.b}
 function mapping(){return mode==='map'&&paired()}
 function bitmapFor(g){
   const image=document.createElement('canvas');image.width=g.width;image.height=g.height;
   const c=image.getContext('2d'),pixels=c.createImageData(g.width,g.height);
   const out=pixels.data,d=opposing()?g.back:g.front,w=g.width,heat=mapping(),limit=band();
   for(let i=0;i<d.length;i++){
     if(!Number.isFinite(d[i]))continue;
     const x=i%w,y=Math.floor(i/w),p=((g.height-1-y)*w+x)*4;
     const dx=x>=1&&x<w-1?(d[i+1]-d[i-1])/(2*g.step):NaN;
     const dy=y>=1&&y<g.height-1?(d[i+w]-d[i-w])/(2*g.step):NaN;
     const v=Number.isFinite(dx+dy) ? .46+.55*Math.max(0,(1+.4*dx-.53*dy)/Math.sqrt(1.44+dx*dx+dy*dy)):.47;
     let r=opposing()?255:230,b=opposing()?174:252,a=opposing()?213:242;
     if(heat){
       const h=P.gap(g,i);
       if(!Number.isFinite(h)){r=115;a=135;b=151}
       else if(h<0){r=255;a=100;b=122}
       else if(h<=limit+1e-9){r=255;a=203;b=114}
       else{const f=Math.min(1,(h-limit)/2);r=90-32*f;a=227-68*f;b=197+21*f}
     }
     out[p]=r*v;out[p+1]=a*v;out[p+2]=b*v;out[p+3]=255;
   }
   c.putImageData(pixels,0,0);return image;
 }
 function context(canvas){
   const {width:w,height:h}=canvas.getBoundingClientRect(),s=Math.min(2,window.devicePixelRatio||1);
   if(canvas.width!==Math.round(w*s)||canvas.height!==Math.round(h*s)){canvas.width=Math.round(w*s);canvas.height=Math.round(h*s)}
   const c=canvas.getContext('2d');c.setTransform(s,0,0,s,0,0);c.clearRect(0,0,w,h);return {w,h,c};
 }
 function draw(){
   if(!model||!bitmap)return;
   const {w,h,c}=context(view),g=grid();if(w<40||h<60)return;
   const k=Math.min((w-34)/g.width,(h-65)/g.height)*zoom;
   const iw=g.width*k,ih=g.height*k;
   const lx=Math.max(0,(iw-w+30)/2),ly=Math.max(0,(ih-h+65)/2);
   panX=Math.min(lx,Math.max(-lx,panX));panY=Math.min(ly,Math.max(-ly,panY));
   const x=(w-iw)/2+panX,y=(h-ih)/2+panY;
   transform={x,y,k};
   const cx=a=>x+(a+.5)*k,cy=b=>y+(g.height-b-.5)*k;
   c.strokeStyle='#d9edff0d';c.lineWidth=1;c.beginPath();
   for(let m=0;m<w;m+=30){c.moveTo(m,0);c.lineTo(m,h)}
   for(let m=0;m<h;m+=30){c.moveTo(0,m);c.lineTo(w,m)}c.stroke();
   c.imageSmoothingEnabled=zoom<2;c.drawImage(bitmap,x,y,iw,ih);
   c.lineWidth=1.3;c.strokeStyle='#68dffe';c.setLineDash([5,5]);c.beginPath();c.moveTo(0,cy(row));c.lineTo(w,cy(row));c.stroke();c.setLineDash([]);
   const short=Math.max(.0001,Math.min(15,Math.pow(10,Math.floor(Math.log10(90*g.step/k)))));
   c.strokeStyle='white';c.fillStyle='white';c.font='12px sans-serif';
   c.beginPath();c.moveTo(18,h-20);c.lineTo(18+short*k/g.step,h-20);c.stroke();c.fillText(short+' mm',18,h-28);
   c.beginPath();c.arc(cx(col),cy(row),5,0,2*Math.PI);c.strokeStyle='#ecfaff';c.lineWidth=2;c.stroke();
   if(!opposing())for(let i=0;i<picks.length;i++){
     const p=picks[i],previous=picks[i-1],color=['#7bf6ce','#ffc470','#76c9ff','#f5aadb'][Math.floor(i/2)%4];
     const x=cx(p.col),y=cy(p.row);
     if(i%2){c.beginPath();c.moveTo(cx(previous.col),cy(previous.row));c.lineTo(x,y);
       c.lineWidth=4;c.strokeStyle='#0c2334';c.stroke();c.lineWidth=2;c.strokeStyle=color;c.stroke()}
     c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fillStyle=color;c.fill();c.lineWidth=2;c.strokeStyle='#132c3d';c.stroke();
     c.fillStyle='#12283e';c.fillRect(x-11,y-27,24,17);c.fillStyle=color;c.fillText((Math.floor(i/2)+1)+(i%2?'B':'A'),x-7,y-14);
   }
   $('fit').textContent=Math.round(zoom*100)+'%';$('minus').disabled=zoom<=1;$('plus').disabled=zoom>=6;
   section();
 }
 function section(){
   const g=grid(),{w,h,c}=context(profile),start=row*g.width;
   const traces=paired()?[g.front,g.back]:[opposing()?g.back:g.front];
   let low=Infinity,high=-Infinity;
   for(const a of traces)for(let i=start;i<start+g.width;i++){
    if(Number.isFinite(a[i])){low=Math.min(low,a[i]);high=Math.max(high,a[i])}
   }
   const id=start+col,d=P.gap(g,id);
   $('cursor').textContent=paired()?t('ray')+'   '+fmt(d)+' mm':t(opposing()?'opp':'ref')+'   '+fmt(traces[0][id])+' mm';
   $('width').textContent=t('ext')+'  '+fmt(g.step*g.width,1)+' mm';
   if(!Number.isFinite(low))return;
   const x=i=>5+(w-10)*(i+.5)/g.width,y=z=>h-11-(h-22)*(z-low)/Math.max(high-low,.01);
   c.strokeStyle='#bad1e1';c.lineWidth=1;c.beginPath();c.moveTo(x(col),2);c.lineTo(x(col),h-2);c.stroke();
   for(const [j,a]of traces.entries()){
    c.beginPath();c.strokeStyle=a===g.back?'#c86a14':'#1769c4';c.lineWidth=2;let prev=false;
    for(let i=0;i<g.width;i++){
     const z=a[i+start];if(!Number.isFinite(z)){prev=false;continue}
     if(prev)c.lineTo(x(i),y(z));else c.moveTo(x(i),y(z));prev=true;
    }
    c.stroke();if(Number.isFinite(a[id])){c.fillStyle=c.strokeStyle;c.beginPath();c.arc(x(col),y(a[id]),3.5,0,2*Math.PI);c.fill()}
   }
 }
 function pairs(){
   const result=[];
   for(let i=1;i<picks.length;i+=2){
    const a=picks[i-1],b=picks[i];
    result.push({length:P.distance(a.xyz,b.xyz),span:Math.hypot(b.col-a.col,b.row-a.row)*grid().step});
   }
   return result;
 }
 function reviewBlock(stats){
   if(picks.length%2)return 'unfinished';
   if(model.b)return !paired()?'awaiting':!stats?.count?'noOverlap':null;
   return picks.length?null:'needPair';
 }
 function review(){
   if(busy||activeDrag||$('info').open||model?.source!=='case'||!model.linkId)return;
   const g=grid(),limit=band(),stats=paired()?P.stats(g,limit):null;
   if(reviewBlock(stats))return;
   // A review request carries only current derived measurements. Patient,
   // chart, case and file identity stay in the authenticated parent.
   const report={kind:'arch',axis:g.direction,tiltX:g.tiltX,tiltY:g.tiltY,step:g.step,
     distances:pairs().map(p=>p.length),
     gap:stats?{band:limit,within:stats.near,negative:stats.negative}:null};
   parent.postMessage({type:'oyudent-study-review',linkId:model.linkId,report},location.origin);
 }
 function readings(){
   const g=grid(),list=pairs(),last=list.at(-1);
   $('remove').disabled=!picks.length;$('calipers').replaceChildren();
   for(const [i,pair]of list.entries()){
    const li=document.createElement('li'),b=document.createElement('strong');
    li.textContent=(i+1)+' · A — B';b.textContent=fmt(pair.length)+' mm';li.append(b);$('calipers').append(li);
   }
   $('pointTip').textContent=t(opposing()?'oppTip':mapping()?'mapTip':picks.length===16?'pointLimit':picks.length%2?'next':'choose');
   $('metric').textContent=t(mapping()?'area':'reading');
   $('coverage').textContent='';$('warning').textContent='';
   if(model.b&&!paired())$('warning').textContent=t('awaiting');
   const stats=paired()?P.stats(g,band()):null;
   $('chart').hidden=!model.linkId;
   const blocked=reviewBlock(stats);
   $('review').disabled=!model.linkId||!!blocked;
   $('reviewHint').textContent=t(blocked||'reviewHint');
   if(stats&&!stats.count)$('warning').textContent=t('noOverlap');
   if(stats?.count&&stats.negative>stats.area/2)$('warning').textContent=t('inverted');
   const skipped=model.a.skipped+(model.b?.skipped||0);
   if(skipped)$('warning').textContent+='\n'+t('skip')+'  '+skipped;
   $('export').disabled=!list.length&&!stats?.count;
   if(mapping()){
     const f=s=>stats.count?fmt(P.stats(g,band(),s).near):'—';
     $('coverage').textContent=fmt(100*stats.coverage,1)+'% '+t('coverage');
     $('value').textContent=(stats.count?fmt(stats.near):'—')+' mm²';
     $('detail').textContent=t('negative')+'  '+(stats.count?fmt(stats.negative):'—')+' mm²  ·  '+t('min')+'  '+fmt(stats.min)+' mm';
     $('note').textContent=t('bandNote')+'   '+f(-.1)+' / '+f(.1)+' mm²';
   }else{
     $('value').textContent=fmt(last?.length)+' mm';
     $('detail').textContent=t('projection')+'   '+fmt(last?.span)+' mm';
     $('note').textContent=list.length>=2?t('repeat')+'  '+fmt(last.length-list.at(-2).length)+' mm':t('measureNote');
   }
 }
 function render(){
  $('source').textContent=t(model.source)+' · '+t(model.kind);
  $('pitch').textContent=grid().direction+'   '+t('step')+'  '+fmt(grid().step,3)+' mm';
  $('openB').disabled=model.source==='practice';$('map').disabled=!paired();
  $('opposing').disabled=!model.b;$('opposing').setAttribute('aria-pressed',String(opposing()));
  $('map').setAttribute('aria-pressed',String(mapping()));$('surface').setAttribute('aria-pressed',String(!mapping()&&!opposing()));
  $('threshold').disabled=!paired();$('legend').hidden=!mapping();
  $('range').textContent='0 – '+fmt(band())+' mm';
  $('confirmBox').hidden=!model.b||model.source==='practice';
  bitmap=bitmapFor(grid());readings();draw();
 }
async function task(fn){
   if(busy||$('info').open)return;
   busy=true;const token=++job;
   $('busy').hidden=false;$('busy').textContent=t('working');activeDrag=null;
   try{
     await new Promise(resolve=>setTimeout(resolve,20));
     if(token===job)await fn(token);
   }catch(e){if(token===job){syncPrefs();message(e.message||'format')}}
   finally{if(token===job){busy=false;$('busy').hidden=true}}
 }
 function newFile(which){
   if(busy)return;
   acceptCase=false;slot=which;$('file').value='';$('file').click();
 }
 $('file').onchange=async event=>{
  const file=event.target.files[0];if(!file||busy)return;
  const second=slot==='b';
  if(!/\.stl$/i.test(file.name)){message('format');return}
  if(file.size>P.binaryLimit){message('size');return}
  if(second&&!await ask('add','same'))return;
  if(!second&&(picks.length||model.source!=='practice')&&!await ask('leave','clear'))return;
  task(async token=>{
    const mesh=P.parse(await file.arrayBuffer());
    if(token!==job)return;
    if(second)put(model.a,mesh,'test',model.kind,prefs(),{keep:true});
    else put(mesh,null,'test','arch',defaults('+Z'));
  });
 };
 function handleCase(files,id){
   // Accept one explicit transfer from the hospital parent. Never relay bytes.
   if(!acceptCase||busy||$('info').open||!Array.isArray(files)||!files.length)return;
   acceptCase=false;
   task(()=>{
    const get=kind=>files.find(f=>f?.kind===kind&&typeof f.name==='string'&&/\.stl$/i.test(f.name));
    const upper=get('upper'),lower=get('lower');
    if(!upper&&!lower||files.length!==Number(!!upper)+Number(!!lower))throw Error('format');
    const a=P.parse((upper||lower).bytes), b=upper&&lower?P.parse(lower.bytes):null;
    const linkId=typeof id==='string'&&/^[a-f0-9]{32}$/i.test(id)?id:null;
    put(a,b,'case',upper?'upper':'lower',defaults(upper?'-Z':'+Z'),{linkId});
   });
 }
 async function project(reset=false){
   if(busy){syncPrefs();return}
   const config=reset?defaults(model.kind==='upper'?'-Z':'+Z'):prefs();
   if(picks.length&&!await ask('change','lose')){syncPrefs();return}
   task(()=>put(model.a,model.b,model.source,model.kind,config,{linkId:model.linkId}));
 }
 function save(){
  if(busy||$('export').disabled)return;
  const g=grid(),rows=[['oyudent_training','reference','axis','tilt_u_deg','tilt_v_deg','step_mm','measurement','number','unit','value']];
  function record(name,unit,num,n=1){
   if(!Number.isFinite(num))return;
   // User filenames and individual vertex coordinates never enter the CSV.
   const axis=g.direction[0]==='+'?'positive_':'negative_';
   rows.push([model.source,model.kind,axis+g.direction[1],g.tiltX,g.tiltY,fmt(g.step,6),name,n,unit,fmt(num,5)]);
  }
  pairs().forEach(({length,span},i)=>{record('straight_3d','mm',length,i+1);record('projected_span','mm',span,i+1)});
  if(paired()){
   const s=P.stats(g,band());
   record('paired_fraction','fraction',s.coverage);record('band_max','mm',band());
   if(s.count){
     record('projected_paired','mm2',s.area);record('projected_negative','mm2',s.negative);
     record('projected_in_band','mm2',s.near);record('min_signed_gap','mm',s.min);
     record('mean_signed_gap','mm',s.mean);record('max_signed_gap','mm',s.max);
     for(const shift of [-.1,.1])record('in_band_shift_'+(shift<0?'minus':'plus')+'_0.10_mm','mm2',P.stats(g,band(),shift).near);
   }
  }
  const blob=new Blob([rows.map(r=>r.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Oyudent-Arch-'+model.source+'.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function choose(e){
   if(!transform)return;
   const rect=view.getBoundingClientRect(),{x,y,k}=transform,g=grid();
   const cx=Math.floor((e.clientX-rect.left-x)/k),cy=g.height-1-Math.floor((e.clientY-rect.top-y)/k);
   const xyz=P.sample(g,cx,cy,opposing());
   if(!xyz){message('mark');return}
   message('');row=cy;col=cx;$('row').value=row;
   if(!mapping()&&!opposing()&&picks.length<16){
     const a=picks.at(-1);
     if(!(picks.length%2)||P.distance(a.xyz,xyz)>0)picks.push({col,row,xyz});
   }
   readings();draw();
 }
 view.onpointerdown=e=>{
   if(busy||e.button!==0||!e.isPrimary)return;
   activeDrag={id:e.pointerId,x:e.clientX,y:e.clientY,panX,panY,moved:false};
   view.setPointerCapture(e.pointerId);
 };
 view.onpointermove=e=>{
   if(!activeDrag||e.pointerId!==activeDrag.id)return;
   const dx=e.clientX-activeDrag.x,dy=e.clientY-activeDrag.y;
   if(Math.hypot(dx,dy)>4)activeDrag.moved=true;
   if(activeDrag.moved&&zoom>1){panX=activeDrag.panX+dx;panY=activeDrag.panY+dy;draw()}
 };
 view.onpointerup=e=>{
   if(!activeDrag||e.pointerId!==activeDrag.id)return;
   const d=activeDrag;activeDrag=null;if(!d.moved&&!busy)choose(e);
 };
 view.onpointercancel=()=>{activeDrag=null};
 function scale(z){const f=z/zoom;panX*=f;panY*=f;zoom=z;draw()}
 $('plus').onclick=()=>scale(Math.min(6,zoom*1.5));$('minus').onclick=()=>scale(Math.max(1,zoom/1.5));
 $('fit').onclick=()=>{center();draw()};
 $('row').oninput=e=>{row=+e.target.value;draw()};
 $('language').onclick=()=>{mn=!mn;message('');translate();render()};
 $('help').onclick=()=>ask('help','helpText',false);
 $('openA').onclick=()=>newFile('a');$('openB').onclick=()=>newFile('b');
 $('new').onclick=async()=>{if(!busy&&(model.source==='practice'&&!picks.length||await ask('leave','clear')))task(demo)};
 $('opposing').onclick=()=>{if(model.b){mode='opposing';render()}};
 $('surface').onclick=()=>{mode='surface';render()};
 $('map').onclick=()=>{if(paired()){mode='map';render()}};
 $('remove').onclick=()=>{picks.pop();readings();draw()};
 $('confirmed').onchange=()=>{mode=paired()?'map':'surface';render()};
 for(const id of ['axis','tiltX','tiltY','res'])$(id).onchange=()=>project();
 $('reset').onclick=()=>project(true);$('threshold').onchange=render;
 $('export').onclick=save;
 $('review').onclick=review;
 async function close(){
   if($('info').open||parent===window)return;
   if((model?.source!=='practice'||picks.length)&&!await ask('leave','clear'))return;
   job++;model=bitmap=null;picks=[];observer.disconnect();
   parent.postMessage({type:'oyudent-close-precision'},location.origin);
 }
 const observer=new ResizeObserver(draw);
 window.addEventListener('message',e=>{
   if(parent===window||e.source!==parent||e.origin==='null'||e.origin!==location.origin)return;
   if(e.data?.type==='oyudent-request-close-precision')close();
   if(e.data?.type==='oyudent-precision-case')handleCase(e.data.files,e.data.linkId);
 });
 for(const type of ['dragover','drop'])window.addEventListener(type,e=>e.preventDefault());
 window.addEventListener('pointerdown',()=>{acceptCase=false},{once:true});
 window.addEventListener('keydown',e=>{
   acceptCase=false;
   if(e.key==='Escape'&&!$('info').open){e.preventDefault();close()}
 });
 $('close').onclick=close;$('close').hidden=parent===window;
 translate();demo();observer.observe(view);observer.observe(profile);
 if(parent!==window&&location.origin!=='null')parent.postMessage({type:'oyudent-precision-ready'},location.origin);
})();
