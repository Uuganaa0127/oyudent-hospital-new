"use strict";
const assert=require("node:assert/strict");
const {draw}=require("./scan-contours");
const scan={educational:true,origin:[-10,-5,7],dims:[8,10,3],
  basis:[[.5,0,0],[0,1,0],[0,0,2]]};
// One triangle spanning voxel centres (1,1,0), (5,1,2), (1,5,2).
const mesh={vertices:new Float32Array([-9.5,-4,7,-7.5,-4,11,-9.5,0,11]),
  triangles:new Uint32Array([0,1,2])};
function render(axis,index,project,volume=scan){
  const line=[],clip=[];
  let depth=0;
  const ctx={save(){depth++},restore(){depth--},beginPath(){},clip(){},
    rect(...a){clip.push(...a)},moveTo(...p){line.push(p)},lineTo(...p){line.push(p)},
    stroke(){assert.equal(this.strokeStyle,"#abcdef");assert.equal(depth,1)}};
  draw(ctx,volume,mesh,axis,index,project,"#abcdef");
  assert.equal(depth,0);
  return {line,clip};
}
const axial=([x,y])=>[x,y];
assert.deepEqual(render(2,1,axial),{line:[[3,1],[1,3]],clip:[-.5,-.5,8,10]});
assert.deepEqual(render(2,1,([x,y])=>[2*x+1,3*y]).line,[[7,3],[3,9]]);
assert.deepEqual(render(1,3,([x,,z])=>[x,-z]),{line:[[1,-1],[3,-2]],clip:[-.5,-2.5,8,3]});
assert.deepEqual(render(0,3,([,y,z])=>[y,z]).line,[[1,1],[3,2]]);
assert.deepEqual(render(2,0,axial).line,[]);
assert.deepEqual(render(2,1,axial,{...scan,educational:false}).line,[]);
assert.deepEqual(render(2,1,axial,{...scan,basis:[[.5,.1,0],...scan.basis.slice(1)]}).line,[]);
assert.deepEqual(render(2,1,axial,{...scan,origin:[-10,-5,17]}).line,[]);
console.log("Scan contours passed on all MPR planes.");
