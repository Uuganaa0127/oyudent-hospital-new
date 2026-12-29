"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const H=require("./cad-splint-hotspots"),P=require("./cad-splint-case"),S=require("./surface");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" differs from "+b);
function slab(){
  // Two sloped triangles sharing the diagonal from 1 to 5. The outer
  // vertices 3 and 7 are opposite corners and are not neighbors.
  const vertices=Float32Array.from([[0,0],[6,0],[6,3],[0,3]].flatMap(([x,y])=>[x,y,x,x,y,x+2]));
  const triangles=Uint32Array.from([1,3,5,1,5,7,0,4,2,0,6,4,0,2,3,0,3,1]);
  const mesh={vertices,triangles};
  return {result:{kind:"splint",mesh,edge:new Uint8Array(4)},checks:{minWall:.8,target:.1}};
}
function sample(list,mode="wall"){
  // Put severe values on the wrong surface to ensure they are ignored.
  return {mode,values:list.flatMap(x=>[-99,x])};
}

test("outer triangle adjacency, projected footprint, real witness and deduplicated locks",()=>{
  const p=slab(),m=sample([.45,.4,.7,1]);
  p.result.edge[0]=1;
  p.result.mask=Uint8Array.from([1,1,0,0]);
  const before=structuredClone({p,m});
  const out=H.find(p,m);
  assert.equal(out.available,true);assert.equal(out.kind,"wall");
  assert.equal(out.total,1);assert.equal(out.count,3);
  close(out.measured,18);close(out.area,18);close(out.coverage,1);close(out.belowArea,15);
  const q=out.patches[0];
  assert.deepEqual(q.indices,[1,3,5]);assert.equal(q.count,3);
  assert.equal(q.rim,1);assert.equal(q.locked,2);assert.equal(q.fixed,2);assert.equal(q.editable,1);
  assert.equal(q.witnessFixed,true);assert.equal(q.witnessIndex,3);
  assert.deepEqual(q.witness,[6,0,8]);close(q.area,15);close(q.min,.4);close(q.shortfall,.4);
  assert.deepEqual({p,m},before);
  const json=JSON.stringify(out);
  for(const k of ["witness","witnessIndex","indices","vertices","values"])assert.ok(!json.includes('"'+k+'"'));
});

test("unknown and passing vertices do not connect separate contacts or count as measured gaps",()=>{
  const p=slab(),m=sample([NaN,-.15,.2,-.32],"gap");
  m.completeMask=Uint8Array.from([0,0,0,1,0,0,0,1]);
  const out=H.find(p,m);
  assert.equal(out.total,2);assert.equal(out.count,2);
  assert.deepEqual(out.patches.map(q=>q.indices),[[7],[3]]);
  assert.deepEqual(out.patches[0].witness,[0,3,2]);
  close(out.min,-.32);close(out.patches[0].shortfall,.42);
  close(out.measured,12);close(out.unmeasured,6);close(out.partial,6);
  close(out.coverage,2/3);close(out.belowArea,6);
  const first=H.find(p,m,{limit:1});
  assert.equal(first.patches.length,1);assert.equal(first.total,2);
  assert.equal(first.patches[0].witnessIndex,7);
  close(first.belowArea,6);close(first.unmeasured,6);
  const summary=H.find(p,m,{limit:0});
  assert.equal(summary.patches.length,0);assert.equal(summary.total,2);
});

test("missing maps, nonfinite values and epsilon do not imply clearance",()=>{
  const p=slab();
  for(const m of [null,sample([NaN,Infinity,null,undefined],"gap")]){
    const out=H.find(p,m,{kind:"gap"});
    assert.equal(out.available,false);assert.equal(out.min,null);
    assert.equal(out.total,0);close(out.coverage,0);close(out.unmeasured,18);
    assert.match(out.error,/opposing/);
  }
  const m=sample([.1,.1-.000009,.6,undefined],"gap");
  const ok=H.find(p,m);
  assert.equal(ok.available,true);assert.equal(ok.total,0);assert.equal(ok.count,0);
  close(ok.unmeasured,3);close(ok.measured,15);
  p.checks.target=.2;
  const higher=H.find(p,m);
  assert.equal(higher.total,1);assert.deepEqual(higher.patches[0].indices,[1,3]);
  close(higher.belowArea,9);
});

