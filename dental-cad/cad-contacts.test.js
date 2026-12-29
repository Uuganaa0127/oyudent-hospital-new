"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const C=require("./cad-contacts");
const A=require("./cad-analysis");
const P=require("./cad-project");
const plane=z=>({vertices:[-65,-65,z,65,-65,z,65,65,z,-65,65,z],triangles:[0,1,2,0,2,3]});
const close=(a,b,tol=1e-5)=>assert(Math.abs(a-b)<=tol,a+" vs "+b);

test("proximal distances include face interiors and the 2 mm boundary but exclude distant points",()=>{
  const result={kind:"bridge",mesh:{
    vertices:[0,0,-1, 0,0,0, 1,0,-1, 1,0,2, 0,1,-1, 0,1,2.1],
    triangles:[0,2,4,1,3,5]
  }};
  const near=C.proximal(result,plane(0));
  assert.deepEqual([...near.values],[NaN,0,NaN,2,NaN,NaN]);
  assert.equal(near.count,2);assert.equal(near.coverage,2/3);
  assert.equal(near.min,0);assert.equal(near.max,2);
  const far=C.proximal(result,plane(8));
  assert.equal(far.count,0);assert.equal(far.coverage,0);
  assert(Number.isNaN(far.max)&&far.values.every(Number.isNaN));
});

test("a crown excludes the prepared tooth, including broad faces spanning its traced perimeter",()=>{
  const result={kind:"crown",outerStart:3,mesh:{
    vertices:[0,0,-1, 1,0,-1, 0,1,-1, 0,0,0, 3,0,0, 3,1,0],triangles:[0,1,2,3,4,5]
  }};
  const trace={center:[0,0,0],ring:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]]};
  const scan={
    vertices:[
      -.5,-.5,0, .5,-.5,0, 0,.5,0, // Inside.
      -5,-5,.1, 5,-5,.1, 0,7,.1, // Covers entire margin.
      -4,.5,.2, 4,.5,.2, 4,1.5,.2, // Crosses one side, no vertex inside.
      2,-2,.5, 5,-2,.5, 3,3,.5 // Adjacent surface.
    ],
    triangles:[0,1,2, 3,4,5, 6,7,8, 9,10,11]
  };
  const measured=C.proximal(result,scan,trace);
  assert.deepEqual([...measured.values],[NaN,NaN,NaN,NaN,.5,.5]);
  assert.throws(()=>C.proximal(result,scan),/margin/);
});

test("an opposing pose is a translation in the active work frame and does not move the scan",()=>{
  const mesh=plane(2),original=structuredClone(mesh);
  assert.equal(C.pose(mesh),mesh);
  const shifted=C.pose(mesh,{side:1.5,forward:-2,open:4});
  assert.deepEqual([...shifted.vertices.slice(0,3)],[-63.5,-67,6]);
  assert.equal(shifted.triangles,mesh.triangles);
  assert.deepEqual(original,mesh);
  const p=P.demo("crown");
  const before=A.clearance(p.result.mesh,p.opposing,p.result);
  const opened=A.clearance(p.result.mesh,C.pose(p.opposing,{open:3}),p.result);
  assert.equal(before.count,opened.count);
  close(opened.min-before.min,3);
  assert.throws(()=>C.pose(mesh,{open:-1}),/excursion/);
  assert.throws(()=>C.pose(mesh,{forward:Infinity}),/excursion/);
});

for(const kind of ["crown","bridge","rpd"])test(kind+" adapts only exposed heights, honors wall and brush limits and reopens",()=>{
  let p=P.demo(kind);
  const near=C.proximal(p.result,p.scan,p.trace);
  assert(near.min>=0&&near.max<=2&&near.coverage>0);
  let peak=[0,0,-Infinity];
  const base=p.base;
  for(let j=0;j<base.length;j+=3)if(base[j+2]>peak[2])peak=Array.from(base.slice(j,j+3));
  p=P.sculpt(p,{mode:"add",strength:.9,radius:4,center:peak});
  const v=p.result.mesh.vertices.slice(),opp=plane(6),minWall=1.25,limit=.4,gap=.2;
  const old=A.clearance(p.result.mesh,opp,p.result),wall=A.thickness(p.result);
  const update=C.adapt(p.result,opp,{base,minWall,limit,gap});
  assert(update.changed>0&&update.maxReduction>0&&update.maxReduction<=limit);
  assert.deepEqual(p.result.mesh.vertices,v);
  const next=update.result.mesh.vertices,after=A.thickness(update.result);
  let changed=0;
  for(let i=0;i<v.length;i++){
    if(v[i]===next[i])continue;
    const id=(i-2)/3;
    assert(Number.isInteger(id)&&v[i]>next[i]);
    assert(v[i]-next[i]<=limit&&v[i]-next[i]<=gap-old.values[id]);
    assert(after.values[id]>=minWall-1e-5&&wall.values[id]>minWall);
    if(kind==="crown")assert(id>=p.result.outerStart);
    else assert((id&1)&&p.result.anatomy.weight[id>>1]>0);
    changed++;
  }
  assert.equal(changed,update.changed);
  const repeated=C.adapt(update.result,opp,{minWall,limit,gap});
  const project={...p,result:repeated.result,sculpted:true};
  const restored=P.load(P.save(project));
  assert.deepEqual(restored.result.mesh.vertices,repeated.result.mesh.vertices);
  assert(P.exportSTL(restored).length>84);
  const same=C.adapt(restored.result,plane(24),{base:restored.base});
  assert.equal(same.changed,0);assert.equal(same.result,restored.result);
});

test("unsupported designs and invalid adjustment requests are rejected",()=>{
  const p=P.demo("veneer");
  assert.throws(()=>C.adapt(p.result,p.opposing),/crown/);
  assert(C.proximal(p.result,p.scan).count>0);
  const result={...p.result,kind:"bridge"};
  for(const options of [{minWall:0},{gap:NaN},{limit:2}])
    assert.throws(()=>C.adapt(result,p.opposing,options),/gap/);
  assert.throws(()=>C.adapt(result,p.opposing,{base:[1,2]}),/original/);
  assert.throws(()=>C.proximal({...result,kind:"cast"},p.scan),/restoration/);
});
