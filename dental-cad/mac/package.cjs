"use strict";
// Offline macOS app builder, using the LLVM linker supplied by rustc.
// Generates an ad hoc identity only. There is no developer certificate,
// Apple distribution signature, notarization, or change to security settings.
// Run "node dental-cad/mac/package.cjs --help" for paths.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process"),{createHash}=require("node:crypto");
const {deflateSync,deflateRawSync,inflateRawSync,crc32}=require("node:zlib");
const {parseArgs}=require("node:util");
const id="com.oyudent.cad.studio",version="0.4.0",bundle="Oyudent CAD.app",binary="OyudentCAD";
const base=bundle+"/Contents/",exe=base+"MacOS/"+binary;
const manifest=base+"Info.plist",seal=base+"_CodeSignature/CodeResources";
const resource=base+"Resources/studio.html",icon=base+"Resources/Studio.icns";
const destination="Oyudent-CAD-"+version+"-macOS-universal.zip";
const work=process.platform==="win32"?"C:/workspace":os.tmpdir();
const defaultHTML=path.join(work,"cad-desktop-win/payload/studio.dat");
const defaultZip=path.join(work,"oyudent-cad-release",destination);
const cpus=[{arch:"x86_64",target:"x86_64-apple-darwin",cpu:0x1000007,sub:3},
  {arch:"arm64",target:"aarch64-apple-darwin",cpu:0x100000c,sub:0}];
const check=(ok,msg="Incorrect macOS bundle.")=>{if(!ok)throw Error(msg)};
const align=(n,a)=>Math.ceil(n/a)*a;
function be(...words){
  const b=Buffer.alloc(words.length*4);
  words.forEach((w,i)=>b.writeUInt32BE(w,i*4));return b;
}
const digest=(data,algorithm="sha256")=>createHash(algorithm).update(data).digest();
const hex=data=>digest(data).toString("hex");
const u64=(b,offset,value)=>b.writeBigUInt64LE(BigInt(value),offset);
const field=(b,offset)=>Number(b.readBigUInt64LE(offset));

// These small text stubs describe the system libraries already on macOS.
// They contain no SDK binaries or implementations.
function stub(name,symbols){
  return ["--- !tapi-tbd","tbd-version: 4","targets: [ arm64-macos, x86_64-macos ]",
    "install-name: '/usr/lib/"+name+".dylib'","exports:",
    "  - targets: [ arm64-macos, x86_64-macos ]","    symbols: [ "+symbols.join(", ")+" ]","...",""].join("\n");
}
function run(file,args,cwd){
  const output=spawnSync(file,args,{windowsHide:true,encoding:"utf8",cwd,timeout:90000,
    env:{...process.env,RUSTC_BOOTSTRAP:"1",MACOSX_DEPLOYMENT_TARGET:"14.0"}});
  if(output.error)throw output.error;
  check(output.status===0,path.basename(file)+" failed\n"+output.stdout+output.stderr);
  if(output.stderr)process.stderr.write(output.stderr);
  return output.stdout.trim();
}
function compile(source){
  const rust=process.env.RUSTC||"rustc";
  const host=run(rust,["--version","--verbose"]).match(/^host: (\S+)/m)?.[1];
  const root=run(rust,["--print","sysroot"]);
  const lld=path.join(root,"lib/rustlib",host,"bin",process.platform==="win32"?"rust-lld.exe":"rust-lld");
  check(fs.existsSync(lld),"Missing rust-lld in "+root);
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),"oyudent-macos-"));
  try{
    fs.writeFileSync(path.join(stage,"libSystem.tbd"),stub("libSystem.B",[
      "_dlopen","_dlsym","_dlclose","_exit","__exit","_abort","_snprintf",
      "_malloc","_free","_memset","_memcpy","_memcmp","_memmove","_strlen","_bzero",
      "_memset_pattern16","dyld_stub_binder","___stack_chk_fail","___stack_chk_guard","____chkstk_darwin"]));
    fs.writeFileSync(path.join(stage,"libobjc.tbd"),stub("libobjc.A",[
      "_objc_msgSend","_objc_msgSend_stret","_objc_msgSendSuper","_objc_msgSendSuper2",
      "_sel_registerName","_objc_getClass","_objc_getProtocol","_objc_allocateClassPair",
      "_objc_registerClassPair","_class_addMethod","_class_addProtocol","_objc_autoreleasePoolPush",
      "_objc_autoreleasePoolPop","_objc_release","_objc_retain","_objc_autorelease"]));
    return cpus.map(({arch,target})=>{
      const object=arch+".o",file=binary+"-"+arch;
      run(rust,["--edition=2021","--target",target,"--emit=obj","--crate-type=bin","-C","panic=abort","-O",
        "-C","relocation-model=pic","--crate-name","oyudent_cad",path.resolve(source),"-o",object],stage);
      run(lld,["-flavor","darwin","-arch",arch,"-platform_version","macos","14.0","14.0","-adhoc_codesign",
        "-L.","-o",file,object,"-lSystem","-lobjc"],stage);
      return fs.readFileSync(path.join(stage,file));
    });
  }finally{
    // Private compile outputs only. Never enumerate or remove user folders.
    for(const file of ["libSystem.tbd","libobjc.tbd",...cpus.flatMap(c=>[c.arch+".o",binary+"-"+c.arch])]){
      const p=path.join(stage,file);if(fs.existsSync(p))fs.unlinkSync(p);
    }
    try{fs.rmdirSync(stage)}catch{ /* retain any compiler diagnostics */ }
  }
}

