"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib"),vm=require("node:vm");
const D=require("./cad-prep"),P=require("./cad-project"),C=require("./cad-crown"),I=require("./cad-import");
const M=require("./margin"),S=require("./cad-samples");
const denct=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const prep=process.env.OYUDENT_PREP||process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
const archFile=name=>path.join(denct,name+"-jaw.ply.gz");
const available=(...files)=>({skip:files.every(f=>fs.existsSync(f))?false:"Optional public scan not installed."});

function transform(mesh,angle,x,y,z){
  const c=Math.cos(angle),s=Math.sin(angle),vertices=mesh.vertices.slice();
  for(let i=0;i<vertices.length;i+=3){
    const a=vertices[i],b=vertices[i+1];
    vertices[i]=x+c*a-s*b;vertices[i+1]=y+s*a+c*b;vertices[i+2]+=z;
  }
  return {vertices,triangles:mesh.triangles};
}
function combined(meshes){
  const vertices=[],triangles=[];
  for(const mesh of meshes){
    const offset=vertices.length/3;
    for(const x of mesh.vertices)vertices.push(x);
    for(const j of mesh.triangles)triangles.push(j+offset);
  }
  return {vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)};
}
function roundtrip(raw,proposal,tooth=16){
  const {axis="+Z",tilt=[0,0],center,indices,support,score}=proposal;
  assert.ok(support>=.65&&support<=1&&score>0&&score<=1);
  const p=P.reset(P.create(raw),"crown",axis,tilt);
  p.tooth=tooth;p.options.kind=tooth%10<=2?"incisor":"molar";
  const trace=C.restore(p.scan,center,indices);
  assert.deepEqual(D.trace(p.scan,center).indices,indices);
  const q=P.generate(P.mark(p,[center],trace)),stl=P.exportSTL(q);
  assert.equal(stl.length,84+50*22848);
  assert.deepEqual(P.exportSTL(P.load(P.save(q))),stl);
  return trace;
}
test("the CPU shoulder model is reproducible and uses only procedural profiles",()=>{
  const {fit,training}=require("./cad-prep-fit");
  const data=training();
  assert.equal(data.length,185554);
  const weights=fit(data);
  assert.ok(D.weights.every((v,i)=>Math.abs(v-weights[i])<.00001));
  const counts={tp:0,fp:0,tn:0,fn:0};
  for(const {x,y} of training(1000,123456)){
    const positive=x.reduce((sum,v,i)=>sum+v*D.weights[i],0)>=0;
    counts[(positive===!!y?"t":"f")+(positive?"p":"n")]++;
  }
  assert.ok(counts.tp>560&&counts.fp<500&&counts.fn<30&&counts.tn>35000);
});
test("reject malformed geometry and unsupportable shoulders without inventing edges",()=>{
  const plane={vertices:[0,0,1.33,8,0,1.33,8,8,1.33,0,8,1.33],triangles:[0,1,2,2,3,0]};
  assert.deepEqual(D.find(plane),[]);
  assert.equal(D.orient(plane),null);
  assert.throws(()=>D.trace(plane,[4,4]),/shoulder/);
  assert.throws(()=>D.find({...plane,triangles:[2,0,4]}),/triangle scan/);
  assert.throws(()=>D.find({...plane,vertices:[0,0,1,1,0,1,1,1,NaN]}),/triangle scan/);
  assert.throws(()=>D.find(plane,{hint:[1,Infinity]}),/visible working/);
  assert.throws(()=>D.find(plane,{limit:0}),/search limit/);
  assert.throws(()=>D.find(plane,{tooth:49}),/FDI/);
  const fixture=M.fixture(),t=[];
  for(let i=0;i<fixture.triangles.length;i+=3){
    const ids=fixture.triangles.slice(i,i+3);
    if(ids.every(j=>fixture.vertices[3*j]<2))t.push(...ids);
  }
  const cropped={vertices:fixture.vertices,triangles:t};
  assert.deepEqual(D.find(cropped),[]);
  assert.throws(()=>D.trace(cropped,[0,0]),/shoulder/);
});
test("multiple supported dies require a choice, and a hint is localized to one site",()=>{
  const die=M.fixture(),mesh=combined([transform(die,.41,-11,2,3),transform(die,1.22,9,-3,-1)]);
  const q=D.find(mesh);
  assert.equal(q.length,2);assert.ok(q.every(x=>x.ambiguous));
  assert.ok(q[0].score>=q[1].score);
  assert.ok(D.find(mesh,{limit:1})[0].ambiguous);
  const near=D.find(mesh,{hint:[-10.4,1.8]});
  assert.equal(near.length,1);assert.equal(near[0].ambiguous,false);
  assert.ok(Math.hypot(near[0].center[0]+11,near[0].center[1]-2)<.4);
  assert.deepEqual(D.find(mesh,{hint:[75,64]}),[]);
});
test("discover a translated and rotated die, including scans with more than 100k vertices",()=>{
  const mesh=P.demo().scan;
  for(let i=0;i<9;i++){
    const raw=transform(mesh,i*Math.PI*2/9,12-i,-31+i*.2,8);
    const [q]=D.find(raw,{tooth:36});
    assert.ok(q&&!q.ambiguous);
    assert.ok(Math.hypot(q.center[0]-12+i,q.center[1]+31-i*.2)<.35);
    if(!i)roundtrip(raw,q);
  }
  const large=combined([transform(mesh,.3,0,0,1),transform(mesh,.3,0,26,1)]);
  assert.ok(large.vertices.length>3*100000);
  const q=D.find(large,{hint:[0,26]});
  assert.equal(q.length,1);
  roundtrip(large,q[0]);
});
test("axis search recovers sideways and inverted dies with the same native export frame",()=>{
  const base=P.demo().scan;
  for(const axis of ["-Z","+Y","-Y"]){
    const raw=I.orient(base,axis),inverse=P.native(axis);
    for(let i=0;i<raw.vertices.length;i+=3)raw.vertices.set(inverse(Array.from(base.vertices.subarray(i,i+3))),i);
    const before=raw.vertices.slice();
    const q=D.orient(raw,{tooth:16});
    assert.ok(q);assert.equal(q.axis,axis);
    roundtrip(raw,q);assert.deepEqual(raw.vertices,before);
  }
});
test("browser classic scripts expose the same automatic contour without the trainer",()=>{
  const api=vm.runInNewContext(fs.readFileSync(path.join(__dirname,"cad-prep.js"),"utf8")+"\nCadPrep",{
    CadProject:P,CadCrown:C,MarginLab:M});
  assert.equal(api.features,undefined);
  const mesh=M.fixture(),[q]=api.find(mesh);
  assert.deepEqual([...api.trace(mesh,q.center).indices],[...q.indices]);
});

