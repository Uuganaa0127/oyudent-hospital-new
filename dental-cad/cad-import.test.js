"use strict";
const assert=require("node:assert/strict"),test=require("node:test");
const Import=require("./cad-import"),Export=require("./restoration-export"),Studio=require("./restoration-studio");
const text=(s,ext)=>Import.read(new TextEncoder().encode(s).buffer,"scan."+ext);
const tetra={
  vertices:[10,20,-7,14,20,-7,10,23,-7,10,20,-1],
  triangles:[0,2,1,0,1,3,0,3,2,1,2,3]
};
const points=mesh=>{
  const result=[];
  for(let i=0;i<mesh.vertices.length;i+=3)result.push(mesh.vertices.slice(i,i+3).join(","));
  return result.sort();
};
test("binary STL preserves the original point set, including when the header starts with solid",()=>{
  const data=Export.encode(tetra);
  data.set(new TextEncoder().encode("solid ascii"));
  const {mesh,format,skipped,reduced}=Import.read(data.buffer,"molar.final.STL");
  assert.equal(format,"stl");
  assert.equal(skipped,0);assert.equal(reduced,false);
  assert.ok(mesh.vertices instanceof Float32Array&&mesh.triangles instanceof Uint32Array);
  assert.deepEqual(points(mesh),points(tetra));
  assert.equal(mesh.triangles.length,12);
  assert.throws(()=>Import.read(data.subarray(0,-1),"scan.stl"),/STL/);
  new DataView(data.buffer).setFloat32(96,Infinity,true);
  assert.throws(()=>Import.read(data,"scan.stl"),/coordinates/);
});

test("high resolution STL keeps every face and welds only identical positions",()=>{
  const n=275,count=n*n*2;
  const buffer=new ArrayBuffer(84+50*count),view=new DataView(buffer);
  view.setUint32(80,count,true);
  let i=84;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    for(const k of [0,1,3,0,3,2]){
      if((i-84)%50===0)i+=12;
      view.setFloat32(i,(x+(k&1))*.015,true);
      view.setFloat32(i+4,(y+(k>>1))*.015,true);
      i+=12;
      if((i-84)%50===48)i+=2;
    }
  }
  const {mesh}=Import.read(buffer,"scan.stl");
  assert.equal(mesh.triangles.length/3,count);
  assert.equal(mesh.vertices.length/3,(n+1)**2);
  assert.equal(mesh.normals[2],1);
});

test("ASCII STL counts zero-area faces separately, compacts orphans and rejects incomplete facets",()=>{
  const facet=(a,b,c)=>["facet normal 0 0 0","outer loop","vertex "+a,"vertex "+b,
    "vertex "+c,"endloop","endfacet"].join("\r\n");
  const source=["solid die",facet("0 0 0","1 0 0","0 1 0"),facet("0 0 0","9 9 9","9 9 9"),
    facet("1 0 0","1e0 1 0","-0 1 0"),"endsolid die"].join("\n").toUpperCase();
  const {mesh,skipped}=text(source,"stl");
  assert.equal(skipped,1);
  assert.deepEqual(Array.from(mesh.triangles),[0,1,2,1,3,2]);
  assert.equal(mesh.vertices.length,12);
  assert.throws(()=>text(source.replace("ENDFACET",""),"stl"),/truncated/);
  assert.throws(()=>text(source.replace("1E0","NaN"),"stl"),/numeric/);
});

test("OBJ relative indices, texture indices, RGB and a concave boundary preserve winding and area",()=>{
  const source=[
    "mtllib ignored.mtl","v 99 99 99","v 0 0 1 255 0 0","v 3 0 1 0 127 0","v 3 3 1",
    "v 1 1 1","v 0 3 1","f -5/1/5 -4//1 -3/2 -2 -1  # die"
  ].join("\n");
  const {mesh:{vertices:v,triangles:t,rgb}}=text(source,"obj");
  assert.equal(v.length,15);assert.equal(t.length,9);
  assert.deepEqual(Array.from(rgb.slice(0,9)),[1,0,0,0,Math.fround(127/255),0,1,1,1]);
  let area=0;
  for(let i=0;i<t.length;i+=3){
    const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
    const twice=(v[b]-v[a])*(v[c+1]-v[a+1])-(v[b+1]-v[a+1])*(v[c]-v[a]);
    assert.ok(twice>0);area+=twice*.5;
  }
  assert.equal(area,6);
  const normalized=text("v 0 0 0 .5 0 1\nv 1 0 0\nv 0 1 0\nf 1 2 3","obj");
  assert.equal(normalized.mesh.rgb[0],.5);
  assert.throws(()=>text(source.replace("-2 -1","-2 0"),"obj"),/index/);
  assert.throws(()=>text(source.replace("-2 -1","-2 -7"),"obj"),/index/);
  assert.throws(()=>text(source.replace("-2 -1","-2 2.5"),"obj"),/face/);
});

