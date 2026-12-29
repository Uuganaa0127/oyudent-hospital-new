"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const TMJ=require("./tmj-regions");
const Geometry=require("./layer-geometry");
const Atlas=require("./head-atlas");
const Surface=require("./surface");

const frame={origin:[-72,-15,-10],basis:[[1,0,0],[0,1,0],[0,0,1]],dims:[145,113,93]};
function phantom(){
  const [w,h,d]=frame.dims,data=new Uint8Array(w*h*d);
  for(let z=0;z<70;z++)for(let y=0;y<80;y++)for(let x=-63;x<=63;x++){
    const dx=Math.abs(x)-49,dy=y-64;
    const apex=(dx/10)**2+(dy/6)**2+((z-54)/7)**2<1;
    const support=(dx/5)**2+(dy/5)**2<1 && z<54;
    const body=z<13 && (Math.abs(dx)<5 && y<65 || y<9 && Math.abs(x)<50);
    // Surface islands near the cap must not become part of the connected patch.
    const island=(dx/2)**2+((dy-9)/2)**2+((z-57)/2)**2<1;
    if(apex||support||body||island)data[((z+10)*h+(y+15))*w+x+72]=1;
  }
  const mesh=Surface.extract({...frame,data},.5,null);
  mesh.sections=[{start:0,vertex:0,name:"ai-1",source:"ai"}];
  return mesh;
}
const base=phantom();
const example=()=>TMJ.suggest(base,frame,frame);
test("Bilateral proposals in DICOM LPS from supported posterior caps",()=>{
  const {reason,regions}=example();
  assert.equal(reason,"suggested");
  for(const sign of [1,-1]){
    const {point:[x,y,z],radius}=regions[sign>0?"left":"right"];
    assert(Math.abs(x-49*sign)<3);
    assert(Math.abs(y-64)<3);
    assert(z>55);
    assert.equal(radius,12);
  }
  const flipped={...frame,origin:[72,-15,-10],basis:[[-1,0,0],[0,1,0],[0,0,1]]};
  assert.deepEqual(TMJ.suggest(base,flipped,frame),example());
});
test("Reject proposals at acquisition and AI crop edges or without orientation",()=>{
  const clipped={...frame,dims:[145,113,72]};
  for(const [scan,crop] of [[clipped,frame],[frame,clipped],[frame,{...frame,dims:[132,113,93]}]]){
    assert.deepEqual(TMJ.suggest(base,scan,crop),{regions:{},reason:"partial"});
  }
  assert.equal(TMJ.suggest(base,frame,null).reason,"orientation");
  const narrow={...base,vertices:base.vertices.map((p,i)=>i%3===0?p*.7:p)};
  assert.equal(TMJ.suggest(narrow,frame,frame).reason,"partial");
  const asymmetric={...base,vertices:base.vertices.map((p,i)=>i%3===2&&base.vertices[i-2]<0?p*.55:p)};
  assert.equal(TMJ.suggest(asymmetric,frame,frame).reason,"weak");
  const raw={...base,sections:[{name:"cbct-1",start:0,vertex:0}]};
  assert.equal(TMJ.suggest(raw,frame,frame).reason,"manual");
  const marked=TMJ.split(raw,TMJ.place({},"left",[49,64,60],9));
  assert.deepEqual(marked.sections.map(s=>s.source),["cbct","manualROI"]);
  assert.equal(marked.sections[1].name,"condyle-region-left");
  const tooth={...base,sections:[{name:"ai-11",start:0,vertex:0}]};
  assert.equal(TMJ.suggest(tooth,frame,frame).reason,"absent");
  assert.equal(TMJ.split(tooth,{}),null);
});
test("Exact disjoint faces, disconnected fragments excluded and reversible edits",()=>{
  const original=base.vertices.slice(),indices=base.triangles.slice();
  const {regions}=example();
  const split=TMJ.split(base,regions);
  assert.deepEqual(split.sections.map(s=>s.name),["ai-1","condyle-region-left","condyle-region-right"]);
  assert.equal(split.triangles.length,indices.length);
  function faces(mesh){
    const set=[];
    for(let i=0;i<mesh.triangles.length;i+=3){
      const points=[];
      for(const v of mesh.triangles.subarray(i,i+3))points.push(...mesh.vertices.subarray(3*v,3*v+3));
      set.push(points.join("/"));
    }
    return set.sort();
  }
  assert.deepEqual(faces(split),faces(base));
  const boxes=Geometry.bounds(split);
  for(const [i,section] of split.sections.entries()){
    const next=split.sections[i+1];
    assert(split.triangles.subarray(section.start,next?.start).every(v=>
      v>=section.vertex&&v<(next?.vertex??split.vertices.length/3)));
    if(!i)continue;
    Atlas.describe(section,"case");
    assert.equal(section.group,"joints");
    assert.equal(section.source,"proposal");
    assert.equal(section.side,i===1?"L":"R");
    assert(boxes[i].max[1]<71,"Detached rear island included");
    assert(boxes[i].min[2]>37);
  }
  const smaller=TMJ.place(regions,"left",regions.left.point,6);
  const edited=TMJ.split(base,smaller);
  assert.equal(edited.sections[1].source,"manualROI");
  assert(edited.sections[2].start-edited.sections[1].start<split.sections[2].start-split.sections[1].start);
  assert.equal(TMJ.split(base,{}).sections.length,1);
  assert.deepEqual(base.vertices,original);
  assert.deepEqual(base.triangles,indices);
});
test("Manual repositioning rejects inverted sides, overlap and invalid positions",()=>{
  const {regions}=example();
  assert.equal(TMJ.place(regions,"left",regions.right.point,6),null);
  assert.equal(TMJ.place(regions,"left",[-61,0,59],8),null);
  assert.equal(TMJ.place(regions,"left",[0,NaN,0],6),null);
  assert.equal(TMJ.place(regions,"left",[50,60,55],99),null);
  assert.equal(TMJ.split(base,TMJ.place({},"right",[300,300,300],6)),null);
});
