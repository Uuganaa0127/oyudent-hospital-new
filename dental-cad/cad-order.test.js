"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),O=require("./cad-order"),W=require("./cad-worksite"),
      P=require("./cad-project"),C=require("./cad-crown"),A=require("./cad-auto"),analysis=require("./cad-analysis");
test("the arch selector follows physical FDI order in either direction",()=>{
  assert.deepEqual(O.select("bridge",[13],22),[13,12,11,21,22]);
  assert.deepEqual(O.select("rpd",[32],42),[32,31,41,42]);
  assert.deepEqual(O.select("crown",[11],43),[43]);
  assert.deepEqual(O.select("bridge",[11],44),[44]);
  assert.throws(()=>O.validate("bridge",[13,11,21]));
  assert.throws(()=>O.validate("crown",[]));assert.throws(()=>O.validate("bridge",[12,11]));
  assert.throws(()=>O.select("bridge",[18],24));
  O.validate("cast",[]);
});
test("a fresh order retains the native scan and paired bite but removes an inherited margin or design",()=>{
  const p=P.demo(),q=O.reset(p,"crown",[11]);
  assert.equal(q.scan,p.scan);assert.equal(q.other,p.other);assert.equal(q.trace,null);assert.equal(q.result,null);
  assert.equal(q.tooth,11);assert.equal(q.options.kind,"incisor");assert.deepEqual(q.sites,[]);
  assert.deepEqual(O.targets(P.load(P.save(q))),[11]);
  const b=O.reset(p,"bridge",[14,13,12,11,21]);
  assert.equal(b.tooth,13);assert.equal(b.options.units,5);
  assert.deepEqual(A.input(b).packet.targets,[14,13,12,11,21]);
  assert.deepEqual(P.load(P.save(b)).targets,b.targets);
});
test("selected area hides distant scan triangles without changing saved geometry",()=>{
  const p=P.demo(),bytes=P.save(p),zone=W.region(p),part=W.crop(p.scan,zone),cam={};
  assert.ok(part.triangles.length&&part.triangles.length<p.scan.triangles.length);
  assert.equal(part.vertices,p.scan.vertices);assert.equal(W.crop(p.scan,zone),part);
  assert.equal(W.crop(p.scan,null),p.scan);
  W.focus(cam,zone);assert.ok(cam.span>0&&cam.center.every(Number.isFinite));
  assert.deepEqual(P.save(p),bytes);assert.equal(W.region(P.mark(p,[])),null);
});
test("last click closes once, retains six unique points and makes an editable restoration",()=>{
  const p=P.demo(),points=[];let last;
  for(let i=0;i<12;i++){
    const pt=p.trace.ring[i*8],click={time:300*i,x:20*i,y:40};
    const event=W.manualClick(points,pt,last,click);
    assert.equal(event.end,false);last=event.last;
  }
  assert.ok(W.manualClick(points,points.at(-1),last,{time:last.time+100,x:last.x+1,y:40}).end);
  assert.equal(points.length,12);
  const trace=C.manual(p.scan,p.sites[0],points);
  const q=P.generate(P.mark(p,[trace.center],trace));assert.ok(P.exportSTL(P.load(P.save(q))).length>84);
});
test("copy footprint respects local tooth axes and world translation",()=>{
  const rect=W.rectangle([2,-4,5],{width:8,depth:6,rotation:90});
  assert.deepEqual(rect.map(pt=>pt.map(Math.round)),[[5,-8,5],[5,0,5],[-1,0,5],[-1,-8,5]]);
});
test("articulator preserves rigid distances, can return to zero and sweeps the bite without editing either mesh",()=>{
  const p=P.demo(),m=p.opposing,pivot=p.trace.center,before=P.save(p),pose={angle:3,arm:80,side:1.5,forward:1,vertical:-.5};
  assert.equal(W.articulate(m,pivot,{}),m);
  const moved=W.articulate(m,pivot,pose);
  const separation=v=>Math.hypot(v[0]-v[24],v[1]-v[25],v[2]-v[26]);
  assert.ok(Math.abs(separation(m.vertices)-separation(moved.vertices))<1e-4);
  assert.ok(moved.vertices[2]>m.vertices[2]);
  assert.throws(()=>W.articulate(m,pivot,{angle:18}));
  const map=W.travel(p.result,m,pivot,pose);
  const start=analysis.clearance(p.result.mesh,m,p.result),end=analysis.clearance(p.result.mesh,moved,p.result);
  assert.equal(map.route.length,5);assert.equal(map.route[0].min,start.min);assert.equal(map.route.at(-1).min,end.min);
  assert.ok(map.count&&map.coverage>0&&map.coverage<=1&&map.min<=start.min&&map.min<=end.min);
  assert.deepEqual(P.save(p),before);
});
test("dragging works in the occlusal plane, with rotated views and limited travel",()=>{
  const shift=W.placement({angle:0},20,-30,100,0);
  assert.deepEqual(shift,{angle:0,moveMD:.2,moveBL:.3});
  assert.deepEqual(W.placement(shift,2000,-2000,100,Math.PI/2),{angle:0,moveMD:-.8,moveBL:.8});
  assert.deepEqual(W.placement({angle:90},20,-30,100,Math.PI/2),{angle:90,moveMD:.2,moveBL:.3});
  assert.throws(()=>W.placement({},1,1,0,0));
});
