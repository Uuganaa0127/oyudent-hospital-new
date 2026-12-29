"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const G=require("./cad-splint"),T=require("./cad-splint-tools"),STL=require("./restoration-export");
const A=require("./cad-analysis"),I=require("./cad-import"),O=require("./cad-outline");
const border=[[-8,-8],[8,-8],[8,8],[-8,8]];
function plane(z,slope=0,x0=-20,x1=20){
  return {vertices:[x0,-20,z+slope*x0,x1,-20,z+slope*x1,x1,20,z+slope*x1,x0,20,z+slope*x0],
    triangles:[0,1,2,0,2,3]};
}
const base=(slope=0)=>G.generate(plane(0,slope),border,{thickness:2,gap:0,edgeRound:0,flatness:0,smooth:0,pitch:.5});
const close=(a,b,tol=1e-5)=>assert(Math.abs(a-b)<=tol,a+" vs "+b);
function protectedPairs(a,b){
  const v=a.mesh.vertices,w=b.mesh.vertices;
  assert.equal(v.length,w.length);assert.deepEqual(a.mesh.triangles,b.mesh.triangles);
  for(let k=0;k<v.length;k++){
    if(k%6!==5||a.edge[Math.floor(k/6)])assert.equal(w[k],v[k]);
    else assert(w[k]>w[k-3]);
  }
  assert(b.mesh.normals.every(Number.isFinite));
  assert(STL.encode(b.mesh).length===84+b.mesh.triangles.length/3*50);
}
function closest(r,x,y){
  const {vertices:v}=r.mesh;
  let best=Infinity,at;
  for(let i=0;i<v.length;i+=6){
    const d=(x-v[i])**2+(y-v[i+1])**2;
    if(d<best){best=d;at=i}
  }
  return Array.from(v.slice(at+3,at+6));
}
test("bite uses the lowest projected opposing face, excludes fitting samples and reports absent coverage",()=>{
  const r=base(),near=plane(1.25,0,-20,0),far=plane(8,0,-20,0);
  const map=T.bite(r,{vertices:near.vertices.concat(far.vertices),triangles:near.triangles.concat(far.triangles.map(i=>i+4))});
  assert.equal(map.mode,"gap");assert(map.coverage>.45&&map.coverage<.55);
  close(map.min,-.75);close(map.max,-.75);
  assert(map.values.every((v,i)=>i%2||Number.isNaN(v)));
  close(T.sample(r,map,[-3,0,2]),-.75);assert(Number.isNaN(T.sample(r,map,[3,0,2])));
  const report=T.preflight(r,near);
  assert.equal(report.overlap,map.count);assert.equal(report.belowGap,map.count);
  assert.equal(report.warnings.length,2);
  const none=T.preflight(r,plane(1,0,30,40));
  assert.equal(none.bite.count,0);assert(Number.isNaN(none.bite.min));assert.match(none.warnings[0],/overlap/);
  assert.equal(T.preflight(r).bite,null);
});
test("nearest wall uses fitting triangles across oblique surfaces and includes rim samples",()=>{
  const r=base(.65),near=T.wall(r),axial=T.wall(r,"vertical");
  assert.equal(near.mode,"wall");assert.equal(near.count,r.edge.length);assert.equal(near.coverage,1);
  assert.deepEqual(near.values,A.thickness(r).values);
  assert(axial.min>=2-1e-5);assert(axial.max>=axial.min);
  const pt=closest(r,.2,0);
  close(T.sample(r,near,pt),T.sample(r,axial,pt)/Math.hypot(1,.65));
  assert(T.sample(r,near,pt)<T.sample(r,axial,pt));
  const summary=T.preflight(r,null,{minWall:2.5});
  assert.equal(summary.thin,r.edge.length);assert.equal(summary.thinRim,r.edge.reduce((s,v)=>s+v,0));
});
test("adapt reduces only sampled outer vertices, respects pass limits, floor, unmeasured zones and fixed rim",()=>{
  const r=base(),original=r.mesh.vertices.slice();
  const first=T.adapt(r,plane(.5,0,-20,0),{gap:.1,limit:.25,minWall:1.2});
  assert(first.changed>0);assert(first.capped>0);assert(first.limited>0);close(first.maxChange,.25);
  const v=first.result.mesh.vertices;
  for(let k=0;k<v.length;k+=6)if(v[k]>0)assert.equal(v[k+5],original[k+5]);
  const second=T.adapt(first.result,plane(.5),{gap:.2,limit:2,minWall:1.25});
  close(T.wall(second.result).min,1.25);
  assert.equal(T.adapt(second.result,plane(0),{gap:.1,limit:1,minWall:1.25}).changed,0);
  assert.deepEqual(original,r.mesh.vertices);
  assert.equal(T.adapt(r,plane(21)).result,r);
  assert.equal(T.adapt(r,plane(.1),{limit:0}).result,r);
  protectedPairs(r,second.result);
});
test("oblique wall remains above floor even when the vertical budget alone would allow deeper cuts",()=>{
  const r=base(.65),m=T.wall(r);
  assert(m.min>1.5);
  const a=T.adapt(r,plane(-20),{gap:.2,limit:2,minWall:1.5});
  assert(a.changed>0);assert(T.wall(a.result).min>=1.5-1e-5);
  const b=T.brush(r,{mode:"remove",strength:1,center:closest(r,0,0),minWall:1.5});
  assert(b.changed>0);assert(b.limited>0);assert(T.wall(b.result).min>=1.5-1e-5);
  protectedPairs(r,b.result);
});
test("inner and outer hit tests distinguish barycentric triangle hits and reject all sidewall hits",()=>{
  const r=base(.65),t=r.mesh.triangles,v=r.mesh.vertices;
  for(let i=0;i<t.length;i+=21){
    const xyz=Array.from({length:3},(_,axis)=>(v[t[i]*3+axis]+v[t[i+1]*3+axis]+v[t[i+2]*3+axis])/3);
    assert.equal(T.exterior(r,xyz),!!(t[i]&t[i+1]&t[i+2]&1));
    assert.equal(T.interior(r,xyz),!((t[i]|t[i+1]|t[i+2])&1));
  }
  assert.equal(T.exterior(r,[10,0,2]),false);assert.equal(T.exterior(r,null),false);
  assert.equal(T.interior(r,[10,0,0]),false);assert.equal(T.interior(r,null),false);
});
test("fit, relief and block-out lift sample the nearest fitting vertex on a tilted surface",()=>{
  const r=base(.65),v=r.mesh.vertices,values=Float32Array.from({length:v.length/3},(_,i)=>i);
  const j=r.edge.findIndex((e,i)=>!e&&Math.abs(v[i*6])<1&&Math.abs(v[i*6+1])<1);
  const center=Array.from(v.slice(j*6,j*6+3));
  for(const mode of ["fit","lift","relief"])assert.equal(T.sample(r,{mode,values},center),2*j+1);
  assert.notEqual(T.sample(r,{mode:"wall",values},center),2*j+1);
});
test("sculpt tools change height locally, preserve generated base and undo a patch with restore",()=>{
  const r=base(),center=closest(r,0,0);
  const add=T.brush(r,{mode:"add",center,radius:3,strength:.6});
  close(add.maxChange,.6);
  const top=closest(add.result,0,0);
  const restored=T.brush(add.result,{mode:"restore",center:top,strength:1,radius:3});
  close(closest(restored.result,0,0)[2],2,1e-5);
  const smooth=T.brush(add.result,{mode:"smooth",center:top,radius:2});
  assert(closest(smooth.result,0,0)[2]<top[2]);assert(smooth.changed>0);
  const level=T.brush(add.result,{mode:"flatten",center:top,radius:3,strength:1});
  assert(level.changed>0);assert(closest(level.result,1,0)[2]>closest(add.result,1,0)[2]);
  const cut=T.brush(r,{mode:"remove",center,strength:.9,radius:12,minWall:1.7});
  assert(cut.limited>0);close(cut.maxChange,.3);
  assert.equal(T.brush(r,{mode:"restore",center}).result,r);
  protectedPairs(r,cut.result);protectedPairs(r,smooth.result);protectedPairs(r,level.result);
});
test("pressure and brush falloff shape the footprint while a groove stays narrower than a removal",()=>{
  const r=base(),center=closest(r,0,0);
  const brush={mode:"remove",radius:2,center,strength:.8,pressure:.5};
  const cut=props=>T.brush(r,{...brush,...props});
  const depth=(edit,dx)=>2-closest(edit.result,center[0]+dx,center[1])[2];
  const soft=cut({}),firm=cut({falloff:"firm"}),fine=cut({falloff:"fine"}),groove=cut({mode:"groove"});
  for(const edit of [soft,firm,fine,groove]){
    close(depth(edit,0),.4);close(edit.maxChange,.4);close(depth(edit,2),0);
    protectedPairs(r,edit.result);
  }
  close(depth(soft,1),.2);close(depth(firm,1),.3);close(depth(fine,1),.1);
  close(depth(groove,1),.1);
  assert(depth(groove,.5)<depth(soft,.5));
  assert.equal(cut({pressure:0}).result,r);
  const slope=base(.65);
  const bounded=T.brush(slope,{...brush,mode:"groove",center:closest(slope,0,0),minWall:1.5,pressure:1});
  assert(bounded.limited>0&&bounded.changed>0);
  assert(T.wall(bounded.result).min>=1.5-1e-5);
  protectedPairs(slope,bounded.result);
});
test("polish only lowers high samples and fill only raises low samples, without crossing their neighbors",()=>{
  const r=base(),high=closest(r,-1,0),low=closest(r,1,0);
  const bump=T.brush(r,{mode:"add",center:high,radius:.25,strength:.6}).result;
  const patch=T.brush(bump,{mode:"remove",center:low,radius:.25,strength:.6}).result;
  for(const mode of ["polish","fill"]){
    const options={mode,center:closest(patch,0,0),radius:4,strength:.25};
    assert.equal(T.brush(r,options).result,r);
    const edit=T.brush(patch,options);
    assert(edit.changed>0&&edit.maxChange<=.25);
    const a=patch.mesh.vertices,b=edit.result.mesh.vertices;
    for(let j=5;j<a.length;j+=6)assert(mode==="polish"?b[j]<=a[j]:b[j]>=a[j]);
    const h=closest(edit.result,-1,0)[2],l=closest(edit.result,1,0)[2];
    if(mode==="polish"){assert(h<2.6-1e-5&&h>=2);close(l,1.4)}
    else{assert(l>1.4+1e-5&&l<=2);close(h,2.6)}
    protectedPairs(patch,edit.result);
  }
});
test("polish and fill leave a planar slope untouched, including close to irregular border cuts",()=>{
  const r=base(),v=r.mesh.vertices.slice();
  for(let i=0;i<v.length;i+=6){
    v[i+2]=.25*v[i]-.1*v[i+1];
    v[i+5]=v[i+2]+2;
  }
  const plane={...r,mesh:{...r.mesh,vertices:v}};
  for(const mode of ["polish","fill"])
    assert.equal(T.brush(plane,{mode,center:closest(plane,0,0),radius:12}).changed,0);
});
test("paint protection is reversible, immutable and respected by sculpt, placement and occlusal reduction",()=>{
  const r=base(),center=closest(r,0,0),options={mode:"protect",center,radius:1};
  const lock=T.paintMask(r,options),{mask}=lock;
  assert(lock.count>1);assert.equal(lock.changed,lock.count);
  assert.equal(mask.length,r.edge.length);
  const again=T.paintMask(r,{...options,mask});
  assert.equal(again.changed,0);assert.equal(again.mask,mask);
  const unlocked=T.paintMask(r,{...options,mode:"unprotect",radius:.25,mask});
  assert.equal(unlocked.changed,1);assert.equal(unlocked.count,lock.count-1);
  assert.equal(mask.reduce((n,x)=>n+x,0),lock.count);
  const expanded=T.paintMask(r,{...options,radius:12,mask});
  assert(expanded.mask.every((flag,j)=>flag===1-r.edge[j]));
  const bite=plane(1),map={...T.bite(r,bite),source:r.mesh,route:true};
  const edits=[
    T.brush(r,{mode:"add",center,mask}),T.brush(r,{mode:"groove",center,mask}),
    T.feature(r,{mode:"pad",center,mask}),T.feature(r,{mode:"ramp",center,mask}),
    T.adapt(r,bite,{mask}),T.reducePath(r,map,{mask})
  ];
  for(const edit of edits){
    assert(edit.changed>0);assert.equal(edit.masked,lock.count);
    for(let j=0;j<mask.length;j++)if(mask[j])assert.equal(edit.result.mesh.vertices[j*6+5],2);
    protectedPairs(r,edit.result);
  }
  const all=T.brush(r,{mode:"remove",center,mask:expanded.mask});
  assert.equal(all.result,r);assert(all.masked>0);
  const saved={...r,mask};
  for(const edit of [T.brush(saved,{mode:"groove",center}),T.feature(saved,{mode:"pad",center}),
    T.adapt(saved,bite),T.reducePath(saved,map)]){
    assert.equal(edit.masked,lock.count);assert.equal(edit.result.mask,mask);
  }
  assert.equal(T.paintMask(saved,{...options,mode:"unprotect"}).count,0);
  const tall=T.brush(r,{mode:"add",center,strength:.5}).result;
  const restore=T.brush(tall,{mode:"restore",center:closest(tall,0,0),mask,radius:.75});
  assert.equal(restore.result,tall);assert(restore.masked>0);
});
test("rotatable ramp and contact pad preserve the fitting surface and round-trip after sculpting",()=>{
  const r=base(),center=[0,0,2];
  const pad=T.feature(r,{mode:"pad",center,width:8,depth:6,height:1.1});
  assert(pad.changed>0);close(closest(pad.result,1,1)[2],3.1);close(closest(pad.result,7,0)[2],2);
  const ramp=T.feature(r,{mode:"ramp",center,width:8,depth:6,height:1.5});
  assert(closest(ramp.result,0,1)[2]>closest(ramp.result,0,-1)[2]);
  const rotated=T.feature(r,{mode:"ramp",center,angle:90,height:1.5});
  assert(closest(rotated.result,-1,0)[2]>closest(rotated.result,1,0)[2]);
  const corners=T.footprint(center,{width:8,depth:6,angle:90});
  assert.equal(corners.length,4);close(corners[0][0],3);close(corners[0][1],-4);
  const b=T.brush(rotated.result,{mode:"smooth",center:closest(rotated.result,0,1)});
  const re=T.resume(r,b.result.mesh.vertices);
  assert.deepEqual(STL.encode(re.mesh),STL.encode(b.result.mesh));protectedPairs(r,re);
});
test("malformed settings and altered fit, rim or coordinates are rejected",()=>{
  const r=base(),v=r.mesh.vertices,edge=r.edge.findIndex(x=>x===1),j=r.edge.findIndex(x=>!x)*6;
  for(const index of [0,1,2,3,4,6*edge+5]){
    const bad=v.slice();bad[index]+=.01;
    assert.throws(()=>T.resume(r,bad));
  }
  for(const z of [1e5,Infinity,NaN,v[j+2]]){
    const bad=v.slice();bad[j+5]=z;
    assert.throws(()=>T.resume(r,bad));
  }
  assert.throws(()=>T.resume(r,v.slice(6)));assert.throws(()=>T.bite(r,null));
  assert.throws(()=>T.wall(r,"unknown"));assert.throws(()=>T.preflight(r,null,{gap:-1}));
  assert.throws(()=>T.adapt(r,plane(0),{minWall:0}));
  assert.throws(()=>T.feature(r,{mode:"pad",center:[1,2,3],height:20}));
  assert.throws(()=>T.brush(r,{mode:"flatten",center:[NaN,0,0]}));
  const center=closest(r,0,0),brush={mode:"polish",center};
  for(const pressure of [NaN,-1,1.1])assert.throws(()=>T.brush(r,{...brush,pressure}),/pressure/);
  assert.throws(()=>T.brush(r,{...brush,falloff:"unknown"}),/falloff/);
  assert.throws(()=>T.paintMask(r,{mode:"protect",center,radius:15}),/radius/);
  assert.throws(()=>T.paintMask(r,{mode:"add",center}),/protect/);
  for(const mask of [new Uint8Array(2),new Uint8Array(r.edge.length).fill(2),{}]){
    assert.throws(()=>T.paintMask(r,{mode:"protect",center,mask}),/mask/);
    assert.throws(()=>T.brush(r,{...brush,mask}),/mask/);
    assert.throws(()=>T.feature(r,{mode:"pad",center,mask}),/mask/);
    assert.throws(()=>T.adapt(r,plane(0),{mask}),/mask/);
  }
  assert.throws(()=>T.footprint([0,0,0],{width:0}));
});
for(const side of ["upper","lower"]){
  const file=path.join(process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example",side+"-jaw.ply.gz");
  test(side+" study arch preserves fitting surface, edited relief and STL after reload",
    {skip:!fs.existsSync(file)&&"Install optional DenCT scans."},()=>{
      const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),side+".ply").mesh;
      const mesh=side==="upper"?I.orient(raw,"-Z"):raw;
      const r=G.generate(mesh,O.suggest(mesh)),v=r.mesh.vertices;
      let k=r.edge.findIndex(n=>!n)*6;
      for(let i=0;i<v.length;i+=6)if(!r.edge[i/6]&&v[i+5]>v[k+5])k=i;
      const center=Array.from(v.slice(k+3,k+6));
      assert(T.exterior(r,center));
      const raised=T.feature(r,{mode:"ramp",center,height:1.5});
      assert(raised.changed>0);
      const b=T.brush(raised.result,{mode:"smooth",center,radius:3.5,strength:.2,minWall:.8});
      assert(b.changed>0);
      const q=T.resume(r,b.result.mesh.vertices);
      const m=T.preflight(q);
      assert.equal(m.wall.coverage,1);assert(m.wall.min>0&&m.wall.min<=m.vertical.min+1e-5);
      assert.deepEqual(q.mesh.vertices,b.result.mesh.vertices);protectedPairs(r,q);
    });
}

test("soft brush and pad transitions reduce steps near a fixed rim without damping the middle",()=>{
  const r=base(),near=closest(r,7.5,0),center=closest(r,0,0);
  const settings={mode:"add",center:near,radius:2,strength:.6,outline:border};
  const hard=T.brush(r,settings),soft=T.brush(r,{...settings,taper:2});
  assert(soft.changed>0&&soft.maxChange<hard.maxChange);
  const middle=T.brush(r,{...settings,center,taper:2});
  close(middle.maxChange,.6);protectedPairs(r,soft.result);
  const pad=T.feature(r,{mode:"pad",center:near,height:1,width:2,depth:2,outline:border,taper:2});
  assert(pad.changed>0&&pad.maxChange<1);protectedPairs(r,pad.result);
  assert.throws(()=>T.brush(r,{...settings,taper:30}),/blending/);
});
