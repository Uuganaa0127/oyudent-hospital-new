"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),test=require("node:test");

const script=name=>fs.readFileSync(__dirname+"/"+name+".js","utf8");
const identity={r:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,0]};
function viewer(weak=false) {
  class Element extends EventTarget {
    constructor(){
      super();
      this.classList={toggle(){},add(){},remove(){}};
      this.style={setProperty(){},removeProperty(){}};
      this.width=760;
      this.height=310;
      this.children=[];
    }
    replaceChildren(...nodes){this.children=nodes;}
    scrollIntoView(){}
    setAttribute(){}
    getContext(){return {clearRect(){},fillRect(){},beginPath(){},arc(){},stroke(){}};}
  }
  const nodes={},$=id=>nodes[id]??=new Element();
  const document=Object.assign(new EventTarget(),{body:new Element(),documentElement:{lang:"en"},createElement:()=>new Element()});
  const jumps=[],jobs=[];
  const samples=[{p:[-5,10,2],d:.25},{p:[0,10,2],d:.35},{p:[5,10,1],d:1}];
  const report={weak,issues:weak?["distance"]:[],edges:[-2,2],samples,coverage:1,median:.35,rms:.3,
    regions:samples.map(focus=>({focus,count:1,p90:focus.d})),transform:p=>p};
  const scan={center:[0,0,0],extent:10,points:[[0,10,2]]};
  $("bite").valueAsNumber=40;
  const context=vm.createContext({
    $,document,window:new EventTarget(),Event,CustomEvent,AbortController,volume:{},scan,scene:new Element(),
    maskVersion:1,mesh:{},jawMask:{},drawSlice(){},drawScene(){},expand(){},
    dental:{voxel:(...p)=>p},panorama:{active:()=>false,path:()=>[]},
    mpr:{selectTool(){},locate:p=>jumps.push(p)},sub:(p,q)=>p.map((v,i)=>v-q[i]),
    ToothLab:{frame:()=>({world:p=>p})},
    Registration:{crowns:()=>[],propose:async()=>report},
    setTimeout:cb=>jobs.push(cb)
  });
  vm.runInContext(script("session")+"\narches.upper=scan;openAlignment('upper');",context);
  $("autoFit").onclick();
  return {context,$,scan,jumps,finish:jobs.shift(),approve:()=>{
    $("confirmFit").checked=true;
    $("confirmFit").onchange();
    $("acceptFit").onclick();
  }};
}

test("The proposed overlay remains uncommitted until review and its deviation map controls the slices",async()=>{
  const {$,scan,finish,jumps,approve}=viewer();
  await finish();
  assert.equal($("fitReview").hidden,false);
  assert.equal($("fitApproval").hidden,false);
  $("acceptFit").onclick();
  assert.equal(scan.registration,undefined);
  $("fitRegions").children[2].onclick();
  assert.deepEqual(jumps,[[5,10,41]]);
  approve();
  assert.equal(typeof scan.registration,"function");
  assert.equal($("fitMap").onclick,null);
  assert.equal($("fitRegions").children.length,0);
});
test("A weak or outdated overlay cannot be accepted, even through a programmatic click",async()=>{
  for(const weak of [true,false]){
    const {$,context,scan,finish,approve}=viewer(weak);
    await finish();
    if(weak) assert.equal($("fitApproval").hidden,true);
    else context.maskVersion++;
    approve();
    assert.equal(scan.registration,undefined);
  }
});
test("Closing the alignment stops pending work and does not replace a previous registration",async()=>{
  const {$,scan,finish}=viewer();
  const previous=scan.registration=p=>p;
  $("closeAlign").onclick();
  await finish();
  assert.equal(scan.registration,previous);
  assert.equal($("alignment").hidden,true);
});
test("The worker transport reconstructs the inverse transform and terminates on cancellation",async()=>{
  let worker;
  class Worker {
    constructor(){worker=this;}
    postMessage(job){this.job=job;}
    terminate(){this.ended=true;}
  }
  const context=vm.createContext({Worker,location:{protocol:"https:"},setTimeout,clearTimeout});
  const propose=vm.runInContext(script("registration")+"\nRegistration.propose",context);
  const controller=new AbortController();
  const result=propose([[],[],false],controller.signal);
  worker.onmessage({data:{pose:{...identity,t:[1,2,3]}}});
  assert.deepEqual(Array.from((await result).transform([1,2,3])),[0,0,0]);
  assert(worker.ended);
  const pending=propose([[],[],false],controller.signal);
  controller.abort();
  assert.equal(await pending,null);
  assert(worker.ended);
});
