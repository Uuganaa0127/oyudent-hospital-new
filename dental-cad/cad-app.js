"use strict";
(()=>{
  const $=id=>document.getElementById(id),P=CadProject;
  const icons={
    plus:"M12 5v14M5 12h14",close:"M5 5l14 14M5 19 19 5",down:"M6 9l6 6 6-6",check:"M5 12l4 4L19 6",
    folder:"M2 18V5h7l3 3h9v3M2 19l3-8h17l-3 8z",save:"M4 3h13l4 4v14H3V3zM8 3v6h8V3M8 21v-8h8v8",
    export:"M12 3v12M7 10l5 5 5-5M4 15v5h16v-5",pen:"m4 16 12-12 4 4L8 20l-5 1zM13 7l4 4",
    help:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3v.1",
    undo:"M9 4 3 10l6 6M3 10h12a6 6 0 0 1 6 6v3",redo:"m15 4 6 6-6 6m6-6H9a6 6 0 0 0-6 6v3",
    layers:"m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",arrow:"M4 12h16m-7-7 7 7-7 7",
    cube:"m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10",
    tooth:"M12 5c-3-2-6-3-8 0-3 4 1 7 1 11 1 7 4 7 5 1 1-6 3-6 4 0 1 6 4 6 5-1 0-4 4-7 1-11-2-3-5-2-8 0Z",
    chip:"M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
    eye:"M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",off:"M3 3l18 18M5 7l-3 5q6 9 14 6M9 5q8-2 13 7l-2 3",
    fit:"M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5M8 8h8v8H8z",
    focus:"M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6",
    shade:"M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18v18M15 6v12m3-10v8",
    screen:"M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
    controls:"M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
    orbit:"M8 16C4 15 2 14 2 12c0-6 20-6 20 0 0 3-6 5-11 5m3-3-3 3 3 3M5 8a8 8 0 0 1 14 0M6 17q6 8 12 0",
    pan:"M12 2v20M9 5l3-3 3 3M9 19l3 3 3-3M2 12h20M5 9l-3 3 3 3M19 9l3 3-3 3",
    measure:"M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 2 2m2-6 3 3",
    section:"M5 3h14v18H5zM2 15l20-6M8 17l6-2",add:"M3 18q4 0 5-3 4-7 8 0 1 3 5 3M12 2v7M8.5 5.5h7",
    remove:"M3 13q4 0 5 3 4 7 8 0 1-3 5-3M8 6h8",smooth:"M2 8q4-6 10 0t10 0M2 13q4-6 10 0t10 0M2 18q4-6 10 0t10 0",
    brush:"m9 14 9-11q3-2 3 2L11 16M9 14q-5-1-5 4l-2 3q10 1 9-5z",scan:"M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M2 12h20",
    margin:"M2 14q6 0 8-5M14 9q2 5 8 5M10 5h4v4h-4zM3 17v2m18-2v2",
    inspect:"M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-1 5 6 6M7 10l2 2 4-4"
  };
  icons.magic="m4 18 10-10 3 3L7 21H4Zm8-8 3 3M7 3v5M4.5 5.5h5M18 2v5m-2.5-2.5h5M19 15v6m-3-3h6";
  icons.learning="m2 8 10-5 10 5-10 5zM5 10v6q7 6 14 0v-6M22 8v9";
  icons.grab=icons.pan;icons.place=icons.pan;icons.site=icons.focus;icons.edit=icons.pen;
  icons.library="M3 3h4v18H3zM10 3h3v18h-3zM15 4l3-1 4 17-3 1z";
  const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
  const icon=k=>'<i>'+svg(k)+'</i>';
  for(const el of document.querySelectorAll("[data-icon]"))el.innerHTML=svg(el.dataset.icon);
  const on=(id,fn)=>$(id).onclick=fn;
  const disabled=condition=>condition?" disabled":"";
  const active=test=>test?' class="active"':"";
  const press=(id,test)=>$(id).setAttribute("aria-pressed",String(!!test));
  const fmt=n=>Number.isFinite(n)?n.toFixed(2):"—";
  let noticeTimer;
  function notify(message,bad=false){
    clearTimeout(noticeTimer);const box=$("notice");
    box.hidden=false;box.className=bad?"error":"";box.textContent=message;
    noticeTimer=setTimeout(()=>box.hidden=true,bad?7600:3400);
  }
  const warn=e=>notify(e.message||String(e),true);
  const viewport=CadView.create($("view"),$("overlay")),cam=viewport.cam;
  let p,stage,tool="orbit",lab=null,dirty=false,loading=false,mode="none",map=null,clip=null;
  let layers,isolated=false,ivory=false,manual=[],ruler=[],undo=[],redo=[],drag=null;
  let brush={radius:1.5,strength:.12,unit:null},pendingFile="open",sliceAxis=0,sliceSide=1,slicePosition=50;
  let pose={vertical:0,side:0,forward:0,angle:0,arm:80},posed=null,survey=null,referenceMesh=null;
  let onlySite=true,donorPoint=null,lastPoint=null,sector=null,moveStep=.1,sectorRadius=2,copyMirror=false,copyUnit=0;
  const crop={width:10,depth:10,rotation:0},adjust={target:.1,limit:.6,minWall:.5};
  const steps=()=>["Scans",p.kind==="crown"?"Margin":"Sites","Anatomy","Sculpt","Review","Insertion","Contacts","Order"];
  const color={design:"#50dfcf",working:"#ede0c9",opposing:"#94acff",margin:"#ffcb67"};
  const strokes=["add","remove","smooth",...CadMorph.modes];
  let ponticIndex=1,donorIndex=0,falloff="soft",grabPlane="view",bridgeError="";
  const spanCase=()=>p.kind==="bridge"||p.kind==="rpd";
  const scanAccept=".stl,.obj,.ply";
  const guided=()=>p.kind==="cast"||p.kind==="crown"&&p.trace||p.kind!=="crown"&&p.sites.length===P.siteCount(p.kind);
  function visibleStages(){return p.kind==="cast"?[7,0,5,2,4]:[7,0,5,1,2,3,6,4]}
  // History shares arrays. Place a second limit on retained geometry for
  // multi-case workflows, while always keeping the most recent undo.
  function remember(prev=p){
    undo.push(prev);if(undo.length>24)undo.shift();
    const seen=new Set();let total=0;
    for(let i=undo.length-1;i>=0;i--){
      const q=undo[i];
      for(const m of [q.raw,q.other,q.scan,q.opposing,q.result?.mesh]){
        if(!m||seen.has(m))continue;
        seen.add(m);
        for(const v of Object.values(m))if(ArrayBuffer.isView(v)&&!seen.has(v.buffer)){
          seen.add(v.buffer);total+=v.buffer.byteLength;
        }
      }
      if(total>384*1024*1024&&i<undo.length-1){undo.splice(0,i+1);break}
    }
    redo=[];dirty=true;
  }
  function dismiss(){for(const id of ["left","right"])$(id).classList.remove("show")}
  function resetInspect(){
    map=clip=survey=posed=referenceMesh=sector=lastPoint=donorPoint=null;pose={vertical:0,side:0,forward:0,angle:0,arm:80};mode="none";ruler=[];manual=[];isolated=false;tool="orbit";
  }
  function commit(next,step=stage,reset=true){
    if(next!==p){remember();p=next;bridgeError=""}
    if(reset)resetInspect();
    if(reset||stage!==step)layers.margin.show=step===1;
    stage=step;
    if(p.result)layers.design.show=![1,5].includes(stage);
    else if(stage===1&&reset)tool="site";
    draw();
  }
  function goHistory(back){
    const list=back?undo:redo;
    if(!list.length)return;
    (back?redo:undo).push(p);const before=p;
    p=list.pop();dirty=true;brush.unit=null;bridgeError="";resetInspect();
    if(p.kind!==before.kind||p.raw!==before.raw||p.axis!==before.axis){lab=null;home()}
    stage=p.result?(stage===3&&p.kind!=="cast"?3:2):p.kind==="cast"?0:1;
    layers.margin.show=stage===1;
    layers.design.show=stage!==1;layers.working.show=!(p.kind==="cast"&&p.result);layers.opposing.show=false;
    draw();
  }
  function home(){
    viewport.fit(p.scan);
    Object.assign(cam,{yaw:.24,tilt:.82});
    if(p.sample==="molar"&&p.kind==="crown"&&p.tooth===16&&p.axis==="+Z"&&!p.tilt.some(Boolean)){
      Object.assign(cam,{center:[0,0,3.2],span:31,yaw:3.42,tilt:1.02});
    }else if(p.demo&&p.kind==="crown"&&!p.sample){
      Object.assign(cam,{center:[.7,0,1.5],span:35,yaw:.29,tilt:.77});
    }else if(p.result&&p.kind!=="cast")focus();
    if(onlySite&&CadWorksite.region(p))CadWorksite.focus(cam,CadWorksite.region(p));
    if(p.kind==="bridge"&&p.result){focus();cam.tilt=.99;return}
    $("viewTitle").textContent="Oblique";
  }
  function focus(){
    if(!p.result)return;
    viewport.fit(p.result.mesh,p.kind==="crown"?2.25:1.75);
    if(p.kind==="veneer"){cam.yaw=p.options.face>0?Math.PI:0;cam.tilt=.23}
    if(spanCase()&&p.sites.length===2){
      const [a,b]=p.sites;
      cam.yaw=Math.atan2(b[1]-a[1],b[0]-a[0]);
      if(Math.cos(cam.yaw)<0)cam.yaw+=Math.PI;
      cam.span=CadView.bounds(p.result.mesh).span*1.6;
    }
    $("viewTitle").textContent="Focused";
  }
  function start(project,clean=true){
    CadAutoPanel.clear();onlySite=true;p=project;stage=p.result?2:0;dirty=!clean;lab=null;undo=[];redo=[];drag=null;
    brush.unit=null;ponticIndex=1;donorIndex=0;bridgeError="";resetInspect();layers={
      design:{show:true,value:100},working:{show:true,value:100},opposing:{show:false,value:65},margin:{show:false,value:100}};
    if(p.kind==="cast"&&p.result)layers.working.show=false;
    if(p.kind==="bridge"&&p.result)layers.working.value=38;
    $("notice").hidden=true;home();draw();dismiss();
  }
  function historyUI(){
    window.oyudentDirty=dirty||CadSplintUI.dirty;
    $("autoDesign").disabled=p.kind==="cast";
    $("undo").disabled=!undo.length;$("redo").disabled=!redo.length;
    $("save").title=(dirty?"Unsaved changes. ":"")+"Save editable case (Ctrl+S)";
    $("title").textContent=p.title+(dirty?" •":"");
  }
  function scene(){
    const active=[];
    const zone=onlySite&&!referenceMesh&&!survey?CadWorksite.region(p):null;
    const use=(role,mesh)=>{
      const l=layers[role];
      if(mesh&&zone&&role!=="design")mesh=CadWorksite.crop(mesh,zone);
      if(mesh&&l.show&&l.value&&(!isolated||role==="design"))
        active.push({role,mesh,opacity:l.value/100,map:role==="design"?map:role==="working"?survey:null,ivory});
    };
    if(referenceMesh)active.push({role:"working",mesh:referenceMesh,opacity:1});
    else{use("design",drag?.proposal?.result.mesh||p.result?.mesh);use("working",p.scan);use("opposing",posed||p.opposing)}
    const sections=clip?active.map(l=>({lines:CadAnalysis.section(l.mesh,clip.axis,clip.value),
      color:l.role==="design"?"#ffbd61":color[l.role]})):[];
    viewport.update({layers:active,clip,sections,manual,ruler,
      donor:tool==="donor"&&donorPoint?CadWorksite.rectangle(donorPoint,crop):null,sector,
      reference:stage===1&&!referenceMesh&&layers.margin.show&&!clip&&!isolated&&p.demo?CadSamples.compare(p)?.ring:null,
      ring:!referenceMesh&&layers.margin.show&&!isolated&&!clip&&!map?p.trace?.ring:null,handles:stage===1,
      sites:stage===1&&!referenceMesh&&!isolated?p.sites:null,
      labels:!referenceMesh&&p.kind==="bridge"&&p.sites.length===2&&[1,2,7].includes(stage)&&!clip?
        CadOrder.targets(p).map((n,i,a)=>({text:(i===0||i===a.length-1?"S ":"P ")+n,active:i===ponticIndex,
        point:p.sites[0].map((v,j)=>v+(p.sites[1][j]-v)*i/(a.length-1))})):null});
    press("solo",isolated);press("shade",ivory);
    $("readout").hidden=!map&&!ruler.length&&!clip&&!drag?.proposal;
    if(drag?.proposal){
      const q=drag.proposal.options,edit=drag.proposal.result.edit;
      $("readout").textContent=drag.grab&&edit?"Morph · "+edit.changed+" vertices · "+fmt(edit.maxChange)+" mm":"MD "+fmt(q.moveMD)+" mm   ·   BL "+fmt(q.moveBL)+" mm";
    }else if(map){
      const wall=map.mode!=="gap";
      $("readout").innerHTML='<div>'+(mode==="near"?"Scan proximity":wall?"Wall estimate":map.route?"Sweep minimum":"Vertical gap")+' · '+fmt(map.min)+' to '+fmt(map.max)+' mm</div>'+
        '<div class="gradient"></div><div class="row"><span>'+(wall?'0':'−0.2')+'</span><span>'+Math.round(100*map.coverage)+'% sampled</span><span>'+(wall?'2+':'1+')+' mm</span></div>';
    }else if(clip)$("readout").textContent="XYZ"[clip.axis]+" = "+fmt(clip.value)+" mm";
    else if(ruler.length)$("readout").textContent=ruler.length===1?"Pick a second point":"Distance · "+fmt(Math.hypot(...ruler[1].map((x,i)=>x-ruler[0][i])))+" mm";
  }
  const checks=new WeakMap(),scanChecks=new WeakMap();
  function checkOwner(q,i){
    if(i===7)return q.targets||q;
    if(i===5)return q.scan;
    if(i===1)return q.trace||q.sites;
    return q;
  }
  function checkFor(i){
    if(i===0){
      const source=scanChecks.get(p.raw),other=p.other&&scanChecks.get(p.other);
      if(source?.error||source?.review)return source;
      if(other?.error||other?.review)return {...other,title:"Check opposing scan"};
      if(p.other&&!other)return null;
      return source;
    }
    return checks.get(checkOwner(p,i))?.[i];
  }
  function record(owner,i,report){
    if(!checks.has(owner))checks.set(owner,{});
    checks.get(owner)[i]=report;
    stepUI();
  }
  function stepUI(){
    const flow=visibleStages(),nextStep=flow[flow.indexOf(stage)+1];
    $("steps").innerHTML=flow.map(i=>{
      const state=checkFor(i);
      const flag=state?.error?"failed":state?.review?"needsReview":state?"done":"";
      return '<button data-stage="'+i+'" class="'+(i===stage?"current ":"")+flag+'"><b>'+
        (flag==="done"?icon("check"):flag?"!":"0"+(flow.indexOf(i)+1))+'</b>'+steps()[i]+'</button>';
    }).join('<svg viewBox="0 0 20 20"><path d="m7 5 5 5-5 5"/></svg>');
    for(const b of $("steps").querySelectorAll("button")){
      const i=+b.dataset.stage;
      b.title=checkFor(i)?.detail||CadChecks.missing(p,i)||"Open "+steps()[i];
    }
    const end=stage===4,blocked=CadChecks.missing(p,stage),r=checkFor(stage);
    const action=stage===1&&!guided()?p.kind==="crown"?"Detect preparation":"Pick sites":
      (stage===1||stage===2)&&!p.result?p.kind==="bridge"?"Build bridge":p.kind==="cast"?"Build cast":"Generate design":
      stage===5&&p.kind==="cast"?"Build cast":end?"Export STL":"Next · "+steps()[nextStep];
    $("next").innerHTML=action+icon(end?"export":"arrow");
    $("next").disabled=!!(end&&!p.result);
    const label=r?.error?"Check failed":r?.review?"Review":r?"Checked":"Check step";
    $("stepCheck").className="wide "+(r?.error?"failed":r?.review||blocked?"needsReview":r?"done":"");
    $("stepCheck").textContent=label+" · "+(r?.title||blocked||steps()[stage]);
    $("stepCheck").title=r?.detail||blocked||"Run a technical check on the current step";
  }
  function stats(mesh,s){
      const issue=s.nonManifoldEdges||s.windingErrors||s.degenerateFaces||s.duplicateFaces||s.orientationConflicts||s.ambiguousBoundaryEdges||s.smallHoles||s.limited||s.invertedComponents||s.debris;
      scanChecks.set(mesh,{title:issue?"Inspect scan":"Scan checked",review:!!issue,
        detail:s.faces.toLocaleString()+" faces. "+s.nonManifoldEdges+" non-manifold edges. "+s.windingErrors+" inconsistent edges."});
    }
  function repairPanel(){
    if(!p||loading)return;
    const source=p;
    CadFixPanel.open({project:source,download,checked:(role,s)=>{
      stats(role==="working"?source.raw:source.other,s);stepUI();
    },apply:(q,role,s)=>{
      if(source!==p)throw Error("The active case changed. Inspect the scan again.");
      stats(role==="working"?q.raw:q.other,s);
      commit(q,0);layers.working.show=true;layers.working.value=100;layers.opposing.show=role==="opposing";
      onlySite=false;home();draw();$("right").scrollTop=0;notify("Repair applied. Undo restores the former case.");
    }});
  }
  function checkStep(){
    if(stage===0)return repairPanel();
    const q=p,i=stage,owner=checkOwner(q,i);
    task("Checking "+steps()[i]+"…",async()=>{
      let r;
      try{r=CadChecks.inspect(q,i)}catch(e){r={title:"Needs attention",error:true,detail:e.message}}
      if(q!==p||stage!==i)return;
      record(owner,i,r);
      dialog(steps()[i]+" · "+r.title,'<p id="checkReport"></p><button class="wide secondary" id="checkBack">Back to '+steps()[i]+'</button>');
      $("checkReport").textContent=r.detail;
      $("checkReport").className=r.error||r.review?"error":"checked";
      on("checkBack",()=>close());
    });
  }
  on("stepCheck",checkStep);on("fixModel",repairPanel);
  function toolUI(){
    const opts=[["orbit","Orbit"],["pan","Pan"],["measure","Measure"]];
    if(stage===1)opts.push(["site","Pick"],...(p.trace?[["edit","Adjust"]]:[]));
    if(stage===2&&p.result&&p.kind==="crown")opts.push(["place","Move"]);
    if(stage===3)opts.push(["add","Add"],["remove","Remove"],["smooth","Smooth"],["grab","Morph"]);
    else if(p.result)opts.push(["section","Section"]);
    $("tools").innerHTML=opts.map(([k,label])=>'<button title="'+label+'" data-tool="'+k+'"'+active(tool===k||k==="section"&&clip)+'>'+icon(k)+'<span>'+label+'</span></button>').join("");
    $("view").style.cursor=tool==="orbit"?"grab":tool==="pan"?"move":"crosshair";$("brush").hidden=true;
  }
  function objects(){
    const list=[["design",p.kind==="cast"?"Study cast":P.kinds[p.kind],p.result],
      ["working","Working scan",true],["opposing","Opposing scan",p.opposing],["margin","Margin line",p.trace]];
    $("objects").innerHTML=list.filter(a=>a[2]).map(([k,label])=>{
      const l=layers[k],show=l.show&&(!isolated||k==="design");
      return '<div class="layer"><div class="row"><i class="swatch" style="background:'+color[k]+'"></i>'+label+
        '<button data-eye="'+k+'" title="'+(show?"Hide ":"Show ")+label+'" class="eye'+(show?"":" off")+'">'+icon(show?"eye":"off")+'</button>'+
        (k==="margin"?'':'<output id="'+k+'Val">'+(show?l.value:0)+'%</output>')+'</div>'+
        (k==="margin"?'':'<input aria-label="'+label+' opacity" data-layer="'+k+'" type="range" value="'+(show?l.value:0)+'" min="0" max="100">')+'</div>';
    }).join("");
    $("addOpp").hidden=!!p.opposing;
    paintRanges($("objects"));
  }
  function paintRanges(root){
    for(const el of root.querySelectorAll('input[type="range"]'))tint(el);
  }
  function tint(el){el.style.setProperty("--fill",100*(+el.value-el.min)/(el.max-el.min)+"%")}
  function draw(){
    historyUI();stepUI();toolUI();objects();
    $("source").textContent=p.sample==="incisor"?"Scanned die":p.sample==="molar"?"Scan + virtual die":p.sample==="scan"?"Scanned arch":p.demo?"Practice":"Local case";$("kind").value=p.kind;
    $("dentition").hidden=p.kind==="cast";
    const labels=CadOrder.targets(p);
    $("changeOrder").innerHTML=icon("tooth")+P.kinds[p.kind]+icon("pen");
    $("chart").innerHTML=labels.map((n,i)=>'<button aria-pressed="true" data-index="'+i+'" title="'+
      (p.kind==="bridge"?(i===0||i===labels.length-1?"Support":"Pontic"):"Selected tooth")+'">'+n+'</button>').join("");
    $("onlySite").hidden=p.kind==="cast";
    $("onlySite").disabled=!CadWorksite.region(p)||tool==="donor"||!!survey;
    $("onlySite").textContent=onlySite&&CadWorksite.region(p)?"Show whole arch":"Show selected area";
    $("onlySite").classList.toggle("active",!!(onlySite&&CadWorksite.region(p)));
    $("engine").textContent=p.kind==="cast"?(p.result?.engine||"Surface nets"):lab?"Lab model":p.options.reference?"Scan anatomy":p.learned?"Saved model fit":"Geometric";
    $("engineHint").textContent=p.kind==="cast"?"Surface nets · Flat base":lab?lab.weights.count+" examples · Unlocked locally":
      p.learned?"Load the model again to regenerate.":p.options.reference?"Occlusal detail from a tooth scan.":"Scan-based · No model required";
    $("model").hidden=p.kind==="cast";$("model").textContent=lab?"Lock":"Load model";
    $("runtime").innerHTML="<i></i>Offline · "+(viewport.gpu?"WebGL 2":"CPU")+(JawEngine.available?" · Rust available":"");
    const target=p.result?.mesh||p.scan,box=CadView.bounds(target);
    $("triangles").textContent=(target.triangles.length/3).toLocaleString("en-US")+" faces";
    $("size").textContent=box.size.map(v=>v.toFixed(1)).join(" × ")+" mm";
    for(const k of ["export","solo","focus","shade"])$(k).disabled=!p.result;
    inspector();scene();
  }
  function param(key,spec,value){
    const [label,min,max,step]=spec,unit=spec[5],attr=' min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"';
    return '<div class="param"><div class="row"><label for="r-'+key+'">'+label+'</label><div class="num">'+
      '<input type="number" aria-label="'+label+' value" id="n-'+key+'" data-input="'+key+'"'+attr+'>'+unit+'</div></div>'+
      '<input type="range" id="r-'+key+'" data-range="'+key+'"'+attr+'></div>';
  }
  const description=s=>'<p class="hint">'+s+'</p>';
  const section=(label,body)=>'<section>'+(label?'<h3>'+label+'</h3>':'')+body+'</section>';
  const row=(label,value)=>'<div class="row"><span>'+label+'</span><b>'+value+'</b></div>';
  const choices=(data,activeKey)=>'<div class="choices">'+data.map(([k,label])=>'<button data-action="'+k+'"'+active(k===activeKey)+'>'+label+'</button>').join("")+'</div>';
  const btn=(k,label,glyph,off=false)=>'<button class="wide secondary" data-action="'+k+'"'+disabled(off)+'>'+(glyph?icon(glyph):"")+label+'</button>';
  function select(label,key,options,value){
    return '<label class="field">'+label+'<select data-select="'+key+'">'+Object.entries(options).map(([v,name])=>'<option value="'+v+'"'+(String(value)===v?" selected":"")+'>'+name+'</option>').join("")+'</select></label>';
  }
  const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));
  function moveLine(axis,step){
    if(!p.trace)return;
    const partial=tool==="sector";
    if(partial&&!sector)throw Error("Select a point on the margin first.");
    const line=CadCrown.move(p.trace,{[axis]:step,focus:partial?sector:null,radius:sectorRadius});
    if(partial)sector=line.ring.reduce((best,v)=>distance(v,sector)<distance(best,sector)?v:best);
    tool=partial?"sector":"whole";layers.margin.show=true;
    commit(P.mark(p,[line.center],line),1,false);
    const {changed,mean,limited,radial}=line.motion;
    const delta=axis==="radial"?radial:mean["xyz".indexOf(axis)];
    notify((limited?"Limited by scan surface · ":"")+changed+" samples moved · "+axis.toUpperCase()+" "+fmt(delta)+" mm");
  }
  function copyControls(){
    const units=p.options.units,labels=CadOrder.targets(p);
    if(copyUnit>=units)copyUnit=0;
    if(tool!=="donor")return choices([["donorSite","From scan"],["donorFile","From file"]])+
      (p.sample==="molar"&&p.tooth===16&&p.demo&&p.kind==="crown"&&CadSamples.profiles.has(16)?btn("preop","Copy intact 16 from pre-op","tooth",!p.trace):"")+
      description("Use this arch, a pre-op scan, an isolated tooth or a saved crown.");
    return (units?select("Target tooth","copyUnit",Object.fromEntries(labels.map((n,i)=>[i,"FDI "+n])),copyUnit):"")+
      description(donorPoint?"Check the outline. Change its size and angle or click another tooth.":"Click the center of a tooth on the source scan.")+
      param("width",["Crop width",2,24,.1,null,"mm"],crop.width)+param("depth",["Crop depth",2,24,.1,null,"mm"],crop.depth)+
      param("rotation",["Crop angle",-180,180,1,null,"°"],crop.rotation)+
      '<label class="row"><input id="copyMirror" type="checkbox" '+(copyMirror?"checked":"")+'> Mirror left / right</label>'+
      btn("insertCopy",guided()?"Insert copy at site":"Keep for placement","tooth",!donorPoint)+btn("cancelDonor","Cancel copy","close");
  }
  function beginCopy(mesh){
    const b=CadView.bounds(mesh);
    copyMirror=false;donorPoint=null;copyUnit=brush.unit??(p.kind==="bridge"?ponticIndex:0);
    const single=b.span<=24&&mesh!==p.scan;
    crop.width=single?Math.max(2,Math.ceil(b.size[0]*10)/10):p.tooth%10<4?8:10;
    crop.depth=single?Math.max(2,Math.ceil(b.size[1]*10)/10):p.tooth%10<4?6.5:10;
    crop.rotation=0;
    if(single)donorPoint=b.center;
    referenceMesh=mesh;map=clip=survey=null;mode="none";sector=null;
    selectTool("donor");viewport.fit(mesh,1.15);preset("top");$("right").scrollTop=0;
  }
  function applyCopy(preop=null){
    const ref=preop||CadCrown.reference(referenceMesh,donorPoint,crop.width,crop.depth,crop.rotation);
    let next;
    if(p.kind==="crown"){
      next=withReference(ref,"scan",null,preop?false:copyMirror);
      next.options.contour=.8;
    }else{
      const fdi=CadOrder.targets(p)[copyUnit];
      const donors=CadSpan.validate({...p.options.donors,[copyUnit]:{name:"Captured scan",fdi,reference:ref,mirror:copyMirror}},p.options.units);
      next={...p,options:{...p.options,donors}};
    }
    const fit=guided(),q=fit?P.generate(next,lab):next;
    if(p.kind!=="crown")donorIndex=copyUnit;
    commit(q,fit?2:1);layers.working.show=true;layers.design.show=fit;layers.opposing.show=false;
    home();if(fit)focus();else tool="site";draw();
    notify(fit?"Copy fitted to the marked site. Inspect the line and contacts.":"Copy retained. Mark the target site next.");
  }
  function inspector(){
    const {kind,options:o,result,sites}=p,single=kind==="crown",cast=kind==="cast";
    const head=["Scan setup",single?"Finish line":"Select site",P.kinds[kind],"Sculpt","Inspection","Insertion axis","Contacts","Work order"][stage];
    const title=["Working coordinates",single?"Preparation margin":"Restoration position",cast?"Solid study model":"FDI "+p.tooth+"  ·  "+(result?"Generated":"Pending"),"Exterior surface","Geometry review","View along the path","Approximate distances","Case instructions"][stage];
    const glyph=["scan","margin",cast?"cube":"tooth","brush","inspect","focus","layers","folder"][stage];
    let html=section("",'<div class="head">'+icon(glyph)+'<div><h2>'+head+'</h2><p>'+title+'</p></div></div>');
    if(tool==="donor"){
      $("inspector").innerHTML=section("Copy tooth · "+(p.kind==="crown"?"FDI "+p.tooth:"Selected unit"),copyControls());
      paintRanges($("inspector"));return;
    }
    if(stage===1&&p.demo&&p.trace){
      const comparison=CadSamples.compare(p);
      if(comparison)html+=section("Study annotation",description("Cyan shows the reference. Gold shows your line.")+row("Median distance",fmt(comparison.median)+" mm")+row("Maximum",fmt(comparison.max)+" mm"));
    }
    if(kind==="bridge"&&[7,1,2].includes(stage)){
      const labels=CadOrder.targets(p);
      if(!ponticIndex||ponticIndex>=labels.length-1)ponticIndex=1;
      const pontic=P.ponticAt(o,ponticIndex),metric=result?.metrics?.pontics?.find(t=>t.index===ponticIndex);
      html+=section("Bridge · "+labels.length+" units",
        '<div class="bridgeUnits units'+labels.length+'">'+labels.map((n,i)=>{
          const support=i===0||i===labels.length-1;
          return '<button data-action="unit-'+i+'" class="'+(support?"cap":i===ponticIndex?"target":"")+'">'+n+
            '<small>'+(support?"Support":"Pontic")+'</small></button>';
        }).join("")+'</div>'+
        (result?btn("showBridge","Show bridge","focus")+choices([["underside","Underside"],["sculptUnit","Morph "+labels[ponticIndex]]]):
          btn("buildBridge",guided()?"Build bridge":"Mark supports","tooth"))+
        '<p id="bridgeIssue" class="bridgeIssue" hidden></p>'+
        (stage===7?description("Choose a pontic to edit. Blue teeth are supports. Verify the order on the scan."):""));
      if(stage!==1)html+=section("Pontic "+labels[ponticIndex],
        select("Base form","ponticForm",P.ponticForms,pontic.form)+
        param("ponticGap",["Minimum gap",0,3,.01,.12,"mm"],pontic.clearance)+
        (metric?description("Sampled minimum "+fmt(metric.minGap)+" mm"+(metric.limited?" · "+metric.limited+" below target":"")+". Check the underside."):"")+
        (o.units>3?btn("samePontics","Apply to all pontics","check"):"")+
        (stage===7&&result?btn("editBridge","Edit anatomy & connectors","controls"):""));
    }
    if(!cast&&[0,1,2,7].includes(stage))html+=section("",btn("auto","Auto design","magic"));
    if(!cast&&[3,4].includes(stage))html+=section("",btn("learn","Learn from design","learning"));
    if(stage===7){
      html+=section("Treatment area",btn("changeOrder",p.kind==="cast"?"Change restoration":"FDI "+CadOrder.targets(p).join(" · "),"pen")+
        (p.result||p.sites.length?btn("restart","Start over on this scan","undo"):"")+
        description(p.demo?"Teaching scan. Confirm the target before continuing.":"Pick the preparation on the scan after checking the bite and axis."));
      html+=section("Order details",'<label class="field">Case ID<input id="caseID" type="text" maxlength="64"></label>'+
        select("Material","material",Object.fromEntries(["Unspecified","Zirconia","Lithium disilicate","Resin","Metal","Plaster"].map(k=>[k,k])),p.material)+
        '<label class="field">Shade<input id="shadeID" type="text" maxlength="60" placeholder="Optional"></label>'+
        '<label class="field">Lab instructions<textarea maxlength="512" id="notes" rows="3"></textarea></label>'+
        description("Use a non-identifying code. Material and shade are order notes and do not set milling parameters."));
      html+=section("Case source",btn("scan","Open a working scan","folder")+btn("practice","Choose a training case","tooth"));
    }else if(stage===5){
      html+=section("Working orientation",select("Bite direction","axis",Object.fromEntries(P.axes.map(a=>[a,a])),p.axis)+
        param("pitchX",["Tilt X",-70,70,1,null,"°"],p.tilt[0])+param("pitchY",["Tilt Y",-70,70,1,null,"°"],p.tilt[1])+
        btn("top","View along axis","focus")+btn("fromView","Set from current view","cube"));
      html+=section("Survey",btn("survey",survey?"Hide undercuts":"Show undercuts","inspect")+
        description(survey?"Warm colors mark surfaces covered from above. "+Math.round(survey.blocked*100)+"% of sampled vertices are more than 0.1 mm below the visible envelope.":"Reorienting transforms both scans and clears the current margin and design. Undo restores them."));
    }else if(stage===6){
      html+=section("Contact map",choices([["none","Off"],["near","Adjacent"],["gap","Bite gap"]],mode)+
        description(mode==="near"?"Unsigned distance up to 2 mm, including gingiva. Overlap cannot be distinguished.":"Negative vertical gaps indicate overlap. Gray means unsampled."));
      if(p.opposing){
        html+=section("Virtual articulator",
          choices([["showBite",layers.opposing.show?"Hide opposing":"Show opposing"],["resetBite","Reset"]])+
          choices([["moveLeft","Left"],["moveRight","Right"],["moveFront","Forward"],["openJaw","Open"]])+
          param("angle",["Hinge opening",0,12,.25,null,"°"],pose.angle)+
          param("arm",["Hinge offset",20,160,1,null,"mm"],pose.arm)+
          param("vertical",["Vertical shift",-8,15,.1,null,"mm"],pose.vertical)+
          param("side",["Lateral",-8,8,.1,null,"mm"],pose.side)+param("forward",["Forward",-8,8,.1,null,"mm"],pose.forward)+
          btn("travel","Sweep bite path","inspect")+
          (map?.route?'<div class="totals">'+map.route.map(q=>row(Math.round(q.position*100)+"% travel",q.count?fmt(q.min)+" mm":"No samples")).join("")+'</div>':"")+
          description((p.demo?"Teaching bite. ":"")+"Hinge parallel to X with an adjustable +Y offset. Sweep shows the minimum gap over five positions. Simulated movements reset when you leave this step."));
        if(kind!=="veneer")html+=section("Reduce to opposing scan",param("target",["Target gap",0,2,.05,null,"mm"],adjust.target)+
          param("limit",["Pass limit",.05,1.5,.05,null,"mm"],adjust.limit)+param("minWall",["Wall floor",.1,3,.05,null,"mm"],adjust.minWall)+
          btn("adapt","Adapt at current position","controls")+description("Limits can leave residual overlaps. Recheck the map after each adjustment."));
      }else html+=section("",btn("opposing","Load opposing arch","folder")+description("Choose an opposing scan already in the same bite coordinates."));
    }else if(stage===0){
      const box=CadView.bounds(p.scan),span=box.size.map(v=>v.toFixed(1)).join(" × ");
      html+=section("Model repair",btn("repair","Auto fix model","magic")+description("Preview cleanup, small-hole filling and optional debris removal. The original scan stays on disk."));
      html+=section("Working scan",'<div class="totals">'+row("Dimensions",span+" mm")+row("Triangles",(p.scan.triangles.length/3).toLocaleString("en-US"))+'</div>'+
        btn("scan","Replace scan","folder")+description("STL, PLY or OBJ · Millimetres only"));
      html+=section("Orientation",select("Direction toward opposing arch","axis",Object.fromEntries(P.axes.map(a=>[a,a])),p.axis)+
        description("Check the occlusal view. Changing direction clears the current site and design."));
      html+=section("Opposing arch",btn("opposing",p.opposing?"Replace opposite scan":"Load opposite scan","folder")+
        (p.opposing?btn("clearOpp","Remove opposing scan","close"):"")+description("Both scans must already share bite coordinates. Check their alignment visually."));
    }else if(stage===1){
      if(single){
        html+=section("Preparation",choices([["site","Pick center"],["manual","Trace manually"]],tool)+
          description(tool==="manual"?"Place at least six points around the edge. Double-click the last point or press Enter to close.":"Pick the preparation center. Check the proposed line from every side.")+
          (tool==="manual"?btn("finish","Close trace · "+manual.length+" points","check",manual.length<6)+btn("backPoint","Remove last point","undo",!manual.length):
           btn("suggest",sites.length?"Retrace automatically":"Detect preparation","focus")));
        if(p.trace){
          const steps=[.05,.1,.2,.5];
          const move=(key,label)=>'<div class="nudge"><span>'+label+'</span><button data-action="nudge-'+key+'-" title="Decrease '+label+'">−</button><button data-action="nudge-'+key+'+" title="Increase '+label+'">+</button></div>';
          html+=section("Adjust margin",choices([["edit","Drag line"],["whole","Whole"],["sector","Local"]],tool)+
            description(tool==="sector"?sector?"Blue point marks the area to move. Pick again to change the center.":"Click the line where you want to move it.":tool==="whole"?"Move the full margin along a working axis or change its radius.":"Drag on the scan to change the nearest part of the line.")+
            (tool==="sector"?param("sectorRadius",["Area radius",.5,6,.25,null,"mm"],sectorRadius):"")+
            '<div class="choices shiftStep">'+steps.map(v=>'<button data-action="step-'+v+'"'+active(moveStep===v)+'>'+v+'</button>').join("")+'</div>'+
            description("Step in mm · Z follows available surface heights.")+
            move("x","Shift X")+move("y","Shift Y")+move("z","Height Z")+move("radial","Contract / expand")+
            btn("seat","Insert tooth at margin","tooth"));
          html+=section("Copy an existing tooth",copyControls());
        }
      }else{
        const need=P.siteCount(kind);
        html+=section("Working site",description(need===1?"Click the center of the tooth on the working scan.":"Click one supporting tooth on each side of the gap.")+
          btn("site",sites.length+" / "+need+" selected · Pick again","focus")+btn("suggest","Suggest site","inspect"));
      }
      html+=section("View",choices([["top","Occlusal"],["home","Oblique"]])+description("Drag to orbit and scroll to zoom. Right-drag to pan."));
    }else if(stage===2){
      let form="";
      if(single){
        const donors={generic:"Parametric"};
        if(o.reference)donors[o.donor]=o.library?"Library · FDI "+o.library.fdi:"Copied tooth";
        html+=section("Tooth library",btn("libraries","Change tooth design","library")+
          btn("online","Online tooth libraries","folder")+
          (o.library?'<p id="libraryName"></p>':"")+select("Anatomy source","donor",donors,o.reference&&o.blend===0&&o.contour===0?"generic":o.donor||"generic")+
          (o.reference?'<label class="row"><input id="mirror" type="checkbox" '+(o.mirror?"checked":"")+'> Mirror left / right</label>':""));
        html+=section("Copy an existing tooth",copyControls());
        if(result)html+=section("Position on margin",btn("morph","Morph tooth","grab")+choices([["place","Drag tooth"],["centerDesign","Recenter"]],tool)+
          description("Drag in the occlusal view to adjust the crown body. The margin and fitting surface stay fixed. Regeneration replaces sculpting."));
        html+=section("Design variants",'<div class="anatomyChoices">'+Object.entries(CadAnatomy.presets).filter(([k])=>k!=="copy"||o.reference).map(([k,v])=>
          '<button data-action="shape-'+k+'"'+active(Object.keys(v.options).every(key=>o[key]===v.options[key]))+'>'+v.label+'</button>').join("")+'</div>');
        form=select("Body form","kind",P.names,o.kind);
      }
      else if(kind==="veneer")form=select("Facial direction","face",{"1":"+Y","-1":"−Y"},o.face);
      else if(!cast){
        const assigned=Object.entries(o.donors||{}).map(([id,d])=>row("Target "+(CadOrder.targets(p)[id]||(+id+1)),"FDI "+d.fdi+(d.mirror?" · Mirrored":""))).join("");
        html+=section("Tooth library",btn("libraries","Choose 3D library","library")+btn("online","Online tooth libraries","folder")+
          (assigned?'<div class="totals">'+assigned+'</div>'+btn("resetDonors","Clear library teeth","undo"):description("Assign individual tooth surfaces from your 3D libraries.")));
        html+=section("Copy to a unit",copyControls());
        if(assigned){
          if(!o.donors[donorIndex])donorIndex=+Object.keys(o.donors)[0];
          const donor=o.donors[donorIndex],labels=CadOrder.targets(p);
          html+=section("Edit copied tooth",select("Target","donorIndex",Object.fromEntries(Object.keys(o.donors).map(i=>[i,"FDI "+labels[i]])),donorIndex)+
            '<label class="row"><input id="donorMirror" type="checkbox" '+(donor.mirror?"checked":"")+'> Mirror left / right</label>'+
            Object.entries(CadSpan.donorParams).map(([key,spec])=>param("donor-"+key,spec,donor[key]??spec[4])).join("")+
            choices([["resetDonor","Reset relief"],["removeDonor","Remove copy"]])+
            (result?btn("morphDonor","Morph "+labels[donorIndex],"grab"):""));
        }
        form=btn("changeOrder","Change span · "+o.units+" teeth","pen");
      }
      html+=section(cast?"Cast settings":"Parameters",form+P.fields[kind].filter(k=>k!=="contour"||o.reference).map(k=>k==="claspReach"?select("Clasp reach",k,{"0.75":"Short · 0.75x","1":"Standard · 1x","1.15":"Long · 1.15x"},o[k]):param(k,P.params[k],o[k])).join("")+
        (o.reference?param("blend",["Scan blend",0,1,.05,null,"×"],o.blend??1)+param("shiftX",["Relief X",-1,1,.05,null,"mm"],o.shiftX??0)+
        param("shiftY",["Relief Y",-1,1,.05,null,"mm"],o.shiftY??0):""));
      if(!guided())html+=section("Site required",btn("pickSite","Select site","focus"));
      else html+=section("",btn("generate",result?"Regenerate":"Generate design","cube")+
        description(cast?"Fills below the visible scan. Undercuts are lost."+(result?" Actual pitch "+fmt(result.pitch)+" mm.":""):
        p.sculpted?"Regenerating or changing parameters replaces brush edits. Undo restores the previous shape.":
        p.learned&&!lab?"Reopen the lab model to regenerate with the same weights.":"Adjust a value to rebuild. Drag to orbit and scroll to zoom."));
    }else if(stage===3){
      const info={grab:"Drag a cusp or ridge to move it. Use Lift to change height.",flatten:"Level a patch toward its local plane.",restore:"Brush toward the original generated surface.",cusp:"Build a rounded peak.",groove:"Cut a narrow groove with raised edges.",sharpen:"Enhance existing ridges and fissures."};
      html+=section("Sculpt",choices([["add","Add"],["remove","Remove"],["smooth","Smooth"]],tool)+
        '<div class="anatomyChoices morphModes">'+[["grab","Morph"],["cusp","Cusp"],["groove","Groove"],["flatten","Flatten"],["sharpen","Sharpen"],["restore","Restore"]].map(([k,label])=>
          '<button data-action="'+k+'"'+active(k===tool)+'>'+label+'</button>').join("")+'</div>'+
        description(info[tool]||"Click or paint on the visible exterior.")+
        (tool==="grab"?select("Movement","grabPlane",{view:"Follow view",lift:"Lift / lower"},grabPlane):"")+
        (CadMorph.modes.includes(tool)?select("Falloff","falloff",{soft:"Soft",firm:"Firm",sharp:"Focused"},falloff):"")+
        param("radius",["Radius",.3,5,.1,null,"mm"],brush.radius)+(tool==="grab"?"":param("strength",["Strength",.01,.5,.01,null,"mm"],brush.strength)));
      if(["bridge","rpd"].includes(kind)){
        const units=result.anatomy.teeth;
        html+=section("Scope",select("Edit","unit",{"all":"All teeth",...Object.fromEntries(units.map((_,i)=>[i,CadOrder.targets(p)[i]?"FDI "+CadOrder.targets(p)[i]:"Unit "+(i+1)]))},brush.unit??"all"));
      }
      html+=section("",description("Right-drag to orbit. Shift + wheel changes radius. Ctrl + wheel changes strength. The fitting surface stays fixed.")+
        btn("original","Restore generated shape","undo",!p.sculpted));
    }else{
      const wall=mode==="wall";
      html+=section("Surface analysis",choices([["none","Surface"],...(!cast?[["wall","Wall"]]:[]),["gap","Bite gap"]],mode)+
        description(map?(wall?"Nearest distance to the fitting surface, including the rim.":"Vertical distance to the opposing scan. Negative values indicate overlap.")+" Gray areas are unsampled.":
          "Choose a map to inspect the mesh. These are sampled geometric estimates.")+
        (map?'<div class="totals">'+row("Minimum",fmt(map.min)+" mm")+row("Maximum",fmt(map.max)+" mm")+row("Coverage",Math.round(map.coverage*100)+"%")+'</div>':""));
      html+=section("Cross-section",choices([["uncut","Off"],["X","X"],["Y","Y"],["Z","Z"]],clip?"XYZ"[sliceAxis]:"uncut")+
        (clip?param("slice",["Position",0,100,.5,null,"%"],slicePosition)+btn("flip","Reverse cut","section"):""));
      html+=section("Review",btn("measure","Measure two points","measure")+btn("verify","Check STL geometry","check")+
        description("Checks the full design in the original scan frame. Visual cuts and hidden layers do not affect export."));
    }
    const top=$("right").scrollTop;
    $("inspector").innerHTML=html;paintRanges($("inspector"));$("right").scrollTop=top;
    if($("bridgeIssue")){
      $("bridgeIssue").hidden=!bridgeError;$("bridgeIssue").textContent=bridgeError;
      if(bridgeError){
        const retry=document.createElement("button");retry.className="wide secondary";retry.dataset.action="repick";
        retry.textContent="Pick new supports";$("bridgeIssue").append(retry);
      }
    }
    if($("libraryName"))$("libraryName").textContent=o.library.name+"  ·  FDI "+o.library.fdi;
    if(stage===7){$("caseID").value=p.title;$("shadeID").value=p.shade;$("notes").value=p.notes}
  }
  function attempt(fn){
    try{return fn()}catch(e){
      if(p?.kind==="bridge"&&[1,2,7].includes(stage))bridgeError=e.message;
      warn(e);draw()
    }
  }
  async function task(label,fn){
    if(loading)return;
    loading=true;$("busy").textContent=label;$("busy").hidden=false;
    try{await new Promise(r=>setTimeout(r,35));await fn()}
    catch(e){warn(e);if(p)draw()}
    finally{loading=false;$("busy").hidden=true}
  }
  function dialog(title,content){
    $("dialogTitle").textContent=title;$("dialogContent").innerHTML=content;
    if(!$("modal").open)$("modal").showModal();
  }
  const close=()=>$("modal").close();
  $("modal").onclose=()=>{if(firstSetup&&!loading&&!$("setupDialog")?.open&&!CadSplintUI.active)caseSetup()};
  on("close",close);
  function confirmReplace(fn){
    if(!dirty)return fn();
    dialog("Keep your changes?",'<p>The current case has unsaved edits. Save a copy before opening another case, or continue without saving.</p>'+
       btn("keep","Save current case","save")+'<button class="wide" id="discard">Continue without saving</button>');
    on("discard",()=>{close();fn()});
    $("dialogContent").querySelector("[data-action=keep]").onclick=()=>{close();save()};
  }
  let firstSetup=true;
  function caseSetup(project=null,edit=false){
    CadSetup.open({project,edit,first:firstSetup,training,splints,resume:q=>{
      firstSetup=false;if(edit){lab=null;brush.unit=null;commit(q,q.result?2:0);home();draw()}else start(q);
    },apply:(q,update)=>{
      firstSetup=false;
      if(update){
        lab=null;brush.unit=null;onlySite=true;commit(q,7);home();
      }else start(q,q.demo);
      jump(q.kind==="bridge"&&q.result?2:7);
      if(!q.result&&CadWorksite.region(q))CadWorksite.focus(cam,CadWorksite.region(q));
      scene();
    }});
  }
  function training(){
    dialog("New work order",'<p>Start with your own prepared scan, or choose a practice case. An order contains one restoration or cast.</p>'+
      '<button class="wide primary" id="own">'+icon("folder")+'Import working scan</button>'+
      '<h3 style="margin:20px 0 8px">Scanned anatomy</h3>'+
      (CadSamples.upper?'<button id="posterior" class="wide secondary">16 · Scanned arch with a virtual preparation</button>':"")+
      (CadSamples.incisor?'<button id="anterior" class="wide secondary">21 · Scanned incisor preparation</button>':"")+
      (CadSamples.upper?'<div class="choices" style="margin-top:10px">'+["veneer","bridge","rpd","cast"].map(k=>'<button data-real="'+k+'">'+P.kinds[k]+'</button>').join("")+'</div>':"")+
      (CadSamples.available(11)?'<h3 style="margin:18px 0 8px">Test automatic margins</h3><div class="choices">'+
         [11,21].filter(CadSamples.available).map(n=>'<button data-exercise="'+n+'">Unmarked '+n+'</button>').join("")+'</div>'+
         '<p>Start with a scanned preparation. After detection, compare the proposed margin to the published annotation.</p>':"")+
      '<h3 style="margin:20px 0 8px">Synthetic practice cases</h3><div class="choices">'+
      Object.keys(P.kinds).map(k=>'<button data-demo="'+k+'">'+P.kinds[k]+'</button>').join("")+'</div>'+
      '<p style="margin:16px 0 0">Research only. Use de-identified files. Saved cases include scan geometry and order notes in an unencrypted file.</p>');
    on("own",()=>{close();caseSetup();$("setupMine").click()});
    const load=fn=>{close();task("Preparing case.",()=>{const q=fn();firstSetup=false;start(q);jump(7)})};
    if($("posterior"))on("posterior",()=>load(()=>CadSamples.posterior()));
    if($("anterior"))on("anterior",()=>load(()=>CadIncisor.create(CadSamples.incisor,CadSamples.incisorLine,CadSamples.profiles.get(21).reference)));
    for(const b of $("dialogContent").querySelectorAll("[data-exercise]"))b.onclick=()=>{
      close();task("Opening unmarked preparation.",()=>{firstSetup=false;start(CadSamples.exercise(+b.dataset.exercise));jump(7)})
        .then(()=>{if(p?.raw&&p.sample==="incisor"&&!p.trace)autoDesign()});
    };
    for(const b of $("dialogContent").querySelectorAll("[data-real]"))b.onclick=()=>load(()=>CadSamples.arch(b.dataset.real));
    for(const b of $("dialogContent").querySelectorAll("[data-demo]"))b.onclick=()=>load(()=>P.demo(b.dataset.demo));
  }
  async function download(bytes,name){
    if(!window.oyudentDesktop?.save)throw Error("Desktop save is unavailable. Reopen Oyudent CAD.");
    return window.oyudentDesktop.save(bytes,name);
  }
  const fileName=()=>["Oyudent",p.kind,p.kind==="cast"?"study":p.tooth].join("-");
  function save(){
    task("Packing editable case.",async()=>{
      const before=p,bytes=P.save(before);
      if(!await download(bytes,fileName()+".oycad"))return;
      if(p===before)dirty=false;
      historyUI();notify("Editable case saved.");
    });
  }
  function exportCase(verify=false){
    task("Checking geometry and intersections.",async()=>{
      const bytes=P.exportSTL(p);
      const audit=await window.oyudentDesktop?.auditSTL?.(bytes);
      if(!verify&&!await download(bytes,fileName()+"-research.stl"))return;
      const details=audit?"  "+fmt(audit.area)+" mm²  ·  "+fmt(Math.abs(audit.volume))+" mm³  ·  "+(audit.device||"CPU"):"";
      notify((verify?"Mesh checks passed.":"Research STL saved.")+details);
    });
  }
  function updateCount(){ $("trained").textContent=CadProfile.stats().count }
  function learning(){if(p&&!loading)CadProfile.open({project:p,download,refresh:updateCount})}
  function autoDesign(){
    if(!p||loading||firstSetup)return;
    if(p.kind==="cast"){notify("Use Build cast for study models.");return}
    CadAutoPanel.open({project:p,lab,download,accept:(q,step)=>{
      if(q.raw!==p.raw||q.kind!==p.kind)lab=null;
      brush.unit=null;layers.working.show=true;layers.opposing.show=false;
      commit(q,step);home();jump(step);
      notify(step===2?"Proposal opened. Inspect the margin, contacts and wall map.":"Check the preparation and insertion direction.");
    }});
  }
  on("autoDesign",autoDesign);on("teach",learning);
  CadProfile.ready().then(updateCount).catch(warn);
  function choose(role){
    pendingFile=role;
    $("file").value="";$("file").accept=scanAccept+(role==="open"||role==="donor"?",.oycad":"");$("file").click();
  }
  async function read(file,role){
    if(!file)return;
    await task("Reading local geometry…",async()=>{
      if(role==="donor"&&/\.oycad$/i.test(file.name)){
        if(file.size>CadFile.limits.bytes)throw Error("Case exceeds 256 MiB.");
        const other=P.load(await file.arrayBuffer());
        if(!other.result||other.kind!=="crown")throw Error("Select a completed single-crown case.");
        beginCopy(CadLibrary.exterior(other.result));return;
      }
      if(role==="open"&&file.name.toLowerCase().endsWith(".oycad")){
        if(file.size>CadFile.limits.bytes)throw Error("Case exceeds 256 MiB.");
        const q=P.load(await file.arrayBuffer());firstSetup=false;start(q);return;
      }
      if(file.size>CadImport.limits.bytes)throw Error("Choose a mesh up to 128 MiB.");
      const {mesh,skipped}=CadImport.read(await file.arrayBuffer(),file.name);
      if(role==="opposing"){
        layers.opposing.show=true;commit(P.opposite(p,mesh));notify("Verify the shared bite frame. No automatic registration was applied.");
      }else if(role==="donor"){
        beginCopy(P.work(mesh,p.axis,p.tilt));
      }else{
        const fresh=P.create(mesh,role==="scan"?p.kind:"crown");
        if(role==="scan"&&!p.demo){
          for(const k of ["title","tooth","material","shade","notes","targets"])fresh[k]=p[k];
          if(p.options.units)fresh.options.units=p.options.units;
          if(fresh.kind==="crown")fresh.options.kind=CadAuto.toothForm(p.tooth);
          start(fresh,false);jump(0);
        }else caseSetup(fresh);
        if(skipped)notify(skipped+" zero-area faces skipped.");
      }
    });
  }
  $("file").onchange=()=>read($("file").files[0],pendingFile);
  on("open",()=>confirmReplace(()=>choose("open")));on("new",()=>confirmReplace(()=>caseSetup()));
  on("libraries",()=>openLibraries());
  on("save",save);on("export",()=>exportCase());
  on("order",()=>jump(7));on("rename",()=>{jump(7);$("caseID").select()});
  on("addOpp",()=>choose("opposing"));on("undo",()=>goHistory(true));on("redo",()=>goHistory(false));
  for(const id of ["left","right"]){
    on("toggle"+id[0].toUpperCase()+id.slice(1),()=>{
      const was=$(id).classList.contains("show");dismiss();$(id).classList.toggle("show",!was);
    });
  }
  async function diagnostics(){
    dialog("Desktop system check",'<div class="totals" id="testResults"></div><p id="testStatus" role="status">Testing a synthetic practice scan. Your case will stay open.</p>');
    const status=$("testStatus"),table=$("testResults");
    const add=(key,value)=>{
      const row=document.createElement("div");
      row.className="row";
      for(const text of [key,value]){const cell=document.createElement("span");cell.textContent=text;row.append(cell)}
      table.append(row);
    };
    let run;
    const stop=()=>run?.cancel();
    $("modal").addEventListener("close",stop,{once:true});
    try{
      const host=window.oyudentDesktop;
      if(!host?.save||!host?.auditSTL)throw Error("Native file services are unavailable.");
      add("Desktop",host.platform==="macos"?"macOS":"Windows x64");
      add("Viewport",viewport.gpu?"WebGL 2":"CPU fallback");
      const items=await CadLibraryPanel.profiles();
      if(!status.isConnected||!$("modal").open)return;
      add("Scanned surfaces",items.length);
      const test=P.mark(P.demo("crown"),[]),start=performance.now();
      run=CadAuto.execute(CadAuto.input(test,{items}),(n,title)=>{status.textContent=title+" · "+Math.round(n*100)+"%"});
      const data=await run.promise;
      add("Design engine",data.inline?"Local fallback":"Background worker");
      add("Proposals",data.results.length+" in "+((performance.now()-start)/1000).toFixed(1)+" s");
      const q=CadAuto.restore(test,data,0),bytes=P.exportSTL(q);
      const again=P.exportSTL(P.load(P.save(q)));
      if(bytes.length!==again.length||bytes.some((v,i)=>v!==again[i]))throw Error("Geometry changed when reopening the case.");
      add("Editable case","Reopened · Same STL");
      const faces=new DataView(bytes.buffer,bytes.byteOffset).getUint32(80,true);
      add("Mesh checks",faces.toLocaleString("en-US")+" faces");
      status.textContent="Checking native geometry services";
      const audit=await host.auditSTL(bytes);
      if(audit&&(!(audit.area>0)||!(audit.volume>0)||audit.faces!==faces))throw Error("Native check returned inconsistent geometry.");
      add("Native audit",audit?.device||"Unavailable");
      if(audit)add("Checked volume",fmt(audit.volume)+" mm³");
      status.textContent=(audit?"Practice checks passed.":"Standard mesh checks passed. Metal audit unavailable.")+" No case files were written. This checks software operation only.";
      status.className="checked";
    }catch(e){status.textContent=e.message;status.className="error"}
    finally{$("modal").removeEventListener("close",stop)}
  }
  on("help",()=>dialog("Oyudent CAD · 0.4.0",
    '<button id="systemCheck" class="wide secondary">Run desktop system check</button>'+
    '<p><strong>Bridge.</strong> Select New, Bridge, then Try 44–47 for the scanned example. For your own case, mark two supports or choose Pontic first. Set both supports on the scan in the same order. Click a pontic to change its base and gap. Show bridge recenters the design. Underside hides the scan.</p>'+
    '<p><strong>Check step.</strong> Next runs technical checks. Amber findings need review. Red means the check failed. Scan repair previews changes. Save PLY writes a separate file. Apply repair on the working scan clears the design, sites and margins. Undo restores them.</p>'+
    '<p><strong>Sculpt.</strong> Drag with Morph or switch Movement to Lift / lower. Choose Cusp, Groove, Sharpen or Flatten to refine a copied surface. Restore reverses edits locally. Shift + wheel adjusts radius. Ctrl + wheel changes strength.</p>'+
    '<p><strong>Auto design (A).</strong> Queue working scans or cases, check each FDI number, then compare editable proposals. Only load an opposing scan in the same coordinates. Select Margin to check the detected line. Use Local learning after reviewing your edits.</p>'+
    '<p><strong>Copy a tooth.</strong> After marking a site, use From scan to pick the donor, or From file to open a pre-op arch, single tooth or saved crown. Adjust the rectangle, mirror if appropriate and insert. This transfers the outline and relief while retaining the new preparation.</p>'+
    '<p><strong>Finish line.</strong> Trace at least six points in sequence and double-click the last point. Choose Whole to shift the line on the scan, or Local to nudge only a selected part. Review the result from the sides.</p>'+
    '<p><strong>Begin with New.</strong> Choose a restoration and select the FDI tooth or both ends of a span. Load a working scan and click the target on the preview. Use a non-identifying case code. Confirm millimetre scale, bite coordinates and insertion axis before tracing.</p>'+
    '<p><strong>Design.</strong> Choose Insert tooth at margin. In Anatomy, Drag tooth moves the crown body while the fitting surface stays fixed. Choose a preset before sculpting. In Contacts, use Sweep bite path to compare five positions of the simulated hinge and translation. Inspect the original bite after resetting.</p>'+
    '<p><strong>3D libraries.</strong> Change tooth design opens the active library. Online libraries offers 16 Dundee study teeth from GitHub or a matching offline copy. The selected tooth or its mirrored counterpart appears first. You can also install an .oylib pack or a ZIP of +Z teeth named by FDI. Build your own library from individual tooth meshes. Select a donor to transfer its surface relief onto a crown, bridge unit or partial denture tooth. The case keeps the captured surface. Rebuilding replaces sculpt edits and can be undone.</p>'+
    '<p><strong>Controls.</strong> Drag to orbit, right-drag to pan, scroll to zoom. During sculpting, right-drag orbits. F fits the scan, D focuses the design, I isolates it. Ctrl+Z undoes and Ctrl+Y redoes.</p>'+
    '<p><strong>Save case</strong> stores the unencrypted scans, order, settings, captured anatomy and design. Keep it in approved local storage. Export sends only the full restoration to STL. There is no clinical or manufacturing validation.</p>'+
    '<p><strong>Practice data.</strong> The DenCT arch has a simulated preparation and approximate opposing alignment. The annotated incisor uses a fitted margin. The two unmarked exercises reveal the annotation after detection. Donor teeth come from separate scans. The selected area crops the view around your marked sites. Use Show whole arch for context. FDI numbers alone cannot locate a tooth on an imported scan.</p>'+
    '<button id="legal" class="wide secondary">Data credits and licenses</button>'));
  $("dialogContent").addEventListener("click",e=>{
    if(e.target.id==="systemCheck")return diagnostics();
    if(e.target.id==="legal")dialog("Data credits",
      '<p>University of Dundee, School of Dentistry · Permanent teeth · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/ · Cropped, scaled and reoriented study surfaces. Retain attribution for shared adaptations. See 3D libraries for individual model credits.</p>'+
      '<p>DenCT · Zoltán Dul, 2026 · github.com/ZoliQua/Dental-CBCT-Viewer, public/sample-io. DOI 10.5281/zenodo.23458076. The arches are reoriented. Surface crops provide the study tooth library.</p>'+
      '<p>intellident-ai, 2024 · github.com/intellident-ai/teethPreparationData · teeth 11 and 21. Converted meshes and annotated contours from the public test set.</p>'+
      '<p>'+CadSamples.license+'</p>');
  });
  on("model",()=>{
    if(lab){lab=null;draw();notify("Lab weights cleared. The current shape is unchanged.");return}
    dialog("Crown Trainer model",'<p>Choose a matching .oycrown model. Unlocking it recalculates the current design when a site is available.</p>'+
      '<label class="field">Local model<input type="file" accept=".oycrown" id="weights"></label>'+
      '<label class="field">Passphrase<input type="password" autocomplete="off" id="pass"></label>'+
      '<button id="unlock" class="primary wide">Unlock and apply</button><p class="error" id="modelError"></p>');
    on("unlock",async()=>{
      $("unlock").disabled=true;
      const token=$("pass").value,file=$("weights").files[0],before=p,button=$("unlock");$("pass").value="";
      try{
        const next=await RestorationStudio.unlock(p.kind,file,token);
        if(p!==before||button!==$("unlock")||!$("modal").open)return;
        const generated=guided()?P.generate(p,next):p;
        lab=next;close();commit(generated);
      }catch(e){if($("modelError"))$("modelError").textContent=e.message}
      finally{button.disabled=false}
    });
  });
  function openLibraries(file=null,catalog=false){
    if(!p||loading)return;
    const propose=(pack,item,mirror,unit)=>{
      let next;
      if(p.kind==="bridge"||p.kind==="rpd"){
        const donors=CadSpan.validate({...p.options.donors,[unit]:{name:pack.name,fdi:item.fdi,reference:item.reference,mirror}},p.options.units);
        next={...p,options:{...p.options,donors}};
      }else if(p.kind==="crown"){
        next=withReference(item.reference,"custom",{name:pack.name,fdi:item.fdi},mirror);
      }else throw Error("Open a crown, bridge or partial denture to use this tooth.");
      return guided()?P.generate(next,lab):next;
    };
    CadLibraryPanel.open({file,catalog,project:p,download,unit:brush.unit??(p.kind==="bridge"?ponticIndex:null),preview:guided()?propose:null,apply:(pack,item,mirror,unit)=>{
      const next=propose(pack,item,mirror,unit);
      donorIndex=unit||0;if(p.kind==="bridge"&&unit>0&&unit<p.options.units-1)ponticIndex=unit;
      commit(next,next.result?2:1);layers.working.show=true;layers.opposing.show=false;home();draw();
      notify("Applied FDI "+item.fdi+" from "+pack.name+" to "+(p.kind==="crown"?"crown "+p.tooth:"unit "+(unit+1))+".");
    }});
  }
  function withReference(reference,donor,library=null,mirror=false){
    const next={...p,options:{...p.options,reference,donor,library,mirror,shiftX:0,shiftY:0,blend:1,contour:reference?.7:0}};
    if(library){
      const i=library.fdi%10;
      next.options.kind=i<=2?"incisor":i===3?"canine":i<=5?"premolar":i===6&&library.fdi>30?"five":"molar";
    }
    return next;
  }
  function regenerate(next=p){
    const old=p.result;
    const result=P.generate(next,lab);
    commit(result,2);layers.working.show=p.kind!=="cast";layers.opposing.show=false;
    if(p.kind==="bridge"){layers.working.value=Math.min(42,layers.working.value||42);layers.design.value=100}
    if(!old){home();$("right").scrollTop=0}draw();
  }
  function jump(next){
    if(!visibleStages().includes(next))return;
    const route=CadChecks.route(p,next);next=route.step;
    if(route.hint)notify(route.hint,true);
    resetInspect();stage=next;layers.margin.show=stage===1;
    layers.design.show=!!p.result&&![1,5].includes(stage);
    layers.working.show=stage!==3||p.kind!=="cast";layers.opposing.show=false;
    if(p.kind==="cast"&&[2,4].includes(next)&&p.result)layers.working.show=false;
    if(next===1){
      tool=p.trace?"edit":p.sites.length===P.siteCount(p.kind)?"orbit":"site";preset("top");
      if(p.trace){cam.center=p.trace.center;cam.zoom=1;cam.span=18;cam.x=cam.y=0}
    }
    if(next===5)preset("top");
    if(p.kind==="bridge"&&[1,5].includes(next)){
      layers.working.show=true;layers.working.value=100;
      if(onlySite&&CadWorksite.region(p))CadWorksite.focus(cam,CadWorksite.region(p));
    }
    if(next===3){focus();tool="add";layers.design.value=100}
    if(p.kind==="bridge"&&p.result&&[7,3,4,6].includes(next)){
      layers.working.value=Math.min(42,layers.working.value||42);layers.design.value=100;
    }
    if(next===2&&p.result){
      if(p.kind==="bridge"){layers.working.value=Math.min(layers.working.value||42,42);layers.design.value=100}
      home();
    }
    if(next===2&&!p.result&&p.kind==="bridge"&&guided()){
      try{regenerate()}catch(e){bridgeError=e.message;warn(e)}
    }
    if(next===6&&p.opposing)attempt(()=>analyze("gap"));
    $("right").scrollTop=0;draw();dismiss();
    if(matchMedia("(max-width:720px)").matches)$("right").classList.add("show");
  }
  $("steps").onclick=e=>{const b=e.target.closest("button");if(b)jump(+b.dataset.stage)};
  // Advance only after checking the actual input to the next operation.
  // Optional bite and ambiguous scan findings are warnings, never auto-edits.
  on("next",()=>{
    if(loading)return;
    if(stage===4)return exportCase();
    if(stage===1&&!guided())return attempt(()=>p.kind==="crown"?command("suggest"):selectTool("site"));
    const q=p,i=stage;
    task("Checking "+steps()[i]+"…",async()=>{
      try{
        if(!p.result&&(i===1||i===2||i===5&&p.kind==="cast")){
          if(i===5&&!checkFor(i))record(checkOwner(p,i),i,CadChecks.inspect(p,i));
          regenerate();
          if(i===1)record(checkOwner(p,i),i,CadChecks.inspect(p,i));
          return;
        }
        if(i===0){
          if(!scanChecks.has(p.raw)||scanChecks.get(p.raw).error)stats(p.raw,CadRepair.inspect(p.raw));
          if(p.other&&!scanChecks.has(p.other))stats(p.other,CadRepair.inspect(p.other));
        }else if(!checkFor(i)||checkFor(i).error)record(checkOwner(p,i),i,CadChecks.inspect(p,i));
        const r=checkFor(i),other=i===0&&scanChecks.get(p.other);
        const flow=visibleStages();jump(flow[flow.indexOf(i)+1]);
        if(i===0&&(r?.review||other?.review))notify("Scan issues found. Open Auto fix model to inspect before applying any changes.",true);
        else if(r?.review)notify(r.detail,true);
      }catch(e){
        if(i===0){scanChecks.set(q.raw,{title:"Scan error",error:true,detail:e.message})}
        else record(checkOwner(q,i),i,{title:"Needs attention",error:true,detail:e.message});
        if(p.kind==="bridge")bridgeError=e.message;
        warn(e);draw();
      }
    });
  });
  on("changeOrder",()=>caseSetup(p,true));
  $("chart").onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    if(p.kind==="bridge"&&stage!==3)return attempt(()=>command("unit-"+b.dataset.index));
    if(p.result&&["bridge","rpd"].includes(p.kind)){
      brush.unit=+b.dataset.index;jump(3);notify("Brush limited to FDI "+b.textContent+".");
    }else if(CadWorksite.region(p)){onlySite=true;CadWorksite.focus(cam,CadWorksite.region(p));draw()}
    else caseSetup(p,true);
  };
  on("onlySite",()=>{
    onlySite=!onlySite;
    if(onlySite&&CadWorksite.region(p))CadWorksite.focus(cam,CadWorksite.region(p));
    else viewport.fit(p.scan);
    draw();
  });
  function changeDirection(axis,tilt){
    const next=P.reset(p,p.kind,axis,tilt);next.options=p.options;
    layers.design.show=false;layers.working.show=true;
    commit(next,5);viewport.fit(p.scan);preset("top");scene();
    notify("Axis applied to both scans. Mark the site again before generating.");
  }
  function updateParameter(key,value){
    if(key==="ponticGap")return changePontic({clearance:value});
    if(key.startsWith("donor-"))return changeDonor({[key.slice(6)]:value});
    if(key==="sectorRadius"){sectorRadius=value;return}
    if(key in brush){brush[key]=value;return}
    if(key in crop){crop[key]=value;scene();return}
    if(key in adjust){adjust[key]=value;return}
    if(stage===6&&key in pose){
      changeBite({[key]:value});
      return;
    }
    if(key==="pitchX"||key==="pitchY"){
      const tilt=p.tilt.slice();tilt[key==="pitchX"?0:1]=value;changeDirection(p.axis,tilt);return;
    }
    if(key==="slice"){slicePosition=value;cut();return}
    const next={...p,options:{...p.options,[key]:value}};
    if(key==="units"){
      brush.unit=null;
      if(p.options.donors)next.options.donors=Object.fromEntries(Object.entries(p.options.donors).filter(([i])=>+i<value));
    }
    if(p.result)regenerate(next);else commit(next,2);
  }
  $("inspector").oninput=e=>{
    const key=e.target.dataset.range;
    if(key){tint(e.target);$("n-"+key).value=e.target.value;if(key==="slice"){slicePosition=+e.target.value;cut()}}
  };
  $("inspector").onchange=e=>attempt(()=>{
    const el=e.target,key=el.dataset.select,k=el.dataset.input||el.dataset.range;
    if(k){
      if(!el.value||!el.validity.valid)throw Error("Choose a value within the displayed slider range.");
      updateParameter(k,+el.value);if($("r-"+k)){$("r-"+k).value=el.value;tint($("r-"+k))}
    }else if(key==="axis")changeDirection(el.value,[0,0]);
    else if(key==="ponticForm")changePontic({form:el.value});
    else if(key==="falloff")falloff=el.value;
    else if(key==="grabPlane")grabPlane=el.value;
    else if(key==="donorIndex"){donorIndex=+el.value;draw()}
    else if(el.id==="donorMirror")changeDonor({mirror:el.checked});
    else if(key==="copyUnit")copyUnit=+el.value;
    else if(el.id==="copyMirror")copyMirror=el.checked;
    else if(key==="unit")brush.unit=el.value==="all"?null:+el.value;
    else if(key==="donor"){
      if(p.options.reference){
        const off=el.value==="generic",next={...p,options:{...p.options,blend:off?0:1,contour:off?0:.8}};
        if(p.result)regenerate(next);else commit(next,2);
      }
    }
    else if(el.id==="mirror")updateParameter("mirror",el.checked);
    else if(key==="material"||["caseID","shadeID","notes"].includes(el.id)){
      const prop=key||{caseID:"title",shadeID:"shade",notes:"notes"}[el.id];
      remember();p={...p,[prop]:el.value.trim()||(prop==="title"?"Untitled case":"")};historyUI();
    }else if(key)updateParameter(key,key==="kind"?el.value:+el.value);
  });
  function pivot(){return p.trace?.center||CadView.bounds(p.result.mesh).center}
  function changeBite(values){
    const next={...pose,...values};
    const jaw=CadWorksite.articulate(p.opposing,pivot(),next);
    pose=next;posed=jaw;
    const show=layers.opposing.show;
    if(mode==="gap")analyze("gap");
    layers.opposing.show=show||mode!=="gap";draw();
  }
  function analyze(type){
    let value=null;
    if(type==="wall")value=CadAnalysis.thickness(p.result);
    if(type==="near")value=CadContacts.proximal(p.result,p.scan,p.trace);
    if(type==="gap"){
      if(!p.opposing)throw Error("Load an aligned opposing scan first.");
      value=CadAnalysis.clearance(p.result.mesh,posed||p.opposing,p.result);
    }
    mode=type;map=value?{...value,mode:type}:null;ruler=[];clip=null;tool="orbit";
    if(value){
      layers.design.show=true;layers.design.value=100;layers.opposing.show=false;
      if(!value.count)notify("No samples in range. Check orientation, alignment and site.",true);
    }
    draw();
  }
  function cut(){
    const b=CadView.bounds(p.result.mesh);
    clip={axis:sliceAxis,value:b.lo[sliceAxis]+slicePosition*.01*b.size[sliceAxis],sign:sliceSide};
    scene();
  }
  function changeDonor(patch){
    const source=p.options.donors?.[donorIndex];
    if(!source)throw Error("Choose a copied unit first.");
    const donors={...p.options.donors};
    if(patch)donors[donorIndex]={...source,...patch};
    else delete donors[donorIndex];
    const next={...p,options:{...p.options,donors:CadSpan.validate(donors,p.options.units)}};
    if(p.result)regenerate(next);else commit(next,2);
  }
  function changePontic(change,all=false){
    const o=p.options,shape={...P.ponticAt(o,ponticIndex),...change};
    const pontics={...o.pontics,[ponticIndex]:shape};
    if(all)for(let i=1;i<o.units-1;i++)pontics[i]={...shape};
    const next={...p,options:{...o,pontics}};
    const previous=p.result,built=guided()?P.generate(next,lab):next;
    commit(built,stage===7||!built.result?stage:2);
    if(built.result){layers.design.show=true;layers.design.value=100;layers.working.value=Math.min(42,layers.working.value);if(!previous)home()}
    draw();
  }
  function command(key){
    if(key.startsWith("unit-")){
      const i=+key.slice(5);
      if(i>0&&i<p.options.units-1){
        ponticIndex=i;donorIndex=i;brush.unit=i;
        if(![7,2].includes(stage)&&p.result)jump(2);else draw();
        $("right").scrollTop=0;
        notify("Pontic "+CadOrder.targets(p)[i]+" selected.");
      }else if(p.result){brush.unit=i;jump(3);notify("Sculpting support "+CadOrder.targets(p)[i]+".")}
      else{jump(1);selectTool("site");notify("Pick the first support, then the last one.")}
      return;
    }
    if(strokes.includes(key))return selectTool(key);
    if(["site","manual","edit","add","remove","smooth","measure","whole","sector"].includes(key))return selectTool(key);
    if(key.startsWith("step-")){moveStep=+key.slice(5);draw();return}
    if(key.startsWith("nudge-"))return moveLine(key.slice(6,-1),key.endsWith("+")?moveStep:-moveStep);
    if(key.startsWith("shape-")){
      const style=CadAnatomy.presets[key.slice(6)];
      const next={...p,options:{...p.options,...style.options}};
      return guided()?regenerate(next):commit(next,2);
    }
    if(["none","near","wall","gap"].includes(key))return analyze(key);
    if(["X","Y","Z"].includes(key)){
      sliceAxis="XYZ".indexOf(key);slicePosition=50;sliceSide=1;
      mode="none";map=null;tool="orbit";ruler=[];cut();draw();return;
    }
    switch(key){
      case "repair":repairPanel();break;
      case "repick":bridgeError="";jump(1);selectTool("site");break;
      case "samePontics":changePontic({},true);break;
      case "editBridge":jump(2);break;
      case "showBridge":case "underside":
        jump(2);isolated=key==="underside";layers.design.show=true;layers.design.value=100;
        layers.working.value=35;layers.working.show=true;focus();cam.tilt=isolated?-Math.PI/2:1.05;
        $("viewTitle").textContent=isolated?"Underside":"Bridge";draw();break;
      case "buildBridge":if(guided())regenerate();else jump(1);break;
      case "sculptUnit":brush.unit=ponticIndex;jump(3);selectTool("grab");break;
      case "morphDonor":brush.unit=donorIndex;jump(3);selectTool("grab");break;
      case "morph":brush.unit=null;jump(3);selectTool("grab");break;
      case "removeDonor":changeDonor(null);break;
      case "resetDonor":changeDonor(Object.fromEntries(Object.entries(CadSpan.donorParams).map(([k,v])=>[k,v[4]])));break;
      case "auto":autoDesign();break;
      case "learn":learning();break;
      case "survey":
        survey=survey?null:{...CadSurvey.map(p.scan),mode:"survey"};draw();break;
      case "fromView":{
        const v=CadView.basis(cam.yaw,cam.tilt)[2],roll=Math.asin(-v[0]),pitch=Math.atan2(v[1],v[2]);
        const tilt=[pitch,roll].map(n=>Math.round(n*180/Math.PI));
        if(tilt.some(v=>Math.abs(v)>70))throw Error("Choose the closest bite direction first, then fine-tune the view within 70°.");
        changeDirection(p.axis,tilt);break;
      }
      case "practice":confirmReplace(training);break;
      case "scan":confirmReplace(()=>choose("scan"));break;
      case "opposing":choose("opposing");break;
      case "clearOpp":commit(P.opposite(p,null));break;
      case "suggest":{
        if(p.kind==="crown"){
          const found=p.sites[0]||CadPrep.find(p.scan,{tooth:p.tooth,limit:1})[0]?.center;
          if(!found)throw Error("Pick the center of the preparation or review the insertion axis.");
          const line=CadPrep.trace(p.scan,found);commit(P.mark(p,[line.center],line),1);
        }else commit(P.suggest(p),1);
        onlySite=true;if(p.kind==="bridge"){regenerate();break}jump(1);if(!p.trace){tool="orbit";CadWorksite.focus(cam,CadWorksite.region(p));draw()}break;
      }
      case "finish":{
        const trace=CadCrown.manual(p.scan,p.sites[0],manual);
        commit(P.mark(p,[trace.center],trace),1);tool="edit";layers.margin.show=true;draw();
        notify("Margin closed. Adjust the line or insert a tooth.");break;
      }
      case "backPoint":lastPoint=null;manual.pop();draw();break;
      case "place":selectTool("place");break;
      case "centerDesign":regenerate({...p,options:{...p.options,moveMD:0,moveBL:0}});break;
      case "seat":if(p.result)jump(2);else regenerate();focus();scene();break;
      case "changeOrder":caseSetup(p,true);break;
      case "restart":{const next=CadOrder.reset(p,p.kind,CadOrder.targets(p));lab=null;brush.unit=null;commit(next,0);home();jump(0);break}
      case "online":openLibraries(null,true);break;
      case "insertCopy":applyCopy();break;
      case "preop":applyCopy(CadSamples.profiles.get(16).reference);break;
      case "home":home();scene();break;
      case "top":preset("top");break;
      case "generate":regenerate();break;
      case "pickSite":jump(1);break;
      case "libraries":openLibraries();break;
      case "resetDonors":updateParameter("donors",{});break;
      case "donorFile":choose("donor");break;
      case "donorSite":beginCopy(p.scan);break;
      case "cancelDonor":referenceMesh=null;home();selectTool("orbit");break;
      case "verify":exportCase(true);break;
      case "flip":sliceSide*=-1;cut();break;
      case "uncut":clip=null;draw();break;
      case "showBite":layers.opposing.show=!layers.opposing.show;isolated=false;draw();break;
      case "resetBite":pose={vertical:0,side:0,forward:0,angle:0,arm:80};posed=null;analyze("gap");break;
      case "moveLeft":case "moveRight":case "moveFront":case "openJaw":
        changeBite({side:key==="moveLeft"?-2:key==="moveRight"?2:0,forward:key==="moveFront"?2:0,vertical:0,angle:key==="openJaw"?4:0});
        layers.opposing.show=true;draw();break;
      case "travel":{
        map=CadWorksite.travel(p.result,p.opposing,pivot(),pose);
        mode="gap";clip=null;layers.design.show=true;layers.opposing.show=false;draw();
        notify("Five-position minimum shown. Adapt applies only at the end position.");break;
      }
      case "adapt":{
        const a=CadContacts.adapt(p.result,posed||p.opposing,{base:p.base,gap:adjust.target,limit:adjust.limit,minWall:adjust.minWall});
        if(a.changed){remember();p={...p,result:a.result,sculpted:true}}
        analyze("gap");notify(a.changed?a.changed+" vertices reduced · Up to "+fmt(a.maxReduction)+" mm":"No eligible reduction in this position. Check gap and wall limits.");break;
      }
      case "original":{
        const api=p.kind==="crown"?CadCrown:RestorationEdits;
        const fresh=P.generate(p);
        commit({...p,sculpted:false,result:api.resume(fresh.result,p.base,p.base)},3);
        break;
      }
    }
  }
  $("inspector").onclick=e=>{
    const b=e.target.closest("[data-action]");if(b)attempt(()=>command(b.dataset.action));
  };
  function selectTool(key){
    if(key==="section"){
      if(clip){clip=null;draw();return}
      jump(4);command("X");return;
    }
    if(key==="manual"&&!p.sites.length){tool="manualCenter";layers.working.show=true;layers.design.show=false;draw();notify("Pick the preparation center first. Then place points on the margin.");return}
    if(tool==="donor"&&key!=="donor"){referenceMesh=null;layers.design.show=!!p.result;home()}
    if(key==="measure"){map=null;mode="none";ruler=[]}
    else ruler=[];
    if(key==="manual"||tool==="manual"){manual=[];lastPoint=null}
    if(key!=="sector")sector=null;
    if(key==="place"){
      if(!p.result||p.kind!=="crown")return;
      focus();preset("top");map=clip=null;mode="none";
      layers.design.show=true;layers.design.value=100;layers.margin.show=true;layers.opposing.show=false;
    }
    if(tool==="place"&&key!=="place")layers.margin.show=false;
    if(key==="site"){onlySite=false;layers.working.value=100;viewport.fit(p.scan);preset("top")}
    if(["manual","site","edit","donor","sector","whole"].includes(key)){
      layers.working.show=true;layers.design.show=false;layers.opposing.show=false;isolated=false;
    }
    if(strokes.includes(key)){layers.design.show=true;layers.design.value=100;layers.opposing.show=false}
    tool=key;draw();dismiss();
  }
  $("tools").onclick=e=>{
    const b=e.target.closest("button");if(b)attempt(()=>selectTool(b.dataset.tool));
  };
  $("objects").onclick=e=>{
    const key=e.target.closest("[data-eye]")?.dataset.eye;if(!key)return;
    const l=layers[key];l.show=isolated&&key!=="design"?true:!l.show;
    if(!l.value)l.value=100;
    isolated=false;objects();scene();
  };
  $("objects").oninput=e=>{
    const key=e.target.dataset.layer,l=layers[key];
    l.show=true;l.value=+e.target.value;isolated=false;tint(e.target);
    $(key+"Val").textContent=l.value+"%";scene();
  };
  $("objects").onchange=objects;
  on("reveal",()=>{for(const l of Object.values(layers)){l.show=true;if(!l.value)l.value=100}isolated=false;objects();scene()});
  on("solo",()=>{isolated=!isolated;layers.design.show=true;layers.design.value=100;objects();scene()});
  on("shade",()=>{ivory=!ivory;scene()});
  on("fullscreen",async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{notify("Use the window maximize button for this display.")}
  });
  on("fit",()=>{if(!referenceMesh)onlySite=false;viewport.fit(referenceMesh||p.scan);draw()});
  on("focus",()=>{focus();scene()});
  const views={home:["Oblique",.29,.82],top:["Occlusal",0,Math.PI/2],front:["Front",0,0],
    back:["Back",Math.PI,0],left:["Left",-Math.PI/2,0],right:["Right",Math.PI/2,0],bottom:["Intaglio",0,-Math.PI/2]};
  function preset(key){
    const [title,yaw,tilt]=views[key];cam.yaw=yaw;cam.tilt=tilt;
    $("viewTitle").textContent=title;$("presets").hidden=true;viewport.update();
  }
  $("presets").innerHTML=Object.entries(views).map(([k,[label]])=>'<button data-view="'+k+'">'+label+'</button>').join("");
  on("orientation",()=>$("presets").hidden=!$("presets").hidden);
  $("presets").onclick=e=>{
    const k=e.target.dataset.view;if(k)preset(k);
  };
  document.addEventListener("pointerdown",e=>{if(!e.target.closest(".camera"))$("presets").hidden=true});
  const screen=$("view"),coords=e=>{const r=screen.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  function pick(x,y,role){
    const hit=viewport.pick(x,y);
    if(!hit||role&&role!==hit.role)throw Error("Pick an exposed point on the "+(role==="design"?"restoration":role==="working"?"working scan":"visible surface")+".");
    return hit.point;
  }
  function clickAt(x,y){
    if(tool==="measure"){
      const pt=pick(x,y);if(ruler.length===2)ruler=[];
      ruler.push(pt);scene();return;
    }
    if(tool==="manualCenter"){
      const pt=pick(x,y,"working");commit(P.mark(p,[pt]),1);onlySite=true;
      CadWorksite.focus(cam,CadWorksite.region(p));selectTool("manual");return;
    }
    if(!["site","manual","edit","donor","sector"].includes(tool))return;
    const pt=pick(x,y,"working");
    if(tool==="donor"){
      donorPoint=pt;draw();
      notify("Adjust the outline, then insert the copy.");
    }else if(tool==="sector"){
      sector=p.trace.ring.reduce((best,v)=>distance(v,pt)<distance(best,pt)?v:best);
      draw();
    }else if(tool==="site"){
      const sites=p.sites.length===P.siteCount(p.kind)?[pt]:p.sites.concat([pt]);
      const next=P.mark(p,sites);
      if(p.kind==="crown"){
        try{commit(P.suggest(next),1);tool="edit";onlySite=true;CadWorksite.focus(cam,CadWorksite.region(p));draw()}
        catch{commit(next,1);notify("Center marked. No continuous shoulder was found. Try manual tracing or pick a new center.",true)}
      }else{
        onlySite=sites.length===P.siteCount(p.kind);
        commit(next,1);
        if(guided()){tool="orbit";CadWorksite.focus(cam,CadWorksite.region(p));draw();if(p.kind==="bridge")regenerate()}
      }
    }else if(tool==="manual"){
      if(!manual.length&&p.trace)commit(P.mark(p,p.sites),1,false);
      tool="manual";
      const result=CadWorksite.manualClick(manual,pt,lastPoint,{x,y,time:performance.now()});
      lastPoint=result.last;
      if(result.end&&manual.length>=6)command("finish");
      else{draw();if(result.end)notify("Place at least six points before closing.",true)}
    }
    else if(tool==="edit"){
      const trace=CadCrown.edit(p.trace,pt);commit(P.mark(p,p.sites,trace),1,false);
    }
  }
  function brushAt(x,y){
    const hit=viewport.pick(x,y);
    if(!hit||hit.role!=="design")return;
    const stroke={...brush,center:hit.point,mode:tool,falloff};
    const next=CadMorph.modes.includes(tool)?CadMorph.apply(p,stroke):P.sculpt(p,stroke);
    if(next===p)return;
    if(!drag.edited){remember();drag.edited=true}
    p=next;scene();historyUI();
  }
  function morphDrag(d,x,y){
    const dy=y-d.y,delta=grabPlane==="lift"?(d.from.kind==="veneer"?[0,-d.from.options.face*dy/viewport.scale,0]:[0,0,-dy/viewport.scale]):
      CadMorph.drag(x-d.x,dy,viewport.scale,d.yaw,d.tilt);
    return CadMorph.apply(d.from,{...brush,mode:"grab",center:d.center,delta,falloff});
  }
  screen.oncontextmenu=e=>e.preventDefault();
  screen.onpointerdown=e=>{
    if(drag||!p||loading)return;
    dismiss();if(e.isTrusted)screen.setPointerCapture(e.pointerId);
    const [x,y]=coords(e);
    const grab=tool==="grab"&&!e.button&&!e.shiftKey;
    const paint=!grab&&strokes.includes(tool)&&!e.button&&!e.shiftKey;
    const place=tool==="place"&&!e.button&&!e.shiftKey&&viewport.pick(x,y)?.role==="design";
    const pan=e.button===1||e.shiftKey||tool==="pan"||e.button===2&&!strokes.includes(tool);
    drag={id:e.pointerId,x,y,px:cam.x,py:cam.y,yaw:cam.yaw,tilt:cam.tilt,paint,pan,place,
      click:!e.button&&!e.shiftKey,moved:false,last:[x,y]};
    if(grab){
      const hit=viewport.pick(x,y);
      if(hit?.role!=="design"){drag=null;notify("Start on an exposed tooth surface. Use I to isolate the design.");return}
      drag.grab=true;drag.center=hit.point;drag.from=p;
    }
    if(paint)attempt(()=>brushAt(x,y));
  };
  screen.onpointermove=e=>{
    const [x,y]=coords(e);
    if(strokes.includes(tool)){
      const b=$("brush");b.hidden=false;b.style.left=x+"px";b.style.top=y+"px";
      b.style.width=b.style.height=brush.radius*viewport.scale*2+"px";
    }
    if(!drag||e.pointerId!==drag.id)return;
    const dx=x-drag.x,dy=y-drag.y;
    if(Math.hypot(dx,dy)>3)drag.moved=true;
    if(drag.grab){
      if(!drag.moved||performance.now()-(drag.frame||0)<35)return;
      drag.frame=performance.now();
      try{const q=morphDrag(drag,x,y);drag.proposal=q===drag.from?null:q}catch{drag.proposal=null}
      scene();return;
    }
    if(drag.place){
      if(!drag.moved||performance.now()-(drag.frame||0)<70)return;
      drag.frame=performance.now();
      try{
        const options=CadWorksite.placement(p.options,dx,dy,viewport.scale,cam.yaw);
        drag.proposal=P.generate({...p,options},lab);scene();
      }catch{drag.proposal=null;scene()}
      return;
    }
    if(drag.paint){
      if(Math.hypot(x-drag.last[0],y-drag.last[1])>=Math.max(3,.23*brush.radius*viewport.scale)){
        drag.last=[x,y];attempt(()=>brushAt(x,y));
      }
    }else if(drag.moved){
      if(drag.pan){cam.x=drag.px+dx;cam.y=drag.py+dy}
      else if(tool==="edit"&&drag.click){
        const pt=viewport.pick(x,y,"working")?.point;
        if(!pt)return;
        try{
          const trace=CadCrown.edit(p.trace,pt);
          if(!drag.edited){remember();drag.edited=true}
          p=P.mark(p,p.sites,trace);scene();
        }catch{ /* Unsupported samples leave the last valid line in place. */ }
      }else{
        cam.yaw=drag.yaw-dx*.009;cam.tilt=Math.min(Math.PI/2,Math.max(-Math.PI/2,drag.tilt+dy*.009));
        $("viewTitle").textContent="Custom";
      }
      viewport.update();
    }
  };
  screen.onpointerup=e=>{
    if(!drag||e.pointerId!==drag.id)return;
    const d=drag;drag=null;
    if(d.grab){
      if(d.moved&&p===d.from)attempt(()=>{
        const next=morphDrag(d,...coords(e));
        if(next===p){notify("Pick an editable surface inside the selected unit.");return}
        commit(next,3,false);
        notify("Morph · "+next.result.edit.changed+" vertices moved. Check thickness and contacts.");
      });
      else notify("Drag to move the selected patch.");
      draw();return;
    }
    if(d.place){
      if(d.moved)attempt(()=>{
        const [x,y]=coords(e);
        const options=CadWorksite.placement(p.options,x-d.x,y-d.y,viewport.scale,cam.yaw);
        if(options.moveMD===p.options.moveMD&&options.moveBL===p.options.moveBL)return;
        const next=P.generate({...p,options},lab);
        commit(next,2,false);notify("Crown position updated. Check contacts.");
      });
      draw();return;
    }
    if(d.edited)draw();
    else if(d.paint)notify("Paint on an exposed, editable part of the restoration.");
    else if(!d.moved&&d.click)attempt(()=>clickAt(...coords(e)));
  };
  screen.onpointercancel=screen.onlostpointercapture=()=>{if(drag){drag=null;draw()}};
  screen.onpointerleave=()=>$("brush").hidden=true;
  screen.addEventListener("wheel",e=>{
    e.preventDefault();
    if(strokes.includes(tool)&&(e.shiftKey||e.ctrlKey||e.metaKey)){
      if(e.shiftKey)brush.radius=Math.min(5,Math.max(.3,Math.round(brush.radius*10-Math.sign(e.deltaY))/10));
      else if(tool!=="grab")brush.strength=Math.min(.5,Math.max(.01,Math.round(brush.strength*100-Math.sign(e.deltaY))/100));
      inspector();$("brush").style.width=$("brush").style.height=brush.radius*viewport.scale*2+"px";
      return;
    }
    const [x,y]=coords(e),z=cam.zoom;
    cam.zoom=Math.min(36,Math.max(.1,z*Math.exp(-.0014*e.deltaY)));
    cam.x+=(1-cam.zoom/z)*(x-screen.clientWidth/2-cam.x);
    cam.y+=(1-cam.zoom/z)*(y-screen.clientHeight/2-cam.y);viewport.update();
    $("brush").hidden=true;
  },{passive:false});
  window.addEventListener("keydown",e=>{
    if(CadSplintUI.active||!p||loading||document.querySelector("dialog[open]")||/SELECT|INPUT|TEXTAREA/.test(e.target.tagName))return;
    const k=e.key.toLowerCase();
    if(e.ctrlKey||e.metaKey){
      const id={s:"save",o:"open",z:e.shiftKey?"redo":"undo",y:"redo"}[k];
      if(id){e.preventDefault();$(id).click()}
    }else if(k==="escape"){dismiss();selectTool("orbit")}
    else if(k==="a")autoDesign();
    else if(k==="enter"&&tool==="manual")attempt(()=>command("finish"));
    else if(["f","i","d"].includes(k))$({f:"fit",i:"solo",d:"focus"}[k]).click();
  });
  window.addEventListener("beforeunload",e=>{if(dirty&&!window.oyudentDesktop){e.preventDefault();e.returnValue=""}});
  window.ondragover=e=>{e.preventDefault();if(CadSplintUI.active)return;$("drop").hidden=!!document.querySelector("dialog[open]")};
  window.ondragleave=e=>{if(!e.relatedTarget)$("drop").hidden=true};
  window.ondrop=e=>{
    e.preventDefault();$("drop").hidden=true;
    const file=e.dataTransfer.files[0];
    if(loading||!file||document.querySelector("dialog[open]")||CadSplintUI.active)return;
    if(/\.(oylib|zip)$/i.test(file.name))openLibraries(file);
    else confirmReplace(()=>read(file,"open"));
  };
  function splints(){
    CadSplintUI.open({download,icon,restorationDirty:()=>dirty,exit:()=>{
      if(firstSetup)caseSetup();else draw();
    }});
  }
  on("switchSplint",splints);
  (async()=>{
    try{
      await CadSamples.init();
      start(CadSamples.upper?CadSamples.natural():P.mark(P.demo(),[]));
      if(CadSamples.upper)splints();else caseSetup();
    }catch(e){
      console.error(e);start(P.mark(P.demo(),[]));warn(e);caseSetup();
    }finally{$("initial").hidden=true}
  })();
})();
