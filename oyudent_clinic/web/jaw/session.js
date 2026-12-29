"use strict";
const arches={upper:null,lower:null};
const requests={upper:0,lower:0};
const oralReads=new Set();
function readingArch(key,active){
  if(active)oralReads.add(key);else oralReads.delete(key);
  for(const id of ["splintOpen","scansToSplint","studioOpen"]) $(id).disabled=oralReads.size>0;
}
const preview=$("oralPreview"), painter=preview.getContext("2d");
let alignment=null, picks=[], pointer=null;
const sliceHint=$("sliceHint").textContent;
const archName=key=>key==="upper"?"Upper":"Lower";

function refreshArch(key) {
  const arch=arches[key];
  document.dispatchEvent(new CustomEvent("archupdate",{detail:key}));
  $(key+"Show").disabled=!arch?.aligned;
  $(key+"Show").checked=!!arch?.aligned;
  $(key+"Align").disabled=$(key+"Remove").disabled=!arch;
  $(key+"Info").textContent=(arch?.label || "No scan loaded")+
    (arch?.reduced?" · Reduced STL mesh":arch && !arch.demo && !arch.mesh?" · Points only. Use a smaller STL for guards.":"");
}
function resetSession(demo) {
  if ($("jawTracker").open) $("jawTracker").close();
  if($("studio").open) $("studio").close();
  document.dispatchEvent(new Event("studyreset"));
  if($("patient").open) $("patient").close();
  stopVideo();
  closeAlignment();
  $("showCBCT").checked=true;
  $("fraction").value=100;
  $("oralStatus").textContent="";
  for(const key of Object.keys(arches)) {
    requests[key]++;
    readingArch(key,false);
    arches[key]=null;
    if(demo) {
      const arch=Oral.demo(key==="lower");
      arches[key]={...arch,aligned:arch.points,label:"Synthetic arch",demo:true};
    }
    refreshArch(key);
  }
}
const fitText=(en,mn)=>document.documentElement.lang==="mn"?mn:en;
const fitChanged=()=>fitText("The surface changed. Run Auto align again.","Гадаргуу өөрчлөгдлөө. Автоматаар дахин тааруулна уу.");
function closeAlignment() {
  if(alignment?.candidate || alignment?.job) discardFit();
  alignment=null;
  pointer=null;
  picks=[];
  $("alignment").hidden=true;
  document.body.classList.remove("aligning");
  $("sliceHint").textContent=sliceHint;
  if(volume) drawSlice();
}
function discardFit(message=fitText("Check the bite level and use a full arch scan in millimetres.",
  "Зуултын түвшнийг шалгана уу. Бүтэн нумын сканыг миллиметрээр оруулна уу.")) {
  if(alignment) {
    alignment.job?.abort();
    alignment.job=alignment.candidate=null;
  }
  $("fitReview").hidden=$("fitApproval").hidden=$("resetFit").hidden=true;
  $("fitRegions").replaceChildren();
  $("fitMap").onclick=null;
  $("fitMap").getContext("2d").clearRect(0,0,$("fitMap").width,$("fitMap").height);
  $("confirmFit").checked=false;
  $("acceptFit").disabled=true;
  $("autoFitInfo").textContent=message;
  $("autoFitInfo").classList.remove("warn");
  $("autoFit").disabled=false;
  $("refineFit").disabled=alignment?.target.length!==3;
  drawScene();
}
function fitCurrent(fit) {
  return fit && alignment?.candidate===fit && fit.version===maskVersion &&
    fit.scan===arches[alignment.key] && fit.bite===$("bite").valueAsNumber;
}
function reviewMap(fit) {
  const {samples,regions,edges}=fit.report,canvas=$("fitMap"),ctx=canvas.getContext("2d");
  const {width:w,height:h}=canvas;
  const xs=samples.map(s=>s.p[0]),ys=samples.map(s=>s.p[1]);
  const lo=Math.min(...xs),hi=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const scale=Math.min((w-28)/(hi-lo||1),(h-28)/(bottom-top||1));
  const x=v=>w/2+scale*(v-(hi+lo)/2),y=v=>h/2+scale*(v-(top+bottom)/2);
  function paint(selected) {
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle="#455751";
    for(const boundary of edges) ctx.fillRect(x(boundary),0,1,h);
    // Occlusal projection in local acquisition coordinates, with the largest
    // distance painted last. Avoid assuming patient laterality from a display axis.
    for(const {p,d} of samples) {
      ctx.fillStyle=d<=.75?"#73d8bc":d<=1.5?"#f3c969":"#ff7f94";
      ctx.fillRect(x(p[0])-3,y(p[1])-3,6,6);
    }
    if(!selected) return;
    ctx.strokeStyle="white";ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(x(selected.p[0]),y(selected.p[1]),11,0,2*Math.PI);ctx.stroke();
  }
  function jump(point) {
    if(!fitCurrent(fit)) return;
    const [u,v,z]=point.p;
    mpr.locate(dental.voxel(u,v,fit.bite+z));
    $("fitFocus").textContent=fitText("At crosshair · ","Сонгосон цэг · ")+point.d.toFixed(2)+" mm";
    paint(point);
  }
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    const u=(e.clientX-rect.left)*w/rect.width,v=(e.clientY-rect.top)*h/rect.height;
    let closest,dist=28**2;
    for(const item of samples) {
      const d=(x(item.p[0])-u)**2+(y(item.p[1])-v)**2;
      if(d<=dist) {closest=item;dist=d;}
    }
    if(closest) jump(closest);
  };
  $("fitFocus").textContent="";
  $("fitSampleCount").textContent=samples.length+fitText(" held-out points"," шалгах цэг");
  const titles=fitText(["Map left","Center","Map right"],["Зүүн хэсэг","Төв","Баруун хэсэг"]);
  $("fitRegions").replaceChildren(...regions.map((r,i)=>{
    const button=document.createElement("button");
    button.disabled=!r.count;
    button.classList.toggle("warn",r.warn);
    button.textContent=titles[i]+"\n"+(r.count?"P90 "+r.p90.toFixed(2)+" mm":"—");
    button.onclick=()=>jump(r.focus);
    return button;
  }));
  $("fitReview").hidden=false;
  paint();
}
function previewFit(transform,label,summary,report=null) {
  const scan=arches[alignment.key];
  const fit={scan,points:scan.points.map(transform),transform,label,report,
    version:maskVersion,bite:$("bite").valueAsNumber};
  alignment.candidate=fit;
  $("resetFit").hidden=false;
  $("autoFitInfo").textContent=summary;
  $("autoFitInfo").classList.toggle("warn",!!report?.weak || !report);
  if(report) reviewMap(fit);
  $("fitApproval").hidden=!!report?.weak;
  $("sliceHint").textContent=report?.weak?fitText("Proposal blocked. Check the scan or mark three pairs.",
    "Тааруулалтыг ашиглах боломжгүй. Сканаа шалгах эсвэл гурван хос цэг сонгоно уу."):
    fitText("Review the patient's arch and overlay from multiple views.","Үйлчлүүлэгчийн нум болон давхаргыг хэд хэдэн талаас шалгана уу.");
  drawScene();
  $("registrationBox").scrollIntoView({block:"nearest"});
}
function autoFit(manual=false) {
  if(!alignment) return;
  const task=alignment;
  discardFit(fitText("Matching the oral scan to the CBCT crown surfaces…","Амны сканыг CBCT дээрх шүдний гадаргуутай тааруулж байна…"));
  const job=task.job=new AbortController();
  const scan=arches[task.key],version=maskVersion,bite=$("bite").valueAsNumber;
  $("sliceHint").textContent=$("autoFitInfo").textContent;
  $("autoFit").disabled=$("refineFit").disabled=true;
  $("resetFit").hidden=false;
  setTimeout(async()=>{
    if(task!==alignment || job.signal.aborted) return;
    try {
      if(!jawMask) throw Error(fitText("Run Auto separate in Movement before automatic alignment.",
        "Эхлээд Хөдөлгөөн хэсэгт эрүүг автоматаар ялгана уу."));
      const frame=ToothLab.frame(volume,dental,bite),lower=task.key==="lower",path=panorama.path();
      let seed;
      if(manual) {
        const targets=task.target.map(p=>world(volume,p));
        Oral.fit(task.source,targets); // reject degenerate landmarks
        seed=Registration.rigid(targets.map(frame.local),task.source);
      }
      const target=Registration.crowns(mesh,frame,path,lower);
      const alternative=Registration.crowns(mesh,frame,path,!lower);
      const fit=await Registration.propose([scan.points,target,lower,{seed,alternative}],job.signal);
      if(!fit || task!==alignment || job.signal.aborted) return;
      if(version!==maskVersion || scan!==arches[task.key] || bite!==$("bite").valueAsNumber)
        return discardFit(fitChanged());
      const summary=Math.round(fit.coverage*100)+fitText("% within 1.5 mm · Median ","% нь 1.5 мм дотор · Медиан ")+
        fit.median.toFixed(2)+" mm · "+"90% RMS "+fit.rms.toFixed(2)+" mm";
      const reasons={
        distance:fitText("Large deviations. Check the bite plane and threshold.","Зөрүү их байна. Зуултын түвшин, босгыг шалгана уу."),
        region:fitText("Check the marked regions for missing surfaces.","Тэмдэглэсэн хэсэгт гадаргуу дутуу эсэхийг шалгана уу."),
        orientation:fitText("Ambiguous rotation. Refine with three point pairs.","Эргэлт тодорхойгүй. Гурван хос цэгээр нарийвчилна уу."),
        arch:fitText("The other arch fits as well or better. Check upper and lower scans.","Нөгөө нумтай мөн таарч байна. Дээд, доод сканаа шалгана уу."),
        drift:fitText("Fit moved too far from selected points. Recheck all pairs.","Сонгосон цэгүүдээс хэт хол зөрлөө. Цэгүүдээ дахин шалгана уу.")
      };
      const guidance=fit.weak?fit.issues.map(code=>reasons[code]).join(" "):
        fitText("Sample distances cannot verify the patient or bite.","Цэгийн зөрүүгээр үйлчлүүлэгч болон зуултыг батлах боломжгүй.");
      const label=manual?fitText("Refined","Нарийвчилсан"):fitText("Auto aligned","Автоматаар тааруулсан");
      previewFit(p=>frame.world(fit.transform(p)),label+" · "+summary,summary+". "+guidance,fit);
    } catch(error) {
      if(task!==alignment || job.signal.aborted) return;
      $("sliceHint").textContent=$("pairStatus").textContent;
      $("autoFitInfo").textContent=error.message;
      $("autoFitInfo").classList.add("warn");
      $("resetFit").hidden=true;
    } finally {
      if(task===alignment && task.job===job) {
        task.job=null;
        $("autoFit").disabled=false;
        $("refineFit").disabled=task.target.length!==3;
      }
    }
  },20);
}
$("autoFit").onclick=()=>autoFit();
$("refineFit").onclick=()=>autoFit(true);
$("resetFit").onclick=()=>{discardFit();updatePairs();};
$("confirmFit").onchange=()=>$("acceptFit").disabled=!$("confirmFit").checked;
$("acceptFit").onclick=()=>{
  const fit=alignment?.candidate;
  if(!fit || fit.report?.weak || !$("confirmFit").checked) return;
  if(!fitCurrent(fit)) return discardFit(fitChanged());
  commitAlignment(fit.points,fit.label,fit.transform);
};
function openAlignment(key) {
  if(alignment) closeAlignment();
  if(panorama.active()) panorama.mode(false);
  expand(null);
  mpr.selectTool("locate");
  alignment={key,source:[],target:[],yaw:0,pitch:-1.15,zoom:1};
  $("alignment").hidden=false;
  $("alignTitle").textContent=fitText(archName(key)+" arch alignment",key==="upper"?"Дээд нум тааруулах":"Доод нум тааруулах");
  $("resetFit").textContent=fitText("Discard proposal","Саналыг цуцлах");
  $("fitMapTitle").textContent=fitText("Crown deviations","Шүдний зөрүү");
  $("fitRegionHint").textContent=fitText("CBCT → nearest oral point. Click the map to inspect a slice. Region buttons jump to the 90th percentile (P90).",
    "CBCT → амны сканы хамгийн ойр цэг. Зүсэлтэд харахын тулд цэг эсвэл бүс сонгоно уу. P90 нь зайн 90-р перцентиль.");
  $("fitConfirmText").textContent=fitText("I checked the patient, arch and overlay from multiple views.",
    "Үйлчлүүлэгч, шүдний нум, давхаргыг хэд хэдэн талаас шалгасан.");
  $("fit").textContent=fitText("Preview points","Цэгээр урьдчилан харах");
  $("refineFit").textContent=fitText("Refine from points","Цэгээр нарийвчлах");
  $("oralStatus").textContent="";
  discardFit();
  document.body.classList.add("aligning");
  updatePairs();
  $("alignment").scrollIntoView({block:"nearest"});
}
function updatePairs() {
  if(alignment.candidate || alignment.job) discardFit();
  const {source,target}=alignment;
  const ready=target.length===3;
  $("fit").disabled=$("refineFit").disabled=!ready;
  $("undoPair").disabled=!source.length;
  $("pairStatus").textContent=ready ? fitText("Preview the three points or refine on the crowns.","Гурван цэгээр үзэх эсвэл гадаргуугаар нарийвчилна уу.") :
    !source.length ? fitText("Optional manual fit · Select a point on the oral scan to begin.","Гараар тааруулах бол амны скан дээр цэг сонгоно уу.") :
    source.length===target.length ? fitText("Select oral point ","Амны скан дээрх цэг ")+(source.length+1)+" / 3" :
    fitText("Choose matching CBCT point in the slice · ","Зүсэлт дээр тохирох CBCT цэгийг сонгоно уу · ")+source.length;
  $("sliceHint").textContent=$("pairStatus").textContent;
  drawOral();
  drawSlice();
}
function mark(ctx,x,y,i,radius) {
  ctx.fillStyle="#ffd08a";
  ctx.beginPath();
  ctx.arc(x,y,radius,0,2*Math.PI);
  ctx.fill();
  ctx.fillStyle="#141820";
  ctx.font="bold "+Math.max(2,Math.round(radius*1.4))+"px system-ui";
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.fillText(String(i+1),x,y);
}
// The linked slice views draw the target markers in their respective planes.
function drawOral() {
  const {key,yaw,pitch,zoom,source}=alignment;
  const {points,center,extent}=arches[key];
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
  const scale=preview.height*zoom/extent;
  function project(point) {
    const [x,y,z]=sub(point,center);
    const d=s*x+c*y;
    return {x:preview.width/2+scale*(c*x-s*y),y:preview.height/2-scale*(a*z-b*d),depth:a*d+b*z,point};
  }
  picks=points.map(project).sort((u,v)=>v.depth-u.depth);
  painter.clearRect(0,0,preview.width,preview.height);
  painter.fillStyle=key==="upper"?"#d5b2ff":"#ff997d";
  for(const p of picks) {
    painter.globalAlpha=Math.min(1,Math.max(0.28,0.68-p.depth/extent));
    painter.fillRect(p.x-2,p.y-2,4,4);
  }
  painter.globalAlpha=1;
  source.forEach((point,i)=>{
    const p=project(point);
    mark(painter,p.x,p.y,i,13);
  });
}
preview.onpointerdown=e=>{
  pointer={x:e.clientX,y:e.clientY,yaw:alignment.yaw,pitch:alignment.pitch,moved:false};
  preview.setPointerCapture(e.pointerId);
};
preview.onpointermove=e=>{
  if(!pointer) return;
  const dx=e.clientX-pointer.x, dy=e.clientY-pointer.y;
  if(Math.hypot(dx,dy)<4 && !pointer.moved) return;
  pointer.moved=true;
  alignment.yaw=pointer.yaw+dx*0.01;
  alignment.pitch=pointer.pitch+dy*0.01;
  drawOral();
};
preview.onlostpointercapture=()=>pointer=null;
preview.onpointerup=e=>{
  if(!pointer || pointer.moved || !alignment) return;
  const {source,target}=alignment;
  pointer=null;
  if(source.length!==target.length || source.length===3) return;
  const rect=preview.getBoundingClientRect();
  const x=(e.clientX-rect.left)*preview.width/rect.width;
  const y=(e.clientY-rect.top)*preview.height/rect.height;
  // Prefer the visible surface when several vertices occupy the same pixel.
  let best=null, distance=12;
  for(let i=picks.length-1;i>=0;i--) {
    const p=picks[i], d=Math.hypot(p.x-x,p.y-y);
    if(d<distance) {
      best=p.point;
      distance=d;
      if(d<=2) break;
    }
  }
  if(!best) {
    $("pairStatus").textContent="Click closer to the oral scan surface.";
    return;
  }
  source.push(best);
  updatePairs();
};
preview.addEventListener("wheel",e=>{
  e.preventDefault();
  alignment.zoom=Math.max(0.4,Math.min(5,alignment.zoom*Math.exp(-e.deltaY/1000)));
  drawOral();
},{passive:false});
function pickTarget(point) {
  if(alignment.source.length===alignment.target.length) return;
  alignment.target.push(point);
  updatePairs();
}
$("undoPair").onclick=()=>{
  const {source,target}=alignment;
  if(source.length===target.length) target.pop();
  else source.pop();
  updatePairs();
};
function commitAlignment(points,label,transform=p=>p) {
  const key=alignment.key;
  arches[key].registration=transform;
  arches[key].aligned=points;
  arches[key].label=label;
  refreshArch(key);
  closeAlignment();
  drawScene();
  $("oralStatus").textContent=archName(key)+" overlay active. Check alignment visually in several views.";
  scene.scrollIntoView({block:"nearest"});
}
$("fit").onclick=()=>{
  try {
    discardFit();
    const {source,target}=alignment;
    const fit=Oral.fit(source,target.map(p=>world(volume,p)));
    const label=fitText("Manual fit · point RMS ","Гараар тааруулсан · цэгийн RMS ")+fit.rms.toFixed(2)+" mm";
    previewFit(fit.transform,label,label+". "+fitText("Only the selected points were checked. Refine to see surface deviations.",
      "Зөвхөн сонгосон цэгүүдийг шалгасан. Гадаргуугийн зөрүүг харахын тулд нарийвчилна уу."));
  } catch(error) {
    $("pairStatus").textContent=error.message;
  }
};
$("original").onclick=()=>{
  discardFit();
  const label=fitText("Original coordinates · unverified","Анхны координат · шалгаагүй");
  previewFit(p=>p,label,label+". "+fitText("Use only if the oral scan was exported in this CBCT frame.",
    "Зөвхөн энэ CBCT-ийн координатаар экспортолсон сканд ашиглана уу."));
};
$("closeAlign").onclick=closeAlignment;
for(const key of Object.keys(arches)) {
  $(key+"Show").onchange=()=>{drawScene();if(volume?.educational)drawSlice()};
  $(key+"Align").onclick=()=>openAlignment(key);
  $(key+"Remove").onclick=()=>{
    requests[key]++;
    readingArch(key,false);
    arches[key]=null;
    $("oralStatus").textContent="";
    refreshArch(key);
    drawScene();
  };
  $(key+"File").onchange=async e=>{
    const file=e.target.files[0];
    e.target.value="";
    if(!file || volume?.educational) return;
    document.dispatchEvent(new Event("importstart"));
    const request=++requests[key];
    readingArch(key,true);
    $("oralStatus").textContent="Reading "+key+" scan…";
    try {
      if(file.size>100000000) throw Error("Select a scan under 100 MB.");
      const buffer=await file.arrayBuffer();
      if(request!==requests[key]) return;
      const arch=Oral.read(buffer,file.name.split(".").pop().toLowerCase(),true);
      for(const other of Object.keys(arches)) {
        if(arches[other]?.demo) {
          arches[other]=null;
          refreshArch(other);
        }
      }
      arches[key]={...arch,label:"Awaiting alignment"};
      refreshArch(key);
      drawScene();
      openAlignment(key);
      autoFit();
    } catch(error) {
      if(request===requests[key]) $("oralStatus").textContent="Import stopped · "+error.message;
    } finally {if(request===requests[key])readingArch(key,false);}
  };
}

