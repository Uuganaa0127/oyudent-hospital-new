"use strict";
// Run after flutter build web --no-web-resources-cdn. The release consists of
// one universal .app containing the exact Flutter output and the API scripts.
const fs=require("node:fs"),path=require("node:path");
const {parseArgs}=require("node:util");
const M=require("./macho.cjs");
const {check,be,plist}=M;
const clinic=path.resolve(__dirname,"../.."),resources=M.base+"Resources/";
const scripts=["chairs.py","desktop.py","desktop_app.py","doctor_requests.py","hospital.py","passports.py","certificate.py",
  "phone.html","phone.py","preview.py","stations.py","workforce.py","coordination.py"];
const guides=["HOSPITAL-1.md","RIM-ALIGNMENT.md","PRECISION.md","OPERATIONS.md","MAC-INTEGRATED.md","WORKFORCE.md","COORDINATION.md","EXCHANGE.md","TAILAN.md",
  "AUTO-SPLINT.md","SMILE.md","HANDCUE.md","PROJECT-CHATS.md"];
const types={js:"text/javascript",mjs:"text/javascript",css:"text/css",html:"text/html; charset=utf-8",
  wasm:"application/wasm",json:"application/json",map:"application/json",png:"image/png",
  svg:"image/svg+xml",ttf:"font/ttf",otf:"font/otf",woff2:"font/woff2",woff:"font/woff",
  md:"text/markdown; charset=utf-8",txt:"text/plain; charset=utf-8",frag:"text/plain",
  zip:"application/zip",bin:"application/octet-stream",task:"application/octet-stream",
  symbols:"text/plain",stl:"model/stl"};