test("the scan with a simulated die is distinguished from both unmodified DenCT arches",
  available(archFile("upper"),archFile("lower")),()=>{
    const data=side=>zlib.gunzipSync(fs.readFileSync(archFile(side)));
    S.install(data("upper"),data("lower"));
    const lower=I.read(data("lower"),"lower.ply").mesh;
    for(const mesh of [S.upper,lower]){
      assert.deepEqual(D.find(mesh),[]);
      assert.equal(D.orient(mesh),null);
    }
    const p=S.posterior();
    for(let i=0;i<9;i++){
      const raw=transform(p.scan,i*Math.PI*2/9,11,-8,2),q=D.find(raw,{tooth:16});
      assert.equal(q.length,1);
      assert.ok(Math.hypot(q[0].center[0]-11,q[0].center[1]+8)<.35);
      if(!i)roundtrip(raw,q[0]);
    }
  });

// Distances are one-way sample-to-polyline errors. Annotation data enters
// only this measurement after the entire proposed curve has been generated.
function errors(ring,annotation){
  return ring.map(([x,y,z])=>{
    let best=Infinity;
    for(let k=0;k<annotation.length;k+=3){
      const j=(k+3)%annotation.length;
      const a=annotation[j]-annotation[k],b=annotation[j+1]-annotation[k+1],c=annotation[j+2]-annotation[k+2];
      const u=x-annotation[k],v=y-annotation[k+1],w=z-annotation[k+2];
      const f=Math.max(0,Math.min(1,(a*u+b*v+c*w)/(a*a+b*b+c*c||1)));
      best=Math.min(best,Math.hypot(u-f*a,v-f*b,w-f*c));
    }
    return best;
  }).sort((a,b)=>a-b);
}
for(const tooth of [21,11]){
  const file=path.join(prep,"incisor-"+tooth),ply=file+".ply",label=file+"-margin.json";
  test("unassisted axis, center and edge on public incisor "+tooth,available(ply,label),t=>{
    const raw=I.read(fs.readFileSync(ply),"die.ply").mesh;
    const q=D.orient(raw,{tooth});
    assert.ok(q&&!q.ambiguous);
    const trace=roundtrip(raw,q,tooth);
    const xyz=JSON.parse(fs.readFileSync(label,"utf8")).ring;
    const points=P.work({vertices:Float32Array.from(xyz.flat()),triangles:[]},q.axis,q.tilt).vertices;
    const dist=errors(trace.ring,points),p50=(dist[47]+dist[48])/2,p95=dist[91];
    t.diagnostic("n=96, median "+p50.toFixed(3)+" mm, p95 "+p95.toFixed(3)+" mm, max "+dist.at(-1).toFixed(3)+" mm");
    assert.ok(p50<.32&&p95<.79);
    if(tooth===21){
      const oriented=P.work(raw,q.axis,q.tilt);
      for(let i=0;i<9;i++){
        const shifted=transform(oriented,i*Math.PI*2/9,20,8,-5);
        const found=D.find(shifted,{tooth});
        assert.equal(found.length,1);
      }
    }
  });
}
