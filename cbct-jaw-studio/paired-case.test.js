"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs"),vm=require("node:vm");
const script=fs.readFileSync(require.resolve("./paired-case"),"utf8");
const sample=require("./paired-case");

test("a linked chart never requests sample assets or creates a synthetic fallback",()=>{
  const context={location:{hash:"#case"}};
  // There is intentionally no document in this context.
  vm.runInNewContext(script,context);
});

function start(search=""){
  const events={},nodes={},scripts=[];
  let fallback=0;
  function $(id){
    return nodes[id]??={hidden:id==="pairedDemo",options:[{},{}],addEventListener(){},removeAttribute(){},
      click(){fallback++},showModal(){this.open=true},close(){this.open=false}};
  }
  const context={location:{hash:"",search},URLSearchParams,$,volume:null,
    window:{addEventListener(){}},drawSlice(){},discardImport(){events.importstart()},
    document:{addEventListener(name,handler){events[name]=handler},
      createElement(){return {remove(){}}},head:{append(tag){scripts.push(tag)}}}};
  context.window.parent=context.window;
  vm.runInNewContext(script,context);
  assert.equal(scripts.length,1);
  return {context,events,$,tag:scripts[0],fallback:()=>fallback};
}
test("a missing local case uses the original synthetic demo",async()=>{
  const ui=start();
  ui.tag.onerror();
  await new Promise(setImmediate);
  assert.equal(ui.fallback(),1);
  assert(!ui.$("exampleLoading").open);
  assert(!ui.$("demo").hidden && ui.$("pairedDemo").hidden);
});
test("a pending sample cannot overwrite a study reset or a new file import",async()=>{
  for(const event of ["importstart","studyreset"]){
    const ui=start();
    ui.events[event]();
    ui.tag.onload();
    await new Promise(setImmediate);
    assert.equal(ui.fallback(),0);
    assert(!ui.$("exampleLoading").open);
  }
});

async function teachingViewer({embedded=false,available=true,tool="splint"}={}){
  const ui=start("?lang=mn&tool="+tool+"&arch=lower");
  const {context:c,$}=ui;
  const actions=[];
  if(embedded)c.window.parent={};
  $("exampleFit").selectedOptions=[{textContent:"Refined fit"}];
  // Stub expensive decoding only. Exercise the actual study and navigation handlers.
  Object.assign(c,{
    OyudentExample:{},arches:{},refreshArch(){},drawScene(){},expand(){},openTab(){},
    AnatomyAI:{showExample(){}},JawNav:{open(tool){actions.push(tool);return available}},
    load(scan){
      assert($("exampleLoading").open,"Navigation must stay queued through the study reset");
      ui.events.studyreset();
      c.volume=scan;actions.push("load");
    },
    status(){actions.push("status")}
  });
  c.window.open=(...args)=>actions.push(args);
  c.document.querySelector=selector=>{
    if(selector==="aside")return {};
    assert.match(selector,/data-arch="lower"/);
    return {click(){actions.push("lower")}};
  };
  vm.runInNewContext(`PairedCase.prepare=async()=>({
    scan:{educational:true},upper:{},lower:{},model:{sections:[]}
  });`,c);
  ui.tag.onload();
  await new Promise(setImmediate);
  return {...ui,actions};
}

test("DenCT replaces the synthetic control and an explicit click restores the downloaded pair",async()=>{
  const {context:c,$,actions,fallback}=await teachingViewer();
  assert.deepEqual(actions,["load","splint","lower"]);
  assert($("demo").hidden && !$("pairedDemo").hidden);
  assert.equal($("pairedDemo").textContent,"DenCT жишээ");
  const upper=c.arches.upper,lower=c.arches.lower;
  await $("pairedDemo").onclick({});
  assert.deepEqual(actions,["load","splint","lower","load"]);
  assert.notEqual(c.arches.upper,upper);
  assert.notEqual(c.arches.lower,lower);
  assert.equal(fallback(),0);
});

test("the teeth shortcut opens the requested crown editor after the example loads",async()=>{
  const {actions}=await teachingViewer({tool:"teeth"});
  assert.deepEqual(actions,["load","teeth","lower"]);
});

test("the standalone shortcut leaves embedded navigation and existing personal scans alone",async()=>{
  const {context:c,$,actions}=await teachingViewer({embedded:true});
  assert.deepEqual(actions,["load"]);
  const personal=c.volume={};
  await $("pairedDemo").onclick({});
  assert.equal(c.volume,personal);
  assert.deepEqual(actions,["load",["index.html?lang=mn","_blank","noopener,noreferrer"]]);
  c.location.hash="#case";
  await $("pairedDemo").onclick({});
  assert.equal(actions.length,2);
});

test("a failed shortcut keeps the downloaded study open",async()=>{
  const {context:c,actions,fallback}=await teachingViewer({available:false});
  assert.deepEqual(actions,["load","splint","status"]);
  assert(c.volume.educational);
  assert.equal(fallback(),0);
});

const teeth=require("./tooth");
test("the DenCT crown algorithm requires a matched oral scan",()=>{
  assert.throws(()=>teeth.teachingCrowns({educational:true,points:[[0,0,0]]},p=>p,-1),/correspondences/);
  assert.throws(()=>teeth.teachingCrowns({points:[[0,0,0]],crownVotes:[28]},p=>p,-1),/correspondences/);
});