function parseMach(b,expected){
  const le=i=>b.readUInt32LE(i);
  check(le(0)===0xfeedfacf&&le(4)===expected.cpu&&(le(8)&0xffffff)===expected.sub&&
    le(12)===2&&(le(24)&0x200000),"Unexpected executable type for "+expected.arch);
  const end=32+le(20),libraries=[],segments={};
  let k=32,command=-1,entry=-1,platform=false;
  for(let i=0;i<le(16);i++){
    const cmd=le(k),size=le(k+4);
    check(size>=8&&size%8===0&&k+size<=end&&end<=b.length,"Invalid Mach-O load command.");
    if(cmd===0x19){
      const name=b.toString("ascii",k+8,k+24).split("\0")[0];
      check(!Object.hasOwn(segments,name)&&name.startsWith("__"),"Duplicate or unsupported segment.");
      const start=field(b,k+40),length=field(b,k+48);
      check(start+length<=b.length&&field(b,k+32)>=length,"Invalid Mach-O segment bounds.");
      segments[name]={k,start,length};
    }else if(cmd===0x1d){
      check(command===-1&&size===16,"Ambiguous code signature.");command=k;
    }else if(cmd===0x80000028)entry=field(b,k+8);
    else if(cmd===0x32)platform=le(k+8)===1&&le(k+12)===0x000e0000;
    else if(cmd===12)libraries.push(b.toString("ascii",k+le(k+8),k+size).split("\0")[0]);
    k+=size;
  }
  const text=segments.__TEXT,link=segments.__LINKEDIT;
  check(k===end&&platform&&command>=0&&link&&text?.start===0&&entry>=end&&entry<text.length,
    "Missing entry point, macOS deployment marker or signature.");
  check(libraries.length===2&&libraries.includes("/usr/lib/libSystem.B.dylib")&&
    libraries.includes("/usr/lib/libobjc.A.dylib"),"Unexpected dynamic library dependencies.");
  const offset=le(command+8);
  check(offset%16===0&&offset>=link.start&&offset+le(command+12)===b.length&&
    link.start+link.length===b.length,"Inconsistent Mach-O signature range.");
  return {text,link,command,offset};
}

