"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const Arch=require("./cad-arch"),P=require("./cad-project"),I=require("./cad-import"),V=require("./cad-view");

test("case landmarks stay separate from synthetic practice and unrelated scans",()=>{
  const example=P.demo("veneer");
  assert.equal(example.demo,true);
  assert.notEqual(example.sample,"scan");
  assert.throws(()=>Arch.create("veneer",example.raw,null),/matching DenCT upper/);
  assert.throws(()=>Arch.create("bridge",null,null),/matching DenCT lower/);
  assert.throws(()=>Arch.create("crown",null,null),/Choose/);
});

// Public meshes are installed separately and pinned by cad-build.cjs.
const root=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const filename=side=>path.join(root,side+"-jaw.ply.gz");
const ready=["upper","lower"].every(side=>fs.existsSync(filename(side)));
const optional={skip:ready?false:"Install the optional DenCT upper and lower scans."};
const read=side=>I.read(zlib.gunzipSync(fs.readFileSync(filename(side))),side+".ply").mesh;
const upper=ready&&read("upper"),lower=ready&&read("lower");

function checkExport(project){
  const stl=P.exportSTL(project),view=new DataView(stl.buffer,stl.byteOffset,stl.byteLength);
  const {vertices:v,triangles:t}=project.result.mesh;
  assert.equal(view.getUint32(80,true),t.length/3);
  // Reversing winding retains the first vertex. Verify native position
  // across the design after export, independently of the camera or view.
  for(let i=0;i<t.length/3;i+=67){
    const offset=84+50*i+12,k=3*t[3*i];
    for(let j=0;j<3;j++){
      const original=project.axis==="-Z"&&j===2?-v[k+j]:v[k+j];
      assert(Math.abs(view.getFloat32(offset+j*4,true)-original)<1e-6);
    }
  }
  return stl;
}

for(const kind of ["bridge","veneer","rpd","cast"]){
  test("DenCT "+kind+" generates on its native arch, exports and restores",optional,()=>{
    const up=kind==="veneer"||kind==="cast",raw=up?upper:lower;
    const vertices=raw.vertices.slice(),triangles=raw.triangles.slice();
    const p=Arch.create(kind,upper,lower);
    assert.equal(p.demo,true);assert.equal(p.sample,"scan");
    assert.equal(p.kind,kind);assert.equal(p.result.kind,kind);
    assert.equal(p.raw,raw);assert.equal(p.opposing,null);
    assert.equal(p.axis,up?"-Z":"+Z");
    assert.equal(p.tooth,{bridge:45,rpd:45,veneer:21,cast:16}[kind]);
    assert.equal(p.sites.length,P.siteCount(kind));
    for(const site of p.sites){
      const hit=V.hit(p.scan,site,V.basis(0,Math.PI/2));
      assert(hit&&hit.every((x,j)=>Math.abs(x-site[j])<1e-6),"The landmark remains on the visible arch");
    }
    const exported=checkExport(p);
    let edited=p;
    if(kind!=="cast"){
      assert(p.result.metrics.coverage>.9);
      assert.equal(p.result.units,{bridge:4,rpd:2,veneer:1}[kind]);
      const weights=p.result.anatomy.weight,v=p.result.mesh.vertices;
      let target=0;
      for(let i=1;i<weights.length;i++)if(weights[i]>weights[target])target=i;
      const center=Array.from(v.subarray(6*target+3,6*target+6));
      edited=P.sculpt(p,{center,radius:1.4,strength:.12,mode:"add"});
      assert(edited.sculpted);
      assert.notDeepEqual(edited.result.mesh.vertices,v);
    }
    const reopened=P.load(P.save(edited));
    assert.equal(reopened.title,p.title);assert.equal(reopened.sample,"scan");
    assert.deepEqual(reopened.raw.vertices,vertices);
    assert.deepEqual(reopened.sites,p.sites);
    assert.deepEqual(reopened.result.mesh.vertices,edited.result.mesh.vertices);
    const restored=checkExport(reopened);
    if(kind==="cast")assert.deepEqual(restored,exported);
    else assert.notDeepEqual(restored,exported);
    assert.deepEqual(raw.vertices,vertices);assert.deepEqual(raw.triangles,triangles);
  });
}

test("case-specific points cannot be reused on swapped or pre-oriented meshes",optional,()=>{
  assert.throws(()=>Arch.create("bridge",lower,upper),/matching DenCT lower/);
  assert.throws(()=>Arch.create("cast",I.orient(upper,"-Z"),lower),/native coordinates/);
});
