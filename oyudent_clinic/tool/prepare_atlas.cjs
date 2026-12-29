"use strict";
// Offline asset preparation ONLY. No scans are read. Input is the public/models
// directory of Dental Scope. Pass the installed meshoptimizer 0.24 package as
// the second path. See HEAD-ATLAS.md for attribution and adaptation details.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const {strict: assert} = require("node:assert");
const crypto = require("node:crypto");
const models = path.resolve(process.argv[2]);
const tools = path.resolve(process.argv[3]);
const decoder = require(path.join(tools,"meshopt_decoder.js"));
const simplifier = require(path.join(tools,"meshopt_simplifier.js"));
const manifest = JSON.parse(fs.readFileSync(path.join(models,"manifest.json")));

function convert(file, {parts, blocks, hashes}, tooth = null) {
  const data = fs.readFileSync(path.join(models,file));
  assert.equal(data.toString("ascii",0,4),"glTF",file);
  assert.equal(data.readUInt32LE(4),2,file);
  assert.equal(data.readUInt32LE(8),data.length,file);
  hashes[file] = crypto.createHash("sha256").update(data).digest("hex");
  const end = 20 + data.readUInt32LE(12);
  const gltf = JSON.parse(data.subarray(20,end));
  if(tooth){
    const names = new Set(gltf.nodes.map(node=>node.name));
    assert.equal(names.size,gltf.nodes.length,`Duplicate tissue in ${file}`);
    for(const tissue of ["enamel","dentin-coronal","dentin-radicular","cementum","pdl","pulp-chamber"]){
      assert(names.has(`${tissue}-${tooth}`),`Missing ${tissue} in ${file}`);
    }
    assert(gltf.nodes.some(node=>node.name.startsWith("canal-")),`Missing canals in ${file}`);
    assert(gltf.nodes.every(node=>node.name.endsWith(`-${tooth}`)),`Unexpected tooth in ${file}`);
  }
  const bin = data.subarray(end+8);
  const views = gltf.bufferViews.map(view=>{
    const ext = view.extensions.EXT_meshopt_compression;
    const out = new Uint8Array(ext.count*ext.byteStride);
    decoder.decodeGltfBuffer(out,ext.count,ext.byteStride,
      bin.subarray(ext.byteOffset,ext.byteOffset+ext.byteLength),ext.mode,ext.filter);
    return out.buffer;
  });
  for(const node of gltf.nodes){
    assert(!node.rotation && !node.matrix && !node.children);
    assert.equal(gltf.meshes[node.mesh].primitives.length,1,node.name);
    const [shape] = gltf.meshes[node.mesh].primitives;
    const pos = gltf.accessors[shape.attributes.POSITION], face = gltf.accessors[shape.indices];
    assert(shape.mode===4 && pos.componentType===5122 && pos.normalized && face.componentType===5123);
    assert(gltf.bufferViews[pos.bufferView].byteStride===8);
    const xyz = new Int16Array(views[pos.bufferView],pos.byteOffset||0,pos.count*4);
    let idx = new Uint16Array(views[face.bufferView],face.byteOffset||0,face.count);
    // Convert Y-up centimetres to an independent LPS millimetre frame.
    const unpack = (i,k)=>10*(node.translation[k]+node.scale[k]*xyz[4*i+k]/32767);
    const positions = new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++)positions.set([unpack(i,0),-unpack(i,2),unpack(i,1)],3*i);
    // Preserve the small neurovascular structures and reduce dense surface meshes.
    const target = tooth ? 2000 : node.name.startsWith("tooth-") ? 4200 : 12000;
    if(file!=="neurovascular.glb" && idx.length>target*3){
      [idx]=simplifier.simplify(idx,positions,3,target*3,.003);
    }
    const remap = new Map(), points=[], indices=[];
    for(const old of idx){
      assert(old<pos.count);
      if(!remap.has(old)){
        remap.set(old,remap.size);
        for(let k=0;k<3;k++){
          const q=Math.round(100*positions[3*old+k]);
          assert(Math.abs(q)<32768);
          points.push(q);
        }
      }
      indices.push(remap.get(old));
    }
    const provenance=tooth ? "schematic" : manifest.meshes[node.name]?.provenance || "schematic";
    parts.push([node.name,remap.size,indices.length,provenance]);
    blocks.push(Buffer.from(Int16Array.from(points).buffer),Buffer.from(Uint16Array.from(indices).buffer));
  }
}

function writeBundle(file, name, {parts,hashes,blocks}){
  const bytes = zlib.deflateRawSync(Buffer.concat(blocks),{level:9}).toString("base64");
  const credits = name==="OyudentToothData" ? "BodyParts3D © DBCLS and Dental Scope" : "BodyParts3D © DBCLS, Z-Anatomy and Dental Scope";
  const code = `// ${credits}. Adapted geometry CC BY-SA 4.0. See HEAD-ATLAS.md.\n`+
    `globalThis.${name}=`+JSON.stringify({parts,hashes,bytes})+";\n";
  for(const folder of ["../web/jaw","../../cbct-jaw-studio"]){
    fs.writeFileSync(path.resolve(__dirname,folder,file),code);
  }
  console.log(file,parts.length,"surfaces,",parts.reduce((sum,p)=>sum+p[2]/3,0),"triangles,",Buffer.byteLength(code),"bytes");
  console.log(hashes);
}

async function pack(){
  assert.deepEqual([manifest.units,manifest.up,manifest.anterior,manifest.patientLeft],["cm","+Y","+Z","+X"]);
  await Promise.all([decoder.ready,simplifier.ready]);
  const head = {parts:[],blocks:[],hashes:{}};
  const teeth = {parts:[],blocks:[],hashes:{}};
  for(const file of ["context.glb","core.glb","neurovascular.glb"])convert(file,head);
  // Only read the 32 permanent teeth, ordered by FDI number.
  for(let quadrant=1;quadrant<=4;quadrant++){
    for(let position=1;position<=8;position++){
      const id = 10*quadrant+position;
      convert(`teeth/tooth-${id}.glb`,teeth,id);
    }
  }
  writeBundle("head-data.js","OyudentHeadData",head);
  writeBundle("head-teeth.js","OyudentToothData",teeth);
}
pack().catch(err=>{console.error(err);process.exitCode=1});
