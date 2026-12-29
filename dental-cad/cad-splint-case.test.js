"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const P=require("./cad-splint-case"),F=require("./cad-file"),T=require("./cad-splint-tools");
const S=require("./surface"),I=require("./cad-import");
const line=[[-10,10,0],[-10,-10,0],[10,-10,0],[10,10,0],[5,10,0],[5,-5,0],[-5,-5,0],[-5,10,0]];
function plane(z=0,r=20){
  return S.fromTriangles([-r,-r,z,r,-r,z,r,r,z,-r,r,z],[0,1,2,0,2,3],[200,200,200]);
}
function draft(extra={}){
  return P.contour(P.create(plane(),{arch:"lower",title:"Anonymous study",options:{thickness:2,pitch:.6,gap:0,edgeRound:0},...extra}),line);
}
test("unfinished cases preserve the raw scans, insertion and optional border without exporting a shell",()=>{
  const d=draft({axis:"-Z",tilt:[7,-4],other:plane(-3),checks:{opening:1.5},demo:true});
  for(const p of [P.contour(d,[]),d]){
    const bytes=P.save(p,"Example study"),q=P.load(bytes);
    assert.equal(F.decode(bytes).meta.studyCredits,"Example study");
    for(const key of ["title","demo","arch","axis","tilt","outline","options","checks"])assert.deepEqual(q[key],p[key]);
    for(const key of ["raw","scan","other","opposing"])assert.deepEqual(q[key].vertices,p[key].vertices);
    assert.equal(q.base,null);assert.equal(q.result,null);assert.equal(q.edited,false);
    assert.throws(()=>P.stl(q),/Build/);assert.throws(()=>P.check(q),/Build/);
  }
  assert.equal(F.decode(P.save(draft(),"Unrelated credits")).meta.studyCredits,undefined);
});

test("opening and jaw replacement affect contact estimates without moving either source or changing the design",()=>{
  const p=P.build(draft({other:plane(1.85),checks:{opening:.25,target:.15}}));
  const raw=p.other.vertices.slice(),stl=P.stl(p);
  const check=P.check(p),report=P.report(p,check,{valid:true});
  assert(Math.abs(check.bite.min-.1)<1e-5);assert.equal(check.overlap,0);
  assert.equal(check.belowGap,check.bite.count);
  assert.equal(report.inspection.belowTarget,check.belowGap);
  assert.equal(report.inspection.wall.minimum,2);assert.equal(report.inspection.bite.coverage,1);
  assert.equal(report.triangles,(stl.length-84)/50);assert.equal(report.units,"mm");
  assert(!JSON.stringify(report).includes(p.title));
  const moved=P.pose(p,{vertical:1});
  assert(Math.abs(moved.vertices[2]-3.1)<1e-5);assert.deepEqual(p.other.vertices,raw);
  const replaced=P.opposing(p,plane(1.85)),changed=P.check(replaced);
  assert.equal(replaced.checks.opening,0);assert.equal(replaced.checks.target,.15);
  assert.equal(changed.overlap,changed.bite.count);assert.equal(replaced.result,p.result);
  const single=P.opposing(replaced,null);
  assert.equal(P.pose(single),null);assert.equal(P.check(single).bite,null);
  assert(Buffer.from(P.stl(single)).equals(Buffer.from(stl)));
});

