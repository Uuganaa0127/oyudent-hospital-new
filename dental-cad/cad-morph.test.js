"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const P=require("./cad-project"),C=require("./cad-crown"),M=require("./cad-morph"),V=require("./cad-view");
const coords=p=>p.result.mesh.vertices;
const at=(p,i)=>Array.from(coords(p).slice(3*i,3*i+3));
const top=p=>Array.from(coords(p).slice(-3));
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,actual+" vs "+expected);
const source=P.demo("crown");
const reference=C.reference(source.scan,[10.46,.5,6],10,10,10);
const copied=P.generate({...source,options:{...source.options,donor:"scan",reference,mirror:true,blend:1,contour:.8}});
function intact(p,q){
  assert.strictEqual(q.base,p.base);
  assert.strictEqual(q.trace,p.trace);
  assert.deepEqual(q.result.mesh.triangles,p.result.mesh.triangles);
  assert.deepEqual(coords(q).slice(0,p.result.outerStart*3),coords(p).slice(0,p.result.outerStart*3));
}
function reopen(p){
  const q=P.load(P.save(p));
  assert.deepEqual(coords(q),coords(p));
  assert.deepEqual(q.base,p.base);
  return q;
}

test("camera drag maps screen movement to case millimetres",()=>{
  const front=M.drag(32,-20,80,0,0);
  close(front[0],.4);close(front[1],0);close(front[2],.25);
  const side=M.drag(32,-20,80,Math.PI/2,Math.PI/2);
  close(side[0],-.25);close(side[1],.4);close(side[2],0);
  assert.throws(()=>M.drag(1,0,0,0,0));
});

test("grab translates copied relief laterally with the actual sampled height, while preserving the original donor and fit",()=>{
  const p=copied,center=top(p),before=P.save(p),delta=[.32,.12,0];
  const probe=V.hit(p.result.mesh,[center[0]-delta[0],center[1]-delta[1],0],V.basis(0,Math.PI/2));
  const q=M.apply(p,{mode:"grab",center,radius:1.5,delta});
  close(top(q)[2],probe[2]);
  assert.ok(Math.abs(top(q)[2]-center[2])>.1);
  intact(p,q);assert.equal(q.options.reference,p.options.reference);
  assert.deepEqual(P.save(p),before);
  const r=reopen(q);
  assert.ok(P.exportSTL(r).length>84);
  const painted=P.sculpt(r,{mode:"smooth",center:top(r),radius:1.7,strength:.07});
  assert.notStrictEqual(painted,r);
  reopen(painted);
});

test("radial crown grab and restoration protect the cervical boundary and fitting vertices",()=>{
  const p=copied,j=p.result.outerStart+13*p.result.rimCount,center=at(p,j);
  const q=M.apply(p,{mode:"grab",center,radius:1.3,delta:[.15,0,0]});
  close(at(q,j)[0],center[0]+.15);
  close(at(q,j)[1],center[1]);close(at(q,j)[2],center[2]);
  const r=M.apply(q,{mode:"restore",center:at(q,j),radius:1.5,strength:.3});
  close(at(r,j)[0],center[0]);
  intact(p,q);intact(p,r);
  assert.strictEqual(M.apply(p,{mode:"cusp",center:at(p,0)}),p);
  assert.strictEqual(M.apply(p,{mode:"groove",center:at(p,p.result.outerStart-1)}),p);
});

test("cusp, groove, sharpen, flatten and local restoration produce distinct reversible changes",()=>{
  const p=source,center=top(p),base={radius:2,strength:.21,center};
  const lift=M.apply(p,{...base,mode:"cusp"});
  const cut=M.apply(p,{...base,mode:"groove"});
  close(top(lift)[2],center[2]+.21);
  close(top(cut)[2],center[2]-.21);
  const erase=M.apply(lift,{mode:"restore",center:top(lift),radius:3,strength:.35});
  close(top(erase)[2],center[2]);
  const flat=M.apply(lift,{mode:"flatten",center:top(lift),radius:1.4,strength:.3});
  const sharp=M.apply(lift,{mode:"sharpen",center:top(lift),radius:1.4,strength:.3});
  assert.notDeepEqual(coords(flat),coords(lift));
  assert.notDeepEqual(coords(sharp),coords(lift));
  assert.notDeepEqual(coords(flat),coords(sharp));
  for(const q of [lift,cut,erase,flat,sharp])intact(p,q);
  reopen(sharp);
  const mass=falloff=>{
    const q=M.apply(p,{...base,mode:"cusp",falloff});
    return coords(q).reduce((total,v,i)=>total+Math.abs(v-p.base[i]),0);
  };
  const soft=mass("soft");
  assert.ok(mass("firm")>soft&&soft>mass("sharp"));
});

for(const kind of ["bridge","rpd","veneer"]){
  test(kind+" morph locks the picked unit, fitting surface and non-anatomical parts",()=>{
    const initial=P.demo(kind);
    const p=kind==="bridge"?P.generate({...initial,options:{...initial.options,
      pontics:{1:{form:"ovate",clearance:.2}},
      donors:{1:{name:"Copied tooth",fdi:16,mirror:true,reference}}
    }}):initial;
    const {anatomy:a,mesh}=p.result;
    const unit=kind==="veneer"?null:1;
    const i=a.weight.findIndex((w,j)=>w>.9&&(!a.unit||a.unit[j]===unit));
    assert.ok(i>=0);
    const center=at(p,2*i+1),stroke={mode:"grab",radius:9,delta:[.4,.13,.1],center};
    if(a.unit)assert.strictEqual(M.apply(p,{...stroke,unit:0}),p);
    const q=M.apply(p,stroke);
    assert.notStrictEqual(q,p);
    assert.equal(q.result.edit.unit,unit);
    assert.ok(q.result.edit.changed>10);
    assert.deepEqual(q.result.mesh.moving,mesh.moving);
    const axis=kind==="veneer"?1:2;
    for(let k=0;k<p.base.length;k++){
      if(coords(q)[k]===p.base[k])continue;
      const j=Math.floor(k/6);
      assert.equal(k%6,3+axis);
      assert.ok(a.weight[j]>0);
      assert.equal(mesh.moving[2*j+1],0);
      if(a.unit)assert.equal(a.unit[j],unit);
    }
    const r=M.apply(q,{mode:"cusp",center:at(q,2*i+1),unit});
    const g=M.apply(r,{mode:"restore",center:at(r,2*i+1),unit});
    assert.ok(g.result.edit.changed);
    const restored=reopen(g);
    if(kind==="bridge"){
      assert.equal(restored.options.pontics[1].form,"ovate");
      assert.equal(restored.options.donors[1].mirror,true);
      assert.ok(P.exportSTL(restored).length>84);
    }
  });
}
test("excessive or invalid input cannot move a protected region or exceed cumulative limits",()=>{
  const p=source,s={mode:"grab",center:top(p),delta:[0,0,40],radius:3};
  let q=p;
  for(let i=0;i<5;i++)q=M.apply(q,{...s,center:top(q)});
  assert.ok(top(q)[2]-top(p)[2]<=1.50001);
  intact(p,q);reopen(q);
  assert.strictEqual(M.apply(p,{...s,delta:[0,0,0]}),p);
  assert.strictEqual(M.apply(p,{...s,center:[40,30,20]}),p);
  for(const patch of [{radius:.1},{center:null},{unit:2},{strength:Infinity},{delta:[NaN,0,0]},
    {falloff:"xyz"},{mode:"bogus"},{delta:null}])assert.throws(()=>M.apply(p,{...s,...patch}));
  assert.throws(()=>M.apply({...p,result:null},s));
});
