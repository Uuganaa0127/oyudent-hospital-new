"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const C=require("./cad-crown"),M=require("./margin"),STL=require("./restoration-export");
require("./restoration-trainer");

const {mesh,center}=C.fixture(),line=C.trace(mesh,center),original=C.generate(line);
const xyz=(v,j)=>Array.from(v.subarray(j*3,j*3+3));
const valid=result=>{
  const bytes=STL.encode(result.mesh);
  assert.equal(bytes.length,84+result.mesh.triangles.length/3*50);
};

test("the teaching quadrant preserves the original preparation and scans in translated work coordinates",()=>{
  assert.deepEqual(line.indices,C.trace(M.fixture(),[0,0]).indices);
  assert.equal(mesh.colors.length,2);
  assert.ok(mesh.moving.includes(1)&&mesh.triangles.length/3<150000);
  const offset=[34,-11,12],site=center.map((x,i)=>x+offset[i]);
  const scan={vertices:mesh.vertices.map((x,i)=>x+offset[i%3]),triangles:mesh.triangles};
  const source=scan.vertices.slice(),trace=C.trace(scan,site),saved=trace.indices.slice();
  const edited=C.edit(trace,[trace.ring[0][0]-.1,site[1],0]);
  assert.deepEqual(trace.indices,saved);
  assert.equal(edited.indices[0],saved[0]-1);
  const crown=C.generate(edited,{kind:"five",angle:35,gap:.11,scale:1.03,detail:.85});
  for(let i=0;i<M.N;i++)assert.deepEqual(xyz(crown.mesh.vertices,i),edited.ring[i].map(Math.fround));
  assert.deepEqual(scan.vertices,source);
  valid(crown);
});

test("manual winding, closed-loop interpolation and saved indices reproject onto measured Z",()=>{
  const points=line.ring.filter((_,i)=>i%16===0).map(([x,y])=>[x,y,900]);
  const a=C.manual(mesh,center,points),b=C.manual(mesh,center,[...points,points[0]].reverse());
  assert.deepEqual(a.ring,b.ring);
  assert.deepEqual(C.restore(mesh,center,a.indices).ring,a.ring);
  assert.ok(a.ring.every((p,i)=>p[2]===line.profiles[i][a.indices[i]]));
  valid(C.generate(a));
  assert.throws(()=>C.manual(mesh,center,points.slice(1)),/six/);
  assert.throws(()=>C.manual(mesh,center,[points[1],points[0],...points.slice(2)]),/order|widely/);
  assert.throws(()=>C.restore(mesh,center,[10]),/indices/);
  assert.throws(()=>C.restore(mesh,center,[18,...line.indices.slice(1)]),/Discontinuous/);
  assert.throws(()=>C.restore(mesh,center,Array(M.N).fill(14)),/shoulder/);
  assert.throws(()=>C.trace(mesh,[900,900]),/centre/);
  assert.throws(()=>C.trace({vertices:mesh.vertices,triangles:[-1,4,5]},center),/mesh/);
});

test("variable axial relief preserves the margin and exterior and tapers toward the rim",()=>{
  const thin=C.generate(line,{gap:0}),thick=C.generate(line,{gap:.15});
  const a=thin.mesh.vertices,b=thick.mesh.vertices;
  assert.deepEqual(a.slice(0,3*M.N),b.slice(0,3*M.N));
  assert.deepEqual(a.slice(3*thin.outerStart),b.slice(3*thin.outerStart));
  assert.ok(Math.abs(b[3*M.N+2]-a[3*M.N+2]-.15*2/27)<1e-6);
  assert.ok(Math.abs(b[3*thin.outerStart-1]-a[3*thin.outerStart-1]-.15)<1e-6);
  for(const options of [{gap:.16},{extra:Infinity},{scale:"1"},{detail:.2},{kind:"x"},{angle:181}])
    assert.throws(()=>C.generate(line,options));
  valid(thick);
});

test("bounded wall and occlusal brushes preserve the complete rim and intaglio through repeated strokes",()=>{
  const old=original.mesh.vertices.slice(),top=Array.from(old.slice(-3));
  const wall=xyz(old,original.outerStart+11*M.N);
  const added=C.apply(original,{mode:"add",center:top});
  assert.ok(added.mesh.vertices.at(-1)>old.at(-1));
  const side=C.apply(added,{mode:"remove",center:wall});
  assert.ok(side.mesh.vertices[3*(original.outerStart+11*M.N)]<wall[0]);
  let next=C.apply(side,{mode:"smooth",center:top});
  assert.ok(next.edit.changed>0);
  for(let i=0;i<6;i++)next=C.apply(next,{mode:"remove",center:top,strength:.6});
  assert.deepEqual(original.mesh.vertices,old);
  assert.deepEqual(next.mesh.vertices.slice(0,3*original.outerStart),old.slice(0,3*original.outerStart));
  assert.ok(old.at(-1)-next.mesh.vertices.at(-1)<=1.5);
  assert.equal(C.apply(next,{mode:"add",center:[100,100,100]}),next);
  assert.throws(()=>C.apply(next,{mode:"add",radius:0,center:top}),/brush/);
  valid(next);
});

