"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const Edit=require("./restoration-edits"),Studio=require("./restoration-studio");
const Shapes=require("./restoration-shapes"),STL=require("./restoration-export");
require("./restoration-trainer");

const arch=Shapes.fixture();
const generated=(kind,face=1)=>Studio.generate(arch,{kind,face,thickness:kind==="veneer"?.6:1},null,true);
const point=(result,k)=>result.mesh.vertices.slice(k*6+3,k*6+6);
function middle({anatomy:a},unit){
  let best=Infinity,k=-1;
  for(let i=0;i<a.u.length;i++){
    if((a.unit?.[i]??0)!==unit||a.weight[i]<.9)continue;
    const r=a.u[i]**2+a.v[i]**2;
    if(r<best){best=r;k=i}
  }
  assert.ok(k>=0);
  return k;
}
function checkEdit(original,result,unit=null){
  const {mesh,anatomy,kind}=original,axis=kind==="veneer"?1:2;
  const a=mesh.vertices,b=result.mesh.vertices;
  assert.equal(result.ai,original.ai);
  assert.equal(result.toWorking,original.toWorking);
  assert.deepEqual(mesh.triangles,result.mesh.triangles);
  assert.deepEqual(mesh.moving,result.mesh.moving);
  assert.deepEqual(mesh.colors,result.mesh.colors);
  assert.notDeepEqual(mesh.normals,result.mesh.normals);
  assert.ok(result.mesh.normals.every(Number.isFinite));
  let changed=0;
  for(let i=0;i<a.length;i+=6){
    const k=i/6,j=i+3+axis;
    for(let p=i;p<i+6;p++)if(p!==j)assert.equal(a[p],b[p]);
    if(!anatomy.weight[k]||(unit!==null&&unit!==(anatomy.unit?.[k]??0)))assert.equal(a[j],b[j]);
    if(a[j]===b[j])continue;
    const ratio=(b[j]-b[j-3])/(a[j]-a[j-3]);
    assert.ok(ratio>=.4999&&ratio<=1.5001);
    changed++;
  }
  assert.ok(changed>0);
}

for(const kind of ["veneer","bridge","rpd"]){
  test(kind+" sculpt tools are local, preserve inner geometry and respect tooth selection",()=>{
    const base=generated(kind),snapshot=base.mesh.vertices.slice();
    const unit=kind==="veneer"?0:1,k=middle(base,unit),center=point(base,k);
    const axis=kind==="veneer"?1:2;
    for(const [mode,strength] of [["add",.15],["remove",.15],["height",.2],["height",-.2],["smooth",.25]]){
      const next=Edit.apply(base,{mode,unit,center,radius:2,strength});
      checkEdit(base,next,unit);
      assert.equal(mode,next.edit.mode);
      assert.ok(next.edit.changed>1);
      assert.ok(next.edit.maxChange<=Math.abs(strength)+1e-5);
      if(mode!=="smooth"){
        const displacement=point(next,k)[axis]-center[axis];
        assert.equal(Math.sign(displacement),mode==="remove"?-1:Math.sign(strength));
      }
      if(mode!=="height"){
        for(let i=0;i<snapshot.length;i+=6){
          const j=3+i;
          const r=Math.hypot(snapshot[j]-center[0],snapshot[j+1]-center[1],snapshot[j+2]-center[2]);
          if(r>=2)assert.equal(next.mesh.vertices[j+axis],snapshot[j+axis]);
        }
      }
    }
    assert.deepEqual(snapshot,base.mesh.vertices);
    let lowered=base;
    for(let i=0;i<6;i++)lowered=Edit.apply(lowered,{mode:"height",strength:-1.5});
    checkEdit(base,lowered);
    assert.equal(Edit.apply(lowered,{mode:"height",strength:-1.5}),lowered);
    assert.doesNotThrow(()=>STL.encode(lowered.mesh));
  });
}