const plyHeader=format=>[
  "ply","format "+format+" 1.0","comment Шүд","element vertex 4","property uchar red",
  "property double z","property float x","property float y","property uint8 green","property uchar blue",
  "element face 1","property uchar material","property list uchar uint vertex_indices",
  "property list uchar float texcoord","end_header",""
].join("\r\n");
const records=[[1,2,0,0,64,255],[2,2,10,0,128,255],[3,2,10,5,192,255],[4,2,0,5,0,255]];
const asciiBody=records.map(v=>v.join(" ")).join("\n")+"\n1 4 0 1 2 3 2 .5 .5";
function binaryPly(little){
  const header=Buffer.from(plyHeader(little?"binary_little_endian":"binary_big_endian"));
  const body=Buffer.alloc(4*19+27),v=new DataView(body.buffer,body.byteOffset,body.byteLength);
  let i=0;
  for(const [r,z,x,y,g,b] of records){
    v.setUint8(i++,r);v.setFloat64(i,z,little);i+=8;v.setFloat32(i,x,little);i+=4;
    v.setFloat32(i,y,little);i+=4;v.setUint8(i++,g);v.setUint8(i++,b);
  }
  v.setUint8(i++,1);v.setUint8(i++,4);
  for(let j=0;j<4;j++){v.setUint32(i,j,little);i+=4}
  v.setUint8(i++,2);v.setFloat32(i,.5,little);v.setFloat32(i+4,.5,little);
  return Buffer.concat([header,body]);
}
test("ASCII and binary PLY handle reordered fields, vertex colors, quads, extra lists and UTF-8 comments",()=>{
  const ascii=text(plyHeader("ascii")+asciiBody,"ply");
  assert.deepEqual(Array.from(ascii.mesh.vertices),[0,0,2,10,0,2,10,5,2,0,5,2]);
  assert.equal(ascii.mesh.triangles.length,6);
  assert.equal(ascii.mesh.rgb[0],Math.fround(1/255));
  assert.equal(ascii.mesh.rgb[4],Math.fround(128/255));
  for(const little of [true,false]){
    const data=binaryPly(little);
    const result=Import.read(data,"scan.PLY");
    assert.deepEqual(result,ascii);
    assert.throws(()=>Import.read(data.subarray(0,-1),"scan.ply"),/Truncated/);
  }
});

test("every working frame agrees with Jaw Studio and STL restores native coordinates",()=>{
  const {mesh}=Import.read(Export.encode(tetra),"scan.stl");
  const before=structuredClone(mesh);
  for(const axis of ["+X","-X","+Y","-Y","+Z","-Z"]){
    const oriented=Import.orient(mesh,axis),map=Studio.workingFrame(axis),inverse=Import.native(axis);
    for(let i=0;i<mesh.vertices.length;i+=3){
      const p=Array.from(mesh.vertices.subarray(i,i+3));
      assert.deepEqual(Array.from(oriented.vertices.subarray(i,i+3)),map(p));
      assert.deepEqual(inverse(map(p)),p);
    }
    const recomputed=require("./surface").fromTriangles(oriented.vertices,oriented.triangles,[0,0,0]);
    assert.ok(oriented.normals.every((n,i)=>Math.abs(n-recomputed.normals[i])<1e-6));
    const restored=Import.read(Export.encode(oriented,inverse),"scan.stl");
    assert.deepEqual(points(restored.mesh),points(mesh));
  }
  assert.deepEqual(mesh,before);
  assert.throws(()=>Import.orient(mesh,"X"),/axis/);
  assert.throws(()=>Import.native("+G"),/axis/);
});

test("reject invalid formats, oversized files, unsupported point clouds and broken PLY",()=>{
  assert.throws(()=>text("mesh","dcm"),/STL/);
  assert.throws(()=>Import.read({byteLength:Import.limits.bytes+1},"scan.stl"),/128 MiB/);
  assert.throws(()=>text("v 0 0 0\nv 1 0 0\nv 0 1 0","obj"),/triangles/);
  assert.throws(()=>text("v 0 0 0\nf 1 1 1","obj"),/triangles/);
  const source=plyHeader("ascii")+asciiBody;
  assert.throws(()=>text(source.replace("vertex 4","vertex 2000001"),"ply"),/count/);
  assert.throws(()=>text(source.replace("0 1 2 3 2","0 1 2 4 2"),"ply"),/index/);
  assert.throws(()=>text(source.replace("float x","float u"),"ply"),/XYZ/);
  assert.throws(()=>text(source.replace("uchar red","invalid red"),"ply"),/property/);
  assert.throws(()=>text(source.replace("0 1 2 3 2","0 1 2 3 5000"),"ply"),/integer/);
  assert.throws(()=>text(source+" 9","ply"),/record length/);
});
