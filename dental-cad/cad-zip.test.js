"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),zlib=require("node:zlib");
const CadZip=require("./cad-zip"),library=require("./cad-library"),importer=require("./cad-import");
const obj="v 0 0 1\nv 6 0 2\nv 6 6 1\nv 0 6 0\nf 1 2 3 4\n";
const ply="ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\n"+
  "element face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 1\n6 0 2\n6 6 1\n0 6 0\n4 0 1 2 3\n";
const stl=Buffer.alloc(184);
stl.writeUInt32LE(2,80);
for(const [i,point] of [[0,0,1],[6,0,2],[6,6,1],[6,6,1],[0,6,0],[0,0,1]].entries())
  point.forEach((value,k)=>stl.writeFloatLE(value,96+50*Math.floor(i/3)+12*(i%3)+4*k));

// Build standard little-endian local/central headers using only Node test
// utilities. The production importer has no dependency on node:zlib.
function zip(entries,comment=""){
  const locals=[],directory=[];
  let offset=0;
  for(const entry of entries){
    const {name,method=8,descriptor=0,flags=0x800,mode=0x81a4}=entry;
    const path=Buffer.from(name),data=Buffer.from(entry.data??obj);
    const packed=method===8?zlib.deflateRawSync(data):data;
    const sizes=Buffer.alloc(12);
    sizes.writeUInt32LE(entry.crc??zlib.crc32(data));
    sizes.writeUInt32LE(packed.length,4);sizes.writeUInt32LE(entry.size??data.length,8);
    const local=Buffer.alloc(30),central=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);
    local.writeUInt16LE(flags|(descriptor?8:0),6);local.writeUInt16LE(method,8);
    local.writeUInt16LE(path.length,26);if(!descriptor)sizes.copy(local,14);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(0x0314,4);
    local.copy(central,6,4,30);sizes.copy(central,16);
    central.writeUInt16LE(mode,40);central.writeUInt32LE(offset,42);
    const desc=Buffer.alloc(descriptor);
    if(descriptor===16)desc.writeUInt32LE(0x08074b50);
    if(descriptor)sizes.copy(desc,descriptor-12);
    locals.push(local,path,packed,desc);directory.push(central,path);
    offset+=local.length+path.length+packed.length+desc.length;
  }
  const body=Buffer.concat(directory),tail=Buffer.alloc(22),text=Buffer.from(comment);
  tail.writeUInt32LE(0x06054b50);
  tail.writeUInt16LE(entries.length,8);tail.writeUInt16LE(entries.length,10);
  tail.writeUInt32LE(body.length,12);tail.writeUInt32LE(offset,16);tail.writeUInt16LE(text.length,20);
  return Buffer.concat([...locals,body,tail,text]);
}

test("stored STL, streamed DEFLATE OBJ/PLY and nested paths produce a verified, reusable tooth pack",async()=>{
  const bytes=zip([
    {name:"Оюудент/",data:"",method:0,mode:0x41ed},
    {name:"Оюудент/16.STL",method:0,data:stl},
    {name:"Оюудент/Molar_26.obj",descriptor:16},
    {name:"left\\FDI31.ply",descriptor:12,data:ply},
    {name:"__MACOSX/._16.stl",data:"metadata"},
    {name:"preview.png",data:"not a mesh",crc:0},
    {name:"readme.txt",data:"text ignored"},
    {name:"nested.zip",data:zip([{name:"44.obj"}])}
  ],"ZIP comment");
  const view=Buffer.concat([Buffer.alloc(3),bytes,Buffer.alloc(7)]).subarray(3,-7);
  const pack=await CadZip.read(view,"C:\\fakepath\\Шүд.ZIP");
  assert.equal(pack.name,"Шүд");
  assert.deepEqual(pack.items.map(i=>i.fdi),[16,26,31]);
  assert.deepEqual(pack.items.map(i=>i.label),["First molar","First molar","Central incisor"]);
  assert.ok(pack.items.every(i=>i.reference.coverage===1&&i.mesh.triangles.length===6));
  assert.deepEqual(library.decode(library.encode(pack)),pack);
});

test("apply the requested bite axis before extraction and handle inputs spanning stream chunks",async()=>{
  const noise=Array.from({length:12000},(_,i)=>"# "+Math.sin(i)).join("\n");
  const bytes=zip([{name:"14.obj",data:noise+"\n"+obj}]);
  assert.ok(bytes.length>8192);
  const pack=await CadZip.read(Uint8Array.from(bytes).buffer,"Lower.zip","-Z");
  const mesh=importer.orient(importer.read(Buffer.from(obj),"14.obj").mesh,"-Z");
  assert.deepEqual(pack.items[0].mesh.vertices,mesh.vertices);
  assert.deepEqual(pack.items[0].mesh.triangles,mesh.triangles);
  await assert.rejects(CadZip.read(bytes,"Lower.zip","+A"),/axis/);
});

test("ignore non-mesh documents but reject unsafe paths, unsupported methods and ambiguous FDI",async()=>{
  const invalid=(row,pattern)=>assert.rejects(CadZip.read(zip([row]),"test.zip"),pattern);
  await invalid({name:"readme.txt"},/No FDI/);
  for(const name of ["molar.stl","16-26.obj","all/2026.stl","29.ply","16/a.obj"])
    await invalid({name},/FDI/);
  for(const name of ["../16.obj","X:\\16.obj","/16.obj","path/..\\16.obj","16\0.obj"])
    await invalid({name},/Unsafe/);
  await invalid({name:"16.obj",mode:0xa1ff},/regular/);
  await invalid({name:"16.obj",method:12},/DEFLATE/);
  await invalid({name:"16.obj",flags:1},/Encrypted/);
  await invalid({name:"16.obj",data:"not a mesh"},/triangles/);
  await assert.rejects(CadZip.read(zip([{name:"16.obj"},{name:"teeth/FDI16.ply"}]),"test.zip"),/Duplicate/);
});

test("check declared and actual expanded bytes, CRC and local records before accepting an archive",async()=>{
  const invalid=(row,pattern)=>assert.rejects(CadZip.read(zip([{name:"16.obj",...row}]),"test.zip"),pattern);
  await invalid({size:CadZip.limits.expanded+1},/128 MiB/);
  await invalid({size:0xffffffff},/ZIP64/);
  await invalid({size:1,method:0},/length/);
  await invalid({size:obj.length+1},/expanded/);
  await invalid({size:1,data:Buffer.alloc(128*1024)},/expanded/);
  for(const method of [0,8])await invalid({crc:7,method},/CRC/);
  const bytes=zip([{name:"16.obj",descriptor:16}]);
  for(const offset of [0,30,bytes.length-22-46-6-1]){
    const copy=bytes.slice().map((x,i)=>x^(i===offset?1:0));
    await assert.rejects(CadZip.read(copy,"test.zip"),/ZIP/);
  }
  await assert.rejects(CadZip.read(bytes.subarray(0,-1),"test.zip"),/truncated ZIP/);
  await assert.rejects(CadZip.read(Buffer.alloc(8),"test.zip"),/truncated ZIP/);
  const oversized=zip([{name:"16.obj"}]),end=oversized.length-22;
  oversized.writeUInt16LE(1025,end+8);oversized.writeUInt16LE(1025,end+10);
  await assert.rejects(CadZip.read(oversized,"test.zip"),/1,024/);
});