// Use standard SHA-256 CodeDirectory v0x20400. Each architecture is signed
// separately after the final load commands are in place. TN3126 describes
// the Info.plist, requirements and resource slots at -1, -2 and -3.
const page=4096,magic=0xfade0cc0,cdMagic=0xfade0c02;
const requirements=be(0xfade0c01,12,0),emptyCMS=be(0xfade0b01,8);
function signSlice(thin,cpu,info,resources){
  const {text,link,command,offset}=parseMach(thin,cpu);
  check(thin.readUInt32BE(offset)===magic,"Expected the linker's ad hoc signature placeholder.");
  const code=Buffer.from(thin.subarray(0,offset));
  const pages=Math.ceil(code.length/page),identifier=Buffer.from(id+"\0");
  const hashOffset=align(88+identifier.length,8)+3*32;
  const dir=Buffer.alloc(hashOffset+pages*32);
  const indexes=be(magic,36+dir.length+requirements.length+emptyCMS.length,3,
    0,36,2,36+dir.length,0x10000,36+dir.length+requirements.length);
  const length=indexes.readUInt32BE(4),padded=align(length,16);
  code.writeUInt32LE(padded,command+12);
  const linkSize=offset+padded-link.start;
  u64(code,link.k+32,linkSize);u64(code,link.k+48,linkSize);
  be(cdMagic,dir.length,0x20400,2,hashOffset,88,3,pages,offset).copy(dir);
  dir.set([32,2,0,12],36); // SHA-256, no platform exception, 4096-byte pages
  dir.writeBigUInt64BE(BigInt(text.start),64);
  dir.writeBigUInt64BE(BigInt(text.length),72);
  dir.writeBigUInt64BE(1n,80);
  identifier.copy(dir,88);
  for(const [i,slot] of [info,requirements,resources].entries())digest(slot).copy(dir,hashOffset-(i+1)*32);
  for(let i=0;i<pages;i++)digest(code.subarray(i*page,(i+1)*page)).copy(dir,hashOffset+i*32);
  return Buffer.concat([code,indexes,dir,requirements,emptyCMS,Buffer.alloc(padded-length)]);
}
function verifySlice(b,cpu,info,resources){
  const {text,offset}=parseMach(b,cpu),sig=b.subarray(offset),be32=k=>sig.readUInt32BE(k);
  const length=be32(4);
  check(be32(0)===magic&&be32(8)===3&&length<=sig.length&&align(length,16)===sig.length&&
    !sig.subarray(length).some(Boolean),"Invalid signature SuperBlob.");
  const slots=new Map();
  let cursor=36;
  for(let i=0;i<3;i++){
    const type=be32(12+i*8),pos=be32(16+i*8),len=be32(pos+4);
    check(pos===cursor&&len>=8&&pos+len<=length,"Invalid signature slot.");
    slots.set(type,sig.subarray(pos,pos+len));cursor=pos+len;
  }
  check(cursor===length&&slots.get(2)?.equals(requirements)&&slots.get(0x10000)?.equals(emptyCMS),
    "Unexpected signing requirements or CMS.");
  const d=slots.get(0);
  check(d?.length>=88,"Missing CodeDirectory.");
  const word=k=>d.readUInt32BE(k),hashOffset=word(16),pages=word(28),end=88+id.length;
  check(word(0)===cdMagic&&word(8)===0x20400&&word(12)===2&&word(20)===88&&word(24)===3&&
    word(32)===offset&&word(36)===0x2002000c&&hashOffset+32*pages===d.length&&
    pages===Math.ceil(offset/page)&&hashOffset===align(end+1,8)+96&&
    d.subarray(88,end).equals(Buffer.from(id))&&!d.subarray(end,hashOffset-96).some(Boolean)&&
    !d.subarray(40,64).some(Boolean)&&
    d.readBigUInt64BE(64)===0n&&Number(d.readBigUInt64BE(72))===text.length&&d.readBigUInt64BE(80)===1n,
    "Unexpected ad hoc CodeDirectory.");
  function verifyHash(index,bytes){
    const start=hashOffset+32*index;
    check(d.subarray(start,start+32).equals(digest(bytes)),"CodeDirectory hash mismatch at slot "+index+".");
  }
  verifyHash(-3,resources);verifyHash(-2,slots.get(2));verifyHash(-1,info);
  for(let i=0;i<pages;i++)verifyHash(i,b.subarray(i*page,Math.min(offset,(i+1)*page)));
  return {arch:cpu.arch,pages,cdhash:hex(d).slice(0,40)};
}
function universal(thins,info,resources){
  const signed=cpus.map((cpu,i)=>signSlice(thins[i],cpu,info,resources));
  const header=Buffer.alloc(8+20*signed.length),chunks=[header];
  be(0xcafebabe,2).copy(header);
  let position=header.length;
  for(const [i,b] of signed.entries()){
    const start=align(position,16384),{cpu,sub}=cpus[i];
    be(cpu,sub,start,b.length,14).copy(header,8+20*i);
    chunks.push(Buffer.alloc(start-position),b);
    position=start+b.length;
  }
  return Buffer.concat(chunks);
}
function verifyUniversal(b,info,resources){
  const word=k=>b.readUInt32BE(k);
  check(word(0)===0xcafebabe&&word(4)===2,"Expected two universal slices.");
  let cursor=48;
  const results=cpus.map((cpu,i)=>{
    const k=8+20*i,start=word(k+8),size=word(k+12);
    check(word(k)===cpu.cpu&&word(k+4)===cpu.sub&&word(k+16)===14&&start===align(cursor,16384)&&
      start+size<=b.length&&!b.subarray(cursor,start).some(Boolean),"Invalid fat slice for "+cpu.arch);
    cursor=start+size;
    return verifySlice(b.subarray(start,cursor),cpu,info,resources);
  });
  check(cursor===b.length,"Unexpected bytes after the last Mach-O slice.");
  return results;
}

