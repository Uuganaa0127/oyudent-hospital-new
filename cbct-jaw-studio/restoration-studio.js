"use strict";
// All coordinates below are millimetres in the selected scan's occlusal frame.
// The source arch, CBCT registration and stored patient study stay unchanged.
const RestorationStudio=(()=>{
  const shapes=typeof module==="undefined"?RestorationShapes:require("./restoration-shapes.js");
  const design=typeof module==="undefined"?RestorationDesign:require("./restoration-design.js");
  const kinds=["veneer","bridge","rpd"];
  function box(mesh){
    const v=mesh?.vertices,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    if(!v?.length||v.length%3)throw Error("Missing STL surface.");
    for(let i=0;i<v.length;i++){
      if(!Number.isFinite(v[i]))throw Error("Invalid STL coordinates.");
      const a=i%3;lo[a]=Math.min(lo[a],v[i]);hi[a]=Math.max(hi[a],v[i]);
    }
    const size=hi.map((x,i)=>x-lo[i]);
    return {center:hi.map((x,i)=>(lo[i]+x)/2),size,span:Math.max(...size)};
  }
  // Generation and STL export use the same transformation, including
  // the CBCT registration. Inverting the camera would lose scan coordinates.
  function workingFrame(axis,convert){
    if(!/^[-+][XYZ]$/.test(axis))throw Error("Choose an STL and its bite direction.");
    const w="XYZ".indexOf(axis[1]),u=w===0?1:0,j=w===2?1:2,sign=axis[0]==="+"?1:-1;
    return xyz=>{
      const p=convert?convert(xyz):xyz;
      return [p[u],p[j],sign*p[w]];
    };
  }
  function orient(scan,axis,convert){
    const v=scan.mesh?.vertices,transform=workingFrame(axis,convert);
    if(!v)throw Error("Choose an STL and its bite direction.");
    const xyz=new Float32Array(v.length);
    for(let i=0;i<v.length;i+=3)xyz.set(transform([v[i],v[i+1],v[i+2]]),i);
    const mesh=Surface.fromTriangles(xyz,scan.mesh.triangles,[218,209,184]),bounds=box(mesh);
    if(bounds.span<3||bounds.span>170)throw Error("Check the scan scale. Use millimetres.");
    return mesh;
  }
  async function unlock(kind,model,password){
    if((kind!=="crown"&&!kinds.includes(kind))||!model)throw Error("Choose the matching .oycrown model.");
    const payload=CrownModel.validate(await CrownUSB.open(model,password));
    if(payload.demo||CrownModel.kindOf(payload)!==kind)
      throw Error("Choose a non-practice lab model of the matching type.");
    return {kind,weights:CrownML.fit(payload.stats)};
  }
  // The starter veneer data is in a frontal projection. Feed the learner
  // the measured tooth wall in that frame instead of a narrow occlusal
  // silhouette. Only inner contact vertices enter the predictor.
  function facialSample(shape,face){
    const {vertices:v,triangles:t}=shape.mesh,vertices=new Float32Array(v.length/2);
    for(let i=0;i<v.length;i+=6){
      const j=i/2;
      vertices[j]=v[i];vertices[j+1]=v[i+2];vertices[j+2]=face*v[i+1]-.06;
    }
    const triangles=[];
    for(let i=0;i<t.length;i+=3){
      if((t[i]|t[i+1]|t[i+2])&1)continue;
      triangles.push(t[i]/2,t[i+1]/2,t[i+2]/2);
    }
    const {center:[cx,cy],size:[width,height]}=box({vertices});
    const sample=CrownGeometry.prepareMesh({vertices,triangles},{cx,cy,width,height},"veneer");
    return {...sample,facialDirection:face};
  }
  // The active scan has already been transformed into the occlusal frame.
  // Predict in that frame exactly once, including for registered study scans.
  function generate(scan,options,lab,practice=false){
    const {kind}=options;
    if(!kinds.includes(kind))throw Error("Unknown design type.");
    if(!practice&&(!lab||lab.kind!==kind||!lab.weights))
      throw Error("Unlock a matching lab model first.");
    const weights=practice?CrownPractice[kind]:lab.weights;
    const shape=shapes.generate(scan,options);
    const {center:[cx,cy],size:[w,h]}=box(shape.mesh),limits=CrownGeometry.limits(kind);
    // Archived lab models keep the same projection as the paired STL trainer.
    const sample=practice&&kind==="veneer"?facialSample(shape,options.face??1):CrownGeometry.prepareMesh(scan,{cx,cy,
      width:Math.max(w,limits.min),height:Math.max(h,limits.min)},kind);
    const result=design.generate(shape,{...sample,...CrownML.predict(weights,sample)});
    return {...result,trainingCases:weights.count,practice};
  }
  return Object.freeze({kinds,orient,workingFrame,facialSample,box,unlock,generate});
})();
if(typeof module!=="undefined")module.exports=RestorationStudio;

