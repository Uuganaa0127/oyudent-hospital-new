"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const {teachingData}=require("./cad-build.cjs"),samples=require("./cad-samples");
const library=require("./cad-library"),packs=require("./cad-pack.cjs"),P=require("./cad-project");
const contacts=require("./cad-contacts"),analysis=require("./cad-analysis"),view=require("./cad-view");
const zlib=require("node:zlib"),assets=teachingData();
const hasStudy=!!assets.standard,optional={skip:hasStudy?false:"Install the two optional DenCT teaching scans."};
if(hasStudy){
  const raw=key=>zlib.gunzipSync(Buffer.from(assets[key],"base64"));
  samples.install(raw("upper"),raw("lower"),assets.incisor?raw("incisor"):null,assets.line);
}
test("capture a sculpted exterior without fitting vertices or case details",()=>{
  const p=P.demo();
  const center=Array.from(p.result.mesh.vertices.slice(-3));
  const q=P.sculpt(p,{mode:"add",center,radius:2,strength:.14});
  const exterior=library.exterior(q.result);
  assert.deepEqual(Object.keys(exterior).sort(),Object.keys(library.exterior(p.result)).sort());
  assert.notDeepEqual(exterior.vertices,library.exterior(p.result).vertices);
  assert.equal(exterior.vertices.length,p.result.mesh.vertices.length-3*p.result.outerStart);
  const files=library.encode(library.create("My teeth",[{label:"Molar",mesh:exterior,fdi:36}]));
  const item=library.decode(files).items[0];
  assert.equal(item.label,"Molar");
  assert.deepEqual(item.mesh.vertices,exterior.vertices);
  assert.ok(view.bounds(item.mesh).center.every(x=>Math.abs(x)<1e-5));
  assert.throws(()=>library.exterior(P.demo("bridge").result),/full crown/);
});
test("closing a simulated jaw changes gap values without touching the opposing file",()=>{
  const p=P.demo(),original=p.opposing.vertices.slice();
  const moved=contacts.pose(p.opposing,{close:1.5});
  const gap=m=>analysis.clearance(p.result.mesh,m,p.result);
  assert.ok(Math.abs(gap(moved).min-gap(p.opposing).min+1.5)<1e-5);
  assert.deepEqual(p.opposing.vertices,original);
  assert.throws(()=>contacts.pose(p.opposing,{close:Infinity}));
});
test("each bundled surface preserves the original margin and fitting side through STL and case round-trip",optional,()=>{
  const p=samples.posterior(),inside=p.result.mesh.vertices.slice(0,3*p.result.outerStart);
  const upper=library.decode(zlib.gunzipSync(Buffer.from(assets.standard,"base64")));
  const lower=library.decode(library.encode(packs.make("lower")));
  assert.equal(upper.items.length,12);assert.equal(lower.items.length,11);
  for(const collection of [upper,lower])for(const item of collection.items){
    const {fdi,reference}=item,name=collection.name;
    const i=fdi%10,kind=i<=2?"incisor":i===3?"canine":i<=5?"premolar":i===6&&fdi>=30?"five":"molar";
    const q=P.generate({...p,options:{...p.options,kind,donor:"custom",reference,library:{name,fdi}}});
    assert.equal(q.tooth,p.tooth);
    assert.deepEqual(q.result.mesh.vertices.slice(0,inside.length),inside,"fitting side for "+fdi);
    const loaded=P.load(P.save(q));
    assert.deepEqual(loaded.options.library,{name,fdi});
    assert.deepEqual(loaded.result.mesh.vertices,q.result.mesh.vertices);
    assert.ok(P.exportSTL(loaded).length>100000);
  }
});
test("per-unit library anatomy survives full project storage and retrieval",optional,()=>{
  const lower=packs.make("lower");
  for(const kind of ["bridge","rpd"]){
    const p=samples.arch(kind);
    const donors=Object.fromEntries(Array.from({length:p.options.units},(_,i)=>{
      const {fdi,reference}=lower.items.at(-1-i);
      return [i,{name:lower.name,fdi,reference:require("./cad-span").compact(reference),mirror:i%2===1}];
    }));
    const q=P.generate({...p,options:{...p.options,donors}});
    assert.ok(Object.values(q.result.donorChanges).every(n=>n>0));
    const loaded=P.load(P.save(q));
    assert.deepEqual(loaded.options.donors,donors);
    assert.deepEqual(P.exportSTL(loaded),P.exportSTL(q));
  }
});

for(const fdi of [11,21])test("blind exercise "+fdi+" keeps annotation out of detection and recovers it for review",{
  skip:assets.rightIncisor&&assets.incisor?false:"Public incisor fixtures not installed."
},()=>{
  const raw=key=>zlib.gunzipSync(Buffer.from(assets[key],"base64"));
  samples.install(raw("upper"),raw("lower"),raw("incisor"),assets.line,raw("rightIncisor"),assets.rightLine);
  const A=require("./cad-auto"),p=samples.exercise(fdi);
  assert.equal(p.trace,null);assert.deepEqual(p.sites,[]);assert.equal(samples.compare(p),null);
  const job=A.input(p,{orient:true,items:library.decode(raw("standard")).items.map(d=>({...d,name:"Teaching"}))});
  assert.equal(job.packet.indices,null);
  assert.deepEqual(Object.keys(job.packet.scan).sort(),["triangles","vertices"]);
  const output=A.solve(structuredClone(job));
  const q=A.restore(p,output,0),report=samples.compare(q);
  assert.equal(q.tooth,fdi);assert.ok(q.demo);
  assert.ok(report.ring.length>100&&report.median>.1&&report.median<.3&&report.max<.75);
  assert.equal(samples.compare(P.load(P.save(q))),null);
  assert.ok(P.exportSTL(q).length>84);
});
