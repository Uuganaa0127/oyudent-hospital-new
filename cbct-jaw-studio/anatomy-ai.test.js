"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const CBCT=require("./core"),Surface=require("./surface"),ToothAI=require("./tooth-ai");
Object.assign(global,{CBCT,Surface,ToothAI});
const A=require("./anatomy-ai");
const {dentalGeometry}=require("./dental");
// Exercise the browser controls with a synthetic label grid and no server.
function viewer(scan,grid,lang="en"){
  const nodes=new Map();
  function element(){
    return {children:[],style:{},attributes:{},
      append(...items){this.children.push(...items)},
      replaceChildren(){this.children=[]},
      setAttribute(key,value){this.attributes[key]=value},
      querySelector(tag){return this[tag]??=element()},
      querySelectorAll(){return this.inputs??=[element(),element(),element()]}};
  }
  const $=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)};
  $("canalPredictions").parentElement={append(b){nodes.set(b.id,b)}};
  $("autoPrediction").checked=true;
  const ctx=vm.createContext({$,CBCT,Surface,setTimeout,URLSearchParams,location:{search:"?lang="+lang},
    document:{createElement:element,querySelector:()=>({})},volume:scan,dental:grid,
    ToothAI:{...ToothAI,infer:async()=>ctx.sample},panorama:{path:()=>[]},drawScene(){}});
  vm.runInContext(fs.readFileSync(require.resolve("./anatomy-ai"),"utf8"),ctx);
  return {ctx,$,ai:ctx.AnatomyAI};
}
async function checkControls(scan,grid,d){
  const {ctx,$,ai}=viewer(scan,grid);
  assert.equal(ai.material(3).title,A.material(3).title);
  ai.showExample({...scan,educational:true},{});
  assert.equal(ai.model(),null);
  ctx.sample=d;
  await ai.imported(true);assert.equal(ai.surface(),null);
  await ai.imported(false);
  assert(ai.surface(),$("predictionStatus").textContent);
  const sections=ai.surface().sections,layer=id=>sections.find(s=>s.id===id);
  const rows=$("predictionList").children;
  assert.equal(rows.length,sections.length);
  assert.deepEqual(rows.filter(row=>row.h3).map(row=>row.h3.textContent),
    ["Jawbones","Mandibular canals","Upper teeth","Lower teeth"]);
  assert.match($("predictionStatus").textContent,/No estimate.*maxillary sinus/);
  assert.equal($("airwayPredictions").disabled,true);
  const [,color,opacity]=rows[0].inputs;
  color.value="#ff0000";color.oninput();
  opacity.valueAsNumber=47;opacity.oninput();
  $("canalFocus").onclick();
  for(const id of [3,4])assert(layer(id).visible && layer(id).alpha===1);
  for(const id of [1,42])assert(layer(id).visible && layer(id).alpha<.4);
  for(const id of [2,11])assert(!layer(id).visible);
  $("showPredictions").onclick();
  assert.equal(layer(1).alpha,.47);assert.equal(layer(1).color,"#ff0000");
  $("canalPredictions").onclick();
  assert.deepEqual(Array.from(sections.filter(s=>s.visible),s=>s.id),[3,4]);
  rows[0].button.onclick();
  assert.equal(sections.filter(s=>s.visible).length,1);
  $("resetPredictions").onclick();
  assert(sections.every(s=>s.visible && s.alpha===A.material(s.id).alpha && s.color===A.material(s.id).color));
  assert.equal(color.value,A.material(1).color);
  assert.equal(rows[0].output.textContent,"27%");

  const labels=d.bytes.map(id=>id===4?5:id===3?7:id);
  ctx.sample=ToothAI.labels({dims:scan.dims,start:d.start,step:d.step},scan.dims,labels,null,42);
  await ai.imported(false);
  assert($("canalFocus").disabled && $("canalPredictions").disabled);
  assert.match($("predictionStatus").textContent,/Left inferior alveolar canal, Right inferior alveolar canal/);
  assert(!$("airwayPredictions").disabled);
  $("airwayPredictions").onclick();
  for(const s of ai.surface().sections){
    assert.equal(s.visible,[2,5,7,11].includes(s.id));
    if(s.visible)assert.equal(s.alpha===1,[5,7].includes(s.id));
  }
  const local=viewer(scan,grid,"mn");
  local.ctx.sample=d;await local.ai.imported(false);
  assert.match(local.$("predictionStatus").textContent,/таамаглал/);
  assert.match(local.ai.surface().sections[2].title,/зүүн суваг/);
  assert.equal(local.$("canalFocus").textContent,"Сувгийг тодруулах");
  ai.reset();assert.equal(ai.surface(),null);
  assert.equal($("predictionList").children.length,0);
  return ctx;
}
function checkPaths(ctx){
  const {$}=ctx;
  Object.assign(ctx,{world:CBCT.world,jawMask:{},mpr:{cursor:()=>[1,2,3]}});
  $("anatomy").open=false;
  vm.runInContext(fs.readFileSync(require.resolve("./anatomy"),"utf8"),ctx);
  const path=side=>$("traces").children[side].children;
  path(0)[1].onclick();path(1)[1].onclick();
  assert.match(path(0)[0].children[1],/Left \(1\).*canal path/);
  const [color,opacity,output,restore]=path(0)[3].children;
  color.value="#123456";color.oninput();
  opacity.valueAsNumber=42;opacity.oninput();assert.equal(output.textContent,"42%");
  const calls=[],canvas={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},arc(){},stroke(){},
    fill(){calls.push([this.fillStyle,this.globalAlpha])}};
  const draw=()=>{calls.length=0;ctx.anatomyLayers.overlay(canvas,p=>p,[],1,0)};
  draw();assert.deepEqual(calls[2],["#123456",.42]);
  restore.onclick();draw();assert.deepEqual(calls[2],["#49e6ef",1]);
  const box=path(0)[0].children[0];
  box.checked=false;box.onchange();draw();assert.deepEqual(calls.at(-1),["#ffad54",1]);
  path(1)[2].onclick();draw();assert.equal(calls.length,0);
  ctx.volume={...ctx.volume};ctx.anatomyLayers.reset();
  assert.match(path(0)[0].children[1],/Left \(0\)/);
}
async function test(){
  const dims=[48,16,16],step=[.3,.3,.3],start=[0,0,0];
  const bytes=new Uint8Array(48*16*16);
  for(let z=2;z<14;z++)for(let y=3;y<12;y++)for(let x=0;x<48;x++)
    if(x%8>=2 && x%8<=5)bytes[(z*16+y)*48+x]=[1,2,3,4,11,42][Math.floor(x/8)];
  const scan={dims,data:bytes,basis:[[.3,0,0],[0,.3,0],[0,0,.3]],origin:[0,0,0]};
  const grid=dentalGeometry(scan,[0,1,2],[1,1,1]);
  const d=ToothAI.labels({dims,start,step},dims,bytes,null,42);
  const model=await A.assemble(d,scan,grid,()=>true,()=>{});
  assert.deepEqual(model.sections.map(s=>s.id),[1,2,3,4,11,42]);
  assert.equal(model.sections[5].title,"Tooth 48 ?");
  assert.equal(new Set(model.sections.map(s=>s.color)).size,6);
  const frame={width:160,height:64,data:new Uint8ClampedArray(160*64*4)};
  function render(){
    frame.data.fill(0);
    A.raster(model,frame,new Float32Array(160*64).fill(Infinity),([x,y,z])=>[10*x,10*z,y],[],()=>1,-Infinity,0);
  }
  render();
  assert(frame.data.some((v,i)=>i%4===3 && v===69));
  model.sections.forEach(s=>s.visible=s.id===42);
  model.sections[5].rgb=[1,0,0];model.sections[5].alpha=.5;
  render();
  assert(frame.data.some((v,i)=>i%4===3 && v===128));
  assert(frame.data.every((v,i)=>i%4===3||i%4===0||v===0));
  assert.equal(await A.assemble(d,scan,grid,()=>false,()=>{}),undefined);
  checkPaths(await checkControls(scan,grid,d));
  console.log("Anatomy layers, presets, manual paths, localization and stale scan checks passed.");
}
test().catch(e=>{console.error(e);process.exitCode=1});
