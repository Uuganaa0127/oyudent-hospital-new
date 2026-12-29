"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const C=require("./cad-analysis");
const Margin=require("./margin");
const Shapes=require("./restoration-shapes");

const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-5,actual+" vs "+expected);
const plane=z=>({
  vertices:[-50,-50,z,50,-50,z,50,50,z,-50,50,z],
  triangles:[0,1,2,0,2,3]
});

test("clearance uses both projected envelopes, independent of winding and face order",()=>{
  const design={
    vertices:[0,0,2, 1,0,3, 0,1,4, 0,0,0, 1,0,0, 0,1,0],
    triangles:[0,1,2, 3,4,5]
  };
  // Low face is z=2+2x+y. Three opposed design points have zero, positive,
  // and negative distances. The lower design surface is hidden from above.
  const opposing={
    vertices:[-1,-1,-1, 4,-1,9, -1,4,4, -1,-1,5, 4,-1,15, -1,4,10],
    triangles:[5,4,3, 2,1,0]
  };
  const measured=C.clearance(design,opposing);
  assert(measured.values instanceof Float32Array);
  assert.deepEqual([...measured.values],[0,1,-1,NaN,NaN,NaN]);
  assert.equal(measured.count,3);
  assert.equal(measured.coverage,1);
  assert.equal(measured.min,-1);
  assert.equal(measured.max,1);
  assert.deepEqual(C.clearance(design,opposing,{kind:"cast"}),measured);
  opposing.triangles.reverse();
  assert.deepEqual(C.clearance(design,opposing),measured);
});

test("missing or edge-on opposition is unknown and partial coverage excludes hidden samples",()=>{
  const design={vertices:[0,0,0, 1,0,0, 0,1,0],triangles:[0,1,2]};
  const partial={vertices:[0,0,2, 1,0,2, 0,.25,2],triangles:[0,1,2]};
  const measured=C.clearance(design,partial);
  assert.deepEqual([...measured.values],[2,2,NaN]);
  close(measured.coverage,2/3);
  const flat={vertices:[0,0,0, 1,0,0, 0,0,1],triangles:[0,1,2]};
  for(const opposing of [flat,{vertices:[3,0,1, 4,0,1, 4,1,1],triangles:[0,1,2]}]){
    const none=C.clearance(design,opposing);
    assert(none.values.every(Number.isNaN));
    assert(Number.isNaN(none.min)&&Number.isNaN(none.max));
    assert.equal(none.count,0);
    assert.equal(none.coverage,0);
  }
});

test("thickness finds nearest face interior, edge and vertex, ignoring side walls",()=>{
  const mesh={
    vertices:[0,0,0, 1,1,2, 4,0,0, 2,-1,2, 0,4,0, -1,-1,2],
    triangles:[0,2,4, 1,3,5, 0,1,3, 0,2,3]
  };
  const measured=C.thickness({mesh,kind:"bridge"});
  const expected=[NaN,2,NaN,Math.sqrt(5),NaN,Math.sqrt(6)];
  for(let i=0;i<6;i++){
    if(i%2===0)assert(Number.isNaN(measured.values[i]));
    else close(measured.values[i],expected[i]);
  }
  assert.equal(measured.count,3);
  assert.equal(measured.coverage,1);
  close(measured.min,2);
  close(measured.max,Math.sqrt(6));
  // A legitimate sample of zero must not be discarded as missing data.
  mesh.vertices[5]=0;
  assert.equal(C.thickness({mesh,kind:"bridge"}).min,0);
});

test("nearest distances on a sloping fitting surface are not vertical gaps",()=>{
  // Fitting plane z=x. At (0,0,2), its perpendicular foot is (1,0,1).
  const mesh={
    vertices:[-4,-4,-4, 0,0,2, 8,-4,8, 2,0,4, -4,8,-4, 0,1,2],
    triangles:[0,2,4, 1,3,5]
  };
  const measured=C.thickness({mesh,kind:"rpd"});
  close(measured.min,Math.SQRT2);
  close(measured.max,Math.SQRT2);
});

