"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {gunzipSync}=require("node:zlib");
const Surface=require("./surface"),CaseLayers=require("./case-layers");
const {decode}=require("./paired-arch");

function fixture(change=s=>s){
  const text=change(["ply","format binary_little_endian 1.0","comment test","element vertex 3",
    ...["x","y","z","nx","ny","nz"].map(name=>"property float "+name),
    "element face 1","property list uchar int vertex_indices","end_header",""].join("\n"));
  const header=new TextEncoder().encode(text);
  const buffer=new ArrayBuffer(header.length+3*24+13),view=new DataView(buffer);
  new Uint8Array(buffer).set(header);
  const points=[[1,2,3],[5,2,3],[1,5,3]];
  let offset=header.length;
  for(const p of points){
    for(const n of [...p,0,0,1]){view.setFloat32(offset,n,true);offset+=4;}
  }
  view.setUint8(offset++,3);
  for(const i of [0,1,2]){view.setInt32(offset,i,true);offset+=4;}
  return {buffer,view,start:header.length};
}
const matrix=[0,1,0,0, -1,0,0,0, 0,0,1,0, 7,-11,13,1];
const {buffer}=fixture();
const transform=Float32Array.from(matrix);
const arch=decode(buffer,transform,"upper");
transform.fill(0);
assert.equal(arch.educational,true);
assert(!arch.demo);
assert.deepEqual(arch.points,[[1,2,3],[5,2,3],[1,5,3]]);
assert.deepEqual(arch.center,[3,3.5,3]);
assert.equal(arch.extent,5);
assert.deepEqual(arch.registration([1,2,3]),[5,-10,16]);
assert.deepEqual(arch.aligned,[[5,-10,16],[5,-6,16],[2,-10,16]]);
assert.deepEqual([...arch.mesh.vertices],arch.points.flat());
assert.deepEqual([...arch.mesh.triangles],[0,1,2]);
assert.deepEqual([...arch.mesh.normals],[0,0,1,0,0,1,0,0,1]);
const sample=CaseLayers.build({mesh:arch.mesh,arches:{upper:arch}});
assert.deepEqual(sample.waiting,[]);
assert.equal(sample.mesh.sections[1].name,"oral-upper");
assert.deepEqual([...sample.mesh.vertices.slice(9)],arch.aligned.flat());

const browser=vm.createContext({Surface});
vm.runInContext(fs.readFileSync(require.resolve("./paired-arch"),"utf8"),browser);
const crlf=fixture(s=>s.replaceAll("\n","\r\n"));
assert.equal(browser.PairedArch.decode(crlf.buffer,matrix,"lower").extent,5);
assert.throws(()=>decode(buffer,matrix,"other"),/arch/);
for(const bad of [null,matrix.slice(1),matrix.map((v,i)=>i===12?NaN:v),
  matrix.map((v,i)=>i===3?1:v),matrix.map((v,i)=>i===1?2:v),matrix.map((v,i)=>i===10?-1:v)])
  assert.throws(()=>decode(buffer,bad,"upper"),/registration/);
for(const bad of [new ArrayBuffer(6_000_000),buffer.slice(0,-1),new Uint8Array([...new Uint8Array(buffer),0]).buffer,
  fixture(s=>s.replace("little","big")).buffer,fixture(s=>s.replace("float x","double x")).buffer,
  fixture(s=>s.replace("vertex 3","vertex 999999999")).buffer,fixture(s=>s.replace("face 1","face 999999999")).buffer])
  assert.throws(()=>decode(bad,matrix,"upper"),/example/i);
for(const edit of [
  ({view,start})=>view.setFloat32(start,NaN,true),
  ({view,start})=>view.setFloat32(start+12,Infinity,true),
  ({view,start})=>view.setFloat32(start+24,1,true),
  ({view,start})=>view.setUint8(start+72,4),
  ({view,start})=>view.setInt32(start+73,-1,true),
  ({view,start})=>view.setInt32(start+73,3,true),
  ({view,start})=>view.setInt32(start+73,2,true)
]){
  const data=fixture();edit(data);
  assert.throws(()=>decode(data.buffer,matrix,"lower"),/example/i);
}

// Optional local DenCT sample. Pass the directory containing the original
// scans.json, meta.json and two gzip-compressed PLY files as the first argument.
if(process.argv[2]){
  const read=name=>fs.readFileSync(path.join(process.argv[2],name));
  const meta=JSON.parse(read("meta.json")),scans=JSON.parse(read("scans.json")).scans;
  const arches={};
  for(const key of ["upper","lower"]){
    const entry=scans.find(s=>s.type===key+"Jaw");
    const raw=gunzipSync(read(key+"-jaw.ply.gz"),{maxOutputLength:5000000});
    const a=decode(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),entry.transform,key);
    arches[key]=a;
    assert.equal(a.mesh.triangles.length,entry.triangles*3);
    assert.equal(a.points.length,key==="upper"?30003:28919);
    assert(a.mesh.normals.every(Number.isFinite));
    const ranges=[0,1,2].map(i=>{
      const voxels=a.aligned.map(p=>Math.round((p[i]-meta.origin[i])/meta.spacing[i]));
      return [Math.min(...voxels),Math.max(...voxels)];
    });
    assert.deepEqual(ranges,key==="upper"?[[41,253],[16,228],[112,165]]:[[-3,265],[30,220],[47,113]]);
  }
  const result=CaseLayers.build({mesh:arch.mesh,arches});
  assert.deepEqual(result.waiting,[]);
  assert.deepEqual(result.mesh.sections.map(s=>s.name),["cbct-0","oral-upper","oral-lower"]);
  assert.equal(result.mesh.triangles.length/3,1+61142+58119);
  console.log("DenCT paired meshes and voxel bounds passed.");
}
console.log("Paired arch decoding, registration, case layers and malformed input checks passed.");
