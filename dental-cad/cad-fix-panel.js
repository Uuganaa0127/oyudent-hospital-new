"use strict";
// Mesh repair runs against a copy in a disposable local worker. Nothing is
// committed until the operator inspects the result and selects Apply.
const CadFixPanel=(()=>{
  let sheet,view,worker,url,ctx,result,pass=0,after=false,drag;
  const $=id=>document.getElementById("fx"+id);
  const raw=()=> $("Role").value==="working"?ctx.project.raw:ctx.project.other;
  function stop(){pass++;worker?.terminate();worker=null}
  function draw(){
    const p=ctx.project;
    const mesh=after&&result?.changed?result.mesh:raw();
    const rotated=CadProject.work(mesh,p.axis,p.tilt);
    view.update({layers:[{mesh:rotated,role:"working",opacity:1}]});
    $("Before").setAttribute("aria-pressed",!after);
    $("After").setAttribute("aria-pressed",after);
    $("After").disabled=!result?.changed;
  }
  function status(text,warn=false){
    $("Status").className=warn?"error":"";$("Status").textContent=text;
  }
  function invalidate(){
    stop();result=null;after=false;$("Apply").disabled=$("Save").disabled=true;$("Run").disabled=false;
    $("Results").replaceChildren();draw();status("Run Auto fix to inspect this scan.");
  }
  function fit(){
    const p=ctx.project;view.fit($("Role").value==="working"?p.scan:p.opposing,1.12);
    Object.assign(view.cam,{yaw:.16,tilt:1.15});draw();
  }
  function review(data){
    $("Run").disabled=false;
    if(data.error){status(data.error,true);return}
    result=data;after=data.changed;draw();
    const {before:b,after:a}=result;
    const fields=[["faces","Triangles"],["duplicateVertices","Duplicate vertices"],["duplicateFaces","Duplicate faces"],
      ["degenerateFaces","Degenerate faces"],["unusedVertices","Unused vertices"],["windingErrors","Inconsistent edges"],
      ["invertedComponents","Inverted closed parts"],["components","Separate parts"],["debris","Tiny islands"],
      ["smallHoles","Small holes"],["openLoops","Open boundaries"],["nonManifoldEdges","Non-manifold edges"],
      ["ambiguousBoundaryEdges","Ambiguous edges"],["orientationConflicts","Orientation conflicts"]];
    $("Results").innerHTML='<div><b>Mesh check</b><span>Before</span><span>After</span></div>'+fields.map(([k,label])=>
      '<div class="'+(!["faces","components","openLoops"].includes(k)&&a[k]?"issue":"")+'"><span>'+label+'</span><span>'+
      (b[k]??0).toLocaleString()+'</span><b>'+(a[k]??0).toLocaleString()+'</b></div>').join("");
    const unresolved=a.nonManifoldEdges||a.orientationConflicts||a.ambiguousBoundaryEdges||a.windingErrors||a.limited;
    status((result.changed?"Preview · "+result.filled+" holes filled, "+result.removedFaces+" faces removed, "+result.flipped+" reoriented.":"No automatic changes.")+
      (unresolved?" Review remaining defects.":" Inspect open rims and the preparation."),!!unresolved);
    $("Apply").disabled=!result.changed;$("Save").disabled=false;
    $("Warning").hidden=!result.changed;
    $("Warning").textContent=ctx.project.kind==="splint"&&$("Role").value==="working"?"Applying the repair clears the splint border and shell. Undo restores them.":$("Role").value==="working"?"Applying replaces the working mesh and clears existing sites, margins and design. Undo restores the previous case.":"Applying changes the opposing mesh. Check bite registration again.";
    ctx.checked($("Role").value,b);
  }
  function workerBody(){
    self.onmessage=({data:{mesh,options}})=>{
      try{self.postMessage(CadRepair.repair(mesh,options))}catch(e){self.postMessage({error:e.message})}
    };
  }
  function compute(){
    invalidate();$("Warning").hidden=true;$("Run").disabled=true;status("Inspecting and repairing a local copy…");
    const mesh=raw(),options={maxHole:+$("Hole").value,removeDebris:$("Debris").checked},serial=pass;
    const resolve=data=>{if(pass===serial&&sheet.open){stop();review(data)}};
    const inline=()=>{if(pass!==serial)return;
      worker?.terminate();worker=null;
      setTimeout(()=>{if(pass===serial)try{resolve(CadRepair.repair(mesh,options))}catch(e){resolve({error:e.message})}},40)};
    try{
      const modules=document.querySelectorAll("script[data-cad-kernel]");
      if(!modules.length||typeof Worker==="undefined")return inline();
      url??=URL.createObjectURL(new Blob([...Array.from(modules,s=>s.textContent+"\n;\n"),"("+workerBody.toString()+")();"],{type:"text/javascript"}));
      worker=new Worker(url);worker.onmessage=e=>resolve(e.data);
      worker.onerror=e=>{e.preventDefault();inline()};
      worker.onmessageerror=()=>resolve({error:"The worker could not read this scan."});
      worker.postMessage({mesh,options});
    }catch{inline()}
  }
  function init(){
    sheet=document.createElement("dialog");sheet.id="fxDialog";
    sheet.innerHTML=`<div class="dialogHead"><h2>Auto fix model</h2><button id="fxClose" aria-label="Close">×</button></div>
      <div class="fxGrid"><div class="fxViewer"><canvas id="fxMesh"></canvas><canvas id="fxOverlay"></canvas>
        <div class="fxToggle"><button id="fxBefore">Before</button><button id="fxAfter">After</button><button id="fxFit">Fit</button></div></div>
      <div class="fxSettings">
        <label class="field">Source model<select id="fxRole"><option value="working">Working scan</option><option value="opposing">Opposing scan</option></select></label>
        <label class="field">Fill small holes up to<select id="fxHole"><option value="0">Do not fill</option><option value=".5">0.5 mm</option><option value="1">1 mm</option><option value="2">2 mm</option><option value="3">3 mm</option></select></label>
        <label class="row"><input id="fxDebris" type="checkbox">Remove tiny disconnected islands</label>
        <p class="hint">Weld coincident vertices, clean faces and correct winding. Large openings stay open. Filled areas are estimates.</p>
        <button id="fxRun" class="wide secondary">Run auto fix</button>
        <div id="fxResults"></div>
      </div></div>
      <div class="fxBottom"><div><div id="fxStatus" role="status"></div><p id="fxWarning"></p></div>
      <button class="secondary" id="fxCancel">Cancel</button><button class="secondary" id="fxSave" title="Save the repaired scan in original coordinates without changing the open case">Save PLY</button><button id="fxApply" class="primary">Apply repair</button></div>`;
    document.body.append(sheet);
    const c=$("Mesh");view=CadView.create(c,$("Overlay"));
    c.onpointerdown=e=>{drag=[e.clientX,e.clientY];if(e.isTrusted)c.setPointerCapture(e.pointerId)};
    c.onpointermove=e=>{if(!drag)return;
      view.cam.yaw-=(e.clientX-drag[0])*.01;
      view.cam.tilt=Math.min(Math.PI/2,Math.max(-Math.PI/2,view.cam.tilt+(e.clientY-drag[1])*.01));
      drag=[e.clientX,e.clientY];view.update()};
    c.onwheel=e=>{e.preventDefault();view.cam.zoom=Math.min(40,Math.max(.2,view.cam.zoom*Math.exp(-e.deltaY*.002)));view.update()};
    c.onpointercancel=c.onpointerup=c.onlostpointercapture=()=>{drag=null};
    $("Before").onclick=()=>{after=false;draw()};$("After").onclick=()=>{after=true;draw()};
    $("Run").onclick=compute;$("Fit").onclick=fit;
    $("Role").onchange=()=>{result=null;after=false;fit();compute()};$("Hole").onchange=$("Debris").onchange=compute;
    $("Cancel").onclick=$("Close").onclick=()=>sheet.close();
    $("Save").onclick=async()=>{
      if(!result)return;
      const id=pass;$("Save").disabled=true;
      try{
        const bytes=CadRepair.ply(result.mesh);
        const ok=await ctx.download(bytes,"Oyudent-"+$("Role").value+"-repaired.ply");
        if(id===pass)status(ok?"PLY saved in original scan coordinates. The case is unchanged.":"Save cancelled.");
      }catch(e){if(id===pass)status(e.message,true)}
      finally{if(id===pass)$("Save").disabled=false}
    };
    $("Apply").onclick=()=>{
      try{
        if(!result?.changed)return;
        const role=$("Role").value;
        ctx.apply(CadChecks.repaired(ctx.project,role,result),role,result.after);sheet.close();
      }catch(e){status(e.message,true)}
    };
    sheet.onclose=()=>{if(sheet.open)return;stop();view.update({layers:[]});ctx=drag=result=null};
  }
  function open(config){
    if(!sheet)init();
    ctx=config;result=null;after=false;
    $("Role").options[1].disabled=!ctx.project.other;
    $("Role").value="working";$("Hole").value="1";$("Debris").checked=false;
    sheet.showModal();fit();compute();
  }
  return {open};
})();
