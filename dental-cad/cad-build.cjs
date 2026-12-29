"use strict";
// Build the shared, offline desktop resource used by AppKit and WPF.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),vm=require("node:vm");
const {createHash}=require("node:crypto");
const check=(ok,message)=>{if(!ok)throw Error(message)};
const read=file=>new TextDecoder("utf-8",{fatal:true}).decode(fs.readFileSync(file));
const version="0.4.0";
const defaults=path.join(process.platform==="win32"?"C:/workspace":os.tmpdir(),"cad-desktop-win","payload");

// Rasterize the cad.html header mark directly into Windows 32-bit icon images.
// The smaller image is also embedded in the embedded desktop resource.
function icon(sizes){
  const paths=[[[19,3],[4,12],[4,27],[19,36],[35,27],[35,12],[19,3]],
    [[5,12],[19,20],[34,12]],[[19,20],[19,36]],[[12,8],[27,16],[27,24],[19,28],[11,23],[11,16]]];
  const edges=paths.flatMap(points=>points.slice(1).map(([x,y],i)=>{
    const [a,b]=points[i];return [a,b,x-a,y-b];
  }));
  const clamp=x=>Math.min(1,Math.max(0,x));
  const header=Buffer.alloc(6+16*sizes.length),images=[];
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  for(const [index,n] of sizes.entries()){
    const start=6+16*index,pixels=40+n*n*4,stride=Math.ceil(n/32)*4;
    const image=Buffer.alloc(pixels+stride*n);
    header[start]=header[start+1]=n;
    header.writeUInt16LE(1,start+4);header.writeUInt16LE(32,start+6);
    header.writeUInt32LE(image.length,start+8);header.writeUInt32LE(offset,start+12);
    image.writeUInt32LE(40,0);image.writeUInt32LE(n,4);image.writeUInt32LE(2*n,8);
    image.writeUInt16LE(1,12);image.writeUInt16LE(32,14);
    for(let row=0;row<n;row++)for(let col=0;col<n;col++){
      const x=(col+.5)*40/n,y=40-(row+.5)*40/n,i=40+4*(row*n+col);
      let distance=Infinity;
      for(const [a,b,dx,dy] of edges){
        const t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy));
        distance=Math.min(distance,Math.hypot(x-a-t*dx,y-b-t*dy));
      }
      const stroke=clamp(.5+(1.55-distance)*n/40);
      image[i]=32+174*stroke;image[i+1]=24+199*stroke;image[i+2]=17+67*stroke;
      const corner=Math.hypot(Math.max(0,Math.abs(x-20)-12),Math.max(0,Math.abs(y-20)-12));
      image[i+3]=255*clamp(.5+(8-corner)*n/40);
      if(!image[i+3])image[pixels+row*stride+(col>>3)]|=128>>(col&7);
    }
    images.push(image);offset+=image.length;
  }
  return Buffer.concat([header,...images]);
}

