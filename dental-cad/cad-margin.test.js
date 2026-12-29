"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const C=require("./cad-crown"),P=require("./cad-project"),D=require("./cad-prep");
const I=require("./cad-import"),{N,step}=require("./margin");

const setup=P.demo(),line=setup.trace;
const near=(actual,target,eps=1e-6)=>assert.ok(Math.abs(actual-target)<=eps,actual+" expected "+target);
test("a double click on the final point closes one loop with six distinct samples",()=>{
  const points=line.ring.filter((_,i)=>i%16===0);
  const plain=C.manual(setup.scan,line.center,points);
  for(const end of [[points.at(-1)],[points[0]],[points[0],points[0]]]){
    const completed=C.manual(setup.scan,line.center,[...points,...end]);
    assert.deepEqual(completed.ring,plain.ring);
  }
  assert.throws(()=>C.manual(setup.scan,line.center,[...points.slice(0,-1),points[4]]),/six distinct/);
  assert.throws(()=>C.manual(setup.scan,line.center,[points[0],points[0],...points.slice(1)]),/order/);
});
function checkSurface(next){
  assert.equal(next.ring.length,N);
  for(const [i,[x,y,z]] of next.ring.entries()){
    const values=next.profiles[i],j=next.indices[i],a=Math.floor(j),b=Math.ceil(j);
    near(Math.hypot(x-next.center[0],y-next.center[1]),j*step);
    near(z,values[a]+(j-a)*(values[b]-values[a]));
    assert.ok(Math.abs(z-next.ring[(i+1)%N][2])<=.65);
    assert.ok(Math.abs(j-next.indices[(i+1)%N])<=5+1e-9);
  }
}
function checkCase(source,trace){
  checkSurface(trace);
  const q=P.generate(P.mark(source,[trace.center],trace));
  assert.deepEqual(q.result.mesh.vertices.slice(0,N*3),Float32Array.from(trace.ring.flat()));
  const saved=P.save(q),reopened=P.load(saved);
  assert.deepEqual(reopened.trace.indices,trace.indices);
  assert.deepEqual(reopened.trace.ring,trace.ring);
  assert.deepEqual(P.exportSTL(reopened),P.exportSTL(q));
  return reopened;
}
test("whole-line XY moves reproject on the scan and reverse without moving the source",()=>{
  const before=P.save(setup);
  for(const key of ["x","y"])for(const amount of [-.1,.1]){
    const next=C.move(line,{[key]:amount});
    assert.equal(next.motion.changed,N);
    assert.equal(next.motion.limited,false);
    for(let i=0;i<N;i++){
      near(next.ring[i][0]-line.ring[i][0],key==="x"?amount:0);
      near(next.ring[i][1]-line.ring[i][1],key==="y"?amount:0);
    }
    assert.ok(next.ring.some((p,i)=>p[2]!==line.ring[i][2]));
    checkSurface(next);
    const back=C.move(next,{[key]:-amount});
    assert.deepEqual(back.indices,line.indices);
    for(let i=0;i<N;i++)back.ring[i].forEach((v,k)=>near(v,line.ring[i][k]));
  }
  assert.deepEqual(P.save(setup),before);
});
test("grow and shrink by a fractional step, drag locally, then reopen the editable design",()=>{
  for(const radial of [-.05,.05]){
    const moved=C.move(line,{radial});
    assert.equal(moved.motion.changed,N);
    near(moved.motion.radial,radial);
    assert.ok(moved.indices.some(j=>!Number.isInteger(j)));
    const target=moved.ring[0].slice();
    target[0]-=.03;
    const edit=C.edit(moved,target);
    near(edit.ring[0][0],target[0]);
    assert.deepEqual(edit.ring[24],moved.ring[24]);
    const after=checkCase(setup,edit);
    assert.deepEqual(C.move(moved,{radial:-radial}).indices,line.indices);
    assert.deepEqual(C.edit(after.trace,moved.ring[0]).indices,moved.indices);
  }
});
test("Z seeks the closest supported heights instead of lifting a free-floating line",()=>{
  for(const z of [.1,-.1]){
    const moved=C.move(line,{z});
    assert.ok(moved.motion.changed>90);
    near(moved.motion.mean[2],z,.02);
    assert.ok(moved.ring.every((p,i)=>(p[2]-line.ring[i][2])*z>=0));
    assert.notDeepEqual(moved.indices,line.indices);
    checkSurface(moved);
    const back=C.move(moved,{z:-z});
    const error=back.ring.reduce((total,p,i)=>total+Math.abs(p[2]-line.ring[i][2]),0)/N;
    assert.ok(error<.01);
  }
});
test("sector brush spans the angular seam and fixes every distant vertex",()=>{
  const focus=line.ring[0];
  for(const options of [{x:.11},{radial:-.08},{z:.13}]){
    const small=C.move(line,{...options,focus,radius:1});
    const large=C.move(line,{...options,focus,radius:3});
    assert.ok(large.motion.changed>small.motion.changed);
    assert.notDeepEqual(small.ring[1],line.ring[1]);
    assert.notDeepEqual(small.ring[N-1],line.ring[N-1]);
    assert.deepEqual(large.ring.slice(16,80),line.ring.slice(16,80));
    checkSurface(small);checkSurface(large);
  }
});
test("invalid and unsupported moves fail without mutating the last valid margin",()=>{
  const original=line.ring.flat();
  for(const options of [null,{x:"1"},{x:NaN},{z:Infinity},{radial:1.01},{radius:0},
    {focus:[1]},{focus:[99,99],radius:.5,x:.1},{y:1,focus:line.ring[0],radius:.2}]){
    assert.throws(()=>C.move(line,options));
  }
  assert.equal(C.move(line,{}),line);
  assert.throws(()=>C.move({...line},{x:.1}),/traced/);
  const indices=line.indices.slice();indices[0]+=.0001;
  assert.throws(()=>C.restore(setup.scan,line.center,indices),/indices/);
  assert.deepEqual(line.ring.flat(),original);
});
const prep=process.env.OYUDENT_PREP||process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
for(const tooth of [11,21]){
  const file=path.join(prep,"incisor-"+tooth+".ply");
  test("measured incisor "+tooth+" retains the adjusted rim through native-coordinate export",{
    skip:fs.existsSync(file)?false:"Optional incisor scan unavailable."
  },()=>{
    const raw=I.read(fs.readFileSync(file),"die.ply").mesh,original=raw.vertices.slice();
    const fit=D.orient(raw,{tooth}),p=P.reset(P.create(raw),"crown",fit.axis,fit.tilt);
    p.tooth=tooth;p.options.kind="incisor";
    const traced=C.restore(p.scan,fit.center,fit.indices);
    const moved=C.move(traced,{z:.1});
    assert.ok(moved.motion.changed>N*.8);
    assert.ok(moved.motion.mean[2]>.07);
    const after=checkCase(p,moved);
    checkSurface(C.move(after.trace,{radial:-.04}));
    assert.deepEqual(raw.vertices,original);
  });
}
