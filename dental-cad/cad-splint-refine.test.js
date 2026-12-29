"use strict";
const S=require("./cad-splint-case"),T=require("./cad-splint-tools");
const F=require("./cad-splint-refine"),Surface=require("./surface");
const line=[[-7,-7,0],[0,-7,0],[7,-7,0],[7,7,0],[0,7,0],[-7,7,0]];
function plane(z,x0=-20,x1=20,slope=0){
  return Surface.fromTriangles([x0,-20,z+x0*slope,x1,-20,z+x1*slope,x1,20,z+x1*slope,x0,20,z+x0*slope],
    [0,1,2,0,2,3],[100,150,200]);
}
function example({other=plane(1.2),slope=0,checks={}}={}){
  return S.build(S.contour(S.create(plane(0,-20,20,slope),{
    other,checks:{limit:.4,target:.1,minWall:.9,...checks},
    options:{thickness:2,pitch:1,flatness:0,edgeRound:0,smooth:0,gap:0}
  }),line));
}
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+" vs "+b);

test("several passes spend a single total budget from the edited shell and preserve protected geometry",()=>{
  let p=example();
  p=S.edited(p,T.adapt(p.result,p.opposing,{gap:.1,limit:.12,minWall:.9}));
  const r=p.result,mask=Uint8Array.from(r.edge,(edge,i)=>!edge&&i%3===0?1:0);
  p={...p,result:{...r,mask}};
  const source=structuredClone(p);
  const data=F.preview(p),{candidate:q,before,after}=data;
  assert(q&&data.passes>1&&data.passes<=4);
  assert.equal(before.poses,13);
  assert(before.protectedConflicts>0&&after.rimConflicts>0);
  assert(before.deficit>after.deficit&&after.deficit>0);
  assert(data.maxCut<=p.checks.limit);
  near(data.maxCut,p.checks.limit);
  let changed=0;
  const v=r.mesh.vertices,w=q.mesh.vertices;
  for(let i=0;i<v.length;i++){
    const j=Math.floor(i/6);
    if(i%6!==5||mask[j]||r.edge[j])assert.equal(w[i],v[i]);
    else{
      assert(w[i]<=v[i]&&v[i]-w[i]<=p.checks.limit);
      if(w[i]<v[i])changed++;
    }
  }
  assert.equal(data.changed,changed);
  assert.deepEqual(q.mask,mask);
  assert.deepEqual(q.mesh.triangles,r.mesh.triangles);
  assert(q.mesh.normals.every(Number.isFinite));
  assert.deepEqual(structuredClone(p),source);
  const adopted=S.edited(p,{result:q,changed:data.changed});
  assert.deepEqual(S.load(S.save(adopted)).result.mesh.vertices,w);
  assert.doesNotThrow(()=>JSON.stringify(data));
});

test("maps use measured clearance, not correction requests, and count the reference pose once",()=>{
  const p=example({other:plane(1.9)});
  const baseline=S.paths(p);
  const result=F.preview(p,{maxPasses:1});
  assert(result.candidate);
  assert.equal(result.passes,1);
  const after=S.paths({...p,result:result.candidate});
  for(const [actual,expected,summary] of [
    [result.beforeMap,baseline,result.before],[result.afterMap,after,result.after],
  ]){
    assert(!("source" in actual));
    assert.equal(actual.allPaths,true);
    assert.equal(actual.mode,"gap");
    assert.equal(actual.surfaceMin,expected.surfaceMin);
    assert.deepEqual(actual.witness,expected.witness);
    assert.deepEqual(actual.values,expected.envelope.values);
    assert.notEqual(actual.values.buffer,expected.envelope.values.buffer);
    for(const field of ["min","max","coverage","complete","count"])
      assert.equal(actual[field],expected.envelope[field]);
    const unique=expected.rows.flatMap((row,i)=>row.surface.poses.slice(i?1:0));
    assert.equal(unique.length,13);
    for(const key of ["overlapFaces","belowFaces"])
      assert.equal(summary[key],unique.reduce((s,row)=>s+row[key],0));
  }
  assert(result.after.belowFaces<result.before.belowFaces);
  structuredClone(result.beforeMap,{transfer:[result.beforeMap.values.buffer]});
  assert(baseline.envelope.values.length>0);
});

