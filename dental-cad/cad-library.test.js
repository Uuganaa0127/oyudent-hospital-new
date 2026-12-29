"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Library=require("./cad-library"),Crown=require("./cad-crown");
const fs=require("node:fs"),vm=require("node:vm");

function tooth(fdi=16){
  // An open relief patch, with a nonzero origin and no artificial closing base.
  const vertices=[],triangles=[];
  for(let y=0;y<=5;y++)for(let x=0;x<=6;x++){
    const id=vertices.length/3;
    vertices.push(x-26,y+13,5+Math.sin(x*2)*.33+Math.cos(y*.7)*.24);
    if(x&&y)triangles.push(id-8,id-7,id,id-8,id,id-1);
  }
  return {fdi,label:"  Шүд "+fdi+"  ",mesh:{vertices,triangles}};
}
function checksum(data){
  // Independent bit-at-a-time CRC-32, used also for structurally invalid files
  // with an otherwise correct checksum.
  let c=-1;
  for(const byte of data.subarray(0,-4)){
    c^=byte;
    for(let k=0;k<8;k++)c=(c>>>1)^(c&1?0xedb88320:0);
  }
  return (~c)>>>0;
}

test("local library round-trips all geometry and UTF-8 attribution independent of input alignment",()=>{
  const source=tooth(),credits={source:"https://example.test/teeth",license:"Author © 2026\nExample terms."};
  const p=Library.create("  Оюудент 🦷  ",[source,tooth(47)],credits);
  const bytes=Library.encode(p);
  assert.equal(p.name,"Оюудент 🦷");
  assert.equal(p.items[0].label,"Шүд 16");
  assert.equal(p.items[1].fdi,47);
  assert.equal(p.source,credits.source);assert.equal(p.license,credits.license);
  source.mesh.vertices[0]=999;
  assert.equal(p.items[0].mesh.vertices[0],-26);
  assert.equal(new DataView(bytes.buffer).getUint32(bytes.length-4,true),checksum(bytes));
  const unaligned=new Uint8Array(bytes.length+6);unaligned.set(bytes,3);
  for(const value of [bytes.buffer,unaligned.subarray(3,-3),new DataView(unaligned.buffer,3,bytes.length)]){
    const copy=Library.decode(value);
    assert.deepEqual(copy,p);
    assert.deepEqual(Library.encode(copy),bytes);
    assert.deepEqual(copy.items[1].reference,Crown.reference(copy.items[1].mesh));
  }
  // Derived properties never override the serialized shape.
  p.items[0].reference.heights.fill(null);
  p.items[0].mesh.normals.fill(100);
  assert.deepEqual(Library.encode(p),bytes);
  const again=Library.decode(bytes);
  bytes.fill(0);
  assert.equal(again.items[0].mesh.vertices[0],-26);
  assert.ok(again.items[0].reference.coverage>.9);
});

test("one entry per permanent FDI number and bounded text fields",()=>{
  const all=Array.from({length:32},(_,i)=>tooth(11+10*Math.floor(i/8)+i%8));
  const pack=Library.create("A".repeat(56),all);
  assert.equal(Library.decode(Library.encode(pack)).items.length,32);
  assert.throws(()=>Library.create("lab",[]),/1–32/);
  assert.throws(()=>Library.create("lab",all.concat(tooth())),/1–32/);
  assert.throws(()=>Library.create("lab",[tooth(),tooth()]),/Duplicate/);
  for(const bad of [NaN,11.5,10,29,51,"16",null])
    assert.throws(()=>Library.create("lab",[tooth(bad)]),/FDI/);
  for(const bad of ["","  ",null,3,"x".repeat(57),"<img onerror=bad>","a\u0000b","ab\ncd","\ud800"]){
    assert.throws(()=>Library.create(bad,[tooth()]),/name/);
    assert.throws(()=>Library.create("lab",[{...tooth(),label:bad}]),/labels/);
  }
  assert.throws(()=>Library.create("lab",[tooth()],{source:"a".repeat(1025)}),/source/);
  assert.throws(()=>Library.create("lab",[tooth()],{license:"a".repeat(8193)}),/license/);
});

test("reject malformed meshes before integer conversion and check geometry at float32 precision",()=>{
  function reject(change,pattern){
    const item=tooth();change(item.mesh);
    assert.throws(()=>Library.create("lab",[item]),pattern);
    assert.throws(()=>Library.encode({name:"lab",items:[item]}),pattern);
  }
  reject(m=>m.vertices.pop(),/size/);
  reject(m=>m.triangles.push(0),/size/);
  reject(m=>m.triangles=new Uint8Array(6000003),/size/);
  for(const v of [Infinity,-Infinity,NaN,100001,"1"])reject(m=>m.vertices[0]=v,/coordinates/);
  for(const v of [-1,.5,NaN,100,2**32])reject(m=>m.triangles[0]=v,/index/);
  reject(m=>m.vertices.push(4,5,6),/unreferenced/);
  reject(m=>m.vertices.splice(3,3,m.vertices[0]+1e-9,m.vertices[1],m.vertices[2]),/Degenerate/);
  reject(m=>{for(let i=2;i<m.vertices.length;i+=3)m.vertices[i]=1},/relief/);
  reject(m=>m.vertices[2]=999,/millimetres/);
  const huge={vertices:new Uint8Array(6000000),triangles:new Uint8Array(6000000)};
  assert.throws(()=>Library.create("lab",[11,21].map(fdi=>({fdi,label:"Large",mesh:huge}))),/64 MiB/);
});

test("truncation, bad CRC, oversized declarations and recomputed malformed records fail closed",()=>{
  const input=Library.encode(Library.create("lab",[tooth()]));
  assert.throws(()=>Library.decode("bad"),/oylib/);
  assert.throws(()=>Library.decode(input.subarray(0,20)),/truncated/);
  assert.throws(()=>Library.decode(input.subarray(0,-1)),/length/);
  const damaged=input.slice();damaged[100]^=1;
  assert.throws(()=>Library.decode(damaged),/checksum/);
  function corrupt(change,pattern){
    const data=input.slice(),view=new DataView(data.buffer);
    change(view,data);view.setUint32(data.length-4,checksum(data),true);
    assert.throws(()=>Library.decode(data),pattern);
  }
  corrupt(v=>v.setUint32(12,0xffffffff,true),/1–32/);
  corrupt(v=>v.setUint32(16,0xffffffff,true),/metadata/);
  corrupt(v=>v.setUint32(28,99,true),/FDI/);
  corrupt(v=>v.setUint32(36,0xffffffff,true),/size/);
  corrupt(v=>v.setUint8(44,0xff),/UTF-8/);
  corrupt(v=>v.setFloat32(44+3+v.getUint32(32,true),NaN,true),/coordinates/);
  corrupt((v,data)=>v.setUint32(data.length-8,0xffffffff,true),/index/);
});

test("classic browser API regenerates usable donor relief from the stored mesh",()=>{
  const env=vm.createContext({Surface:require("./surface"),CadCrown:Crown,TextEncoder,TextDecoder});
  const api=vm.runInContext(fs.readFileSync(require.resolve("./cad-library"),"utf8")+"\nCadLibrary",env);
  const copy=api.decode(api.encode(api.create("lab",[tooth()])));
  const {mesh,center}=Crown.fixture();
  const result=Crown.generate(Crown.trace(mesh,center),{reference:copy.items[0].reference});
  assert.ok(result.referenceSupport>100);
});
