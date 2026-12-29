"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const U=require("./cad-splint-rescan"),S=require("./cad-splint-case"),I=require("./cad-import");
const close=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,`${a} differs from ${b}`);

// A slab with the CAD generator's inner/outer pairs. The alternate coarse
// triangulation has no vertex at the centre of either face.
function slab({center=true,top=2}={}){
  const vertices=[],triangles=[];
  for(const [x,y] of [[-8,-8],[8,-8],[8,8],[-8,8]])vertices.push(x,y,0,x,y,top);
  if(center)vertices.push(0,0,0,0,0,top);
  for(let i=0;i<8;i+=2){
    const j=(i+2)%8;
    triangles.push(i,j,j+1,i,j+1,i+1);
    if(center)triangles.push(i,8,j,i+1,j+1,9);
  }
  if(!center)triangles.push(0,4,2,0,6,4,1,3,5,1,5,7);
  return {vertices,triangles};
}
function design(){
  return {axis:"+Z",tilt:[0,0],result:{kind:"splint",mesh:slab(),edge:new Uint8Array([1,1,1,1,0])}};
}

test("different mesh densities agree on the same surface in both directions",()=>{
  const p=design(),raw=slab({center:false}),before=structuredClone({p,raw});
  const m=U.compare(p,raw),s=m.summary;
  assert.equal(m.mode,"rescan");assert(m.values instanceof Float32Array);
  assert.equal(m.values.length,10);assert.equal(m.count,10);assert.equal(m.coverage,1);
  assert.equal(s.forward.total,10);assert.equal(s.reverse.total,8);
  assert.equal(s.inner.total,1);assert.equal(s.outer.total,1);assert.equal(s.rim.total,8);
  for(const region of [s.forward,s.reverse,s.inner,s.outer,s.rim]){
    assert.equal(region.count,region.total);
    for(const name of ["min","max","rms","p95","above","fraction"])assert.equal(region[name],0);
  }
  assert.deepEqual(s.warnings,[]);assert.deepEqual({p,raw},before);
  const json=JSON.stringify(s);
  assert.doesNotMatch(json,/"(vertices|triangles|values|witness|mesh|scan)"\s*:/);
  assert.match(s.scope,/Unsigned/);assert.match(s.method,/Coverage/);
});

test("raised outer face measures CAD-to-scan and scan-to-CAD separately, without clipping",()=>{
  const p=design(),raw=slab({center:false,top:2.25});
  const m=U.compare(p,raw,.15),s=m.summary;
  // Original edge points still lie on the taller rescan's side walls.
  assert.deepEqual([...m.values],[0,0,0,0,0,0,0,0,0,.25]);
  assert.deepEqual(m.witness,[0,0,2]);
  assert.equal(m.max,.25);assert.equal(m.min,0);
  assert.equal(s.forward.above,1);assert.equal(s.forward.fraction,.1);
  close(s.forward.rms,.25/Math.sqrt(10));assert.equal(s.forward.p95,.25);
  assert.equal(s.reverse.above,4);assert.equal(s.reverse.fraction,.5);
  close(s.reverse.rms,.25/Math.sqrt(2));assert.equal(s.reverse.max,.25);
  assert.equal(s.inner.above,0);assert.equal(s.outer.above,1);assert.equal(s.rim.above,0);
  assert.equal(U.sample(p.result,m,[0,0,0]),0);assert.equal(U.sample(p.result,m,[0,0,2]),.25);
  assert(Number.isNaN(U.sample(p.result,null,[0,0,0])));
  assert(Number.isNaN(U.sample(p.result,m,[0,NaN,0])));
  const at=U.compare(p,raw,.25);
  assert.equal(at.summary.forward.above,0);assert.equal(at.summary.reverse.above,0);
  assert.deepEqual(at.values,m.values);
});

test("partial scans and isolated points are flagged even if the reverse comparison appears exact",()=>{
  const p=design(),raw={vertices:[-8,-8,2,8,-8,2,8,8,2,-8,8,2,3400,3000,1000],triangles:[0,1,2,0,2,3]};
  const m=U.compare(p,raw),s=m.summary;
  assert.equal(s.reverse.max,0);assert.equal(s.reverse.count,4);
  assert.equal(s.reverse.total,5);assert.equal(s.reverse.coverage,.8);
  assert.equal(s.forward.max,2);assert.equal(s.forward.fraction,.5);
  assert.match(s.warnings.join(" "),/open edges/);
  assert.match(s.warnings.join(" "),/Unreferenced/);
});

test("misregistration is never corrected silently",()=>{
  const shifted=z=>{
    const raw=slab();
    for(let i=2;i<raw.vertices.length;i+=3)raw.vertices[i]+=z;
    return raw;
  };
  const p=design(),m=U.compare(p,shifted(.5),.1);
  assert.equal(m.max,.5);
  assert.match(m.summary.warnings.join(" "),/registration/);
  assert.throws(()=>U.compare(p,shifted(25)),/Align/);
  const scaled=slab();scaled.vertices=scaled.vertices.map(x=>x*.001);
  assert.throws(()=>U.compare(p,scaled),/scale/);
});

test("invalid or excessive inputs fail before the distance search",()=>{
  const p=design();
  for(const a of [NaN,null,-1,0,.009,".1",5.1])assert.throws(()=>U.compare(p,slab(),a),/tolerance/);
  assert.throws(()=>U.compare({},slab()),/Build/);
  assert.throws(()=>U.compare(p,null),/triangulated/);
  assert.throws(()=>U.compare({...p,axis:"X"},slab()),/axis/);
  assert.throws(()=>U.compare({...p,tilt:[0,71]},slab()),/tilt/);
  assert.throws(()=>U.compare(p,{...slab(),triangles:{length:1500003}}),/500,000/);
  assert.throws(()=>U.compare(p,{...slab(),vertices:{length:1500003}}),/500,000/);
  for(const id of [1.25,Infinity,10,-1])assert.throws(()=>U.compare({...p,axis:"-Z"},{...slab(),triangles:[0,1,id]}),/index/);
  const bad=slab();bad.vertices[2]=NaN;
  assert.throws(()=>U.compare(p,bad),/coordinate/);
  assert.throws(()=>U.compare(p,{...slab(),triangles:[0,1,1]}),/collapsed/);
  p.result.mesh.vertices[5]=-1;
  assert.throws(()=>U.compare(p,slab()),/paired/);
});

const file=path.join(process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example","upper-jaw.ply.gz");
test("native STL round trip of a tilted DenCT teaching case recovers the CAD frame",
  {skip:!fs.existsSync(file)&&"Install optional DenCT teaching scan."},()=>{
    const arch=I.read(zlib.gunzipSync(fs.readFileSync(file)),"upper.ply").mesh;
    const p=S.build(S.create(arch,{axis:"-Z",tilt:[6,0],demo:true}));
    const raw=I.read(S.stl(p),"reference.stl").mesh;
    const before=raw.vertices.slice(),m=U.compare(p,raw,.01);
    assert.deepEqual(raw.vertices,before);
    for(const r of [m.summary.forward,m.summary.reverse]){
      assert.equal(r.count,p.result.mesh.vertices.length/3);
      assert.equal(r.coverage,1);assert.equal(r.above,0);
      assert(r.max<.00001&&r.rms<.000001&&r.p95<=r.max);
    }
    assert.deepEqual(m.summary.warnings,[]);
  });
