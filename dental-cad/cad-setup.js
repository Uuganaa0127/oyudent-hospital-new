"use strict";
const CadSetup=(()=>{
  const $=k=>document.getElementById("setup"+k);
  let options,kind,chosen,source,local,original,example,view,displayed,drag,busy=false,sites=[];
  let pickMode="supports",model=null,forms={},studyBridge=null;
  function updateBridge(){
    model=null;
    if(kind!=="bridge"||!displayed||chosen.length<3||sites.length!==2)return;
    const selected=CadOrder.reset(displayed,kind,chosen);
    selected.options.pontics=forms;
    try{
      model=CadProject.generate(CadProject.mark(selected,sites.slice()));
      $("Badge").textContent="Bridge preview · "+(chosen.length-2)+" pontic"+(chosen.length===3?"":"s");
      show("Check both supports and the cyan span. Start case to edit the bridge.");
    }catch(e){
      $("Badge").textContent="Check supports";
      show(e.message+" You can start the case and correct the sites.",true);
    }
  }
  function show(text="",error=false){$("Info").textContent=text;$("Info").classList.toggle("error",error)}
  const listLabel=()=>chosen.length?"FDI "+chosen.join("  ·  "):"No tooth selected";
  function toothSymbol(n){
    const i=n%10,front=i<=3,wide=i>=6;
    const d=wide?"M5 4Q2 5 3 12T6 21Q11 24 18 21T21 8Q20 2 13 4Q9 2 5 4ZM6 13L11 11L17 13M11 11L11 7M11 11L13 18":
      front?"M5 7Q12 4 19 7L19 14Q13 23 5 14ZM7 12Q12 10 17 12":
      "M6 5Q12 1 17 6Q22 14 15 20Q9 23 5 15Q3 10 6 5ZM7 10L12 12L16 10M12 12L12 16";
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
  }
  function init(){
    const d=document.createElement("dialog");d.id="setupDialog";d.setAttribute("aria-labelledby","setupHeading");
    d.innerHTML=`<div class="setupHeader"><div><small>OYUDENT CAD &nbsp; / &nbsp; CASE SETUP</small><h2 id="setupHeading">Choose your teeth</h2></div>
      <button id="setupSplints" class="secondary">Splint studio</button><button id="setupOpen" class="secondary">Open saved case</button><button id="setupClose" title="Cancel">✕</button></div>
      <div class="setupGrid">
        <div class="setupForm">
          <h3>01 &nbsp; Restoration</h3>
          <div id="setupKinds"></div>
          <div id="setupChartBody"><h3>02 &nbsp; Treatment area <span>Permanent FDI</span></h3><div id="setupBridge"><div class="choices">
            <button id="setupSupports">Two supports</button><button id="setupPontic">Pontic first</button>
            <button id="setupSampleBridge">Try 44–47</button></div></div>
          <div id="setupChart"></div>
          <div class="setupSelected"><b id="setupSelected"></b><button id="setupClear">Clear</button></div><p id="setupTip"></p><div id="setupRoles"></div></div>
          <h3 id="setupSourceHeading">03 &nbsp; Choose scans</h3>
          <div id="setupSources"><button id="setupMine">Working scan</button><button id="setupStudy">Study scans</button></div>
          <div id="setupUser"><button id="setupLoad" class="wide secondary">Import working scan</button>
            <button id="setupOpp" class="wide secondary">Add aligned opposing scan</button>
            <p id="setupFiles"></p></div>
          <div id="setupPicker"><select id="setupExamples" aria-label="Study scan"></select><p id="setupExampleNote"></p></div>
          <input hidden id="setupFile" type="file" accept=".stl,.ply,.obj">
          <input hidden id="setupSaved" type="file" accept=".oycad">
        </div>
        <div class="setupStage"><canvas id="setupCanvas"></canvas><canvas id="setupOverlay"></canvas>
          <div id="setupBadge"></div><div id="setupPlace"></div><div class="setupViewButtons">
          <button id="setupUnmark">Clear sites</button>
          <button id="setupBite">Show bite</button><button id="setupTop">Occlusal</button><button id="setupFit">Fit</button></div></div>
      </div>
      <div class="setupBottom"><div id="setupInfo" role="status"></div>
        <button class="secondary" id="setupMore">Guided examples</button><button id="setupCreate" class="primary">Start case →</button></div>`;
    document.body.append(d);
    $("Kinds").innerHTML=Object.entries(CadProject.kinds).map(([k,label])=>'<button data-order-kind="'+k+'">'+label+'</button>').join("");
    $("Chart").innerHTML=CadOrder.rows.map((row,i)=>'<div class="setupArch"><span>'+(i?"Lower":"Upper")+'</span>'+row.map(n=>
      '<button data-fdi="'+n+'" title="FDI '+n+'">'+toothSymbol(n)+'<b>'+n+'</b></button>').join("")+'</div>').join("");
    const reset=()=>{chosen=[];forms={};example="";render()};
    $("Supports").onclick=()=>{pickMode="supports";reset()};
    $("Pontic").onclick=()=>{pickMode="pontic";reset()};
    $("SampleBridge").onclick=()=>{source="study";chosen=[44,45,46,47];forms={};example="gap44";pickMode="supports";render()};
    $("Roles").onchange=e=>{
      const i=+e.target.dataset.pontic;
      if(!(i>0&&i<chosen.length-1))return;
      forms={...forms,[i]:{...CadProject.ponticAt({pontics:forms,units:chosen.length},i),form:e.target.value}};
      updateBridge();layers();
    };
    $("Clear").onclick=reset;
    $("Kinds").onclick=e=>{const k=e.target.closest("button")?.dataset.orderKind;if(k&&k!==kind){kind=k;pickMode="supports";reset()}};
    $("Chart").onclick=e=>{
      const n=e.target.closest("button")?.dataset.fdi;
      if(!n)return;
      try{chosen=kind==="bridge"&&pickMode==="pontic"?CadOrder.aroundPontic(+n):CadOrder.select(kind,chosen,+n);forms={};example="";render()}catch(e){show(e.message,true)}
    };
    $("Mine").onclick=()=>{source="user";render();if(!local)$("Load").click()};
    $("Study").onclick=()=>{source="study";render()};
    $("Examples").onchange=e=>{example=e.target.value;render()};
    $("Splints").onclick=()=>{const open=options.splints;d.close();open()};
    $("Close").onclick=()=>d.close();
    $("More").onclick=()=>{const action=options.training;d.close();action()};
    d.oncancel=e=>{if(busy||options.first)e.preventDefault()};
    d.onclose=()=>{if(d.open)return;displayed=options=original=local=drag=model=studyBridge=null;view.update({layers:[]});$("File").value=$("Saved").value=""};
    $("Create").onclick=()=>{
      const target=displayed;
      try{
        if(!target)throw Error("Load a working scan.");
        const q=model||CadOrder.reset(target,kind,chosen);
        if(kind==="bridge")q.options.pontics=forms;
        if(sites.length===CadProject.siteCount(kind))q.sites=sites.slice();
        else if(sites.length){show("Mark the second support or clear the sites.",true);return}
        if(!options.edit||target!==original)q.title=CadOrder.title(kind,chosen);
        const apply=options.apply,update=!!options.edit;
        d.close();apply(q,update);
      }catch(e){show(e.message,true)}
    };
    $("Open").onclick=()=>{$("Saved").value="";$("Saved").click()};
    $("Saved").onchange=e=>loadFile(e.target.files[0],"saved");
    for(const [id,role] of [["Load","working"],["Opp","opposing"]])$(id).onclick=()=>{
      const input=$("File");input.value="";input.dataset.role=role;input.click();
    };
    $("File").onchange=e=>loadFile(e.target.files[0],e.target.dataset.role);
    d.ondrop=e=>{
      e.stopPropagation();e.preventDefault();document.getElementById("drop").hidden=true;
      const file=e.dataTransfer.files[0];loadFile(file,/\.oycad$/i.test(file?.name)?"saved":"working");
    };
    view=CadView.create($("Canvas"),$("Overlay"));
    const canvas=$("Canvas"),cam=view.cam;
    $("Bite").onclick=()=>{const show=$("Bite").getAttribute("aria-pressed")!=="true";$("Bite").setAttribute("aria-pressed",show);layers()};
    $("Top").onclick=()=>{Object.assign(cam,{tilt:Math.PI/2,yaw:0});view.update()};
    $("Fit").onclick=()=>fit();
    $("Unmark").onclick=()=>{sites=[];model=null;$("Badge").textContent="Pick new sites";show("Select the working site again.");fit()};
    canvas.onpointerdown=e=>{
      if(busy)return;
      if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,button:e.button,distance:0};
    };
    canvas.onpointermove=e=>{
      if(!drag)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      drag.x=e.clientX;drag.y=e.clientY;drag.distance+=Math.hypot(dx,dy);
      cam.yaw-=dx*.01;cam.tilt=Math.max(-1.57,Math.min(1.57,cam.tilt+dy*.01));
      view.update();
    };
    canvas.onlostpointercapture=canvas.onpointercancel=()=>drag=null;
    canvas.onpointerup=e=>{
      const click=drag;drag=null;
      if(!click||click.button||click.distance>4||busy||!displayed||kind==="cast"||$("Create").disabled)return;
      const rect=canvas.getBoundingClientRect(),hit=view.pick(e.clientX-rect.left,e.clientY-rect.top,"working");
      if(!hit){show("Select a point on the working scan.",true);return}
      const need=CadProject.siteCount(kind);
      if(sites.length===need)sites=[];
      if(sites.length&&Math.hypot(...sites[0].map((v,i)=>v-hit.point[i]))<1){
        show("Choose a different second support.",true);return;
      }
      sites.push(hit.point);$("Bite").setAttribute("aria-pressed","false");layers();
      show(sites.length<need?"Mark the other support.":"Site selected. Inspect the axis and finish line in the editor.");
      if(kind==="bridge"){model=null;$("Badge").textContent="Select supports";updateBridge();layers()}
    };
    canvas.onwheel=e=>{e.preventDefault();cam.zoom=Math.max(.4,Math.min(15,cam.zoom*Math.exp(-e.deltaY*.0015)));view.update()};
  }
  function layers(){
    const arr=[],show=$("Bite").getAttribute("aria-pressed")==="true";
    if(displayed){
      if(model)arr.push({role:"design",mesh:model.result.mesh,opacity:1});
      arr.push({role:"working",mesh:displayed.scan,opacity:model?.43:1});
      if(displayed.opposing&&show)arr.push({role:"opposing",mesh:displayed.opposing,opacity:.52});
    }
    $("Bite").hidden=!displayed?.opposing;$("Bite").textContent=show?"Hide bite":"Show bite";
    const need=CadProject.siteCount(kind);
    $("Unmark").hidden=!sites.length;
    $("Place").hidden=!displayed||!need||!chosen.length;
    $("Place").textContent=sites.length===need?"Marked · "+listLabel():
      need===1?"Optional · Click the working tooth to focus the case":"Mark "+(sites.length?"second":"first")+" support or continue to Sites";
    view.update({layers:arr,sites});
  }
  function fit(){
    if(displayed)view.fit(model?.result.mesh||displayed.scan,model?1.8:1.12);
    Object.assign(view.cam,{yaw:displayed?.sample==="molar"?3.42:0,tilt:1.24});layers();
  }
  function studies(){
    const list=[],n=chosen[0];
    if(kind==="bridge"){
      if(CadSamples.lower&&["44,45,46,47","47,46,45,44"].includes(chosen.join(",")))
        list.push(["gap44","Scanned lower arch · 44–47","Study landmarks on a lower scan. Verify both supports before continuing."]);
      list.push(["gap","Practice ridge · Simulated gap","A synthetic gap with two marked supports. The chosen numbers label this practice span."]);
    }
    if(kind==="crown"&&CadSamples.available(n))list.push(["incisor","Scanned incisor · "+n,"An unmarked preparation. Pick the center or use Auto design."]);
    if(kind==="crown"&&n===16&&CadSamples.upper)list.push(["molar","Scanned arch · Prepared 16","Virtual preparation on a scanned arch. The opposing jaw is illustrative. An intact pre-op tooth is available to copy."]);
    if(CadSamples.upper)list.push(["natural",n>=30?"Lower natural arch":"Upper natural arch","Original scan with no restoration. Pick the site yourself. An intact natural tooth has no verified preparation line."]);
    if(!list.length)list.push(["practice","Practice mesh","Synthetic example with an illustrative bite."]);
    return list;
  }
  function render(){
    for(const b of $("Kinds").children)b.setAttribute("aria-pressed",b.dataset.orderKind===kind);
    for(const b of $("Chart").querySelectorAll("button")){
      const i=chosen.indexOf(+b.dataset.fdi);
      b.setAttribute("aria-pressed",i>=0);
      b.classList.toggle("support",kind==="bridge"&&i>=0&&(i===0||i===chosen.length-1));
    }
    $("Bridge").hidden=kind!=="bridge";
    $("SampleBridge").hidden=!CadSamples.lower;
    $("Supports").setAttribute("aria-pressed",pickMode==="supports");
    $("Pontic").setAttribute("aria-pressed",pickMode==="pontic");
    $("Roles").innerHTML=kind!=="bridge"||chosen.length<3?"":chosen.map((n,i)=>{
      if(i===0||i===chosen.length-1)return '<div class="supportTag">Support <b>'+n+'</b></div>';
      const form=CadProject.ponticAt({units:chosen.length,pontics:forms},i).form;
      return '<label>Pontic '+n+'<select data-pontic="'+i+'">'+Object.entries(CadProject.ponticForms).map(([v,s])=>
        '<option value="'+v+'"'+(form===v?' selected':'')+'>'+s+'</option>').join("")+'</select></label>';
    }).join("");
    $("ChartBody").hidden=kind==="cast";
    $("Selected").textContent=listLabel();
    $("Tip").textContent=kind==="bridge"?(pickMode==="pontic"?"Select one missing tooth. Its neighbors become the two supports.":"Pick both supports in marking order. The teeth between become pontics."):kind==="rpd"?"Select a replacement tooth or both ends of a continuous span.":"Choose one tooth. Only this number will appear in the editor.";
    $("Mine").setAttribute("aria-pressed",source==="user");$("Study").setAttribute("aria-pressed",source==="study");
    $("User").hidden=source!=="user";$("Picker").hidden=source!=="study";
    $("SourceHeading").textContent=(kind==="cast"?"02":"03")+"   Choose scans";
    $("Opp").disabled=!local;$("Opp").textContent=local?.other?"Change aligned opposing scan":"Add aligned opposing scan";
    $("Load").textContent=local?"Change working scan":"Import working scan";
    $("Files").textContent=local?((local.scan.triangles.length/3).toLocaleString()+" triangles · "+(local.other?"Check bite registration.":"Working scan only.")):"Open a de-identified STL, PLY or OBJ in millimetres.";
    const list=studies(),active=list.find(x=>x[0]===example)||list[0];example=active[0];
    $("Examples").replaceChildren(...list.map(([id,text])=>new Option(text,id)));$("Examples").value=example;
    $("ExampleNote").textContent=active[2];
    sites=[];model=null;
    if(kind==="bridge"&&source==="study"&&(example==="gap44"||example==="gap")){
      if(!studyBridge||studyBridge.id!==example)studyBridge={id:example,p:example==="gap44"?CadSamples.arch("bridge"):CadProject.demo("bridge")};
      displayed=studyBridge.p;
      if(chosen.length>=3)sites=example==="gap44"&&chosen[0]===47?displayed.sites.slice().reverse():displayed.sites.slice();
    }else displayed=source==="user"?local:example==="incisor"?CadSamples.exercise(chosen[0]):
      example==="molar"?CadSamples.posterior(true):example==="practice"?CadProject.demo(kind):CadSamples.natural(chosen[0]>=30);
    $("Badge").textContent=!displayed?"Drop a scan here":displayed.demo?"Teaching scan · No restoration":"Local scan · No restoration";
    $("Bite").setAttribute("aria-pressed","false");
    let error;
    try{CadOrder.validate(kind,chosen)}catch(e){error=e.message}
    $("Create").disabled=!!error||!displayed||busy;
    $("Create").textContent=options.edit&&original===displayed?"Reset design & apply":"Start case →";
    show(error||(!displayed?"Load a working scan.":options.edit&&original===displayed?"Clears the current margin and design. Undo restores both.":displayed.demo?"Teaching case · Research only":"Confirm the correct arch, tooth and millimetre scale."));
    if(!error)updateBridge();fit();
  }
  async function loadFile(file,role){
    if(!file||busy)return;
    busy=true;$("Dialog").classList.add("reading");$("Create").disabled=true;show("Reading local file…");
    try{
      if(role==="saved"){
        if(file.size>CadFile.limits.bytes)throw Error("Case is too large.");
        const project=CadProject.load(await file.arrayBuffer()),done=options.resume;
        $("Dialog").close();done(project);return;
      }
      if(file.size>CadImport.limits.bytes)throw Error("Choose a scan up to 128 MiB.");
      const mesh=CadImport.read(await file.arrayBuffer(),file.name).mesh;
      local=role==="opposing"?CadProject.opposite(local,mesh):CadProject.create(mesh);
      const previous=sites;
      source="user";busy=false;render();
      if(role==="opposing"&&previous.length){sites=previous;updateBridge();layers()}
      const tooth=CadAuto.namedFDI(file.name);
      if(role==="working"&&tooth&&!chosen.length)show("File name suggests FDI "+tooth+". Select the tooth to confirm.");
    }catch(e){
      try{CadOrder.validate(kind,chosen);$("Create").disabled=!displayed}catch{}
      show(e.message,true)
    }
    finally{busy=false;$("Dialog").classList.remove("reading")}
  }
  function open(config){
    if(!$("Dialog"))init();
    options=config;original=config.project||null;
    local=original;kind=original?.kind||"crown";chosen=config.edit?CadOrder.targets(original):[];
    forms=config.edit&&original?.options.pontics?{...original.options.pontics}:{};
    pickMode="supports";model=studyBridge=null;
    source=local?"user":"study";example="";$("Close").hidden=!!config.first;
    $("Splints").hidden=$("More").hidden=$("Open").hidden=!!config.edit;
    $("Dialog").showModal();render();
  }
  return {open};
})();