test("reopen a model-derived restoration after margin edits and reject altered saved fitting surfaces",()=>{
  const trace=C.edit(line,[line.ring[0][0]-.1,0]);
  const base=C.generate(trace,{weights:CrownPractice.crown}),v=base.mesh.vertices;
  const brush={mode:"add",center:xyz(v,base.outerStart+9*M.N)};
  const sculpt=C.apply(base,brush),final=sculpt.mesh.vertices;
  const plain=C.generate(C.restore(mesh,center,trace.indices));
  assert.ok(base.modelSupport>0);
  assert.notDeepEqual(plain.mesh.vertices,v);
  const restored=C.resume(plain,v,final);
  assert.deepEqual(restored.mesh.vertices,final);
  assert.deepEqual(C.apply(restored,brush).mesh.vertices,C.apply(sculpt,brush).mesh.vertices);
  assert.throws(()=>C.resume(plain,v,final.slice(3)),/vertices/);
  for(const index of [0,M.N*3+5,v.length-1]){
    const bad=final.slice();bad[index]+=5;
    assert.throws(()=>C.resume(plain,v,bad));
    assert.throws(()=>C.resume(plain,bad,final));
  }
  const invalid=final.slice();invalid[invalid.length-1]=NaN;
  assert.throws(()=>C.resume(plain,v,invalid),/vertices/);
  valid(restored);
});

// A localized asymmetric feature gives an independently measurable target.
// Its position must follow the donor's geometry, even with the same crown
// family selected. The crop is remote from the target, in another Z frame.
function donor(angle=0,cusp=1.5){
  const c=Math.cos(angle),s=Math.sin(angle),vertices=[],triangles=[];
  for(let j=0;j<=64;j++)for(let i=0;i<=64;i++){
    const x=(i-32)*10/64,y=(j-32)*8/64,k=vertices.length/3;
    const h=11+.035*x+.06*Math.sin(2*y)+1.55*Math.exp(-((x-cusp)**2+(y-.55)**2)/.26);
    vertices.push(21+c*x-s*y,-14+s*x+c*y,h);
    if(i&&j)triangles.push(k-66,k-65,k,k-66,k,k-1);
  }
  return {vertices,triangles};
}
function peak(result){
  const v=result.mesh.vertices;
  let highest=[0,0,-Infinity];
  for(let i=3*result.outerStart;i<v.length;i+=3)
    if(Math.hypot(v[i],v[i+1])<3&&v[i+2]>highest[2])highest=xyz(v,i/3);
  return highest;
}

test("capture a rotated patch and transfer its measured peak with mirror, rotation, width and offsets",()=>{
  const reference=C.reference(donor());
  const rotated=C.reference(donor(Math.PI/6),[21,-14],10,8,30);
  assert.deepEqual(rotated,reference);
  const generate=options=>C.generate(line,{reference,...options});
  const crown=generate(),old=original.mesh.vertices,now=crown.mesh.vertices;
  assert.ok(crown.referenceSupport>3000);
  assert.deepEqual(generate({blend:0}).mesh.vertices,old);
  assert.deepEqual(old.slice(0,3*(crown.outerStart+24*M.N)),now.slice(0,3*(crown.outerStart+24*M.N)));
  const half=generate({blend:.5}).mesh.vertices;
  for(let i=0;i<old.length;i++){
    if(i%3!==2)assert.equal(now[i],old[i]);
    assert.ok(Math.abs(half[i]-.5*(old[i]+now[i]))<1e-6);
  }
  const [x,y]=peak(crown);
  assert.ok(x>1.3&&x<1.65&&y>.45&&y<.75);
  assert.ok(peak(generate({reference:C.reference(donor(0,-1.5))}))[0]<-1.3);
  assert.ok(Math.abs(peak(generate({mirror:true}))[0]+x)<.1);
  assert.ok(peak(generate({angle:90}))[1]>1.2);
  assert.ok(peak(generate({scale:1.15}))[0]>x+.1);
  const shifted=peak(generate({shiftX:.7,shiftY:-.85}));
  assert.ok(Math.abs(shifted[0]-x-.7)<.12&&Math.abs(shifted[1]-y+.85)<.12);
  valid(crown);
});

