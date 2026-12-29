"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const shapes=require("./restoration-shapes"),studio=require("./restoration-studio");
globalThis.Surface=require("./surface");
require("./restoration-trainer");

// This fixture deliberately uses two representations of the same scan. The
// binary STL path is only a test reference. Chair inference needs no file.
function stl({vertices,triangles}){
  const view=new DataView(new ArrayBuffer(84+50*triangles.length/3));
  view.setUint32(80,triangles.length/3,true);
  triangles.forEach((vertex,i)=>{
    const offset=84+Math.floor(i/3)*50+12+12*(i%3);
    for(let d=0;d<3;d++)view.setFloat32(offset+4*d,vertices[3*vertex+d],true);
  });
  return new Blob([view.buffer]);
}

test("registered oral scan matches the STL training projection at all three automatic sites",async()=>{
  const mesh=shapes.fixture(),prep=stl(mesh),original=mesh.vertices.slice();
  for(const kind of ["veneer","bridge","rpd"]){
    const proposal=shapes.generate(mesh,{kind});
    const {center:[cx,cy],size:[width,height]}=studio.box(proposal.mesh);
    const crop={cx,cy,width,height};
    const sample=CrownGeometry.prepareMesh(mesh,crop,kind);
    assert.deepEqual(sample,await CrownGeometry.prepare({prep,kind,...crop}));
    assert.ok(sample.prep.filter(Number.isFinite).length>300,kind);
    const {top,bottom}=CrownML.predict(CrownPractice[kind],sample);
    // Regression guard against a blank practice design, independent of fit.
    assert.ok(top.filter((z,i)=>Number.isFinite(z)&&Number.isFinite(bottom[i])&&z>=bottom[i]).length>100,kind);
  }
  assert.deepEqual(mesh.vertices,original);
});

test("registration, translation and upper bite inversion are applied exactly once",async()=>{
  const scan={mesh:shapes.fixture()};
  const mesh=studio.orient(scan,"-Z",([x,y,z])=>[x+4,y-7,10-z]);
  const crop={cx:4,cy:11,width:6,height:5};
  const sample=CrownGeometry.prepareMesh(mesh,crop,"veneer");
  const reference=await CrownGeometry.prepare({prep:stl(mesh),kind:"veneer",...crop});
  assert.deepEqual(sample,reference);
  assert.ok(sample.anchor<0);
});

test("in-memory inference rejects malformed, unsupported and unobserved regions",()=>{
  const crop={cx:0,cy:0,width:15,height:6};
  const vertices=[-12,-10,1,12,-10,1,0,10,1],triangles=[0,1,2];
  const mesh={vertices,triangles};
  for(const bad of [null,{}, {vertices:[],triangles},{vertices:vertices.slice(1),triangles},
    {vertices:[...vertices,NaN,0,1],triangles},{vertices,triangles:[0,1]},
    {vertices,triangles:[0,0,0]},{vertices,triangles:[0,.5,2]},
    {vertices,triangles:[0,1,3]},{vertices,triangles:[-1,1,2]}]){
    assert.throws(()=>CrownGeometry.prepareMesh(bad,crop,"bridge"),/unsupported/);
  }
  assert.throws(()=>CrownGeometry.prepareMesh(mesh,crop,"unknown"),/type/);
  assert.throws(()=>CrownGeometry.prepareMesh(mesh,null,"bridge"),/crop/);
  assert.throws(()=>CrownGeometry.prepareMesh(mesh,{...crop,cx:100},"bridge"),/coverage/);
});
