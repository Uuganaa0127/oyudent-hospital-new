"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const C=require("./cad-checks"),P=require("./cad-project"),O=require("./cad-order"),R=require("./cad-repair");
test("pontic-first selection crosses the midline and never assigns a terminal tooth as a pontic",()=>{
  assert.deepEqual(O.aroundPontic(45),[46,45,44]);
  assert.deepEqual(O.aroundPontic(11),[12,11,21]);
  assert.deepEqual(O.aroundPontic(31),[41,31,32]);
  for(const fdi of [18,28,48,38,99,0])assert.throws(()=>O.aroundPontic(fdi));
});
test("workflow routing gives actionable prerequisites instead of claiming visited steps are complete",()=>{
  const example=P.demo("bridge"),blank=O.reset(example,"bridge",[44,45,46,47]);
  assert.equal(C.route(blank,2).step,1);
  assert.match(C.route(blank,4).hint,/two supports/);
  const first=P.mark(blank,[example.sites[0]]);
  assert.match(C.missing(first,1),/second/);
  const assigned=P.mark(blank,example.sites);
  assert.equal(C.route(assigned,4).step,2);
  assert.match(C.inspect(assigned,1).detail,/4 units/);
  const generated=P.generate(assigned);
  for(const stage of [7,5,1,2,3,6,4]){
    assert.equal(C.route(generated,stage).step,stage);
    assert.equal(C.missing(generated,stage),"");
    assert.ok(C.inspect(generated,stage).detail.length);
  }
  assert.equal(C.inspect(P.opposite(generated,null),6).review,true);
  assert.throws(()=>C.inspect({...generated,options:{...generated.options,units:6}},3),/unit count/);
});
test("repair keeps axes, FDI, opposing frame and donor choices but invalidates non-current fit data",()=>{
  const p=O.reset(P.demo("bridge"),"bridge",[13,12,11,21]);
  p.options.pontics={1:{form:"ridge",clearance:.4}};
  let q=P.generate(P.suggest(p));
  const original=P.save(q),t=q.raw.triangles;
  const broken={...q.raw,triangles:Uint32Array.from([...t,...t.subarray(0,3)])};
  const fix=R.repair(broken);
  assert.ok(fix.changed);
  const next=C.repaired({...q,raw:broken},"working",fix);
  assert.equal(next.result,null);assert.deepEqual(next.sites,[]);
  assert.deepEqual(next.targets,q.targets);assert.equal(next.other,q.other);
  assert.deepEqual(next.options.pontics,q.options.pontics);
  assert.equal(P.load(P.save(next)).options.pontics[1].form,"ridge");
  assert.equal(C.repaired(q,"opposing",fix).result,q.result);
  assert.equal(C.repaired(q,"working",{changed:false}),q);
  assert.deepEqual(P.save(q),original);
});
test("a crown step requires a closed trace, and a study model does not require sites",()=>{
  const p=P.demo();
  assert.match(C.inspect(p,1).detail,/96/);
  assert.throws(()=>C.inspect(P.mark(p,p.sites),1),/margin/);
  const cast=O.reset(p,"cast",[]);
  assert.equal(C.route(cast,4).step,2);assert.equal(C.missing(cast,7),"");
});
test("PLY export reopens a repaired open scan with original dimensions, indexing and colors",()=>{
  const reader=require("./cad-import");
  const mesh=reader.read(new TextEncoder().encode([
    "v 0 0 0 1 0 0","v 7 0 0 0 1 0","v 7 4 1 0 0 1","v 0 4 0 1 0 1",
    "f 1 2 3","f 1 3 4","f 1 2 3"
  ].join("\n")),"test.obj").mesh;
  const q=R.repair(mesh).mesh,again=reader.read(R.ply(q),"cleaned.ply").mesh;
  assert.equal(again.triangles.length,6);assert.deepEqual(again.vertices,q.vertices);
  assert.deepEqual(again.triangles,q.triangles);assert.deepEqual(again.rgb,q.rgb);
  assert.equal(R.inspect(again).boundaryEdges,4);
  const flat={...q,rgb:undefined};
  assert.deepEqual(reader.read(R.ply(flat),"scan.ply").mesh.vertices,q.vertices);
});
test("binary scan colors are retained when supplied as 8 bit samples",()=>{
  const read=require("./cad-import").read,rgb=Uint8Array.of(11,72,255,0,1,2,63,127,211);
  const bytes=R.ply({vertices:Float32Array.of(0,0,0,4,0,0,0,3,0),triangles:Uint32Array.of(0,1,2),rgb});
  assert.deepEqual(Array.from(read(bytes,"fixed.ply").mesh.rgb,x=>Math.round(x*255)),Array.from(rgb));
});
test("an intact upper arch cannot silently create a bridge inside the default teeth",()=>{
  const fs=require("node:fs"),z=require("node:zlib"),I=require("./cad-import");
  const path=(process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example")+"/upper-jaw.ply.gz";
  if(!fs.existsSync(path))return;
  const scan=I.read(z.gunzipSync(fs.readFileSync(path)),"upper.ply").mesh;
  const p=O.reset(P.create(scan,"bridge","-Z"),"bridge",[14,15,16,17]);
  assert.throws(()=>P.generate(P.suggest(p)),/gap|support|ridge/i);
  assert.equal(C.route(p,4).step,1);
  assert.equal(p.result,null);
});
