"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const P=require("./cad-project"),C=require("./cad-crown"),A=require("./cad-anatomy");
const F=require("./cad-file"),S=require("./cad-samples"),L=require("./cad-library");
const Auto=require("./cad-auto"),I=require("./cad-incisor"),zlib=require("node:zlib");
const original=P.demo(),cut=original.result.outerStart*3;
const vertices=p=>p.result.mesh.vertices;
const shape=(settings,p=original,lab=null)=>P.generate({...p,options:{...p.options,...settings}},lab);
const radial=(p,i)=>{
  const j=3*(p.result.outerStart+23*96+i),v=vertices(p),[x,y]=p.trace.center;
  return Math.hypot(v[j]-x,v[j+1]-y);
};
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,"Unexpected coordinate "+a+" vs "+b);
function intact(q,p=original){
  assert.deepEqual(vertices(q).slice(0,cut),vertices(p).slice(0,cut));
  assert.deepEqual(q.result.mesh.triangles,p.result.mesh.triangles);
  assert.deepEqual(q.trace.ring,p.trace.ring);
}
function roundTrip(p){
  const q=P.load(P.save(p));
  assert.deepEqual(vertices(q),vertices(p));
  assert.deepEqual(q.base,p.base);
  assert.deepEqual(q.targets,p.targets);
  assert.ok(P.exportSTL(q).length>84);
}

test("independent MD/BL controls and movement follow the rotated local tooth axes",()=>{
  const width=shape({widthMD:1.12}),depth=shape({depthBL:1.12});
  const moved=shape({moveMD:.4}),rot=shape({angle:90}),turned=shape({angle:90,moveMD:.4});
  for(const q of [width,depth,moved,rot,turned])intact(q);
  same(radial(width,0),radial(original,0)*1.12);
  same(radial(width,24),radial(original,24));
  same(radial(depth,0),radial(original,0));
  same(radial(depth,24),radial(original,24)*1.12);
  same(radial(moved,0),radial(original,0)+.4);
  same(radial(turned,24),radial(rot,24)+.4);
  assert.ok(radial(moved,48)<radial(original,48));
  assert.notEqual(vertices(moved).at(-1),vertices(original).at(-1));
});

test("shape presets change the cap but keep the margin and fitting side identical",()=>{
  const a=shape(A.presets.round.options),b=shape(A.presets.square.options);
  assert.ok(radial(a,12)<radial(b,12));
  for(const q of [a,b,shape(A.presets.low.options),shape(A.presets.defined.options)]){
    intact(q);assert.notDeepEqual(vertices(q),vertices(original));
  }
  assert.deepEqual(vertices(shape(A.presets.balanced.options)),vertices(original));
  assert.deepEqual(vertices(shape({contour:1})),vertices(original));
  assert.deepEqual(vertices(original),C.generate(original.trace,original.options).mesh.vertices);
});

test("copying a neighbouring tooth changes the shoulder independently of occlusal relief",()=>{
  const reference=C.reference(original.scan,[10.46,.5,6],10,10,10);
  const baseline=shape({reference,donor:"scan"});
  const copied=shape({contour:.8},baseline),mirrored=shape({mirror:true},copied);
  const profile=q=>Array.from({length:96},(_,i)=>radial(q,i));
  assert.notDeepEqual(profile(copied),profile(baseline));
  assert.notDeepEqual(profile(mirrored),profile(copied));
  assert.deepEqual(vertices(shape({blend:0},copied)),vertices(original));
  for(const q of [baseline,copied,mirrored])intact(q);
  const center=Array.from(vertices(mirrored).slice(-3));
  const edited=P.sculpt(mirrored,{mode:"add",center,strength:.13,radius:2});
  assert.notDeepEqual(vertices(edited),vertices(mirrored));
  intact(edited);roundTrip(edited);
});

test("restoring automatic alternatives preserves a technician's exterior changes and local model data",()=>{
  require("./restoration-trainer");
  const p=shape({widthMD:1.11,depthBL:.96,moveMD:.45,moveBL:-.4,roundness:.4});
  p.targets=[p.tooth];
  const lab={kind:"crown",weights:CrownPractice.crown};
  const data=Auto.solve(structuredClone(Auto.input(p,{lab})));
  const q=Auto.restore(p,data,0);
  assert.ok(q.learned);
  for(const key of Object.keys(A.params))assert.equal(q.options[key],p.options[key]);
  intact(q);roundTrip(q);
});

test("legacy cases restore neutral dimensions while malformed settings fail validation",()=>{
  const old=F.decode(P.save(original));
  for(const key of Object.keys(A.params))delete old.meta.options[key];
  const q=P.load(F.encode(old));
  assert.deepEqual(vertices(q),vertices(original));
  assert.equal(q.targets,undefined);
  for(const [key,value] of Object.entries({moveMD:.81,moveBL:-1,widthMD:0,depthBL:"1",roundness:null,contour:2})){
    assert.throws(()=>shape({[key]:value}),/crown anatomy/);
    const bad=F.decode(P.save(original));
    bad.meta.options[key]=value;
    assert.throws(()=>P.load(F.encode(bad)),/settings/);
  }
});

test("FDI unit order round-trips and rejects cross-arch, duplicated or inconsistent selections",()=>{
  for(const [kind,targets] of Object.entries({crown:[36],bridge:[35,36,37,38],veneer:[11],rpd:[36,37],cast:[]})){
    const p=P.demo(kind);p.targets=targets;
    assert.deepEqual(P.load(P.save(p)).targets,targets);
  }
  const p=P.demo("bridge");
  for(const targets of [[35,36,37],[35,36,37,38,31],[35,36,36,37],[35,36,37,18],[36,35,37,38],
    [35,36,37,"38"],[35,36,37,39],null,"35,36,37,38"]){
    assert.throws(()=>P.save({...p,targets}),/FDI/);
  }
  const bad=F.decode(P.save(p));bad.meta.targets=[35,36,37,18];
  assert.throws(()=>P.load(F.encode(bad)),/FDI/);
});

const assets=require("./cad-build.cjs").teachingData();
test("extreme narrow copy clears steep preparation triangles between radial samples",{
  skip:assets.incisor&&assets.mandibular?false:"Scanned teaching examples not installed."
},()=>{
  const raw=k=>zlib.gunzipSync(Buffer.from(assets[k],"base64"));
  S.install(raw("upper"),raw("lower"),raw("incisor"),assets.line);
  const inc=I.create(S.incisor,S.incisorLine,S.profiles.get(21).reference);
  for(const item of L.decode(raw("mandibular")).items.filter(item=>[41,42].includes(item.fdi))){
    const q=shape({reference:item.reference,kind:"incisor",angle:-167,mirror:true,
      extra:.5,detail:1.5,gap:.15,widthMD:.9,depthBL:.9,moveMD:.8,moveBL:.8,roundness:-1,contour:1},inc);
    intact(shape({widthMD:1},q),q);
    assert.deepEqual(q.trace.ring,inc.trace.ring);
    roundTrip(q);
  }
});
