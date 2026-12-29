"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const survey=require("./cad-survey");
const crown=require("./cad-crown");
const shapes=require("./restoration-shapes");
const source=()=>({
  vertices:[
    0,0,1, 1,0,1, 0,1,1,
    -2,-2,2, 6,-2,2, -2,6,2,
    -2,-2,-1, 6,-2,7, -2,6,7
  ],
  triangles:[0,1,2,3,4,5,6,7,8]
});

test("positive depth is the highest surface at the vertex XY regardless of face order or winding",()=>{
  // Third plane has z=3+x+y. The lower patch falls entirely within it.
  const mesh=source(),original=structuredClone(mesh);
  const map=survey.map(mesh);
  assert(map.values instanceof Float32Array);
  assert.deepEqual([...map.values],[2,3,3,0,5,5,3,0,0]);
  assert.equal(map.min,0);
  assert.equal(map.max,5);
  assert.equal(map.count,9);
  assert.equal(map.coverage,1);
  assert.equal(map.blocked,6/9);
  assert.deepEqual(mesh,original);
  mesh.triangles.reverse();
  assert.deepEqual(survey.map(mesh),map);
  for(let i=0;i<mesh.vertices.length;i+=3){
    mesh.vertices[i]+=114;
    mesh.vertices[i+1]-=53;
    mesh.vertices[i+2]-=13;
  }
  assert.deepEqual(survey.map(mesh),map);
});

test("a depth of exactly 0.1 mm is excluded from the blocked fraction",()=>{
  const mesh={
    vertices:[0,0,0, 2,0,0, 0,2,0, 0,0,.1, 2,0,.101, 0,2,.01],
    triangles:[0,1,2,3,4,5]
  };
  const map=survey.map(mesh);
  assert.equal(map.blocked,1/6);
  assert.equal(map.values[0],Math.fround(.1));
  assert.equal(map.values[1],Math.fround(.101));
});

test("edge-on, isolated and unreferenced geometry does not invent zero measurements",()=>{
  const mesh={
    vertices:[0,0,0, 0,0,1, 0,2,3, 4,0,0, 4,2,0, 6,2,0, 5,1.5,-5],
    triangles:[0,1,2,3,4,5]
  };
  const partial=survey.map(mesh);
  assert.deepEqual([...partial.values],[NaN,NaN,NaN,0,0,0,NaN]);
  assert.equal(partial.coverage,3/7);
  assert.equal(partial.blocked,0);
  mesh.triangles=[0,1,2];
  const none=survey.map(mesh);
  assert.equal(none.count,0);
  assert.equal(none.coverage,0);
  assert(Number.isNaN(none.min)&&Number.isNaN(none.max));
});

test("the survey preserves a narrow feature without snapping to a nearby bin",()=>{
  const mesh={
    vertices:[0,0,0, .001,0,0, 0,.001,0,
      -.0002,-.0002,1, .0005,-.0002,1, -.0002,.0005,1,
      10,10,0, 60,10,0, 10,40,0],
    triangles:[0,1,2, 3,4,5, 6,7,8]
  };
  assert.deepEqual([...survey.map(mesh).values],[1,0,0,0,0,0,0,0,0]);
});

test("prepared quadrant and arch fixtures contain both exposed and shielded samples",()=>{
  for(const mesh of [crown.fixture().mesh,shapes.fixture()]){
    const result=survey.map(mesh);
    assert.equal(result.values.length,mesh.vertices.length/3);
    assert(result.coverage>.98&&result.coverage<=1);
    assert(result.blocked>0&&result.blocked<1);
    assert.equal(result.min,0);assert(result.max>1);
    assert(result.values.every(value=>Number.isNaN(value)||value>=0));
  }
});

test("a dense single-valued scan has no blocked vertices",()=>{
  const n=260,v=new Float32Array(n*n*3),t=new Uint32Array(6*(n-1)**2);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=j*n+i;
    v[k*3]=i*.05;v[k*3+1]=j*.05;v[k*3+2]=Math.cos(i/n)*Math.sin(j/n)*4;
    if(i&&j)t.set([k-n-1,k-n,k,k-n-1,k,k-1],6*((j-1)*(n-1)+i-1));
  }
  const result=survey.map({vertices:v,triangles:t});
  assert.equal(result.count,n*n);
  assert.equal(result.max,0);
  assert.equal(result.blocked,0);
});

test("invalid coordinates, indices and oversized arrays fail before surveying",()=>{
  assert.throws(()=>survey.map(null),/triangulated/);
  assert.throws(()=>survey.map({...source(),triangles:[0,1,9]}),/triangle/);
  const mesh=source();mesh.vertices[0]=NaN;
  assert.throws(()=>survey.map(mesh),/coordinates/);
  assert.throws(()=>survey.map({...source(),vertices:{length:6000003}}),/2,000,000/);
});
