"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const A=require("./cad-splint-regions"),P=require("./cad-splint-case"),S=require("./surface");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
const map=(list,inside=false)=>({values:Float32Array.from(list.flatMap(v=>inside?[v,NaN]:[NaN,v]))});
function rectangle(){
  // Sloping outer face, 9 by 3 mm in projection. Each face crosses both
  // boundaries. The diagonal vertices each own twice as much projected
  // area as the other two. Include inner and rim faces to catch duplicates.
  const vertices=Float32Array.from([[0,0],[9,0],[9,3],[0,3]].flatMap(([x,y])=>[x,y,x,x,y,x+2]));
  const triangles=Uint32Array.from([1,3,5,1,5,7,0,4,2,0,6,4,0,2,3,0,3,1]);
  const mesh={vertices,triangles};
  return {result:{kind:"splint",mesh,edge:new Uint8Array(4)},checks:{target:.1,minWall:.8}};
}
function measures(){
  const envelope=map([-.3,-.1,.2,.1]);
  envelope.completeMask=Uint8Array.from([0,1,0,1,0,0,0,0]);
  return {wall:map([.6,.8,1,NaN]),fit:map([.1,.5,.51,NaN],true),
    bite:map([-.2,.05,.5,NaN]),motion:{envelope}};
}
test("regional audit integrates projected area, including cell portions crossing X boundaries",()=>{
  const p=rectangle(),q=measures(),before=structuredClone(q);
  const {rows,overall:r}=A.audit(p,q);
  assert.deepEqual(q,before);
  assert.deepEqual(rows.map(a=>a.label),["−X","Center","+X"]);
  close(r.area,27);close(r.thin,9);close(r.largeFit,9);
  close(r.wallCoverage,5/6);close(r.fitCoverage,5/6);
  close(r.reference.measured,22.5);close(r.reference.coverage,5/6);
  close(r.reference.overlap,9);close(r.reference.near,4.5);close(r.reference.min,-.2);
  close(r.motion.coverage,1);close(r.motion.complete,.5);
  close(r.motion.overlap,13.5);close(r.motion.near,4.5);close(r.motion.min,-.3);
  for(const [i,row] of rows.entries()){
    close(row.area,9);
    const [x,y,z]=row.focus;
    assert.ok(x>=3*i&&x<=3*(i+1)&&y>=0&&y<=3);close(z,x+2);
    assert.ok(row.motion.complete<=row.motion.coverage);
    assert.ok(row.reference.overlap+row.reference.near<=row.reference.measured+1e-6);
    assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(row)),"focus"),false);
  }
  for(const key of ["area","thin","largeFit"])close(rows.reduce((sum,a)=>sum+a[key],0),r[key]);
  for(const phase of ["reference","motion"])for(const key of ["measured","overlap","near"])
    close(rows.reduce((sum,a)=>sum+a[phase][key],0),r[phase][key]);
  assert.deepEqual(r.focus,[0,0,2]);
  assert.ok(!JSON.stringify(r).includes("focus"));
});
test("unknown data, absent opposition and missing pose masks remain distinct from a measured gap",()=>{
  const p=rectangle(),unknown=map([NaN,NaN,NaN,NaN]);
  const absent=A.audit(p,{wall:unknown}).overall;
  assert.equal(absent.reference,null);assert.equal(absent.motion,null);assert.equal(absent.wallCoverage,0);
  assert.equal(absent.fitCoverage,null);assert.equal(absent.largeFit,null);
  const partial=A.audit(p,{bite:unknown,motion:{envelope:map([NaN,0,NaN,NaN])}}).overall;
  assert.equal(partial.reference.coverage,0);assert.equal(partial.reference.min,null);
  assert.equal(partial.motion.complete,null);close(partial.motion.coverage,1/6);
  close(partial.motion.overlap,0);close(partial.motion.near,4.5);
});
test("a locally dense mesh cannot inflate a small measured contact patch",()=>{
  // Refine a one-millimetre strip while keeping the transition at X=1.5.
  function assess(count){
    const columns=Array.from({length:count+1},(_,i)=>i/count).concat([2,3,6,9]);
    const vertices=[],triangles=[],gaps=[];
    for(const [k,x] of columns.entries()){
      for(const y of [0,2]){
        vertices.push(x,y,0,x,y,2);gaps.push(x<=1?-.1:.2);
      }
      const a=k*4+1;
      if(k)triangles.push(a-4,a,a+2,a-4,a+2,a-2);
    }
    const p=rectangle();
    p.result.mesh={vertices,triangles};p.result.edge=new Uint8Array(gaps.length);
    return A.audit(p,{bite:map(gaps)});
  }
  for(const density of [1,50]){
    const {rows,overall}=assess(density);
    close(overall.area,18);close(overall.reference.overlap,3);
    close(rows[0].reference.overlap,3);close(rows[1].reference.overlap,0);close(rows[2].reference.overlap,0);
  }
});
test("partial opposing scan covers distinct areas at rest, any pose and every pose",()=>{
  const line=[[-10,10,0],[-10,-10,0],[10,-10,0],[10,10,0],[4,10,0],[4,-4,0],[-4,-4,0],[-4,10,0]];
  const plane=(z,x)=>S.fromTriangles([-12,-12,z,x,-12,z,x,12,z,-12,12,z],[0,1,2,0,2,3],[220,220,220]);
  const draft=P.create(plane(0,12),{other:plane(2.2,0),options:{pitch:.6,gap:.1,edgeRound:0}});
  const p=P.build(P.contour(draft,line)),q=P.inspect(p);
  const {rows,overall:r}=A.audit(p,q);
  close(r.area,p.result.metrics.area);
  close(rows[0].reference.coverage,1);close(rows[2].reference.coverage,0);
  assert.ok(r.reference.coverage>.49&&r.reference.coverage<.51);
  close(r.reference.measured,r.reference.near);close(r.reference.overlap,0);
  assert.ok(r.motion.coverage>r.reference.coverage);
  assert.ok(r.motion.complete>0&&r.motion.complete<r.reference.coverage);
  assert.equal(rows[2].motion.min,null);
  const json=JSON.stringify(P.report(p,q,null));
  assert.deepEqual(JSON.parse(json).regions.overall.motion,r.motion);
  assert.ok(!json.includes("completeMask")&&!json.includes('"focus"'));
});
test("stale maps and invalid paired meshes cannot produce a regional review",()=>{
  const p=rectangle(),q=measures();
  assert.throws(()=>A.audit(p,{wall:map([1])}),/Recheck/);
  assert.throws(()=>A.audit(p,{motion:{envelope:{...q.motion.envelope,source:rectangle().result.mesh}}}),/Recheck/);
  q.motion.envelope.completeMask=new Uint8Array(1);
  assert.throws(()=>A.audit(p,q),/coverage/);
  p.result.mesh.triangles[0]=99;
  assert.throws(()=>A.audit(p,{}),/triangle/);
  p.result.mesh.vertices[0]=NaN;
  assert.throws(()=>A.audit(p,{}),/surface/);
});
