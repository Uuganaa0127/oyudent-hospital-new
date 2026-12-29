"use strict";
// Run with node --test dental-cad/mac/package.test.cjs. This builds the
// real launcher with a tiny test page. It never reads a saved CAD case.
const {test,before}=require("node:test");
const assert=require("node:assert/strict"),path=require("node:path");
const {createHash}=require("node:crypto");
const {crc32,inflateSync}=require("node:zlib");
const {compile,assemble,verify,verifyUniversal,unpack,zip,paths}=require("./package.cjs");
const {manifest,resource,seal,icon,exe}=paths;
const html=Buffer.from("<!doctype html><meta charset=utf-8><title>Oyudent CAD \u2014 packaging test</title>");
const hash=b=>createHash("sha256").update(b).digest();
let archive,entries,fat,info,resources;
before(()=>{
  archive=assemble(compile(path.join(__dirname,"application.rs")),html);
  entries=unpack(archive);
  fat=entries.get(exe);
  info=entries.get(manifest);
  resources=entries.get(seal);
});

test("app metadata, sealed resources and reproducible ZIP",()=>{
  const result=verify(archive,html);
  assert.equal(result.id,"com.oyudent.cad.studio");
  assert.equal(result.version,"0.4.0");
  assert.equal(result.studioSHA256,hash(html).toString("hex"));
  assert.equal(result.zipSHA256,hash(archive).toString("hex"));
  assert.deepEqual(result.architectures.map(a=>a.arch),["x86_64","arm64"]);
  assert.equal(entries.size,5);
  assert.deepEqual(zip(entries),archive);
  assert.match(info.toString(),/<key>CFBundleExecutable<\/key><string>OyudentCAD<\/string>/);
  assert.match(info.toString(),/<key>LSMinimumSystemVersion<\/key><string>14\.0<\/string>/);
  for(const name of [resource,icon]){
    const sealHash="<key>hash2</key><data>"+hash(entries.get(name)).toString("base64")+"</data>";
    assert.ok(resources.includes(sealHash));
  }
  assert.throws(()=>verify(archive,Buffer.from("unrelated")),/differs/);
});

test("ZIP uses Unix directories and an executable launcher",()=>{
  const damaged=Buffer.from(archive);
  let offset=archive.readUInt32LE(archive.length-6);
  const records=new Map();
  while(offset<archive.length-22){
    assert.equal(archive.readUInt32LE(offset),0x02014b50);
    assert.equal(archive[offset+5],3);
    const n=archive.readUInt16LE(offset+28);
    const name=archive.toString("utf8",offset+46,offset+46+n);
    const mode=archive.readUInt16LE(offset+40);
    records.set(name,mode);
    assert.equal(mode,name.endsWith("/")?0o40755:name===exe?0o100755:0o100644);
    if(name===exe)damaged.writeUInt16LE(0o100644,offset+40);
    offset+=46+n+archive.readUInt16LE(offset+30)+archive.readUInt16LE(offset+32);
  }
  assert.equal(records.size,10);
  assert.equal(records.get("Oyudent CAD.app/Contents/MacOS/OyudentCAD"),0o100755);
  assert.throws(()=>verify(damaged),/ZIP mode/);
});

test("Finder icon carries intact PNG records from 16 to 1024 pixels",()=>{
  const image=entries.get(icon),dimensions=[];
  for(let pos=8;pos<image.length;){
    const len=image.readUInt32BE(pos+4);
    assert.ok(len>=8+33&&pos+len<=image.length);
    const png=image.subarray(pos+8,pos+len);
    assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a");
    const width=png.readUInt32BE(16);
    assert.equal(png.readUInt32BE(20),width);
    dimensions.push(width);
    const types=[];
    for(let k=8;k<png.length;){
      const n=png.readUInt32BE(k),type=png.toString("ascii",k+4,k+8);
      assert.equal(png.readUInt32BE(k+8+n),crc32(png.subarray(k+4,k+8+n)));
      if(type==="IDAT")assert.equal(inflateSync(png.subarray(k+8,k+8+n)).length,width*(4*width+1));
      types.push(type);
      k+=12+n;
    }
    assert.deepEqual(types,["IHDR","IDAT","IEND"]);
    pos+=len;
  }
  assert.deepEqual(dimensions,[16,32,64,128,256,512,1024]);
});