let videoRequest=0, videoPending=false;
const video=$("video");
const cameraText=(en,mn)=>document.documentElement.lang==="mn"?mn:en;
// Magnification is presentation-only. The tracker always sees the original
// video pixels. Keep the mouth centered without showing edges of the frame.
const cameraPreview=(()=>{
  let zoom=1, focus=[.5,.5], automatic=false, previousTime;
  const automaticButton=$("cameraAuto");
  function paint(){
    const shift=focus.map(v=>Math.min((zoom-1)*50,Math.max((1-zoom)*50,(.5-v)*zoom*100)));
    video.style.transform=zoom===1?"":"translate("+shift[0]+"%,"+shift[1]+"%) scale("+zoom+")";
  }
  function setZoom(next){
    zoom=Math.max(1,Math.min(4,next));
    const label=(Math.round(zoom*10)/10)+"×";
    if($("cameraScale").textContent!==label)$("cameraScale").textContent=label;
    $("cameraLess").disabled=$("cameraReset").disabled=zoom===1;
    $("cameraMore").disabled=zoom===4;
    paint();
  }
  function auto(on){
    automatic=on;
    previousTime=undefined;
    automaticButton.setAttribute("aria-pressed",String(on));
  }
  function manual(delta){
    auto(false);
    setZoom(delta ? Math.round(zoom*2)/2 + delta : 1);
  }
  $("cameraLess").onclick=()=>manual(-.5);
  $("cameraMore").onclick=()=>manual(.5);
  $("cameraReset").onclick=()=>manual(0);
  automaticButton.onclick=()=>auto(!automatic);
  function size(){
    if(video.videoWidth && video.videoHeight)
      $("cameraPreview").style.setProperty("--feed-aspect",video.videoWidth/video.videoHeight);
  }
  video.addEventListener("resize",size);
  function show(active){
    auto(false);
    automaticButton.hidden=!active || !$("jawTracker").open;
    automaticButton.textContent=cameraText("Auto zoom","Автоматаар ойртуулах");
    automaticButton.title=cameraText("Keep the mouth in view","Амны хэсгийг дагаж томруулах");
    $("cameraZoom").hidden=!active;
    $("faceGuide").hidden=true;
    focus=[.5,.5];
    setZoom(1);
    if(!active){
      $("cameraPreview").style.removeProperty("--feed-aspect");
      return;
    }
    size();
    $("cameraLess").setAttribute("aria-label",cameraText("Zoom camera out","Дүрсийг холдуулах"));
    $("cameraMore").setAttribute("aria-label",cameraText("Zoom camera in","Дүрсийг ойртуулах"));
    $("cameraReset").textContent=cameraText("Reset","Хэвийн");
  }
  function follow(point, target, now){
    focus=point || [.5,.5];
    // Show the whole frame for re-centering. Restore the chosen zoom only
    // after a valid face is found again.
    if(!point){
      previousTime=undefined;
      if(automatic)setZoom(1);
      video.style.transform="";
    } else if(automatic && Number.isFinite(target) && Number.isFinite(now)){
      const dt=previousTime==null ? 33 : Math.min(120,Math.max(0,now-previousTime));
      previousTime=now;
      // Ignore minor size jitter and pull back faster than zooming in.
      const delta=target-zoom;
      if(Math.abs(delta)>.045)setZoom(zoom+delta*(1-Math.exp(-dt/(delta<0?135:290))));
      else paint();
    } else if(zoom!==1)paint();
  }
  return {show,follow};
})();
function stopVideo(message="") {
  videoRequest++;
  videoPending=false;
  video.srcObject?.getTracks().forEach(track=>track.stop());
  video.srcObject=null;
  cameraPreview.show(false);
  $("live").hidden=true;
  document.body.classList.remove("live");
  $("videoToggle").textContent="Start camera";
  $("videoStatus").textContent=message;
  video.dispatchEvent(new Event("camerastop"));
}
$("videoToggle").onclick=async ()=>{
  if(videoPending || video.srcObject) return stopVideo();
  return startVideo();
};
async function startVideo() {
  if(document.hidden || videoPending || video.srcObject) return;
  if(!navigator.mediaDevices?.getUserMedia) {
    stopVideo(cameraText("Camera unavailable. Open the viewer over HTTPS or localhost with camera access.","Камер ажиллахгүй байна. HTTPS эсвэл localhost хаягаар нээж камерын зөвшөөрлөө шалгана уу."));
    return;
  }
  const request=++videoRequest;
  videoPending=true;
  $("videoToggle").textContent="Cancel camera";
  $("videoStatus").textContent=cameraText("Waiting for camera access…","Камерын зөвшөөрөл хүлээж байна…");
  try {
    // Prefer a sharp preview for magnification. All constraints are optional
    // so integrated webcams can negotiate their available resolution and rate.
    const tracking=$("jawTracker").open;
    let stream;
    try {
      stream=await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:tracking?1920:1280},height:{ideal:tracking?1080:720},
          frameRate:{ideal:tracking?60:30}},audio:false
      });
    } catch(error) {
      if(request!==videoRequest || document.hidden ||
          !["OverconstrainedError","TypeError"].includes(error.name)) throw error;
      stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    }
    if(request!==videoRequest) {
      stream.getTracks().forEach(track=>track.stop());
      return;
    }
    video.srcObject=stream;
    for(const track of stream.getVideoTracks()) track.onended=()=>{
      if(request===videoRequest) stopVideo(cameraText("Camera disconnected.","Камер салсан байна."));
    };
    await video.play();
    if(request!==videoRequest) return;
    videoPending=false;
    cameraPreview.show(true);
    $("videoToggle").textContent="Stop camera";
    $("videoStatus").textContent="";
    $("live").hidden=$("jawTracker").open;
    document.body.classList.add("live");
    return true;
  } catch(error) {
    if(request===videoRequest) stopVideo(error.name==="NotAllowedError" ?
      cameraText("Camera access declined. The scan viewer is still available.","Камерын зөвшөөрөл олгосонгүй. Зургаа үргэлжлүүлэн үзэж болно.") :
      cameraText("Camera unavailable. Check that it is connected and free, then retry.","Камер холбогдсон эсэх, өөр програм ашиглаж байгаа эсэхийг шалгаад дахин оролдоно уу."));
  }
}
$("stopVideo").onclick=()=>stopVideo();
window.addEventListener("pagehide",()=>stopVideo());
document.addEventListener("visibilitychange",()=>{
  if(document.hidden && (videoPending || video.srcObject)) stopVideo(cameraText("Camera stopped while the viewer was hidden.","Цонх далд болсон тул камерыг унтраалаа."));
});
// paired-case.js starts the viewer once navigation and anatomy controls are ready.
