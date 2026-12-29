"use strict";
// Import plain FDI-labelled ZIP files entirely in memory. Archive paths are
// never opened or written. Only individual tooth meshes are decompressed.
const CadZip=(()=>{
  const node=typeof module!=="undefined";
  const catalog=node?require("./cad-catalog"):CadCatalog;
  const reader=node?require("./cad-import"):CadImport,library=node?require("./cad-library"):CadLibrary;
  const limits=Object.freeze({bytes:128*1024*1024,expanded:128*1024*1024,entries:1024});
  const labels=["","Central incisor","Lateral incisor","Canine","First premolar","Second premolar",
    "First molar","Second molar","Third molar"];
  const check=(ok,msg="Invalid or truncated ZIP directory.")=>{if(!ok)throw Error(msg)};
  const table=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
    return n;
  });
  function crc(bytes){
    let c=0xffffffff;
    for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);
    return (c^0xffffffff)>>>0;
  }

  function directory(bytes){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    let end=-1;
    // The optional archive comment is at most 65,535 bytes long.
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
      if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break}
    }
    check(end>=0);
    const count=u16(end+10),base=u32(end+16);
    check(!u16(end+4)&&!u16(end+6)&&u16(end+8)===count&&count<=limits.entries&&
      base+u32(end+12)===end,"Use a single plain ZIP with at most 1,024 entries. ZIP64 is unsupported.");
    const utf8=new TextDecoder("utf-8",{fatal:true}),legacy=new TextDecoder("windows-1252");
    const records=[],meshes=[],used=new Set();
    let pos=base,total=0;
    for(let i=0;i<count;i++){
      const p=pos;
      check(p+46<=end&&u32(p)===0x02014b50);
      const flags=u16(p+8),method=u16(p+10),checksum=u32(p+16),packed=u32(p+20),size=u32(p+24);
      const length=u16(p+28),local=u32(p+42);
      pos+=46+length+u16(p+30)+u16(p+32);
      check(length>0&&length<=4096&&pos<=end&&!u16(p+34)&&local+30<=base);
      check(!(flags&~0x080e),"Encrypted or unsupported ZIP entries. Use an unencrypted ZIP.");
      check(size!==0xffffffff&&packed!==0xffffffff,"ZIP64 is unsupported.");
      const nameBytes=bytes.subarray(p+46,p+46+length);
      let name;
      try{name=utf8.decode(nameBytes)}
      catch{check(!(flags&0x800),"Invalid ZIP filename.");name=legacy.decode(nameBytes)}
      const parts=name.replace(/\\/g,"/").split("/"),file=parts.at(-1);
      check(parts[0]&&!parts.includes("..")&&!/[:\0-\x1f]/.test(name),"Unsafe ZIP path.");

      // Validate local and central records together before consuming bytes.
      check(u32(local)===0x04034b50&&u16(local+6)===flags&&u16(local+8)===method&&u16(local+26)===length);
      const start=local+30+length+u16(local+28),stop=start+packed;
      check(stop<=base&&nameBytes.every((b,k)=>b===bytes[local+30+k]));
      const matches=at=>at+12<=base&&u32(at)===checksum&&u32(at+4)===packed&&u32(at+8)===size;
      let last=stop;
      if(flags&8){
        // Streaming ZIP writers store sizes after the data. Both signed and
        // unsigned data descriptors are valid.
        if(matches(stop))last+=12;
        else{
          check(stop+16<=base&&u32(stop)===0x08074b50&&matches(stop+4),"Invalid ZIP data descriptor.");
          last+=16;
        }
      }else check(matches(local+14),"Inconsistent ZIP sizes or CRC.");
      records.push({local,last});
      const study=catalog.record(file);
      if((!study&&!/\.(stl|obj|ply)$/i.test(file))||parts.includes("__MACOSX")||file.startsWith("._"))continue;
      if(study)check(size===study.bytes,"A catalog file has changed. Choose the unchanged source ZIP or install the offline copy.");
      const mode=u16(p+40)&0xf000;
      check(!mode||mode===0x8000,"Only regular tooth mesh files can be imported.");
      check(method===0||method===8,"Use ZIP storage or DEFLATE compression for tooth meshes.");
      check(method!==0||packed===size,"Invalid stored ZIP length.");
      total+=size;
      check(size>0&&packed>0&&total<=limits.expanded,"Choose nonempty meshes totalling up to 128 MiB uncompressed.");
      const ids=[...file.replace(/\.[^.]+$/,"").matchAll(/(?:^|[^0-9])([1-4][1-8])(?=$|[^0-9])/g)];
      check(study||ids.length===1,"Use one FDI number per mesh filename, such as 16.stl or Molar_26.obj.");
      const fdi=study?.fdi||Number(ids[0][1]);
      check(!used.has(fdi),"Duplicate FDI "+fdi+" in ZIP. Use one mesh per tooth.");
      used.add(fdi);
      meshes.push({fdi,file,method,start,stop,size,checksum,study:!!study});
    }
    check(pos===end);
    records.sort((a,b)=>a.local-b.local);
    check(records.every((r,i)=>!i||records[i-1].last<=r.local),"Overlapping ZIP entries.");
    check(meshes.length,"No FDI tooth meshes found. Choose a ZIP containing STL, OBJ or PLY files.");
    check(meshes.every(m=>m.study===meshes[0].study),"Import the Dundee source files and your own meshes in separate packs.");
    return meshes;
  }

  async function inflate(data,size){
    let codec;
    try{codec=new DecompressionStream("deflate-raw")}
    catch{throw Error("This device cannot inflate ZIPs. Use a stored ZIP or import the individual meshes.")}
    // Limit compressed input per pull so malformed streams cannot expand the
    // entire archive before the declared output size has been checked.
    let offset=0;
    const stream=new ReadableStream({
      pull(controller){
        if(offset===data.length){controller.close();return}
        const next=Math.min(data.length,offset+8192);
        controller.enqueue(data.subarray(offset,next));offset=next;
      }
    }).pipeThrough(codec).getReader();
    const out=new Uint8Array(size);
    let at=0;
    try{
      while(true){
        const {value,done}=await stream.read();
        if(done)break;
        if(value.length>size-at)throw Error();
        out.set(value,at);at+=value.length;
      }
      if(at!==size)throw Error();
      return out;
    }catch{
      await stream.cancel().catch(()=>{});
      throw Error("Damaged ZIP or incorrect expanded mesh size.");
    }finally{stream.releaseLock()}
  }
  async function read(input,fileName,axis="+Z"){
    check((input instanceof ArrayBuffer||ArrayBuffer.isView(input))&&input.byteLength<=limits.bytes,
      "Choose a ZIP file up to 128 MiB.");
    check(typeof fileName==="string"&&fileName.length<=4096,"Choose a named ZIP file.");
    check(typeof axis==="string"&&/^[+-][XYZ]$/.test(axis),"Select a valid bite axis.");
    const name=fileName.split(/[\\/]/).at(-1).replace(/\.zip$/i,"").trim();
    const bytes=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
    const items=[],catalogIDs=[];
    let total=0;
    for(const {fdi,file,method,start,stop,size,checksum,study} of directory(bytes)){
      const data=bytes.subarray(start,stop),raw=method===8?await inflate(data,size):data;
      check(crc(raw)===checksum,"ZIP CRC failed for tooth "+fdi+".");
      if(study){catalogIDs.push(await catalog.verify(file,raw));continue}
      const source=reader.read(raw,file).mesh;
      total+=source.vertices.byteLength+source.triangles.byteLength;
      check(total<=library.limits.bytes,"Split the ZIP into smaller libraries of up to 64 MiB each.");
      const mesh=axis==="+Z"?source:reader.orient(source,axis);
      items.push({fdi,label:labels[fdi%10],mesh:{vertices:mesh.vertices,triangles:mesh.triangles}});
    }
    return catalogIDs.length?catalog.subset(catalogIDs):library.create(name,items);
  }
  return Object.freeze({read,limits});
})();
if(typeof module!=="undefined")module.exports=CadZip;