// The app contains no other programs or shared frameworks. The executable
// is signed directly. Info.plist has its own special slot, and each file
// under Resources is included in the v1 and v2 resource manifests.
function plist(dictionary){
  const escape=value=>value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  function write(x){
    if(Buffer.isBuffer(x))return "<data>"+x.toString("base64")+"</data>";
    if(typeof x==="string")return "<string>"+escape(x)+"</string>";
    if(typeof x==="boolean")return x?"<true/>":"<false/>";
    if(Number.isInteger(x))return "<integer>"+x+"</integer>";
    return "<dict>\n"+Object.keys(x).sort().map(k=>"<key>"+escape(k)+"</key>"+write(x[k])).join("\n")+"\n</dict>";
  }
  return Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n'+
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'+
    '<plist version="1.0">\n'+write(dictionary)+"\n</plist>\n");
}
function metadata(){
  return plist({
    CFBundleExecutable:binary,CFBundleIdentifier:id,CFBundleName:"Oyudent CAD",CFBundleDisplayName:"Oyudent CAD",
    CFBundleIconFile:"Studio.icns",CFBundleInfoDictionaryVersion:"6.0",CFBundlePackageType:"APPL",
    CFBundleDevelopmentRegion:"en",CFBundleShortVersionString:version,CFBundleVersion:"1.5.0",
    LSMinimumSystemVersion:"14.0",LSApplicationCategoryType:"public.app-category.education",
    NSHighResolutionCapable:true,NSPrincipalClass:"NSApplication",NSSupportsAutomaticGraphicsSwitching:true
  });
}
function resourceSeal(resources){
  const files={},files2={};
  for(const [name,data] of resources){
    const key=name.slice(base.length);
    check(key.startsWith("Resources/"),"Only app resources may appear here.");
    files[key]=digest(data,"sha1");
    files2[key]={hash:files[key],hash2:digest(data)};
  }
  return plist({files,files2,rules:{"^Resources/":true},rules2:{
    "^.*":true,"^Resources/":{weight:20},
    "^Info\\.plist$":{omit:true,weight:20},"^PkgInfo$":{omit:true,weight:20},
    "^(Frameworks|SharedFrameworks|PlugIns|Plug-ins|XPCServices|Helpers|MacOS|Library/(Automator|Spotlight|LoginItems))/":{nested:true,weight:10}
  }});
}

