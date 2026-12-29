"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const S=require("./splint"),B=require("./bite"),Guard=require("./guard"),O=require("./oral"),T=require("./tooth");
const C=require("./core"),D=require("./dental"),Teaching=require("./teaching");
const volume=C.demo(),grid=D.dentalGeometry(volume,[0,1,2],[1,1,1]);
const frame=T.frame(volume,grid,grid.detect(1280).bite);
function read(key){
  const scan=O.read(new Uint8Array(fs.readFileSync("examples/"+key+".stl")).buffer,"stl",true);
  return {...scan,aligned:scan.points,registration:p=>p};
}
const upper=read("upper"),lower=read("lower");
assert.throws(()=>S.registered({upper},frame),/both STLs/);
assert.throws(()=>S.registered({upper,lower:{...lower,reduced:true}},frame),/full-resolution/);
assert.throws(()=>S.registered({upper,lower:{...lower,aligned:null}},frame),/accept/);
assert.throws(()=>S.registered({upper:lower,lower:upper},frame),/order/);
const moved=S.registered({upper,lower:{...lower,registration:([x,y,z])=>[x,y,z+3]}},frame);
assert.equal(moved.rms,3);
const recorded=S.registered({upper,lower},frame);
assert.deepEqual(moved.lower.xyz,recorded.lower.xyz);
assert.equal(recorded.rms,0);
const p=Array.from(lower.mesh.vertices.slice(0,3));
assert(C.norm(C.sub(recorded.world(Array.from(recorded.lower.xyz.slice(0,3))),p))<.0001);
assert(C.norm(C.sub(recorded.local(p),Array.from(recorded.lower.xyz.slice(0,3))))<.0001);
const refs=S.reference(lower.mesh,recorded.local);
assert(refs.length);
const image={width:100,height:100,data:new Uint8ClampedArray(40000)};
S.overlay(refs,image,([x,y,z])=>[50+x,50+y,z],.4);
assert(image.data.some((v,i)=>i%4===3 && v===102));
const demo=S.registered({upper:{demo:true},lower:{demo:true}},frame,isLower=>{
  const a=Teaching.arch(isLower),vertices=[],triangles=[];
  for(const m of [a.base,...a.crowns]){
    const offset=vertices.length/3;
    for(const x of m.vertices)vertices.push(x);
    for(const i of m.triangles)triangles.push(i+offset);
  }
  return {vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)};
});
const params={opening:1.2,minimum:1.2,clearance:0,motion:{forward:2,lateral:2,drop:0}};
for(const pair of [demo,recorded])for(const key of ["upper","lower"]){
  const sign=key==="upper"?1:-1,other=pair[sign===1?"lower":"upper"];
  const raw=pair[key],plain=Guard.create(raw,sign,4,1.6,.4);
  assert.throws(()=>Guard.create(raw,sign,4,1.6,.4,2),/detail/);
  const detailed=Guard.create(raw,sign,4,1.6,.4,.75);
  let changed=0;
  for(let i=0;i<plain.vertices.length;i++){
    if(plain.vertices[i]===detailed.vertices[i]) continue;
    assert.equal(i%6,2);
    assert(Math.abs(plain.vertices[i]-detailed.vertices[i])<=.15001);
    changed++;
  }
  assert(changed>0);
  const result=B.adjust(detailed,other,sign,params);
  console.log(pair.demo?"Demo":"STL",key,changed,result.review.issues,result.review.report.minimum);
  assert.deepEqual(result.review.issues,[]);
  assert(result.review.poses.every(p=>!p.conflicts));
  const output=Guard.stl(result,pair.world);
  assert(Guard.check(O.read(output,"stl",true).mesh)>0);
}
