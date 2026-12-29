"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const Fit=require("./cad-splint-fit"),P=require("./cad-splint-case"),O=require("./cad-outline");
const S=require("./surface"),I=require("./cad-import"),T=require("./cad-splint-tools");
const plane=(slope=0)=>S.fromTriangles([-10,-10,-10*slope,10,-10,10*slope,10,10,10*slope,-10,10,-10*slope],
  [0,1,2,0,2,3],[200,200,200]);
const border=(x=9,w=18)=>[[x-w,-8,0],[x-w/2,-8,0],[x,-8,0],[x,0,0],[x,8,0],[x-w/2,8,0],[x-w,8,0],[x-w,0,0]];
const build=(mesh,line=border(),options={})=>P.build(P.create(mesh),options,line);

test("block-out comparisons measure the actual trial shell and respect the opposing pose",()=>{
  const other=plane();for(let i=2;i<other.vertices.length;i+=3)other.vertices[i]=2.3;
  const p=P.build(P.create(plane(),{other,checks:{opening:.4},options:{gap:.25,edgeRound:0}}),undefined,border());
  const before=P.stl(p),data=Fit.trial(p,P.pose(p));
  assert.equal(data.lift,0);assert.equal(data.above,0);assert.equal(data.wall,2);
  assert.equal(data.rim,.25);assert.equal(data.sampled,1);assert.ok(Math.abs(data.gap-.45)<1e-5);
  assert.equal(Fit.trial(p,null).gap,null);assert.deepEqual(P.stl(p),before);
});

test("fit is nearest 3D scan distance on both sides with one measurement per paired node",()=>{
  const p=build(plane(1),border(),{gap:.2}),fit=Fit.map(p);
  assert.equal(fit.mode,"fit");assert.equal(fit.coverage,1);assert.equal(fit.above,0);
  assert.equal(fit.count,p.result.edge.length);
  assert.equal(fit.values.length,fit.count*2);
  for(let i=0;i<fit.values.length;i+=2){
    assert.equal(fit.values[i],fit.values[i+1]);
    assert(Math.abs(fit.values[i]-.2/Math.sqrt(2))<.00001);
  }
  assert(fit.min<=fit.rimP95&&fit.rimP95<=fit.max);
  const k=6*p.result.edge.findIndex(n=>!n)+3;
  const center=Array.from(p.result.mesh.vertices.slice(k,k+3));
  const edit=T.brush(p.result,{mode:"add",center,radius:3,strength:.5});
  assert(edit.changed>0);
  assert.deepEqual(Fit.map(P.edited(p,edit)),fit);
  const wide=build(plane(),border(),{gap:.6}),g=Fit.map(wide);
  assert.equal(g.count,g.above);
  assert.throws(()=>Fit.refine(wide),/No local/);
});

test("a local pass brings a narrow overhang onto the scan and preserves all other controls",()=>{
  const p=build(plane(),border(10.05),{pitch:.3,gap:.2,thickness:1.6});
  const initial=p.result.mesh.vertices.slice(),points=p.outline.map(v=>v.slice());
  const {line,result,changed,before,after}=Fit.refine(p);
  assert.deepEqual(p.result.mesh.vertices,initial);assert.deepEqual(p.outline,points);
  assert(p.result.metrics.estimated>0);assert.equal(result.metrics.estimated,0);
  assert.equal(before.coverage,1);assert.equal(after.coverage,1);
  assert.deepEqual(result.settings,p.options);
  assert.equal(changed,3);
  for(let i=0;i<line.length;i++){
    if([2,3,4].includes(i))assert(line[i][0]<points[i][0]);
    else assert.deepEqual(line[i],points[i]);
  }
  assert.deepEqual(O.snap(p.scan,line),line);
  assert.deepEqual(Fit.map({...p,result}),after);
});

test("invalid, overly destructive and ineffective refinements do not replace the case",()=>{
  assert.throws(()=>Fit.map(P.create(plane())),/Build/);
  const p=build(plane());
  assert.throws(()=>Fit.map({...p,scan:{...p.scan,triangles:[0,1,5]}}),/triangle/);
  const crossed=border();[crossed[1],crossed[4]]=[crossed[4],crossed[1]];
  assert.throws(()=>Fit.refine({...p,outline:crossed}),/crosses|back/);
  assert.throws(()=>Fit.refine(p),/No local/);
  assert.throws(()=>Fit.refine(build(plane(),border(10.05,5))),/10%/);
  const split=(x,h)=>S.fromTriangles([-10,-10,0,x-h,-10,0,x-h,10,0,-10,10,0,
    x+h,-10,0,10,-10,0,10,10,0,x+h,10,0],[0,1,2,0,2,3,4,5,6,4,6,7],[200,200,200]);
  assert.throws(()=>Fit.refine(build(split(6,.2))),/more unsupported/);
  assert.throws(()=>Fit.refine(build(split(5.6,.1))),/No improvement/);
});

const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
for(const arch of ["upper","lower"]){
  const file=path.join(study,arch+"-jaw.ply.gz");
  for(const tilt of arch==="upper"?[[0,0],[-6,0],[-6,-3]]:[[0,0]]){
    test(arch+" study refinement at tilt "+tilt+" before and after smoothing",
      {skip:!fs.existsSync(file)&&"Install the DenCT sample scans for this test."},()=>{
        const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),arch+".ply").mesh;
        const p=P.create(raw,{arch,tilt,axis:arch==="upper"?"-Z":"+Z",demo:true});
        const line=O.suggest(p.scan),smooth=O.smooth(p.scan,O.smooth(p.scan,line));
        for(const original of [P.build(p,{},line),P.build(p,{pitch:.3},smooth)]){
          const {line:refined,result,changed,before,after}=Fit.refine(original);
          assert(changed>0&&changed<original.outline.length);
          assert.equal(result.metrics.estimated,0);
          assert(result.metrics.area>=original.result.metrics.area*.9);
          assert(after.above<before.above);assert(after.rimP95<before.rimP95);
          assert.equal(after.count,result.edge.length);
          assert.deepEqual(O.snap(p.scan,refined),refined);
          const final={...original,outline:refined,result,base:result.mesh.vertices};
          assert.deepEqual(P.stl(P.load(P.save(final))),P.stl(final));
        }
      });
  }
}
