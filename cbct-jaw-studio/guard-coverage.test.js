"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const G=require("./guard"),B=require("./bite"),T=require("./teaching"),O=require("./oral");

function arch(lower) {
  const a=T.arch(lower),vertices=[],triangles=[];
  for(const part of [a.base,...a.crowns]) {
    const offset=vertices.length/3;
    for(const v of part.vertices)vertices.push(v);
    for(const j of part.triangles)triangles.push(j+offset);
  }
  return {vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)};
}
const read=key=>O.read(new Uint8Array(fs.readFileSync("examples/"+key+".stl")).buffer,"stl",true).mesh;
const settings={opening:1.2,minimum:1.2,clearance:0,motion:{forward:2,lateral:2,drop:0}};
const demo=B.pair(arch(false),arch(true)),files=B.pair(read("upper"),read("lower"));
for(const pair of [demo,files])for(const key of ["upper","lower"]) {
  const sign=key==="upper"?1:-1,other=pair[sign===1?"lower":"upper"];
  const raw=pair[key],base=G.create(raw,sign,4,1.6,.4,1,true);
  const {samples,covered,percent,minDepth,maxDepth,missed}=base.coverage;
  assert(samples>10000 && covered===samples && percent===100);
  assert(missed instanceof Float32Array && !missed.length);
  assert(minDepth>4.5 && maxDepth>minDepth+.5);
  const smooth=G.create(raw,sign,4,1.6,.4,0,true);
  let relief=0;
  for(let i=0;i<base.vertices.length;i++)if(base.vertices[i]!==smooth.vertices[i]) {
    assert.equal(i%6,2); // only the outer occlusal surface changes
    if(Math.abs(base.vertices[i]-smooth.vertices[i])>.01)relief++;
  }
  assert(relief>1000);
  // Check the buccal and lingual rim at all 14 known tooth sites, including
  // both terminal molars. The scan's base band should not become a solid plate.
  const rim=new Set(),indices=base.triangles;
  for(let i=0;i<indices.length;i+=3) {
    const tri=indices.subarray(i,i+3);
    if(tri.some(id=>id%2)&&tri.some(id=>!(id%2)))for(const id of tri)if(id%2)rim.add(id);
  }
  const points=Array.from(rim,id=>pair.world(Array.from(base.vertices.subarray(id*3,id*3+3))));
  for(const tooth of T.arch(sign<0).teeth)for(const side of [-1,1]){
    const x=tooth.x+side*Math.sin(tooth.angle)*(tooth.ry+2);
    const y=tooth.y-side*Math.cos(tooth.angle)*(tooth.ry+2);
    assert(points.some(p=>Math.hypot(p[0]-x,p[1]-y)<2 && sign*p[2]>4.5));
  }
  const result=B.adjust(base,other,sign,settings);
  assert.deepEqual(result.review.issues,[]);
  assert.equal(result.review.poses.length,7);
  assert(result.review.poses.every(p=>!p.conflicts));
  assert(result.review.report.minimum>=settings.minimum-.0001);
  assert.deepEqual(result.coverage,base.coverage);
  assert(G.check(result)>0);
  assert(G.check(O.read(G.stl(result,pair.world),"stl",true).mesh)>0);
  console.log(pair===demo?"Demo":"STL",key,samples,"samples, 7 positions, closed STL");
}

// A ramp extends deeper than a short trim. Misses retain the source frame.
for(const sign of [1,-1]){
  const ramp={xyz:Float32Array.of(0,0,0,4,0,sign*3.75,4,10,sign*3.75,0,10,0),
    faces:Uint32Array.of(0,1,2,0,2,3)};
  const report=G.create(ramp,sign,2,1.6,.4,1,true).coverage;
  assert(report.missed.length && report.missed.length===3*(report.samples-report.covered));
  for(let i=0;i<report.missed.length;i+=3)
    assert(Math.abs(report.missed[i+2]-sign*report.missed[i]*3.75/4)<.0001);
  const sheet={...ramp,xyz:ramp.xyz.map((v,i)=>i%3===2?sign*6:v)};
  assert.throws(()=>G.create(sheet,sign,8,1.6,.4,1,true),/Insufficient surface/);
}

// With inadequate relief the cavity intersects a sampled crown. Report the
// exact locations to Coverage and block the Auto splint download in review.
const Splint=require("./splint");
const shallow=G.create(files.lower,-1,4,1.6,.1,1,true);
const flagged=B.adjust(shallow,files.upper,-1,{...settings,motion:null});
assert(flagged.review.issues.includes("Incomplete estimated crown coverage"));
assert(flagged.coverage.missed.length>0);
const canvas={width:20,height:20,data:new Uint8ClampedArray(1600)};
Splint.showCoverage(canvas,canvas.data.slice(),flagged.coverage,()=>[8,9]);
assert.deepEqual([...canvas.data.slice(752,756)],[255,84,97,255]);
console.log("Coverage warning, export blocker and missed sample overlay passed");