test("both launchers resolve dynamic symbols through the expected system libraries",()=>{
  for(const pos of [8,28]){
    const off=fat.readUInt32BE(pos+8);
    const b=fat.subarray(off,off+fat.readUInt32BE(pos+12));
    const libraries=[null],imports=new Map();
    for(let k=32;k<32+b.readUInt32LE(20);k+=b.readUInt32LE(k+4)){
      const cmd=b.readUInt32LE(k);
      if(cmd===12){
        const start=k+b.readUInt32LE(k+8);
        libraries.push(b.toString("ascii",start,b.indexOf(0,start)));
      }
      if(cmd!==2)continue;
      const sym=b.readUInt32LE(k+8),n=b.readUInt32LE(k+12),strings=b.readUInt32LE(k+16);
      for(let i=0;i<n;i++){
        const item=sym+16*i,start=strings+b.readUInt32LE(item);
        if(b[item+4]===1)imports.set(b.toString("ascii",start,b.indexOf(0,start)),b[item+7]);
      }
    }
    for(const symbol of ["_dlopen","_dlsym","_dlclose","_exit"]){
      assert.equal(libraries[imports.get(symbol)],"/usr/lib/libSystem.B.dylib");
    }
    for(const symbol of ["_objc_msgSend","_class_addMethod","_sel_registerName","_objc_getClass"]){
      assert.equal(libraries[imports.get(symbol)],"/usr/lib/libobjc.A.dylib");
    }
    for(const name of ["Cocoa.framework/Cocoa","WebKit.framework/WebKit","Metal.framework/Metal",
      "addScriptMessageHandlerWithReply:contentWorld:name:","loadFileURL:allowingReadAccessToURL:"]){
      assert.ok(b.includes(name+"\0"),"Missing "+name);
    }
  }
});

test("each Mach-O contains a main entry point and complete SHA-256 page hashes",()=>{
  assert.equal(fat.readUInt32BE(0),0xcafebabe);
  assert.equal(fat.readUInt32BE(4),2);
  for(const [index,cpu] of [0x1000007,0x100000c].entries()){
    const arch=8+20*index,offset=fat.readUInt32BE(arch+8),size=fat.readUInt32BE(arch+12);
    assert.equal(offset%16384,0);
    const b=fat.subarray(offset,offset+size);
    assert.equal(b.readUInt32LE(0),0xfeedfacf);
    assert.equal(b.readUInt32LE(4),cpu);
    assert.equal(b.readUInt32LE(12),2);
    let entry,signature;
    for(let k=32;k<32+b.readUInt32LE(20);k+=b.readUInt32LE(k+4)){
      const cmd=b.readUInt32LE(k);
      if(cmd===0x80000028)entry=Number(b.readBigUInt64LE(k+8));
      if(cmd===0x1d)signature=b.readUInt32LE(k+8);
    }
    assert.ok(entry>32&&entry<signature);
    assert.equal(b.readUInt32BE(signature),0xfade0cc0);
    const dir=signature+b.readUInt32BE(signature+16);
    assert.equal(b.readUInt32BE(dir),0xfade0c02);
    assert.equal(b.readUInt32BE(dir+12),2);
    assert.equal(b.readUInt32BE(dir+32),signature);
    const hashes=dir+b.readUInt32BE(dir+16);
    const checkSlot=(i,data)=>assert.deepEqual(b.subarray(hashes+32*i,hashes+32*i+32),hash(data));
    checkSlot(-1,info);
    checkSlot(-3,resources);
    for(let p=0;p<signature;p+=4096)checkSlot(p/4096,b.subarray(p,Math.min(signature,p+4096)));
    for(const index of [entry,signature-1,hashes-64,hashes]){
      const changed=Buffer.from(fat);
      changed[offset+index]^=1;
      assert.throws(()=>verifyUniversal(changed,info,resources),/hash mismatch/);
    }
  }
});

test("resource and Info.plist changes fail even in a correctly recompressed ZIP",()=>{
  for(const key of [resource,manifest,icon,seal]){
    const files=new Map(entries),changed=Buffer.from(files.get(key));
    changed[changed.length-1]^=1;
    files.set(key,changed);
    assert.throws(()=>verify(zip(files)),/resource seal|Info\.plist/);
  }
  assert.throws(()=>verifyUniversal(fat,html,resources),/slot -1/);
  assert.throws(()=>verifyUniversal(fat,info,html),/slot -3/);
});
