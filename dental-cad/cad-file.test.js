"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{crc32}=require("node:zlib");
const F=require("./cad-file"),C=require("./cad-crown"),STL=require("./restoration-export");
const scan={
  vertices:new Float32Array([-1.5,0,0,0,0,0,0,1,0]),
  triangles:new Uint32Array([0,1,2])
};
const meta={name:"Сургалтын жишээ",axis:"+Z",settings:{angle:32.4}};
const file=F.encode({meta,scan});

test("an unaligned view round-trips a single scan and UTF-8 metadata without sharing the input buffer",()=>{
  const source=new Uint8Array(file.length+5);
  source.set(file,3);
  const restored=F.decode(source.subarray(3,-2));
  source.fill(0);
  assert.deepEqual(restored.meta,meta);
  assert.deepEqual(restored.scan.vertices,scan.vertices);
  assert.deepEqual(restored.scan.triangles,scan.triangles);
  assert.deepEqual(Array.from(restored.scan.normals),[0,0,1,0,0,1,0,0,1]);
  for(const key of ["base","final","opposing"])assert.equal(restored[key],null);
});

test("both RGB formats, labels, palette and a second arch survive byte padding",()=>{
  const a={...scan,rgb:Float32Array.from([1,.2,.3,.4,.5,.6,.7,.8,.9]),
    moving:Uint8Array.of(0,1,1),colors:[[1,2,3],[4,5,6]]};
  const b={...scan,rgb:Uint8Array.of(0,45,255,0,128,0,33,17,240)};
  const restored=F.decode(F.encode({meta,scan:a,opposing:b}).buffer);
  for(const key of ["rgb","moving","colors"])assert.deepEqual(restored.scan[key],a[key]);
  assert.deepEqual(restored.opposing.rgb,b.rgb);
  assert.deepEqual(restored.opposing.vertices,b.vertices);
});

test("an editable saved crown reuses restored scan geometry and preserves its STL",()=>{
  const {mesh,center}=C.fixture(),trace=C.trace(mesh,center);
  const base=C.generate(trace),sculpt=C.apply(base,{mode:"remove",center:[0,0,6]});
  const data=F.encode({meta:{center,indices:trace.indices},scan:mesh,
    base:base.mesh.vertices,final:sculpt.mesh.vertices});
  const copy=F.decode(data),line=C.restore(copy.scan,copy.meta.center,copy.meta.indices);
  const result=C.resume(C.generate(line),copy.base,copy.final);
  assert.deepEqual(STL.encode(result.mesh),STL.encode(sculpt.mesh));
  assert.deepEqual(copy.scan.colors,mesh.colors);
  assert.deepEqual(copy.scan.moving,mesh.moving);
});

test("reject invalid inputs, excess metadata and mismatched restoration vertices before writing",()=>{
  assert.throws(()=>F.encode({meta:[],scan}),/metadata/);
  assert.throws(()=>F.encode({meta:{note:"ү".repeat(150000)},scan}),/metadata/);
  assert.throws(()=>F.encode({meta,scan,base:scan.vertices}),/matching/);
  assert.throws(()=>F.encode({meta,scan,base:[1,2],final:[3,4]}),/vertex count/);
  for(const bad of [{vertices:[1,2,3]},{triangles:[0,1,3]},{triangles:[0,1,.2]},
    {vertices:[NaN,...scan.vertices.slice(1)]},{rgb:[0]},{moving:[1,1,-1]},{colors:[[0,255,444]]}])
    assert.throws(()=>F.encode({meta,scan:{...scan,...bad}}));
});

test("reject damaged data and recheck geometry independently of the CRC",()=>{
  const payload=file.slice();payload[61]^=2;
  assert.throws(()=>F.decode(payload),/checksum/);
  assert.throws(()=>F.decode(file.slice(0,-1)),/length/);
  assert.throws(()=>F.decode(new Uint8Array([...file,0])),/length/);
  assert.throws(()=>F.decode(file.subarray(5)),/Unsupported/);
  const patched=(offset,n)=>{
    const data=file.slice(),view=new DataView(data.buffer);
    view.setUint32(offset,n,true);
    view.setUint32(data.length-4,crc32(data.subarray(0,-4)),true);
    return data;
  };
  assert.throws(()=>F.decode(patched(20,2000001)),/scan size/);
  assert.throws(()=>F.decode(patched(24,2000001)),/scan size/);
  assert.throws(()=>F.decode(patched(16,2000001)),/vertex count/);
  assert.throws(()=>F.decode(patched(file.length-8,3)),/triangle index/);
  assert.throws(()=>F.decode(patched(file.length-20,0x7f800000)),/coordinates/);
  assert.throws(()=>F.decode(patched(60,0xffffffff)),/metadata/);
});
