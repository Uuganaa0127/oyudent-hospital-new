"use strict";
// Local, uncompressed CAD project. No paths, callbacks or external assets
// are resolved when loading. The CRC catches damage, not deliberate edits.
const CadFile=(()=>{
  const surface=typeof module==="undefined"?Surface:require("./surface.js");
  const limits=Object.freeze({bytes:256*1024*1024,meta:256*1024,vertices:2000000,faces:2000000});
  const magic=new TextEncoder().encode("OYUCAD01"),header=60;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const metaOK=m=>m&&typeof m==="object"&&!Array.isArray(m);
  const align=n=>4*Math.ceil(n/4);
  const table=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  function crc(bytes){
    let n=0xffffffff;
    for(let i=0;i<bytes.length-4;i++)n=table[(n^bytes[i])&255]^(n>>>8);
    return (n^0xffffffff)>>>0;
  }

  // Five little-endian u32s per mesh. Flags are restricted to the supported
  // formats. An absent opposing mesh is represented by five zeroes.
  function describe(mesh){
    if(mesh==null)return [0,0,0,0,0];
    const {vertices,triangles,rgb,moving,colors}=mesh;
    return [vertices?.length/3,triangles?.length/3,rgb==null?0:rgb instanceof Uint8Array?1:4,
      moving==null?0:1,colors?.length??0];
  }
  function meshBytes(desc,optional=false){
    if(optional&&desc.every(n=>n===0))return 0;
    const [n,t,r,m,c]=desc;
    check(desc.every(Number.isInteger)&&n>=3&&n<=limits.vertices&&t>=1&&t<=limits.faces&&
      [0,1,4].includes(r)&&(m===0||m===1)&&c>=0&&c<=256,"Invalid scan size or color format.");
    return 12*(n+t)+align(3*n*r)+align(n*m)+align(3*c);
  }
  function length(metaSize,design,scan,opposing){
    check(metaSize>=2&&metaSize<=limits.meta,"CAD metadata must fit in 256 KiB.");
    check(design===0||Number.isInteger(design)&&design>=3&&design<=limits.vertices,
      "Invalid restoration vertex count.");
    const total=header+align(metaSize)+meshBytes(scan)+meshBytes(opposing,true)+design*24+4;
    check(total<=limits.bytes,"CAD projects are limited to 256 MiB.");
    return total;
  }
  function coordinates(v){
    for(let i=0;i<v.length;i++)
      check(Number.isFinite(v[i])&&Math.abs(Math.fround(v[i]))<=1e5,"Invalid CAD coordinates.");
  }
  function validate(mesh,desc){
    const {vertices,triangles,rgb,moving,colors}=mesh,[n,,r,m,c]=desc;
    coordinates(vertices);
    for(let i=0;i<triangles.length;i++){
      const j=triangles[i];
      check(Number.isInteger(j)&&j>=0&&j<n,"Invalid scan triangle index.");
    }
    if(r){
      check(rgb.length===3*n,"Invalid vertex color count.");
      for(let i=0;i<rgb.length;i++)
        check(Number.isFinite(rgb[i])&&rgb[i]>=0&&rgb[i]<=(r===1?255:1),"Invalid vertex color.");
    }
    if(m){
      check(moving.length===n,"Invalid scan label count.");
      for(let i=0;i<n;i++)
        check(Number.isInteger(moving[i])&&moving[i]>=0&&moving[i]<256,"Invalid scan label.");
    }
    for(let i=0;i<c;i++){
      const row=colors[i];
      check(row?.length===3&&[0,1,2].every(k=>Number.isInteger(row[k])&&row[k]>=0&&row[k]<=255),
        "Invalid scan color palette.");
    }
  }

  function encode({meta,scan,opposing=null,base=null,final=null}){
    check(metaOK(meta),"Expected a CAD metadata object.");
    const json=JSON.stringify(meta,(_,v)=>{
      check(typeof v!=="number"||Number.isFinite(v),"Non-finite CAD metadata.");
      return v;
    });
    check(json?.length<=limits.meta&&json[0]==="{","Invalid or oversized CAD metadata.");
    const text=new TextEncoder().encode(json),a=describe(scan),b=describe(opposing);
    check(base===null&&final===null||base?.length>0&&base.length===final?.length,
      "Expected matching original and edited restoration vertices.");
    const design=base===null?0:base.length/3;
    const size=length(text.length,design,a,b);
    validate(scan,a);
    if(opposing)validate(opposing,b);
    if(design){coordinates(base);coordinates(final)}
    const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
    bytes.set(magic);
    let at=magic.length;
    function u32(n){view.setUint32(at,n,true);at+=4}
    function floats(v){for(let i=0;i<v.length;i++){view.setFloat32(at,v[i],true);at+=4}}
    function block(v){bytes.set(v,at);at+=align(v.length)}
    function write(mesh,desc){
      floats(mesh.vertices);
      for(const j of mesh.triangles)u32(j);
      if(desc[2]===4)floats(mesh.rgb);
      if(desc[2]===1)block(mesh.rgb);
      if(desc[3])block(mesh.moving);
      if(desc[4])block(Array.from(mesh.colors,c=>Array.from(c)).flat());
    }
    [size,text.length,design,...a,...b].forEach(u32);
    block(text);write(scan,a);
    if(opposing)write(opposing,b);
    if(design){floats(base);floats(final)}
    u32(crc(bytes));
    return bytes;
  }

  function decode(buffer){
    check(buffer instanceof ArrayBuffer||ArrayBuffer.isView(buffer),"Expected a CAD project file.");
    const bytes=ArrayBuffer.isView(buffer)?new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength):
      new Uint8Array(buffer);
    check(bytes.length>=header+4&&bytes.length<=limits.bytes&&magic.every((v,i)=>v===bytes[i]),
      "Unsupported, oversized or truncated CAD project.");
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    let at=magic.length;
    function u32(){const n=view.getUint32(at,true);at+=4;return n}
    const size=u32(),metaSize=u32(),design=u32(),a=Array.from({length:5},u32),b=Array.from({length:5},u32);
    // Validate every declared size and the full payload before allocating
    // typed geometry buffers, even if the saved file has a valid checksum.
    check(size===bytes.length&&size===length(metaSize,design,a,b),"Invalid CAD project length.");
    check(view.getUint32(size-4,true)===crc(bytes),"CAD project checksum failed.");
    function block(n){const result=bytes.slice(at,at+n);at+=align(n);return result}
    function floats(n){
      const out=new Float32Array(n);
      for(let i=0;i<n;i++){out[i]=view.getFloat32(at,true);at+=4}
      return out;
    }
    let meta;
    try{meta=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(block(metaSize)))}
    catch{throw Error("Unreadable CAD metadata.")}
    check(metaOK(meta),"Expected a CAD metadata object.");
    function read(desc){
      const [n,t,r,m,c]=desc;
      const vertices=floats(3*n),triangles=new Uint32Array(3*t);
      for(let i=0;i<triangles.length;i++)triangles[i]=u32();
      const rgb=r===4?floats(3*n):r===1?block(3*n):null,moving=m?block(n):null;
      const palette=block(3*c);
      const colors=Array.from({length:c},(_,i)=>Array.from(palette.subarray(3*i,3*i+3)));
      validate({vertices,triangles,rgb,moving,colors},desc);
      const mesh=surface.fromTriangles(vertices,triangles,colors[0]||[230,219,197]);
      if(rgb)mesh.rgb=rgb;
      if(moving)mesh.moving=moving;
      if(c)mesh.colors=colors;
      return mesh;
    }
    const scan=read(a),opposing=b[0]?read(b):null;
    const base=design?floats(3*design):null,final=design?floats(3*design):null;
    if(design){coordinates(base);coordinates(final)}
    return {meta,scan,opposing,base,final};
  }
  return Object.freeze({encode,decode,limits});
})();
if(typeof module!=="undefined")module.exports=CadFile;