// Draw the project's CAD mark directly as RGBA, then use PNG-backed ICNS
// records. The icon has no external dependencies or platform file attributes.
function png(n){
  const segments=[[19,3,4,12],[4,12,4,27],[4,27,19,36],[19,36,35,27],[35,27,35,12],
    [35,12,19,3],[4,12,19,20],[19,20,35,12],[19,20,19,36],[12,8,27,16],
    [27,16,27,24],[27,24,19,28],[19,28,11,23],[11,23,11,16]]
    .map(([x,y,a,b])=>({x,y,dx:a-x,dy:b-y,inv:1/((a-x)**2+(b-y)**2)}));
  const raw=Buffer.alloc(n*(4*n+1)),unit=n/48,bound=x=>Math.min(1,Math.max(0,x));
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
    const x=(col+.5)/unit-4.5,y=(row+.5)/unit-4.5;
    const d=Math.hypot(Math.max(0,Math.abs(x-19.5)-12),Math.max(0,Math.abs(y-19.5)-12));
    const alpha=bound(.5+(8-d)*unit);
    if(alpha===0)continue;
    let dist=Infinity;
    for(const e of segments){
      const u=x-e.x,v=y-e.y,t=bound((u*e.dx+v*e.dy)*e.inv);
      dist=Math.min(dist,(u-e.dx*t)**2+(v-e.dy*t)**2);
    }
    const stroke=bound(.5+(1.42-Math.sqrt(dist))*unit),i=1+row*(4*n+1)+4*col;
    raw[i]=17+67*stroke;raw[i+1]=24+199*stroke;raw[i+2]=32+174*stroke;raw[i+3]=255*alpha;
  }
  function chunk(name,data){
    const payload=Buffer.concat([Buffer.from(name),data]);
    return Buffer.concat([be(data.length),payload,be(crc32(payload))]);
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",Buffer.concat([be(n,n),Buffer.from([8,6,0,0,0])])),
    chunk("IDAT",deflateSync(raw,{level:9})),chunk("IEND",Buffer.alloc(0))]);
}
function icns(){
  const sizes={icp4:16,icp5:32,icp6:64,ic07:128,ic08:256,ic09:512,ic10:1024};
  const record=(key,data)=>Buffer.concat([Buffer.from(key),be(data.length+8),data]);
  return record("icns",Buffer.concat(Object.entries(sizes).map(([key,n])=>record(key,png(n)))));
}

// Windows file metadata does not carry Unix execute bits. Store explicit
// Unix file types and permissions in the ZIP central directory, including
// the executable mode required for Finder to launch a Mac application.
const modes=new Map([[bundle+"/",0o40755],[base,0o40755],[base+"MacOS/",0o40755],
  [base+"Resources/",0o40755],[base+"_CodeSignature/",0o40755],
  [manifest,0o100644],[exe,0o100755],[resource,0o100644],[icon,0o100644],[seal,0o100644]]);