test("edited cases retain the original restoration reference for restore and invalidate edits on border or axis changes",()=>{
  const p=P.build(draft()),brush={center:[-7,0,2],strength:.4,radius:3};
  assert.equal(P.edited(p,{changed:0}),p);
  const q=P.edited(p,T.brush(p.result,{...brush,mode:"add"}));
  assert(q.edited);assert.equal(q.base,p.base);assert.equal(q.base,p.result.mesh.vertices);
  const r=P.load(P.save(q));
  assert(r.edited);assert.deepEqual(r.base,p.base);
  assert.deepEqual(r.result.mesh.vertices,q.result.mesh.vertices);
  const restore=T.brush(r.result,{...brush,mode:"restore",strength:1});
  assert(restore.changed>0);assert(restore.result.metrics.maxThickness<q.result.metrics.maxThickness);
  const border=P.contour(r,line.slice().reverse()),axis=P.orient(r,"-Z",[3,6]);
  assert.deepEqual(axis.outline,[]);assert.deepEqual(border.outline,line.slice().reverse());
  for(const updated of [border,axis]){
    assert.equal(updated.edited,false);assert.equal(updated.base,null);
    assert.equal(updated.result,null);assert.throws(()=>P.stl(updated),/Build/);
  }
  const rebuilt=P.build(r,{...r.options,thickness:3});
  assert.equal(rebuilt.edited,false);assert.equal(rebuilt.result.metrics.minThickness,3);
});

test("case input checks scan scale, axes, jaw selection, limits and border geometry",()=>{
  const scan=plane();
  for(const bad of [{arch:"both"},{title:"   "},{title:"x".repeat(65)},{axis:"Z"},{tilt:[71,0]},
    {tilt:[NaN,0]},{options:{thickness:0}},{options:{pitch:Infinity}},{checks:{minWall:-1}},
    {checks:{opening:13}},{other:plane(0,2)}])assert.throws(()=>P.create(scan,bad));
  for(const r of [2,100]){
    assert.throws(()=>P.create(plane(0,r)),/millimetres/);
    assert.throws(()=>P.opposing(draft(),plane(0,r)),/scale/);
  }
  assert.throws(()=>P.contour(draft(),line.slice(0,4)),/border/i);
  assert.throws(()=>P.build(draft(),{pitch:0}));
  const crossed=line.slice();[crossed[1],crossed[2]]=[crossed[2],crossed[1]];
  assert.throws(()=>P.build(draft(),{},crossed),/crosses/);
});

test("reopening rejects damaged files and checksum-valid records with inconsistent metadata or altered geometry",()=>{
  const p=P.build(draft()),bytes=P.save(p),bad=bytes.slice();
  bad[bad.length-5]^=1;
  assert.throws(()=>P.load(bad),/checksum/);assert.throws(()=>P.load(bytes.slice(0,-4)),/length/);
  assert.equal(P.load(bytes).edited,false);
  function reject(mutate,pattern){
    const record=F.decode(bytes);
    mutate(record);
    const altered=F.encode(record);
    assert.throws(()=>P.load(altered),pattern);
  }
  reject(r=>r.meta.version=2,/splint/);reject(r=>r.meta.kind="bridge",/splint/);
  reject(r=>r.meta.generated=false,/splint/);reject(r=>r.meta.options.thickness=10,/Check/);
  reject(r=>r.meta.checks.opening=13,/Check/);reject(r=>r.meta.outline[0]=[0,1],/border/);
  reject(r=>r.meta.outline=[],/border/);reject(r=>r.base[0]+=.5,/geometry/);
  const rim=p.result.edge.findIndex(x=>x)*6+5,top=p.result.edge.findIndex(x=>!x)*6+5;
  reject(r=>r.final[top]+=.1,/Unexpected/);
  for(const i of [0,2,3,4,rim,top]){
    reject(r=>{r.meta.edited=true;r.final[i]+=i===top?9:.1},/fitting|rim|limits/);
  }
});

