"use strict";
// Navigation only. The viewer owns the current study, dialogs and their cleanup.
(()=>{
  const byId=id=>document.getElementById(id);
  const screens=new Map([
    ["viewer",{tab:"display"}],["anatomy",{tab:"display"}],
    ["scans",{tab:"scans"}],["movement",{tab:"jaw"}],
    ["teeth",{dialog:"studio",button:"studioOpen"}],
    ["splint",{dialog:"studio",button:"splintOpen"}],
    ["crown",{dialog:"marginStudio",button:"marginOpen"}],
    ...["veneer","bridge","rpd"].map(k=>[k,{dialog:"restorationStudio",button:k+"Open"}]),
    ["patient",{dialog:"patient",button:"patientOpen"}],
    ["tracking",{dialog:"jawTracker",button:"trackJaw"}]
  ]);
  const dialogIds=new Set(Array.from(screens.values(),s=>s.dialog).filter(Boolean));
  dialogIds.add("layerStudio");
  const tab=name=>document.querySelector('[data-tab="'+name+'"]');
  const pressed=el=>el?.getAttribute("aria-pressed")==="true";
  const anatomy=byId("anatomy");
  const gate=location.hash==="#case" ? byId("case") : null;
  const exampleWait=byId("exampleLoading");
  const loading=()=>exampleWait?.open || gate && !gate.classList.contains("ready");
  let hosted=false,previous,queued,leaving;

  function current(){
    if(loading())return "viewer";
    if(byId("layerStudio")?.open)return "anatomy";
    for(const [key,screen] of screens){
      if(screen.dialog && byId(screen.dialog)?.open){
        if(screen.dialog==="restorationStudio")return byId(screen.dialog).dataset.kind;
        if(screen.dialog==="studio" && pressed(document.querySelector('[data-work="guard"]')))return "splint";
        return key;
      }
    }
    if(pressed(tab("scans")))return "scans";
    if(pressed(tab("jaw")))return "movement";
    return anatomy?.open?"anatomy":"viewer";
  }
  function sync(force=false){
    if(leaving)return;
    const active=current();
    if(!force && previous===active)return;
    previous=active;
    for(const item of document.querySelectorAll("[data-studio-nav]")){
      const selected=item.dataset.studioNav===active;
      item.setAttribute("aria-pressed",String(selected));
      if(selected && screens.get(active).tab && byId("workspaceTitle"))
        byId("workspaceTitle").textContent=item.textContent.trim();
    }
    if(!hosted)return;
    if(window.parent!==window && location.origin!=="null")
      window.parent.postMessage({type:"oyudent-studio-state",active},location.origin);
    if(window.parent===window)window.OyudentJawNav?.postMessage(active);
  }
  function open(action){
    if(action==="attach"){
      hosted=true;
      document.body.classList.add("flutter-hosted");
      sync(true);
      return true;
    }
    const screen=screens.get(action);
    if(!screen)return false;
    // Do not bypass the case-transfer click gate or load demo data on error.
    // A later navigation supersedes any action requested during transfer.
    if(loading() || leaving){queued=action;return true;}
    // A chair can use just the camera without loading any anatomy. Every
    // other entry point still requires a study and honors the import gate.
    const cameraOnly=location.hash==="#camera";
    if(cameraOnly ? action!=="tracking" : typeof volume==="undefined" || !volume)return false;
    const button=screen.tab?tab(screen.tab):byId(screen.button);
    if(!button || button.disabled)return false;
    const dialogs=document.querySelectorAll("dialog[open]");
    if(dialogs.length>1 || dialogs.length && !dialogIds.has(dialogs[0].id))return false;
    const dialog=dialogs[0];
    if(dialog?.id==="layerStudio" && action==="anatomy")return true;
    if(dialog && dialog.id!==screen.dialog){
      // close fires asynchronously. Let workers, media and drafts finish
      // cleanup before opening another tool, even after rapid menu clicks.
      queued=action;
      leaving=dialog;
      dialog.close();
      return true;
    }
    if(screen.tab){
      button.click();
      if(screen.tab==="display" && anatomy)anatomy.open=action==="anatomy";
      const sidebar=document.querySelector("aside");
      if(action==="anatomy"){
        anatomy?.scrollIntoView({block:"start"});
        globalThis.openLayerStudio?.();
      }
      else {
        sidebar?.scrollTo({top:0});
        if(window.matchMedia?.("(max-width:960px)").matches){
          if(action==="viewer")window.scrollTo({top:0});
          else sidebar?.scrollIntoView({block:"start"});
        }
      }
    }else if(current()!==action){
      // Tracking can reuse an existing video stream. Stop it first so that
      // starting the camera always requires a separate user action.
      if(action==="tracking")byId("stopVideo")?.click();
      button.click();
    }
    sync();
    return current()===action;
  }
  function refresh(){
    if(queued && !loading() && !leaving){
      const request=queued;
      queued=null;
      open(request);
    }
    sync();
  }
  const observer=new MutationObserver(refresh);
  for(const item of document.querySelectorAll("[data-tab], [data-work]"))
    observer.observe(item,{attributeFilter:["aria-pressed"]});
  for(const id of dialogIds){
    const dialog=byId(id);
    if(!dialog)continue;
    observer.observe(dialog,{attributeFilter:["open","data-kind"]});
    dialog.addEventListener("close",()=>{
      if(leaving===dialog)leaving=null;
      refresh();
    });
  }
  if(anatomy)observer.observe(anatomy,{attributeFilter:["open"]});
  if(gate)observer.observe(gate,{attributeFilter:["class"]});
  if(exampleWait)observer.observe(exampleWait,{attributeFilter:["open"]});
  document.addEventListener("studyreset",()=>{if(!loading())queued=null;});
  document.addEventListener("click",event=>{
    const item=event.target.closest?.("[data-studio-nav]");
    if(item){
      event.preventDefault();
      open(item.dataset.studioNav);
    }
  });
  // Route all Design entries through one case-aware navigation handler.
  // The dialog switcher keeps the four designs accessible while the sidebar
  // is inert behind a modal. The case shortcuts live inside the DenCT panel.
  function designSwitcher(parent,before){
    if(!parent?.insertBefore)return;
    const mn=new URLSearchParams(location.search).get("lang")==="mn";
    const group=document.createElement("div"),heading=document.createElement("strong");
    heading.textContent=mn?"Загвар":"Design";
    group.className="designSwitcher";
    group.setAttribute("role","group");
    group.setAttribute("aria-label",heading.textContent);
    group.append(heading);
    for(const [key,en,mo] of [["veneer","AI Veneer","AI нүүрэвч"],["rpd","AI RPD","AI RPD"],
      ["crown","AI Crown","AI бүрээс"],["bridge","AI Bridge","AI гүүр"]]){
      const button=document.createElement("button");
      button.type="button";button.dataset.studioNav=key;
      button.textContent=mn?mo:en;
      group.append(button);
    }
    parent.insertBefore(group,before||null);
  }
  for(const id of ["marginStudio","restorationStudio"]){
    const dialog=byId(id);
    designSwitcher(dialog,dialog?.firstChild);
  }
  designSwitcher(byId("exampleInfo"),byId("exampleHint"));
  const fold=byId("navFold");
  if(fold){
    const expanded=()=>fold.setAttribute("aria-expanded",String(!document.body.classList.contains("rail-folded")));
    fold.addEventListener("click",()=>{
      document.body.classList.toggle("rail-folded");
      expanded();
    });
    expanded();
  }
  window.addEventListener("message",event=>{
    if(window.parent===window || event.source!==window.parent ||
       event.origin==="null" || event.origin!==location.origin)return;
    const data=event.data;
    if(!data || typeof data!=="object" || Array.isArray(data) ||
       data.type!=="oyudent-studio" || typeof data.action!=="string")return;
    open(data.action);
  });
  window.JawNav=Object.freeze({open,get active(){return current();}});
  sync();
})();