if(typeof document!=="undefined")(()=>{
  const R=RestorationStudio,S=RestorationShapes;
  const mn=new URLSearchParams(location.search).get("lang")==="mn",t=(a,b)=>mn?b:a;
  const names={veneer:t("AI Veneer","AI нүүрэвч"),bridge:t("AI Bridge","AI гүүр"),rpd:"AI RPD"};
  const dlg=document.createElement("dialog");
  dlg.id="restorationStudio";dlg.setAttribute("aria-labelledby","rsTitle");
  dlg.innerHTML=`
    <div class="panelhead">
      <div><h2 id="rsTitle"></h2><p id="rsGuide" class="hint"></p></div>
      <button id="rsClose">${t("Close","Хаах")}</button>
    </div>
    <div class="actions rsTools">
      <label class="import">${t("Open STL","STL нээх")}<input id="rsFile" type="file" accept=".stl"></label>
      <button id="rsUpper">${t("Use upper","Дээд эрүү")}</button>
      <button id="rsLower">${t("Use lower","Доод эрүү")}</button>
      <label>${t("Bite axis","Зуултын тэнхлэг")} <select id="rsAxis"></select></label>
      <button id="rsExample">${t("Practice","Дадлага")}</button>
      <output id="rsSource"></output>
    </div>
    <div class="actions rsTools" id="rsLab">
      <label id="rsCustomLabel" hidden><input type="checkbox" id="rsCustom"> ${t("Use lab model","Лабораторийн загвар ашиглах")}</label>
      <label id="rsPick" class="import">${t("Choose AI model","AI загвар сонгох")}<input id="rsModel" type="file" accept=".oycrown"></label>
      <input id="rsPass" type="password" maxlength="256" autocomplete="off" aria-label="${t("Model passphrase","Загварын нууц үг")}" placeholder="${t("Passphrase","Нууц үг")}">
      <button id="rsUnlock">${t("Unlock model","Загвар нээх")}</button>
      <output id="rsModelStatus"></output>
      <button id="rsLock" hidden>${t("Lock all models","Бүх загварыг түгжих")}</button>
    </div>
    <div class="rsViews">
      <section>
        <div class="panelhead"><h3>01 · ${t("Working scan","Ажлын скан")}</h3><button id="rsMapReset">${t("Top view","Дээрээс")}</button><button id="rsAuto">${t("Suggest site","Байрлал санал болгох")}</button></div>
        <div class="rsScene"><canvas id="rsMap" tabindex="0" aria-label="${t("Choose target sites on this scan","Скан дээр байрлал сонгох")}"></canvas>
          <span id="rsEmpty">${t("Open an STL or choose a registered arch.","STL файл эсвэл байрлалыг тохируулсан эрүүг сонгоно уу.")}</span></div>
        <p class="hint" id="rsSite"></p>
      </section>
      <section>
        <div class="panelhead"><h3>02 · ${t("AI design","AI загвар")}</h3>
          <label><input type="checkbox" id="rsOverlay"> ${t("Show scan","Скан харуулах")}</label>
          <button id="rsReset">${t("Reset","Сэргээх")}</button></div>
        <div class="rsScene"><canvas id="rsView" tabindex="0" aria-label="${t("Rotatable AI design","AI загварыг эргүүлж харах")}"></canvas>
          <span id="rsPending"></span>
          <div id="rsOrbit" role="group" aria-label="${t("Rotate design","Загвар эргүүлэх")}">
            <button id="rsLeft" aria-label="${t("Rotate left","Зүүн эргүүлэх")}">↶</button>
            <button id="rsRight" aria-label="${t("Rotate right","Баруун эргүүлэх")}">↷</button>
            <button id="rsUp" aria-label="${t("Tilt up","Дээш эргүүлэх")}">↑</button>
            <button id="rsDown" aria-label="${t("Tilt down","Доош эргүүлэх")}">↓</button>
            <button id="rsMinus" aria-label="${t("Zoom out","Жижигрүүлэх")}">−</button>
            <button id="rsPlus" aria-label="${t("Zoom in","Томруулах")}">+</button>
          </div>
          <output id="rsRevision" aria-live="polite"></output>
          <i id="rsBrush" hidden></i></div>
        <p id="rsDetails" class="hint"></p>
      </section>
    </div>
    <div class="actions rsTools">
      <label id="rsCount"><span id="rsCountLabel"></span> <select id="rsUnits"></select></label>
      <label id="rsClaspLabel" hidden>${t("Clasp reach","Дэгээний урт")} <select id="rsClasp">
        <option value="0.75">${t("Short","Богино")}</option><option value="1" selected>${t("Standard","Стандарт")}</option>
        <option value="1.15">${t("Extended","Урт")}</option>
      </select></label>
      <button id="rsFace">${t("Reverse facial side","Нүүрэн талыг солих")}</button>
      <label>${t("Base thickness","Суурь зузаан")} <input type="range" id="rsThickness" min=".3" max="3" value="1" step=".1"></label><output id="rsAmount"></output>
      <button id="rsCreate"></button>
      <button id="rsExport" disabled>${t("Export STL","STL татах")}</button>
    </div>
    <div class="actions rsTools" id="rsEdit" hidden>
      <label>${t("Edit","Засах")} <select id="rsTool">
        <option value="orbit">${t("Rotate","Эргүүлэх")}</option>
        <option value="add">${t("Add material","Материал нэмэх")}</option>
        <option value="remove">${t("Remove material","Материал хасах")}</option>
        <option value="smooth">${t("Smooth","Толийлгох")}</option>
      </select></label>
      <label id="rsWhich">${t("Tooth","Шүд")} <select id="rsUnit"></select></label>
      <label id="rsRadiusLabel">${t("Brush radius","Багсны радиус")} <select id="rsRadius">
        <option value="1">1 mm</option><option value="2" selected>2 mm</option><option value="3">3 mm</option>
      </select></label>
      <button id="rsLowerHeight">−0.1 mm</button><button id="rsRaiseHeight">+0.1 mm</button>
      <button id="rsUndo">${t("Undo","Буцаах")}</button><button id="rsRedo">${t("Redo","Дахих")}</button>
      <button id="rsRestore">${t("Original","Анхны хэлбэр")}</button>
    </div>
    <p id="rsReport" role="status"></p>
    <p class="caution">${t("Research only. Verify the arch and site. Fit, bite, retention and material strength are untested. Do not fabricate or use for treatment.","Зөвхөн сургалтын дүрслэл. Эрүү, байрлалыг шалгана уу. Тааралт, зуулт, тогтоц, бат бөх байдлыг баталгаажуулаагүй. Эмчилгээ, үйлдвэрлэлд ашиглахгүй.")}</p>`;
  document.body.append(dlg);
  const el=name=>document.getElementById("rs"+name),map=el("Map"),view=el("View");
  const option=(target,label,value)=>target.add(new Option(label,String(value)));
  for(const axis of ["+Z","-Z","+Y","-Y","+X","-X"])option(el("Axis"),axis,axis);
  // Fitted coefficients stay only in this tab. Never retain a passphrase,
  // the encrypted file, a scan or the raw lab statistics in this cache.
  const models=new Map();
  let kind,source,mesh,result,sites=[],frame,drag,revision=0,unlockRevision=0,face=1,yaw,pitch,zoom,scheduled=false;
  const undo=[],redo=[];
  let original=null,version=0,viewFrame,mapDrag,mapYaw=0,mapPitch=Math.PI/2,mapZoom=1,mapScheduled=false;
  const tool=()=>el("Tool").value||"orbit";
  const unit=()=>el("Unit").value===""?null:Number(el("Unit").value);
  const status=(msg,bad=false)=>{el("Report").textContent=msg;el("Report").className=bad?"caution":"hint"};
  const installed=()=>location.hash!=="#case"&&location.hash!=="#camera"&&
    typeof PairedCase!=="undefined"&&PairedCase.installed(volume,arches);
  const teaching=()=>!!source?.side&&source.scan===arches[source.side]&&installed();
  const syntheticWeights=()=>!!source?.practice||(!models.has(kind)&&teaching());
  const ready=()=>syntheticWeights()||models.has(kind);
  const resetView=()=>{
    drag=null;zoom=1;
    if(kind==="veneer"){yaw=face===-1?.06:Math.PI+.06;pitch=.14;return}
    pitch=.92;yaw=.2;
    if(sites.length===2){
      const [[x,y],[u,v]]=sites;
      yaw=-Math.atan2(v-y,u-x);
      const [cx,cy]=R.box(mesh).center;
      if((cx-x)*Math.sin(yaw)+(cy-y)*Math.cos(yaw)<0)yaw+=Math.PI;
    }
  };
  function updateModel(){
    const demo=!!source?.practice,active=models.get(kind),paired=teaching();
    for(const id of ["Pick","Pass","Unlock"])el(id).hidden=demo||!!active||paired&&!el("Custom").checked;
    el("CustomLabel").hidden=!paired||!!active;
    el("Example").hidden=installed();
    for(const key of ["upper","lower"]){
      const button=el(key==="upper"?"Upper":"Lower");
      button.setAttribute("aria-pressed",String(source?.side===key));
      button.disabled=!arches[key]?.aligned||!arches[key].mesh||!!arches[key].demo;
    }
    el("Unlock").disabled=!el("Model").files?.length;
    el("Lock").hidden=!models.size;
    el("ModelStatus").textContent=demo?t("Practice only · trained on generated examples","Зөвхөн дадлага · зохиомол жишээгээр сургасан"):
      active?names[kind]+" · "+active.weights.count+t(" training cases · unlocked in this tab"," сургалтын ажил · энэ цонхонд нээлттэй"):
      paired?t("DenCT teaching scan · model trained on synthetic examples","DenCT сургалтын скан · зохиомол жишээгээр сургасан загвар"):
      t("Unlock a matching .oycrown file from Crown Trainer.","Crown Trainer-аас авсан ижил төрлийн .oycrown файлыг нээнэ үү.");
    el("Create").disabled=!mesh||!ready();
  }
  function invalidate(){
    result=original=viewFrame=null;revision++;drag=null;mapDrag=null;
    undo.length=redo.length=0;
    el("Brush").hidden=el("Edit").hidden=el("Orbit").hidden=true;
    el("Revision").textContent="";
    el("Details").textContent="";el("Export").disabled=true;
  }
  function cancelUnlock(){
    unlockRevision++;
    el("Pass").value=el("Model").value="";
  }
  function clear(){
    invalidate();source=mesh=frame=null;sites=[];version=0;
    resetMap();
    cancelUnlock();el("Custom").checked=false;
    el("Source").textContent="";el("Axis").disabled=false;el("File").value="";
    el("Auto").disabled=true;
    updateModel();draw();
  }
  function resetMap(){
    mapYaw=0;mapPitch=Math.PI/2;mapZoom=1;mapDrag=null;
  }
  // Keep the depth and visible triangle IDs from the actual renderer for
  // picking. Ignore scan pixels, hidden faces and the contact side on edits.
  function render(canvas,model,overlay,bounds,yaw,pitch,scale,design){
    const ctx=canvas.getContext("2d"),{width,height}=canvas;
    const img=ctx.createImageData(width,height);
    const depth=new Float32Array(width*height).fill(Infinity);
    const ids=design?new Int32Array(width*height).fill(-1):null;
    const {center:[cx,cy,cz],span}=bounds,s=scale*Math.min(width,height)/span;
    const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
    function project([x,y,z]){
      x-=cx;y-=cy;z-=cz;const r=b*x+a*y;
      return [width/2+s*(a*x-b*y),height/2-s*(c*z+d*r),c*r-d*z];
    }
    function light([x,y,z]){
      const r=b*x+a*y;
      return .31+.69*Math.abs(.32*(a*x-b*y)+.42*(c*z+d*r)-.84*(c*r-d*z));
    }
    if(design&&overlay)Surface.raster(overlay,img,depth,project,[],light);
    Surface.raster(model,img,depth,project,[],light,-Infinity,0,ids);
    if(!design&&overlay)Surface.raster(overlay,img,depth.slice(),project,[],light);
    ctx.putImageData(img,0,0);
    function pick(e){
      const rect=canvas.getBoundingClientRect();
      const u=Math.round((e.clientX-rect.left)*width/rect.width),v=Math.round((e.clientY-rect.top)*height/rect.height);
      if(u<0||u>=width||v<0||v>=height)return;
      const idx=u+v*width,z=depth[idx];
      if(!Number.isFinite(z))return;
      if(ids){
        const i=ids[idx]*3,t=model.triangles;
        if(i<0||!(t[i]&t[i+1]&t[i+2]&1))return;
      }
      const y=(height/2-v)/s,x=(u-width/2)/s,r=d*y+c*z;
      return [cx+a*x+b*r,cy-b*x+a*r,cz+c*y-d*z];
    }
    return {s,project,pick,cz};
  }
  const markers=new WeakMap(),bounds=new WeakMap();
  function boundsFor(model){
    if(!bounds.has(model))bounds.set(model,R.box(model));
    return bounds.get(model);
  }
  // Anchor each site to the visible occlusal surface so a tilted view
  // still marks the tooth that the generator samples along its bite axis.
  function marker(site){
    if(markers.has(site))return markers.get(site);
    const [x,y]=site,{vertices:v,triangles:t}=mesh;
    let top=-Infinity;
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      if(x<Math.min(v[a],v[b],v[c])||x>Math.max(v[a],v[b],v[c])||
        y<Math.min(v[a+1],v[b+1],v[c+1])||y>Math.max(v[a+1],v[b+1],v[c+1]))continue;
      const bx=v[b]-v[a],by=v[b+1]-v[a+1],cx=v[c]-v[a],cy=v[c+1]-v[a+1];
      const det=bx*cy-by*cx;
      if(Math.abs(det)<1e-10)continue;
      const u=((x-v[a])*cy-(y-v[a+1])*cx)/det,w=((y-v[a+1])*bx-(x-v[a])*by)/det;
      if(u>=0&&w>=0&&u+w<=1)top=Math.max(top,(1-u-w)*v[a+2]+u*v[b+2]+w*v[c+2]);
    }
    const xyz=[x,y,Number.isFinite(top)?top:frame.cz];
    markers.set(site,xyz);
    return xyz;
  }
  function drawMap(){
    if(!dlg.open||!mesh)return;
    map.width=Math.max(1,Math.round(map.clientWidth));map.height=Math.max(1,Math.round(map.clientHeight));
    const highlight=result?{...result.mesh,crownTone:null,colors:result.mesh.colors.map(()=>[95,249,197])}:null;
    frame=render(map,mesh,highlight,boundsFor(mesh),mapYaw,mapPitch,.92*mapZoom,false);
    const ctx=map.getContext("2d");
    sites.forEach((site,i)=>{
      const [u,v]=frame.project(marker(site));
      ctx.beginPath();ctx.arc(u,v,10,0,Math.PI*2);ctx.fillStyle="#92f7bf";ctx.fill();
      ctx.strokeStyle="#10312a";ctx.lineWidth=2;ctx.stroke();
      ctx.fillStyle="#15372a";ctx.font="bold 13px system-ui";ctx.textAlign="center";ctx.fillText(i+1,u,v+4);
    });
  }
  function draw(rotationOnly=false){
    if(!dlg.open)return;
    view.width=Math.max(1,Math.round(view.clientWidth));view.height=Math.max(1,Math.round(view.clientHeight));
    el("Empty").hidden=!!mesh;
    el("Pending").hidden=!!result;
    el("Pending").textContent=!mesh?t("Choose the working scan.","Ажлын скан сонгоно уу."):
      !ready()?t("Unlock the matching AI model to generate a design.","AI загвараа нээж загвар үүсгэнэ үү."):
      t("Select a supported site on the scan.","Скан дээр тохирох байрлалыг сонгоно уу.");
    el("Overlay").disabled=el("Reset").disabled=!result;
    if(!mesh){map.getContext("2d").clearRect(0,0,map.width,map.height);return}
    if(!rotationOnly)drawMap();
    if(!result)return;
    const overlay=el("Overlay").checked;
    // Show just the moving restoration during drag for high-density scans.
    const scan=overlay&&!drag?{...mesh,colors:mesh.colors.map(()=>[126,158,155])}:null;
    viewFrame=render(view,result.mesh,scan,boundsFor(result.mesh),yaw,pitch,(overlay?.54:.8)*zoom,true);
  }
  function redraw(){
    if(scheduled)return;
    scheduled=true;requestAnimationFrame(()=>{scheduled=false;draw(true)});
  }
  function redrawMap(){
    if(mapScheduled)return;
    mapScheduled=true;requestAnimationFrame(()=>{mapScheduled=false;drawMap()});
  }
  function updateEdit(){
    if(!result)return;
    el("Orbit").hidden=el("Edit").hidden=false;
    el("Undo").disabled=!undo.length;
    el("Redo").disabled=!redo.length;
    el("Restore").disabled=result===original;
    el("Revision").textContent=t("Generated #","Үүсгэсэн #")+version+(result===original?"":t(" · Edited"," · Зассан"));
    el("Details").textContent=[names[kind],result.units===1?t("1 unit","1 нэгж"):result.units+t(" units"," нэгж"),result.metrics.span.toFixed(1)+" mm",
      tool()==="orbit"?t("Drag to rotate · Scroll to zoom","Чирж эргүүлнэ · Гүйлгэж томруулна"):
      t("Click to sculpt · Drag to rotate","Дарж засна · Чирж эргүүлнэ")].join(" · ");
    el("RadiusLabel").hidden=tool()==="orbit";
    view.dataset.tool=tool();
    el("Brush").hidden=true;
  }
  function beginEdits(){
    version++;
    original=result;
    el("Unit").replaceChildren();
    option(el("Unit"),t("All","Бүгд"),"");
    if(kind!=="veneer")for(let i=0;i<result.units;i++)option(el("Unit"),i+1,i);
    el("Which").hidden=kind==="veneer";el("Tool").value="orbit";
    updateEdit();
  }
  function replaceResult(next){
    if(!next||next===result)return;
    undo.push(result);
    if(undo.length>15)undo.shift();
    redo.length=0;
    result=next;updateEdit();draw();
  }
  function edit(mode,strength,center){
    if(!result)return;
    try{
      const next=RestorationEdits.apply(result,{mode,center,unit:unit(),radius:Number(el("Radius").value)||2,strength});
      if(next===result)return status(t("Pick the selected tooth’s outer surface or reduce the change.","Сонгосон шүдний гадна талыг сонгох эсвэл өөрчлөлтийг багасгана уу."),true);
      replaceResult(next);
      status(t("Edited surface · STL includes your changes.","Гадаргууг заслаа · STL файлд өөрчлөлт орно."));
    }catch(e){status(e.message,true)}
  }
  function historyStep(from,to){
    if(!result||!from.length)return;
    to.push(result);result=from.pop();updateEdit();draw();
    status(t("Design updated. Export saves this version.","Загвар шинэчлэгдлээ. Одоогийн хувилбарыг хадгална."));
  }
  function create(auto=false){
    if(!mesh)return;
    invalidate();
    if(auto)sites=[];
    try{
      if(!sites.length){
        if(teaching()){
          const suggested=S.denctSite(source.scan,source.convert,kind);
          sites=suggested.points;
          if(kind==="veneer")face=suggested.face;
          else if(auto||!el("Units").value)el("Units").value=String(suggested.units);
        }else sites=S.suggest(mesh,kind);
        resetView();
      }
      if(kind!=="veneer"&&sites.length===1){
        status(t("Select the second tooth.","Хоёр дахь шүдийг сонгоно уу."));
      }else if(!ready()){
        status(t("Site marked. Unlock this design’s lab model to generate automatically.","Байрлал тэмдэглэгдлээ. Ижил төрлийн загвараа нээхэд автоматаар тооцоолно."));
      }else{
        const count=el("Units").value;
        result=R.generate(mesh,{kind,points:sites,face,units:count?Number(count):undefined,
          thickness:Number(el("Thickness").value),claspReach:Number(el("Clasp").value)},models.get(kind),syntheticWeights());
        sites=result.points;
        result.toWorking=R.workingFrame(el("Axis").value,source.convert);
        el("Export").disabled=false;
        beginEdits();
        const coverage=Math.round(result.ai.coverage*100);
        status((source.practice?t("Practice · ","Дадлага · "):teaching()?"DenCT · ":"")+
          t("AI shaped the outer surface. Model coverage ","AI гадна гадаргууг өөрчиллөө. Загварын хамрах хүрээ ")+coverage+
          t("% of outer vertices. Check the site and arch.","%. Эрүү, байрлалыг шалгана уу."));
      }
    }catch(e){
      const msg=teaching()&&source.side==="upper"&&kind!=="veneer"&&!sites.length?
        t("No verified upper gap in this example. Choose the lower arch.","Энэ жишээний дээд эрүүнд тохирох зай олдсонгүй. Доод эрүүг сонгоно уу."):e.message;
      status(msg,true);
    }
    draw();
  }
  function mount(){
    const item=source;
    mesh=null;frame=null;sites=[];invalidate();resetMap();resetView();
    try{
      if(!item)throw Error(t("Choose the working STL first.","Ажлын STL файлаа сонгоно уу."));
      mesh=item.practice?S.fixture():R.orient(item.scan,el("Axis").value,item.convert);
      el("Source").textContent=item.label+(item.scan?.reduced?t(" · simplified scan"," · хялбаршуулсан скан"):"");
      el("Auto").disabled=false;updateModel();
      create(true);
    }catch(e){updateModel();status(e.message,true);draw()}
  }
  function loadStudy(side){
    clear();
    try{
      const scan=arches[side];
      if(oralReads.size||alignment||!scan?.aligned||scan.demo||!scan.mesh||!scan.registration)
        throw Error(t("Load the oral scan and confirm its alignment first.","Амны скан оруулж, байрлалыг баталгаажуулна уу."));
      const plane=ToothLab.frame(volume,dental,document.getElementById("bite").valueAsNumber);
      source={scan,side,convert:p=>plane.local(scan.registration(p)),label:(installed()?"DenCT · ":"")+(side==="upper"?t("Upper arch","Дээд эрүү"):t("Lower arch","Доод эрүү"))};
      el("Axis").disabled=teaching();el("Overlay").checked=teaching();
      el("Axis").value=side==="upper"?"-Z":"+Z";mount();
    }catch(e){status(e.message,true)}
  }
  async function openFile(file){
    clear();
    const ticket=revision;
    status(t("Reading STL…","STL уншиж байна…"));
    try{
      if(!file||!file.name.toLowerCase().endsWith(".stl")||file.size>100e6)throw Error(t("Choose an STL up to 100 MB.","100 МБ хүртэлх STL сонгоно уу."));
      const bytes=await file.arrayBuffer();
      if(ticket!==revision||!dlg.open)return;
      source={scan:Oral.read(bytes,"stl",true),label:t("Imported STL","Оруулсан STL")};
      el("Axis").value="+Z";mount();
    }catch(e){
      if(ticket===revision)status(e.name==="Error"?e.message:t("Cannot read file.","Файлыг уншиж чадсангүй."),true);
    }
  }
  function practice(){
    clear();source={practice:true,label:t("Generated example","Дадлагын жишээ")};
    el("Axis").value="+Z";el("Axis").disabled=true;mount();
  }
  function open(next){
    const first=!dlg.open;
    cancelUnlock();kind=next;dlg.dataset.kind=kind;
    el("Create").textContent=mn?names[kind]+" үүсгэх":"Generate "+names[kind];
    el("Title").textContent=names[kind];
    const single=kind==="veneer",partial=kind==="rpd";
    el("Guide").textContent=single?t("An offset shell on the visible facial surface.","Нүүрэн талын гадаргууг дагасан нимгэн загвар."):
      partial?t("Saddle, replacement teeth and support arms for one bounded space.","Хоёр шүдний хоорондох зайд суурь, хиймэл шүд болон тулгуурыг дүрсэлнэ."):
      t("A bridge with two abutments and intermediate units.","Хоёр тулгуур болон завсрын хэсэгтэй гүүрийн загвар.");
    el("Site").textContent=single?t("Click the desired tooth centre. Check the facial direction.","Шүдний төвийг дарж, нүүрэн талыг шалгана уу."):
      t("Click the two teeth bordering the gap. A third click starts over.","Хоосон зайн хоёр талын шүдийг дараалан сонгоно уу. Дахин дарж шинээр эхэлнэ.");
    el("ClaspLabel").hidden=!partial;el("Clasp").value="1";
    el("Count").hidden=single;el("Face").hidden=!single;face=1;
    el("CountLabel").textContent=partial?t("Replacement teeth","Нөхөх шүд"):t("Total units","Нийт нэгж");
    el("Units").replaceChildren();option(el("Units"),t("Auto","Автомат"),"");
    for(let i=partial?1:3;i<=(partial?8:6);i++)option(el("Units"),i,i);
    el("Thickness").value=single?".6":"1";el("Amount").textContent=Number(el("Thickness").value).toFixed(1)+" mm";
    el("Overlay").checked=false;
    if(first)dlg.showModal();
    if(!first&&source&&!teaching()){mount();return}
    clear();
    const available=["upper","lower"].filter(k=>arches[k]?.aligned&&arches[k].mesh&&!arches[k].demo);
    const params=new URLSearchParams(location.search);
    const requested=params.get("tool")===kind?params.get("arch"):null;
    if(available.includes(requested))loadStudy(requested);
    else if(installed())loadStudy(single?"upper":"lower");
    else if(available.length===1)loadStudy(available[0]);
    else if(!available.length&&location.hash!=="#case"&&volume&&volume===globalThis.jawDemoVolume)practice();
    else status(t("Choose the aligned upper or lower arch, or open a working STL.","Байрлалыг тохируулсан эрүүг сонгох эсвэл STL нээнэ үү."));
  }
  for(const k of R.kinds){
    const trigger=document.getElementById(k+"Open");
    trigger.onclick=()=>open(k);
    if(mn){
      const title=names[k];
      trigger.textContent=title;
      const nav=document.querySelector('[data-studio-nav="'+k+'"]');
      if(nav){nav.title=names[k];nav.querySelector("span").textContent=title}
    }
  }
  el("File").onchange=e=>{const file=e.target.files[0];if(file)return openFile(file)};
  el("Upper").onclick=()=>loadStudy("upper");el("Lower").onclick=()=>loadStudy("lower");
  el("Axis").onchange=mount;el("Example").onclick=practice;
  el("Export").onclick=()=>{
    if(!dlg.open||!result||!source||result.kind!==kind||el("Export").disabled)return;
    if(source.side&&source.scan!==arches[source.side]){release();return}
    try{
      RestorationExport.download(result.mesh,RestorationExport.inverse(result.toWorking),kind);
      status(t("Research STL prepared in the original scan coordinates (mm). Do not fabricate.",
        "STL файлыг эх сканы байрлалаар (мм) бэлтгэлээ. Зөвхөн судалгаанд ашиглана уу."));
    }catch(e){status(e.message,true)}
  };
  el("Create").onclick=()=>{
    if(!mesh||!ready())return;
    create();
    if(result){
      // Explicit generation reruns the active model from the scan. Moving the
      // camera or exporting never silently regenerates over sculpted work.
      el("Overlay").checked=false;resetView();draw(true);
      status(t("Generated #","Үүсгэсэн #")+version+" · "+el("Report").textContent);
    }
  };
  el("Auto").onclick=()=>create(true);
  el("Face").onclick=()=>{face=-face;resetView();create()};
  el("Thickness").oninput=()=>{
    el("Amount").textContent=Number(el("Thickness").value).toFixed(1)+" mm";
    invalidate();draw(true);
  };
  el("Clasp").onchange=el("Thickness").onchange=el("Units").onchange=()=>create();
  el("Overlay").onchange=()=>draw(true);
  el("Reset").onclick=()=>{resetView();draw(true)};
  el("MapReset").onclick=()=>{resetMap();drawMap()};
  el("Tool").onchange=()=>{if(result){updateEdit();draw(true)}};
  el("LowerHeight").onclick=()=>edit("height",-.1);
  el("RaiseHeight").onclick=()=>edit("height",.1);
  el("Undo").onclick=()=>historyStep(undo,redo);
  el("Redo").onclick=()=>historyStep(redo,undo);
  el("Restore").onclick=()=>{
    if(!result)return;
    replaceResult(original);
    status(t("Restored the generated surface.","Анх үүсгэсэн гадаргууг сэргээв."));
  };
  function selectSite(e){
    const point=frame?.pick(e);
    if(!point)return status(t("Click a tooth on the scan.","Скан дээрх шүдийг сонгоно уу."),true);
    if(kind==="veneer"||sites.length===2)sites=[];
    sites.push(point.slice(0,2));
    if(kind==="veneer"||sites.length===2){resetView();create()}
    else{invalidate();status(t("Select the second tooth.","Хоёр дахь шүдийг сонгоно уу."));draw()}
  }
  function brush(e){
    const cursor=el("Brush");
    if(!result||!viewFrame||tool()==="orbit"||drag){cursor.hidden=true;return}
    const rect=view.getBoundingClientRect(),d=2*viewFrame.s*(Number(el("Radius").value)||2)*rect.width/view.width;
    cursor.style.left=(e.clientX-rect.left)+"px";cursor.style.top=(e.clientY-rect.top)+"px";
    cursor.style.width=cursor.style.height=d+"px";cursor.hidden=false;
  }
  const step=Math.PI/9;
  const zoomBy=(z,by)=>Math.min(5,Math.max(.15,z*by));
  const turns={Left:[-step,0],Right:[step,0],Up:[0,-step],Down:[0,step],Minus:[0,0,.8],Plus:[0,0,1.25]};
  function rotate(scan,[x,y,z=1]){
    if(scan&&mesh){mapYaw+=x;mapPitch+=y;mapZoom=zoomBy(mapZoom,z);redrawMap()}
    else if(!scan&&result){yaw+=x;pitch+=y;zoom=zoomBy(zoom,z);redraw()}
  }
  for(const name of Object.keys(turns))el(name).onclick=()=>rotate(false,turns[name]);
  for(const canvas of [view,map]){
    const scan=canvas===map;
    const pending=()=>scan?mapDrag:drag;
    canvas.onpointerdown=e=>{
      if(!(scan?mesh:result)||e.isPrimary===false||e.button!==0)return;
      e.preventDefault();
      canvas.focus?.({preventScroll:true});
      try{canvas.setPointerCapture?.(e.pointerId)}catch{/* Pointer may have left the embedded viewer. */}
      const p={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:scan?mapYaw:yaw,pitch:scan?mapPitch:pitch,moved:false};
      if(scan)mapDrag=p;else drag=p;
      el("Brush").hidden=true;
    };
    function move(e){
      const p=pending();
      if(!p||p.id!==e.pointerId){if(!scan)brush(e);return}
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      if(!p.moved&&Math.hypot(dx,dy)<3)return;
      p.moved=true;
      if(scan){mapYaw=p.yaw+dx*.012;mapPitch=p.pitch+dy*.012;redrawMap()}
      else{yaw=p.yaw+dx*.012;pitch=p.pitch+dy*.012;redraw()}
    }
    canvas.onpointermove=move;
    function finish(e,click){
      const p=pending();if(!p||p.id!==e.pointerId)return;
      if(click)move(e);
      if(scan)mapDrag=null;else drag=null;
      if(p.moved){if(!scan)redraw();return}
      if(!click)return;
      if(scan)return selectSite(e);
      if(tool()==="orbit")return;
      const point=viewFrame?.pick(e);
      if(!point)return status(t("Click the outside of the restoration. Rotate it to see that surface.","Загварыг эргүүлж гадна талд нь дарна уу."),true);
      edit(tool(),.15,point);
    }
    canvas.onpointerup=e=>finish(e,true);
    canvas.onlostpointercapture=canvas.onpointercancel=e=>finish(e,false);
    canvas.onpointerleave=e=>{
      if(!scan)el("Brush").hidden=true;
      if(!canvas.hasPointerCapture?.(e.pointerId))finish(e,false);
    };
    canvas.onkeydown=e=>{
      const action=turns[e.key.replace(/^Arrow/,"")]||({"+":turns.Plus,"=":turns.Plus,"-":turns.Minus})[e.key];
      if(action){e.preventDefault();rotate(scan,action)}
    };
    canvas.addEventListener("wheel",e=>{
      if(!(scan?mesh:result))return;
      e.preventDefault();rotate(scan,[0,0,Math.exp(-e.deltaY*.001)]);
    },{passive:false});
  }
  el("Custom").onchange=()=>{cancelUnlock();updateModel()};
  el("Model").onchange=()=>{
    unlockRevision++;
    updateModel();
    if(el("Model").files[0])el("ModelStatus").textContent=t("Model selected. Enter the passphrase.","Загвар сонгосон. Нууц үгээ оруулна уу.");
  };
  el("Pass").onkeydown=e=>{
    if(e.key==="Enter"&&!el("Unlock").disabled){e.preventDefault();return el("Unlock").onclick()}
  };
  el("Unlock").onclick=async()=>{
    const model=el("Model").files[0],password=el("Pass").value,selected=kind;
    if(!model||source?.practice||models.has(kind))return;
    const ticket=++unlockRevision;
    el("Pass").value="";el("Unlock").disabled=true;
    el("ModelStatus").textContent=t("Checking model…","Загварыг шалгаж байна…");
    try{
      const lab=await R.unlock(selected,model,password);
      if(ticket!==unlockRevision||!dlg.open||selected!==kind)return;
      models.set(selected,lab);
      cancelUnlock();updateModel();
      if(mesh)create();else draw();
    }catch(e){
      if(ticket!==unlockRevision||!dlg.open)return;
      el("Unlock").disabled=false;
      el("ModelStatus").textContent=e.message;
    }
  };
  el("Lock").onclick=()=>{
    models.clear();cancelUnlock();updateModel();
    if(mesh)create();else draw();
  };
  el("Close").onclick=()=>dlg.close();
  function release(){clear();status(t("Select the new scan.","Шинэ скан сонгоно уу."))}
  dlg.addEventListener("close",release);
  document.addEventListener("studyreset",()=>{models.clear();release()});
  document.addEventListener("archupdate",()=>{if(dlg.open)release()});
  new ResizeObserver(()=>draw()).observe(map);
})();