const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const scanFile=arch=>path.join(study,arch+"-jaw.ply.gz");
const ready=["upper","lower"].every(arch=>fs.existsSync(scanFile(arch)));
function readArch(arch){return I.read(zlib.gunzipSync(fs.readFileSync(scanFile(arch))),arch+".ply").mesh}
for(const arch of ["upper","lower"]){
  test(arch+" DenCT case with both jaws preserves edits, measurements and native STL after save and reopen",
    {skip:!ready&&"Install both optional DenCT scans."},()=>{
      const upper=arch==="upper";
      const p=P.build(P.create(readArch(arch),{arch,axis:upper?"-Z":"+Z",demo:true,
        other:readArch(upper?"lower":"upper"),checks:{opening:.5,minWall:.75,target:.12,limit:.45}}));
      const {edge,mesh:{vertices:v}}=p.result;
      let k=edge.findIndex(n=>!n)*6;
      for(let i=0;i<v.length;i+=6)if(!edge[i/6]&&v[i+5]>v[k+5])k=i;
      const center=Array.from(v.slice(k+3,k+6));
      const feature=T.feature(p.result,{mode:"ramp",angle:upper?45:-45,center,height:1});
      assert(feature.changed>0);
      const q=P.edited(p,feature),{minWall,target,limit}=q.checks;
      const adapt=T.adapt(q.result,P.pose(q),{minWall,gap:target,limit});
      assert(adapt.changed>0);
      const final=P.edited(q,adapt),before=P.check(final),loaded=P.load(P.save(final)),after=P.check(loaded);
      assert(loaded.demo&&loaded.edited);assert.equal(loaded.arch,arch);
      assert(loaded.outline.length>=6);assert.deepEqual(loaded.outline,p.outline);
      assert.deepEqual(loaded.checks,p.checks);assert.deepEqual(loaded.base,p.base);
      assert.deepEqual(loaded.result.mesh.vertices,final.result.mesh.vertices);
      assert(after.bite.count>0);assert.equal(after.wall.coverage,1);assert(after.wall.min>0);
      assert.deepEqual(after.bite.values,before.bite.values);assert.deepEqual(after.wall.values,before.wall.values);
      const stl=P.stl(loaded);
      assert.equal(stl.length,84+loaded.result.mesh.triangles.length/3*50);
      assert(Buffer.from(stl).equals(Buffer.from(P.stl(final))));
      assert(!Buffer.from(stl).equals(Buffer.from(P.stl(p))));
      const next=T.brush(loaded.result,{mode:"add",center,radius:2,strength:.15});
      assert(next.changed>0);assert.equal(P.edited(loaded,next).base,loaded.base);
    });
}

test("first contact is a reversible pose and leaves the reference study untouched",()=>{
  const p=P.build(draft({other:plane(3),checks:{opening:.25}})),before=P.stl(p);
  const q=P.firstContact(p,{vertical:4,side:.5,angle:0});
  assert.equal(q.side,.5);assert.equal(q.vertical,-1.25);
  assert(Math.abs(T.bite(p.result,P.pose(p,q)).min)<.00001);
  assert.equal(P.check(p).bite.min,1.25);assert.deepEqual(before,P.stl(p));
  assert.throws(()=>P.firstContact(P.opposing(p,plane(15))),/range/);
  assert.throws(()=>P.firstContact(P.opposing(p,null)),/opposing/);
});
test("sweep tracks partial samples and bounds one pass across all poses",()=>{
  const p=P.build(draft({other:plane(2.5,9)})),m={side:4,vertical:-1};
  const sweep=P.sweep(p,m);
  assert.equal(sweep.positions.length,5);
  assert.equal(sweep.min,-.5);
  assert(sweep.complete<sweep.coverage&&sweep.coverage<1);
  const edit=T.reducePath(p.result,sweep,{gap:.1,limit:.2,minWall:1});
  assert(edit.changed>0&&edit.maxReduction<=.20001);
  const q=P.edited(p,edit);
  assert.throws(()=>T.reducePath(q.result,sweep,{}),/current/);
  assert(P.check(q).wall.min>=1);
  assert.throws(()=>P.sweep(P.opposing(p,null),m),/required/);
});


test("working repair drops the invalid border and shell, opposing repair keeps the design but resets the bite",()=>{
  const C=require("./cad-checks"),p=P.build(draft({other:plane(3),checks:{opening:.25}}));
  const repair={changed:true,mesh:plane(.2)};
  const q=C.repaired(p,"working",repair);
  assert.equal(q.kind,"splint");assert.equal(q.raw,repair.mesh);assert.equal(q.result,null);
  assert.deepEqual(q.outline,[]);assert.equal(q.other,p.other);assert.equal(q.arch,p.arch);
  const r=C.repaired(p,"opposing",repair);
  assert.equal(r.other,repair.mesh);assert.equal(r.result,p.result);assert.equal(r.checks.opening,0);
  assert.equal(C.repaired(p,"working",{changed:false}),p);
  assert(p.result&&p.outline.length);
});


