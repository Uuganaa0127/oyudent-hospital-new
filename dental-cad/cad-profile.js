"use strict";
// Ordinarily an IndexedDB profile shared by local sessions. Do not keep any
// case identifiers, text fields, mesh points or reference labels in it.
const CadProfile=(()=>{
  const $=id=>document.getElementById("style"+id);
  let state=CadLearn.empty(),revision=0,db=null,connecting,ctx,busy=false;
  const key="personal";
  const stats=()=>CadLearn.stats(state);
  function note(message="",error=false){
    $("Status").textContent=message;$("Status").classList.toggle("error",error);
  }
  function connect(){
    return new Promise((resolve,reject)=>{
      const q=indexedDB.open("oyudent-design-learning",1);
      q.onupgradeneeded=()=>q.result.createObjectStore("profiles");
      q.onerror=q.onblocked=()=>reject(Error("Storage is unavailable."));
      q.onsuccess=()=>{db=q.result;db.onversionchange=()=>{db.close();db=null};resolve()};
    });
  }
  async function ready(){
    if(!connecting)connecting=connect().catch(()=>{db=null});
    await connecting;
    if(!db)return state;
    const data=await new Promise((resolve,reject)=>{
      const r=db.transaction("profiles").objectStore("profiles").get(key);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error("Failed to load the local profile."));
    });
    state=data?CadLearn.validate(data.state):CadLearn.empty();
    revision=data?.revision??0;
    return state;
  }
  async function save(value){
    const next=CadLearn.validate(value);
    if(db)await new Promise((resolve,reject)=>{
      const tx=db.transaction("profiles","readwrite"),store=tx.objectStore("profiles"),r=store.get(key);
      let message="No changes were saved. Check storage space and try again.";
      r.onsuccess=()=>{
        if((r.result?.revision??0)!==revision){
          message="Another window changed the profile. Reopen this panel to load its version.";
          tx.abort();return;
        }
        store.put({revision:revision+1,state:next},key);
      };
      tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error(message));
    });
    revision++;state=next;ctx?.refresh();
  }
  async function run(fn){
    if(busy)return;
    busy=true;$("Body").inert=true;$("Close").disabled=true;note();
    try{await fn()}
    catch(e){note(e.message,true)}
    finally{busy=false;$("Body").inert=false;$("Close").disabled=false;render()}
  }
  function render(){
    const {project:p}=ctx,info=stats();
    $("Count").textContent=info.local;$("Practice").textContent=info.practice;
    $("Where").textContent=db?"Saved in this desktop profile":"Session only · Export before closing";
    $("Undo").disabled=$("Export").disabled=!info.count;
    $("Teach").disabled=!p.result||p.kind==="cast";
    $("Teach").textContent=p.demo?"Learn from this practice design":"Learn from this reviewed design";
    $("Current").textContent=CadProject.kinds[p.kind]+(p.kind==="cast"?"":"  ·  FDI "+p.tooth)+(p.demo?"  ·  Practice":"  ·  Local case");
    let text=p.kind==="cast"?"The style model does not change study casts.":"No matching examples yet.";
    if(p.kind!=="cast"){
      try{
        const guess=CadLearn.predict(state,p);
        if(guess.count){
          const terms=Object.entries(guess.options).map(([k,v])=>(CadProject.params[k]?.[0]||k)+" "+Number(v).toFixed(2));
          text=guess.count+" matching example"+(guess.count===1?"":"s")+(terms.length?" · "+terms.join(" · "):"");
        }
      }catch{ text="Mark the site to compare a prediction." }
    }
    $("Prediction").textContent=text;
  }
  async function teachMany(files){
    if(!files.length)return;
    if(files.length>128)throw Error("Choose up to 128 reviewed .oycad files.");
    let next=state,added=0,skipped=0,reason="";
    for(const f of files){
      note("Reading reviewed designs · "+(added+skipped+1)+" / "+files.length);
      try{
        if(f.size>CadFile.limits.bytes||!f.name.toLowerCase().endsWith(".oycad"))throw Error("Choose .oycad files up to 256 MiB.");
        const p=CadProject.load(await f.arrayBuffer());
        if(!p.result||p.kind==="cast")throw Error("An editable restoration is required.");
        next=CadLearn.add(next,p);added++;
      }catch(e){reason=e.message;skipped++}
    }
    if(added)await save(next);
    note("Added "+added+" · Skipped "+skipped+(reason?". Last skipped file — "+reason:"."),!added);
  }
  function init(){
    const d=document.createElement("dialog");d.id="styleDialog";d.setAttribute("aria-labelledby","styleTitle");
    d.innerHTML=`<div class="dialogHead"><h2 id="styleTitle">Local learning</h2><button id="styleClose" aria-label="Close learning">✕</button></div>
      <div id="styleBody">
        <div class="styleStats"><div><b id="styleCount">0</b><span>Local examples</span></div>
          <div><b id="stylePractice">0</b><span>Practice examples</span></div></div>
        <p id="styleWhere"></p>
        <h3 id="styleCurrent"></h3><p id="stylePrediction"></p>
        <button class="wide primary" id="styleTeach">Learn from this design</button>
        <button class="wide secondary" id="styleBatch">Learn from reviewed .oycad files</button>
        <p>Teach only designs you have reviewed. Future proposals use similar cases to estimate exterior shape and brush adjustments. Practice and local cases learn separately.</p>
        <p>Up to 128 numeric examples are retained. At capacity, export a backup and undo examples to make room. The profile omits names, scans and notes. Store exported profiles privately.</p>
        <div class="choices"><button id="styleUndo">Undo last</button><button id="styleExport">Export profile</button>
          <button id="styleImport">Load profile</button></div>
        <input type="file" id="styleFiles" multiple accept=".oycad" hidden>
        <input type="file" id="styleFile" accept=".oylearn" hidden>
        <div id="styleReplace" hidden><p id="stylePrompt"></p><div class="choices"><button id="styleCommit">Replace profile</button><button id="styleCancel">Cancel</button></div></div>
      </div>
      <div id="styleStatus" role="status"></div>`;
    document.body.append(d);
    $("Close").onclick=()=>d.close();
    d.oncancel=e=>{if(busy)e.preventDefault()};
    d.onclose=()=>{ctx=null;$("Commit").onclick=null;$("Files").value=$("File").value=""};
    $("Teach").onclick=()=>run(async()=>{
      await save(CadLearn.add(state,ctx.project));
      note("Learned one "+(ctx.project.demo?"practice":"local")+" example. Run Auto design to compare.");
    });
    $("Undo").onclick=()=>run(async()=>{await save(CadLearn.undo(state));note("Removed the last example.")});
    $("Export").onclick=()=>run(async()=>{if(await ctx.download(new TextEncoder().encode(JSON.stringify(state)),"Oyudent-design-style.oylearn"))note("Saved your learning profile.")});
    $("Batch").onclick=()=>{$("Files").value="";$("Files").click()};
    $("Files").onchange=e=>run(()=>teachMany(Array.from(e.target.files)));
    $("Import").onclick=()=>{$("File").value="";$("File").click()};
    $("File").onchange=e=>run(async()=>{
      const file=e.target.files[0];if(!file)return;
      if(file.size>128*1024)throw Error("Choose an .oylearn profile up to 128 KiB.");
      const next=CadLearn.validate(JSON.parse(await file.text()));
      $("Replace").hidden=false;
      $("Prompt").textContent="Replace all "+stats().count+" examples with the imported "+CadLearn.stats(next).count+"? Export a backup first if needed.";
      $("Commit").onclick=()=>run(async()=>{await save(next);$("Replace").hidden=true;note("Imported profile.")});
    });
    $("Cancel").onclick=()=>{$("Replace").hidden=true;$("Commit").onclick=null};
  }
  function open(config){
    if(!$("Dialog"))init();
    ctx=config;$("Replace").hidden=true;$("Dialog").showModal();
    run(async()=>{await ready();ctx.refresh()});
  }
  return {open,ready,stats};
})();
