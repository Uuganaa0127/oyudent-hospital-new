"use strict";
// Local, explicitly installed collections. Case data is never saved in this DB.
const CadLibraryPanel=(()=>{
  const $=id=>document.getElementById("lib"+id);
  const order=[1,2,4,3].flatMap(q=>Array.from({length:8},(_,i)=>q*10+([1,4].includes(q)?8-i:i+1)));
  const toothType=fdi=>["","Central incisor","Lateral incisor","Canine","First premolar","Second premolar","First molar","Second molar","Third molar"][fdi%10];
  const recent=new Map();
  let online=false;
  let view,ctx,db,pack,item,draft,working=false,active="",builtIn,installed=[],storageFailed=false,fitted=false;
  const sheet=()=> $("Panel");
  function say(msg="",bad=false){
    $("Message").textContent=msg;
    $("Message").classList.toggle("error",bad);
  }
  async function run(fn){
    if(working)return;
    working=true;sheet().setAttribute("aria-busy","true");say("Reading geometry…");
    try{await fn()}
    catch(e){say(e.message||String(e),true)}
    finally{working=false;sheet().removeAttribute("aria-busy")}
  }
  function connected(){
    if(db)return Promise.resolve(db);
    return new Promise((resolve,reject)=>{
      const r=indexedDB.open("oyudent-tooth-packs",1);
      r.onupgradeneeded=()=>r.result.createObjectStore("library");
      r.onblocked=r.onerror=()=>reject(Error("Local library storage unavailable."));
      r.onsuccess=()=>{db=r.result;db.onversionchange=()=>{db.close();db=null};resolve(db)};
    });
  }
  async function request(method,...args){
    const conn=await connected();
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction("library",method==="get"||method==="getAllKeys"?"readonly":"readwrite");
      const r=tx.objectStore("library")[method](...args);
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||Error("Unable to access the local library."));
    });
  }
  async function refresh(){
    let keys=[];
    try{keys=await request("getAllKeys");storageFailed=false}
    catch{storageFailed=true}
    installed=[...new Set([...included().slice(1).map(p=>p.name),...keys,...recent.keys()])].filter(k=>typeof k==="string");
    const sel=$("Collection");
    sel.replaceChildren(new Option(builtIn.name+"  ·  Included",""));
    for(const name of installed)sel.add(new Option(name+(recent.has(name)?"  ·  Session":""),name));
    sel.value=active;
  }
  const hint=()=>storageFailed?"Desktop storage unavailable. Export a pack to keep it.":"Installed packs stay in this desktop profile. Keep an exported copy.";
  function target(){
    const {project:p}=ctx;
    return p.kind==="crown"?p.options.library:p.options.donors?.[+$("Unit").value];
  }
  function position(){
    const ids=CadCatalog.targets(ctx.project);
    return ids[+$("Unit").value||0]??null;
  }
  function choices(){
    if(draft)return draft.items;
    return ["crown","bridge","rpd"].includes(ctx.project.kind)?
      CadCatalog.donors(pack.items,position(),$("Scope").value):pack.items;
  }
  function focus(wanted){
    const list=choices();
    selectTooth(list.find(t=>t.fdi===wanted)||list.find(t=>t.fdi===position())||list[0]);
  }
  function selectPack(next,key="",wanted){
    pack=next;active=key;draft=null;
    $("Collection").value=key;
    $("Source").textContent=[pack.source,pack.license].filter(Boolean).join("\n\n");
    $("Details").hidden=!$("Source").textContent;
    $("Details").open=false;
    $("Remove").hidden=!key||included().some(p=>p.name===key);
    $("Remove").textContent="Remove";
    $("Manager").hidden=false;$("Editor").hidden=true;$("Unit").disabled=false;
    $("Install").disabled=$("New").disabled=$("Online").disabled=false;
    const ref=target();
    const fdi=wanted??(ref?.name===pack.name?ref.fdi:position());
    online=false;toggleCatalog(false);
    focus(fdi);
    say(hint());
  }
  async function choose(key,wanted){
    if(!key)return selectPack(builtIn,"",wanted);
    const builtin=included().find(p=>p.name===key);
    if(builtin)return selectPack(builtin,key,wanted);
    const bytes=recent.get(key)||await request("get",key);
    const next=CadLibrary.decode(bytes);
    if(next.name!==key)throw Error("This pack's name has changed. Import the original package again.");
    selectPack(next,key,wanted);
  }
  function selectTooth(next){
    item=next;
    const p=ctx.project,ref=target(),multi=p.kind==="bridge"||p.kind==="rpd";
    const dest=position(),shown=choices(),hasTarget=!!dest&&(p.kind==="crown"||multi);
    const retained=next&&ref?.name===(draft||pack)?.name&&ref?.fdi===next.fdi;
    $("Mirror").checked=!!(next&&!draft&&(retained?(multi?ref.mirror:p.options.mirror):
      hasTarget&&CadCatalog.opposite(dest)===next.fdi));
    const all=(draft||pack).items,teeth=new Map(all.map(i=>[i.fdi,i]));
    const single=!draft&&hasTarget&&$("Scope").value==="target";
    $("ScopeRow").hidden=!!draft||!hasTarget;
    $("Count").textContent=draft?all.length+" / 32":shown.length+" of "+all.length;
    $("Grid").style.gridTemplateColumns=single?"1fr":"repeat(8,minmax(0,1fr))";
    $("Grid").hidden=!draft&&!shown.length;
    $("Empty").hidden=!!draft||!!shown.length;
    $("Empty").textContent="No matching tooth for FDI "+dest+". Change the library or show more donor teeth.";
    for(const b of $("Grid").children){
      const fdi=+b.value;
      b.hidden=!draft&&!shown.some(t=>t.fdi===fdi);
      b.disabled=!teeth.has(fdi);
      b.textContent=!b.hidden&&single?"FDI "+dest+"  ·  "+(fdi===dest?toothType(dest):"Donor "+fdi+" from opposite side"):fdi;
      b.setAttribute("aria-pressed",String(next?.fdi===fdi));
      b.title=teeth.get(fdi)?.label||"Empty FDI "+fdi;
    }
    $("Selected").textContent=next?"FDI "+next.fdi+"  ·  "+next.label:draft?"No teeth added":"Choose another donor";
    $("Size").textContent=next?CadView.bounds(next.mesh).size.map(x=>x.toFixed(1)).join(" × ")+" mm   ·   "+(next.mesh.triangles.length/3).toLocaleString("en-US")+" faces":draft?"Select one or more tooth meshes":"Select a matching tooth from another library.";
    $("Apply").disabled=!!draft||!next||(!multi&&p.kind!=="crown")||!dest;
    $("Apply").textContent=draft?"Finish library first":multi?"Apply to "+(dest?"FDI "+dest:"unit "+(+$("Unit").value+1)):p.kind==="crown"?"Apply to crown "+p.tooth:"Open a crown or span";
    $("Drop").disabled=!draft||!next;
    $("Finish").disabled=!draft||!all.length;
    $("Info").textContent=draft?"Use isolated tooth meshes in millimetres. Set the direction pointing toward the biting surface before adding files.":p.kind==="crown"||multi?
      "Transfer surface relief to the current design. "+(p.sculpted?"Regenerating replaces sculpt edits. Undo restores them.":"The case retains its own copy of the relief."):"You can browse, install and export packs here. Use a crown, bridge or partial denture to apply anatomy.";
    if(!draft&&pack.source?.includes("University of Dundee"))$("Info").textContent+=" Keep the Dundee credits with shared adaptations.";
    $("Preview").style.visibility=next?"visible":"hidden";
    $("Fit").hidden=!ctx.preview||$("Apply").disabled;
    if($("Fit").hidden)fitted=false;
    paint();
  }
  function paint(){
    const next=item;
    if(fitted){
      try{
        const p=ctx.preview(pack,item,$("Mirror").checked,+$("Unit").value);
        const mesh=p.result.mesh;
        view.fit(mesh,p.kind==="crown"?1.87:1.33);
        Object.assign(view.cam,{yaw:p.sample==="molar"?3.42:p.kind==="crown"?.27:p.sample==="scan"?-1.235:1.07,tilt:1.16});
        view.update({layers:[{role:"design",mesh,opacity:1},{role:"working",mesh:p.scan,opacity:1}]});
        $("Fit").textContent="Show donor";$("Fit").setAttribute("aria-pressed","true");
        return;
      }catch(e){fitted=false;say(e.message,true)}
    }
    $("Fit").textContent="Preview on case";$("Fit").setAttribute("aria-pressed","false");
    if(next){
      view.fit(next.mesh,1.52);
      Object.assign(view.cam,{yaw:.27,tilt:.98});
    }
    view.update({layers:next?[{role:"design",mesh:next.mesh,opacity:1,ivory:true}]:[]});
  }
  async function keep(next,bytes){
    const original=included().find(p=>p.name===next.name);
    if(original){
      const src=CadLibrary.encode(original);
      if(src.length!==bytes.length||!src.every((v,i)=>v===bytes[i]))throw Error("A built-in library already uses this name. Choose another name.");
      selectPack(original,original===builtIn?"":original.name);say("This pack is included. Selected "+original.name+".");return;
    }
    if(next.name===builtIn.name||installed.includes(next.name)){
      if(next.name!==builtIn.name){
        const before=recent.get(next.name)||await request("get",next.name);
        if(before?.length===bytes.length&&before.every((v,i)=>v===bytes[i])){
          selectPack(next,next.name);say("Already installed. Selected "+next.name+".");return;
        }
      }
      throw Error("That library name is in use. Choose a new name or remove the old copy first.");
    }
    try{await request("add",bytes,next.name)}
    catch(e){
      if(e.name==="ConstraintError")throw Error("Library already installed. Reopen this window.");
      recent.set(next.name,bytes);
    }
    await refresh();selectPack(next,next.name);
    say(recent.has(next.name)?"Session only. Export a pack before closing the studio.":"Installed "+next.name+" with "+next.items.length+" teeth.",recent.has(next.name));
  }
  async function install(file){
    if(!file){say(hint());return}
    if(/\.glb$/i.test(file.name))return sourceFiles([file]);
    if(/\.zip$/i.test(file.name)){
      if(file.size>CadZip.limits.bytes)throw Error("Choose a ZIP up to 128 MiB.");
      const next=await CadZip.read(await file.arrayBuffer(),file.name);
      await keep(next,CadLibrary.encode(next));return;
    }
    if(file.size>CadLibrary.limits.bytes)throw Error("Choose an .oylib pack up to 64 MiB.");
    const bytes=new Uint8Array(await file.arrayBuffer());
    await keep(CadLibrary.decode(bytes),bytes);
  }
  function edit(copy){
    draft={name:copy?(pack.name.slice(0,49)+" copy"):"",items:copy?pack.items.slice():[]};
    if(copy){draft.source=pack.source;draft.license=pack.license}
    $("Name").value=draft.name;
    $("Capture").hidden=ctx.project.kind!=="crown"||!ctx.project.result;
    $("Manager").hidden=true;$("Editor").hidden=false;$("Unit").disabled=true;
    $("Install").disabled=$("New").disabled=$("Online").disabled=true;
    $("FDI").value=String(position()||ctx.project.tooth);$("Axis").value="+Z";
    selectTooth(draft.items[0]);say("Only add de-identified models that you have permission to use.");
    $("Name").focus();
  }
  async function addMeshes(files){
    if(!files.length){say();return}
    if(files.length+draft.items.length>32)throw Error("A pack can contain up to 32 teeth.");
    if(files.reduce((s,f)=>s+f.size,0)>CadImport.limits.bytes)throw Error("Add up to 128 MiB of meshes at a time.");
    const used=new Set(draft.items.map(i=>i.fdi)),added=[];
    for(const file of files){
      const base=file.name.replace(/\.[^.]+$/,"");
      const matches=[...base.matchAll(/(?:^|[^0-9])([1-4][1-8])(?=$|[^0-9])/g)];
      const fdi=files.length===1?+$("FDI").value:matches.length===1?+matches[0][1]:0;
      if(!order.includes(fdi))throw Error("Use one FDI number in each filename, such as 16.stl or Molar_26.obj.");
      if(used.has(fdi))throw Error("Duplicate FDI "+fdi+". Remove the existing tooth or choose another position.");
      used.add(fdi);
      const source=CadImport.read(await file.arrayBuffer(),file.name).mesh;
      const mesh=CadImport.orient(source,$("Axis").value);
      added.push({fdi,mesh,label:toothType(fdi)});
    }
    const valid=CadLibrary.create("Draft",draft.items.concat(added),draft);
    draft.items=valid.items;
    selectTooth(draft.items.find(i=>i.fdi===added[0].fdi));
    $("FDI").value=String(order.find(i=>!used.has(i))||ctx.project.tooth);
    say("Added "+added.length+" teeth to the draft. Review the orientation and save the library.");
  }
  function toggleCatalog(value){
    online=value;$("Catalog").hidden=!online;$("Local").hidden=online;
    $("Online").textContent=online?"Back to library":"Online libraries";
    $("Online").setAttribute("aria-pressed",String(online));
    $("Apply").hidden=$("MirrorLabel").hidden=online;
    for(const key of ["New","Install"])$(key).hidden=online;
    $("Fit").hidden=online||!ctx.preview||$("Apply").disabled;
  }
  function showCatalog(){
    if(online){toggleCatalog(false);focus(item?.fdi);say(hint());return}
    const pack=CadCatalog.included();
    const dest=position(),matching=CadCatalog.donors(pack.items,dest);
    const donor=matching[0]||pack.items[0];
    fitted=false;toggleCatalog(true);
    $("Fetch").disabled=!window.oyudentDesktop?.downloadLibrary;
    $("Fetch").title=$("Fetch").disabled?"Use the ZIP link and import the saved source file.":"Retrieve a public archive from GitHub";
    $("Subset").hidden=!dest;
    $("Subset").textContent="Install only donor "+donor.fdi;
    $("Selected").textContent="FDI "+donor.fdi+"  ·  "+donor.label;
    $("Size").textContent=dest&&dest!==donor.fdi?"For FDI "+dest+", Mirror on apply is selected initially.":"Preview of the cropped study model";
    $("Preview").style.visibility="visible";
    view.fit(donor.mesh,1.52);Object.assign(view.cam,{yaw:.27,tilt:.98});
    view.update({layers:[{role:"design",mesh:donor.mesh,opacity:1,ivory:true}]});
    say("No scans or case details are sent. Online actions contact external sites.");
  }
  async function addCatalog(next){
    $("Scope").value="target";
    await keep(next,CadLibrary.encode(next));
  }
  async function sourceFiles(files){
    if(!files.length){say();return}
    if(files.length===1&&/\.zip$/i.test(files[0].name)){
      $("Scope").value="target";return install(files[0]);
    }
    if(files.length>16)throw Error("Choose up to 16 permanent Dundee tooth GLBs.");
    const ids=[];
    for(const f of files){
      if(CadCatalog.record(f.name)?.bytes!==f.size)throw Error("Choose individual permanent tooth GLBs from the linked ZIP. Other GLBs are unsupported.");
      ids.push(await CadCatalog.verify(f.name,await f.arrayBuffer()));
    }
    await addCatalog(CadCatalog.subset(ids));
  }
  async function external(key){
    if(!window.oyudentDesktop?.openLibrary)throw Error("Open the address displayed under Source links.");
    if(await window.oyudentDesktop.openLibrary(key)===false)throw Error("Could not open the browser. See Source links.");
    say("Opened the public source in your browser.");
  }
  function create(){
    const dialog=document.createElement("dialog");dialog.id="libPanel";dialog.setAttribute("aria-labelledby","libTitle");
    dialog.innerHTML=`
      <div class="dialogHead"><h2 id="libTitle">3D tooth libraries</h2><div class="libActions">
        <button class="secondary" id="libOnline">Online libraries</button>
        <button class="secondary" id="libInstall" title="Choose an .oylib pack or a ZIP of FDI-named meshes with the biting surface up (+Z)">Install .oylib / ZIP</button><button class="secondary" id="libNew">+ New library</button>
        <button id="libClose" aria-label="Close libraries">✕</button>
      </div></div>
      <div class="libColumns">
        <div class="libControls">
          <div id="libCatalog" hidden>
            <h3>Online library</h3>
            <h2>Dundee · Permanent teeth</h2>
            <p class="hint">16 teaching models · Upper and lower left · Mirror for the opposite side. Includes incisors, canines, premolars and molars.</p>
            <div class="libActions"><button id="libFetch" class="primary" style="flex:1">Download &amp; install</button><button id="libOffline" class="secondary" style="flex:1">Install offline copy</button></div>
            <button id="libSubset" class="wide secondary" style="margin-top:7px">Install one tooth</button>
            <p class="hint">The app verifies the public archive and installs the matching converted crowns. These cropped models use approximate scale. Check orientation and shape.</p>
            <div class="choices"><button id="libPublic">View originals ↗</button><button id="libZIPLink">Get ZIP ↗</button></div>
            <button id="libFromSource" class="wide secondary" style="margin-top:7px">Install source ZIP or Dundee GLBs</button>
            <input id="libSourceFile" type="file" accept=".glb,.zip" hidden multiple>
            <p class="hint">For single files, choose unchanged permanent tooth GLBs from the linked ZIP. Other GLBs and primary teeth are unsupported.</p>
            <small>© University of Dundee, School of Dentistry · CC BY 4.0</small>
            <details style="margin-top:9px"><summary>Source links and license</summary>
              <p class="hint" style="overflow-wrap:anywhere">https://sketchfab.com/DundeeDental/collections/permanent-teeth-4c0d0548c40c463c8cdceb6e0d08df7f<br>https://github.com/sameralseedbth-Dental/dental-3d-models<br>https://creativecommons.org/licenses/by/4.0/</p>
            </details>
          </div>
          <div id="libLocal">
          <div id="libManager">
            <label class="field">Active library<select id="libCollection"></select></label>
            <div class="libActions"><button id="libExport" class="secondary">Export pack</button><button id="libCopy">Edit a copy</button><button id="libRemove">Remove</button></div>
            <details id="libDetails"><summary>Source and license</summary><p id="libSource"></p></details>
          </div>
          <div id="libEditor" hidden>
            <label class="field">Library name<input type="text" maxlength="56" id="libName" placeholder="My anatomy collection"></label>
            <div class="row">
              <label class="field">Single tooth<select id="libFDI"></select></label>
              <label class="field">Bite direction<select id="libAxis"></select></label>
            </div>
            <button class="wide secondary" id="libAdd">+ Add STL, PLY or OBJ files</button>
            <button class="wide secondary" id="libCapture" style="margin-top:6px">+ Add current crown exterior</button>
            <p class="hint">For batch import, use FDI filenames such as 16.stl, 26.stl. A single file uses the selected number above.</p>
            <div class="libActions"><button class="primary" id="libFinish">Save library</button><button id="libDrop">Remove tooth</button><button id="libCancel">Cancel</button></div>
          </div>
          <label class="field" id="libUnitRow">Target in design<select id="libUnit"></select></label>
          <label class="field" id="libScopeRow" style="margin-top:12px">Donor teeth<select id="libScope">
            <option value="target">This tooth only</option><option value="family">Same family on this arch</option><option value="all">All donors in library</option>
          </select></label>
          <div class="row libHeading">Available teeth <span id="libCount"></span></div>
          <div id="libGrid" aria-label="FDI teeth"></div>
          <p id="libEmpty" class="hint" hidden></p>
          <p id="libInfo" class="hint"></p>
          </div>
        </div>
        <div class="libViewer">
          <div id="libPreview">
            <canvas id="libCanvas" aria-label="3D preview of selected library tooth"></canvas><canvas id="libMarks"></canvas>
            <div class="libActions"><button id="libTop">Occlusal</button><button id="libFront">Front</button><button id="libReset">Reset</button><button id="libFit">Preview on case</button></div>
          </div>
          <div class="libCaption"><strong id="libSelected"></strong><div id="libSize"></div><small>Drag to rotate · Scroll to zoom</small></div>
        </div>
      </div>
      <div class="libBottom"><span id="libMessage" role="status"></span><label id="libMirrorLabel"><input id="libMirror" type="checkbox"> Mirror on apply</label>
        <button class="primary" id="libApply">Apply tooth</button></div>
      <input id="libFile" hidden type="file" accept=".oylib,.zip,.glb"><input id="libMeshes" hidden type="file" multiple accept=".stl,.obj,.ply">
    `;
    document.body.append(dialog);
    for(const fdi of order){
      const b=document.createElement("button");
      b.value=String(fdi);b.textContent=fdi;b.onclick=()=>{say();selectTooth((draft||pack).items.find(i=>i.fdi===fdi))};
      $("Grid").append(b);
      $("FDI").add(new Option("FDI "+fdi,fdi));
    }
    for(const axis of CadProject.axes)$("Axis").add(new Option(axis,axis));
    const canvas=$("Canvas");
    view=CadView.create(canvas,$("Marks"));
    let drag=null;
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,yaw:view.cam.yaw,tilt:view.cam.tilt};
    };
    canvas.onpointermove=e=>{
      if(!drag)return;
      view.cam.yaw=drag.yaw+(drag.x-e.clientX)*.012;
      view.cam.tilt=Math.max(-Math.PI/2,Math.min(Math.PI/2,drag.tilt+(e.clientY-drag.y)*.012));
      view.update();
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onlostpointercapture=()=>drag=null;
    canvas.onwheel=e=>{
      e.preventDefault();view.cam.zoom=Math.min(6,Math.max(.3,view.cam.zoom*Math.exp(-e.deltaY*.0015)));view.update();
    };
    for(const [key,yaw,tilt] of [["Top",0,Math.PI/2],["Front",0,0],["Reset",.27,.98]]){
      $(key).onclick=()=>{Object.assign(view.cam,{yaw,tilt,zoom:1});view.update()};
    }
    $("Fit").onclick=()=>{fitted=!fitted;say();paint()};
    $("Mirror").onchange=()=>{if(fitted)paint()};
    $("Online").onclick=()=>{try{showCatalog()}catch(e){say(e.message,true)}};
    $("Public").onclick=()=>run(()=>external("dundee"));
    $("ZIPLink").onclick=()=>run(()=>external("teethzip"));
    $("Offline").onclick=()=>run(()=>addCatalog(CadCatalog.included()));
    $("Subset").onclick=()=>run(()=>{
      const donor=CadCatalog.donors(CadCatalog.included().items,position())[0];
      return addCatalog(CadCatalog.subset([donor.fdi]));
    });
    $("FromSource").onclick=()=>{$("SourceFile").value="";$("SourceFile").click()};
    $("SourceFile").onchange=e=>run(()=>sourceFiles(Array.from(e.target.files)));
    $("Fetch").onclick=()=>run(async()=>{
      say("Downloading the public Dundee archive from GitHub…");
      const f=await window.oyudentDesktop.downloadLibrary();
      if(!f){say("Download cancelled. The offline copy is available.");return}
      if(f.size>CadZip.limits.bytes)throw Error("Archive too large. Install the offline copy.");
      const pack=await CadZip.read(await f.arrayBuffer(),f.name||"Dundee.zip");
      const expected=CadCatalog.included();
      if(pack!==expected)throw Error("The source library has changed. Install the reviewed offline copy.");
      await addCatalog(pack);
    });
    $("Scope").onchange=()=>{focus(item?.fdi);say()};
    $("Install").onclick=()=>{$("File").value="";$("File").click()};
    $("File").onchange=e=>run(()=>install(e.target.files[0]));
    $("New").onclick=()=>edit(false);
    $("Copy").onclick=()=>edit(true);
    $("Collection").onchange=()=>run(async()=>{
      const name=$("Collection").value;$("Collection").value=active;await choose(name,item?.fdi);
    });
    $("Unit").onchange=()=>{focus(target()?.fdi);say()};
    $("Export").onclick=()=>run(async()=>{
      const base=pack.name.replace(/[\\/:*?"<>|]/g,"_").trim();
      if(await ctx.download(CadLibrary.encode(pack),"Oyudent-"+base+".oylib"))say("Saved library with all tooth geometry.");
    });
    $("Remove").onclick=()=>run(async()=>{
      if(!active)return;
      if($("Remove").textContent==="Remove"){
        $("Remove").textContent="Confirm removal";say("This removes the installed copy. Cases retain captured anatomy.");return;
      }
      if(!recent.delete(active))await request("delete",active);
      selectPack(builtIn);await refresh();say("Removed the local pack.");
    });
    $("Add").onclick=()=>{$("Meshes").value="";$("Meshes").click()};
    $("Capture").onclick=()=>run(()=>{
      const fdi=+$("FDI").value,mesh=CadLibrary.exterior(ctx.project.result);
      const valid=CadLibrary.create("Draft",draft.items.concat({fdi,mesh,label:toothType(fdi)}),draft);
      draft.items=valid.items;selectTooth(draft.items.at(-1));
      say("Added the crown exterior without the fitting surface or case details. Check permission before sharing.");
    });
    $("Meshes").onchange=e=>run(()=>addMeshes(Array.from(e.target.files)));
    $("Drop").onclick=()=>{
      draft.items=draft.items.filter(t=>t!==item);$("FDI").value=String(item.fdi);selectTooth(draft.items[0]);say();
    };
    $("Finish").onclick=()=>run(async()=>{
      const next=CadLibrary.create($("Name").value,draft.items,draft);
      await keep(next,CadLibrary.encode(next));
    });
    $("Cancel").onclick=()=>selectPack(pack,active);
    $("Apply").onclick=()=>run(()=>{
      ctx.apply(pack,item,$("Mirror").checked,+$("Unit").value);dialog.close();
    });
    $("Close").onclick=()=>{
      if(working)return;
      if(draft){selectPack(pack,active);return}
      dialog.close();
    };
    dialog.oncancel=e=>{e.preventDefault();$("Close").click()};
    dialog.onclose=()=>{if(dialog.open)return;draft=null;ctx=null;view.update({layers:[]})};
    dialog.addEventListener("click",e=>{if(working){e.preventDefault();e.stopImmediatePropagation()}},true);
    dialog.ondrop=e=>{
      e.preventDefault();e.stopPropagation();
      if(working)return;
      const list=Array.from(e.dataTransfer.files);
      if(list.length)run(()=>draft?addMeshes(list):online||list.every(f=>/\.glb$/i.test(f.name))?sourceFiles(list):install(list[0]));
    };
    dialog.ondragover=e=>{e.preventDefault();e.stopPropagation()};
  }
  function open(config){
    if(working)return;
    if(!sheet())create();
    ctx=config;fitted=false;$("Scope").value="target";
    const p=ctx.project,units=p.kind==="bridge"||p.kind==="rpd"?p.options.units:0;
    $("UnitRow").hidden=!units;
    const ids=CadCatalog.targets(p);
    $("Unit").replaceChildren(...Array.from({length:units},(_,i)=>new Option("Unit "+(i+1)+(ids[i]?"  ·  FDI "+ids[i]:"")+(p.options.donors?.[i]?"  ·  donor "+p.options.donors[i].fdi:""),i)));
    if(units)$("Unit").value=String(Number.isInteger(config.unit)&&config.unit>=0&&config.unit<units?config.unit:0);
    sheet().showModal();
    run(async()=>{
      builtIn=CadSamples.standard||builtIn||CadLibrary.create("Practice anatomy",[{fdi:36,label:"Practice molar",mesh:CadProject.demo().result.mesh}]);
      const dest=position();
      const prev=target()?.name||(pack&&CadCatalog.donors(pack.items,dest).length?pack.name:null)||
        included().find(p=>p.items.some(t=>t.fdi===dest))?.name||included().find(p=>CadCatalog.donors(p.items,dest).length)?.name;
      selectPack(builtIn);await refresh();
      if(ctx.file)await install(ctx.file);
      else await choose(installed.includes(prev)?prev:"",target()?.fdi);
      if(config.catalog)showCatalog();
    });
  }
  // Return only the requested pack. The design worker receives surface
  // profiles and labels, never a collection of full reference meshes.
  function included(){
    return [CadSamples.standard,CadSamples.mandibular].filter(Boolean);
  }
  async function names(){
    const names=new Set([...included().map(p=>p.name),...recent.keys()]);
    try{for(const k of await request("getAllKeys"))if(typeof k==="string")names.add(k)}catch{}
    return [...names];
  }
  async function profiles(name=""){
    let packs=included();
    if(name){
      const bank=packs.find(p=>p.name===name);
      packs=[bank||CadLibrary.decode(recent.get(name)||await request("get",name))];
    }
    return packs.flatMap(p=>p.items.map(({reference,fdi,label})=>({reference,fdi,label,name:p.name})));
  }
  return {open,names,profiles};
})();