test("degenerate, stale and malformed data return no navigable hotspots",()=>{
  function rejects(out){
    assert.equal(out.available,false);assert.ok(out.error);
    assert.equal(out.min,null);assert.equal(out.total,0);assert.deepEqual(out.patches,[]);
  }
  const p=slab(),m=sample([.1,.6,.9,.9]);
  rejects(H.find(null,null));rejects(H.find(p,m,{limit:-1}));
  rejects(H.find(p,m,{kind:"fit"}));rejects(H.find(p,m,{kind:"gap"}));
  rejects(H.find(p,{...m,source:slab().result.mesh}));rejects(H.find(p,sample([.5])));
  rejects(H.find(p,{...m,completeMask:new Uint8Array(3)}));
  assert.equal(H.find(p,m).total,1);
  rejects(H.find(slab(),m));
  p.result.mesh.vertices=p.result.mesh.vertices.slice();
  rejects(H.find(p,m));
  for(const mutate of [
    q=>q.result.mesh.vertices[5]+=.1,
    q=>q.result.mesh.triangles.set([1,3,7,3,5,7]),
    q=>q.checks.opening=.3,
    q=>q.opposing={},
  ]){
    const q=slab(),gap=sample([0,.02,.2,.5],"gap");
    assert.equal(H.find(q,gap).total,1);
    mutate(q);
    rejects(H.find(q,gap));
  }
  for(const damage of [
    r=>r.mesh.vertices[5]=NaN,r=>r.mesh.vertices[4]=5,r=>r.mesh.triangles[0]=99,
    r=>r.edge[0]=3,r=>r.mask=new Uint8Array(2),
    r=>r.mesh.triangles=[1,3,5,1,5,3],r=>r.mesh.triangles=[1,3,5,1,1,7],
    r=>r.mesh.triangles=[1,3,5],r=>r.mesh.triangles=[0,2,4],
  ]){
    const q=slab();damage(q.result);
    rejects(H.find(q,sample([.1,.6,.9,.9])));
  }
});

test("patch list is bounded with deterministic severity, area and vertex tie breaks",()=>{
  const vertices=[],triangles=[],gaps=[];
  // Disjoint triangles make it possible to test ordering independently
  // of traversal order and coordinate proximity.
  for(let i=0;i<41;i++){
    const x=i*4,k=i*6+1,w=i===40?3:2;
    for(const [a,b] of [[x,0],[x+w,0],[x,1]])vertices.push(a,b,0,a,b,1);
    triangles.push(k,k+2,k+4);
    gaps.push(i===38?-.7:-.3,.2,.2);
  }
  const p=slab();
  p.result.mesh={vertices,triangles};p.result.edge=new Uint8Array(gaps.length);
  const data=sample(gaps,"gap");
  const out=H.find(p,data,{limit:999});
  assert.equal(out.total,41);assert.equal(out.patches.length,32);
  assert.deepEqual(out.patches.slice(0,4).map(q=>q.witnessIndex),[38*6+1,40*6+1,1,7]);
  close(out.area,41.5);close(out.belowArea,41.5/3);
  assert.equal(H.find(p,data).patches.length,6);
});

test("real shell matches regional area, preflight counts, and partial opposing coverage",()=>{
  const line=[[-10,10,0],[-10,-10,0],[10,-10,0],[10,10,0],[4,10,0],[4,-4,0],[-4,-4,0],[-4,10,0]];
  const plane=(z,x)=>S.fromTriangles([-12,-12,z,x,-12,z,x,12,z,-12,12,z],[0,1,2,0,2,3],[220,220,220]);
  const draft=P.create(plane(0,12),{other:plane(1.8,0),options:{pitch:.6,gap:.1,edgeRound:0}});
  const p=P.build(P.contour(draft,line)),review=P.inspect(p),overall=review.regions.overall;
  const wall=H.find(p,review.wall),bite=H.find(p,review.bite),path=H.find(p,review.motion.envelope);
  assert.equal(wall.available,true);assert.equal(bite.available,true);assert.equal(path.available,true);
  close(wall.area,overall.area);close(wall.belowArea,overall.thin);assert.equal(wall.count,review.thin);
  close(bite.measured,overall.reference.measured);close(bite.belowArea,overall.reference.overlap);
  assert.equal(bite.count,review.belowGap);assert.ok(bite.count>0);assert.ok(bite.unmeasured>0);
  close(path.coverage,overall.motion.coverage);
  close(path.partial,path.measured-overall.motion.complete*overall.area);
  for(const q of path.patches){
    assert.ok(q.witnessIndex&1);
    const k=q.witnessIndex*3;
    assert.deepEqual(q.witness,Array.from(p.result.mesh.vertices.subarray(k,k+3)));
    close(q.min,review.motion.envelope.values[q.witnessIndex]);
  }
});