test("motion review compares all three directions at the saved opening and keeps navigation points private",()=>{
  const jaw=plane(3.4),v=jaw.vertices;
  for(let i=0;i<v.length;i+=3)v[i+2]+=v[i]*.1-v[i+1]*.06;
  const p=P.build(draft({other:jaw,checks:{opening:.35,target:.25}}));
  const before=P.save(p),review=P.motionReview(p,3.5),reference=P.check(p);
  assert.equal(review.excursion,3.5);assert.equal(review.opening,.35);assert.equal(review.target,.25);
  assert.deepEqual(review.rows.map(r=>r.id),["reference","left","right","front"]);
  const [rest,left,right,front]=review.rows;
  assert.equal(rest.min,reference.bite.min);assert.equal(rest.overlap,reference.overlap);
  assert.equal(rest.belowTarget,reference.belowGap);assert.equal(rest.positions.length,1);
  assert(rest.min>0&&rest.min<review.target);assert.equal(rest.overlap,0);assert(rest.belowTarget>0);
  assert.equal(left.min,rest.min);assert(left.positions[4].min>rest.min);
  assert(Math.abs(right.min-(rest.min-.35))<1e-5);assert(right.overlap>0);
  assert(Math.abs(front.min-(rest.min-.21))<1e-5);assert(front.overlap>0);
  for(const row of review.rows){
    const map=row===rest?reference.bite:P.sweep(p,row.motion);
    if(row!==rest){
      assert.deepEqual(row.positions,map.positions);
      assert.deepEqual(row.positions.map(s=>s.t),[0,.25,.5,.75,1]);
      assert.equal(row.positions[0].min,rest.min);
    }
    assert.equal(row.min,Math.min(...row.positions.map(s=>s.min)));
    assert.equal(row.coverage,1);assert.equal(row.complete,1);assert.equal(row.count,map.count);
    assert.equal(row.belowTarget,map.values.filter(d=>d<review.target-1e-5).length);
    assert.equal(row.overlap,map.values.filter(d=>d< -1e-5).length);
    assert(row.focus.every(Number.isFinite));assert.equal(T.sample(p.result,map,row.focus),row.min);
  }
  assert(!JSON.stringify(review).includes('"focus"'));
  assert(Buffer.from(P.save(p)).equals(Buffer.from(before)));
});

test("motion review distinguishes missing scans, empty samples and only part of a path reaching the splint",()=>{
  const p=P.build(draft()),jaw=plane(1.75,7);
  for(let i=0;i<jaw.vertices.length;i+=3)jaw.vertices[i]+=18;
  const q=P.opposing(p,jaw);
  assert.throws(()=>P.motionReview(p),/opposing/);
  assert.throws(()=>P.motionReview(draft({other:jaw})),/built/);
  for(const bad of [0,-1,8.1,NaN,Infinity,"2"])assert.throws(()=>P.motionReview(q,bad),/excursion/);
  const review=P.motionReview(q),[rest,left,right,front]=review.rows;
  assert.equal(review.excursion,2);
  for(const row of [rest,right,front]){
    assert(Number.isNaN(row.min));assert.equal(row.focus,null);
    assert.equal(row.count,0);assert.equal(row.coverage,0);assert.equal(row.complete,0);
    assert.equal(row.overlap,0);assert.equal(row.belowTarget,0);
  }
  assert.equal(left.positions[0].count,0);assert(left.positions[4].count>0);
  assert(left.coverage>0&&left.coverage<1);assert.equal(left.complete,0);
  assert.equal(left.min,-.25);assert.equal(left.overlap,left.count);assert.equal(left.belowTarget,left.count);
  assert.equal(T.sample(q.result,P.sweep(q,left.motion),left.focus),left.min);
});