test("reversed veneer edits follow its facial direction and smoothing reduces a small bump",()=>{
  const base=generated("veneer",-1),k=middle(base,0),center=point(base,k);
  const peak=Edit.apply(base,{mode:"add",center,radius:.3,strength:.15});
  assert.ok(point(peak,k)[1]<center[1]-.1);
  const next=Edit.apply(peak,{mode:"smooth",center:point(peak,k),radius:1,strength:.25});
  assert.ok(point(next,k)[1]>point(peak,k)[1]);
  checkEdit(base,next);
});

test("rejects unsupported edits and skips misses without creating undo states",()=>{
  const base=generated("veneer"),center=point(base,middle(base,0));
  assert.equal(Edit.apply(base,{mode:"remove",center:[999,999,999]}),base);
  assert.equal(Edit.apply(base,{mode:"height",strength:0}),base);
  for(const bad of [{unit:-1},{unit:1},{unit:.3},{mode:"move"},{strength:Infinity},
    {strength:-.1},{center:[0,0,NaN]},{radius:0},{radius:1e8}])
    assert.throws(()=>Edit.apply(base,{mode:"add",center,...bad}));
  assert.throws(()=>Edit.apply(null,{mode:"height"}));
  const mesh={...base.mesh,vertices:base.mesh.vertices.slice()};
  mesh.vertices[0]=Infinity;
  assert.throws(()=>Edit.apply({...base,mesh},{mode:"height"}),/Invalid/);
  const bad={...base.mesh,triangles:base.mesh.triangles.slice()};
  bad.triangles[2]=99999999;
  assert.throws(()=>Edit.apply({...base,mesh:bad},{mode:"height"}),/triangle/);
});

test("DenCT edited surfaces export at the edited vertex in original STL coordinates",
  {skip:!fs.existsSync(__dirname+"/paired-data.js")},async()=>{
    Object.assign(globalThis,{Surface:require("./surface"),PairedArch:require("./paired-arch"),
      ToothAI:require("./tooth-ai"),dentalGeometry:require("./dental").dentalGeometry,
      fflate:require("./vendor/fflate/umd/index.js"),AnatomyAI:{assemble:async()=>({})}});
    require("./paired-data");
    const pair=await require("./paired-case").prepare(OyudentExample,()=>true,()=>{}),{scan}=pair;
    const plane=require("./tooth").frame(scan,dentalGeometry(scan,[0,1,2],[1,1,1]),48.375);
    for(const [kind,side] of [["veneer","upper"],["veneer","lower"],["bridge","lower"],["rpd","lower"]]){
      const arch=pair[side],axis=side==="upper"?"-Z":"+Z";
      const convert=p=>plane.local(arch.registration(p));
      const input=Studio.orient(arch,axis,convert);
      const options={kind,...Shapes.denctSite(arch,convert,kind),thickness:kind==="veneer"?.6:1};
      const base=Studio.generate(input,options,null,true);
      base.toWorking=Studio.workingFrame(axis,convert);
      const unit=kind==="veneer"?0:1,k=middle(base,unit);
      let next=base;
      for(const mode of ["remove","smooth","height","add"]){
        next=Edit.apply(next,{mode,center:point(next,k),unit,strength:.1});
        assert.equal(next.edit.mode,mode);
      }
      checkEdit(base,next,unit);
      assert.notDeepEqual(point(base,k),point(next,k));
      const bytes=STL.encode(next.mesh,STL.inverse(next.toWorking)),stl=new DataView(bytes.buffer);
      const index=next.mesh.triangles.indexOf(2*k+1);
      // Reversing the upper bite axis can reverse STL triangle winding.
      const offset=84+50*Math.floor(index/3)+12,expected=point(next,k);
      assert.ok([0,12,24].some(vertex=>{
        const native=[0,4,8].map(d=>stl.getFloat32(offset+vertex+d,true));
        return next.toWorking(native).every((p,d)=>Math.abs(p-expected[d])<1e-4);
      }));
    }
  });