test("sections retain absolute coordinates, handle exact vertices, and suppress internal coplanar edges",()=>{
  const mesh=plane(8);
  const original=structuredClone(mesh);
  const lines=C.section(mesh,0,5);
  assert.equal(lines.length,2);
  assert(lines.flat().every(p=>p[0]===5&&p[2]===8));
  const ys=[...new Set(lines.flat().map(p=>p[1]))].sort((a,b)=>a-b);
  assert.equal(ys.length,3);
  ys.forEach((y,i)=>close(y,[-50,5,50][i]));
  assert.equal(C.section(mesh,2,8).length,4);
  assert.equal(C.section(mesh,1,-50).length,1);
  assert.equal(C.section(mesh,0,51).length,0);
  assert.deepEqual(mesh,original);
  const edge={vertices:[0,0,0, 2,0,0, 0,1,2, 1,-2,-3],triangles:[0,1,2, 1,0,3]};
  assert.deepEqual(C.section(edge,2,0),[[[0,0,0],[2,0,0]]]);
  assert.deepEqual(C.section(edge,2,2),[]);
  assert.equal(C.section(edge,0,1).length,2);
});

test("MarginLab crown inspection excludes intaglio and shared rim and preserves geometry",()=>{
  const scan=Margin.fixture(),profiles=Margin.sample(scan,[0,0,0]);
  const mesh=Margin.crown(Margin.detect(profiles).ring,profiles,1.5);
  const vertices=mesh.vertices.slice(),triangles=mesh.triangles.slice();
  const outerStart=Margin.N*48+1,result={mesh,kind:"crown",outerStart,rimCount:Margin.N};
  const wall=C.thickness(result),clearance=C.clearance(mesh,plane(10),result);
  assert.equal(wall.count,vertices.length/3-outerStart);
  assert(wall.min>0&&wall.max>1);
  assert.equal(wall.coverage,1);
  assert(wall.values.slice(0,outerStart).every(Number.isNaN));
  assert.deepEqual(wall,C.thickness({mesh,kind:"crown"}));
  assert(clearance.count>0&&clearance.count<wall.count);
  assert.equal(clearance.coverage,1);
  assert(clearance.values.slice(0,outerStart).every(Number.isNaN));
  for(let i=outerStart;i<clearance.values.length;i++){
    const x=clearance.values[i];
    if(Number.isFinite(x))close(x,10-vertices[3*i+2]);
  }
  const slice=C.section(mesh,1,0);
  assert(slice.length>50&&slice.flat().every(p=>p[1]===0&&p.every(Number.isFinite)));
  assert.deepEqual(mesh.vertices,vertices);
  assert.deepEqual(mesh.triangles,triangles);
});

test("veneer, bridge and partial denture inspect only generated exterior vertices",()=>{
  const source=Shapes.fixture();
  for(const kind of ["veneer","bridge","rpd"]){
    const result=Shapes.generate(source,{kind}),v=result.mesh.vertices;
    const wall=C.thickness(result),clearance=C.clearance(result.mesh,plane(12),result);
    assert.equal(wall.count,v.length/6);
    assert(wall.min>0&&wall.max>wall.min);
    assert(clearance.count>0&&clearance.count<=wall.count);
    assert.equal(clearance.coverage,1);
    for(let i=0;i<v.length/3;i+=2){
      assert(Number.isNaN(wall.values[i])&&Number.isNaN(clearance.values[i]));
      const k=i*3+(kind==="veneer"?1:2);
      assert(wall.values[i+1]<=Math.abs(v[k+3]-v[k])+1e-5);
    }
  }
});

test("invalid frames and malformed geometry are rejected",()=>{
  assert.throws(()=>C.section(plane(1),3,0),/plane/);
  assert.throws(()=>C.section(plane(1),0,Infinity),/plane/);
  assert.throws(()=>C.clearance(null,plane(1)),/triangulated/);
  assert.throws(()=>C.clearance(plane(1),plane(NaN)),/coordinate/);
  assert.throws(()=>C.clearance(plane(1),{...plane(1),triangles:[0,2,-1]}),/triangle/);
  assert.throws(()=>C.thickness({mesh:plane(1),kind:"other"}),/restoration/);
  assert.throws(()=>C.thickness({mesh:plane(1),kind:"crown"}),/crown/);
  assert.throws(()=>C.thickness({mesh:plane(1),kind:"bridge"}),/fitting/);
});
