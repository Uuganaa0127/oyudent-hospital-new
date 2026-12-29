"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const CaseLayers=require("./case-layers");
const Surface=require("./surface");

const triangle=()=>Surface.fromTriangles([0,0,0, 1,0,0, 0,1,0],[0,1,2]);
const registration=([x,y,z])=>[10+z,20+y,30-x];
function scan(mesh){
  const points=[[0,0,0],[1,0,0],[0,1,0]];
  return {points,mesh,aligned:points.map(registration),registration};
}
function prediction(){
  const model=Surface.fromTriangles([0,0,0, 3,0,0, 0,3,0, 4,0,0, 7,0,0, 4,3,0],[0,1,2,3,4,5]);
  model.sections=[{id:3,start:0,vertex:0,visible:false},{id:11,start:3,vertex:3,alpha:.1}];
  model.moving.set([1,1,1,2,2,2]);
  return model;
}
function checkRanges(mesh){
  const {vertices,normals,triangles,projected,moving,sections}=mesh;
  assert.equal(normals.length,vertices.length);
  assert.equal(moving.length,vertices.length/3);
  assert.equal(projected.length,moving.length*4);
  assert(vertices.every(Number.isFinite) && normals.every(Number.isFinite));
  for(const [i,section] of sections.entries()){
    const next=sections[i+1];
    const end=next?.start??triangles.length,limit=next?.vertex??moving.length;
    assert(end>section.start && end%3===0);
    assert(triangles.subarray(section.start,end).every(v=>v>=section.vertex && v<limit));
  }
}
test("CBCT grouping retains mixed faces and duplicates shared vertices only across sections",()=>{
  const mesh=Surface.fromTriangles(
    [0,0,0, 1,0,0, 0,1,0, 1,1,0, 1,2,0, 0,2,0],
    [0,1,2, 1,3,2, 2,3,5, 3,4,5]);
  mesh.moving.set([1,1,1,2,2,2]);
  const {mesh:copy,waiting}=CaseLayers.build({mesh});
  assert.deepEqual(waiting,[]);
  checkRanges(copy);
  assert.deepEqual(copy.sections,[
    {name:"cbct-0",source:"cbct",start:0,vertex:0},
    {name:"cbct-1",source:"cbct",start:6,vertex:4},
    {name:"cbct-2",source:"cbct",start:9,vertex:7}]);
  assert.equal(copy.triangles.length,mesh.triangles.length);
  assert.deepEqual([...copy.moving],[0,0,0,0,1,1,1,2,2,2]);
  const face=(m,i)=>[...m.triangles.slice(i*3,i*3+3)].flatMap(v=>[...m.vertices.slice(v*3,v*3+3)]);
  [1,2,0,3].forEach((src,i)=>assert.deepEqual(face(copy,i),face(mesh,src)));
  for(const k of ["vertices","triangles","normals","moving","projected"])
    assert.notEqual(copy[k].buffer,mesh[k].buffer);
});
test("AI sections supersede raw mesh, combined with registered STL and point-only overlays",()=>{
  const model=prediction(),upper=scan(triangle()),lower=scan();
  const {mesh,waiting}=CaseLayers.build({mesh:triangle(),model,arches:{upper,lower}});
  checkRanges(mesh);
  assert.deepEqual(waiting,[]);
  assert.deepEqual(mesh.sections,[
    {name:"ai-3",source:"ai",start:0,vertex:0},
    {name:"ai-11",source:"ai",start:3,vertex:3},
    {name:"oral-upper",source:"oral",start:6,vertex:6},
    {name:"oral-lower",source:"points",start:9,vertex:9}]);
  assert.deepEqual([...mesh.vertices.slice(18,27)],upper.aligned.flat());
  assert.deepEqual([...mesh.normals.slice(18,21)],[1,0,0]);
  assert.deepEqual([...mesh.moving.slice(0,9)],[1,1,1,2,2,2,2,2,2]);
  assert(mesh.moving.slice(9).every(v=>v===1));
  for(const [i,point] of lower.aligned.entries()){
    const center=[0,0,0];
    for(let j=0;j<18;j++)center[j%3]+=mesh.vertices[27+i*18+j]/6;
    assert(center.every((x,k)=>Math.abs(x-point[k])<1e-5));
  }
  mesh.sections[0].visible=true;
  mesh.vertices.fill(99);mesh.moving.fill(0);mesh.normals.fill(0);mesh.triangles.fill(0);
  assert.equal(model.sections[0].visible,false);
  assert.deepEqual([...model.vertices], [...prediction().vertices]);
  assert.deepEqual([...model.triangles],[0,1,2,3,4,5]);
  assert.deepEqual([...model.moving],[1,1,1,2,2,2]);
  assert.deepEqual([...upper.mesh.normals.slice(0,3)],[0,0,1]);
  assert.deepEqual(lower.aligned[0],[10,20,30]);
});
test("pending fits, original coordinates and demo arches never become registered sections",()=>{
  const mesh=triangle(),original=scan(triangle());
  original.aligned=original.points;
  const pending={mesh:triangle(),candidate:scan(),aligned:[[1,2,3]]};
  const inputs=[
    [{upper:pending,lower:original},false,["upper","lower"]],
    [{upper:{...scan(),demo:true},lower:null},false,[]],
    [{upper:scan(),lower:{...scan(),demo:true}},true,["upper"]],
    [{lower:{registration}},false,["lower"]]
  ];
  for(const [arches,demo,expected] of inputs){
    const result=CaseLayers.build({mesh,arches,demo});
    assert.deepEqual(result.waiting,expected);
    assert.deepEqual(result.mesh.sections.map(s=>s.name),["cbct-0"]);
  }
  const empty=CaseLayers.build({arches:{upper:scan()}});
  assert.deepEqual(empty.waiting,["upper"]);
  assert.deepEqual(empty.mesh.sections,[]);
});
test("point samples are bounded and geometry is checked before display",()=>{
  const arch={registration,aligned:Array(30000).fill([2,3,4])};
  const {mesh}=CaseLayers.build({mesh:triangle(),arches:{lower:arch}});
  checkRanges(mesh);
  assert.equal(mesh.triangles.length,3+12000*24);
  const oversized={vertices:{length:9000003},triangles:[]};
  assert.throws(()=>CaseLayers.build({mesh:oversized}),/too large/);
  const model=prediction();model.triangles[2]=4;
  assert.throws(()=>CaseLayers.build({model}),/Invalid case geometry/);
  const broken=triangle();broken.triangles[0]=15;
  assert.throws(()=>CaseLayers.build({mesh:broken}),/Invalid case geometry/);
  const upper=scan(triangle());upper.registration=()=>[NaN,0,0];
  assert.throws(()=>CaseLayers.build({mesh:triangle(),arches:{upper}}),/Invalid case geometry/);
});
