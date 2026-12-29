"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const R=require("./cad-repair"),C=require("./cad-file"),I=require("./cad-import"),P=require("./cad-project");

function sheet(omit=()=>false,n=12,d=.25){
  const v=[],t=[];
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const a=v.length/3,b=a+1,c=b+n+1,k=a+n+1;
    v.push(i*d,j*d,2);
    if(i<n&&j<n&&!omit(i,j))t.push(a,b,c,a,c,k);
  }
  return {vertices:Float32Array.from(v),triangles:Uint32Array.from(t)};
}
const gap=(i,j)=>i===4&&j===4;
const mesh=(vertices,triangles)=>({vertices:Float32Array.from(vertices),triangles:Uint32Array.from(triangles)});
function append(m,v,t){
  const base=m.vertices.length/3;
  return mesh([...m.vertices,...v],[...m.triangles,...t.map(i=>base+i)]);
}
function stable(r){
  assert.deepEqual(R.inspect(r.mesh),r.after);
  assert.equal(R.repair(r.mesh).changed,false);
  assert.ok(!r.after.nonManifoldEdges&&!r.after.windingErrors&&!r.after.duplicateFaces&&!r.after.degenerateFaces);
}
test("scan repair fills only a small interior loop and preserves every rim vertex, native frame and input",()=>{
  const m=sheet(gap),source=structuredClone(m),s=R.inspect(m);
  assert.equal(s.openLoops,2);assert.equal(s.smallHoles,1);assert.equal(s.boundaryEdges,52);
  const r=R.repair(m);
  assert.deepEqual(r.before,s);
  assert.equal(r.filled,1);assert.equal(r.addedFaces,2);
  assert.equal(r.after.openLoops,1);assert.equal(r.after.boundaryEdges,48);
  assert.deepEqual(m,source);assert.deepEqual(r.mesh.vertices,m.vertices);
  assert.notEqual(r.mesh.vertices,m.vertices);
  assert.deepEqual(r.mesh.triangles.slice(0,m.triangles.length),m.triangles);
  assert.ok(r.mesh.normals.every((x,i)=>x===(i%3===2?1:0)));
  stable(r);
});
test("maximum diameter is a 3D distance, and a scan rim is left open even on a miniature die",()=>{
  const m=sheet(gap);
  assert.equal(R.repair(m,{maxHole:.32}).changed,false);
  assert.equal(R.repair(m,{maxHole:.36}).filled,1);
  assert.equal(R.repair(m,{maxHole:0}).changed,false);
  assert.equal(R.repair(sheet(undefined,4,.2),{maxHole:3}).changed,false);
  const wide=sheet((i,j)=>i>=3&&i<=6&&j>=3&&j<=6);
  assert.equal(R.repair(wide,{maxHole:1}).filled,0);
  assert.equal(R.repair(wide,{maxHole:1.5}).filled,1);
});
test("concave holes can be filled in all three principal planes without overlapping the original surface",()=>{
  const m=sheet((i,j)=>gap(i,j)||i===5&&j===4||i===4&&j===5);
  for(const axis of ["+Z","-Z","+X","-X","+Y","-Y"]){
    const q=I.orient(m,axis),r=R.repair(q);
    assert.equal(r.filled,1);assert.equal(r.addedFaces,6);assert.equal(r.after.faces,288);
    stable(r);
  }
});
test("steep missing patches, ambiguous point contacts and oversized boundaries stay open",()=>{
  const m=sheet(gap);m.vertices[3*(4*13+4)+2]+=.33;
  assert.equal(R.repair(m,{maxHole:2}).filled,0);
  const pinched=sheet((i,j)=>gap(i,j)||(i===5&&j===5));
  const p=R.inspect(pinched);
  assert.ok(p.ambiguousBoundaryEdges>0);assert.equal(p.smallHoles,0);
  const busy=sheet((i,j)=>i>=31&&i<51&&j>=31&&j<51,80,.03);
  assert.equal(R.inspect(busy,{maxHole:2}).openLoops,2);assert.equal(R.repair(busy,{maxHole:2}).filled,0);
});
test("exact welds, face cleanup and attribute compaction survive project serialization",()=>{
  const m=mesh([0,0,0,4,0,0,4,4,0,0,4,0,-0,0,0,2,0,0,12,12,12],
    [0,1,2,4,2,3,2,1,4,4,0,1,0,5,1]);
  m.rgb=Uint8Array.from([10,20,30,40,50,60,70,80,90,100,110,120,10,20,30,1,1,1,2,2,2]);
  m.moving=Uint8Array.from([0,1,1,1,0,1,1]);m.colors=[[255,255,255],[40,0,0]];
  m.automatic=m.moving.slice();m.voxel=Uint32Array.from([8,9,10,11,8,9,12]);m.projected=new Float32Array(28);
  const before=structuredClone(m),r=R.repair(m),s=r.before;
  assert.equal(s.duplicateVertices,1);assert.equal(s.unusedVertices,2);
  assert.equal(s.duplicateFaces,1);assert.equal(s.degenerateFaces,2);assert.equal(r.removedFaces,3);
  assert.deepEqual(m,before);assert.deepEqual(r.mesh.rgb,m.rgb.slice(0,12));
  for(const key of ["moving","automatic","voxel"])assert.deepEqual(r.mesh[key],m[key].slice(0,4));
  assert.equal(r.mesh.projected.length,16);assert.deepEqual(r.mesh.colors,m.colors);assert.equal(r.after.vertices,4);
  assert.deepEqual(r.mesh.triangles,Uint32Array.of(0,1,2,0,2,3));stable(r);
  const q=C.decode(C.encode({meta:{case:1},scan:r.mesh})).scan;
  assert.deepEqual(q.rgb,r.mesh.rgb);assert.deepEqual(q.moving,r.mesh.moving);
  assert.deepEqual(q.colors,r.mesh.colors);assert.deepEqual(q.triangles,r.mesh.triangles);
});
test("coincident paint or label seams are preserved and nearby distinct walls are never welded",()=>{
  const m=mesh([0,0,0,4,0,0,4,4,0,0,4,0,0,0,0],[0,1,2,4,2,3]);
  const rgb=new Float32Array(15);rgb[12]=.8;
  assert.equal(R.repair({...m,rgb}).changed,false);
  assert.equal(R.repair({...m,moving:Uint8Array.of(0,0,0,0,1)}).changed,false);
  m.vertices[14]=1e-6;assert.equal(R.repair(m).changed,false);
});
test("an isolated face reversal is fixed with minimal changes on an open scan",()=>{
  const m=sheet(),proper=m.triangles.slice();
  [m.triangles[0],m.triangles[1]]=[m.triangles[1],m.triangles[0]];
  const r=R.repair(m);
  assert.ok(r.before.windingErrors);assert.equal(r.flipped,1);
  assert.deepEqual(r.mesh.triangles.slice(3),proper.slice(3));
  assert.ok(r.mesh.normals.every((x,i)=>x===(i%3===2?1:0)));
  stable(r);
});
test("inward closed shells get outward normals using local volume at a large world offset",()=>{
  const origin=[45000,32000,-9000];
  const m=mesh([0,0,0,1,0,0,0,1,0,0,0,1].map((x,i)=>x+origin[i%3]),[0,1,2,0,3,1,0,2,3,1,3,2]);
  const r=R.repair(m);
  assert.equal(r.before.invertedComponents,1);assert.equal(r.flipped,4);
  assert.equal(r.after.invertedComponents,0);assert.equal(r.after.boundaryEdges,0);stable(r);
});
test("detached small debris is opt-in and does not remove a separate prepared tooth",()=>{
  const m=append(append(sheet(),[10,10,0,10.1,10,0,10,10.1,0],[0,1,2]),
    [12,12,0,15,12,0,12,15,0],[0,1,2]);
  const stats=R.inspect(m);
  assert.equal(stats.components,3);assert.equal(stats.debris,1);
  assert.equal(R.repair(m).changed,false);
  const r=R.repair(m,{removeDebris:true});
  assert.equal(r.removedIslands,1);assert.equal(r.removedFaces,1);assert.equal(r.after.components,2);
  assert.equal(r.after.vertices,172);assert.equal(Math.max(...r.mesh.vertices),15);stable(r);
  const only=mesh([0,0,0,.1,0,0,0,.1,0],[0,1,2]);
  assert.equal(R.repair(only,{removeDebris:true}).changed,false);
});
test("non-manifold junctions are reported and ambiguous faces are neither bridged nor removed",()=>{
  const m=mesh([0,0,0,5,0,0,0,5,0,0,-5,0,0,0,.2],[0,1,2,1,0,3,0,1,4]);
  const r=R.repair(m,{removeDebris:true});
  assert.equal(r.before.nonManifoldEdges,1);assert.equal(r.before.components,1);
  assert.equal(r.before.patches,3);assert.equal(r.before.debris,0);
  assert.equal(r.changed,false);assert.equal(r.after.ambiguousBoundaryEdges,6);
});
test("a local winding contradiction is reported without flipping an arbitrary seam",()=>{
  const v=[],t=[];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    for(const w of [-.3,.3]){
      const r=3+w*Math.cos(a/2);v.push(r*Math.cos(a),r*Math.sin(a),w*Math.sin(a/2));
    }
    const b=2*i,c=i===7?1:b+2,d=i===7?0:b+3;
    t.push(b,c,d,b,d,b+1);
  }
  const r=R.repair(mesh(v,t));
  assert.equal(r.before.orientationConflicts,1);assert.equal(r.flipped,0);assert.equal(r.changed,false);
});
test("a prepared crown remains editable and serializable after repairing the working scan",()=>{
  const source=P.demo(),scan=source.raw;
  const bad={...scan,triangles:Uint32Array.from([...scan.triangles,...scan.triangles.slice(0,3)])};
  const r=R.repair(bad);
  assert.equal(r.removedFaces,1);assert.deepEqual(r.mesh.vertices,scan.vertices);
  const q=P.create(r.mesh,"crown","+Z",source.other);
  const ready=P.generate(P.suggest(P.mark(q,source.sites)));
  const reopened=P.load(P.save(ready));
  assert.ok(P.exportSTL(reopened).length>84);assert.ok(reopened.opposing);
});
test("bad sizes, invalid indices, empty results and invalid settings fail before touching a source",()=>{
  const m=sheet(),source=structuredClone(m);
  for(const maxHole of [-.1,Infinity,NaN,3.1,"1"])assert.throws(()=>R.repair(m,{maxHole}));
  assert.throws(()=>R.repair(m,{removeDebris:1}));
  assert.throws(()=>R.inspect({...m,vertices:{length:3*(R.limits.vertices+1)}}));
  assert.throws(()=>R.inspect({...m,triangles:{length:3*(R.limits.faces+1)}}));
  assert.throws(()=>R.inspect({...m,rgb:[1,2]}));
  assert.throws(()=>R.inspect({...m,vertices:[0,0,NaN,1,0,0,0,1,0]}));
  assert.throws(()=>R.repair({...m,triangles:[0,1,400]}));
  const invalid={...m,triangles:[0,0,1]};
  assert.equal(R.inspect(invalid).degenerateFaces,1);
  assert.throws(()=>R.repair(invalid),/No usable triangles/);assert.deepEqual(m,source);
});
