"use strict";
// In-memory proposal desk. Never overwrite a case file or teach an example
// from a generated design without an explicit technician action.
const CadAutoPanel=(()=>{
  const P=CadProject,A=CadAuto,$=key=>document.getElementById("ad"+key);
  const MiB=1024*1024, cap=192*MiB;
  const mm=n=>Number.isFinite(n)?n.toFixed(2)+" mm":"—";
  const pct=n=>Number.isFinite(n)?Math.round(n*100)+"%":"—";
  const msg=(text,error=false)=>{$("Message").textContent=text;$("Message").classList.toggle("error",error)};
  const el=(tag,text,cls="")=>{const d=document.createElement(tag);d.className=cls;d.textContent=text;return d};
  const option=(sel,key,text)=>sel.add(new Option(text,key));
  const record=(p,label,bytes=0)=>({p,label,bytes,data:null,selected:0,error:"",status:"Waiting",hint:null,candidate:null});
  let ctx,queue=[],current,view,preview,mode="shape",pick=false,drag=null,running=false,request,serial=0;
  let source="",opponent=false;
  function clear(){queue=[];if($("Panel"))for(const id of ["Search","Adapt","Sites"])$(id).checked=false;current=preview=ctx=null;view?.update({layers:[]})}
  function init(){
    const d=document.createElement("dialog");
    d.id="adPanel";d.setAttribute("aria-labelledby","adHeading");
    d.innerHTML=`
      <div class="adHeader"><span class="adMark">✦</span><h2 id="adHeading">Auto design</h2><span class="adLocal">On device</span>
      <div id="adMessage" role="status"></div><button id="adClose" aria-label="Close Auto design">✕</button></div>
      <progress id="adProgress" value="0" max="1"></progress>
      <div class="adBody">
        <div class="adSettings">
          <div class="adGroup"><h3>Case queue <small id="adCount"></small></h3>
            <div id="adQueue"></div>
            <div class="choices"><button id="adAdd">+ Add scans</button><button id="adRemove">Remove</button></div>
            <input id="adFiles" hidden type="file" multiple accept=".oycad,.stl,.obj,.ply">
            <p>Add working scans or .oycad cases. Check each FDI number. Files stay in memory until you start a new case.</p>
          </div>
          <div class="adGroup">
            <div class="adFields"><label class="field">Tooth · FDI<select id="adTooth"></select></label>
              <label class="field">Insertion<select id="adAxis"></select></label></div>
            <button class="wide secondary" id="adBite"></button>
            <input id="adOpponent" hidden type="file" accept=".stl,.obj,.ply">
            <p id="adPair"></p>
          </div>
          <div class="adGroup">
            <h3>Proposal settings</h3>
            <label class="field">Anatomy source<select id="adBank"></select></label>
            <label><input type="checkbox" id="adLearn" checked> Use my local learning</label>
            <label id="adFindLabel"><input type="checkbox" id="adSearch"> Redetect marked margins</label>
            <label><input type="checkbox" id="adOrient" checked> Try other axes if needed</label>
            <label><input type="checkbox" id="adSites"> Suggest missing span sites</label>
            <label><input type="checkbox" id="adAdapt"> Reduce to aligned bite</label>
            <p>Optional reduction targets 0.10 mm, limited to 0.30 mm per proposal. Inspect the result.</p>
          </div>
        </div>
        <div class="adPreview">
          <canvas id="adCanvas" aria-label="3D proposal view"></canvas><canvas id="adOverlay"></canvas>
          <div id="adModes">
            <button data-mode="shape">Design</button><button data-mode="margin">Margin</button>
            <button data-mode="gap">Bite gap</button><button data-mode="wall">Wall</button>
            <button data-mode="scan">Scan</button><button data-mode="original">Original</button>
          </div>
          <div id="adLabel"></div>
          <div id="adLegend" hidden></div>
          <div id="adButtons"><button id="adFit">Fit</button><button id="adTop">Top</button>
            <button id="adShowBite">Opposing</button><button id="adPick">Pick preparation</button></div>
        </div>
        <div class="adResults">
          <div class="adGroup"><h3>Compare designs</h3><div id="adList"></div><button id="adCompare" class="wide secondary" hidden>Compare margin lines</button><div id="adOrigin"></div><div id="adAlternatives" class="choices"></div></div>
          <div id="adDetails" class="adGroup" hidden>
            <h3>Sampled geometry</h3><div id="adMetrics"></div>
            <p>Wall includes the rim. Working distance is unsigned. Inspect contact maps and sections in the editor.</p>
            <h3>Review notes</h3><ul id="adNotes"></ul>
          </div>
        </div>
      </div>
      <div class="adFooter">
        <button class="primary" id="adRun">Run queue</button><button class="secondary" id="adRetry">Rerun case</button>
        <button class="secondary" id="adStop" hidden>Cancel run</button><button id="adReport">Save report</button>
        <small>Research only · Review every design</small>
        <button class="secondary" id="adSave">Save proposal</button><button class="secondary" id="adManual">Edit margin</button><button class="primary" id="adApply">Use &amp; edit</button>
      </div>`;
    document.body.append(d);
    option($("Tooth"),"","Choose");
    for(let q=1;q<=4;q++)for(let i=1;i<=8;i++)option($("Tooth"),10*q+i,10*q+i);
    for(const a of P.axes)option($("Axis"),a,a);
    view=CadView.create($("Canvas"),$("Overlay"));
    const end=()=>{if(running)cancel();d.close()};
    $("Close").onclick=end;d.oncancel=e=>{e.preventDefault();end()};
    d.onclose=()=>{
      if(d.open)return;
      view.update({layers:[]});drag=preview=ctx=null;pick=false;
      $("Files").value=$("Opponent").value="";
      for(const id of ["Queue","List","Origin","Label","Metrics","Notes","Alternatives"])$(id).replaceChildren();
    };
    $("Add").onclick=()=>{$("Files").value="";$("Files").click()};
    $("Files").onchange=e=>addFiles([...e.target.files]);
    $("Bite").onclick=()=>{$("Opponent").value="";$("Opponent").click()};
    $("Opponent").onchange=e=>addFiles([...e.target.files],true);
    $("Remove").onclick=()=>{
      if(current===queue[0])return;
      queue.splice(queue.indexOf(current),1);choose(queue[0]);
    };
    $("Tooth").onchange=()=>{
      const tooth=Number($("Tooth").value)||null,p=current.p;
      const options={...p.options};
      if(tooth&&p.kind==="crown"){
        options.kind=A.toothForm(tooth);
        if(p.tooth!==tooth)for(const key of ["reference","donor","library"])delete options[key];
      }
      current.p=P.mark({...p,options,tooth,targets:tooth?[tooth]:undefined},p.sites,p.trace);invalidate(current);choose(current);
    };
    $("Axis").onchange=()=>{
      current.p={...P.reset(current.p,current.p.kind,$("Axis").value,[0,0]),options:current.p.options};
      invalidate(current);choose(current);msg("New direction. Rerun to trace this scan.");
    };
    for(const id of ["Search","Learn","Orient","Sites","Adapt","Bank"])$(id).onchange=()=>{
      if(id==="Bank")source=$("Bank").value;
      for(const row of queue)invalidate(row);
      choose(current);msg("Settings changed. Run the queue to compare.");
    };
    $("Run").onclick=()=>run(queue);$("Retry").onclick=()=>run([current]);$("Stop").onclick=()=>cancel();
    $("Apply").onclick=()=>accept(2);$("Manual").onclick=()=>accept(1);
    $("Report").onclick=report;
    $("Save").onclick=async()=>{
      if(!preview||running)return;
      const row=current,i=row.selected,q=preview;
      const name="Oyudent-"+q.kind+"-"+q.tooth+"-case"+(queue.indexOf(row)+1)+"-design"+(i+1)+".oycad";
      try{
        if(await ctx.download(P.save(q),name)){
          row.status="Saved design "+(i+1);renderQueue();
          msg("Saved editable proposal "+(i+1)+". Your open design is unchanged.");
        }
      }catch(e){msg(e.message,true)}
    };
    $("Modes").onclick=e=>{if(e.target.dataset.mode){pick=false;mode=e.target.dataset.mode;scene()}};
    $("Compare").onclick=()=>{
      pick=false;mode="margin";fit();view.cam.tilt=Math.PI/2;view.cam.yaw=0;scene();
    };
    $("Top").onclick=()=>{view.cam.tilt=Math.PI/2;view.cam.yaw=0;view.update()};
    $("Fit").onclick=()=>{fit();view.update()};
    $("ShowBite").onclick=()=>{opponent=!opponent;scene()};
    $("Pick").onclick=()=>{
      pick=!pick;mode=pick?"scan":preview?"shape":"scan";
      if(pick){
        if(current.data?.orientation){
          const {axis,tilt}=current.data.orientation;
          current.p={...P.reset(current.p,current.p.kind,axis,tilt),options:current.p.options};
          current.data={...current.data,orientation:null};$("Axis").value=axis;
        }
        view.fit(current.p.scan);view.cam.tilt=Math.PI/2;view.cam.yaw=0;msg("Click the center of the preparation. Drag to orbit.")}
      else{fit();msg("Point selection off.")}
      scene();
    };
    const canvas=$("Canvas"),cam=view.cam;
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,pan:e.button!==0||e.shiftKey,distance:0};
    };
    canvas.onpointermove=e=>{
      if(!drag)return;
      const x=e.clientX-drag.x,y=e.clientY-drag.y;
      drag.distance+=Math.hypot(x,y);drag.x=e.clientX;drag.y=e.clientY;
      if(drag.pan){cam.x+=x;cam.y+=y}
      else{cam.yaw+=x*.009;cam.tilt=Math.min(Math.PI/2,Math.max(-Math.PI/2,cam.tilt+y*.009))}
      view.update();
    };
    canvas.onpointercancel=canvas.onlostpointercapture=()=>drag=null;
    canvas.onpointerup=e=>{
      const press=drag;drag=null;
      if(!pick||running||!press||press.pan||press.distance>5)return;
      const rect=canvas.getBoundingClientRect();
      const pt=view.pick(e.clientX-rect.left,e.clientY-rect.top,"working")?.point;
      if(!pt)return msg("Choose a visible point on the preparation.",true);
      current.hint=pt;current.candidate=null;pick=false;run([current]);
    };
    canvas.addEventListener("wheel",e=>{
      e.preventDefault();cam.zoom=Math.max(.12,Math.min(40,cam.zoom*Math.exp(-e.deltaY*.0014)));view.update();
    },{passive:false});
  }
  function invalidate(row){
    row.error="";row.status="Waiting";row.data=null;row.selected=0;row.candidate=row.hint=null;
  }
  function accept(step){
    if(running||!current.p.tooth||step===2&&!preview)return;
    const p=preview||current.p,{accept}=ctx;
    if(current!==queue[0])queue.splice(queue.indexOf(current),1);
    $("Panel").close();accept(p,step);
  }
  function fit(){
    if(preview)view.fit(preview.result.mesh,preview.kind==="crown"?2.25:1.68);
    else view.fit(current.p.scan);
    const p=preview||current.p;
    Object.assign(view.cam,{yaw:p.sample==="molar"?3.42:p.sample==="scan"?-1.235:.24,tilt:p.kind==="veneer"?.24:1.03});
  }
  function scene(){
    const canOriginal=!!(current.p.result&&preview&&!current.data?.orientation);
    if(mode==="original"&&!canOriginal)mode="shape";
    const p=pick||mode==="original"?current.p:preview||current.p,layers=[];
    const buttons=$("Modes").querySelectorAll("button");
    for(const b of buttons){
      const k=b.dataset.mode;
      b.hidden=k==="original"&&!canOriginal;
      b.disabled=k==="gap"?!preview?.opposing:k==="margin"?!p.sites.length:k!=="scan"&&!preview;
      if(b.disabled&&k===mode)mode="scan";
    }
    for(const b of buttons)b.classList.toggle("active",b.dataset.mode===mode);
    $("Pick").classList.toggle("active",pick);$("Canvas").style.cursor=pick?"crosshair":"grab";
    const show=preview&&!pick&&!["scan","margin"].includes(mode);
    let legend="",map=null;
    if(show){
      try{
        if(mode==="gap"){
          map={...CadAnalysis.clearance(p.result.mesh,p.opposing,p.result),mode};
          legend="Bite gap    −0.20  →  1.00 mm   ·   Gray unsampled";
        }else if(mode==="wall"){
          map={...CadAnalysis.thickness(p.result),mode};
          legend="Wall distance    0.00  →  2.00 mm   ·   Gray unsampled";
        }
      }catch(e){msg(e.message,true)}
      layers.push({role:"design",mesh:p.result.mesh,opacity:1,map});
    }
    const zone=pick||mode==="scan"?null:CadWorksite.region(p);
    if(mode!=="wall"&&mode!=="gap")layers.push({role:"working",mesh:CadWorksite.crop(p.scan,zone),opacity:1});
    $("ShowBite").hidden=!p.opposing||pick;
    $("ShowBite").classList.toggle("active",opponent);
    if(opponent&&!pick&&p.opposing)layers.push({role:"opposing",mesh:CadWorksite.crop(p.opposing,zone),opacity:.37});
    const comparison=mode==="margin"&&p.demo?CadSamples.compare(p):null;
    view.update({layers,reference:comparison?.ring,ring:mode==="margin"?p.trace?.ring:null,sites:mode==="margin"?p.sites:null});
    if(comparison)legend="Gold · Your line   /   Cyan · Annotation";
    $("Legend").classList.toggle("contour",!!comparison);
    $("Legend").hidden=!legend;$("Legend").textContent=legend;
    $("Label").textContent=(p.tooth?"FDI "+(p.targets?.join(" · ")||p.tooth):"Choose tooth")+"   /   "+P.kinds[p.kind]+"   /   "+p.axis+
       (pick?"   ·   Pick a center":mode==="original"?"   ·   Before Auto design":"");
  }
  function choose(row,index=row.selected,refit=true){
    current=row;row.selected=index;preview=null;pick=false;
    if(row.data)try{preview=A.restore(row.p,row.data,index)}catch(e){row.error=e.message;row.status="Check case"}
    if(refit){mode=preview?"shape":"scan";opponent=false;fit()}
    $("Tooth").value=row.p.tooth||"";$("Axis").value=row.p.axis;
    $("Bite").textContent=row.p.other?"Replace opposing scan":"+ Opposing scan";
    $("Pair").textContent=row.p.other?"Paired · Verify alignment before using the bite.":"Load a scan in matching coordinates.";
    $("Manual").textContent=preview?(row.p.kind==="crown"?"Edit margin":"Edit sites"):"Open manually";
    $("Pick").hidden=row.p.kind!=="crown";
    scene();renderQueue();details();controls();
  }
  function controls(){
    for(const key of ["Tooth","Axis","Add","Bite","Bank","Learn","Search","Orient","Sites","Adapt","Retry","Run","Pick"])$(key).disabled=running;
    $("Tooth").disabled=running||["bridge","rpd"].includes(current.p.kind);
    $("Remove").disabled=running||current===queue[0];
    $("Report").disabled=running||!queue.some(r=>r.data);
    $("Manual").disabled=running||!current.p.tooth;
    $("Apply").disabled=$("Save").disabled=running||!preview;
    $("Retry").hidden=queue.length<2||running;
    $("Run").hidden=running;$("Stop").hidden=!running;
    $("Run").textContent=queue.length>1?"Run queue":"Run again";
    $("Pick").disabled=running||!current.p.tooth;
  }
  function renderQueue(){
    $("Count").textContent=queue.length+" / 8";
    const parent=$("Queue"),scroll=parent.scrollTop;parent.replaceChildren();
    queue.forEach((row,i)=>{
      const b=el("button","",row===current?"active":"");b.disabled=running;
      const tag=el("b",row.p.tooth||"?");
      const label=el("div","");label.append(el("strong",row.label),el("small",row.status));
      b.append(tag,label);b.onclick=()=>choose(row);parent.append(b);
    });
    parent.scrollTop=scroll;
  }
  function details(){
    const {data,error,p}=current,list=$("List"),origin=$("Origin"),sites=$("Alternatives");
    list.replaceChildren();origin.replaceChildren();sites.replaceChildren();$("Details").hidden=!preview;
    const comparison=preview&&preview.demo&&CadSamples.compare(preview);
    $("Compare").hidden=!comparison;
    if(!preview){
      list.append(el("p",error||(!p.tooth?"Set the tooth number before designing.":running?"Calculating on this computer.":"Run this case to generate alternatives."),error?"bad":""));
      if(error)origin.append(el("p",p.kind==="crown"?"Check insertion direction, pick the preparation center, or open the case for manual tracing.":"Open the case to mark the sites manually."));
      return;
    }
    data.results.forEach((plan,i)=>{
      const b=el("button","",i===current.selected?"active":"");
      b.append(el("b",String(i+1).padStart(2,"0")),el("strong",plan.title),el("small",plan.detail));
      b.onclick=()=>choose(current,i,false);b.disabled=running;list.append(b);
    });
    origin.append(el("p",data.origin+" · "+(data.examples?data.examples+" similar examples":"No personal adjustments")));
    if(data.alternatives.length>1)for(const [i,site] of data.alternatives.entries()){
      const b=el("button","Site "+(i+1),site===data.chosen?"active":"");
      b.disabled=running;
      b.onclick=()=>{
        if(data.orientation)current.p={...P.reset(current.p,p.kind,data.orientation.axis,data.orientation.tilt),options:current.p.options};
        current.candidate=site;current.hint=null;
        run([current],data.alternatives);
      };
      sites.append(b);
    }
    const m=data.results[current.selected].metrics;
    const entries=[["Wall minimum",mm(m.wall)],["Wall 10th percentile",mm(m.wallP10)],["Bite minimum",mm(m.gap)],
      ["Bite coverage",pct(m.gapCoverage)],["Bite overlap",pct(m.overlap)],["Working distance",mm(m.near)],["Max. reduction",mm(m.reduction)]];
    if(comparison){
      entries.unshift(["Margin median",mm(comparison.median)],["95th percentile",mm(comparison.p95)],["Maximum",mm(comparison.max)]);
      origin.append(el("p","Distances from 96 marked points to the study annotation. These measurements describe this example only."));
    }
    $("Metrics").replaceChildren(...entries.map(([k,v])=>{
      const row=el("div","");row.append(el("span",k),el("b",v));return row;
    }));
    const flags=[...data.alerts,...m.flags];
    if(p.result&&!data.orientation)flags.unshift("Use Original to compare the input design. Metrics below the alternatives describe the selected proposal.");
    if(p.sculpted)flags.unshift("A generated proposal replaces existing sculpt strokes. Undo restores the previous case.");
    if(p.trace&&!data.chosen)flags.push("Check the marked tooth and margin on the scan.");
    $("Notes").replaceChildren(...flags.map(f=>el("li",f)));
  }
  function used(){return queue.reduce((sum,r)=>sum+r.bytes,0)}
  async function addFiles(files,opposing=false){
    if(running||!files.length)return;
    const id=++serial;running=true;renderQueue();controls();details();
    let added=0,first,err="";
    for(const file of files){
      try{
        if(!opposing&&queue.length>=8)throw Error("Queue limit reached. Remove a case before adding another.");
        if(used()+file.size-(opposing?current.opponentBytes||0:0)>cap)throw Error("Queue input limit is 192 MiB. Open large scans one at a time in the editor.");
        const isCase=!opposing&&/\.oycad$/i.test(file.name);
        if(!isCase&&file.size>CadImport.limits.bytes)throw Error("Each scan must be under 128 MiB.");
        msg("Reading file "+(added+1));
        const data=await file.arrayBuffer();
        if(serial!==id)return;
        if(opposing){
          const q=P.opposite(current.p,CadImport.read(data,file.name).mesh);
          current.bytes+=file.size-(current.opponentBytes||0);current.opponentBytes=file.size;
          current.p=q;invalidate(current);added++;
          break;
        }
        const p=isCase?P.load(data):P.create(CadImport.read(data,file.name).mesh);
        if(p.kind==="cast")throw Error("Open study casts in the editor.");
        if(!isCase){
          const fdi=A.namedFDI(file.name);
          p.tooth=fdi;p.title="Imported crown";
          if(fdi)p.options.kind=A.toothForm(fdi);
        }
        const row=record(p,file.name,file.size);
        if(!p.tooth)row.status="Select tooth";
        else if(!isCase)row.status="Check FDI from name";
        first??=row;queue.push(row);added++;
      }catch(e){err=e.message}
    }
    if(serial!==id)return;
    running=false;choose(first||current);
    msg(err?added+" loaded. "+err:opposing?"Check bite registration before reducing.":"Confirm the tooth for every scan before running.",!!err);
  }
  function cancel(){
    ++serial;request?.cancel();request=null;running=false;
    for(const r of queue)if(r.status==="Computing")r.status="Cancelled";
    if($("Panel")?.open){$("Progress").value=0;choose(current);msg("Stopped. Finished cases are available.")}
  }
  async function run(rows,alternatives=null){
    if(running||!ctx)return;
    const missing=rows.find(r=>!A.validFDI(r.p.tooth));
    if(missing){choose(missing);msg("Set the FDI tooth first.",true);return}
    const id=++serial,start=performance.now();
    running=true;pick=false;controls();renderQueue();details();
    $("Progress").value=0;
    msg("Preparing local anatomy");
    try{
      const [items,profile]=await Promise.all([CadLibraryPanel.profiles($("Bank").value),$("Learn").checked?CadProfile.ready():null]);
      for(const [i,r] of rows.entries()){
        if(id!==serial)return;
        r.error="";r.status="Computing";r.data=null;r.selected=0;
        choose(r);msg("Inspecting working scan");
        try{
          const input=A.input(r.p,{items,profile,lab:r===queue[0]?ctx.lab:null,
            adapt:$("Adapt").checked,search:$("Search").checked,orient:$("Orient").checked,
            hint:r.hint,candidate:r.candidate,autoSites:$("Sites").checked});
          request=A.execute(input,(fraction,text)=>{
            if(id!==serial)return;
            $("Progress").value=(i+fraction)/rows.length;
            msg((rows.length>1?(i+1)+" / "+rows.length+" · ":"")+text);
          });
          const result=await request.promise;
          if(id!==serial)return;
          r.data=result;
          if(alternatives){
            result.alternatives=alternatives;result.chosen=r.candidate;
          }
          r.status=result.results.length+" for review"+(result.inline?" · local fallback":"");
        }catch(e){
          if(id!==serial)return;
          r.error=e.message;r.status="Needs input";
        }finally{if(id===serial)request=null}
      }
      if(id!==serial)return;
      $("Progress").value=1;
      const count=rows.filter(r=>r.data).length;
      msg(count+" / "+rows.length+" ready · "+((performance.now()-start)/1000).toFixed(1)+" s"+(count<rows.length?" · Check flagged scans":""),!count);
    }catch(e){if(id===serial)msg(e.message,true)}
    finally{
      if(id===serial){running=false;choose(rows.find(r=>r.data)||rows[0])}
    }
  }
  async function report(){
    const cases=queue.map((r,i)=>({
      number:i+1,fdi:r.p.tooth,targets:r.p.targets,kind:r.p.kind,axis:r.data?.orientation?.axis||r.p.axis,tilt:r.data?.orientation?.tilt||r.p.tilt,
      status:r.data?"computed":"pending",selected:r.data?r.selected+1:null,source:r.data?.origin,examples:r.data?.examples,
      notes:r.data?.alerts,proposals:r.data?.results.map(({metrics})=>metrics)
    }));
    try{
      const bytes=new TextEncoder().encode(JSON.stringify({format:"Oyudent CAD 1.2",units:"mm",purpose:"Technical review only",cases},null,2));
      if(await ctx.download(bytes,"Oyudent-proposal-review.json"))msg("Saved numeric review. Case names and scans omitted.");
    }catch(e){msg(e.message,true)}
  }
  async function open(config){
    if(!$("Panel"))init();
    ctx=config;
    const id=++serial;
    const row=record(ctx.project,"Current case");
    queue=[row,...queue.slice(1)];current=row;
    $("Progress").value=0;$("Panel").showModal();
    // Keep the settings for remaining queued cases. With a new queue, always
    // require explicit opt-in to modify the bite or replace a marked margin.
    if(queue.length===1){$("Adapt").checked=false;$("Search").checked=false}
    $("Bank").replaceChildren();option($("Bank"),"","Built-in · Both arches");
    running=true;choose(row);msg("Opening local libraries");
    try{
      const names=await CadLibraryPanel.names();
      if(id!==serial)return;
      for(const name of names)option($("Bank"),name,name);
      if(names.includes(source))$("Bank").value=source;
      else if(source){source="";for(const old of queue.slice(1))invalidate(old)}
    }catch(e){msg(e.message,true)}
    if(id!==serial)return;
    running=false;run([row]);
  }
  return {open,clear};
})();
