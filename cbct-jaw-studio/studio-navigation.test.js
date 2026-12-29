"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync(__dirname+"/studio-navigation.js","utf8");

// Simulate native dialog close events separately from .close() to cover rapid
// switches between tools that tear down workers and camera state on close.
function viewer({embedded=true,pending=false,mn=false}={}){
  class Element extends EventTarget{
    constructor(id){
      super();this.id=id;this.dataset={};this.attrs={};
      const classes=new Set();
      this.classList={add:name=>classes.add(name),contains:name=>classes.has(name),
        toggle:name=>classes.has(name)?classes.delete(name):classes.add(name)};
    }
    append(child){(this.children??=[]).push(child)}
    insertBefore(group){this.switcher=group}
    setAttribute(k,v){this.attrs[k]=String(v)}
    getAttribute(k){return this.attrs[k]}
    click(){this.dispatchEvent(new Event("click"))}
    close(){this.open=false;closing.push(this)}
    scrollIntoView(){this.scrolled=true}
    scrollTo(){this.scrolled=true}
  }
  const actions=["viewer","anatomy","scans","movement","teeth","splint","crown","veneer","bridge","rpd","patient","tracking"];
  const els={},el=k=>els[k]??=new Element(k);
  const closing=[],messages=[],native=[],buttons=[];
  const dialogs=["studio","marginStudio","restorationStudio","jawTracker","patient","other"].map(el);
  const rail=actions.map(k=>{
    const item=el("menu-"+k);
    item.dataset.studioNav=k;
    item.textContent="  "+k+"  ";
    return item;
  });
  const tabs=["display","scans","jaw"].map(el);
  const guard=el("guard");
  tabs.forEach(tab=>tab.addEventListener("click",()=>{
    tabs.forEach(b=>b.setAttribute("aria-pressed",b===tab));
  }));
  tabs[0].click();
  for(const [key,dialog] of Object.entries({studioOpen:"studio",splintOpen:"studio",
    marginOpen:"marginStudio",veneerOpen:"restorationStudio",bridgeOpen:"restorationStudio",rpdOpen:"restorationStudio",patientOpen:"patient",trackJaw:"jawTracker",stopVideo:null})){
    el(key).addEventListener("click",()=>{
      buttons.push(key);
      if(dialog)el(dialog).open=true;
      if(dialog==="restorationStudio")el(dialog).dataset.kind=key.replace("Open","");
      if(dialog==="studio")guard.setAttribute("aria-pressed",key==="splintOpen");
    });
  }
  const origin="https://clinic.example",location={origin,hash:pending?"#case":"",search:mn?"?lang=mn":""};
  const window=new EventTarget(),document=new EventTarget();
  window.parent=embedded?{postMessage:(msg,to)=>messages.push([JSON.parse(JSON.stringify(msg)),to])}:window;
  window.OyudentJawNav={postMessage:key=>native.push(key)};
  document.body=el("body");document.createElement=tag=>new Element(tag);
  document.getElementById=el;
  document.querySelector=q=>q==="aside"?el("aside"):q==='[data-work="guard"]'?guard:
    tabs.find(t=>q==='[data-tab="'+t.id+'"]');
  document.querySelectorAll=q=>q==="[data-studio-nav]"?rail:q==="dialog[open]"?
    dialogs.filter(d=>d.open):[...tabs,guard];
  let flush;
  class MutationObserver{constructor(fn){flush=fn}observe(){}}
  const scope={window,location,document,MutationObserver,URLSearchParams,volume:pending?null:{privateData:"do not share"}};
  vm.runInNewContext(code,scope);
  const nav=window.JawNav;
  const send=(action,options={})=>window.dispatchEvent(Object.assign(new Event("message"),
    {data:{type:"oyudent-studio",action},source:window.parent,origin,...options}));
  const click=action=>{
    document.closest=()=>el("menu-"+action);
    document.dispatchEvent(new Event("click"));
  };
  const closed=()=>closing.shift().dispatchEvent(new Event("close"));
  const check=active=>{
    assert.equal(nav.active,active);
    if(["viewer","anatomy","scans","movement"].includes(active))
      assert.equal(el("workspaceTitle").textContent,active);
    assert.deepEqual(rail.filter(item=>item.attrs["aria-pressed"]==="true").map(item=>item.dataset.studioNav),[active]);
    if(embedded)assert.deepEqual(messages.at(-1),[{type:"oyudent-studio-state",active},origin]);
    else assert.equal(native.at(-1),active);
  };
  return {nav,send,click,closed,flush,check,el,buttons,messages,native,scope};
}

