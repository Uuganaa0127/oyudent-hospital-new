"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const CadIncisor=require("./cad-incisor"),P=require("./cad-project");
const C=require("./cad-crown"),I=require("./cad-import");

test("an unrelated study cannot inherit the incisor label",()=>{
  const {mesh}=C.fixture();
  const profile=C.reference(mesh,[0,0],6,6);
  assert.throws(()=>CadIncisor.create(mesh,{indices:[]},profile),/matching FDI 21/);
});

// Public inputs are intentionally outside the source tree.
const data=process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
const upper=path.join(process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example","upper-jaw.ply.gz");
const die=path.join(data,"incisor-21.ply"),curve=path.join(data,"incisor-21-margin.json");
const ready=[upper,die,curve].every(file=>fs.existsSync(file));
test("measured incisor, labelled margin and independent donor remain editable across saves",{
  skip:ready?false:"Install the optional public incisor and upper reference scans."
},()=>{
  const raw=I.read(fs.readFileSync(die),"die.ply").mesh,original=raw.vertices.slice();
  const line=JSON.parse(fs.readFileSync(curve,"utf8"));
  const up=I.read(zlib.gunzipSync(fs.readFileSync(upper)),"upper.ply").mesh;
  const donor=C.reference(I.orient(up,"-Z"),[7.3,-22.7],8.1,6.3,23);
  const p=CadIncisor.create(raw,line,donor);
  assert.equal(p.tooth,21);assert.equal(p.sample,"incisor");assert.ok(p.demo);
  assert.equal(p.options.donor,"21");assert.equal(p.options.reference,donor);
  assert.ok(p.result.referenceSupport>4000);assert.equal(p.trace.ring.length,96);
  const stl=P.exportSTL(p);
  assert.deepEqual(P.exportSTL(P.load(P.save(p))),stl);
  const fromRing=CadIncisor.create(raw,{ring:line.ring},donor);
  assert.deepEqual(fromRing.trace.indices,p.trace.indices);
  for(const options of [{scale:.95,extra:.5,gap:0},{scale:1.15,extra:2.5,gap:.15},
    {angle:90,mirror:true,detail:.5,shiftX:.2,blend:.7}]){
    const changed=P.generate({...p,options:{...p.options,...options}});
    assert.notDeepEqual(P.exportSTL(changed),stl);
  }
  const center=Array.from(p.result.mesh.vertices.slice(-3));
  const edited=P.sculpt(p,{mode:"add",radius:2,strength:.12,center});
  const sculpted=P.exportSTL(edited);
  assert.notDeepEqual(sculpted,stl);
  assert.deepEqual(P.exportSTL(P.load(P.save(edited))),sculpted);
  assert.deepEqual(raw.vertices,original);
  const wrong={...line,indices:line.indices.slice().reverse()};
  assert.throws(()=>CadIncisor.create(raw,wrong,donor),/matching FDI 21/);
});
