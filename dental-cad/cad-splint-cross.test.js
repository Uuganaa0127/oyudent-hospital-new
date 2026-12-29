"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Cross=require("./cad-splint-cross"),T=require("./cad-splint-tools");
const S=require("./cad-splint-case"),Surface=require("./surface");
const tri=(a,b,c)=>({vertices:[...a,...b,...c],triangles:[0,1,2]});
const shape={kind:"splint",edge:new Uint8Array(3),mesh:{vertices:[0,0,-1,0,0,0,4,0,-1,4,0,0,0,4,-1,0,4,0],triangles:[1,3,5]}};
test("a triangle with a hidden peak between all vertex rays triggers surface correction",()=>{
  const probe=Cross.index(shape,.1);
  const hit=probe.compare(tri([.8,.8,1],[1.5,1.5,-.03],[2,1,.1]));
  assert.equal(hit.overlapFaces,1);assert.equal(hit.belowFaces,1);assert.equal(hit.min,-.03);
  assert.deepEqual(hit.focus,[1.5,1.5,0]);
  assert(probe.corrections[3]<0);assert(!JSON.stringify(hit).includes("focus"));
});
test("a crossing of two edges can determine clearance with no vertex in either footprint",()=>{
  const c=Cross.index(shape,.1);
  const hit=c.compare(tri([2,-1,.5],[2,6,-1.25],[2.5,6,-1.25]));
  assert(Math.abs(hit.min+.25)<1e-10);assert.equal(hit.overlapFaces,1);
  assert(Math.abs(hit.focus[0]-2)<1e-8);assert(Math.abs(hit.focus[1]-2)<1e-8);
  const away=c.compare(tri([10,0,0],[10,1,0],[11,1,0]));
  assert(Number.isNaN(away.min));assert.equal(away.focus,null);assert.equal(away.overlapFaces,0);
});
test("a bounded surface pass clears a narrow missed projection and preserves the fitting graph",()=>{
  const plane=Surface.fromTriangles([-10,-10,0,10,-10,0,10,10,0,-10,10,0],[0,1,2,0,2,3],[1,1,1]);
  const border=[[-7,-7,0],[0,-7,0],[7,-7,0],[7,7,0],[0,7,0],[-7,7,0]];
  const p=S.build(S.contour(S.create(plane,{options:{pitch:1,edgeRound:0,gap:0}}),border));
  const r=p.result,t=r.mesh.triangles,v=r.mesh.vertices;
  let at;
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];if(!(a&b&c&1))continue;
    const x=(v[3*a]+v[3*b]+v[3*c])/3,y=(v[3*a+1]+v[3*b+1]+v[3*c+1])/3;
    if(Math.hypot(x,y)<2){at=[x,y];break}
  }
  const [x,y]=at;
  const m=Surface.fromTriangles([x-.02,y,2.1,x,y,1.95,x,y+.02,2.1,9,9,3,10,10,3,10,9,3],[0,1,2,3,4,5],[2,2,2]);
  const q=S.opposing(p,m),vertexMap=T.bite(r,q.opposing);assert.equal(vertexMap.count,0);
  const check=Cross.checkMap(q,{},S.pose,vertexMap);assert(check.surfaceMin<0);
  const reduced=T.reducePath(r,check.reduction,{gap:.1,minWall:1,limit:.25});
  assert.equal(reduced.changed,3);assert(reduced.maxChange<.16);
  const final=Cross.index(reduced.result,.1).compare(q.opposing);
  assert(final.min>=.09999);assert.equal(final.overlapFaces,0);
  for(let i=0;i<v.length;i+=6)assert.equal(v[i+2],reduced.result.mesh.vertices[i+2]);
});

