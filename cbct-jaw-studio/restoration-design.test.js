"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Shapes=require("./restoration-shapes"),Design=require("./restoration-design");
const {box}=require("./restoration-studio");
require("./restoration-trainer");
const arch=Shapes.fixture();

function example(kind,face=1){
  const proposal=Shapes.generate(arch,{kind,face,thickness:kind==="veneer"?.6:1});
  const {center:[cx,cy],size:[width,height]}=box(proposal.mesh);
  const input=CrownGeometry.prepareMesh(arch,{cx,cy,width,height},kind);
  const sample={...input,...CrownML.predict(CrownPractice[kind],input)};
  return {proposal,sample};
}

for(const kind of ["veneer","bridge","rpd"]){
  test(kind+" uses trained surface predictions and preserves the measured inside and topology",()=>{
    const {proposal,sample}=example(kind);
    const {mesh:before}=proposal,snapshot=before.vertices.slice();
    const {mesh,ai}=Design.generate(proposal,sample);
    const axis=kind==="veneer"?1:2;
    assert.notEqual(mesh,before);
    assert.deepEqual(before.vertices,snapshot);
    assert.deepEqual(mesh.triangles,before.triangles);
    assert.deepEqual(mesh.colors,before.colors);
    assert.deepEqual(mesh.moving,before.moving);
    assert.ok(mesh.normals.every(Number.isFinite));
    assert.notDeepEqual(mesh.normals,before.normals);
    let changed=0;
    for(let i=0;i<snapshot.length;i+=6){
      const a=i+axis,b=a+3;
      for(let j=i;j<i+6;j++)if(j!==b)assert.equal(mesh.vertices[j],snapshot[j]);
      const ratio=(mesh.vertices[b]-mesh.vertices[a])/(snapshot[b]-snapshot[a]);
      assert.ok(ratio>.679&&ratio<1.321);
      if(Math.abs(mesh.vertices[b]-snapshot[b])>1e-5)changed++;
    }
    assert.ok(changed>100);
    assert.equal(ai.changed,changed);
    assert.ok(ai.coverage>=.05&&ai.coverage<=1);
    assert.ok(ai.maxChange>.01&&ai.maxChange<=1.601);
    // Independently perturb each learned surface to rule out a fixed template.
    for(const [key,delta] of [["top",.25],["bottom",-.25]]){
      const variant={...sample,[key]:sample[key].map(x=>x+delta)};
      assert.notDeepEqual(Design.generate(proposal,variant).mesh.vertices,mesh.vertices);
    }
  });
}

test("reversing the veneer side keeps its outer face on the selected side",()=>{
  const {proposal,sample}=example("veneer",-1);
  const {mesh}=Design.generate(proposal,sample);
  const v=mesh.vertices;
  for(let i=0;i<v.length;i+=6)assert.ok(v[i+4]<v[i+1]);
});

test("rejects missing, inverted, misaligned and wrong-type model fields",()=>{
  const {proposal,sample}=example("bridge");
  const blank=new Float32Array(625).fill(NaN);
  assert.throws(()=>Design.generate(proposal,{...sample,top:blank,bottom:blank}),/few/);
  assert.throws(()=>Design.generate(proposal,{...sample,top:sample.bottom,bottom:sample.top}),/Invalid/);
  assert.throws(()=>Design.generate(proposal,{...sample,cx:sample.cx+100}),/cover/);
  assert.throws(()=>Design.generate(proposal,{...sample,anchor:sample.anchor+100}),/cover/);
  const shell=example("veneer");
  assert.throws(()=>Design.generate(shell.proposal,{...shell.sample,cy:shell.sample.cy-100}),/cover/);
  assert.throws(()=>Design.generate(proposal,{...sample,kind:"rpd"}),/type/);
});

test("frontal veneer input ignores the generated exterior",()=>{
  const {facialSample}=require("./restoration-studio");
  for(const face of [1,-1]){
    const {proposal}=example("veneer",face);
    const sample=facialSample(proposal,face),v=proposal.mesh.vertices;
    for(let j=3;j<v.length;j+=6){v[j]+=1;v[j+1]-=.5;v[j+2]+=3}
    assert.deepEqual(facialSample(proposal,face),sample);
  }
});
for(const kind of ["bridge","rpd"]){
  test(kind+" transfers local relief only to tooth surfaces",()=>{
    const {proposal,sample}=example(kind),{anatomy,mesh}=proposal;
    const full=Design.generate(proposal,sample).mesh.vertices;
    const plain=Design.generate({...proposal,anatomy:{...anatomy,references:null}},sample).mesh.vertices;
    let protectedCount=0,detailCount=0;
    for(let k=0;k<anatomy.weight.length;k++){
      const outer=6*k+5;
      if(anatomy.weight[k]===0||anatomy.unit[k]<0){
        assert.equal(full[outer],mesh.vertices[outer]);
        protectedCount++;
      }else if(Math.abs(full[outer]-plain[outer])>1e-5)detailCount++;
    }
    assert.ok(protectedCount>0);
    assert.ok(detailCount>50);
  });
}
