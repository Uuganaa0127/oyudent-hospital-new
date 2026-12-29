"use strict";
// Offline tooth libraries in +Z work coordinates (millimetres). Store all
// vertices and triangles. Recompute normals and crown profiles on each read.
// No paths, texture lookups, scripts or executable serialization.
const CadLibrary=(()=>{
  const node=typeof module!=="undefined";
  const surface=node?require("./surface"):Surface,crown=node?require("./cad-crown"):CadCrown;
  const limits=Object.freeze({bytes:64*1024*1024,items:32,vertices:2000000,faces:2000000,
    name:56,source:1024,license:8192,meta:65536});
  const utf8=new TextEncoder(),magic=utf8.encode("OYULIB01"),header=28,entry=16;
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const array=a=>Array.isArray(a)||ArrayBuffer.isView(a)&&Number.isInteger(a.length);
  function text(value,key){
    const optional=key!=="name";
    if(optional&&value===undefined)return "";
    const message=optional?"Invalid library "+key+".":"Use a library name and tooth labels of 1–56 characters.";
    check(typeof value==="string"&&value.length<=limits.meta,message);
    const s=value.trim().normalize("NFC");
    check((s||optional)&&Array.from(s).length<=limits[key]&&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ud800-\udfff\u202a-\u202e\u2066-\u2069<>]/u.test(s)&&
      (optional||!/[\r\n\t]/.test(s)),message);
    return s;
  }
  function count(n){
    check(Number.isInteger(n)&&n>0&&n<=limits.items,"Choose 1–32 teeth for the library.");
  }
  function size(rows,meta){
    count(rows.length);
    check(meta<=limits.meta,"Too much library metadata.");
    let total=header+entry*rows.length+meta+4;
    const used=new Set();
    for(const {fdi,n,t} of rows){
      check(Number.isInteger(fdi)&&/^[1-4][1-8]$/.test(String(fdi)),"Choose a valid permanent FDI tooth number.");
      check(!used.has(fdi),"Duplicate FDI tooth "+fdi+".");
      used.add(fdi);
      check(Number.isInteger(n)&&Number.isInteger(t)&&n>=3&&n<=limits.vertices&&t>=1&&t<=limits.faces,
        "Invalid library mesh size for tooth "+fdi+".");
      total+=12*(n+t);
    }
    check(total<=limits.bytes,"A tooth library must fit in 64 MiB.");
    return total;
  }
  function describe(name,items,info){
    check(Array.isArray(items),"Expected a list of library teeth.");
    count(items.length);
    const names=[text(name,"name"),text(info?.source,"source"),text(info?.license,"license")];
    const rows=Array.from(items,item=>{
      const {vertices:v,triangles:t}=item?.mesh||{};
      check(array(v)&&array(t),"Choose a triangulated mesh for each library tooth.");
      const label=text(item.label,"name");
      names.push(label);
      return {fdi:item.fdi,n:v.length/3,t:t.length/3,v,tri:t};
    });
    const strings=names.map(s=>utf8.encode(s));
    return {rows,strings,names,total:size(rows,strings.reduce((s,b)=>s+b.length,0))};
  }
  function geometry({fdi,n,t,v,tri}){
    // Surface.fromTriangles makes its own independent copy when assembling a
    // library. Reuse already-canonical input buffers during validation.
    const vertices=v instanceof Float32Array?v:new Float32Array(3*n);
    const triangles=tri instanceof Uint32Array?tri:new Uint32Array(3*t),used=new Uint8Array(n);
    const invalid="Invalid mesh for tooth "+fdi+". ";
    let z0=Infinity,z1=-Infinity;
    for(let i=0;i<vertices.length;i++){
      const x=v[i];
      check(Number.isFinite(x)&&Math.abs(x)<=100000,invalid+"Check scan coordinates.");
      if(vertices!==v)vertices[i]=x;
      if(i%3===2){z0=Math.min(z0,x);z1=Math.max(z1,x)}
    }
    check(z1-z0<=64,invalid+"Use millimetres and a single tooth.");
    for(let i=0;i<triangles.length;i++){
      const id=tri[i];
      check(Number.isInteger(id)&&id>=0&&id<n,invalid+"Invalid triangle index.");
      if(triangles!==tri)triangles[i]=id;
      used[id]=1;
    }
    check(!used.includes(0),invalid+"Remove unreferenced vertices.");
    // Open scanned surfaces are valid donors. Reject collapsed triangles at
    // the file's actual precision, including distinct float64 points that merge.
    for(let i=0;i<triangles.length;i+=3){
      const a=3*triangles[i],b=3*triangles[i+1],c=3*triangles[i+2];
      const x=vertices[b]-vertices[a],y=vertices[b+1]-vertices[a+1],z=vertices[b+2]-vertices[a+2];
      const u=vertices[c]-vertices[a],w=vertices[c+1]-vertices[a+1],h=vertices[c+2]-vertices[a+2];
      check(y*h!==z*w||z*u!==x*h||x*w!==y*u,invalid+"Degenerate triangle.");
    }
    const mesh={vertices,triangles};
    try{return {mesh,reference:crown.reference(mesh)}}
    catch(e){throw Error(invalid+e.message)}
  }
  function assemble(names,rows,get){
    const [name,source,license]=names;
    const items=rows.map((row,i)=>{
      const {mesh,reference}=geometry(get(row)),{vertices,triangles}=mesh;
      return {fdi:row.fdi,label:names[3+i],mesh:surface.fromTriangles(vertices,triangles,[239,226,202]),reference};
    });
    const pack={name,items};
    if(source)pack.source=source;
    if(license)pack.license=license;
    return pack;
  }
  function create(name,items,info){
    const {names,rows}=describe(name,items,info);
    return assemble(names,rows,row=>row);
  }

  // Standard CRC-32 over all preceding bytes. This detects transfer damage,
  // not authenticity. All dimensions, text and geometry are checked separately.
  const table=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
    return n;
  });
  function crc(bytes){
    let n=0xffffffff;
    for(let i=0;i<bytes.length-4;i++)n=table[(n^bytes[i])&255]^(n>>>8);
    return (n^0xffffffff)>>>0;
  }
  // Little endian: magic, total, count, name/source/license byte lengths,
  // then one (FDI, label bytes, vertex count, face count) per tooth. UTF-8
  // strings precede the float32 XYZ / uint32 triangle arrays for each tooth.
  function encode(pack){
    const {rows,strings,total}=describe(pack?.name,pack?.items,pack);
    const bytes=new Uint8Array(total),view=new DataView(bytes.buffer);
    let at=magic.length;
    const u32=n=>{view.setUint32(at,n,true);at+=4};
    bytes.set(magic);
    u32(total);u32(rows.length);
    for(const s of strings.slice(0,3))u32(s.length);
    rows.forEach(({fdi,n,t},i)=>{u32(fdi);u32(strings[i+3].length);u32(n);u32(t)});
    for(const s of strings){bytes.set(s,at);at+=s.length}
    for(const row of rows){
      const {mesh}=geometry(row);
      for(const x of mesh.vertices){view.setFloat32(at,x,true);at+=4}
      for(const id of mesh.triangles)u32(id);
    }
    u32(crc(bytes));
    return bytes;
  }
  function decode(input){
    check(input instanceof ArrayBuffer||ArrayBuffer.isView(input),"Expected an .oylib file.");
    const bytes=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
    check(bytes.length>=header+4&&bytes.length<=limits.bytes&&magic.every((x,i)=>bytes[i]===x),
      "Unsupported, oversized or truncated .oylib file.");
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    let at=magic.length;
    const u32=()=>{const n=view.getUint32(at,true);at+=4;return n};
    const total=u32(),quantity=u32(),lengths=[u32(),u32(),u32()];
    count(quantity);
    check(total===bytes.length&&total>=header+quantity*entry+4,"Invalid library length.");
    const rows=Array.from({length:quantity},()=>{
      const fdi=u32();lengths.push(u32());return {fdi,n:u32(),t:u32()};
    });
    check(total===size(rows,lengths.reduce((a,b)=>a+b,0)),"Invalid library length.");
    check(view.getUint32(total-4,true)===crc(bytes),"Library checksum failed.");
    const decoder=new TextDecoder("utf-8",{fatal:true});
    const names=lengths.map((n,i)=>{
      let value;
      try{value=decoder.decode(bytes.subarray(at,at+n))}
      catch{throw Error("Invalid UTF-8 library metadata.")}
      at+=n;
      return text(value,i===1?"source":i===2?"license":"name");
    });
    return assemble(names,rows,row=>{
      const v=new Float32Array(3*row.n),tri=new Uint32Array(3*row.t);
      for(let i=0;i<v.length;i++){v[i]=view.getFloat32(at,true);at+=4}
      for(let i=0;i<tri.length;i++)tri[i]=u32();
      return {...row,v,tri};
    });
  }
  // Capture only the exterior, omitting the shared margin and all internal
  // faces. Recenter it so a pack doesn't contain placement or case metadata.
  function exterior(result){
    check(result?.kind==="crown"&&Number.isInteger(result.outerStart)&&result.outerStart>0,
      "Generate a full crown before capturing its exterior.");
    const {vertices,triangles}=result.mesh,first=result.outerStart;
    const v=vertices.slice(first*3),t=[];
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<v.length;i++){lo[i%3]=Math.min(lo[i%3],v[i]);hi[i%3]=Math.max(hi[i%3],v[i])}
    for(let i=0;i<v.length;i++)v[i]-=(lo[i%3]+hi[i%3])/2;
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i]-first,b=triangles[i+1]-first,c=triangles[i+2]-first;
      if(a>=0&&b>=0&&c>=0)t.push(a,b,c);
    }
    return surface.fromTriangles(v,Uint32Array.from(t),[239,226,202]);
  }
  return Object.freeze({create,encode,decode,exterior,limits});
})();
if(typeof module!=="undefined")module.exports=CadLibrary;
