"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const Surface=require("./surface"),ToothLab=require("./tooth");

test("select a visible crown without labels, split at the clicked seam and undo",()=>{
  // A straight 30 mm strip with a deliberately merged second region. Use a
  // known arch and initial boundaries so detection changes cannot move the seam.
  const xyz=[],faces=[],path=[];
  for(let i=0;i<=120;i++){
    path.push({x:i/4,y:0,distance:i/4});
    xyz.push(i/4,-3,-2,i/4,3,-2);
    const k=2*i;
    if(i)faces.push(k-2,k,k+1,k-2,k+1,k-1);
  }
  const mesh=Surface.fromTriangles(xyz,faces,[255,241,216]);
  const lower={aligned:true,mesh,registration:p=>p};
  let frame,rendered;
  const context={
    createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData(){},beginPath(){},arc(){},fill(){},stroke(){},fillText(){}
  };
  const nodes=new Map();
  function element(id){
    return {id,style:{setProperty(){}},classList:{remove(){},add(){},toggle(){}},options:[{}],
      value:"",checked:false,textContent:"",valueAsNumber:0,clientWidth:480,clientHeight:320,
      querySelectorAll:()=>[],addEventListener(){},replaceChildren(){},setPointerCapture(){},
      getContext:()=>context,showModal(){this.open=true},
      setAttribute(k,v){this[k]=String(v)},getAttribute(k){return this[k]},
      hasAttribute(k){return k in this},removeAttribute(k){delete this[k]}};
  }
  function $(id){if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id)}
  const ctx=vm.createContext({
    $,volume:{},arches:{lower},selectedJaw:1,maskVersion:1,jawMask:{},dental:{},panorama:{path:()=>path},
    document:{createElement:element,addEventListener(){},documentElement:{lang:"en"}},window:{},
    fields:()=>[],stopVideo(){},ResizeObserver:class{observe(){}},
    requestAnimationFrame(fn){frame=fn;return 1},cancelAnimationFrame(){frame=null},
    createBitePanel:()=>({clear(){},setup:()=>false}),createRootReview:()=>({reset(){},summary(){}}),
    createLearningPanel:()=>({refresh(){},set(){}}),ToothAI:{},RootLab:require("./roots"),
    ToothLab:{...ToothLab,frame:()=>({local:p=>p}),boundaries:()=>[0,10,30]},
    Surface:{...Surface,raster(model,image,depth,project,...args){
      Surface.raster(model,image,depth,project,...args);
      rendered={model,project,picks:args.at(-1)};
    }}
  });
  vm.runInContext(fs.readFileSync(__dirname+"/studio.js","utf8"),ctx,{filename:"studio.js"});
  const canvas=$("scanA");
  function render(){
    assert.equal(typeof frame,"function",$("studioMessage").textContent);
    $("regionNumbers").checked=false;
    const draw=frame;frame=null;draw();
  }
  function point(x){
    const {model,project,picks}=rendered;
    const [u,v]=project([x,0,-2]).map(Math.round);
    const face=picks[v*canvas.width+u];
    assert(face>=0,"Expected a visible face at "+x+" mm");
    const offsetX=u*canvas.clientWidth/canvas.width,offsetY=v*canvas.clientHeight/canvas.height;
    return {id:model.moving[model.triangles[3*face]],
      event:{clientX:offsetX,clientY:offsetY,offsetX,offsetY,pointerId:1,button:0,preventDefault(){}}};
  }
  function click(x){
    const {event}=point(x);
    canvas.onpointerdown(event);canvas.onpointerup(event);
    if(frame)render();
  }
  const count=()=>parseInt($("regionCount").textContent,10);
  $("studioOpen").onclick();render();
  assert.equal(count(),2);
  assert.equal(point(14).id,point(19).id);
  assert.match($("regionHeading").textContent,/1$/);
  click(14);
  assert.match($("regionHeading").textContent,/2$/);
  $("splitAtPoint").onclick();render();
  click(10.25);
  assert.equal(count(),2,"A click too close to the existing boundary must not split a crown");
  assert.equal($("undoSplit").disabled,true);
  assert.equal($("splitAtPoint").getAttribute("aria-pressed"),"true");
  click(17);
  assert.equal(count(),3);
  assert.equal(point(14).id,2);
  assert.equal(point(19).id,3,"A midpoint split at 20 mm would leave these faces together");
  assert.equal($("splitAtPoint").getAttribute("aria-pressed"),"false");
  assert.equal($("undoSplit").disabled,false);
  $("undoSplit").onclick();render();
  assert.equal(count(),2);
  assert.equal(point(14).id,point(19).id);
  assert.equal($("undoSplit").disabled,true);
});
