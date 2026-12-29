"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs");
const Guard=require("./guard"),Oral=require("./oral");

const scan={xyz:[-10,-6,0,10,-6,0,10,6,0,-10,6,0],faces:[0,1,2,0,2,3]};
const point=(x,y,radius=2)=>({radius,points:[[x,y]]});
const create=(cuts,sign=-1)=>Guard.create(scan,sign,4,1.6,.4,1,true,cuts);

function checkTrimmed(base,trimmed,bytes){
  const mesh=Oral.read(bytes,"stl",true).mesh;
  assert(Guard.check(trimmed)<Guard.check(base));
  assert(Guard.check(mesh)>0);
  assert.equal(mesh.triangles.length,trimmed.triangles.length);
  assert.equal(mesh.vertices.length/3-mesh.triangles.length/6,2,"No tunnels in the cut shell");
  // Re-triangulating a cut must not move the cavity or outer relief.
  const pairs=new Set();
  for(let i=0;i<base.vertices.length;i+=6)pairs.add(base.vertices.subarray(i,i+6).join());
  for(let i=0;i<trimmed.vertices.length;i+=6)
    assert(pairs.has(trimmed.vertices.subarray(i,i+6).join()));
}

test("trimming removes material, closes both arches and replays without changing the source",()=>{
  const before=JSON.stringify(scan);
  const first=point(12,0,1.5),second=point(-10,0,2);
  for(const sign of [-1,1]){
    const make=cuts=>create(cuts,sign);
    const base=make(),one=make([first]),two=make([first,second]);
    assert.equal(base.cutCount,0);
    assert.equal(one.cutCount,1);
    assert.equal(two.cutCount,2);
    assert(two.trimmedCells>one.trimmedCells && one.trimmedCells>0);
    assert.equal(one.coverage.percent,100);
    assert(two.coverage.percent<100 && two.coverage.missed.length>0);
    checkTrimmed(base,two,Guard.stl(two));
    assert.deepEqual(Guard.stl(make([first])),Guard.stl(one));
    assert.deepEqual(Guard.stl(make([])),Guard.stl(base));
  }
  assert.equal(JSON.stringify(scan),before);
});

test("a fast drag cuts the full swept disk between samples",()=>{
  const stroke=points=>create([{radius:1,points}]);
  const sparse=stroke([[-16,1],[-7,1]]);
  const dense=stroke([[-16,1],[-12,1],[-12,1],[-10,1],[-7,1]]);
  assert.deepEqual(Guard.stl(sparse),Guard.stl(dense));
  assert(sparse.coverage.missed.length>0);
});

test("off-target, repeated, interior, disconnected and invalid cuts fail explicitly",()=>{
  const first=point(12,0);
  const rejects=(cuts,code)=>assert.throws(()=>create(cuts),{code});
  rejects([point(90,90)],"CUT_MISS");
  rejects([first,first],"CUT_MISS");
  rejects([point(0,0)],"CUT_INTERIOR");
  rejects([first,point(0,0)],"CUT_INTERIOR");
  rejects([{radius:1,points:[[0,-15],[0,15]]}],"CUT_SPLIT");
  rejects([point(0,0,20)],"CUT_EMPTY");
  for(const invalid of [null,{},[null],[point(0,0,0)],[point(NaN,4)],
    [{radius:2,points:[]}],[{radius:1,points:[[0]]}],Array(129).fill(first)])
    rejects(invalid,"CUT_INVALID");
});

test("a DenCT lower edge trim preserves the original fitted surface and test export",{
  skip:!fs.existsSync(__dirname+"/paired-data.js")
},()=>{
  global.fflate=require("./vendor/fflate/umd/index");
  global.PairedArch=require("./paired-arch");
  global.Surface=require("./surface");
  require("./paired-data");
  const arch=require("./paired-case").decodeArch(global.OyudentExample,"lower");
  const {raw}=require("./splint").teachingArch(arch,"lower");
  const make=cuts=>Guard.create(raw,-1,4,1.6,.4,1,true,cuts);
  const base=make(),trimmed=make([point(27,16)]);
  assert.equal(trimmed.pieces,1);
  assert(trimmed.trimmedCells>0);
  assert.equal(trimmed.coverage.percent,100);
  const bytes=Guard.exampleStl(trimmed,"lower");
  checkTrimmed(base,trimmed,bytes);
  assert.throws(()=>Guard.exampleStl(trimmed,"upper"),/connected/);
  assert.throws(()=>Guard.stl(trimmed),/cannot be exported/);
  assert.throws(()=>make([{radius:1,points:[[-40,0],[0,0]]}]),{code:"CUT_SPLIT"});
});
