"use strict";
// Run the real viewer with lightweight canvas stand-ins. Compare the rendered
// slice bytes and count pixel buffer allocations and threshold control reads.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

let allocations=0,reads=0,threshold=30;
const sources=[];
const noop=()=>{};
const context={
  scale:noop,drawImage:noop,beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop,fillText:noop,
};
function control() {
  return {
    clientWidth:300,clientHeight:200,parentElement:{append:noop},
    setAttribute:noop,addEventListener:noop,getContext:()=>context,querySelector:()=>({}),
    get valueAsNumber(){return Number(this.value);},
  };
}
function source(){
  const ctx={
    createImageData(w,h){allocations++;return {data:new Uint8ClampedArray(w*h*4)};},
    putImageData(frame){this.frame=frame;},
  };
  const canvas={getContext:()=>ctx};
  sources.push(canvas);
  return canvas;
}
const controls=new Map();
function $(id){
  if(!controls.has(id)) controls.set(id,control());
  return controls.get(id);
}
Object.defineProperty($("threshold"),"valueAsNumber",{get(){reads++;return threshold;}});
$("maskVisible").checked=true;
const label=([x,y,z])=>(x+2*y+z)%3;
const volume={
  dims:[7,6,5],basis:[[1,0,0],[0,1,0],[0,0,1]],
  data:Float32Array.from({length:210},(_,i)=>(17*i)%120-20),
};
const env={
  $,volume,window:{},norm:q=>Math.hypot(...q),initializeDental:noop,
  jawMask:{},maskVersion:1,maskAt:label,landmark:null,alignment:null,
  panorama:{axial:noop,draw:noop},
  document:{createElement:tag=>tag==="canvas"?source():{},querySelectorAll:()=>[],body:{classList:{toggle:noop}}},
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"mpr.js"),"utf8"),env);
const view=env.createMPR();

function verify(planes){
  const cursor=view.cursor();
  planes.forEach(([u,v,n,sx,sy],i)=>{
    const canvas=sources[i];
    assert.equal(canvas.width,volume.dims[u]);
    assert.equal(canvas.height,volume.dims[v]);
    const expected=new Uint8ClampedArray(canvas.width*canvas.height*4);
    let offset=0;
    for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++){
      const point=[0,0,0];
      point[u]=sx===1?x:canvas.width-1-x;
      point[v]=sy===1?y:canvas.height-1-y;
      point[n]=cursor[n];
      const sample=volume.data[(point[2]*6+point[1])*7+point[0]];
      const tint=$("maskVisible").checked && sample>=threshold?label(point):0;
      const scale=($("invert").checked?-255:255)/$("width").valueAsNumber;
      const value=127.5+(sample-$("level").valueAsNumber)*scale;
      const gray=tint?.55*Math.min(255,Math.max(0,value)):value;
      const color=[[0,0,0],[35,103,90],[90,62,115]][tint];
      expected.set([...color.map(add=>gray+add),255],offset);
      offset+=4;
    }
    assert.deepEqual(canvas.getContext("2d").frame.data,expected);
  });
}
const normal=[[0,1,2,1,1],[0,2,1,1,-1],[1,2,0,1,-1]];
view.initialize(-20,100,[0,84]);
verify(normal);
assert.equal(allocations,3);
assert.equal(reads,3,"Each visible pane reads its threshold once");
view.locate([0,0,0]);
verify(normal);
threshold=73;
view.draw();
verify(normal);
$("invert").checked=true;
view.draw();
verify(normal);
$("maskVisible").checked=false;
view.draw();
verify(normal);
assert.equal(allocations,3,"Reuse all three ImageData buffers while scrolling and adjusting contrast");
$("maskVisible").checked=true;
volume.basis=[[0,-1,0],[-1,0,0],[0,0,-1]];
view.initialize(-20,100,[0,84]);
verify([[1,0,2,-1,-1],[1,2,0,-1,1],[0,2,1,-1,1]]);
assert.equal(allocations,6,"A new study obtains fresh buffers");
console.log("MPR gray levels, masks, inversion, coordinate permutations and buffer reuse passed.");
