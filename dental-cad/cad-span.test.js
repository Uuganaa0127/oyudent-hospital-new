"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const C=require("./cad-crown"),D=require("./cad-span"),P=require("./cad-project");
const Edits=require("./restoration-edits"),Studio=require("./restoration-studio"),F=require("./cad-file");
const Arch=require("./cad-arch"),I=require("./cad-import"),Samples=require("./cad-samples");
require("./restoration-trainer");
const {mesh}=C.fixture();
const donor={name:"Study molar",fdi:16,mirror:false,reference:C.reference(mesh,[10.46,.5],10,10,10)};
const reduced=D.compact(donor.reference);

test("eight independently editable compact profiles fit project metadata and reject invalid assignments",()=>{
  const choices=Object.fromEntries(Array.from({length:8},(_,k)=>[k,{...donor,ignore:"omit"}]));
  const small=D.validate(choices,8);
  assert.equal(small[0].reference.heights.length,41*41);
  assert.equal(small[0].ignore,undefined);
  assert.notEqual(small[0].reference.heights,small[1].reference.heights);
  assert.deepEqual(small,D.validate(small,8));
  assert.ok(Buffer.byteLength(JSON.stringify(small))<F.limits.meta/2);
  assert.deepEqual(F.decode(F.encode({meta:{donors:small},scan:mesh})).meta.donors,small);
  assert.throws(()=>D.validate(choices,7),/inside/);
  assert.throws(()=>D.validate({"01":donor},2),/inside/);
  for(const bad of [{fdi:39},{name:""},{mirror:1},{reference:null},
    {reference:{...reduced,coverage:0}},{reference:{...reduced,heights:[8000,...reduced.heights.slice(1)]}}])
    assert.throws(()=>D.validate({0:{...donor,...bad}},3));
  assert.throws(()=>D.apply(P.demo("crown").result,{0:donor}),/bridge/);
});

for(const kind of ["bridge","rpd"]){
  test(kind+" confines relief to the selected unit and preserves connectors, inside and materials",()=>{
    const p=P.demo(kind),a=p.result,old=a.mesh.vertices.slice(),id=1;
    const b=D.apply(a,{[id]:donor}),c=D.apply(a,{[id]:{...donor,mirror:true}});
    assert.equal(D.apply(a,{}),a);
    assert.deepEqual(a.mesh.vertices,old);
    assert.notDeepEqual(b.mesh.vertices,c.mesh.vertices);
    assert.ok(b.donorChanges[id]>100);
    assert.equal(b.anatomy,a.anatomy);
    for(const key of ["triangles","moving","colors","tone","crownTone"])
      assert.deepEqual(b.mesh[key],a.mesh[key]);
    const {unit,weight,u}=a.anatomy;
    for(let i=0;i<old.length;i++){
      if(old[i]===b.mesh.vertices[i])continue;
      const k=Math.floor(i/6);
      assert.equal(i%6,5);
      assert.equal(unit[k],id);
      assert.ok(weight[k]>0&&Math.abs(u[k])<.71);
      assert.ok(b.mesh.vertices[i]>b.mesh.vertices[i-3]);
    }
    const learned=Studio.generate(p.scan,{...p.options,kind,points:p.sites.map(s=>s.slice(0,2))},null,true);
    const modeled=D.apply(learned,{[id]:donor});
    const edited=Edits.apply(modeled,{mode:"height",unit:id,strength:.15});
    assert.notDeepEqual(edited.mesh.vertices,modeled.mesh.vertices);
    const restored=Edits.resume(b,modeled.mesh.vertices,edited.mesh.vertices);
    assert.deepEqual(restored.mesh.vertices,edited.mesh.vertices);
    assert.ok(P.exportSTL({...p,result:restored}).length>84);
  });
}

const dir=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const files=["upper","lower"].map(k=>path.join(dir,k+"-jaw.ply.gz"));
test("measured DenCT donors edit, restore and export on the native bridge and partial denture",t=>{
  if(!files.every(f=>fs.existsSync(f)))return t.skip("Optional DenCT oral scans not installed.");
  const [up,lo]=files.map(f=>zlib.gunzipSync(fs.readFileSync(f)));
  Samples.install(up,lo);
  const upper=I.read(up,"upper.ply").mesh,lower=I.read(lo,"lower.ply").mesh;
  for(const kind of ["bridge","rpd"]){
    const p=Arch.create(kind,upper,lower);
    const donors=[14,16,17,26].slice(0,p.options.units).map((fdi,i)=>({
      fdi,name:"Study "+fdi,mirror:i%2===1,reference:Samples.profiles.get(fdi).reference
    }));
    const compact=D.validate({...donors},p.options.units);
    const generated=P.generate({...p,options:{...p.options,donors:compact}});
    const {result}=generated;
    assert.equal(Object.keys(result.donorChanges).length,p.options.units);
    assert.ok(Object.values(result.donorChanges).every(n=>n>100));
    const {vertices}=result.mesh,w=result.anatomy.weight;
    const hit=w.findIndex((v,i)=>v>.95&&result.anatomy.unit[i]===0);
    const point=Array.from(vertices.slice(hit*6+3,hit*6+6));
    const edited=P.sculpt(generated,{mode:"remove",center:point,unit:0,radius:1.5,strength:.15});
    const restored=P.load(P.save(edited));
    assert.deepEqual(restored.options.donors,compact);
    assert.notDeepEqual(edited.result.mesh.vertices,vertices);
    assert.deepEqual(P.exportSTL(restored),P.exportSTL(edited));
  }
});
