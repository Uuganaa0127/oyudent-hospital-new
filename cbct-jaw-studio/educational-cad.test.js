"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const GuardDraft=require("./guard"),CaseLearning=require("./case-learning");

test("educational geometry is rejected before serialization or fingerprinting",async()=>{
  const marked={educational:true};
  assert.throws(()=>GuardDraft.stl(marked),/cannot be exported/);
  await assert.rejects(CaseLearning.scan(marked),/excluded from learning/);
  await assert.rejects(CaseLearning.guard(marked),/excluded from learning/);
  await assert.rejects(CaseLearning.guard({arch:marked}),/excluded from learning/);
});

// Execute the studio handlers with the meshing worker and browser APIs stubbed.
// A valid draft still needs to be visible for educational review.
function viewer({single=false,demo=false}={}){
  const nodes={},events={};
  const $=id=>nodes[id]??={
    id,style:{},options:[{}],textContent:"",valueAsNumber:1,hidden:false,
    classList:{toggle(){},add(){},remove(){}},addEventListener(){},querySelectorAll(){return []},
    showModal(){this.open=true},close(){this.open=false},
    hasAttribute(key){return key in this},removeAttribute(key){delete this[key]}
  };
  const visits={previews:0,serializations:0,urls:0,pickers:0,contexts:0};
  const result=()=>{visits.previews++;return {triangles:[0,1,2],review:{issues:[],report:{added:0,removed:0}}}};
  const arches={upper:{mesh:{},aligned:[],demo},lower:{mesh:{},aligned:[],demo}};
  const volume={},document={addEventListener(id,fn){events[id]=fn}};
  const window={showSaveFilePicker(){visits.pickers++;throw Error("Cancelled")}};
  const context={
    $,document,window,volume,arches,dental:{},selectedJaw:1,Blob,URLSearchParams,
    location:{search:""},fields:()=>[],ResizeObserver:class{observe(){}},
    stopVideo(){},requestAnimationFrame(){},cancelAnimationFrame(){},
    ToothAI:{reset(){}},ToothLab:{frame:()=>({}),collect:()=>({})},
    panorama:{path:()=>[]},Surface:{fromTriangles:()=>({moving:new Uint8Array(0)})},
    URL:{createObjectURL(){visits.urls++;return "blob:local"},revokeObjectURL(){}},
    GuardDraft:{create:result,stl(){visits.serializations++;return new ArrayBuffer(1)}},
    createRootReview:()=>({reset(){}}),
    createLearningPanel:()=>({refresh(){},set(factory){if(factory)visits.contexts++}}),
    createBitePanel:()=>({
      setup:()=>!single,demo:()=>demo,moving:()=>false,configure(){},reset(){},clear(){},review(){},
      build:()=>({arch:{demo}}),run(data,finish){finish(result())}
    })
  };
  $("confirmPair").checked=true;
  vm.runInNewContext(fs.readFileSync(require.resolve("./studio"),"utf8"),context);
  return {$,volume,arches,visits,events,window};
}

test("either educational arch or volume permits preview only, including single-arch drafts",async()=>{
  for(const single of [true,false])for(const marked of ["volume","upper","lower"]){
    const {$,volume,arches,visits}=viewer({single});
    (marked==="volume"?volume:arches[marked]).educational=true;
    $("splintOpen").onclick();
    assert.match($("shellReport").textContent,/Educational example/);
    assert.equal($("guardLearning").hidden,true);
    assert.equal($("exportShell").disabled,true);
    assert.equal($("downloadShell").href,undefined);
    let prevented=false;
    $("downloadShell").onclick({preventDefault(){prevented=true}});
    assert(prevented);
    await $("exportShell").onclick();
    assert.deepEqual(visits,{previews:1,serializations:0,urls:0,pickers:0,contexts:0});
  }
});

test("normal and synthetic drafts remain exportable, and a changed study cancels an open picker",async()=>{
  for(const demo of [false,true]){
    const {$,volume,visits,window,events}=viewer({demo});
    $("splintOpen").onclick();
    assert.equal($("exportShell").disabled,false);
    assert.equal($("downloadShell").href,"blob:local");
    assert.equal($("downloadShell").download.startsWith("synthetic-"),demo);
    assert.equal(visits.contexts,1);
    let resolve,writable=false;
    window.showSaveFilePicker=()=>new Promise(done=>{resolve=done});
    const attempt=$("exportShell").onclick();
    events.studyreset();
    volume.educational=true;
    resolve({createWritable(){writable=true}});
    await attempt;
    assert.equal(writable,false);
    assert.equal($("downloadShell").href,undefined);
    assert.equal($("exportShell").disabled,true);
  }
});