function mime(name){
  if(name===".last_build_id"||/(^|\/)(?:NOTICES?|LICENSE)$/.test(name))return "text/plain";
  if(name.endsWith(".stl"))check(/^jaw\/examples\/(?:upper|lower|lower-before)\.stl$/.test(name),"Unknown mesh");
  if(name.endsWith(".zip"))check(name==="assets/assets/scan/demo.zip","Unknown archive");
  const type=types[path.extname(name).slice(1)];
  check(typeof type==="string","Unrecognized web asset "+name);
  return type;
}
function metadata(release){
  check(/^\d+\.\d+\.\d+$/.test(release.version)&&/^\d+$/.test(release.build_number),"Invalid Flutter version");
  return plist({
    CFBundleExecutable:M.binary,CFBundleIdentifier:M.id,CFBundleName:"Oyudent Hospital",
    CFBundleDisplayName:"Oyudent Hospital",CFBundleIconFile:"Hospital.icns",
    CFBundleInfoDictionaryVersion:"6.0",CFBundlePackageType:"APPL",CFBundleDevelopmentRegion:"en",
    CFBundleShortVersionString:release.version,CFBundleVersion:String(release.build_number),
    LSMinimumSystemVersion:"14.0",LSApplicationCategoryType:"public.app-category.medical",
    NSHighResolutionCapable:true,NSPrincipalClass:"NSApplication",NSSupportsAutomaticGraphicsSwitching:true,
    NSLocalNetworkUsageDescription:"Connect to the clinic computer you selected for shared test records.",
    NSCameraUsageDescription:"Use the camera for your chosen Smile or HandCue preview.",
    NSAppTransportSecurity:{NSExceptionDomains:{"127.0.0.1":{NSExceptionAllowsInsecureHTTPLoads:true}}}
  });
}
function icon(){
  const part=(type,bytes)=>Buffer.concat([Buffer.from(type),be(bytes.length+8),bytes]);
  const folder=path.join(clinic,"macos/Runner/Assets.xcassets/AppIcon.appiconset");
  return part("icns",Buffer.concat(Object.entries({icp4:16,icp5:32,icp6:64,ic07:128,
    ic08:256,ic09:512,ic10:1024}).map(([type,size])=>{
    const pixels=fs.readFileSync(path.join(folder,"app_icon_"+size+".png"));
    check(pixels.readUInt32BE(16)===size&&pixels.readUInt32BE(20)===size,"Icon mismatch");
    return part(type,pixels);
  })));
}
function collect(web=path.join(clinic,"build/web")){
  const files=new Map(),routes=Object.create(null),keys=new Set();
  const add=(name,bytes)=>{
    check(!keys.has(name.toLowerCase())&&bytes.length<128*1024*1024,"Duplicate or oversize resource: "+name);
    keys.add(name.toLowerCase());files.set(resources+name,bytes);
  };
  function walk(folder,prefix=""){
    check(fs.lstatSync(folder).isDirectory(),"Expected a real Flutter web directory.");
    for(const item of fs.readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,"en"))){
      check(!item.isSymbolicLink()&&/^[a-zA-Z0-9_.@+ -]+$/.test(item.name),"Unexpected web path "+item.name);
      const rel=prefix+item.name,full=path.join(folder,item.name);
      if(rel==="jaw/paired-data.js" || rel==="jaw/paired-data.pending")continue;
      if(item.isDirectory()){walk(full,rel+"/");continue}
      check(item.isFile(),"Expected a regular file");
      const route={path:"web/"+rel,mime:mime(rel)};
      add(route.path,fs.readFileSync(full));
      routes["/"+rel]=route;
      if(item.name==="index.html")routes["/"+prefix]=route;
    }
  }
  walk(web);
  for(const name of ["index.html","main.dart.js","flutter_bootstrap.js","canvaskit/canvaskit.wasm",
    "jaw/index.html","assets/assets/studios/ortho.html","assets/assets/studios/splint.html",
    "assets/lib/smile/smile_camera.html","assets/project-chats/01-Hospital-home.md"]){
    check(routes["/"+name],"Missing "+name);
  }
  check(files.get(resources+"web/flutter_bootstrap.js").includes('"useLocalCanvasKit":true'),
    "Build Flutter with --no-web-resources-cdn");
  for(const name of scripts)add("server/"+name,fs.readFileSync(path.join(clinic,"server",name)));
  for(const name of guides){
    const doc=path.join(clinic,name);
    if(fs.existsSync(doc))add("docs/"+name,fs.readFileSync(doc));
  }
  add("routes.plist",plist(routes));
  add("Hospital.icns",icon());
  const release=JSON.parse(files.get(resources+"web/version.json"));
  return {files,routes,release,info:metadata(release)};
}
function verify(bytes,{files,info,release}){
  const entries=M.unpack(bytes,[M.exe,M.manifest,M.seal,...files.keys()]);
  check(info.equals(entries.get(M.manifest)),"Wrong Info.plist");
  for(const [name,payload] of files)check(entries.get(name).equals(payload),"Modified resource "+name);
  const seal=M.resourceSeal(files);
  check(entries.get(M.seal).equals(seal),"Resource seal mismatch");
  const slices=M.verifyUniversal(entries.get(M.exe),info,seal);
  return {version:release.version,build:release.build_number,architectures:slices,files:files.size,
    sha256:M.hex(bytes),bytes:bytes.length,signing:"ad hoc"};
}
function build({web,out,verify:checkOnly=false}={}){
  const payload=collect(web);
  check(out&&out.toLowerCase().endsWith(".zip"),"Specify --out <filename.zip>");
  if(checkOnly)return verify(fs.readFileSync(out),payload);
  check(!fs.existsSync(out),"Choose a fresh output path.");
  const slices=M.compile(path.join(__dirname,"application.rs"));
  const {info,files}=payload,seal=M.resourceSeal(files);
  const exe=M.universal(slices,info,seal);
  const bytes=M.zip(new Map([[M.exe,exe],[M.manifest,info],[M.seal,seal],...files]));
  const result=verify(bytes,payload);
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.writeFileSync(out,bytes,{flag:"wx"});
  check(M.hex(fs.readFileSync(out))===result.sha256,"Archive write failed.");
  return {...result,out};
}
if(require.main===module){
  const {values}=parseArgs({options:{web:{type:"string"},out:{type:"string"},verify:{type:"boolean"}}});
  console.log(build(values));
}
module.exports={build,collect,verify,mime,metadata,scripts,resources};