test("cropped adjacent anatomy and a standalone crown both transfer and resume after sculpting",()=>{
  const F=require("./cad-file"),Oral=require("./cad-import");
  const donorSTL=STL.encode(C.generate(line,{kind:"premolar"}).mesh);
  const source=Oral.read(donorSTL.buffer,"tooth.stl").mesh;
  const options={mirror:true,blend:.91,shiftX:-.35,angle:-25,scale:1.07};
  for(const reference of [C.reference(source),C.reference(mesh,[10.46,.5,6],10,10,10)]){
    assert.ok(JSON.stringify(reference).length<60000);
    const settings={...options,reference};
    const base=C.generate(line,{...settings,weights:CrownPractice.crown});
    assert.notDeepEqual(base.mesh.vertices,C.generate(line,{...options,weights:CrownPractice.crown}).mesh.vertices);
    const stroke={mode:"add",center:peak(base),radius:1.5,strength:.18};
    const sculpt=C.apply(base,stroke);
    assert.ok(sculpt.edit.changed>0);
    const file=F.encode({scan:mesh,base:base.mesh.vertices,final:sculpt.mesh.vertices,
      meta:{settings,indices:line.indices,center}});
    const saved=F.decode(file),meta=saved.meta,trace=C.restore(saved.scan,meta.center,meta.indices);
    const regenerated=C.generate(trace,meta.settings);
    const reopened=C.resume(regenerated,saved.base,saved.final);
    assert.deepEqual(STL.encode(reopened.mesh),STL.encode(sculpt.mesh));
    assert.deepEqual(C.apply(reopened,stroke).mesh.vertices,C.apply(sculpt,stroke).mesh.vertices);
  }
});

test("invalid reference geometry, missing coverage and forged profile values are rejected",()=>{
  const profile=C.reference(donor());
  assert.throws(()=>C.reference(mesh),/single tooth/);
  assert.throws(()=>C.reference(mesh,[100,100],8,8),/Incomplete/);
  assert.throws(()=>C.reference(mesh,center,12,8,183),/crop angle/);
  assert.throws(()=>C.reference({vertices:donor().vertices,triangles:[0,3,-1]}),/triangle/);
  assert.throws(()=>C.validateReference({...profile,heights:profile.heights.slice(1)}),/reference/);
  assert.throws(()=>C.validateReference({...profile,heights:profile.heights.map(()=>1)}),/relief/);
  assert.throws(()=>C.generate(line,{reference:{...profile,heights:[NaN,...profile.heights.slice(1)]}}),/height/);
  for(const options of [{blend:1.1},{mirror:1},{shiftX:-2},{shiftY:Infinity}])
    assert.throws(()=>C.generate(line,{reference:profile,...options}),/offsets/);
});

test("scanned anterior and posterior examples avoid a projected cliff or groove at the shoulder",t=>{
  const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
  const data=process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
  const scans=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
  const files=[path.join(scans,"upper-jaw.ply.gz"),path.join(scans,"lower-jaw.ply.gz"),
    path.join(data,"incisor-21.ply"),path.join(data,"incisor-21-margin.json")];
  if(!files.every(file=>fs.existsSync(file)))return t.skip("Optional public teaching scans not installed.");
  const S=require("./cad-samples"),I=require("./cad-incisor");
  const [up,down,die,curve]=files.map(file=>fs.readFileSync(file));
  S.install(zlib.gunzipSync(up),zlib.gunzipSync(down),die,JSON.parse(curve.toString("utf8")));
  const incisor=I.create(S.incisor,S.incisorLine,S.profiles.get(21).reference);
  for(const p of [incisor,S.posterior()]){
    const {outerStart,mesh}=p.result,v=mesh.vertices,first=outerStart+23*M.N;
    const plain=C.generate(p.trace,{...p.options,reference:null});
    assert.deepEqual(v.slice(0,3*outerStart),plain.mesh.vertices.slice(0,3*outerStart));
    // On this particular pair, a missing strip on the incisor formerly
    // produced a >0.7 mm jump between adjacent radial samples, while the
    // posterior table dipped into a trough along its outermost rings.
    for(let ray=0;ray<M.N;ray++)for(let row=0;row<47;row++){
      const i=3*(first+ray+row*M.N)+2,dz=v[i+3*M.N]-v[i];
      if(p===incisor)assert.ok(Math.abs(dz)<.4,"incisal step");
      if(row<10)assert.ok(dz>-.05,"peripheral groove");
    }
    valid(p.result);
  }
});
