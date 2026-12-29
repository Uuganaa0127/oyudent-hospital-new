"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const vm=require("node:vm");
const fs=require("node:fs");
const Cast=require("./cad-cast");
const Export=require("./restoration-export");
const Crown=require("./cad-crown");
const Shapes=require("./restoration-shapes");
const Surface=require("./surface");

function sheet(x,y,z){
  return {vertices:[x,y,z,x+8,y,z,x+8,y+6,z,x,y+6,z],triangles:[0,1,2,0,2,3]};
}
function pair(a,b){
  return {vertices:[...a.vertices,...b.vertices],triangles:[...a.triangles,...b.triangles.map(i=>i+4)]};
}
function extent(mesh){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  const v=mesh.vertices;
  for(let i=0;i<v.length;i++){
    const axis=i%3;
    lo[axis]=Math.min(lo[axis],v[i]);hi[axis]=Math.max(hi[axis],v[i]);
  }
  return {lo,hi};
}
function verify(result){
  const {mesh,pitch,base,kind,floorZ}=result;
  assert.equal(kind,"cast");
  assert(pitch>0&&base>0);
  assert(mesh.triangles.length>0&&mesh.triangles.length<=84000*3);
  assert(mesh.normals.every(Number.isFinite)&&mesh.vertices.every(Number.isFinite));
  assert(Math.abs(extent(mesh).lo[2]-floorZ)<1e-5);
  let floor=0;
  for(let i=2;i<mesh.vertices.length;i+=3)if(Math.abs(mesh.vertices[i]-floorZ)<1e-5)floor++;
  assert(floor>10,"Many vertices must share the base plane");
  // This runs the STL-precision, single-component, manifold, winding,
  // volume, degeneracy and self-intersection checks on the actual cast.
  const bytes=Export.encode(mesh);
  assert.equal(bytes.length,84+mesh.triangles.length/3*50);
}
test("Rust cast preserves absolute coordinates, chooses the highest layer and adjusts base depth",()=>{
  const source=pair(sheet(103,-34.5,5.25),sheet(103,-34.5,7.125));
  const original=structuredClone(source);
  for(const base of [1,5.25,12]){
    const result=Cast.generate(source,{base,pitch:.25});
    assert.equal(result.engine,"Rust");
    assert.equal(result.base,base);
    assert.equal(result.pitch,.25);
    assert.equal(result.floorZ,5.25-base);
    const {lo,hi}=extent(result.mesh);
    assert.equal((lo[0]+hi[0])/2,107);
    assert.equal((lo[1]+hi[1])/2,-31.5);
    assert(Math.abs(hi[2]-7.125)<.05);
    verify(result);
  }
  assert.deepEqual(source,original);
});

test("the browser fallback produces the same geometry without a Rust runtime",()=>{
  const script=fs.readFileSync(require.resolve("./cad-cast"),"utf8");
  const fallback=vm.runInNewContext(script+"\n CadCast;",{Surface});
  const source=sheet(1,6,-8);
  const native=Cast.generate(source),js=fallback.generate(source);
  assert.equal(native.engine,"Rust");
  assert.equal(js.engine,"JS");
  assert.deepEqual(js.mesh.vertices,native.mesh.vertices);
  assert.deepEqual(js.mesh.triangles,native.mesh.triangles);
  verify(js);
});

test("a prepared arch segment and a full synthetic arch give bounded, exportable study casts",()=>{
  for(const mesh of [Crown.fixture().mesh,Shapes.fixture()]){
    const original=mesh.vertices.slice(),before=extent(mesh);
    const cast=Cast.generate(mesh,{pitch:.15,base:3});
    assert.equal(cast.engine,"Rust");
    assert(cast.pitch>.15,"Large scans should adapt their resolution to the face budget.");
    assert.equal(cast.floorZ,before.lo[2]-3);
    assert.deepEqual(mesh.vertices,original);
    const after=extent(cast.mesh);
    for(let axis=0;axis<2;axis++){
      assert(Math.abs(after.lo[axis]-before.lo[axis])<=2*cast.pitch);
      assert(Math.abs(after.hi[axis]-before.hi[axis])<=2*cast.pitch);
    }
    verify(cast);
  }
});

test("disconnected projections and invalid settings cannot silently produce a cast",()=>{
  const scan=sheet(0,0,2);
  assert.throws(()=>Cast.generate(pair(scan,sheet(20,20,3))),/islands/);
  for(const base of [0,NaN,12.001])assert.throws(()=>Cast.generate(scan,{base}),/base/);
  for(const pitch of [.1,NaN,1.01])assert.throws(()=>Cast.generate(scan,{pitch}),/pitch/);
  assert.throws(()=>Cast.generate(null),/triangulated/);
  assert.throws(()=>Cast.generate({...scan,triangles:[0,1,9]}),/triangle/);
  assert.throws(()=>Cast.generate(sheet(0,0,Infinity)),/coordinate/);
  assert.throws(()=>Cast.generate({vertices:[0,0,0,0,5,1,0,10,0],triangles:[0,1,2]}),/orientation/);
});