{
  const {nav,send,click,closed,flush,check,el,buttons,messages}=viewer();
  for(const options of [{source:{}},{origin:"null"},{origin:"https://other.example"},
    {data:{type:"oyudent-case",action:"attach"}},{data:null}])send("attach",options);
  assert(!el("body").classList.contains("flutter-hosted"));
  assert.equal(messages.length,0);
  send("attach");check("viewer");
  assert(el("body").classList.contains("flutter-hosted"));
  send("constructor");send("demo");send("viewer",{origin:"null"});
  assert.equal(messages.length,1);
  send("anatomy");check("anatomy");assert(el("anatomy").scrolled);
  click("viewer");check("viewer");assert(!el("anatomy").open);
  send("movement");check("movement");
  el("scans").click();flush();check("scans");
  click("teeth");check("teeth");
  send("splint");check("splint");
  send("splint");assert.deepEqual(buttons,["studioOpen","splintOpen"]);
  el("guard").setAttribute("aria-pressed","false");flush();check("teeth");
  send("patient");send("crown");closed();check("crown");
  assert(!buttons.includes("patientOpen"));
  send("patient");closed();check("patient");
  send("tracking");closed();check("tracking");
  assert.deepEqual(buttons.slice(-2),["stopVideo","trackJaw"]);
  el("jawTracker").close();closed();check("scans");
  el("other").open=true;
  assert.equal(nav.open("teeth"),false);
  assert(el("other").open);
  assert(!el("studio").open);
  el("navFold").click();assert(el("body").classList.contains("rail-folded"));
  assert.equal(el("navFold").attrs["aria-expanded"],"false");
  el("navFold").click();assert.equal(el("navFold").attrs["aria-expanded"],"true");
}
{
  const {send,check,el,flush,scope,buttons}=viewer({pending:true});
  send("attach");send("crown");send("splint");flush();
  assert.deepEqual(buttons,[]);
  scope.volume={};flush();assert.deepEqual(buttons,[]);
  el("case").classList.add("ready");flush();check("splint");
  assert.deepEqual(buttons,["splintOpen"]);
}
{
  const {send,el,scope,buttons,flush,check}=viewer();
  el("exampleLoading").open=true;
  send("attach");send("splint");
  scope.document.dispatchEvent(new Event("studyreset"));
  flush();assert.deepEqual(buttons,[]);
  scope.volume={educational:true};
  el("exampleLoading").open=false;
  flush();check("splint");
  assert.deepEqual(buttons,["splintOpen"]);
}
{
  const {nav,send,check,scope,native}=viewer({embedded:false});
  send("attach");assert.deepEqual(native,[]);
  assert(nav.open("attach"));check("viewer");
  scope.volume=null;assert.equal(nav.open("teeth"),false);
  scope.volume={};assert(nav.open("movement"));check("movement");
}
{
  const {nav,send,scope,buttons,check,el,closed}=viewer();
  scope.volume=null;
  scope.location.hash="#camera";
  send("attach");send("tracking");check("tracking");
  assert.equal(nav.open("teeth"),false);
  assert.deepEqual(buttons,["stopVideo","trackJaw"]);
  el("jawTracker").close();closed();check("viewer");
  // The example bootstrap must exit before touching the DOM or fetching a sample.
  vm.runInNewContext(fs.readFileSync(__dirname+"/paired-case.js","utf8"),{location:scope.location});
}
{
  const {send,scope,buttons,el,flush,check}=viewer({pending:true});
  send("attach");send("tracking");flush();
  assert.deepEqual(buttons,[]);
  scope.volume={};el("case").classList.add("ready");flush();
  check("tracking");assert.deepEqual(buttons,["stopVideo","trackJaw"]);
}
{
  const {send,closed,check,el}=viewer();
  send("attach");
  for(const kind of ["veneer","bridge","rpd"]){
    send(kind);check(kind);assert.equal(el("restorationStudio").dataset.kind,kind);
  }
  send("crown");closed();check("crown");
  send("veneer");closed();check("veneer");
  send("scans");closed();check("scans");
}
console.log("Navigation, origin checks, dialog cleanup, case gate and native state passed.");

for(const mn of [true,false]){
  const {el,scope,nav,closed}=viewer({mn});
  const original=scope.volume;
  for(const name of ["exampleInfo","restorationStudio","marginStudio"]){
    const group=el(name).switcher;
    assert.equal(group.attrs["aria-label"],mn?"Загвар":"Design");
    assert.deepEqual(group.children.slice(1).map(item=>item.dataset.studioNav),["veneer","rpd","crown","bridge"]);
    assert.equal(group.children[1].textContent,mn?"AI нүүрэвч":"AI Veneer");
  }
  function choose(name,key){
    const button=el(name).switcher.children.find(item=>item.dataset.studioNav===key);
    scope.document.closest=()=>button;
    scope.document.dispatchEvent(new Event("click"));
  }
  choose("exampleInfo","veneer");assert.equal(nav.active,"veneer");
  choose("restorationStudio","rpd");assert.equal(nav.active,"rpd");
  choose("restorationStudio","crown");closed();assert.equal(nav.active,"crown");
  choose("marginStudio","bridge");closed();assert.equal(nav.active,"bridge");
  assert.equal(scope.volume,original);
}
