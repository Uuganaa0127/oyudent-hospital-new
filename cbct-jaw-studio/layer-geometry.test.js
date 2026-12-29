"use strict";
const assert=require("node:assert/strict");
const {bounds,pick,hitTest}=require("./layer-geometry");

// Sloping square at z=2x, a reversed triangle at z=4, and a faint sheet in
// front of both. Material IDs deliberately differ from the section indices.
function layers(){
  return {
    vertices:new Float32Array([
      0,0,0, 4,0,8, 4,4,8, 0,4,0, 1,2,2,
      0,0,4, 0,4,4, 4,0,4,
      -1,-1,-1, 7,-1,-1, -1,7,-1
    ]),
    triangles:new Uint32Array([0,1,4, 4,1,2, 2,3,4, 3,0,4, 5,6,7, 8,9,10]),
    sections:[
      {id:38,vertex:0,start:0,visible:true,alpha:1},
      {id:11,vertex:5,start:12,visible:true,alpha:1},
      {id:2,vertex:8,start:15,visible:true,alpha:.27}
    ]
  };
}
const identity=p=>p;
{
  const mesh=layers();
  mesh.sections[0].visible=false;
  assert.deepEqual(bounds(mesh),[
    {min:[0,0,0],max:[4,4,8],anchor:[1,2,2]},
    {min:[0,0,4],max:[4,4,4],anchor:[0,0,4]},
    {min:[-1,-1,-1],max:[7,7,-1],anchor:[-1,-1,-1]}
  ]);
  assert.deepEqual(bounds({sections:[],vertices:[]}),[]);
  assert.equal(pick({sections:[],vertices:[],triangles:[]},identity,0,0),-1);
}
{
  const mesh=layers();
  // Interpolated depth decides the nearer layer, even where they intersect.
  assert.equal(pick(mesh,identity,1,1),0);
  assert.deepEqual(hitTest(mesh,identity,1,1),{index:0,point:[1,1,2]});
  assert.deepEqual(hitTest(mesh,identity,1,1,2.01),{index:1,point:[1,1,4]});
  assert.equal(hitTest(mesh,identity,5,5),null);
  assert.equal(pick(mesh,identity,2.5,.5),1);
  assert.equal(pick(mesh,identity,3,3),0);
  assert.equal(pick(mesh,identity,4,4),0);
  assert.equal(pick(mesh,identity,5,5),-1);
  assert.equal(pick(mesh,identity,1,1,2),0);
  assert.equal(pick(mesh,identity,1,1,2.01),1);
  assert.equal(pick(mesh,identity,1,1,4.01),-1);
  const reverse=([x,y,z])=>[100+2*x,50-3*y,-z];
  assert.equal(pick(mesh,reverse,102,47),1);
  assert.equal(pick(mesh,reverse,102,47,-3),0);
}
{
  const mesh=layers(),[square,triangle,sheet]=mesh.sections;
  assert.equal(pick(mesh,identity,5,0),2);
  sheet.alpha=.35;
  assert.equal(pick(mesh,identity,1,1),2);
  sheet.alpha=.349;
  square.visible=false;
  assert.equal(pick(mesh,identity,1,1),1);
  triangle.alpha=.1;
  assert.equal(pick(mesh,identity,1,1),2);
  sheet.alpha=0;
  assert.equal(pick(mesh,identity,1,1),1);
  triangle.visible=false;
  assert.equal(pick(mesh,()=>assert.fail("Projected a hidden layer"),1,1),-1);
}
{
  const mesh=layers();
  mesh.projected=new Float32Array(44).fill(9);
  let count=0;
  assert.equal(pick(mesh,p=>{count++;return p},1,1),0);
  assert.equal(count,8);
  assert(mesh.projected.every(x=>x===9));
  assert.equal(pick(mesh,([x,y,z])=>[x,x,z],1,1),-1);
}
console.log("Layer bounds, projection, depth cuts and opacity picking passed.");