test("partial and unmeasured sites remain untouched with incomplete opposing coverage",()=>{
  const p=example({other:plane(1.2,-20,0)});
  const {before,after,candidate}=F.preview(p);
  assert(candidate&&before.unmeasured>0&&before.incomplete>before.unmeasured);
  assert.equal(after.unmeasured,before.unmeasured);
  assert.equal(after.incomplete,before.incomplete);
  const complete=S.paths(p).envelope.completeMask;
  for(let j=0;j<p.result.edge.length;j++)if(!complete[2*j+1])
    assert.equal(p.result.mesh.vertices[6*j+5],candidate.mesh.vertices[6*j+5]);
});

test("nearest fitting distance protects oblique walls and existing thin sites",()=>{
  const p=example({slope:.65,checks:{minWall:1.5,limit:1.5}});
  const update=F.preview(p);
  assert(update.changed>0);
  const original=T.wall(p.result),modified=T.wall(update.candidate);
  assert(modified.min>=1.5-1e-5);
  const stricter=F.preview({...p,checks:{...p.checks,minWall:1.95}});
  assert(stricter.before.thin>0);
  if(stricter.candidate){
    const measured=T.wall(stricter.candidate);
    for(let i=1;i<original.values.length;i+=2)
      assert(measured.values[i]>=Math.min(original.values[i],1.95)-1e-5);
  }
});

test("absent shell, missing opposing jaw, no movement coverage and no eligible cut return no candidate",()=>{
  const p=example();
  const cases=[
    {...p,result:null},S.opposing(p,null),example({other:plane(1,30,60)}),
    example({other:plane(2.5)}),example({checks:{limit:0}}),
    example({checks:{minWall:2.5}}),
    {...p,result:{...p.result,mask:new Uint8Array(p.result.edge.length).fill(1)}},
  ];
  for(const subject of cases){
    const data=F.preview(subject);
    assert.equal(data.candidate,null);
    assert.equal(data.passes,0);
    assert.equal(data.changed,0);
    assert.equal(data.maxCut,0);
    assert(data.reason);
    assert.deepEqual(data.before,data.after);
    assert(!data.beforeMap&&!data.afterMap);
  }
  const absent=F.preview(cases[2]);
  assert.equal(absent.before.missingPoses,13);
  assert.equal(absent.before.unmeasured,absent.before.sites);
  assert.equal(absent.before.surfaceMin,null);
  for(const maxPasses of [0,7,1.5,NaN])assert.throws(()=>F.preview(p,{maxPasses}));
  assert.throws(()=>F.preview({...p,checks:{...p.checks,limit:3}}));
  assert.throws(()=>F.preview({...p,result:{...p.result,mask:new Uint8Array(1)}}));
});

test("a stagnant recheck or a new nearest-wall violation discards the proposed pass",()=>{
  const p=example(),script=fs.readFileSync(require.resolve("./cad-splint-refine"),"utf8");
  const initial=S.paths(p);
  // Exercise the rejection paths independently of the geometry engine.
  for(const stalled of [true,false]){
    const env={CadSplintCase:{...S,paths:q=>{
      if(!stalled||q.result===p.result)return S.paths(q);
      const source=q.result.mesh;
      return {...initial,envelope:{...initial.envelope,source,completeMask:initial.envelope.completeMask},
        reduction:{...initial.reduction,source}};
    }},CadSplintTools:{...T,wall:r=>{
      const measurement=T.wall(r);
      if(!stalled&&r!==p.result)measurement.values[1]=.01;
      return measurement;
    }}};
    const refine=vm.runInNewContext(script+"\nCadSplintRefine",env);
    const outcome=refine.preview(p);
    assert.equal(outcome.candidate,null);
    assert.equal(outcome.passes,0);
    assert.match(outcome.reason,stalled?/improvement/:/wall/);
  }
});
