"use strict";
function createBitePanel(sync,redraw) {
  let worker,revision=0,reviewed,files={},pending={},errors={};
  let step=0,timer,frame=0;
  const pose=()=>reviewed?.review.poses?.[step];
  const moving=()=>$("motionCheck").checked;
  function stop(pause=false) {
    clearInterval(timer);timer=null;
    if(!pause) frame=0;
    $("playBite").textContent=pause?"Resume":"Play steps";
  }
  function controls() {
    $("motionParams").hidden=$("motionAxes").hidden=!moving();
    $("staticHint").hidden=moving();
  }
  const source=()=>$("guardSource").value;
  const registered=()=>source()==="registered";
  const demo=()=>source()==="demo" || (registered() && !!(arches.upper?.demo && arches.lower?.demo));
  const mm=n=>(Math.abs(n)<.0005?0:n).toFixed(3)+" mm";
  function reset() {
    files={};pending={};errors={};
    $("confirmPair").checked=false;
    $("biteUpper").value=$("biteLower").value="";
  }
  function setup(guard) {
    const teaching=!!(arches.upper?.educational && arches.lower?.educational);
    const shared=$("guardSource").querySelector?.('option[value="registered"]');
    if(shared)shared.disabled=teaching;
    const single=$("guardSource").querySelector?.('option[value="single"]');
    if(single){
      const mn=new URLSearchParams(location.search).get("lang")==="mn";
      single.textContent=teaching?(mn?"DenCT · Нэг нум":"DenCT · Single arch"):
        (mn?"Тааруулсан STL · Нэг нум":"Aligned STL · single arch");
    }
    if(teaching && registered())$("guardSource").value="single";
    const example=guard && teaching && source()==="single";
    const paired=guard && source()!=="single";
    controls();
    $("studioInput").hidden=paired || example;
    $("singleHint").hidden=paired || example;
    $("biteParams").hidden=$("opposingToggle").hidden=!paired;
    $("biteFiles").hidden=!paired || demo();
    $("separateFiles").hidden=registered();
    $("registeredInfo").hidden=!guard || !registered();
    $("splintContext").hidden=true;
    $("wrapControl").hidden=$("detailControl").hidden=!paired && !example;
    const wrapHint=$("wrapControl").querySelector?.(".hint");
    if(wrapHint)wrapHint.hidden=example;
    $("registrationLabel").textContent="Shared oral bite";
    $("registrationDetail").textContent="Open upper and lower full-arch STLs in one bite coordinate system. Review both alignments first.";
    $("buildShell").textContent=paired?"Auto-adjust & check":"Rebuild";
    $("confirmPair").disabled=!files.upper || !files.lower;
    $("biteInputs").textContent=["upper","lower"].map(k=>k+" "+(errors[k] || (pending[k]?"loading":files[k]?"loaded":"needed"))).join(" · ");
    return paired;
  }
  function configure(){
    reset();
    $("motionCheck").checked=true;
    $("shellShape").open=source()==="single";
    $("shellDetail").value=100;
    $("shellFull").checked=true;
    $("showOpposing").checked=source()==="files";
    $("referenceToggle").checked=true;
    $("referenceShell").checked=true;
    $("biteLift").value=demo() || registered()?1.2:0;
    for(const id of ["biteForward","biteLateral","biteDrop"]) $(id).value=$(id).defaultValue;
    if(demo()) for(const id of ["shellTrim","shellWall","shellGap","biteGap","biteWall"]) $(id).value=$(id).defaultValue;
  }
  $("guardSource").onchange=()=>{configure();sync();};
  $("clearBite").onclick=()=>{reset();sync();};
  $("confirmPair").onchange=sync;
  $("showOpposing").onchange=()=>{$("referenceToggle").checked=false;redraw();};
  $("referenceToggle").onchange=()=>{
    stop();
    if($("referenceToggle").checked)$("showOpposing").checked=false;
    redraw();
  };
  $("referenceShell").onchange=redraw;
  $("referenceAlpha").oninput=()=>{
    $("referencePercent").textContent=$("referenceAlpha").value+"%";redraw();
  };
  for(const key of ["upper","lower"]) {
    $(key==="upper"?"biteUpper":"biteLower").onchange=async event=>{
      const file=event.target.files[0];
      if(!file) return;
      event.target.value="";
      const ticket=pending[key]={};
      delete files[key];delete errors[key];
      $("confirmPair").checked=false;
      sync();
      try {
        if(!/\.stl$/i.test(file.name) || file.size>100e6) throw Error("Use an STL up to 100 MB.");
        const buf=await file.arrayBuffer();
        if(pending[key]!==ticket) return;
        const scan=Oral.read(buf,"stl",true);
        if(!scan.mesh || scan.reduced) throw Error("Use a mesh up to 150,000 triangles per arch.");
        files[key]={vertices:scan.mesh.vertices,triangles:scan.mesh.triangles};
      } catch(e) {errors[key]=e.message;}
      if(pending[key]!==ticket) return;
      delete pending[key];
      sync();
    };
  }
  function synthetic(lower) {
    const a=Teaching.arch(lower),vertices=[],triangles=[];
    for(const m of [a.base,...a.crowns]) {
      const offset=vertices.length/3;
      for(const x of m.vertices) vertices.push(x);
      for(const i of m.triangles) triangles.push(i+offset);
    }
    return {vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)};
  }
  function build(key,frame) {
    let pair;
    if(registered()){
      if(alignment) throw Error("Accept the proposed fit or close alignment before designing.");
      if(oralReads.size) throw Error("Wait for both oral scans to finish loading.");
      pair=SplintLab.registered(arches,frame,synthetic);
      $("confirmPair").disabled=false;
      $("registrationLabel").textContent=pair.demo?"Synthetic bite pair":"Upper registration applied to both STLs";
      $("registrationDetail").textContent=(pair.demo?"Using the demo oral surfaces.":
        "Lower fit differs from the shared bite by "+pair.rms.toFixed(2)+" mm RMS. Check both sides against CBCT before confirming.")+
        " STL uses CBCT coordinates. Trial opening is simulated.";
      $("splintContext").hidden=false;
    } else {
      if(!demo() && (!files.upper || !files.lower)) throw Error("Open both STLs in the same bite coordinates.");
      pair=demo()?BiteLab.pair(synthetic(false),synthetic(true)):BiteLab.pair(files.upper,files.lower);
    }
    const raw=pair[key],opposing=pair[key==="upper"?"lower":"upper"];
    const model=Surface.fromTriangles(raw.xyz,raw.faces,[255,242,216]);
    model.moving.fill(1);
    const opponent=Surface.fromTriangles(opposing.xyz,opposing.faces,[156,182,219]);
    const spans=[0,0];
    for(const {xyz} of [raw,opposing]) for(let i=0;i<xyz.length;i+=3)
      for(let k=0;k<2;k++) spans[k]=Math.max(spans[k],2*Math.abs(xyz[i+k])+14);
    return {raw,opposing,model,opponent,spans,world:pair.world,local:pair.local,arch:{demo:demo()}};
  }
  function clear() {
    stop();step=0;
    $("motionResults").hidden=true;
    $("biteSteps").replaceChildren();
    revision++;
    worker?.terminate();worker=null;reviewed=null;
    $("biteResults").hidden=true;
    $("coverageLine").textContent="";
    $("mapCoverage").hidden=true;
    $("mapCoverage").setAttribute("aria-pressed",false);
    $("buildShell").disabled=false;
  }
  function run(data,finish,fail) {
    const ticket=revision;
    $("buildShell").disabled=true;
    $("shellReport").textContent="Calculating bite gaps and wall thickness…";
    function done({model,error}) {
      if(ticket!==revision) return;
      worker?.terminate();worker=null;
      $("buildShell").disabled=false;
      if(!model) fail(error || "Could not calculate this pair.");
      else finish(model);
    }
    if(location.protocol!=="file:" && typeof Worker!=="undefined") {
      try {
        worker=new Worker("bite-worker.js");
        worker.onmessage=({data})=>{
          if(ticket!==revision) return;
          if(data.progress) $("shellReport").textContent=data.progress;
          else done(data);
        };
        worker.onerror=()=>done({error:"Calculation failed. Check the scans or reopen the offline viewer."});
        worker.postMessage(data);
        return;
      } catch(e) {worker?.terminate();worker=null;}
    }
    setTimeout(()=>{
      if(ticket!==revision) return;
      try {
        const base=GuardDraft.create(data.raw,data.sign,...data.params);
        done({model:BiteLab.adjust(base,data.opposing,data.sign,data.settings)});
      } catch(e) {done({error:e.message});}
    },60);
  }
  function map(wall,coverage=false) {
    if(!reviewed) return;
    if(coverage)reviewed.moving.fill(0);
    else reviewed.moving.set(wall?reviewed.review.wall:(pose() || reviewed.review).contacts);
    $("mapContacts").setAttribute("aria-pressed",!wall&&!coverage);
    $("mapCoverage").setAttribute("aria-pressed",coverage);
    $("mapWall").setAttribute("aria-pressed",wall);
    const legend=coverage?[[0,"Splint over scan"],[2,"Missed samples"]]:wall?[[2,"Thin"],[5,"Within 0.2 mm above minimum"],[4,"Thicker"]]:
      [[2,"Below target"],[3,"Within 0.08 mm above target"],[4,"Larger gap"],[1,"No coverage"]];
    $("biteKey").replaceChildren(...legend.map(([i,text])=>{
      const span=document.createElement("span");
      span.textContent=text;
      span.style.setProperty("--swatch","rgb("+reviewed.colors[i].join(",")+")");
      return span;
    }));
    redraw();
  }
  $("mapContacts").onclick=()=>map(false);
  $("mapWall").onclick=()=>{stop();map(true);};
  $("mapCoverage").onclick=()=>{if(reviewed?.coverage){stop();map(false,true);}};
  function display(index) {
    step=index;
    const base=reviewed.review.report,r=pose() || base;
    for(const [i,b] of [...$("biteSteps").children].entries()) b.setAttribute("aria-pressed",i===step);
    $("biteClosest").textContent=mm(r.before)+" → "+mm(r.after);
    $("biteMinimum").textContent=mm(base.minimum);
    $("biteNear").textContent=r.near.toLocaleString()+" / "+r.covered.toLocaleString();
    $("biteConflicts").textContent=r.conflicts.toLocaleString()+" · "+base.thin.toLocaleString()+" thin samples";
    map(false);
  }
  function showPair() {
    $("referenceToggle").checked=false;
    $("showOpposing").checked=true;
  }
  $("playBite").onclick=()=>{
    if(timer) return stop(true);
    if(!pose()) return;
    showPair();
    const sequence=[0],poses=reviewed.review.poses;
    for(const name of ["Forward","Left","Right"]) {
      const indices=poses.map((p,i)=>p.name===name?i:0).filter(Boolean);
      sequence.push(...indices,...indices.slice(0,-1).reverse(),0);
    }
    display(sequence[frame]);
    $("playBite").textContent="Pause";
    timer=setInterval(()=>{
      display(sequence[++frame]);
      if(frame===sequence.length-1) stop();
    },700);
  };
  function review(model) {
    reviewed=model;
    const {poses,report}=model.review;
    $("biteResults").hidden=false;
    $("mapCoverage").hidden=!model.coverage;
    if(model.coverage){
      const {covered,samples,percent,minDepth,maxDepth}=model.coverage;
      const line=$("coverageLine"),gaps=samples-covered;
      line.classList.toggle("warn",gaps>0);
      line.textContent="Estimated crown footprint "+(gaps?Math.min(99.9,percent).toFixed(1):"100")+"% · "+gaps+" missed of "+samples.toLocaleString()+
        " samples · Rim "+minDepth.toFixed(2)+"–"+maxDepth.toFixed(2)+" mm from bite. Missing teeth cannot be assessed.";
    }
    $("motionResults").hidden=!poses;
    if(poses) {
      const {unbalanced:a,final:b,band}=report.balance;
      $("balanceCounts").textContent="Bite proximity · Left "+a.left+" → "+b.left+"   /   Right "+a.right+" → "+b.right;
      $("balanceCounts").title="Near-target vertices before and after side balancing. Excludes the central ±"+band.toFixed(1)+" mm.";
      $("balanceCounts").classList.toggle("warn",!b.ok);
      const failed=poses.filter(p=>p.conflicts).length;
      $("motionSummary").classList.toggle("warn",!!failed);
      $("motionSummary").textContent=failed?failed+" of "+poses.length+" positions below target":
        poses.length+" positions checked · No gap conflicts";
      $("biteSteps").replaceChildren(...poses.map((p,i)=>{
        const button=document.createElement("button");
        button.textContent=p.name+(i?" "+Number(p.distance.toFixed(2))+" mm":"");
        button.classList.toggle("warn",p.conflicts>0);
        button.title="Closest gap "+mm(p.before)+" → "+mm(p.after)+" · "+p.conflicts+" conflicts";
        button.onclick=()=>{stop();showPair();display(i);};
        return button;
      }));
    }
    display(0);
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden && timer) stop(true);});
  return {reset,setup,build,clear,run,review,demo,pose,moving,configure,registered};
}