function zip(entries){
  const chunks=[],central=[];
  let cursor=0;
  for(const [name,mode] of modes){
    const dir=name.endsWith("/"),key=Buffer.from(name);
    const bytes=dir?Buffer.alloc(0):entries.get(name);
    check(Buffer.isBuffer(bytes),"Missing "+name);
    const data=dir?bytes:deflateRawSync(bytes,{level:9});
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);
    local.writeUInt16LE(dir?0:8,8);
    local.writeUInt16LE((46<<9)|33,12); // fixed DOS timestamp for reproducible archives
    local.writeUInt32LE(crc32(bytes),14);
    local.writeUInt32LE(data.length,18);local.writeUInt32LE(bytes.length,22);
    local.writeUInt16LE(key.length,26);
    const item=Buffer.alloc(46);
    item.writeUInt32LE(0x02014b50);item.writeUInt16LE(0x031e,4);
    local.copy(item,6,4);
    item.writeUInt32LE(mode*65536+(dir?16:0),38);item.writeUInt32LE(cursor,42);
    central.push(item,key);chunks.push(local,key,data);
    cursor+=local.length+key.length+data.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(modes.size,8);end.writeUInt16LE(modes.size,10);
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(cursor,16);
  return Buffer.concat([...chunks,directory,end]);
}
function unpack(b){
  const u32=i=>b.readUInt32LE(i),u16=i=>b.readUInt16LE(i);
  const end=b.length-22,dir=u32(end+16),out=new Map();
  check(u32(end)===0x06054b50&&u32(end+4)===0&&u16(end+8)===modes.size&&u16(end+10)===modes.size&&
    dir+u32(end+12)===end&&u16(end+20)===0,"Invalid ZIP directory.");
  let k=dir,local=0;
  for(const [expected,mode] of modes){
    check(u32(k)===0x02014b50&&b[k+5]===3&&u32(k+42)===local&&u16(k+40)===mode&&
      u16(k+38)===(expected.endsWith("/")?16:0)&&u16(k+34)===0,
      "Invalid ZIP mode or directory for "+expected);
    const name=b.subarray(k+46,k+46+u16(k+28)),dataOffset=local+30+name.length;
    check(name.equals(Buffer.from(expected))&&u32(local)===0x04034b50&&
      b.subarray(local+30,dataOffset).equals(name)&&b.subarray(local+4,local+30).equals(b.subarray(k+6,k+32))&&
      !u16(k+30)&&!u16(k+32)&&u16(k+8)===0x800&&u16(k+10)===(expected.endsWith("/")?0:8),
      "Invalid ZIP record for "+expected);
    local=dataOffset+u32(k+20);
    check(local<=dir&&u32(k+24)<64*1024*1024,"Invalid ZIP length.");
    const data=b.subarray(dataOffset,local);
    const raw=u16(k+10)===8?inflateRawSync(data,{maxOutputLength:64*1024*1024}):data;
    check(raw.length===u32(k+24)&&crc32(raw)===u32(k+16),"Damaged ZIP data in "+expected);
    if(expected.endsWith("/"))check(!raw.length,"Directory contains invalid data.");
    else out.set(expected,raw);
    k+=46+name.length;
  }
  check(k===end&&local===dir,"Unexpected ZIP content.");
  return out;
}
function assemble(thins,html){
  const info=metadata(),resources=new Map([[resource,html],[icon,icns()]]);
  const code=resourceSeal(resources),program=universal(thins,info,code);
  return zip(new Map([[exe,program],[manifest,info],[seal,code],...resources]));
}
function verify(archive,expectedHTML){
  const entries=unpack(archive),info=entries.get(manifest),resources=entries.get(seal),html=entries.get(resource);
  check(info.equals(metadata()),"Mismatched app Info.plist.");
  if(expectedHTML)check(html.equals(expectedHTML),"The workspace differs from the source HTML.");
  const image=entries.get(icon);
  check(image.toString("ascii",0,4)==="icns"&&image.readUInt32BE(4)===image.length,"Invalid application icon.");
  check(resources.equals(resourceSeal([[resource,html],[icon,image]])),"Incorrect app resource seal.");
  const slices=verifyUniversal(entries.get(exe),info,resources);
  return {id,version,architectures:slices,signing:"ad hoc",studioSHA256:hex(html),
    zipSHA256:hex(archive),bytes:archive.length};
}
function build({html=defaultHTML,out=defaultZip}={}){
  check(/\.zip$/i.test(out)&&path.resolve(html)!==path.resolve(out),"Choose a separate .zip output file.");
  const raw=fs.readFileSync(html);
  const page=new TextDecoder("utf-8",{fatal:true}).decode(raw);
  check(/^<!DOCTYPE html>/i.test(page)&&page.includes("Content-Security-Policy")&&page.includes("connect-src 'none'")&&
    page.includes("Oyudent CAD"),"Choose the generated offline CAD workspace.");
  const archive=assemble(compile(path.join(__dirname,"application.rs")),raw);
  const result=verify(archive,raw);
  fs.mkdirSync(path.dirname(out),{recursive:true});
  const stage=out+"."+process.pid+".tmp";
  fs.writeFileSync(stage,archive,{flag:"wx"});
  try{
    check(fs.readFileSync(stage).equals(archive),"Incomplete Mac archive write.");
    fs.renameSync(stage,out);
  }finally{if(fs.existsSync(stage))fs.unlinkSync(stage)}
  return {...result,out};
}
if(require.main===module){
  const {values}=parseArgs({options:{verify:{type:"boolean"},help:{type:"boolean"},
    html:{type:"string"},out:{type:"string"}}});
  if(values.help)console.log("node dental-cad/mac/package.cjs [--verify] [--out FILE.zip] [--html studio.dat]");
  else console.log(values.verify?verify(fs.readFileSync(values.out||defaultZip),
    values.html?fs.readFileSync(values.html):null):build(values));
}
module.exports={build,compile,assemble,verify,unpack,zip,verifyUniversal,resourceSeal,
  paths:{resource,seal,manifest,icon,exe,defaultHTML,defaultZip}};