test("motion envelope combines available minima, tracks all-pose coverage and allows one bounded reduction",()=>{
  const jaw=plane(1.8,9);
  for(let i=0;i<jaw.vertices.length;i+=3)jaw.vertices[i+2]+=.03*jaw.vertices[i];
  const p=P.build(draft({other:jaw})),review=P.motionReview(p,2.5),map=review.envelope;
  assert.equal(map.source,p.result.mesh);assert.equal(map.route,true);assert.equal(map.mode,"gap");
  assert(!JSON.stringify(review).includes('"envelope"'));
  const reference=T.bite(p.result,P.pose(p));
  const poses=[reference];
  for(const {motion:{side,forward}} of review.rows.slice(1)){
    for(const t of [.25,.5,.75,1])poses.push(T.bite(p.result,P.pose(p,{side:t*side,forward:t*forward})));
  }
  const measured=[];
  let complete=0;
  for(let i=0;i<map.values.length;i++){
    const gaps=poses.map(pose=>pose.values[i]).filter(Number.isFinite);
    if(!gaps.length){assert(Number.isNaN(map.values[i]));continue}
    if(gaps.length===poses.length)complete++;
    assert.equal(map.values[i],Math.min(...gaps));measured.push(map.values[i]);
  }
  assert.equal(map.count,measured.length);assert.equal(map.coverage,map.count/p.result.edge.length);
  assert.equal(map.complete,complete/p.result.edge.length);assert(map.complete>0&&map.complete<map.coverage);
  assert.equal(map.min,Math.min(...measured));assert.equal(map.max,Math.max(...measured));
  const edit=T.reducePath(p.result,map,{gap:.1,limit:.2,minWall:1});
  assert(edit.changed>0&&edit.maxReduction<=.20001);
  assert.throws(()=>T.reducePath(edit.result,map),/current/);
  const far=plane(0);
  for(let i=0;i<far.vertices.length;i+=3)far.vertices[i]+=50;
  const missing=P.motionReview(P.opposing(p,far)).envelope;
  assert.equal(missing.count,0);assert.equal(missing.coverage,0);assert.equal(missing.complete,0);
  assert(Number.isNaN(missing.min)&&Number.isNaN(missing.max));
  assert.throws(()=>T.reducePath(p.result,missing),/sweep/);
});

test("review distinguishes source defects, fitted distances and moving contacts from the exported shell",()=>{
  const raw=plane(),triangles=Array.from(raw.triangles);
  const dirty=S.fromTriangles(raw.vertices.slice(),[...triangles,...triangles.slice(0,3)],[0,0,0]);
  const p=P.build(P.contour(P.create(dirty,{other:plane(2.1),checks:{target:.2}}),line));
  const report=P.report(p,P.inspect(p),{faces:p.result.mesh.triangles.length/3});
  assert.equal(report.scans.working.duplicateFaces,1);assert.equal(report.scans.opposing.duplicateFaces,0);
  assert(report.warnings.some(s=>s.includes("duplicate")));
  assert.equal(report.fit.coverage,1);assert.equal(report.fit.aboveHalfMillimetre,0);
  assert.equal(report.motion.rows.length,4);assert.equal(report.motion.complete,1);
  assert(report.motion.rows[1].overlap>0);
  // Geometry field names are forbidden. A warning may describe sampled vertices.
  const fields=new Set();
  JSON.stringify(report,(key,value)=>{fields.add(key);return value});
  for(const key of ["vertices","trianglesData","focus","witness","mesh","values","envelope","reduction","source","normals"])
    assert(!fields.has(key),"Unexpected geometry in the review "+key);
  const solo=P.opposing(p,null),q=P.inspect(solo);
  assert.equal(q.motion,null);assert.equal(q.scans.opposing,null);
  assert.equal(P.report(solo,q,null).motion,null);
});
