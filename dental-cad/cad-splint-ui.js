"use strict";
const CadSplintUI=(()=>{
  const S=CadSplintCase,T=CadSplintTools,O=CadOutline,G=CadSplint,R=CadSplintRelief,U=CadSplintSurvey;
  const $=id=>document.getElementById("sp"+id);
  const stages=["Scans","Insertion","Border","Shell","Sculpt","Occlusion","Review"];
  const sub=["Working and opposing arches","Insertion direction and block-out","Coverage and trim line","Fit and outer surface","Local adjustments","Bite and excursions","Checks and export"];
  const sculptNames={add:"Add",remove:"Remove",smooth:"Smooth",groove:"Groove",polish:"Polish",fill:"Fill",flatten:"Flatten",restore:"Restore",ramp:"Ramp",pad:"Contact pad"};
  const brushNames={...sculptNames,protect:"Protect",unprotect:"Unlock",relieve:"Add relief",eraseRelief:"Erase"};
  const reliefOn=k=>k==="relieve"||k==="eraseRelief",maskOn=k=>k==="protect"||k==="unprotect";
  const descriptions={groove:"Cut a narrow V-shaped channel. Use a small radius for fine grooves.",
    polish:"Lower local peaks without filling depressions.",fill:"Raise local depressions without cutting high spots.",
    flatten:"Level toward the height of each brush contact.",restore:"Return the exterior toward its built shape. Local relief stays in place.",
    protect:"Paint a lock on the exterior. Protected areas stay fixed during sculpting, relief and bite reduction.",
    unprotect:"Brush over the purple areas to unlock them."};
  const precise=n=>Number.isFinite(n)?(n*100).toFixed(2)+"%":"—";
  const cameras={top:[0,Math.PI/2],front:[0,0],left:[-Math.PI/2,0],right:[Math.PI/2,0],base:[0,-Math.PI/2],oblique:[.15,1.02]};
  const transient=()=>({vertical:0,side:0,forward:0,angle:0,arm:80});
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const pct=n=>Number.isFinite(n)?(n<1&&n>.994?">99":n>0&&n<.006?"<1":Math.round(n*100))+"%":"—",mm=n=>Number.isFinite(n)?n.toFixed(2)+" mm":"—";
  const opt=(k,o)=>Object.entries(o).map(([v,label])=>'<option value="'+v+'"'+(v===String(k)?' selected':'')+'>'+label+'</option>').join("");
  const label=(k,v)=>'<div class="spStat"><span>'+k+'</span><strong>'+v+'</strong></div>';
  const hint=(t,warning=false)=>'<p class="'+(warning?"spWarning":"spHint")+'">'+t+'</p>';
  const block=(head,t)=>'<div class="spBlock"><h3>'+head+'</h3>'+t+'</div>';
  const group=t=>'<div class="spGroup">'+t+'</div>';
  const button=(id,label,icon="",type="",disabled=false)=>'<button data-sp="'+id+'" class="'+type+'"'+(disabled?" disabled":"")+'>'+(icon?ctx.icon(icon):"")+label+'</button>';
  const select=(key,label,list,v)=>'<label class="field">'+label+'<select id="sp-'+key+'" data-choice="'+key+'">'+opt(v,list)+'</select></label>';
  const tiles=(obj,active,prefix)=>group(Object.entries(obj).map(([key,text])=>button(prefix+key,text,"",active===key?"active":"")).join(""));
  function range(k,s,v){
    const [title,lo,hi,step,,unit]=s;
    const attrs=' min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+v+'"';
    return '<div class="spRange"><label for="sp-r-'+k+'">'+title+'</label><span><input aria-label="'+title+'" type="number" id="sp-n-'+k+'" data-number="'+k+'"'+attrs+'>'+unit+'</span>'+
      '<input aria-label="'+title+'" id="sp-r-'+k+'" type="range" data-param="'+k+'"'+attrs+' style="--fill:'+pct((v-lo)/(hi-lo))+'"></div>';
  }
  let root,view,cam,canvas,ctx,p,saved,stage=0,undo=[],redo=[],busy=false,worker=null,workerURL;
  let tool="orbit",drag=null,draft=null,lastClick=null,selected=-1,ruler=[],analysis=null,clip=null,feature=null,quality=null,audit=null,repairStats=null;
  let motion=transient(),movedJaw=null,sceneView="oblique",isolate=false,ivory=false,scanMode="working",setupArch="upper",stepSize=.3;
  let pullRadius=6,taper=1.25;
  let threshold=.1,interval=3,comparison=null,falloff="soft",reliefAmount=.1,reliefRadius=2.5;
  let reviewTab="summary",tolerance=.1,rescan=null,rescanRaw=null,record=null,frameIndex=-1;
  let trials=null;
  const inspector=CadSplintInspector;
  let proposal=null,viewMode="before",spot=null,spotKind="wall";
  const revisions=new WeakMap();
  const clearComparisons=()=>{proposal=spot=trials=record=rescan=rescanRaw=null;frameIndex=-1;reviewTab="summary"};
  let layers={working:75,opposing:0,design:100},brush={radius:2.5,strength:.15},pad={width:7,depth:6,height:1,angle:0};
  let notification,request,locate=false,cutAxis=1,cutPosition=50,cutSign=1;
  const dirty=()=>!!p&&saved!==p;
  const visible=()=>!!root&&!root.hidden;
  function note(message="",bad=false){
    clearTimeout(notification);$("Notice").hidden=!message;$("Notice").classList.toggle("bad",bad);$("Notice").textContent=message;
    if(message)notification=setTimeout(()=>$("Notice").hidden=true,bad?10000:4300);
  }
  function fail(error){if(error.name!=="AbortError")note(error.message||String(error),true)}
  function attempt(fn){try{return fn()}catch(e){fail(e);draw()}}
  function confirmAction(title,text,action,next){
    $("Question").textContent=title;$("Explanation").textContent=text;$("Confirm").textContent=action;
    $("Confirm").onclick=()=>{$("Dialog").close();attempt(next)};
    if(action==="Close")$("Cancel").hidden=true;else $("Cancel").hidden=false;
    $("Dialog").showModal();
  }
  function replaceCase(next){
    if(dirty()||draft?.length)confirmAction("Replace the splint case?","Save the current splint first if you want to keep these changes.","Discard & continue",next);
    else next();
  }
  function rebuild(next){
    if(p.edited||p.result?.mask)confirmAction("Rebuild the shell?","Rebuilding removes painted relief, protection, sculpt and bite adjustments. Undo returns to this version.","Rebuild",next);
    else next();
  }
  function setBusy(on,message){
    busy=on;$("Loading").hidden=!on;$("Progress").textContent=message||"";
    $("Stop").hidden=!worker;
  }
  async function task(message,fn){
    if(busy)return;
    setBusy(true,message);
    try{await new Promise(r=>setTimeout(r,28));await fn()}
    catch(e){fail(e);draw()}
    finally{setBusy(false)}
  }
  function jobMain(){
    self.onmessage=e=>{
      try{
        const {op,scan,outline,options}=e.data;
        if(op==="refine"){self.postMessage(CadSplintRefine.preview(options.project,{maxPasses:4}));return}
        if(op==="motion"){self.postMessage(CadSplintMotion.review(options.project,options.frames));return}
        if(op==="rescan"){self.postMessage(CadSplintRescan.compare(options.project,options.raw,options.tolerance));return}
        if(op==="compare"){
          self.postMessage(CadSplintSurvey.compare({...options,raw:scan},options.threshold,options.interval));return;
        }
        const line=outline?.length?outline:CadOutline.suggest(scan);
        const result=op==="suggest"?null:CadSplint.generate(scan,line,options);
        self.postMessage({result,line});
      }catch(err){self.postMessage({error:err.message})}
    };
  }
  function compute(op,outline,options){
    const source=op==="compare"?p.raw:p.scan;
    const input={op,scan:options.project?null:{vertices:source.vertices,triangles:source.triangles},outline,options};
    const inline=()=>{
      if(op==="refine")return CadSplintRefine.preview(options.project,{maxPasses:4});
      if(op==="motion")return CadSplintMotion.review(options.project,options.frames);
      if(op==="rescan")return CadSplintRescan.compare(options.project,options.raw,options.tolerance);
      if(op==="compare")return U.compare(p,options.threshold,options.interval);
      const line=outline?.length?outline:O.suggest(p.scan);
      return {line,result:op==="suggest"?null:G.generate(p.scan,line,options)};
    };
    const modules=document.querySelectorAll("script[data-cad-kernel]");
    if(!modules.length||typeof Worker==="undefined")return Promise.resolve(inline());
    return new Promise((resolve,reject)=>{
      function finish(value,error){
        if(!worker)return;
        worker.terminate();worker=null;request=null;
        if(error)reject(error);else resolve(value);
      }
      function fallback(){
        worker?.terminate();worker=null;request=null;
        try{resolve(inline())}catch(e){reject(e)}
      }
      try{
        workerURL??=URL.createObjectURL(new Blob([...Array.from(modules,m=>m.textContent+"\n;\n"),"("+jobMain.toString()+")()"],{type:"text/javascript"}));
        worker=new Worker(workerURL);$("Stop").hidden=false;
        request=()=>finish(null,new DOMException("Stopped","AbortError"));
        worker.onmessage=e=>finish(e.data,e.data.error?Error(e.data.error):null);
        worker.onerror=e=>{e.preventDefault();fallback()};
        worker.onmessageerror=()=>finish(null,Error("The local processor returned no mesh."));
        worker.postMessage(input);
      }catch{fallback()}
    });
  }
  function mount(){
    root=document.createElement("div");root.id="splintStudio";root.hidden=true;
    const icon=ctx.icon;
    root.innerHTML=`
      <div class="spHead">
        <div class="spBrand"><svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4">
         <path d="M5 6C3 18 4 28 14 31Q18 33 22 31C32 28 33 18 31 6L24 7C25 18 24 24 18 24C12 24 11 18 12 7Z"/>
         <path d="M5 13L12 14M5 21L12 19M10 29L14 23M18 24V32M26 29L22 23M31 21L24 19M31 13L24 14"/></svg>
         <strong>Oyudent <b>CAD</b></strong><span>Splint</span></div>
        <div id="spTitle"></div><span id="spStudy">Study</span>
        <div class="spActions">
          ${button("restoreApp","Restorations","cube")}${button("new","New","plus")}${button("open","Open","folder")}${button("save","Save case","save")}
          ${button("export","Export STL","export","primary")}${button("help","","help")}
        </div>
      </div>
      <div id="spMain">
       <div class="spSide">
         <div class="spBlock spStageGroup"><h3>Workflow</h3><div id="spSteps"></div></div>
         <div class="spBlock"><h3>Visible models</h3><div id="spLayers"></div></div>
         <div class="spFootNote"><span id="spEngine">Local CAD</span><span>0.4.1</span></div>
       </div>
       <div id="spStage">
        <canvas id="spView" tabindex="0" aria-label="Splint and dental arches"></canvas><canvas id="spOverlay"></canvas>
        <div id="spCompareLabel" hidden></div>
        <div class="spTopTools">
          <div class="spFloating">${button("undo","","undo")}${button("redo","","redo")}</div>
          <div class="spFloating" id="spViews"></div>
        </div>
        <div class="spRail spFloating">${button("fit","","fit")}${button("isolate","","tooth")}${button("shade","","shade")}${button("section","","section")}${button("ruler","","measure")}</div>
        <canvas hidden id="spProfile" aria-label="Section profile and two point ruler"></canvas><div id="spBrush" hidden></div>
        <div id="spLegend" hidden></div><div id="spNotice" role="status" hidden></div>
        <div id="spTools" class="spFloating"></div>
       </div>
       <div class="spControls"><div id="spHeadStep"></div><div id="spInspector"></div>
         <div id="spNext" class="spNext"></div></div>
      </div>
      <div class="spStatus"><span id="spInfo"></span><span id="spHow"></span><span>Research only · No treatment or fabrication</span></div>
      <input type="file" id="spFile" hidden>
      <dialog id="spNew" aria-labelledby="spNewTitle">
        <h2 id="spNewTitle">New splint</h2>
        <p>Choose the arch that will carry the splint. Use de-identified scans in millimetres.</p>
        <label class="field">Case ID<input id="spCaseName" type="text" maxlength="64" placeholder="Optional local identifier"></label>
        <div class="spPair">
          <label class="field">Working jaw<select id="spArch"><option value="upper">Upper</option><option value="lower">Lower</option></select></label>
          <label class="field">Occlusal direction<select id="spAxis">${opt("+Z",Object.fromEntries(CadProject.axes.map(k=>[k,k])))}</select></label>
        </div>
        <label class="field">Working scan<input id="spWorkingFile" type="file" accept=".ply,.obj,.stl"></label>
        <label class="field">Opposing scan · optional<input id="spOtherFile" type="file" accept=".ply,.obj,.stl"></label>
        <p id="spNewNotice">STL, PLY or OBJ. Both scans must already share the same bite coordinates. You can adjust the axis in Insertion.</p>
        <div class="spGroup"><button id="spBackNew" class="secondary">Cancel</button><button id="spStart" class="primary" disabled>Inspect scans</button></div>
      </dialog>
      <dialog id="spDialog"><h2 id="spQuestion"></h2><p id="spExplanation"></p>
        <div class="spGroup"><button id="spCancel" class="secondary">Cancel</button><button id="spConfirm" class="primary"></button></div></dialog>
      <div id="spLoading" hidden><div><b id="spProgress"></b><button id="spStop" class="secondary">Cancel</button></div></div>`;
    document.body.append(root);
    canvas=$("View");view=CadView.create(canvas,$("Overlay"));cam=view.cam;
    $("Engine").textContent=(view.gpu?"WebGL 2":"Software")+" · Local";
    $("Cancel").onclick=()=>{$("Dialog").close();setupArch=p.arch;draw()};$("Stop").onclick=()=>request?.();
    for(const [id,t] of Object.entries({undo:"Undo (Ctrl+Z)",redo:"Redo (Ctrl+Y)",help:"Help and data credits",fit:"Fit (F)",isolate:"Isolate splint (I)",shade:"Switch material",section:"Cut section",ruler:"Measure two points"})){
      const b=find(id);b.title=t;b.setAttribute("aria-label",t);
    }
    events();
  }
  const find=k=>root.querySelector('[data-sp="'+k+'"]');
  function keep(q){
    undo.push(q);if(undo.length>24)undo.shift();
    let total=0;const seen=new Set();
    for(let i=undo.length-1;i>=0;i--){
      const a=undo[i];
      for(const m of [a.raw,a.other,a.scan,a.opposing,a.result,a.result?.mesh,{v:a.base}]){
        if(!m||seen.has(m))continue;
        seen.add(m);
        for(const v of Object.values(m))if(ArrayBuffer.isView(v)&&!seen.has(v.buffer)){
          seen.add(v.buffer);total+=v.buffer.byteLength;
        }
      }
      if(total>300*1024*1024&&i<undo.length-1){undo.splice(0,i+1);break}
    }
    redo=[];
  }
  function commit(q){
    if(q===p)return;
    clearComparisons();
    locate=false;keep(p);p=q;quality=audit=analysis=movedJaw=null;clip=null;ruler=[];isolate=false;feature=null;
  }
  function history(back){
    if(draft){if(back)draft.pop();lastClick=null;draw();return}
    const list=back?undo:redo;if(!list.length)return;
    clearComparisons();
    const before=p,cameraState={...cam},prior=sceneView,k=tool,visibility={...layers},solo=isolate;
    const jaw=motion,route=analysis?.route,wasAll=analysis?.allPaths,mapMode=analysis?.mode;
    (back?redo:undo).push(p);p=list.pop();setupArch=p.arch;quality=audit=repairStats=null;
    const stay=before.scan===p.scan&&((stage===2&&k==="edit")||(stage>=3&&before.result&&p.result));
    go(!p.result&&stage>2?p.outline.length?3:2:stage);
    if(stay){
      if(stage===3&&["lift","relief"].includes(mapMode)){
        tool=reliefOn(k)?k:"orbit";analysis=R.map(p.result,mapMode);
      }
      if(stage===4&&brushNames[k]){tool=k;refreshSculpt(mapMode)}
      if(stage===5&&p.opposing&&before.other===p.other){if(wasAll)mapAll();else{changePose(jaw);if(route)sweep()}}
      layers=visibility;isolate=solo&&!!p.result;Object.assign(cam,cameraState);sceneView=prior;draw();
    }
    note(back?"Previous version restored.":"Edit reapplied.");
  }
  function use(q,clean=true){
    clearComparisons();
    p=q;saved=clean?p:null;setupArch=p.arch;
    undo=[];redo=[];draft=null;quality=audit=repairStats=null;motion=transient();
    go(p.result?3:p.outline.length?2:0);
  }
  function demo(arch,blank=false){
    const pair=CadSamples.studyPair(arch);
    use(S.create(pair.raw,{...pair,arch,demo:true,title:arch==="upper"?"Upper arch study":"Lower arch study"}));
    if(!blank)generate(true,true);
  }
  function generate(auto=false,clean=false){
    if(draft)return note("Finish or cancel the manual border first.",true);
    const generateNow=()=>task(auto?"Tracing the arch and building a shell…":"Building splint geometry…",async()=>{
      const opts=S.settings(p.options);
      if(!auto&&!p.outline.length)throw Error("Trace a border or choose Auto border first.");
      const {result,line}=await compute("build",auto?null:p.outline,opts);
      const q={...p,options:opts,outline:line,result,base:result.mesh.vertices,edited:false};
      if(clean)use(q);else{commit(q);go(3)}
      if(!clean)note("Shell built. Inspect the border and fitting side.");
    });
    rebuild(generateNow);
  }
  function fit(name="oblique"){
    if(!p)return;
    const model=p.result&&(isolate||stage>=3)?p.result.mesh:p.scan;
    view.fit(model,1.24);
    cam.zoom=clamp(canvas.clientHeight/Math.max(1,canvas.clientWidth)*1.09,.94,1.04);
    camera(name);
  }
  function camera(name){
    const [yaw,tilt]=cameras[name]||cameras.oblique;
    Object.assign(cam,{yaw,tilt});sceneView=name;
    for(const b of $("Views").querySelectorAll("button"))b.classList.toggle("active",b.dataset.sp==="view-"+name);
    view.update();
  }
  function go(i){
    if(!p)return;
    proposal=spot=null;
    if(i>=4&&!p.result){note("Build a splint before sculpting or checking contacts.",true);i=p.outline.length?3:2}
    if(draft&&draft.length&&i!==2){note("Finish or cancel the open trace first.",true);return}
    locate=false;stage=i;tool=i===2?"edit":i===4?"add":"orbit";drag=draft=lastClick=clip=feature=analysis=movedJaw=null;
    motion=transient();selected=-1;isolate=false;ruler=[];
    layers={working:i<3?100:i===4?20:72,opposing:i===0&&p.other?20:0,design:p.result&&i>=3?100:0};
    comparison=null;
    reviewTab="summary";frameIndex=-1;
    if(i===1)attempt(()=>{analysis=U.map(p.scan,threshold)});
    if(i===5&&p.opposing)attempt(()=>{movedJaw=S.pose(p);analysis=CadSplintCross.checkMap(p,motion,S.pose,T.bite(p.result,movedJaw))});
    if(i===6&&quality)analysis=quality.wall;
    fit([2,5].includes(stage)?"top":"oblique");
    draw();$("Inspector").scrollTop=0;
  }
  function chooseTool(k){
    locate=false;tool=k;drag=feature=null;ruler=[];clip=null;
    $("Brush").hidden=true;
    if(brushNames[k]){
      isolate=reliefOn(k);layers.design=100;layers.opposing=0;
      if(reliefOn(k)){
        analysis=R.map(p.result,"relief");
        if(cam.tilt>=0)fit("base");
      }else{
        if(maskOn(k))analysis=null;
        if(cam.tilt<0)fit("top");
      }
    }
    if(k==="edit"){layers.working=100;isolate=false;layers.design=0}
    draw();
  }
  function layerRows(){
    const list=[["design","Splint","#68dfee",p.result],["working",p.arch==="upper"?"Upper scan":"Lower scan","#f0dfc8",p.scan],
      ["opposing","Opposing arch","#9caef5",p.other]];
    $("Layers").innerHTML=list.filter(a=>a[3]).map(([id,text,color])=>{
      const v=isolate?(id==="design"?100:0):layers[id];
      return '<div class="spLayer"><button data-sp="eye-'+id+'" aria-pressed="'+!!v+'" title="Toggle '+text+'">'+ctx.icon(v?"eye":"off")+
        '<i style="background:'+color+'"></i>'+text+'</button><span>'+v+'%</span><input aria-label="'+text+' opacity" data-opacity="'+id+'" type="range" min="0" max="100" value="'+v+'" style="--fill:'+v+'%"></div>';
    }).join("");
  }
  function routeTable(path){
    if(!path)return "";
    const names={reference:"Rest",left:"Left",right:"Right",front:"Front"};
    const tone=row=>!row.count||row.surface.overlapFaces?"bad":row.surface.belowFaces?"warn":"";
    const body=path.rows.map(row=>'<button data-sp="route-'+row.id+'" class="'+tone(row)+'" title="Show lowest measured gap on this path" '+(row.surface.focus?"":"disabled")+'><span>'+names[row.id]+'</span><b>'+mm(row.surface.min)+'</b><span>'+row.surface.overlapFaces+'</span><span>'+pct(row.complete)+'</span></button>').join("");
    return '<div class="spRoute"><div><span>Path</span><span>Min gap</span><span>Overlap</span><span>Data</span></div>'+body+'</div>'+
      hint("Select a row to focus. Overlap counts triangle checks. Data shows the share of sites sampled in every pose on each "+path.excursion+" mm path.");
  }
  function mapAll(){
    if(!p.opposing)throw Error("Add an aligned opposing arch first.");
    const data=S.paths(p);
    analysis={...data.envelope,allPaths:true,witness:data.witness,surfaceMin:data.surfaceMin};motion=transient();movedJaw=S.pose(p);
    isolate=false;layers.design=100;layers.opposing=0;clip=null;ruler=[];tool="orbit";locate=false;
    fit("top");draw();
  }
  function inspectRoute(key){
    const row=S.paths(p).rows.find(x=>x.id===key);
    if(!row?.surface.focus)return note("Missing measurements for this path.",true);
    motion={...transient(),...row.motion};movedJaw=S.pose(p,motion);
    analysis=key==="reference"?T.bite(p.result,movedJaw):S.sweep(p,motion);
    analysis.routeName=key;analysis.witness=row.surface.focus;analysis.surfaceMin=row.surface.min;clip=null;locate=false;layers.design=100;layers.opposing=0;
    isolate=false;tool="orbit";fit("top");cam.center=row.surface.focus.slice();cam.zoom=2.2;draw();
  }
  function refreshSculpt(mode){
    if(stage!==4||!p.result||!mode)return;
    try{analysis=mode==="gap"?T.bite(p.result,S.pose(p)):T.wall(p.result)}
    catch(e){analysis=null;fail(e)}
  }
  function legendReading(){
    const a=analysis;
    if(a.mode==="cut")return mm(a.max)+" maximum cut";
    if(a.mode==="survey")return precise(a.blocked)+" above cutoff";
    if(a.allPaths)return mm(a.surfaceMin)+" min · "+pct(a.coverage)+" any pose";
    if(["lift","relief","rescan"].includes(a.mode))return mm(a.max)+" max · "+pct(a.coverage)+" sampled";
    return mm(a.surfaceMin??a.min)+" min · "+pct(a.coverage)+" sampled";
  }
  function legend(){
    const a=analysis,mode=a.mode;
    if(mode==="cut")return '<strong>Proposed cut</strong><div class="spRamp"></div><div><span>'+mm(a.max)+'</span><span>0 mm</span></div><div id="spReading">'+legendReading()+'</div>';
    if(mode==="survey"){
      return '<strong>Undercut · axial shadow</strong>'+
        '<div class="spBand"><i></i>Up to '+mm(threshold)+'</div>'+
        '<div class="spBand"><i></i>Above '+mm(threshold)+'</div>'+
        '<div class="spBand"><i></i>Above '+mm(threshold*2)+'</div>'+
        '<div class="spUnknown">Gray · no sample</div><div id="spReading">'+legendReading()+'</div>';
    }
    const scales={fit:["Distance to scan","≥ 0.5","0"],wall:["Wall thickness","0","2+"],
      rescan:["CAD → rescan","≥ "+(a.tolerance*2).toFixed(2),"0"],
      relief:["Painted relief","≥ 0.5","0"],lift:["Automatic block-out","≥ 1.0","0"]};
    const [title,lo,hi]=scales[mode]||[a.importTitle||(a.allPaths?"All paths · minimum":a.routeName?a.routeName+" · path":a.route?"Minimum over path":"Bite gap"),"−0.2","1+"];
    return '<strong>'+title+'</strong><div class="spRamp"></div><div><span>'+lo+' mm</span><span>'+hi+' mm</span></div>'+
      '<div id="spReading">'+legendReading()+'</div>'+
      (mode==="gap"?'<div class="spUnknown">Gray · no opposing sample</div>':
       (mode==="lift"||mode==="relief")?'<div class="spUnknown">Gray · estimated site</div>':"");
  }
  function shownResult(){
    return proposal?.next&&viewMode!=="before"?proposal.next.result:p.result;
  }
  function scene(){
    const list=[];
    const locks=p.result?.mask&&((stage===4&&!analysis)||reliefOn(tool))?p.result.mask:null;
    function push(role,mesh,opacity,map){
      if(!mesh||!opacity)return;
      list.push({role,mesh,opacity:opacity/100,map,ivory,splint:true,mask:role==="design"?locks:null});
    }
    push("design",shownResult()?.mesh,isolate?100:layers.design,analysis?.mode==="survey"?null:analysis);
    if(!isolate){
      push("working",p.scan,layers.working,analysis?.mode==="survey"?analysis:null);
      if(layers.opposing&&p.opposing&&p.checks.opening&&!movedJaw)movedJaw=S.pose(p);
      push("opposing",movedJaw||p.opposing,layers.opposing);
    }
    const border=stage===2?(drag?.proposed||draft||p.outline):null;
    const colors={design:"#5ce7ee",working:"#ffe3ae",opposing:"#aaabff"};
    const sections=clip?list.map(l=>({lines:CadAnalysis.section(l.mesh,clip.axis,clip.value),color:colors[l.role],role:l.role})):[];
    $("Profile").hidden=!clip;
    CadSplintProfile.render($("Profile"),sections,clip,p.result?.mesh);
    const highlights=[];
    if(p.result&&(isolate||layers.design)&&!clip){
      const r=shownResult(),v=r.mesh.vertices;
      const mark=(k,color,radius)=>highlights.push({point:[v[k],v[k+1],v[k+2]],color,radius});
      if(spot&&reviewTab==="issues"){
        const stride=Math.max(1,Math.ceil(spot.indices.length/90));
        for(let i=0;i<spot.indices.length;i+=stride)mark(3*spot.indices[i],"#ffca73",2.4);
        highlights.push({point:spot.witness,color:"#fff5c4",radius:9});
      }else if(locate){
        for(let j=0;j<r.support.length&&highlights.length<1024;j++)if(!r.support[j])mark(6*j+3,"#ffae51",4);
      }else if(analysis?.witness&&analysis.mode!=="survey"){highlights.push({point:analysis.witness,color:"#fff1a7",radius:7})}
      else if(analysis?.count&&analysis.mode!=="survey"){
        const high=["fit","lift","relief"].includes(analysis.mode);
        const j=analysis.values.indexOf(high?analysis.max:analysis.min);
        if(j>=0&&(!high||analysis.max>0))mark(3*j,"#fff1a7",7);
      }
    }
    view.update({layers:list,clip,sections,border,hot:selected,closed:!draft,ruler,highlights,
      donor:feature?T.footprint(feature,pad):null});
    $("Legend").hidden=!analysis&&!locks;
    $("Legend").innerHTML=(analysis?legend():"")+(locks?'<div class="spLock">Protected · '+R.summary(p.result).protectedCount+' sites</div>':"");
  }
  function draw(){
    if(!p)return;
    $("CompareLabel").hidden=!proposal?.next;
    if(proposal?.next)$("CompareLabel").textContent=({before:"Original • minimum gap",after:"Preview • minimum gap",cut:"Preview • removed material"})[viewMode];
    window.oyudentDirty=dirty()||ctx.restorationDirty()||!!draft?.length;
    document.title="Oyudent CAD · Splint · "+p.title.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g," ");
    $("Title").textContent=p.title+(dirty()?" •":"");$("Title").title=p.title;
    $("Study").textContent=p.demo?"Teaching scan":"Local case";
    find("undo").disabled=!!proposal||!undo.length&&!draft?.length;find("redo").disabled=!!proposal||!redo.length||!!draft;
    find("export").disabled=!p.result||!!draft||!!proposal;find("save").disabled=!!draft||!!proposal;
    for(const k of ["isolate","shade","section"])find(k).disabled=!p.result||!!draft;
    for(const [id,active] of [["isolate",isolate],["shade",ivory],["section",clip],["ruler",tool==="measure"]])find(id).classList.toggle("active",!!active);
    const done=[!!p.scan,!!p.outline.length,!!p.outline.length,!!p.result,p.edited,!!quality?.bite?.count,!!audit];
    $("Steps").innerHTML=stages.map((title,i)=>'<button data-sp="stage-'+i+'" class="'+(i===stage?"current":done[i]?"ready":"")+'"'+
      (i===stage?' aria-current="step"':'')+'><b>'+((i!==stage&&done[i])?ctx.icon("check"):String(i+1).padStart(2,"0"))+'</b>'+title+(i===stage?ctx.icon("arrow"):"")+'</button>').join("");
    layerRows();
    $("HeadStep").innerHTML='<div>'+String(stage+1).padStart(2,"0")+' / 07</div><h2>'+stages[stage]+'</h2><p>'+sub[stage]+'</p>';
    if(proposal)$("HeadStep").innerHTML='<div>SIMULATION &nbsp; / &nbsp; 13 POSES</div><h2>Auto refine</h2><p>Review the proposal before applying.</p>';
    const pos=$("Inspector").scrollTop;
    $("Inspector").innerHTML=controls();$("Inspector").scrollTop=pos;
    if($("Name"))$("Name").value=p.title;
    const next=stage===6?"Export STL":stage===2&&!p.outline.length?"Auto border":stage===3&&!p.outline.length?"Auto design":(stage===2||stage===3)&&!p.result?"Build shell":"Next · "+stages[stage+1];
    $("Next").innerHTML=button("back","", "undo","secondary",stage===0)+button("next",next,stage===6?"export":"arrow","primary",!!draft);
    find("back").title="Previous step";
    if(proposal)$("Next").innerHTML=button("dismissPreview",proposal.next?"Discard":"Back","","secondary")+(proposal.next?button("applyPreview","Apply changes","check","primary"):"");
    $("Views").innerHTML=Object.entries({oblique:"3D",top:"Top",front:"Front",left:"Left",right:"Right",base:"Inside"}).map(([k,label])=>button("view-"+k,label,"",sceneView===k?"active":"")).join("");
    const tools=[["orbit","Orbit","orbit"],["pan","Pan","pan"]];
    if(stage===2)tools.push(["edit","Edit border","pen"]);
    if(stage===4)tools.push(["add","Add","add"],["remove","Remove","remove"],["smooth","Smooth","smooth"]);
    else if(!draft)tools.push(["measure","Measure","measure"]);
    $("Tools").innerHTML=tools.map(([k,label,icon])=>button("tool-"+k,label,icon,tool===k?"active":"",!!draft)).join("");
    canvas.style.cursor=tool==="orbit"?"grab":tool==="pan"?"move":"crosshair";$("Brush").hidden=true;
    $("Info").textContent=(p.arch==="upper"?"Upper":"Lower")+" · "+p.axis+" · "+((p.result||{mesh:p.scan}).mesh.triangles.length/3).toLocaleString()+" faces";
    $("How").textContent=draft?"Double-click to close · Backspace removes last point":tool==="measure"?"Pick two points":
      brushOn()?brushNames[tool]+" · [ ] radius · Right-drag to orbit":"Drag to rotate · Shift-drag to pan · Scroll to zoom";
    scene();
  }
  const practice=()=>p.demo?hint("Illustrative study bite. No patient-specific registration."):"";
  const moveSpecs={
    vertical:["Vertical shift",-5,8,.001,0,"mm"],angle:["Hinge opening",0,12,.25,0,"°"],
    side:["Lateral",-8,8,.1,0,"mm"],forward:["Shift along Y",-8,8,.1,0,"mm"]
  };
  function axisPanel(){
    const on=analysis?.mode==="survey",data=comparison;
    const rows=data?.rows||[];
    const table=rows.map((row,i)=>
      '<button data-sp="candidate-'+i+'" class="'+(row.score===data.best.score?"best":"")+'" '+(!i||!row.count?"disabled":"")+'>'+
      '<span>'+row.tilt.join("° / ")+'°</span><b>'+precise(row.blocked)+'</b><span>'+precise(row.coverage)+'</span></button>').join("");
    return block("Undercut survey",
      range("threshold",["Shadow cutoff",.01,2,.01,.1,"mm"],threshold)+
      (on?'<div class="spSummary">'+label("Above cutoff",precise(analysis.blocked))+label("Over "+mm(2*threshold),precise(analysis.deep))+
        label("Sampled",precise(analysis.coverage))+'</div>':"")+
      group(button("survey",on?"Hide map":"Show map","inspect")+button("shadowSide","Side view","focus"))+
      hint("Rotate to see the hidden sides. Depth is measured along the insertion axis. It cannot predict retention."))+
      block("Compare directions",range("interval",["Tilt interval",1,15,1,3,"°"],interval)+
        button("compare",data?"Compare again":"Compare nearby tilts","magic","secondary wide")+
        (data?'<div class="spMatrix"><div><span>X / Y</span><span>Shadow</span><span>Sampled</span></div>'+table+'</div>'+
          hint("First row is current. Teal marks the lowest share of hidden plus unsampled vertices. Click a row to change both arches."):"")+
        hint("This comparison includes gingiva and model bases. Check the path visually."));
  }
  function trialTable(){
    if(!trials)return "";
    const val=n=>Number.isFinite(n)?n.toFixed(2):"—";
    const rows=trials.map(({data:a,error,slope},i)=>{
      if(error)return '<div><span>'+slope.toFixed(1)+'</span><span style="grid-column:span 3">Cannot transfer edits</span></div>';
      return '<button data-sp="trial-'+i+'" '+(!i?"disabled":"")+'><span>'+a.slope.toFixed(1)+'</span><span>'+
        val(a.rim)+'</span><span class="'+(a.wall<p.checks.minWall?"spBad":"")+'">'+val(a.wall)+'</span><span class="'+
        (Number.isFinite(a.gap)&&a.gap<p.checks.target?"spBad":"")+'">'+val(a.gap)+'</span></button>';
    });
    return '<div class="spZones spTrials"><div><span>Slope</span><span>Rim</span><span>Wall</span><span>Bite</span></div>'+rows.join("")+'</div>'+
      hint("First row is current. Select a trial to review rim P95, minimum wall and minimum bite gap in mm at rest. Trial shells carry local edits.");
  }
  function compareSlopes(){
    task("Comparing block-out on the current border…",async()=>{
      const current=p.options.blockSlope,opposing=S.pose(p);
      const slopes=[current,...[current*.6,current*1.5,G.defaults.blockSlope,2,5.5].map(s=>clamp(Math.round(s*10)/10,.5,8))];
      const rows=[{slope:current,project:p,data:CadSplintFit.trial(p,opposing)}];
      for(const slope of [...new Set(slopes)].slice(1,3)){
        try{
          const options={...p.options,blockSlope:slope};
          const {result}=await compute("build",p.outline,options);
          const trial=R.rebase(p,{...p,options,result,base:result.mesh.vertices,edited:false});
          rows.push({slope,project:trial,data:CadSplintFit.trial(trial,opposing)});
        }catch(e){if(e.name==="AbortError")throw e;rows.push({slope,error:e.message})}
      }
      trials=rows;draw();
      root.querySelector(".spTrials")?.scrollIntoView({block:"center"});
      const failed=rows.find(row=>row.error);if(failed)note(failed.error,true);
    });
  }
  function acceptTrial(i){
    const {data:a,project}=trials[i],before=trials[0].data;
    const diff=(k,format=mm)=>format(before[k])+" → "+format(a[k]);
    const stats="Mean block-out   "+diff("lift")+"\nRim P95   "+diff("rim")+"\nFit sites above 0.50 mm   "+diff("above",String)+
      "\nMinimum wall   "+diff("wall")+(p.other?"\nBite gap at rest   "+diff("gap")+"\nSampled   "+diff("sampled",precise):"\nNo opposing scan.")+
      "\n\nKeeps the border, painted relief, locks and relative sculpt edits. Recheck the walls, fit and movement before export.";
    confirmAction("Change slope to "+a.slope.toFixed(1)+" mm/mm?",stats,"Apply trial",()=>{
      commit(project);showMap("lift");note("Trial applied. Undo restores the previous shell.");
    });
  }
  function blockPanel(r){
    const active=analysis?.mode,local=r&&R.summary(r);
    return block("Block-out & relief",range("blockSlope",G.params.blockSlope,p.options.blockSlope)+
      hint("Lower slope spreads the block-out farther. Use Compare to keep edits. The slider rebuilds the shell.")+
      (r?button("trials","Compare block-out","inspect","secondary wide")+trialTable()+
        group(button("lift","Lift map","inspect",active==="lift"?"active":"")+button("relief","Relief map","",active==="relief"?"active":""))+
        (active==="lift"?label("Mean / peak lift",mm(r.metrics.meanLift)+" / "+mm(r.metrics.maxLift))+
          hint("Lift above the sampled scan includes cusp protection. Excludes axial clearance and manual relief."):"")+
        group(button("tool-relieve","Add relief","add",tool==="relieve"?"active":"")+button("tool-eraseRelief","Erase","remove",tool==="eraseRelief"?"active":"")+
          button("clearRelief","Clear","","",!local.count))+
        (reliefOn(tool)?range("reliefRadius",["Radius",.5,12,.25,2.5,"mm"],reliefRadius)+
          range("reliefAmount",["Per dab",.01,1,.01,.1,"mm"],reliefAmount)+
          button("tool-orbit","Finish relief","check","secondary wide"):"")+
        (local.count?label("Painted sites",local.count)+label("Peak relief",mm(local.max)):"")+
        hint("Brush the inside to lift both surfaces, up to 1.50 mm. Rim, estimates and locks stay fixed. Recheck bite and walls."):""));
  }
  function regionPanel(){
    const z=quality.regions;
    const area=n=>Number.isFinite(n)?n>0&&n<.01?"<0.01":n.toFixed(2):"—";
    const table=(mode,title)=>block(title,
      '<div class="spZones"><div><span>Zone</span><span>Data</span><span>Overlap</span><span>Near</span></div>'+
      [...z.rows,z.overall].map((row,i)=>{
        const a=row[mode],sampled=a?.measured>0;
        return '<button data-sp="zone-'+mode+'-'+i+'" '+(row.focus?"":"disabled")+'><span>'+row.label+'</span><span>'+
          pct(mode==="motion"?a?.complete:a?.coverage)+'</span><span class="'+(a?.overlap?"spBad":"")+'">'+
          (sampled?area(a.overlap):"—")+'</span><span>'+(sampled?area(a.near):"—")+'</span></button>';
      }).join("")+'</div>');
    return (z.overall.reference?table("reference","Reference · mm²")+table("motion","Simulated paths · mm²")+
      block("Reading the areas",hint("Data shows area sampled at rest or in all 13 poses. Path areas use the smallest available gap per site. Near spans 0 to "+mm(z.target)+".")):"")+
      block("Walls & seat · mm²",z.rows.map(row=>label(row.label+" thin / fit > 0.50",area(row.thin)+" / "+area(row.largeFit))).join("")+
        group(button("wall","Wall map")+button("fitMap","Fit map"))+
        hint("Each zone covers one third of the X range. Areas are projected estimates. No tooth labels or force are inferred."));
  }
  function motionPanel(){
    const data=record?.map,row=data?.rows[frameIndex];
    return block("Imported jaw positions",
      button("loadMotion",data?"Replace motion CSV":"Load motion CSV","folder","secondary wide",!p.other)+
      (!p.other?hint("Add a registered opposing scan first.",true):"")+
      (data?'<div class="spSummary">'+label("Frames",data.rows.length)+label("Minimum gap",mm(data.surfaceMin))+
        label("All frames sampled",precise(data.complete))+label("Overlap checks",data.overlapFaces)+'</div>'+
        group(button("motionMap","All frames","",!row?"active":"")+button("motionWorst","Worst frame","",row&&frameIndex===data.worstIndex?"active":"",data.worstIndex<0))+
        (data.rows.length>1?range("frame",["Frame",1,data.rows.length,1,1,""],frameIndex+1||1):"")+
        (row?label("Time",row.timeMs+" ms")+label("Frame minimum",mm(row.surfaceMin))+label("Sampled",precise(row.coverage))+
          label("Overlap checks",row.overlapFaces)+button("showBite",layers.opposing?"Hide arch":"Show arch","","secondary wide"):"")+
        (data.complete<1?hint("Incomplete coverage. Gray indicates no measured gap in the displayed view.",true):"")+
        hint("Each frame checks projected triangles. Repeated overlaps can count the same face more than once.")+
        group(button("report","Save review JSON","save")+button("removeMotion","Remove")):"")+
      button("motionHelp","CSV format","","wide")+
      hint("Use up to 64 registered, absolute opposing-arch transforms. Each includes the opening. These checks are independent of simulated movement and do not cut the shell.")+
      hint("Session only. Save review JSON before editing the design or leaving this case."));
  }
  function rescanPanel(){
    const s=rescan?.summary;
    const value=d=>Number.isFinite(d)?d.toFixed(3):"—";
    return block("Manufactured splint",
      hint("Load the full splint rescan aligned to the original scan coordinates in mm. Registration is external.")+
      range("tolerance",["Deviation limit",.01,5,.01,.1,"mm"],tolerance)+
      button("loadRescan",s?"Replace rescan":"Load aligned rescan","folder","secondary wide")+
      (s?'<div class="spZones spDeviation"><div><span>mm</span><span>RMS</span><span>P95</span><span>Over</span></div>'+
        [["forward","CAD → scan"],["reverse","Scan → CAD"],["inner","Fitting"],["outer","Outer"],["rim","Rim"]].map(([id,name])=>{
          const a=s[id];return '<div><span>'+name+'</span><span>'+value(a.rms)+'</span><span>'+value(a.p95)+'</span><span>'+pct(a.fraction)+'</span></div>';
        }).join("")+'</div>'+label("CAD → scan max",mm(rescan.max))+
        group(button("rescanInside","Inside")+button("rescanTop","Outside")+button("focusRescan","Peak","focus"))+
        s.warnings.map(t=>hint(t,true)).join("")+hint("Over shows the share of measured vertices above "+mm(s.tolerance)+". Distances are unsigned. Missing surfaces and alignment errors can inflate them.")+
        group(button("report","Save review JSON","save")+button("removeRescan","Remove")):"")+
      hint("Up to 500,000 faces and vertices each. Session only. Save review JSON before editing. This comparison does not establish clinical fit."));
  }
  function refineEntry(){
    if(!p.opposing)return "";
    return '<div class="spBlock spRefine"><h3>Auto refine</h3>'+
      label("Gap target",mm(p.checks.target))+label("Wall floor",mm(p.checks.minWall))+label("Max total cut per site",mm(p.checks.limit))+
      button("previewRefine","Preview adjustments","magic","primary wide")+
      hint("Compare 13 simulated poses. Protects the rim, locked points and sites with incomplete data. Adjust limits in Occlusion.")+'</div>';
  }
  function reviewProposal(){
    const {next,summary:s}=proposal,a=s.before,b=s.after;
    const row=(name,key,format=String)=>'<div><span>'+name+'</span><span>'+format(a[key])+'</span><b>'+format(b[key])+'</b></div>';
    const n=x=>x.toLocaleString("en-US");
    return block("Simulated clearance",
      (next?tiles({before:"Before",after:"After",cut:"Cuts"},viewMode,"compare-"):"")+
      (a?'<div class="spDelta"><div><span>Measure</span><span>Before</span><b>After</b></div>'+
        row("Min gap","surfaceMin",mm)+row("Below target¹","belowFaces",n)+row("Overlaps¹","overlapFaces",n)+
        row("Min wall","minWall",mm)+row("Thin points","thin",n)+row("Full data","complete",precise)+'</div>'+
        hint("¹ Triangle checks across poses. A face can occur more than once."):"")+
      (next?button("focusMin",viewMode==="cut"?"Largest cut":"Smallest gap","focus","secondary wide",!analysis?.witness):"")+
      hint(s.reason,!!b?.belowFaces||!!b?.thin)+practice())+
      block("Adjustments",label("Accepted passes",s.passes)+label("Changed points",n(s.changed))+
        label("Largest cut",mm(s.maxCut))+label("Cut limit",mm(p.checks.limit))+
        (b?label("Incomplete sites",n(b.incomplete))+label("No measurements",n(b.unmeasured))+
          label("Fixed rim conflicts",n(b.rimConflicts))+label("Protected conflicts",n(b.protectedConflicts)):"")+
        hint("Only the outer shell can change. Applying adds one undo step. Imported jaw recordings and rescan comparisons require a new check after editing."));
  }
  function beginPreview(){
    if(!p.opposing||!p.result)return note("Build a shell and load the registered opposing arch first.",true);
    if(stage!==5)go(5);
    const source=p;
    return task("Comparing simulated contacts and wall thickness across 13 poses.",async()=>{
      const answer=await compute("refine",null,{project:source});
      if(p!==source||stage!==5)throw Error("The active shell changed. Run the preview again.");
      const result=inspector.prepare(p,answer);
      motion=transient();movedJaw=null;clip=feature=null;tool="orbit";ruler=[];locate=false;
      layers={working:0,opposing:0,design:100};isolate=false;
      proposal=result;viewMode=result.next?"after":"before";
      analysis=result.afterMap||null;
      fit("top");draw();$("Inspector").scrollTop=0;
    });
  }
  function previewAction(id){
    if(id==="dismissPreview"){go(5);return}
    if(id==="applyPreview"){
      const q=inspector.accept(p,proposal),summary=proposal.summary,after=proposal.afterMap;
      revisions.set(q,summary);
      commit(q);analysis=after;isolate=true;layers.design=100;draw();$("Inspector").scrollTop=0;
      note("Adjustment applied. Undo restores the entire original shell. Recheck the remaining warnings.");return;
    }
    if(proposal.next&&["compare-before","compare-after","compare-cut"].includes(id)){
      viewMode=id.slice(8);analysis=proposal[viewMode+"Map"];ruler=[];draw();return;
    }
    note("Finish the preview before changing the design or saving.",true);
  }
  function issueMap(){
    const m=quality.motion;
    return spotKind==="gap"&&m?{...m.envelope,allPaths:true,witness:m.witness,surfaceMin:m.surfaceMin}:quality.wall;
  }
  function issuesPanel(){
    const a=inspector.areas(p,quality),items=a[spotKind],area=x=>x.toFixed(2)+" mm²";
    const paths=spotKind==="gap";
    const list=items.patches.map((x,i)=>
      '<button class="spIssue'+(x===spot?" current":"")+'" data-sp="issue-'+i+'" aria-pressed="'+(x===spot)+'"><b>'+String(i+1).padStart(2,"0")+'</b><span>'+
      '<strong>'+mm(x.min)+' minimum</strong><small>'+area(x.area)+' · '+x.fixed+' fixed</small></span><span>−'+x.shortfall.toFixed(2)+'</span></button>').join("");
    return block("Locate areas",tiles(a.gap?{wall:"Thin walls",gap:"Gap shortfalls"}:{wall:"Thin walls"},spotKind,"areas-")+
      label("Selected limit",mm(items.threshold))+label("Connected areas",items.total)+label("Below limit",area(items.belowArea))+
      label("Unmeasured",area(items.unmeasured))+(paths?label("Partial coverage",area(items.partial)):"")+
      (items.error?hint(items.error,true):!list?hint("No measured vertices fall below this limit. Check between-vertex contacts and coverage."):"")+
      (paths&&Number.isFinite(quality.motion.surfaceMin)&&quality.motion.surfaceMin<items.threshold-1e-5?
        button("focusSurface","Inspect minimum between faces","focus","secondary wide",!quality.motion.witness):"")+
      list+hint("Ordered by largest shortfall in mm. Select an area to center the model. Areas estimate the projected footprint of sampled vertices."+
        (items.total>10?" Showing the first ten.":"")+(paths?" Uses the minimum available gap over simulated positions. A triangle can overlap between measured vertices.":"")))+
      (spot?block("Selected area",label("Samples",spot.count)+label("Fixed rim",spot.rim)+label("Protected",spot.locked)+
        label("Shortfall",mm(spot.shortfall))+button("fit","Show whole shell","focus","secondary wide")):"")+
      (paths?refineEntry():"");
  }
  function controls(){
    if(proposal)return reviewProposal();
    const r=p.result,m=r?.metrics,o=p.options,c=p.checks,has=!!p.outline.length;
    const checked=(k)=>range(k,S.limits[k],c[k]);
    let html="";
    if(stage===0){
      html=block("Working arch",'<label class="field">Case ID<input type="text" id="spName" maxlength="64"></label>'+
        tiles({upper:"Upper",lower:"Lower"},setupArch,"arch-")+
        button("scan","Import working scan","folder","secondary wide")+hint("Select the arch before importing. Use de-identified STL, PLY or OBJ files in mm.")+
        label("Current arch",p.arch==="upper"?"Upper":"Lower")+label("Triangles",(p.raw.triangles.length/3).toLocaleString())+
        button("repair","Inspect & repair","magic","secondary wide")+button("auto","Auto design splint","magic","primary wide")+(repairStats?hint(repairStats):""))+
        block("Opposing arch",button("opposing",p.other?"Replace opposing scan":"Add opposing scan","folder","secondary wide")+
          (p.other?button("noOpp","Remove opposite","","wide"):"")+hint("The scans must already share bite coordinates. Check the alignment visually.")+practice())+
        block("Practice from scans",group(button("freshUpper","Upper scans")+button("freshLower","Lower scans"))+
          hint("Start with both study arches. The bite is illustrative. No border or shell is loaded.")+
          group(button("demoUpper","Upper example")+button("demoLower","Lower example")));
    }
    if(stage===1){
      html=block("Path of insertion",select("axis","Occlusal direction",Object.fromEntries(CadProject.axes.map(k=>[k,k])),p.axis)+
        range("tiltX",["Tilt X",-70,70,1,0,"°"],p.tilt[0])+range("tiltY",["Tilt Y",-70,70,1,0,"°"],p.tilt[1])+
        button("fromView","Set axis from view","focus","secondary wide")+button("resetTilt","Reset tilt","","wide")+
        hint("Orient the chewing surfaces toward you. An axis change clears the old trim line and shell.",has))+
        axisPanel();
    }
    if(stage===2){
      html=block("Trim line",label("Points",String((draft||p.outline).length))+
        (draft?button("closeBorder","Close border","check","primary wide",draft.length<6)+
         group(button("pop","Undo point","","",!draft.length)+button("cancelTrace","Cancel"))+
         hint("Place at least six points around both sides of the arch. Double-click the last point to close."):
         button("suggest","Auto border","magic","secondary wide")+
         group(button("trace","Draw new","pen")+button("tool-edit","Edit","",tool==="edit"?"active":"",!has))+
         hint("Drag a point to move it. Click a segment to insert a point. Select a point and press Delete to remove it.")))+
        (has&&!draft?block("Refine border",group(button("deletePoint","Remove point","","",selected<0)+button("smoothBorder","Smooth"))+
          range("pull",["Drag radius",0,20,.5,6,"mm"],pullRadius)+hint("Drag across neighboring points or set zero to move one point.")+
          range("stepSize",["Offset step",.1,1.5,.1,.3,"mm"],stepSize)+group(button("shrink","Contract")+button("expand","Expand"))+
          hint("Offsets change the entire perimeter in the occlusal plane. Check coverage on both sides.")):"");
    }
    if(stage===3){
      const active=Object.keys(S.presets).find(k=>Object.entries(S.presets[k].values).every(([name,v])=>v===o[name]));
      html=block("Occlusal surface",'<div class="spProfiles">'+Object.entries(S.presets).map(([k,v],i)=>
        '<button data-sp="shape-'+k+'" class="'+(active===k?"active":"")+'"><svg viewBox="0 0 50 24"><path d="'+
        ["M2 18Q9 -2 15 10T26 9T38 11T48 16","M2 17Q7 4 15 8T28 8T40 8L48 16","M2 17L8 6H42L48 17"][i]+'"/></svg>'+v.name+'</button>').join("")+'</div>'+
        (r?'<div class="spSummary">'+label("Scan coverage",pct(m.coverage))+label("Estimated samples",m.estimated)+
          (m.estimated?button("locate",locate?"Hide markers":"Locate estimates","focus",locate?"active wide":"secondary wide"):"")+
          (p.edited?label("Surface","Sculpted"):label("Area",m.area.toFixed(0)+" mm²"))+'</div>':button("build","Build splint","magic","primary wide"))+
        (!has?button("stage-2","Set border first","pen","secondary wide"):""))+
        (r?group(button("fitMap","Fit map","inspect",analysis?.mode==="fit"?"active":"")+button("refine","Refine to scan","magic"))+
          (analysis?.mode==="fit"?label("Rim 95th percentile",mm(analysis.rimP95))+label("Over 0.50 mm",analysis.above)+hint("Nearest scan distance from each inner vertex. Inspect red patches on the fitting side."):""):"")+
        blockPanel(r)+block("Fit & form",["thickness","gap","flatness","smooth","edgeRound","pitch"].map(k=>range(k,G.params[k],o[k])).join("")+
          hint("Thickness and clearance are axial construction settings. Use Review for measured distances.")+
          (p.edited?hint("Regenerating replaces manual surface edits.",true):""))+
        block("Inspection",group(button("inside","Fitting side")+button("wall","Wall map"))+button("stage-2","Edit border","pen","secondary wide"));
    }
    if(stage===4){
      const placing=tool==="pad"||tool==="ramp";
      const locks=R.summary(r).protectedCount;
      html=block("Surface tools",'<div class="spBrushes">'+Object.entries(sculptNames).map(([k,label])=>button("tool-"+k,label,"",tool===k?"active":"")).join("")+'</div>'+
        group(button("tool-protect","Protect","",tool==="protect"?"active":"")+button("tool-unprotect","Unlock","",tool==="unprotect"?"active":"",!locks)+button("clearMask","Clear locks","","",!locks))+
        (placing?hint("Pick the center on the splint. The rectangle previews the footprint. Adjust size and angle before placing."):
          hint(descriptions[tool]||"Paint the outside. The fitting surface and perimeter are protected.")))+
        (placing?block(tool==="ramp"?"Guidance ramp":"Contact pad",
          range("width",["Width",2,24,.5,7,"mm"],pad.width)+range("depth",["Depth",2,24,.5,6,"mm"],pad.depth)+
          range("height",["Raise",.1,4,.1,1,"mm"],pad.height)+range("anglePad",["Rotation",-180,180,1,0,"°"],pad.angle)+
          (tool==="ramp"?hint("At 0° the ramp rises along +Y. Higher existing peaks stay in place."):"")+
          button("placeFeature","Place "+(tool==="ramp"?"ramp":"pad"),"plus","primary wide",!feature)):
          block("Brush",range("radius",["Radius",.5,12,.25,2.5,"mm"],brush.radius)+
            (maskOn(tool)?label("Protected sites",locks):range("strength",["Strength",.01,1,.01,.15,"mm"],brush.strength)+
              tiles({soft:"Soft",firm:"Firm",fine:"Fine"},falloff,"falloff-"))))+
        block("Edge & wall protection",range("taper",["Blend at edge",0,3,.25,1.25,"mm"],taper)+checked("minWall")+group(button("wall","Wall","",analysis?.mode==="wall"?"active":"")+button("gap","Bite gap","",analysis?.mode==="gap"?"active":"",!p.other)+button("plain","Surface"))+
          button("resetSculpt","Reset outer edits","undo","secondary wide",!p.edited||!r.mesh.vertices.some((z,i)=>i%6===5&&z!==p.base[i])));
    }
    if(stage===5){
      html=(p.opposing?block("Movement check",(r.mask?hint(R.summary(r).protectedCount+" protected sites excluded from all reductions.",true):"")+button("allPaths","Check all paths","inspect","secondary wide")+
        (analysis?.allPaths?routeTable(S.paths(p))+button("adaptAll","Reduce across all paths","magic","primary wide",!analysis.count)+
        hint("One pass uses the lowest available gap across 13 poses. Rim and wall limits stay active."):"")):"")+
        block("Occlusal contacts",p.opposing?
          group(button("gap","Bite gap","",analysis?.mode==="gap"?"active":"")+button("showBite",layers.opposing?"Hide arch":"Show arch"))+
          (analysis?.mode==="gap"?label("Smallest gap",mm(analysis.surfaceMin??analysis.min))+label(analysis.route?"Any pose sampled":"Sampled sites",pct(analysis.coverage))+
            (analysis.route?label(analysis.allPaths?"All 13 poses":"All five poses",pct(analysis.complete)):"")+
            (analysis.belowFaces!==undefined?label("Triangle checks below target",analysis.belowFaces):label("Vertices below target",String(analysis.values.reduce((n,d)=>n+(d<c.target-1e-5?1:0),0))))+
            button("focusMin","Focus minimum","focus","secondary wide",!analysis.count):"")+
          checked("opening")+hint("Bite opening translates the opposing scan along +Z. Gray means no sample. Negative gaps indicate vertical overlap.")+practice():
          hint("Load a registered opposing scan to check the bite.",true)+button("opposing","Add opposing scan","folder","secondary wide"))+
        (p.opposing?block("Virtual movement",
          group(button("excL","Left −X")+button("excF","Front −Y")+button("excR","Right +X"))+
          Object.entries(moveSpecs).map(([k,v])=>range("pose-"+k,v,motion[k])).join("")+
          group(button("firstContact","First contact")+button("resetPose","Reset pose"))+
          button("sweep","Sweep path","inspect","secondary wide")+
          hint("First contact shifts the opposing arch until the smallest sampled gap is zero. Sweep checks five simulated positions. Leaving this step resets the pose."))+
        block("Reduce outer surface",checked("target")+checked("limit")+checked("minWall")+
          button("adapt",analysis?.allPaths?"Reduce across all paths":analysis?.route?"Reduce across sweep":"Adapt at current pose","magic","secondary wide",!!analysis?.route&&!analysis.count)+
          hint("Reduction is limited by the wall floor. Recheck contacts at the reference position.")):"");
    }
    if(stage===6&&reviewTab==="summary"){
      html=(quality?.motion?block("Bite & movement",routeTable(quality.motion)+(quality.motion.envelope.complete<.99999?hint("Incomplete bite data. "+pct(quality.motion.envelope.complete)+" of sites have measurements in all 13 poses.",true):"")+group(button("allPaths","All paths")+button("fitMap","Fit map")+button("wall","Wall"))):"")+block("Geometry review",checked("minWall")+checked("target")+
        button("runChecks","Check splint","check","secondary wide")+
        (audit?label("Shell topology","Passed")+label("Triangles",audit.faces.toLocaleString())+(audit.nativeUnavailable?hint("Native audit unavailable. Only local mesh checks ran.",true):label("Volume",Math.abs(audit.volume).toFixed(1)+" mm³")):"")+
        (quality?label("Nearest wall",mm(quality.wall.min))+label("Vertical minimum",mm(quality.vertical.min))+
          label("Rim gap · 95th percentile",mm(quality.fit.rimP95))+label("Fit over 0.50 mm",quality.fit.above)+label("Below wall floor",quality.thin)+label("Bite overlaps",quality.bite?quality.overlap:"Unchecked")+
          label("Bite sampling",quality.bite?pct(quality.bite.coverage):"No opposing scan")+
          quality.warnings.map(t=>hint(t,true)).join(""):""))+
        block("Inspect",group(button("wall","Wall map")+button("verticalWall","Vertical")+button("gap","Bite gap","","",!p.other))+
          group(button("plain","Surface")+button("section","Section")+button("ruler","Measure"))+
          (r.metrics.estimated?button("locate",locate?"Hide markers":"Locate estimates","focus","secondary wide"):"")+
          (!p.other?button("fitMap","Fit map","focus","secondary wide"):"")+button("report","Save review JSON","save","secondary wide")+
          hint("Reference values use the saved opening. Paths simulate movement. No validation for treatment or fabrication."));
    }
    if((stage===3||stage===5)&&r)html=refineEntry()+html;
    if(stage===6&&quality){
      const tabs={summary:"Overview",issues:"Find areas",regions:"Regions",motion:"Jaw CSV",rescan:"Rescan"};
      if(reviewTab==="issues")html=issuesPanel();
      if(reviewTab==="regions")html=regionPanel();
      if(reviewTab==="motion")html=motionPanel();
      if(reviewTab==="rescan")html=rescanPanel();
      html='<div class="spReviewTabs">'+tiles(tabs,reviewTab,"review-")+'</div>'+html;
    }
    if(clip)html=block("Section",tiles({0:"X",1:"Y",2:"Z"},String(cutAxis),"cut-")+
      range("slice",["Position",0,100,1,50,"%"],cutPosition)+group(button("reverseCut","Reverse")+button("uncut","Close cut"))+hint("Pick two points in the section inset to measure. Scroll there to zoom and right-click to refit."))+html;
    return html;
  }
  function newCase(){
    $("CaseName").value=$("WorkingFile").value=$("OtherFile").value="";
    $("Arch").value=setupArch;
    $("Axis").value=setupArch==="upper"?"-Z":"+Z";
    $("Start").disabled=true;
    $("Arch").onchange=()=>{$("Axis").value=$("Arch").value==="upper"?"-Z":"+Z"};
    $("WorkingFile").onchange=()=>{$("Start").disabled=!$("WorkingFile").files.length};
    $("BackNew").onclick=()=>$("New").close();
    $("Start").onclick=()=>{
      const working=$("WorkingFile").files[0],opposing=$("OtherFile").files[0];
      const arch=$("Arch").value,axis=$("Axis").value;
      const title=$("CaseName").value.trim()||(arch==="upper"?"Upper splint":"Lower splint");
      if(!working)return;
      $("New").close();
      replaceCase(()=>task("Opening the selected scans.",async()=>{
        async function read(f){
          if(!f)return null;
          if(f.size>CadImport.limits.bytes)throw Error("Choose a scan up to 128 MiB.");
          return CadImport.read(await f.arrayBuffer(),f.name).mesh;
        }
        const raw=await read(working),other=await read(opposing);
        const q=S.create(raw,{arch,axis,title,other});
        use(q,false);layers.opposing=other?45:0;draw();
        note("Check scan alignment and the insertion direction before designing.");
      }));
    };
    $("New").showModal();
  }
  function useFile(role){
    scanMode=role;
    const input=$("File");input.value="";input.accept=role==="motion"?".csv":role==="open"?".oysplint,.stl,.obj,.ply":".stl,.obj,.ply";input.click();
  }
  function importFile(file,role){
    if(!file||busy)return;
    if(role==="motion"||role==="rescan")return compareFile(file,role);
    const run=()=>task("Reading local scan…",async()=>{
      const isProject=/\.oysplint$/i.test(file.name);
      if(isProject&&role!=="open")throw Error("Select a scan rather than a project file.");
      if(file.size>(isProject?CadFile.limits:CadImport.limits).bytes)throw Error("The file exceeds the local size limit.");
      const bytes=await file.arrayBuffer();
      if(isProject){
        const q=S.load(bytes);use(q);note("Editable splint opened.");return;
      }
      const mesh=CadImport.read(bytes,file.name).mesh;
      if(role==="opposing"){
        if(p.demo)throw Error("Import your working arch first. Do not mix local and study scans.");
        commit(S.opposing(p,mesh));motion=transient();go(stage===5?5:0);
        layers.opposing=55;draw();note("Verify registration. Both meshes use the same scan coordinates.");return;
      }
      use(S.create(mesh,{arch:setupArch,title:setupArch==="upper"?"Upper splint":"Lower splint"}),false);
      note("Confirm the jaw and insertion axis. Scans use millimetres.");
    });
    if(role==="opposing")run();else replaceCase(run);
  }
  const geometry=m=>({vertices:m.vertices,triangles:m.triangles});
  function studyProject(){
    return {axis:p.axis,tilt:p.tilt,checks:p.checks,result:{kind:"splint",edge:p.result.edge,mesh:geometry(p.result.mesh)}};
  }
  function compareFile(file,role){
    const isMotion=role==="motion";
    return task(isMotion?"Checking imported jaw positions…":"Comparing CAD and rescan…",async()=>{
      if(!p.result||stage!==6||!quality)throw Error("Return to Review before importing a comparison.");
      const project=studyProject();
      if(isMotion){
        if(!p.other||file.size>CadSplintMotion.maxBytes)throw Error("Check the opposing scan and use a CSV up to 64 KiB.");
        const frames=CadSplintMotion.parse(await file.text());
        project.other=geometry(p.other);
        const map=await compute("motion",null,{project,frames});
        record={map,frames};selectReview("motion");
      }else{
        if(file.size>CadImport.limits.bytes)throw Error("The rescan exceeds the import limit.");
        const raw=geometry(CadImport.read(await file.arrayBuffer(),file.name).mesh);
        rescan=await compute("rescan",null,{project,raw,tolerance});
        rescanRaw=raw;selectReview("rescan");
      }
      note(isMotion?"Imported positions checked.":"Rescan comparison complete.");
    });
  }
  function motionView(index){
    const {map,frames}=record;
    frameIndex=index;movedJaw=null;layers.opposing=0;isolate=false;
    layers.design=100;layers.working=0;clip=null;ruler=[];tool="orbit";
    if(index<0)analysis={...map,importTitle:"Imported · minimum"};
    else{
      const row=map.rows[index];
      movedJaw=CadSplintMotion.pose(p,frames[index]);
      analysis={...T.bite(p.result,movedJaw),surfaceMin:row.surfaceMin,witness:row.witness,importTitle:"Frame "+(index+1)+" · "+row.timeMs+" ms"};
    }
    draw();
  }
  function selectReview(tab){
    spot=null;
    reviewTab=tab;frameIndex=-1;locate=false;clip=movedJaw=null;tool="orbit";ruler=[];
    layers={working:0,opposing:0,design:100};isolate=false;
    analysis=tab==="summary"?quality.wall:tab==="regions"?quality.motion?.envelope||quality.wall:tab==="rescan"?rescan:null;
    if(tab==="regions"&&quality.motion)analysis={...analysis,allPaths:true,surfaceMin:quality.motion.surfaceMin,witness:quality.motion.witness};
    if(tab==="issues"){if(!quality.motion)spotKind="wall";analysis=issueMap()}
    fit(tab==="summary"?"oblique":"top");
    if(tab==="motion"&&record)motionView(-1);else draw();
    $("Inspector").scrollTop=0;
  }
  function additions(){
    const extra=inspector.report(p,quality,revisions.get(p));
    if(rescan)extra.rescan=rescan.summary;
    if(record){
      const {rows,complete,coverage,worstIndex,surfaceMin,overlapFaces,belowFaces}=record.map;
      extra.importedMotion={complete,coverage,worstIndex,surfaceMin,overlapFaces,belowFaces,
        method:"Absolute opposing-arch transforms in native mm. Includes opening. Only the supplied frames are evaluated. Zero-based indices.",
        rows:rows.map(({witness,...row})=>row)};
    }
    return extra;
  }
  function repair(){
    const source=p;
    CadFixPanel.open({project:p,download:ctx.download,checked:()=>{},apply:(q,role,stats)=>{
      if(p!==source)throw Error("The case has changed.");
      const next=q;
      commit(next);go(0);repairStats=stats.nonManifoldEdges+" non-manifold edges remain. Inspect the result.";
      draw();note("Applied scan repair. Undo restores the previous version.");
    }});
  }
  const filename=()=>"Oyudent-Splint-"+(p.arch==="upper"?"Upper":"Lower");
  function save(){
    if(draft)return note("Finish or cancel your border before saving.",true);
    task("Saving editable case…",async()=>{
      const bytes=S.save(p,CadSamples.license);
      if(await ctx.download(bytes,filename()+".oysplint")){saved=p;draw();note("Editable splint saved.")}
    });
  }
  function review(action="review"){
    if(!p.result)return note("Build the shell before inspection.",true);
    if(draft)return note("Finish the trace before inspection.",true);
    go(6);
    return task("Checking wall distances, coverage and mesh geometry…",async()=>{
      quality=S.inspect(p);analysis=quality.wall;draw();
      const bytes=S.stl(p);
      const native=await window.oyudentDesktop.auditSTL(bytes);
      if(native&&(!(native.area>0)||!(native.volume>0)||native.faces!==p.result.mesh.triangles.length/3))throw Error("Native mesh measurements disagree with the design. Check the shell.");
      audit=native||{faces:p.result.mesh.triangles.length/3,nativeUnavailable:true};
      draw();
      const send=()=>task("Saving research STL…",async()=>{
        if(await ctx.download(bytes,filename()+"-research.stl"))note("Shell exported in the original scan coordinates.");
      });
      if(action==="report"){
        const data=new TextEncoder().encode(JSON.stringify({...S.report(p,quality,audit),...additions()},null,2));
        if(await ctx.download(data,filename()+"-review.json"))note("Geometric review saved.");
      }else if(action==="export"){
        const warn=quality.warnings.slice();
        if(record)warn.push("Separate imported motion check found "+record.map.overlapFaces+" overlapping face checks. Coverage across all imported positions is "+precise(record.map.complete)+".");
        if(rescan)warn.push(...rescan.summary.warnings);
        if(audit.nativeUnavailable)warn.unshift("Native audit unavailable. Only local mesh checks ran.");
        if(p.demo)warn.unshift("Teaching case. The opposing arch alignment is illustrative.");
        const extra=warn.length?warn.join(" "):"The current technical mesh check passed.";
        confirmAction("Export research STL",extra+" Export contains only the splint in native scan coordinates. No clinical or manufacturing validation.","Save STL",send);
      }else note("Full mesh checked. Review the measured values and remaining warnings.");
    });
  }
  function showMap(type){
    locate=false;
    if(type==="plain")analysis=null;
    else if(type==="survey"){
      analysis=analysis?.mode==="survey"?null:U.map(p.scan,threshold);
      isolate=false;layers.working=100;layers.design=0;
    }
    else{
      if(!p.result)throw Error("Build the shell first.");
      if(type==="gap"&&!p.opposing)throw Error("Add an aligned opposing scan first.");
      if(type==="lift"||type==="relief"){
        analysis=R.map(p.result,type);isolate=true;fit("base");
      }else if(type==="fitMap"){
        analysis=quality?.fit||CadSplintFit.map(p);isolate=true;fit("base");
      }else{
        analysis=type==="gap"?CadSplintCross.checkMap(p,motion,S.pose,T.bite(p.result,movedJaw||S.pose(p))):T.wall(p.result,type==="verticalWall"?"vertical":"nearest");
        if(cam.tilt<0)fit("top");
      }
      layers.design=100;layers.opposing=0;
    }
    clip=null;feature=null;if(stage!==4)tool="orbit";ruler=[];draw();
  }
  function changePose(patch){
    const next={...motion,...patch},jaw=S.pose(p,next);
    const map=CadSplintCross.checkMap(p,next,S.pose,T.bite(p.result,jaw));
    clip=null;locate=false;movedJaw=jaw;motion=next;analysis=map;isolate=false;layers.design=100;draw();
  }
  function sweep(){
    analysis=CadSplintCross.checkMap(p,motion,S.pose,S.sweep(p,motion));
    layers.opposing=0;layers.design=100;draw();
    note("Showing the smallest sampled gap across five poses.");
  }
  function changeAxis(axis,tilt){
    if(axis===p.axis&&tilt.every((v,i)=>v===p.tilt[i]))return draw();
    const apply=()=>{commit(S.orient(p,axis,tilt));go(1);note("Axis applied to both arches. Trace the border again.")};
    if(p.outline.length)confirmAction("Change the insertion axis?","The current border and generated shell will be cleared. Undo restores them.","Apply axis",apply);
    else apply();
  }
  function cut(){
    const box=CadView.bounds(p.result.mesh);
    clip={axis:cutAxis,value:box.lo[cutAxis]+cutPosition*.01*box.size[cutAxis],sign:cutSign};
    if(stage===2){layers.design=100}
    locate=false;tool="orbit";ruler=[];analysis=null;draw();
  }
  function changeSetting(key,value){
    if(key==="frame")return motionView(value-1);
    if(key==="tolerance"){
      if(!rescanRaw){tolerance=value;draw();return}
      return task("Rechecking deviation limits…",async()=>{
        rescan=await compute("rescan",null,{project:studyProject(),raw:rescanRaw,tolerance:value});
        tolerance=value;selectReview("rescan");
      });
    }
    if(key==="threshold"){
      threshold=value;comparison=null;analysis=U.reband(p.scan,analysis,threshold);
      isolate=false;layers.working=100;layers.design=0;draw();return;
    }
    if(key==="interval"){interval=value;comparison=null;draw();return}
    if(key==="reliefRadius")reliefRadius=value;
    if(key==="reliefAmount")reliefAmount=value;
    if(Object.hasOwn(G.params,key)){
      if(value===p.options[key])return;
      const options=S.settings({...p.options,[key]:value});
      if(!p.result){commit({...p,options});draw();return}
      return rebuild(()=>task("Rebuilding the shell…",async()=>{
        const {result}=await compute("build",p.outline,options);
        commit({...p,options,result,base:result.mesh.vertices,edited:false});layers.design=100;
        if(key==="blockSlope")showMap("lift");else{tool="orbit";draw()}
      }));
    }
    if(Object.hasOwn(S.limits,key)){
      const checks=S.settings({...p.checks,[key]:value},S.limits);
      commit({...p,checks});if(stage===5)changePose({});else draw();return;
    }
    if(Object.hasOwn(brush,key))brush[key]=value;
    if(Object.hasOwn(pad,key))pad[key]=value;
    if(key==="anglePad")pad.angle=value;
    if(key==="stepSize")stepSize=value;
    if(key==="pull")pullRadius=value;
    if(key==="taper")taper=value;
    if(key==="slice"){cutPosition=value;cut();return}
    if(key==="tiltX"||key==="tiltY"){
      const tilt=p.tilt.slice();tilt[key==="tiltX"?0:1]=value;changeAxis(p.axis,tilt);return;
    }
    if(key.startsWith("pose-")){changePose({[key.slice(5)]:value});return}
    draw();
  }
  function changeLine(line){
    const q=S.contour(p,line);
    rebuild(()=>{commit(q);draft=null;selected=-1;tool="edit";lastClick=null;layers.working=100;draw()});
  }
  function closeLine(){
    if(!draft)return;
    const line=draft.slice();
    if(line.length>6&&Math.hypot(...line[0].map((v,j)=>v-line.at(-1)[j]))<.2)line.pop();
    O.validate(line);changeLine(O.snap(p.scan,line));note("Border closed. Drag points to refine it.");
  }
  function action(id){
    if(busy||!id||!p)return;
    if(proposal&&!id.startsWith("view-")&&!["fit","tool-orbit","tool-pan","tool-measure","focusMin"].includes(id))return previewAction(id);
    if(draft&&!["pop","cancelTrace","closeBorder","undo","help","fit","open"].includes(id)&&!id.startsWith("view-")){
      note("Finish or cancel the border first.",true);return;
    }
    note();
    if(id==="previewRefine")return beginPreview();
    if(reviewTab==="issues"&&quality){
      if(id==="areas-wall"||id==="areas-gap"){
        spotKind=id.slice(6);selectReview("issues");return;
      }
      if(id.startsWith("issue-")||id==="focusSurface"){
        const data=inspector.areas(p,quality)[spotKind];
        spot=id==="focusSurface"?null:data.patches[+id.slice(6)];
        analysis=issueMap();
        const point=spot?.witness||analysis.witness;
        if(!point)return;
        clip=feature=null;tool="orbit";locate=false;layers.design=100;isolate=true;
        cam.center=point.slice();cam.x=cam.y=0;
        cam.zoom=spot?clamp(17/Math.sqrt(spot.area+.01),1.5,5):3;
        camera("top");draw();return;
      }
    }
    if(id==="stage-6"&&p.result)return review();
    if(id.startsWith("review-"))return selectReview(id.slice(7));
    if(id.startsWith("zone-")){
      const [,mode,index]=id.split("-"),zones=quality.regions,i=+index,row=i===3?zones.overall:zones.rows[i];
      if(!row.focus)return;
      selectReview("regions");
      const map=mode==="reference"?quality.bite:analysis;
      analysis={...map,witness:row.focus};cam.center=row.focus.slice();cam.zoom=2.4;camera("top");draw();return;
    }
    if(id.startsWith("route-"))return inspectRoute(id.slice(6));
    if(id.startsWith("stage-"))return go(+id.slice(6));
    if(id.startsWith("tool-"))return chooseTool(id.slice(5));
    if(id.startsWith("trial-"))return acceptTrial(+id.slice(6));
    if(id.startsWith("falloff-")){falloff=id.slice(8);draw();return}
    if(id.startsWith("candidate-"))return changeAxis(p.axis,comparison.rows[+id.slice(10)].tilt);
    if(id.startsWith("view-")){camera(id.slice(5));return}
    if(id.startsWith("eye-")){
      const k=id.slice(4);
      layers[k]=layers[k]&&!isolate?0:k==="opposing"?45:100;
      isolate=false;draw();return;
    }
    if(id.startsWith("cut-")){cutAxis=+id.slice(4);cut();return}
    if(id.startsWith("arch-")){
      setupArch=id.slice(5);
      if(p.demo&&p.arch!==setupArch)return replaceCase(()=>demo(setupArch));
      if(!p.demo&&p.arch!==setupArch)commit({...p,arch:setupArch});
      draw();return;
    }
    if(id.startsWith("shape-")){
      const options={...p.options,...S.presets[id.slice(6)].values};
      if(!p.result){commit({...p,options});draw();return}
      rebuild(()=>task("Forming the occlusal surface…",async()=>{
        const {result}=await compute("build",p.outline,options);
        commit({...p,result,options,base:result.mesh.vertices,edited:false});layers.design=100;tool="orbit";draw();
      }));return;
    }
    switch(id){
      case "undo":history(true);break;
      case "redo":history(false);break;
      case "new":newCase();break;
      case "open":useFile("open");break;
      case "save":save();break;
      case "loadMotion":useFile("motion");break;
      case "loadRescan":useFile("rescan");break;
      case "removeMotion":record=null;selectReview("motion");break;
      case "removeRescan":rescan=rescanRaw=null;selectReview("rescan");break;
      case "motionMap":motionView(-1);break;
      case "motionWorst":motionView(record.map.worstIndex);break;
      case "motionHelp":confirmAction("Jaw position CSV",
        "Use 1 to 64 poses, up to 64 KiB. Times must increase. For each original opposing point, apply q = R × p + t in the working scan’s native coordinates. Use a right-handed rigid rotation and mm. Include any opening. For lower splints, supply the upper arch relative to the lower.\n\nHeader and identity example\n"+CadSplintMotion.header+"\n0,1,0,0,0,0,1,0,0,0,0,1,0\n\nThe app cannot verify device registration or the source of these poses.","Close",()=>{});break;
      case "rescanInside":case "rescanTop":case "focusRescan":
        selectReview("rescan");fit(id==="rescanInside"?"base":"top");
        if(id==="focusRescan"){cam.center=rescan.witness.slice();cam.zoom=2.6;view.update()}break;
      case "export":case "report":case "runChecks":review(id);break;
      case "back":go(Math.max(0,stage-1));break;
      case "next":
        if(stage===6)return review("export");
        if(stage===2&&!p.outline.length)return action("suggest");
        if(stage===2&&p.result)return go(3);
        if(stage===2||stage===3&&!p.result)return generate(!p.outline.length);
        if(stage===5)return review();
        go(stage+1);break;
      case "restoreApp":
        if(draft?.length)return note("Close or cancel the trace before switching.",true);
        document.title="Oyudent CAD · Restorations";root.hidden=true;document.body.classList.remove("splintMode");view.update({layers:[]});ctx.exit();break;
      case "help":confirmAction("Splint studio · 0.4.1",
        "Choose New for a fresh case. Select the working jaw and import the scan with an optional opposing arch already in bite coordinates. Check the insertion axis, edit the border, then build and sculpt. Use the wheel to zoom, Shift-drag to pan and right-drag to rotate. Press F to fit and I to isolate. The shell uses a vertical envelope and can miss undercuts. Teaching settings are illustrative. Saved cases are unencrypted. Study data © Zoltán Dul, 2026, DenCT. "+CadSamples.license,"Close",()=>{});break;
      case "freshUpper":case "freshLower":replaceCase(()=>demo(id==="freshUpper"?"upper":"lower",true));break;
      case "demoUpper":case "demoLower":replaceCase(()=>demo(id==="demoUpper"?"upper":"lower"));break;
      case "scan":useFile("working");break;
      case "opposing":useFile("opposing");break;
      case "noOpp":commit(S.opposing(p,null));go(0);break;
      case "repair":repair();break;
      case "fit":fit(sceneView==="custom"?"oblique":sceneView);break;
      case "isolate":isolate=!isolate;draw();break;
      case "inside":isolate=true;fit("base");draw();break;
      case "shade":ivory=!ivory;draw();break;
      case "ruler":if(!draft)chooseTool(tool==="measure"?"orbit":"measure");break;
      case "section":if(!clip){cut();$("Inspector").scrollTop=0;break}
      case "uncut":clip=null;draw();break;
      case "reverseCut":cutSign*=-1;cut();break;
      case "fromView":{
        const n=CadView.basis(cam.yaw,cam.tilt)[2],y=Math.asin(-n[0]),x=Math.atan2(n[1],n[2]);
        const tilt=[x,y].map(v=>Math.round(v*180/Math.PI));
        if(tilt.some(a=>Math.abs(a)>70))throw Error("Select the nearest occlusal direction first, then fine-tune tilt.");
        changeAxis(p.axis,tilt);break;
      }
      case "resetTilt":changeAxis(p.axis,[0,0]);break;
      case "trials":compareSlopes();break;
      case "shadowSide":
        if(analysis?.mode!=="survey")showMap("survey");
        fit("front");draw();break;
      case "compare":task("Surveying nearby insertion directions…",async()=>{
        comparison=await compute("compare",null,{axis:p.axis,tilt:p.tilt,threshold,interval});
        if(analysis?.mode!=="survey")showMap("survey");else draw();
        $("Inspector").scrollTop=$("Inspector").scrollHeight;
      });break;
      case "suggest":rebuild(()=>task("Estimating the trim line…",async()=>{
        const {line}=await compute("suggest",null,p.options);
        commit(S.contour(p,line));go(2);note("Proposed outline. Review the distal ends and both sides.");
      }));break;
      case "trace":locate=false;draft=[];selected=-1;tool="trace";isolate=false;lastClick=null;layers.working=100;layers.design=layers.opposing=0;camera("top");draw();break;
      case "pop":if(draft){draft.pop();lastClick=null;draw()}break;
      case "cancelTrace":draft=null;chooseTool("edit");break;
      case "closeBorder":closeLine();break;
      case "deletePoint":if(selected>=0)changeLine(p.outline.filter((_,i)=>i!==selected));break;
      case "smoothBorder":changeLine(O.smooth(p.scan,p.outline));break;
      case "shrink":case "expand":changeLine(O.offset(p.scan,p.outline,(id==="shrink"?-1:1)*stepSize));break;
      case "build":generate(!p.outline.length);break;
      case "auto":generate(true);break;
      case "clearMask":
        commit({...p,result:{...p.result,mask:null}});chooseTool("protect");break;
      case "clearRelief":{
        const r=p.result,field=r.relief.map((v,i)=>r.mask?.[i]?v:0);
        commit(R.apply(p,field));showMap("relief");
        if(field.some(Boolean))note("Protected relief retained. Unlock it in Sculpt to clear it.");break;
      }
      case "resetSculpt":{
        const r=p.result,field=r.relief,mask=r.mask;
        let q=S.build(p);
        if(field)q=R.apply(q,field);
        if(mask){
          const final=q.base.slice();
          for(let i=0;i<mask.length;i++)if(mask[i])final[i*6+5]=r.mesh.vertices[i*6+5];
          const result=T.resume(q.result,final);
          q={...q,result:{...result,mask},edited:q.edited||result!==q.result};
        }
        commit(q);draw();break;
      }
      case "placeFeature":{
        if(!feature)throw Error("Choose a point on the exterior.");
        const edit=T.feature(p.result,{...pad,mask:p.result.mask,outline:p.outline,taper,center:feature,mode:tool,minWall:p.checks.minWall});
        const mapMode=analysis?.mode;commit(S.edited(p,edit));refreshSculpt(mapMode);draw();
        note(edit.changed?edit.changed+" vertices raised. Inspect the edges and opposing jaw.":"No change at this position. Select another point or adjust the height.");break;
      }
      case "refine":rebuild(()=>task("Checking distances around the border.",()=>{
        const q=CadSplintFit.refine(p),loss=1-q.result.metrics.area/p.result.metrics.area;
        confirmAction("Refine the scan border?",q.changed+" points would move. Footprint change "+(loss>0?"−":"+")+Math.abs(100*loss).toFixed(1)+"%. Estimated samples "+p.result.metrics.estimated+" → "+q.result.metrics.estimated+". Distances above 0.50 mm "+q.before.above+" → "+q.after.above+". Inspect coverage again after applying.","Apply refinement",()=>{
          commit({...p,outline:q.line,result:q.result,base:q.result.mesh.vertices,edited:false});
          go(3);showMap("fitMap");note("Refined the border. Inspect the fitting side and rim.");
        });
      }));break;
      case "allPaths":task("Testing 13 simulated positions.",mapAll);break;
      case "lift":case "relief":case "fitMap":case "survey":case "gap":case "wall":case "verticalWall":case "plain":showMap(id);break;
      case "locate":
        locate=!locate;layers.design=100;isolate=true;analysis=clip=null;tool="orbit";fit("top");draw();
        if(locate)note("Orange rings mark estimates where the scan was missing.");break;
      case "firstContact":changePose(S.firstContact(p,motion));note("First sampled contact. Check coverage in gray areas.");break;
      case "focusMin":{
        if(analysis.witness){cam.center=analysis.witness.slice();cam.zoom=2.75;cam.x=cam.y=0;camera("top");break}
        const i=analysis.values.indexOf(analysis.min);
        if(i<0)throw Error("No sampled points in this view.");
        const v=p.result.mesh.vertices;cam.center=[v[i*3],v[i*3+1],v[i*3+2]];
        cam.zoom=2.75;cam.x=cam.y=0;camera("top");break;
      }
      case "showBite":layers.opposing=layers.opposing?0:50;isolate=false;draw();break;
      case "excL":case "excR":case "excF":changePose({...transient(),side:id==="excL"?-2:id==="excR"?2:0,forward:id==="excF"?-2:0});break;
      case "resetPose":changePose(transient());break;
      case "sweep":task("Sampling the bite path…",sweep);break;
      case "adaptAll":case "adapt":task("Checking contacts and limiting reductions…",()=>{
        if(stage!==5||analysis?.importTitle)throw Error("Only the Occlusion simulation can change the shell.");
        const all=analysis?.allPaths;
        const overPath=analysis?.route,options={...p.checks,mask:p.result.mask,gap:p.checks.target};
        const field=all?S.paths(p).reduction:analysis?.reduction||CadSplintCross.checkMap(p,motion,S.pose,T.bite(p.result,S.pose(p,motion))).reduction;
        if(!field?.count)throw Error("No opposing surface sample in this view. Inspect registration and the insertion direction.");
        const edit=T.reducePath(p.result,field,options);
        commit(S.edited(p,edit));if(all)mapAll();else{changePose({});if(overPath)sweep()}
        note(edit.changed?edit.changed+" vertices adjusted · "+mm(edit.maxChange)+" maximum. Recheck at rest.":"No eligible adjustment in this pose. Check sampling and the wall floor.");
      });break;
    }
  }
  function coords(e){
    const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
  }
  function nearest(x,y,segment=false){
    const points=p.outline.map(view.project);
    let best=-1,dist=segment?11:10;
    points.forEach(([a,b],i)=>{
      const [c,d]=points[(i+1)%points.length],u=c-a,v=d-b;
      const t=segment?clamp(((x-a)*u+(y-b)*v)/(u*u+v*v||1),0,1):0;
      const h=Math.hypot(a+t*u-x,b+t*v-y);
      if(h<dist){dist=h;best=i}
    });
    return best;
  }
  const brushOn=()=>brushNames[tool]&&tool!=="pad"&&tool!=="ramp";
  const currentRadius=()=>reliefOn(tool)?reliefRadius:brush.radius;
  function paint(x,y,event){
    const now=performance.now();
    if(drag.prev&&((now-drag.time)<30||Math.hypot(drag.prev[0]-x,drag.prev[1]-y)<Math.max(2,view.scale*currentRadius()*.18)))return;
    drag.prev=[x,y];drag.time=now;
    const pt=view.pick(x,y,"design")?.point;
    if(!pt)return;
    const r=p.result,inner=reliefOn(tool),lock=maskOn(tool);
    if(inner?!T.interior(r,pt):!T.exterior(r,pt))return;
    const pressure=event.pointerType==="pen"?clamp(event.pressure,0,1):1;
    const edit=inner?R.paint(p,{mode:tool,center:pt,radius:reliefRadius,amount:reliefAmount}):
      lock?T.paintMask(r,{mode:tool,center:pt,radius:brush.radius,mask:r.mask}):
      T.brush(r,{mode:tool,center:pt,...brush,falloff,pressure,mask:r.mask,outline:p.outline,taper,minWall:p.checks.minWall,base:p.base});
    if(edit.limited||edit.masked)drag.limit=true;
    if(!edit.changed)return;
    if(!drag.edited){keep(p);window.oyudentDirty=true}
    drag.edited=true;clearComparisons();
    p=inner?edit.project:lock?{...p,result:{...r,mask:edit.count?edit.mask:null}}:S.edited(p,edit);
    quality=audit=null;analysis=inner?R.map(p.result,"relief"):null;scene();
  }
  function down(e){
    if(!visible()||!p||busy||drag)return;
    e.preventDefault();canvas.focus({preventScroll:true});
    if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    const [x,y]=coords(e);
    const action=e.shiftKey||e.button===1?"pan":e.button===2?"orbit":tool;
    drag={mapMode:analysis?.mode,pointer:e.pointerId,x,y,action,px:cam.x,py:cam.y,yaw:cam.yaw,tilt:cam.tilt};
    if(action==="edit"){selected=nearest(x,y);scene()}
    if(action===tool&&brushOn())paint(x,y,e);
  }
  let hoverTime=0;
  function move(e){
    if(!visible()||!p||busy)return;
    const [x,y]=coords(e),d=drag;
    if(brushOn()&&(!d||d.action===tool)){
      const b=$("Brush");b.hidden=false;
      const span=2*view.scale*currentRadius();
      b.dataset.stroke=maskOn(tool)?"lock":reliefOn(tool)?"relief":tool;
      Object.assign(b.style,{left:x+"px",top:y+"px",width:span+"px",height:span+"px"});
    }
    if(!d){
      if(tool==="edit")canvas.style.cursor=nearest(x,y)>=0?"grab":"crosshair";
      if(analysis&&performance.now()-hoverTime>65&&$("Reading")){
        hoverTime=performance.now();
        const survey=analysis.mode==="survey",hit=view.pick(x,y,survey?"working":"design");
        const value=!hit?NaN:survey?analysis.depths[hit.vertex]:analysis.mode==="rescan"?
          CadSplintRescan.sample(p.result,analysis,hit.point):T.sample(shownResult(),analysis,hit.point);
        $("Reading").textContent=hit?(survey?"Vertex shadow  ":"At cursor  ")+mm(value):legendReading();
      }
      return;
    }
    if(d.pointer!==e.pointerId)return;
    const dx=x-d.x,dy=y-d.y;
    if(d.action==="pan"){cam.x=d.px+dx;cam.y=d.py+dy;view.update()}
    else if(d.action==="orbit"){
      cam.yaw=d.yaw-dx*.009;cam.tilt=clamp(d.tilt+dy*.009,-Math.PI/2,Math.PI/2);sceneView="custom";
      $("Views").querySelector(".active")?.classList.remove("active");view.update();
    }else if(d.action==="edit"&&selected>=0&&Math.hypot(dx,dy)>2){
      const pt=view.pick(x,y,"working")?.point;
      if(pt){
        try{d.proposed=O.pull(p.scan,p.outline,selected,pt,pullRadius);d.invalid=false;scene()}
        catch{d.invalid=true}
      }else d.invalid=true;
    }else if(d.action===tool&&brushOn())paint(x,y,e);
  }
  function up(e){
    if(!drag||drag.pointer!==e.pointerId)return;
    const d=drag;drag=null;
    if(busy||!visible())return;
    const [x,y]=coords(e);
    if(d.action==="pan"||d.action==="orbit")return;
    if(d.action==="edit"){
      if(d.invalid){draw();note("Border unchanged. Release on the scan without crossing the line.",true);return}
      if(d.proposed){changeLine(d.proposed);return}
      if(selected<0&&p.outline.length){
        const i=nearest(x,y,true),pt=view.pick(x,y,"working")?.point;
        if(i>=0&&pt){const line=p.outline.slice();line.splice(i+1,0,pt);changeLine(line);return}
      }
      draw();return;
    }
    if(d.action==="trace"){
      const pt=view.pick(x,y,"working")?.point;
      if(!pt)return note("Click on the visible working arch.",true);
      if(draft.length>=256)return note("Close the outline or remove a point first.",true);
      const pick=CadWorksite.manualClick(draft,pt,lastClick,{x,y,time:performance.now()});
      lastClick=pick.last;
      if(pick.end&&draft.length>=6)closeLine();
      else draw();
      return;
    }
    if(d.action==="measure"){
      const pt=view.pick(x,y)?.point;
      if(!pt)return note("Choose a point on the visible surface.");
      ruler=ruler.length===2?[pt]:[...ruler,pt];scene();return;
    }
    if(d.action==="ramp"||d.action==="pad"){
      const pt=view.pick(x,y,"design")?.point;
      if(!pt||!T.exterior(p.result,pt))return note("Pick a point on the outside of the splint.",true);
      feature=pt;draw();return;
    }
    if(d.edited){refreshSculpt(d.mapMode);draw()}
    if(d.limit)note("A lock, edge or movement limit constrained this stroke.");
    else if(!d.edited)note(reliefOn(d.action)?"Paint on the inside, away from the rim.":"No change here. Paint on the outer surface away from the edge.");
  }
  function events(){
    root.onclick=e=>{
      const b=e.target.closest("[data-sp]");if(b&&!b.disabled&&!drag)attempt(()=>action(b.dataset.sp));
    };
    root.oninput=e=>{
      const el=e.target,{opacity,param,number}=el.dataset;
      if(busy||!p)return;
      if(opacity){
        if(isolate){
          layers={working:0,opposing:0,design:100};isolate=false;
          for(const item of root.querySelectorAll("[data-opacity]"))layers[item.dataset.opacity]=+item.value;
          find("isolate").classList.remove("active");
        }
        el.style.setProperty("--fill",el.value+"%");layers[opacity]=+el.value;
        el.previousElementSibling.textContent=el.value+"%";scene();return;
      }
      const key=param||number;
      if(!key||!el.validity.valid||el.value==="")return;
      const slider=$("-r-"+key);
      if(number)slider.value=el.value;else $("-n-"+key).value=el.value;
      slider.style.setProperty("--fill",pct((+el.value-+el.min)/(+el.max-+el.min)));
    };
    root.onchange=e=>attempt(()=>{
      if(busy||!p)return;
      const el=e.target,{number,param,choice,opacity}=el.dataset;
      if(el===$("File"))return importFile(el.files[0],scanMode);
      if(el===$("Name")){
        const title=el.value.trim().slice(0,64)||"Untitled splint";
        if(title!==p.title){keep(p);p={...p,title};trials=null}draw();return;
      }
      if(opacity){layerRows();return}
      if(choice==="axis")return changeAxis(el.value,[0,0]);
      if(param||number){
        if(!el.validity.valid||el.value===""){draw();note("Use a value from "+el.min+" to "+el.max+" in steps of "+el.step+".",true);return}
        changeSetting(param||number,+el.value);
      }
    });
    root.ondragover=e=>{e.preventDefault();e.stopPropagation()};
    root.ondrop=e=>{e.preventDefault();e.stopPropagation();if(!busy&&!proposal&&!$("Dialog").open)importFile(e.dataTransfer.files[0],"open")};
    $("Dialog").oncancel=()=>{setupArch=p.arch;draw()};
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onpointerdown=e=>attempt(()=>down(e));
    canvas.onpointermove=e=>attempt(()=>move(e));
    canvas.onpointerup=e=>attempt(()=>up(e));
    canvas.onlostpointercapture=canvas.onpointercancel=()=>{if(drag){drag=null;draw()}};
    canvas.onpointerleave=()=>{$("Brush").hidden=true};
    canvas.addEventListener("wheel",e=>{
      e.preventDefault();if(busy||!p)return;
      const [x,y]=coords(e),old=cam.zoom;
      cam.zoom=clamp(old*Math.exp(-e.deltaY*.0014),.25,25);
      cam.x+=(x-canvas.clientWidth/2-cam.x)*(1-cam.zoom/old);
      cam.y+=(y-canvas.clientHeight/2-cam.y)*(1-cam.zoom/old);
      view.update();
    },{passive:false});
    document.addEventListener("keydown",e=>{
      if(!visible()||busy||drag||!p||document.querySelector("dialog[open]")||e.target.closest("input,select,textarea"))return;
      const key=e.key.toLowerCase();
      if(brushOn()&&(key==="["||key==="]")){
        e.preventDefault();changeSetting(reliefOn(tool)?"reliefRadius":"radius",clamp(currentRadius()+(key==="]"?.25:-.25),.5,12));return;
      }
      const cmd=e.ctrlKey||e.metaKey?({z:e.shiftKey?"redo":"undo",y:"redo",s:"save",o:"open"})[key]:
        key==="escape"?proposal?"dismissPreview":draft?"cancelTrace":clip?"uncut":"tool-orbit":
        key==="enter"&&draft?"closeBorder":
        (key==="backspace"||key==="delete")&&stage===2?draft?"pop":"deletePoint":
        key==="i"&&p.result&&!draft?"isolate":key==="f"?"fit":null;
      if(cmd){e.preventDefault();attempt(()=>action(cmd))}
    });
  }
  function open(config){
    ctx=config;if(!root)mount();
    root.hidden=false;document.body.classList.add("splintMode");
    const file=window.oyudentDesktop?.takeCase?.();
    if(!p&&file){
      setBusy(true,"Opening the splint case.");
      file.then(bytes=>{
        if(!bytes)throw Error("Could not read the local project.");
        use(S.load(bytes));
        setBusy(false);
      }).catch(e=>{setBusy(false);demo("upper");note("Opening failed. Showing the teaching scan. "+e.message,true)});
    }else if(!p)demo("upper");else{draw();view.update()}
  }
  return {open,get dirty(){return dirty()||!!draft?.length},get active(){return visible()}};
})();
