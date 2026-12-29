"use strict";
(()=>{
  const dialog=$("studio"),views=[$("scanA"),$("scanB")],T=ToothLab;
  const palette=[[207,117,134],[110,212,216],[252,189,117],[174,160,244],[156,216,148],[117,176,248],[244,153,179]];
  const color=i=>i?palette[1+(i-1)%6]:palette[0];
  const values=[...fields("toothShift",["Left","Back","Up"],.1),...fields("toothTurn",["X","Y","Z"],1)];
  const empty=()=>[0,0,0,0,0,0];
  const num=id=>$(id).valueAsNumber;
  const side=key=>key==="lower"?-1:1;
  const name=key=>key==="lower"?"Lower":"Upper";
  const hasOral=key=>arches[key]?.aligned && (arches[key].demo || arches[key].mesh);
  const defaultSource=key=>hasOral(key)?"oral":"cbct";
  let current,other,source,arch,mode,cache={},shell,frame,look,angle,zoom,drag,labels=[],pending,animation,picks,stroke;
  let method="geometry",aiEnabled=false,computing=false,aiCrop,aiRequest=0;
  let saved={geometry:{cache}};
  const cropKey=()=>JSON.stringify([num("bite"),panorama.path().map(p=>[p.x,p.y])]);
  function aiStatus(text,warn=false) {
    $("aiStatus").textContent=text;
    $("aiStatus").classList.toggle("warn",warn);
  }
  function busy(value) {
    computing=value;
    $("segMethod").disabled=value;
    $("runAI").textContent=value?"Stop AI":saved.mirror?"Show full AI":"Run offline AI";
  }
  function clearResults() {
    aiRequest++;
    ToothAI.reset();
    method=$("segMethod").value="geometry";
    aiEnabled=false;
    cache={};saved={geometry:{cache}};
    $("useFusion").checked=true;
    busy(false);aiStatus("");
  }
  function changeMethod(key) {
    method=$("segMethod").value=key;
    cache=saved[key].data?.report && $("useFusion").checked?saved[key].combined:saved[key].cache;
    aiEnabled=key!=="geometry";
    const report=saved[key].data?.report;
    if(report) {
      const changed=report.entries.filter(e=>e.label!==e.raw).length;
      aiStatus(report.entries.length+" candidates across both arches · "+changed+" reassigned · "+report.splits+
        " splits · "+report.ignored+" rejected as background. Verify all estimates.",true);
    } else aiStatus(aiEnabled?"Original single model · Review every region and root.":"Geometric estimates active.");
    if(dialog.open) sync();
  }
  async function runMethod(key) {
    if(computing) return;
    if(saved[key]) return changeMethod(key);
    $("segMethod").value=method;
    if(!ToothAI.available) return aiStatus("Open Start Offline AI.cmd in the desktop package for neural models.",true);
    const scan=volume,request=++aiRequest;
    busy(true);
    aiCrop=cropKey();
    aiStatus("Preparing both arches locally…");
    try {
      const data=await ToothAI.infer(volume,dental,panorama.path(),num("bite"),aiStatus,key);
      if(request!==aiRequest || scan!==volume || !data) return;
      saved[key]={cache:{},combined:{},data};
      changeMethod(key);
    } catch(error) {
      if(request===aiRequest && scan===volume) aiStatus(error.message,true);
    } finally {
      if(request===aiRequest && scan===volume) busy(false);
    }
  }
  $("segMethod").onchange=()=>runMethod($("segMethod").value);
  $("useFusion").onchange=()=>changeMethod(method);
  $("runAI").onclick=()=>{
    if(!computing) return runMethod("mirror");
    ToothAI.cancel();
    aiStatus("Stopping after the current calculation…");
  };
  const rootReview=createRootReview({get:()=>current,active:()=>mode==="roots",color,redraw,regionUI,
    select:id=>{current.selected=id;regionUI();redraw();}});
  const withRoots=()=>mode==="roots" || (mode==="preview" && $("showRoots").checked);
  const isolated=()=>["roots","preview"].includes(mode) && $("onlyTooth").checked;
  function estimateRoots(obj) {
    if(obj.roots) return;
    try {
      const vol=RootLab.sample(dental,obj,num("threshold"));
      obj.roots=obj.ai?ToothAI.roots(vol,obj.ai):RootLab.estimate(vol);
      if(obj.ai?.recovered) CrownFusion.recoverRoots(obj.roots,obj.ai);
      obj.rootError="";
    } catch(error) {
      obj.rootError=error.message;
    }
  }
  function message(text,error=false) {
    $("studioMessage").textContent=text;
    $("studioMessage").classList.toggle("error",error);
  }
  function build(key,src,guardOnly=false) {
    const entry=cache[key];
    if(!guardOnly && entry && entry.arch===arches[key] && entry.registration===arches[key]?.registration &&
       entry.version===maskVersion && entry.src===src && entry.bite===num("bite")) return entry;
    const teaching=!guardOnly && !aiEnabled && src==="oral" && typeof PairedCase!=="undefined" &&
      PairedCase.installed(volume,arches);
    if(!guardOnly && !teaching && !jawMask && !aiEnabled) throw Error("Choose Auto separate in Movement before using Tooth studio.");
    const sign=side(key),bite=num("bite"),path=panorama.path();
    let parts,convert=frame.local,mask=0;
    if(src==="oral") {
      const scan=arches[key];
      if(!hasOral(key)) throw Error("Open the "+key+" STL in Oral scans and accept the alignment before continuing.");
      if(scan.demo) {
        const demo=Teaching.arch(key==="lower");
        parts=[demo.base,...demo.crowns];
      } else {
        parts=[scan.mesh];
        convert=p=>frame.local(scan.registration(p));
      }
    } else {
      parts=[mesh];mask=key==="lower"?1:2;
    }
    // Guard generation needs a registered oral surface, never a tooth prediction.
    if(guardOnly) {
      const native=examplePair()?SplintLab.teachingArch(arches[key],key):null;
      const raw=native?.raw || T.collect(parts,convert,path,sign);
      const model=Surface.fromTriangles(raw.xyz,raw.faces,[255,242,216]);
      model.moving.fill(1);
      return {raw,model,sign,spans:native?.spans,arch:arches[key],centers:[null,[0,0,0]],moves:[empty(),empty()]};
    }
    const ai=aiEnabled?ToothAI.arch(saved[method].data,sign,bite,6,path):null;
    const crowns=teaching?T.teachingCrowns(arches[key],frame.local,sign):null;
    const raw=crowns?.raw || (ai && src==="cbct"?ToothAI.surfaces(ai):T.collect(parts,convert,path,sign,mask));
    if(ai && src==="oral") {
      ToothAI.transfer(raw,ai);
      if($("useFusion").checked) CrownFusion.combine(raw,ai,dental,path,num("threshold"));
    }
    const cuts=crowns?.cuts || (ai?ai.numbers.map((_,i)=>i):T.boundaries(dental,path,bite,sign,num("threshold"),6));
    const obj={ai,arch:arches[key],registration:arches[key]?.registration,src,sign,raw,cuts,bite,depth:6,version:maskVersion,selected:Math.ceil((cuts.length-1)/2)};
    separateRegions(obj);
    cache[key]=obj;
    return obj;
  }
  function separateRegions(obj) {
    const {model,centers}=T.partition(obj.raw,obj.cuts,obj.depth);
    obj.model=model;obj.centers=centers;obj.moves=centers.map(empty);
    obj.roots=null;obj.rootError="";
    // Omit fixed tissue only in the linked view. Keep the regular model,
    // face IDs, oral alignment and guard geometry untouched.
    obj.crowns={...model,triangles:model.triangles.filter(i=>model.moving[i]!==0)};
    obj.selected=T.clamp(obj.selected,1,centers.length-1);
    if(obj.ai && !centers[obj.selected]) {
      const first=centers.findIndex((c,i)=>i>0 && c);
      if(first>0) obj.selected=first;
    }
  }
  function identity() {
    const ai=current.ai;
    return ai?.data.report?.entries[ai.ids[current.selected-1]-1];
  }
  $("fdiEdit").onchange=()=>{
    identity().manual=Number($("fdiEdit").value);
    regionUI();
  };
  $("resetFdi").onclick=()=>{delete identity().manual;regionUI();};
  function reviewIdentity() {
    const entry=identity();
    $("identityReview").hidden=!entry;
    if(!entry) return;
    const {ai,sign}=current, fdi=ToothAI.fdi;
    const assigned=ai.ids.map(id=>ai.data.report.entries[id-1]).map(e=>e.manual??e.label);
    const choices=Array.from({length:16},(_,k)=>k+(sign===1?1:17));
    const value=entry.manual??entry.label;
    $("fdiEdit").replaceChildren(...[0,...choices].map(k=>new Option(k?"FDI "+fdi(k):"Unknown",String(k))));
    $("fdiEdit").value=String(value);
    $("resetFdi").disabled=entry.manual===undefined;
    const notes=[(entry.raw?"Original FDI "+fdi(entry.raw):"Original background")+" → proposed "+fdi(entry.label)];
    if(entry.recovered) notes.push("extra oral crown candidate");
    else if(entry.oral) notes.push("oral crown matched");
    if(entry.densityRoot) notes.push("root estimated from connected CBCT density");
    if(entry.previous) notes.push("oral check changed FDI "+fdi(entry.previous));
    if(entry.rescued) notes.push("second pass only");
    if(entry.override) notes.push("arch changed by bite");
    if(entry.revised) notes.push("duplicate resolved by order");
    if(entry.split) notes.push("split mask");
    if(entry.weak) notes.push("low model support");
    const duplicate=value && assigned.filter(v=>v===value).length>1;
    if(duplicate) notes.push("duplicate number");
    $("identityDetail").classList.toggle("warn",!!duplicate || ai.conflicts[current.selected-1]);
    $("identityDetail").textContent=notes.join(" · ")+". Verify against the scan.";
    const gaps=choices.filter(k=>!assigned.includes(k)).map(fdi);
    $("numberGaps").textContent=gaps.length?"Unassigned FDI positions · "+gaps.join(", ")+". The scan may omit these teeth or the model may have missed them.":"All 16 positions have an estimate. Check the masks.";
  }
  function regionUI() {
    const {centers,cuts,selected:id,depth,moves}=current;
    reviewIdentity();
    $("regionHeading").textContent=(current.ai?localText("AI region ","AI хэсэг "):localText("Region ","Хэсэг "))+id;
    $("regionCount").textContent=(centers.length-1)+localText(" estimates"," тооцоолсон хэсэг")+
      (current.ai?.excluded?" · "+current.ai.excluded+localText(" excluded"," хассан"):"");
    $("undoFaces").disabled=!current.undo?.length;
    $("undoSplit").disabled=!current.beforeSplit;
    $("splitAtPoint").disabled=cuts.length>=33;
    $("regionList").replaceChildren(...centers.slice(1).map((center,k)=>{
      const n=k+1,button=document.createElement("button");
      const root=current.roots?.parts[n];
      const caution=current.ai?.conflicts[k] || (withRoots() && (!root || root.warning));
      button.textContent=(current.ai?current.ai.numbers[n]:n)+(!center?"?":caution?"!":"");
      button.title=!center?"Empty region. Review the registration or paint the crown.":caution?(root?.warning||"Check missing root or orientation conflict"):"Region "+n;
      button.style.setProperty("--tone","rgb("+color(n).join(",")+")");
      button.setAttribute("aria-pressed",id===n);
      button.onclick=()=>{current.selected=n;regionUI();redraw();};
      return button;
    }));
    $("regionDepth").value=depth;
    $("depthText").textContent=depth+" mm";
    for(const [control,i] of [["cutStart",id-1],["cutEnd",id]]) {
      const input=$(control);
      input.disabled=i===0 || i===cuts.length-1;
      input.min=input.disabled?0:cuts[i-1]+1.5;
      input.max=input.disabled?cuts.at(-1):cuts[i+1]-1.5;
      input.value=cuts[i];
      $(control+"Text").textContent=cuts[i].toFixed(1)+" mm";
    }
    $("divideRegion").disabled=cuts[id]-cuts[id-1]<3.2 || cuts.length>=33;
    $("joinRegion").disabled=id===cuts.length-1;
    values.forEach((input,k)=>{input.value=moves[id][k];input.disabled=!centers[id];});
  }
  const bitePanel=createBitePanel(sync,redraw);
  let paired=false;
  const guardSettings=["shellTrim","shellWall","shellGap"];
  const unconfirmed=()=>paired && !bitePanel.demo() && !$("confirmPair").checked;
  // Both registered and single-arch drafts can use the educational pair.
  // Check provenance, never the translated label or the source selection.
  const educationalStudy=()=>volume?.educational===true ||
    arches.upper?.educational===true || arches.lower?.educational===true;
  const examplePair=()=>volume?.educational && arches.upper?.educational && arches.lower?.educational;
  const mn=typeof location!=="undefined" && new URLSearchParams(location.search).get("lang")==="mn";
  const localText=(en,mo)=>mn?mo:en;
  const educationalNote=mn ?
    "Сургалтын жишээ. Зөвхөн үзэх боломжтой. STL экспорт болон тохиргоо сурах үйлдэл идэвхгүй." :
    "Educational example. Preview only. STL export and design learning are disabled.";
  const exampleArch=()=>dialog.open && mode==="guard" && !paired && $("guardSource").value==="single" &&
    examplePair() && current?.arch===arches[arch] && current.raw?.educational===true &&
    current.sign===side(arch) && typeof PairedCase!=="undefined" && PairedCase.installed(volume,arches);
  const testDraft=()=>exampleArch() && shell?.educational===true && shell.pieces===1 &&
    (arch==="upper" || (arch==="lower" && shell.connectors===2));
  const canExport=()=>dialog.open && mode==="guard" && shell?.file && !shell.educational &&
    !current?.educational && !educationalStudy() && !unconfirmed();
  const guardLearning=createLearningPanel({
    root:$("guardLearning"),ids:guardSettings,names:["Trim","Outer offset","Relief"],
    review:()=>canExport()?"":"Build a draft and resolve any export blocks before saving.",
    beforeApply:()=>unconfirmed()?"Verify patient and recorded bite first.":"",
    rebuild() { $("shellShape").open=true;generate(); }
  });
  // Edge strokes live only in the current studio session, in each arch's
  // own millimetres. Never transfer them between cases, files or bite frames.
  const trims=new Map();
  let trimming=false,inkPath=null,cutView=null,trimSource,guardHint="";
  const cutsForArch=()=>trims.get(arch) || [];
  const cutHint=()=>localText("Drag across the edge of the splint on the right. The brush cuts through its full thickness.",
    "Баруун талын каппын захаас чирнэ үү. Багс нь каппыг бүх зузаанаар нь тайрна.");
  function trimControls(){
    const count=cutsForArch().length;
    $("cutToggle").hidden=mode!=="guard" || !current || (!count && !trimming && (!shell || shell.pieces>1));
    $("cutToggle").disabled=!count && !shell && !trimming;
    $("cutToggle").setAttribute?.("aria-pressed",trimming);
    $("cutToggle").textContent=trimming?localText("Done","Дуусгах"):localText("Trim edge","Зах тайрах");
    $("studioCamera").classList.toggle("cutting",trimming);
    $("cutTools").hidden=$("cutInk").hidden=!trimming;
    $("undoCut").disabled=$("clearCuts").disabled=!count;
    $("cutSizeText").textContent=num("cutSize")+" mm";
    views[1].style.cursor=trimming?"crosshair":"";
  }
  function stopTrim(){
    trimming=false;inkPath=cutView=null;
    trimControls();
  }
  $("cutToggle").onclick=()=>{
    if(mode!=="guard" || !current)return;
    if(trimming){stopTrim();message(guardHint);return;}
    if(!shell && !cutsForArch().length)return;
    if(look!=="arch" || angle[0]!==0 || Math.abs(angle[1]-side(arch)*Math.PI/2)>1e-6)camera("arch");
    trimming=true;
    trimControls();message(cutHint());redraw();
  };
  $("cutSize").oninput=trimControls;
  $("undoCut").onclick=()=>{
    if(!trimming || !cutsForArch().length)return;
    trims.set(arch,cutsForArch().slice(0,-1));
    message(cutHint());generate();
  };
  $("clearCuts").onclick=()=>{
    if(!trimming)return;
    trims.delete(arch);message(cutHint());generate();
  };
  function inkPoint(e){
    const {w,h}=cutView;
    return [e.offsetX*w/views[1].clientWidth,e.offsetY*h/views[1].clientHeight];
  }
  function drawInk(cursor){
    if(!cutView)return;
    const {w,h,scale}=cutView,ctx=$("cutInk").getContext("2d");
    ctx.clearRect(0,0,w,h);
    const r=scale*num("cutSize")/2;
    if(inkPath){
      ctx.strokeStyle="rgba(255,126,94,.65)";ctx.lineCap=ctx.lineJoin="round";ctx.lineWidth=2*r;
      ctx.beginPath();ctx.moveTo(...inkPath.points[0]);
      for(const p of inkPath.points)ctx.lineTo(...p);
      ctx.stroke();
    }
    if(cursor){
      ctx.beginPath();ctx.arc(...cursor,r,0,Math.PI*2);
      ctx.fillStyle="rgba(255,151,114,.3)";ctx.fill();
      ctx.lineWidth=2;ctx.strokeStyle="#ffbc99";ctx.stroke();
    }
  }
  function trimError(error){
    const reasons={
      CUT_MISS:"Каппын захыг дайруулан чирнэ үү.",
      CUT_INTERIOR:"Цоорхой гаргахгүйн тулд захаас тайрна уу.",
      CUT_SPLIT:"Капп салж эсвэл хэт нарийсах тул бага зэрэг тайрна уу.",
      CUT_EMPTY:"Хэт их тайрах гэж байна. Бага хэсгийг сонгоно уу.",
      CUT_INVALID:"Богино зураас ашиглана уу. 128 хүртэл удаа тайрч болно."
    };
    return mn && reasons[error.code]?reasons[error.code]:error.message;
  }
  function commitCut(e){
    if(!inkPath || inkPath.id!==e.pointerId)return;
    const {ox,oy,w,h,scale,sp}=cutView;
    const points=[...inkPath.points,inkPoint(e)].map(([x,y])=>[ox+(x-w*.5)/scale,oy+(y-h*.53)/(scale*sp)]);
    inkPath=null;drawInk();
    const next=[...cutsForArch(),{radius:num("cutSize")/2,points}];
    let trial;
    try{
      // Reject destructive or empty strokes before retiring the last valid
      // file. Paired drafts then run the complete bite and wall review.
      trial=GuardDraft.create(current.raw,current.sign,...draftParams(next));
    }catch(error){
      message(localText("Cut not applied. ","Тайралт хийгдээгүй. ")+trimError(error),true);return;
    }
    trims.set(arch,next);message(cutHint());
    if(paired)generate();
    else {clearShell();finishShell(trial);}
  }
  function draftParams(cuts=cutsForArch()){
    const full=paired || current.raw?.educational;
    return [num("shellTrim"),num("shellWall"),num("shellGap"),
      full?num("shellDetail")/100:0,!!full && $("shellFull").checked,cuts];
  }
  function cutReport(){
    if(!shell.cutCount)return "";
    let text=localText(" · Edge cuts "+shell.cutCount," · Тайралт "+shell.cutCount);
    if(shell.coverage){
      const pct=shell.coverage.percent.toFixed(1)+"%";
      text+=localText(" · Estimated coverage "+pct," · Тооцоолсон бүрхэлт "+pct);
    }
    return text;
  }
  const normalDownload=localText("Download STL","STL татах");
  const showDownload=(file,filename)=>{
    const link=$("downloadShell");
    link.download=filename;
    link.href=URL.createObjectURL(new Blob([file],{type:"model/stl"}));
    link.hidden=$("exportShell").hidden;
  };
  function clearShell() {
    bitePanel.clear();
    shell=null;
    inkPath=cutView=null;trimControls();
    guardLearning.refresh();
    const link=$("downloadShell");
    if(link.hasAttribute("href")) URL.revokeObjectURL(link.href);
    link.removeAttribute("href");link.removeAttribute("download");link.hidden=true;
    link.textContent=normalDownload;
    $("shellReport").textContent="";
    $("shellReport").classList.remove("warn");
    $("exportShell").disabled=true;
  }
  const shellControls={shellTrim:"trimText",shellWall:"wallText",shellGap:"gapText",
    biteLift:"liftText",biteGap:"gapTargetText",biteWall:"minWallText",
    biteForward:"forwardText",biteLateral:"lateralText",biteDrop:"dropText"};
  function shellParams() {
    $("contourText").textContent=$("shellDetail").value+"%";
    for(const [key,display] of Object.entries(shellControls)) $(display).textContent=$(key).value+" mm";
  }
  function shellWarning(text) {
    $("shellReport").classList.add("warn");
    $("shellReport").textContent=text;
    redraw();
  }
  function finishShell(model) {
    if(!current || mode!=="guard" || !dialog.open)return;
    shell=model;
    trimControls();
    if(current.educational || educationalStudy())shell.educational=true;
    try {
      if(paired) {
        bitePanel.review(shell);
        if(shell.review.issues.length) return shellWarning("Export blocked · "+shell.review.issues.join(" · ")+". Review the maps and settings.");
      }
      // DenCT has two independent scans. Download only the active native
      // single-arch draft, never a simulated bite or a disconnected shell.
      if(shell.educational && current.raw?.educational){
        const parts=shell.pieces,faces=(shell.triangles.length/3).toLocaleString();
        if(parts>1){
          $("studioRight").textContent=localText("Separate sections · "+parts,"Тусдаа хэсэг · "+parts);
          return shellWarning(localText(
            parts+" separate sections. Select Reset anatomy to rebuild a one-piece guard.",
            parts+" тусдаа хэсэг үүслээ. Нэг хэсэг болгохын тулд «Хэлбэрийг сэргээх» товчийг дарна уу."));
        }
        $("studioRight").textContent=localText("Splint preview","Сплинтийн загвар");
        $("shellReport").textContent=localText("Preview ready · One piece · "+faces+" triangles",
          "Загвар бэлэн · Нэг хэсэг · "+faces+" гурвалжин");
        if(testDraft()){
          const file=GuardDraft.exampleStl(shell,arch);
          showDownload(file,"DenCT-"+arch+"-night-guard"+(arch==="lower"?"-v2":"")+
            (shell.cutCount?"-trimmed":"")+"-TEST-NOT-FOR-WEAR.stl");
          $("downloadShell").textContent=arch==="lower"?
            localText("Download lower night guard STL","Доод шөнийн каппын STL татах"):
            localText("Download night guard STL","Шөнийн каппын STL татах");
          $("shellReport").textContent+=" · "+(file.byteLength/1e6).toFixed(2)+" MB";
          $("shellReport").textContent+=cutReport();
          if(shell.connectors && !shell.cutCount)$("shellReport").textContent+=localText(
            " · Two curved connectors added across the gaps.",
            " · Хоёр завсарт нуман холбоос нэмсэн.");
          $("studioRight").textContent=arch==="lower"?
            localText("Lower night guard · Test draft","Доод шөнийн капп · Туршилт"):
            localText("Upper night guard · Test draft","Дээд шөнийн капп · Туршилт");
        }else if(exampleArch())return shellWarning(localText(
          "Select Reset anatomy to include both connectors and enable STL download.",
          "Хоёр холбоосыг нэмж STL татахын тулд «Хэлбэрийг сэргээх» товчийг дарна уу."));
        redraw();
        return;
      }
      if(shell.educational)return shellWarning(educationalNote);
      const file=GuardDraft.stl(shell,current.world || frame.world);
      const demo=paired?bitePanel.demo():$("study").textContent.startsWith("Synthetic");
      showDownload(file,(demo?"synthetic-":"")+arch+(shell.coverage?"-wrap":"")+(shell.review?.poses?"-motion":paired?"-paired":"")+(current.local?"-splint-CBCT":"-guard")+(shell.cutCount?"-trimmed":"")+"-DRAFT-NOT-FOR-WEAR.stl");
      shell.file=file;
      guardLearning.refresh();
      let text=name(arch)+" · "+(shell.triangles.length/3).toLocaleString()+" triangles · Closed edges · "+(file.byteLength/1e6).toFixed(2)+" MB"+(current.arch.reduced?" · Reduced scan resolution":"");
      if(paired) {
        const r=shell.review.report;
        text+=" · Max added "+r.added.toFixed(2)+" mm · Max removed "+r.removed.toFixed(2)+" mm";
      }
      $("shellReport").textContent=text+cutReport();
      $("exportShell").disabled=false;
    } catch(error) {shellWarning(error.message);}
    redraw();
  }
  function generate() {
    clearShell();shellParams();
    $("loadGuardScan").hidden=paired || !!current;
    $("buildShell").disabled=!current || unconfirmed();
    if(!current) return shellWarning($("studioMessage").textContent);
    const params=draftParams();
    const {raw,sign,opposing}=current;
    if(paired) {
      if(!bitePanel.demo() && !$("confirmPair").checked) return shellWarning("Verify patient and recorded bite before adjustment.");
      const motion=bitePanel.moving()?{forward:num("biteForward"),lateral:num("biteLateral"),drop:num("biteDrop")}:null;
      bitePanel.run({raw,sign,params,opposing,settings:{opening:num("biteLift"),minimum:num("biteWall"),clearance:num("biteGap"),motion}},finishShell,shellWarning);
      redraw();return;
    }
    try {finishShell(GuardDraft.create(raw,sign,...params));}
    catch(error) {shellWarning(trimError(error));}
  }
  $("buildShell").onclick=generate;
  $("defaultGuard").onclick=()=>{
    if(!exampleArch())return;
    trims.delete(arch);stopTrim();message(guardHint);
    for(const id of [...guardSettings,"shellDetail"])$(id).value=$(id).defaultValue;
    $("shellFull").checked=true;
    generate();
  };
  $("motionCheck").onchange=()=>{
    if(!bitePanel.demo()) $("confirmPair").checked=false;
    sync();
  };
  for(const key of [...Object.keys(shellControls),"shellDetail","shellFull"]) {
    $(key).oninput=()=>{clearShell();shellParams();redraw();};
    $(key).onchange=generate;
  }
  function updateOverlay(){
    $("overlayGroup").hidden=mode!=="guard";
    $("overlayLevel").hidden=!exampleArch() || !$("onArch").checked;
    $("opacityText").textContent=$("guardOpacity").value+"%";
    redraw();
  }
  $("onArch").onchange=$("guardOpacity").oninput=updateOverlay;
  $("splintScans").onclick=$("loadGuardScan").onclick=()=>{
    dialog.close();
    document.querySelector('[data-tab="scans"]').click();
    const key=paired?(alignment?.key || (!hasOral("upper")?"upper":!hasOral("lower")?"lower":arch)):arch;
    (alignment?$("alignment"):$(key+"File").parentElement).scrollIntoView({block:"nearest"});
  };
  $("downloadShell").onclick=event=>{
    if(!canExport() && !(testDraft() && $("downloadShell").hasAttribute("href")))event.preventDefault();
  };
  $("exportShell").onclick=async()=>{
    if(!canExport()) return;
    const ready=shell,link=$("downloadShell");
    if(!window.showSaveFilePicker) {link.click();return;}
    let stream;
    try {
      const handle=await window.showSaveFilePicker({suggestedName:link.download,
        types:[{description:"Binary STL draft",accept:{"model/stl":[".stl"]}}]});
      if(shell!==ready || !canExport()) return;
      stream=await handle.createWritable();
      if(shell!==ready || !canExport())return await stream.abort();
      await stream.write(ready.file);
      if(shell!==ready || !canExport())return await stream.abort();
      await stream.close();
      if(shell===ready) $("shellReport").textContent="Saved "+handle.name+" · Review only, not for wear.";
    } catch(error) {
      if(stream) await stream.abort().catch(()=>{});
      if(shell===ready) $("shellReport").textContent=error.name==="AbortError"?"Save cancelled.":"Save failed. Select Download STL to use your browser’s download folder.";
    }
  };
  function sync() {
    stop();stopTrim();clearShell();
    if(trimSource!==$("guardSource").value)trims.clear();
    trimSource=$("guardSource").value;
    paired=bitePanel.setup(mode==="guard");
    $("studioTitle").textContent=$(mode==="guard"?"splintOpen":"studioOpen").textContent;
    picks=stroke=drag=null;
    splitMode(false);
    $("faceMode").value="rotate";
    $("scanA").style.cursor="grab";
    const pair=mode==="preview" && $("bothArches").checked;
    $("boundaryTools").hidden=$("densityTools").hidden=aiEnabled;
    $("aiTools").hidden=mode==="guard";
    $("fusionTools").hidden=mode==="guard" || !saved[method].data?.report || !hasOral(arch);
    $("fusionStatus").textContent=source==="oral"?"CBCT estimates only. Each mode keeps its own edits.":"Choose Oral surface to compare both scans.";
    other=null;
    for(const button of dialog.querySelectorAll("[data-work]"))
      button.setAttribute("aria-pressed",button.dataset.work===mode);
    for(const button of dialog.querySelectorAll("[data-arch]"))
      button.setAttribute("aria-pressed",button.dataset.arch===arch);
    $("studioInput").options[0].disabled=!hasOral(arch);
    $("studioInput").disabled=mode==="guard";
    $("studioInput").value=mode==="guard"?"oral":source;
    $("studioResult").hidden=mode==="split";
    $("studioViews").classList.toggle("singleView",mode==="split");
    $("studioLeft").textContent=mode==="split"?name(arch)+" · Crown estimates":mode==="roots"?"Linked teeth · Estimate":mode==="preview"?"Before":"Original position";
    $("studioRight").textContent=mode==="guard"?"Guard draft · Not for wear":mode==="roots"?"CBCT · Axial review":"After · Simulation";
    $("rootVisibility").hidden=mode!=="preview";
    $("isolateControl").hidden=mode!=="preview" && mode!=="roots";
    $("rootSummary").hidden=true;
    $("insideShell").hidden=mode!=="guard";
    $("showIds").hidden=mode!=="split";
    $("showPair").hidden=mode!=="preview";
    const demo=$("study").textContent.startsWith("Synthetic");
    const desc=mode==="guard" && !hasOral(arch)?"Oral STL needed":mode!=="guard" && source==="cbct"?"CBCT surface":arches[arch]?.demo?"Synthetic oral surface":"Aligned oral STL";
    $("studioSource").textContent=(demo?"Demo CBCT":"Imported CBCT")+" · "+desc+(aiEnabled && mode!=="guard"?" · AI estimates":"");
    $("studioNote").textContent=mode==="guard"?"Research draft only · No occlusion or fit validation · Do not use as a patient appliance":
      "Unverified crown and root estimates · Rigid simulation only · No biological or facial prediction";
    if(paired) {
      $("studioSource").textContent=bitePanel.demo()?"Synthetic bite pair":"Separate STL pair · Local only";
      $("studioLeft").textContent=name(arch)+" · Scan in bite frame";
      $("studioNote").textContent=bitePanel.moving()?"Sampled translations only · No force, patient tracking or fit validation · Do not wear":"Static simulation only · No force, jaw motion or fit validation · Do not wear";
    }
    current=null;
    try {
      current=paired?{...bitePanel.build(arch,frame),sign:side(arch),centers:[null,[0,0,0]],moves:[empty(),empty()]}:
        mode==="guard"?build(arch,"oral",true):build(arch,source);
      if(paired && current.local){
        $("studioSource").textContent=(current.arch.demo?"Synthetic":demo?"Demo CBCT · Imported":"Registered")+" oral pair + CBCT";
        $("studioRight").textContent=name(arch)+" splint · Research draft";
      }
      const fusion=current.ai?.fusion;
      if(fusion) {
        $("fusionStatus").textContent=fusion.blocked ||
          fusion.supported+" matched · "+fusion.added+" added · "+fusion.renumbered+" renumbered · "+fusion.unresolved+" unmatched. Check ! and verify roots on slices."+(current.arch.reduced?" Reduced STL resolution.":"");
        if(fusion.gaps.length) $("fusionStatus").textContent+=" Possible spaces between regions "+
          fusion.gaps.map(pair=>pair.join("–")).join(", ")+". Verify scan coverage and tooth presence.";
      }
      if(pair) {
        const key=arch==="lower"?"upper":"lower";
        other=build(key,cache[key]?.src==="cbct"?"cbct":defaultSource(key));
        $("studioSource").textContent+=" · "+name(key)+(other.src==="cbct"?" CBCT":" oral");
      }
      if(withRoots()) {estimateRoots(current);if(other) estimateRoots(other);}
      let text=mode==="split" && aiEnabled?"Numbers follow the arch. Check ! for label conflicts and ? for missing crown matches. Painting resets this arch’s root edits and movements.":
        mode==="split"?"Colors mark estimated crown regions. Editing crowns clears root masks and movements for this arch.":
        mode==="roots"?"Drag the 3D model to rotate. Scroll over the slice to inspect depth. Select a label or paint a correction.":
        mode==="guard"?"Inspect the cavity with Inside. The draft blocks undercuts along a single axis. Offsets are approximate.":
        withRoots()?"Teal marks the selected crown and estimated root. Both move around the same crown center. Check the masks in step 2.":
        "The right view applies your movements to the scan. Use Illustrate alignment for a geometric example.";
      if(paired) text="Negative gaps indicate overlap. Counts refer to mesh vertices. Wall samples exclude the rim. Use Front with Opposing arch to inspect trial separation.";
      if(paired && bitePanel.moving()) text="Left and right count near-target vertices outside the middle 16% of the bite width. Counts do not measure force. Negative gaps indicate overlap. Wall samples exclude the rim.";
      if(mode!=="guard" && demo && source==="oral" && !arches[arch]?.demo) text+=" Use only synthetic examples with the demo CBCT.";
      if(mode!=="guard" && source==="cbct" && !hasOral(arch)) text+=" For an oral surface, align an STL.";
      if(paired && current.local)text="CBCT points show the recorded position. The splint follows the oral STL. Adjust Occlusal detail to transfer cusp and groove contours. Use Opposing arch to inspect the simulated bite.";
      if(mode==="guard" && current.raw?.educational){
        $("studioSource").textContent=localText("DenCT · Single-arch teaching example","DenCT · Нэг нумын сургалтын жишээ");
        $("studioLeft").textContent=arch==="upper"?localText("Upper oral scan","Дээд эрүүний амны скан"):
          localText("Lower oral scan","Доод эрүүний амны скан");
        $("studioRight").textContent=localText("Splint preview","Сплинтийн загвар");
        text=localText("Drag either model to rotate both. Use Show on scan to inspect the guard.",
          "Аль нэг загварыг чирэхэд хоёулаа эргэнэ. «Скан дээр харах» сонголтоор каппыг давхарлаж үзнэ үү.");
      }
      if(mode==="guard")guardHint=text;
      if(mode==="split" && current.raw.autoCuts){
        $("studioSource").textContent=localText("DenCT · CBCT and oral scan","DenCT · CBCT ба амны скан");
        $("studioLeft").textContent=localText(name(arch)+" · Crown estimates",
          (arch==="upper"?"Дээд":"Доод")+" эрүү · Титмийн тооцоо");
        $("studioNote").textContent=localText("Teaching example. Crown boundaries are estimates. Edits only affect Tooth studio.",
          "Сургалтын жишээ. Титмийн заагийг шалгана уу. Засвар зөвхөн Шүдний студид үйлчилнэ.");
      }
      if(mode==="split" && current.raw.autoCuts)text=localText(
        "Estimated crowns include restorations. Click a tooth to select it. Use Split at contact for joined crowns.",
        "Сэргээсэн шүдийг оруулан титмүүдийг тооцоолсон. Шүдээ дарж сонгоно уу. Нийлсэн бол «Заагаар салгах» ашиглана уу.");
      message(text);
    } catch(error) {
      if(pair) $("bothArches").checked=false;
      message(error.message,true);
    }
    if(!current && trimSource==="files")trims.clear();
    $("regionTools").hidden=!current || mode==="guard";
    $("splitTools").hidden=!current || mode!=="split";
    $("rootTools").hidden=!current?.roots || mode!=="roots";
    $("moveTools").hidden=!current || mode!=="preview";
    $("guardTools").hidden=mode!=="guard";
    rootReview.reset();
    if(current && mode!=="guard") regionUI();
    const educational=educationalStudy();
    if(current && mode==="guard")current.educational=educational;
    $("defaultGuard").hidden=!exampleArch();
    updateOverlay();
    if(educational && mode==="guard"){
      $("studioNote").textContent=exampleArch()?localText(
        "Test only. No shared bite record. Fit and retention are unverified. Do not wear.",
        "Зөвхөн туршилтад. Зуултын нэгдсэн бүртгэлгүй. Тааралт, тогтоц баталгаажаагүй. Аманд зүүж болохгүй."):educationalNote;
    }
    $("guardLearning").hidden=educational;
    guardLearning.set(current && mode==="guard" && !educational ?
      ()=>CaseLearning.guard(current,arch,bitePanel.moving(),guardSettings.map(id=>Number($(id).defaultValue)),
        paired?bitePanel.demo():demo || current.arch.demo) : null);
    if(mode==="guard") generate();
    camera(other || withRoots()?"front":"arch");
  }
  let splitting=false;
  function splitMode(on){
    splitting=on;
    $("splitAtPoint").setAttribute?.("aria-pressed",on);
    views[0].style.cursor=on?"crosshair":"grab";
    if(on){
      $("faceMode").value="rotate";
      message(localText("Click the seam between two joined crowns. This resets paint, roots and movement on this arch.",
        "Нийлсэн хоёр шүдний зааг дээр дарна уу. Энэ нумын будалт, сурвалж, хөдөлгөөн шинэчлэгдэнэ."));
    }
    redraw();
  }
  $("splitAtPoint").onclick=()=>{
    if(!current || current.ai || mode!=="split")return;
    splitMode(!splitting);
    if(!splitting)message(localText("Select a crown or drag to rotate.","Шүдийг сонгох эсвэл чирж эргүүлнэ үү."));
  };
  function faceAt(e,canvas){
    if(!picks)return -1;
    const x=Math.floor(e.offsetX*canvas.width/canvas.clientWidth);
    const y=Math.floor(e.offsetY*canvas.height/canvas.clientHeight);
    if(x<0 || y<0 || x>=canvas.width || y>=canvas.height)return -1;
    return picks[x+y*canvas.width];
  }
  function splitCrown(id,at){
    const {cuts,raw,depth,selected,moves,roots,undo}=current;
    if(current.ai || cuts.length>=33 || !id || !Number.isFinite(at) ||
      at-cuts[id-1]<1.5 || cuts[id]-at<1.5){
      return message(localText("Pick a point on the joined crown farther from an existing boundary.",
        "Нийлсэн шүдэн дээр одоогийн заагаас арай хол цэг сонгоно уу."),true);
    }
    const trial=cuts.slice();
    trial.splice(id,0,at);
    const ids=T.partition({...raw,manual:true,overrides:null},trial,depth,new Uint8Array(raw.faces.length/3));
    if(!ids.includes(id) || !ids.includes(id+1))return message(localText(
      "No crown surface on one side. Pick another point.","Нэг талд нь шүдний гадаргуу алга. Өөр цэг сонгоно уу."),true);
    const before={cuts,selected,moves,roots,undo,manual:raw.manual,overrides:raw.overrides};
    changeCuts(()=>{current.cuts=trial;current.selected=id;});
    current.beforeSplit=before;
    $("undoSplit").disabled=false;
    message(localText("Split into regions "+id+" and "+(id+1)+". Adjust End of region to refine the seam.",
      id+" ба "+(id+1)+" хэсэгт салгалаа. «Хэсгийн төгсгөл» тохиргоогоор заагийг засна уу."));
  }
  $("undoSplit").onclick=()=>{
    const prev=current?.beforeSplit;
    if(!prev)return;
    splitMode(false);
    Object.assign(current.raw,{manual:prev.manual,overrides:prev.overrides});
    current.cuts=prev.cuts;current.selected=prev.selected;
    separateRegions(current);
    Object.assign(current,{moves:prev.moves,roots:prev.roots,undo:prev.undo,beforeSplit:null});
    regionUI();redraw();message(localText("Previous tooth boundary restored.","Өмнөх заагийг сэргээлээ."));
  };
  function changeCuts(action,automatic=false) {
    splitMode(false);
    current.beforeSplit=null;
    try {
      action();
      current.raw.manual=!automatic;
      current.raw.overrides=null;
      current.undo=[];
      separateRegions(current);
      regionUI();redraw();
    } catch(error) {message(error.message,true);}
  }
  $("divideRegion").onclick=()=>{
    const {selected:i,cuts}=current;splitCrown(i,(cuts[i]+cuts[i-1])/2);
  };
  $("joinRegion").onclick=()=>changeCuts(()=>current.cuts.splice(current.selected,1));
  $("autoRegions").onclick=()=>changeCuts(()=>{
    current.cuts=current.raw.autoCuts?.slice() || T.boundaries(dental,panorama.path(),num("bite"),current.sign,num("threshold"),current.depth);
  },true);
  for(const id of ["cutStart","cutEnd","regionDepth"]) {
    $(id).oninput=()=>{$(id==="regionDepth"?"depthText":id+"Text").textContent=$(id).value+" mm";};
    $(id).onchange=()=>changeCuts(()=>{
      if(id==="regionDepth") current.depth=num(id);
      else current.cuts[current.selected-(id==="cutStart"?1:0)]=num(id);
    });
  }
  values.forEach((input,k)=>{
    const limit=k<3?20:90;
    input.min=-limit;input.max=limit;
    input.oninput=()=>{
      stop();
      if(!Number.isFinite(input.valueAsNumber)) return;
      current.moves[current.selected][k]=T.clamp(input.valueAsNumber,-limit,limit);
      $("toothProgress").value=100;redraw();
    };
    input.onchange=()=>input.value=current.moves[current.selected][k];
  });
  function updateMoves(action) {
    stop();action();$("toothProgress").value=100;regionUI();redraw();
  }
  $("clearOne").onclick=()=>updateMoves(()=>current.moves[current.selected]=empty());
  $("clearMoves").onclick=()=>updateMoves(()=>current.moves=current.centers.map(empty));
  $("smoothArch").onclick=()=>updateMoves(()=>current.moves=T.smooth(current.centers,current.model));
  function stop() {
    cancelAnimationFrame(animation);animation=null;$("playTeeth").textContent="Play movement";
  }
  $("toothProgress").oninput=()=>{stop();redraw();};
  $("playTeeth").onclick=()=>{
    if(animation) return stop();
    const start=performance.now();
    $("playTeeth").textContent="Pause";
    function tick(now) {
      $("toothProgress").value=Math.min(100,Math.round((now-start)/45));render();
      if(num("toothProgress")<100) animation=requestAnimationFrame(tick);
      else stop();
    }
    animation=requestAnimationFrame(tick);
  };

  function camera(view) {
    look=view;
    const phi=side(arch)*Math.PI/2;
    angle=view==="arch"?[0,phi]:view==="inside"?[0,-phi]:view==="side"?[Math.PI/2,0]:[-.12,-.04];
    zoom=1;
    for(const button of dialog.querySelectorAll("[data-look]"))
      button.setAttribute("aria-pressed",button.dataset.look===view);
    redraw();
  }
  function render() {
    if(!dialog.open) return;
    labels=[];
    $("progressText").textContent=$("toothProgress").value+"%";
    const poses=mode==="preview"?num("toothProgress")/100:0;
    const position=paired && bitePanel.pose();
    const reference=paired && current?.local && $("referenceToggle").checked;
    const together=!reference && position && $("showOpposing").checked;
    if(paired) $("studioLeft").textContent=together?"Both jaws · "+position.name+(position.distance?" "+Number(position.distance.toFixed(2))+" mm":""):name(arch)+" · Scan in bite frame";
    if(reference)$("studioLeft").textContent="Recorded bite · CBCT reference";
    $("referenceShell").disabled=!reference || !shell;
    $("referenceAlpha").disabled=!reference;
    const [yaw,pitch]=angle,cy=Math.cos(yaw),sy=Math.sin(yaw);
    const path=panorama.path();
    const mid=(f)=>{const data=path.map(f);return (Math.min(...data)+Math.max(...data))/2;};
    const linked=withRoots(),solo=isolated() && current?.centers[current.selected];
    if(current) rootReview.summary(current,other,mode==="roots",linked,poses);
    const centered=paired || current?.raw?.educational;
    const ox=centered?0:solo?solo[0]:mid(p=>p.x),oy=centered?0:solo?solo[1]:mid(p=>p.y);
    const oz=paired || (other && !solo)?0:side(arch)*(linked?11:5);
    const extent=current?.spans?.[0] || Math.max(45,2*Math.max(...path.map(p=>Math.abs(p.x-ox)))+22);
    const spanY=current?.spans?.[1] || 2*Math.max(...path.map(p=>Math.abs(p.y-oy)))+23;
    views.forEach((canvas,index)=>{
      const tilt=together && !index && look==="arch"?pitch-side(arch)*Math.PI/2-.1:look==="inside" && !index?-pitch:pitch;
      const cp=Math.cos(tilt),sp=Math.sin(tilt);
      function light([x,y,z],d) {
        const side=cy*x-sy*y,r=sy*x+cy*y,up=cp*z-sp*r,front=-cp*r-sp*z;
        const a=Math.max(0,.83*front+.47*up-.25*side);
        return Math.min(1.14,.35+.58*a+.17*a**18-.002*d);
      }
      if(index && mode==="split") return;
      const ctx=canvas.getContext("2d");
      const ratio=Math.min(1.5,1350/Math.max(canvas.clientWidth,canvas.clientHeight));
      const w=canvas.width=Math.round(canvas.clientWidth*ratio),h=canvas.height=Math.round(canvas.clientHeight*ratio);
      if(!w || !h || !current) return;
      if(mode==="roots" && index) {rootReview.draw(ctx,w,h,ratio);return;}
      const image=ctx.createImageData(w,h),depth=new Float32Array(w*h).fill(Infinity);
      const scale=zoom*(solo?Math.min(w/32,h/40):Math.min(w/extent,h/Math.max(spanY+6,other && linked?72:0)));
      function project([x,y,z]) {
        const u=x-ox,v=y-oy,r=sy*u+cy*v;
        return [w*.5+scale*(cy*u-sy*v),h*.53-scale*(cp*(z-oz)-sp*r),cp*r+sp*(z-oz)];
      }
      function draw(obj) {
        const {centers}=obj,model=linked?obj.crowns:obj.model;
        const transforms=RootLab.poses(obj,index?poses:0);
        const selected=obj===current?obj.selected:-1;
        model.colors=centers.map((_,i)=>!i?color(0):mode==="split"?(i===selected?[248,244,214]:color(i)):
          linked && i===selected?[105,246,223]:[255,242,216]);
        picks=mode==="split"?new Int32Array(w*h).fill(-1):null;
        Surface.raster(model,image,depth,project,transforms,light,-Infinity,solo?selected:0,picks);
        if(linked && obj.roots) {
          const tones=centers.map((_,i)=>i===selected?[52,205,185]:[221,171,119]);
          obj.roots.parts.forEach((part,i)=>{
            if(!part || (solo && i!==selected)) return;
            part.mesh.colors=tones;
            part.mesh.crownTone=model.colors[i];
            Surface.raster(part.mesh,image,depth,project,transforms,light);
          });
        }
      }
      if(!index && reference){
        const prediction=globalThis.AnatomyAI?.surface();
        const sourceMesh=prediction || mesh;
        if(current.referenceSource!==sourceMesh){
          current.referenceSource=sourceMesh;
          current.samples=SplintLab.reference(sourceMesh,current.local);
          $("referenceName").textContent=prediction?"AI points · unverified":"CBCT points";
        }
        current.model.colors=[[255,242,216],[255,242,216]];
        Surface.raster(current.model,image,depth,project,[],light);
        if(shell && $("referenceShell").checked){
          Surface.raster(shell,image,depth,project,[],light);
          $("studioLeft").textContent="Seated draft · Fixed arch";
        }else{
          Surface.raster(current.opponent,image,depth,project,[],light);
        }
        SplintLab.overlay(current.samples,image,project,num("referenceAlpha")/100);
      } else if(!index && together) {
        // Fix the upper scan in space. The lower guard travels with its jaw.
        const {dx,dy,drop}=position,dz=-num("biteLift")-drop;
        const lower=([x,y,z])=>project([x+dx,y+dy,z+dz]);
        const own=current.sign===1?project:lower,opposite=current.sign===1?lower:project;
        current.model.colors=[[255,242,216],[255,242,216]];
        Surface.raster(current.model,image,depth,own,[],light);
        Surface.raster(current.opponent,image,depth,opposite,[],light);
        Surface.raster(shell,image,depth,own,[],light);
      } else if(index && mode==="guard") {
        if(trimming){
          const ink=$("cutInk");
          ink.width=w;ink.height=h;
          cutView={ox,oy,w,h,scale,sp};
          inkPath=null;
        }
        if(!shell) return;
        const coverage=shell.coverage && $("mapCoverage").getAttribute("aria-pressed")==="true";
        if(coverage || $("onArch").checked) draw(current);
        const alpha=exampleArch() && $("onArch").checked?num("guardOpacity")/100:1;
        const scan=coverage || alpha<1?image.data.slice():null;
        Surface.raster(shell,image,depth,project,[],light);
        if(coverage)SplintLab.showCoverage(image,scan,shell.coverage,project);
        else if(alpha<1){
          // Depth testing keeps the parts of the scan in front of the guard.
          // Blend only the display buffer, never the exported mesh.
          const pixels=image.data;
          for(let p=0;p<pixels.length;p+=4){
            if(!scan[p+3])pixels[p+3]*=alpha;
            else for(let k=p;k<p+3;k++)pixels[k]=alpha*pixels[k]+(1-alpha)*scan[k];
          }
        }
      } else {
        draw(current);if(other && !solo) draw(other);
      }
      if(paired && !reference && !position && $("showOpposing").checked && (!index || $("onArch").checked)) {
        const dz=-current.sign*num("biteLift");
        Surface.raster(current.opponent,image,depth,project,[{transform:([x,y,z])=>[x,y,z+dz],rotate:n=>n}],light);
      }
      ctx.putImageData(image,0,0);
      if(!index && mode==="split" && !splitting && $("regionNumbers").checked) {
        const r=Math.max(8,Math.min(14*ratio,scale*2.5));
        ctx.font="600 "+Math.round(r*1.05)+"px Segoe UI, sans-serif";
        ctx.textAlign="center";ctx.textBaseline="middle";
        current.centers.forEach((p,i)=>{
          if(!i || !p) return;
          const [x,y]=project(p);
          labels.push({x,y,r,i});
          ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
          ctx.fillStyle=i===current.selected?"#0c746b":"#112135df";ctx.fill();
          ctx.strokeStyle=i===current.selected?"#ffffff":"#ffffff80";ctx.lineWidth=1.4;ctx.stroke();
          ctx.fillStyle="white";ctx.fillText(current.ai?current.ai.numbers[i]:i,x,y);
        });
      }
    });
  }
  function redraw() {cancelAnimationFrame(pending);pending=requestAnimationFrame(render);}
  $("faceMode").onchange=()=>{
    splitMode(false);
    const paint=$("faceMode").value!=="rotate";
    $("scanA").style.cursor=paint?"crosshair":"grab";
    $("regionNumbers").checked=!paint;
    if(current) message(paint?"Drag over the visible surface to assign whole triangles. Switch to Rotate to inspect another side.":"Drag to rotate. Select a numbered region to inspect its boundaries.");
    redraw();
  };
  function paintFaces(e) {
    const canvas=views[0],scale=canvas.width/canvas.clientWidth;
    const x=Math.round(e.offsetX*scale),y=Math.round(e.offsetY*scale),r=Math.ceil(9*scale);
    const ctx=canvas.getContext("2d");
    for(let j=Math.max(0,y-r);j<=Math.min(canvas.height-1,y+r);j++)
      for(let i=Math.max(0,x-r);i<=Math.min(canvas.width-1,x+r);i++) {
        const face=picks[j*canvas.width+i];
        if(face>=0 && (i-x)**2+(j-y)**2<=r**2) stroke.add(face);
      }
    ctx.fillStyle=$("faceMode").value==="fixed"?"#d66c8380":"#84fff080";
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  }
  function commitStroke() {
    if(!stroke?.size) {stroke=null;redraw();return;}
    const overrides=current.raw.overrides??=new Map(),undo=new Map();
    const id=$("faceMode").value==="fixed"?0:current.selected;
    for(const face of stroke) {undo.set(face,overrides.get(face));overrides.set(face,id);}
    current.undo??=[];
    current.undo.push(undo);
    if(current.undo.length>30) current.undo.shift();
    stroke=null;separateRegions(current);regionUI();redraw();
  }
  $("undoFaces").onclick=()=>{
    const overrides=current.raw.overrides;
    for(const [face,id] of current.undo.pop()) {
      if(id===undefined) overrides.delete(face);
      else overrides.set(face,id);
    }
    separateRegions(current);regionUI();redraw();
  };
  for(const canvas of views) {
    const slice=()=>mode==="roots" && canvas===views[1];
    canvas.onpointerdown=e=>{
      if(slice()) return rootReview.start(e);
      if(trimming){
        if(canvas===views[1] && cutView && shell && !inkPath && e.button===0){
          canvas.setPointerCapture(e.pointerId);
          const point=inkPoint(e);
          inkPath={points:[point],id:e.pointerId};drawInk(point);
        }
        return;
      }
      if(mode==="split" && current && picks && $("faceMode").value!=="rotate") {
        canvas.setPointerCapture(e.pointerId);stroke=new Set();paintFaces(e);return;
      }
      drag=[e.clientX,e.clientY,...angle];canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove=e=>{
      if(slice()) return rootReview.move(e);
      if(trimming){
        if(canvas===views[1] && cutView && (!inkPath || inkPath.id===e.pointerId)){
          const p=inkPoint(e);
          if(inkPath && inkPath.points.length<4095){
            const prev=inkPath.points.at(-1);
            if(Math.hypot(p[0]-prev[0],p[1]-prev[1])>=1)inkPath.points.push(p);
          }
          drawInk(p);
        }
        return;
      }
      if(stroke) return paintFaces(e);
      if(!drag) return;
      angle=[drag[2]+(e.clientX-drag[0])*.01,drag[3]+(e.clientY-drag[1])*.01];redraw();
    };
    canvas.onpointerup=e=>{
      if(slice()) return rootReview.end(true);
      if(trimming){if(canvas===views[1])commitCut(e);return;}
      if(stroke) return commitStroke();
      if(drag && mode==="split" && current && Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<5) {
        const x=e.offsetX*canvas.width/canvas.clientWidth,y=e.offsetY*canvas.height/canvas.clientHeight;
        const hit=labels.find(p=>Math.hypot(p.x-x,p.y-y)<p.r+5);
        const face=faceAt(e,canvas);
        const owner=face<0?0:current.model.moving[current.model.triangles[3*face]];
        const id=hit?.i || owner;
        if(splitting)splitCrown(owner,current.raw.distances?.[face]);
        else if(id){current.selected=id;regionUI();redraw();}
      }
      drag=null;
    };
    canvas.onpointerleave=()=>{if(canvas===views[1] && trimming && !inkPath)drawInk();};
    canvas.onlostpointercapture=e=>{
      if(inkPath?.id===e.pointerId && canvas===views[1]){inkPath=null;drawInk();}
      drag=null;if(slice()) rootReview.end(false);if(stroke) {stroke=null;redraw();}
    };
    canvas.addEventListener("wheel",e=>{
      e.preventDefault();
      if(slice()) rootReview.step(Math.sign(e.deltaY));
      else magnify(Math.exp(-e.deltaY*.001));
    },{passive:false});
  }
  function magnify(amount) {if(!inkPath){zoom=T.clamp(zoom*amount,.4,4);redraw();}}
  $("moreZoom").onclick=()=>magnify(1.2);
  $("lessZoom").onclick=()=>magnify(1/1.2);
  $("regionNumbers").onchange=redraw;
  $("bothArches").onchange=()=>{$("onlyTooth").checked=false;sync();};
  $("onlyTooth").onchange=()=>{
    if(mode==="preview" && $("bothArches").checked) {$("bothArches").checked=false;sync();}
    else camera("front");
  };
  $("showRoots").onchange=sync;
  for(const button of dialog.querySelectorAll("[data-look]")) button.onclick=()=>camera(button.dataset.look);
  for(const button of dialog.querySelectorAll("[data-work]")) button.onclick=()=>{mode=button.dataset.work;sync();};
  for(const button of dialog.querySelectorAll("[data-arch]")) button.onclick=()=>{
    arch=button.dataset.arch;source=cache[arch]?.src==="cbct"?"cbct":defaultSource(arch);sync();
  };
  $("simulateNext").onclick=$("rootNext").onclick=()=>{mode="preview";sync();};
  $("checkRoots").onclick=()=>{mode="roots";sync();};
  $("studioInput").onchange=()=>{source=$("studioInput").value;sync();};
  new ResizeObserver(redraw).observe($("studioViews"));
  function openStudio(splint=false){
    stopVideo();
    if((computing || ToothAI.result) && aiCrop!==cropKey()) {
      clearResults();
      aiStatus("Arch or bite changed. Run AI again for the updated crop.",true);
    }
    frame=T.frame(volume,dental,num("bite"));
    arch=selectedJaw===2?"upper":"lower";
    if(!hasOral(arch) && hasOral(arch==="upper"?"lower":"upper")) arch=arch==="upper"?"lower":"upper";
    source=cache[arch]?.src==="cbct"?"cbct":defaultSource(arch);mode="split";
    if(splint){
      mode="guard";
      // The teaching pair starts on the upper scan. Each arch has its own
      // coordinates, so switching arches must never assume a recorded bite.
      if(examplePair())arch="upper";
      const single=examplePair() || (!!hasOral("upper")!==!!hasOral("lower"));
      $("guardSource").value=single?"single":"registered";
      bitePanel.configure();
      $("onArch").checked=false;
    }
    $("bothArches").checked=false;
    $("showRoots").checked=true;
    $("onlyTooth").checked=false;
    $("toothProgress").value=100;
    if(!$("aiStatus").textContent) aiStatus(ToothAI.available?"Run both models with mirrored views, or choose Quick for a faster pass. Review the arch and bite first.":"Automatic alignment available. For AI, launch Start Offline AI.cmd.");
    dialog.showModal();dialog.scrollTop=0;
    sync();
  };
  $("studioOpen").onclick=()=>openStudio();
  $("splintOpen").onclick=$("scansToSplint").onclick=()=>openStudio(true);
  $("studioClose").onclick=()=>dialog.close();
  dialog.onclose=()=>{
    guardLearning.set(null);stop();cancelAnimationFrame(pending);drag=picks=stroke=current=other=null;
    trims.clear();stopTrim();clearShell();bitePanel.reset();rootReview.reset();
    for(const canvas of views)canvas.width=1;
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden) stop();});
  document.addEventListener("studyreset",()=>{
    trims.clear();stopTrim();
    guardLearning.set(null);clearShell();bitePanel.reset();clearResults();current=other=frame=null;
  });
  document.addEventListener("archupdate",event=>{
    trims.clear();stopTrim();
    for(const item of Object.values(saved)) {
      delete item.cache[event.detail];
      if(item.combined) delete item.combined[event.detail];
    }
    if(dialog.open) {
      guardLearning.set(null);
      clearShell();
      dialog.close();
    }
    current=other=null;
  });
})();