function teachingData(){
  const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
  const teeth=process.env.OYUDENT_PREP||"C:/workspace/oyudent-cad-data";
  const pinned=(root,name,digest)=>{
    const data=fs.readFileSync(path.join(root,name));
    check(createHash("sha256").update(data).digest("hex")===digest,"Unexpected practice data: "+name);
    return data;
  };
  if(!fs.existsSync(path.join(study,"upper-jaw.ply.gz")))return {};
  const assets={
    upper:pinned(study,"upper-jaw.ply.gz","9790ae534b0f1afc315323b60971d91c0b6eb975dfb610f92f5671db20370650").toString("base64"),
    lower:pinned(study,"lower-jaw.ply.gz","2053592b0e2d781b59788141f9c6b9b0d44346c96c2207fdbdfa44abc48ec2e6").toString("base64")
  };
  if(fs.existsSync(path.join(teeth,"incisor-21.ply"))){
    const raw=pinned(teeth,"incisor-21.ply","f91d9ef108c51e0ed542fd64fe98cc3eae27f39d830f7bf6dd0450628dbe8d1f");
    assets.incisor=require("node:zlib").gzipSync(raw).toString("base64");
    assets.line=JSON.parse(pinned(teeth,"incisor-21-margin.json","6aed3d532e694e1400409f3ae754ba60708185551a8ba38224b2578623edfa90"));
  }
  if(fs.existsSync(path.join(teeth,"incisor-11.ply"))){
    const raw=pinned(teeth,"incisor-11.ply","693f673fa86eec5f69035e09302df0d33d7f3aff7ccf75367e70e67043fa85a0");
    assets.rightIncisor=require("node:zlib").gzipSync(raw).toString("base64");
    assets.rightLine=JSON.parse(pinned(teeth,"incisor-11-margin.json","f791c6ae0fe987ab2da5553db329de42718ca32de7eabe503c1954be989b187c"));
  }
  const standard=require("./cad-pack.cjs").make("upper",study);
  assets.standard=require("node:zlib").gzipSync(require("./cad-library").encode(standard)).toString("base64");
  const lowerLibrary=require("./cad-pack.cjs").make("lower",study);
  assets.mandibular=require("node:zlib").gzipSync(require("./cad-library").encode(lowerLibrary)).toString("base64");
  return assets;
}
function bundle(dir,{includeTeachingData=true}={}){
  // Read only explicit local script/sheet references. Never archive a whole
  // directory, which can include case data or installed studies.
  const seen=new Set(),scripts=[];
  function asset(name){
    check(/^[A-Za-z0-9][\w.-]*\.(js|css)$/.test(name)&&!/^paired-data\.|\.test\.js$/i.test(name),
      "Unexpected release asset "+name);
    const file=path.join(dir,name);
    check(!seen.has(name)&&fs.lstatSync(file).isFile(),"Duplicate or invalid asset "+name);
    seen.add(name);
    const data=read(file);
    return name==="cad-samples.js" && includeTeachingData?data.replace("const assets={};",()=>"const assets="+JSON.stringify(teachingData())+";"):data;
  }
  const html=read(path.join(dir,"cad.html"))
    .replace(/<link\s+rel=["']stylesheet["']\s+href=["'](cad(?:-splint)?\.css)["']\s*\/?>/gi,(_,name)=>{
      const css=asset(name);
      check(!/<\/style\b|@import\b|url\(\s*["']?(?!data:)[A-Za-z0-9.\/]/i.test(css),
        "Only embedded CSS resources can be used offline.");
      return "<style>\n"+css+"\n</style>";
    })
    .replace(/<script\s+defer\s+src=["']([^"']+\.js)["']\s*>\s*<\/script>/gi,(_,name)=>{
      const source=asset(name).replace(/<\/script\b/gi,match=>"<\\"+match.slice(1));
      new vm.Script(source,{filename:name}); // Syntax only. Do not run any application code.
      const engine=!["cad-app.js","cad-splint-profile.js","cad-splint-ui.js","cad-splint-inspector.js","cad-checks.js","cad-fix-panel.js","cad-order.js","cad-setup.js","cad-dundee.js","cad-catalog.js","cad-desktop.js","cad-library-panel.js","cad-samples.js","cad-incisor.js","cad-arch.js","cad-auto-panel.js","cad-profile.js","cad-zip.js"].includes(name);
      scripts.push("<script"+(engine?" data-cad-kernel":"")+">\n// "+name+"\n"+source+"\n</script>");
      return "";
    });
  check(seen.has("cad.css")&&scripts.length&&/<\/body>/i.test(html),"Incomplete CAD entry page.");
  check(!/<script\b|<link\b|\ssrc\s*=\s*["'](?!data:)/i.test(html),"Unbundled asset in cad.html.");
  // Inline classics ignore defer. Install them in original order after the UI.
  // Use a replacement callback so e.g. $& inside source stays byte-for-byte intact.
  const favicon='<link rel="icon" href="data:image/x-icon;base64,'+icon([32]).toString("base64")+'">';
  return html.replace(/<\/head>/i,favicon+"\n</head>").replace(/<\/body>/i,()=>scripts.join("\n")+"\n</body>");
}

function build({dir=__dirname,out=defaults}={}){
  const data=Buffer.from(bundle(dir)),digest=createHash("sha256").update(data).digest("hex");
  const target=path.resolve(out);
  fs.mkdirSync(target,{recursive:true});
  const payload=path.join(target,"studio.dat"),stage=payload+"."+process.pid+".tmp";
  fs.writeFileSync(stage,data,{flag:"wx"});
  try{
    check(fs.readFileSync(stage).equals(data),"Failed to verify the desktop bundle.");
    fs.renameSync(stage,payload);
  }finally{if(fs.existsSync(stage))fs.unlinkSync(stage)}
  return {version,payload,studioSHA256:digest,bytes:data.length};
}
if(require.main===module){
  const {values}=require("node:util").parseArgs({options:{out:{type:"string"}}});
  console.log(build({out:values.out}));
}
module.exports={bundle,build,teachingData,icon};