function checkCrownRegions(arch,supplied,frame,sign){
  const expected=sign===1?14:11;
  const {raw,cuts}=teeth.teachingCrowns(arch,frame.local,sign);
  assert.equal(cuts.length-1,expected);
  assert.equal(raw.faces.length,arch.mesh.triangles.length);
  assert(raw.distances.every(s=>Number.isFinite(s) && s>=0 && s<=cuts.at(-1)));
  assert(cuts.every((s,i)=>i===0 || s-cuts[i-1]>=3));
  assert(teeth.partition(raw,cuts,6).centers.slice(1).every(Boolean),"No empty labels in ridge gaps");
  const other=teeth.teachingCrowns(supplied,frame.local,sign);
  assert.deepEqual(other.cuts,cuts,"Changing display registration must preserve native seams");
  assert.deepEqual(other.raw.distances,raw.distances);
  const label=(r,c)=>teeth.partition(r,c,6,new Uint8Array(raw.faces.length/3));
  const ids=label(raw,cuts),owners=new Map();
  for(let i=0;i<ids.length;i++){
    const id=arch.crownVotes[raw.faces[3*i]];
    if(!ids[i] || id<11 || (id<=26)!==(sign===1))continue;
    if(!owners.has(id))owners.set(id,new Uint32Array(cuts.length));
    owners.get(id)[ids[i]]++;
  }
  // Check that adjacent supported labels get distinct regions, rather
  // than just counting regions. The two upper restorations lack tooth IDs.
  const distinct=new Set();
  for(const votes of owners.values()){
    const best=Math.max(...votes),total=votes.reduce((s,n)=>s+n,0);
    if(total<100)continue;
    assert(best/total>.9);
    distinct.add(votes.indexOf(best));
  }
  assert.equal(distinct.size,sign===1?12:11);
  const mid=Math.ceil(expected/2),seam=cuts[mid];
  cuts.splice(mid,1);raw.manual=true;
  assert.equal(new Set(label(raw,cuts)).size,expected,"Join two neighboring crowns");
  cuts.splice(mid,0,seam);
  assert.deepEqual(label(raw,cuts),ids,"Restore the split by native arch distance");
  raw.overrides=new Map([[ids.indexOf(mid),0]]);
  assert.equal(label(raw,cuts)[ids.indexOf(mid)],0,"Manual surface paint takes precedence");
  assert.deepEqual(raw.autoCuts,cuts);
  assert.notEqual(raw.autoCuts,cuts);
}

const installed=fs.existsSync(__dirname+"/paired-data.js");
test("local DenCT study has two full meshes and independent anatomy sections",{skip:!installed},async()=>{
  Object.assign(globalThis,{
    fflate:require("./vendor/fflate/umd/index.js"),
    Surface:require("./surface"),PairedArch:require("./paired-arch"),
    CBCT:require("./core"),ToothAI:require("./tooth-ai"),
    AnatomyAI:require("./anatomy-ai"),dentalGeometry:require("./dental").dentalGeometry
  });
  require("./paired-data.js");
  const data=globalThis.OyudentExample;
  assert.equal(await sample.prepare(data,()=>false,()=>{}),undefined);
  await assert.rejects(sample.prepare({...data,dims:[10,10,10]},()=>true,()=>{}),/Invalid/);
  const result=await sample.prepare(data,()=>true,()=>{});
  const {scan,upper,lower,model}=result;
  assert.equal(scan.data.length,274*274*217);
  assert.equal(scan.data[(120*274+123)*274+65],3322);
  assert(scan.educational && upper.educational && lower.educational);
  assert.equal(upper.overlay.triangles.length/3,61142);
  assert.equal(lower.overlay.triangles.length/3,58119);
  assert(upper.overlay.moving.every(x=>x===2) && lower.overlay.moving.every(x=>x===1));
  const frame=teeth.frame(scan,dentalGeometry(scan,[0,1,2],[1,1,1]),48.375);
  for(const key of ["upper","lower"]){
    const a=result[key],b=sample.decodeArch(data,key,true);
    assert.deepEqual(a.points[0],b.points[0]);
    assert.notDeepEqual(a.aligned[0],b.aligned[0]);
    assert(a.registration(a.points[0]).every((v,k)=>Math.abs(v-a.overlay.vertices[k])<1e-4));
    checkCrownRegions(a,b,frame,key==="upper"?1:-1);
  }
  const layers=require("./case-layers").build({model,arches:result,demo:false});
  assert.deepEqual(layers.waiting,[]);
  assert.equal(layers.mesh.sections.length,model.sections.length+2);
  // The public DenCT pair has an 82 mm lateral field, too narrow to use
  // bilateral condyle proposals. Never substitute atlas landmarks here.
  const review=require("./tmj-regions").suggest(layers.mesh,scan,model.extent);
  assert.equal(review.reason,"partial");
  assert.deepEqual(review.regions,{});
  assert.deepEqual(layers.mesh.sections.slice(-2).map(s=>s.name),["oral-upper","oral-lower"]);
  assert(layers.mesh.sections.every(s=>s.source==="ai" || s.source==="oral"));
  assert(model.sections.filter(s=>s.id>10).length>=20);
  assert([1,2,3,4].every(id=>model.sections.some(s=>s.id===id)));
});

test("all four design shortcuts run only after the DenCT study is installed",async()=>{
  for(const tool of ["veneer","rpd","crown","bridge"]){
    const {actions}=await teachingViewer({tool});
    assert.deepEqual(actions,["load",tool]);
    const hosted=await teachingViewer({embedded:true,tool});
    assert.deepEqual(hosted.actions,["load"]);
  }
});
