"use strict";
// Resource-only upgrade of the verified 0.3.0+5 app. This does not compile
// native code. Only the bundled Python API and web resources are updated.
const fs = require("node:fs");
const path = require("node:path");
const {parseArgs} = require("node:util");
const {readVersion} = require("../version.cjs");
const M = require("./macho.cjs");
const P = require("./package.cjs");
const {check} = M;
const source = "base/Oyudent-Hospital-0.3.0-macOS-universal.zip";
const sourceHash = "f11d0cd99ffb46677678fa777e3cf1ab25eff844153835c938e8057cdaaf94fb";
const web = P.resources + "web/";
const versionKey = web + "version.json";
const mapKey = P.resources + "routes.plist";
const oldVersion = {app_name:"oyudent_clinic",version:"0.3.0",build_number:"5",package_name:"oyudent_clinic"};

// Enumerate only the pinned archive. The original strict reader also checks
// ZIP permissions, names, CRCs, lengths and local/central record agreement.
function fromBase(filename) {
  const bytes = fs.readFileSync(filename);
  check(M.hex(bytes) === sourceHash, "Expected the verified Oyudent 0.3.0+5 universal archive.");
  const end = bytes.length - 22, names = [];
  for (let pos = bytes.readUInt32LE(end+16); pos < end;) {
    check(bytes.readUInt32LE(pos) === 0x02014b50, "Malformed central record.");
    const len = bytes.readUInt16LE(pos+28);
    const name = bytes.toString("utf8", pos+46, pos+46+len);
    if (!name.endsWith("/")) names.push(name);
    pos += 46 + len + bytes.readUInt16LE(pos+30) + bytes.readUInt16LE(pos+32);
  }
  const entries = M.unpack(bytes, names);
  const native = entries.get(M.exe), info = entries.get(M.manifest), seal = entries.get(M.seal);
  for (const key of [M.exe,M.manifest,M.seal]) entries.delete(key);
  check(info.equals(P.metadata(oldVersion)), "Unexpected base Info.plist.");
  check(entries.get(versionKey).equals(Buffer.from(JSON.stringify(oldVersion))), "Unexpected Flutter version.");
  check(seal.equals(M.resourceSeal(entries)), "Base resource seal mismatch.");
  M.verifyUniversal(native,info,seal);
  check(entries.get(mapKey).equals(routeMap(entries).data), "Base demo routes do not match its web files.");
  return {native,files:entries};
}

function routeMap(files) {
  const routes = Object.create(null);
  for (const key of files.keys()) {
    if (!key.startsWith(web)) continue;
    const rel = key.slice(web.length);
    const route = {path:"web/"+rel,mime:P.mime(rel)};
    routes["/"+rel] = route;
    if (path.posix.basename(rel) === "index.html")
      routes["/"+rel.slice(0,-"index.html".length)] = route;
  }
  return {data:M.plist(routes),count:Object.keys(routes).length};
}

function applyOverlay(files, folder, release=readVersion()) {
  const names = new Map(), additions = [], replacements = [];
  function reserve(rel, isDirectory) {
    const parts = rel.split("/");
    for (let i=0;i<parts.length;i++) {
      const prefix = parts.slice(0,i+1).join("/");
      const key = prefix.toLowerCase();
      const canonical = prefix + (i+1<parts.length || isDirectory ? "/" : "");
      check(!names.has(key) || names.get(key) === canonical, "Case or file/directory collision: "+prefix);
      names.set(key, canonical);
    }
  }
  for (const k of files.keys()) if (k.startsWith(web)) reserve(k.slice(web.length),false);
  function walk(dir, prefix) {
    check(fs.lstatSync(dir).isDirectory(), "Expected a real overlay directory.");
    for (const name of fs.readdirSync(dir).sort()) {
      const rel = prefix + name;
      check(/^[a-zA-Z0-9_@+-][a-zA-Z0-9_.@+ -]*$/.test(name) &&
        !name.includes("..") && !/[. ]$/.test(name), "Unsafe web path: "+rel);
      const file = path.join(dir,name), stat = fs.lstatSync(file);
      check(!stat.isSymbolicLink(), "Symlinks are not valid web resources: "+rel);
      reserve(rel,stat.isDirectory());
      if (stat.isDirectory()) { walk(file,rel+"/"); continue; }
      check(stat.isFile() && stat.size > 0 && stat.size < 128*1024*1024, "Invalid overlay file: "+rel);
      check(!/(?:^|\/)paired-data(?:\.|$)|\.(?:stl|zip)$/i.test(rel), "Teaching data cannot be overlaid: "+rel);
      P.mime(rel);
      const data = fs.readFileSync(file), key = web+rel;
      if (key === versionKey) {
        const requested = JSON.parse(data);
        check(Object.keys(requested).length===Object.keys(release).length && Object.keys(release).every(k=>requested[k]===release[k]),
          "The overlay version must match "+release.version+"+"+release.build_number+".");
        continue;
      }
      if (files.get(key)?.equals(data)) continue;
      (files.has(key) ? replacements : additions).push(rel);
      files.set(key,data);
    }
  }
  walk(folder,"");
  check(additions.length+replacements.length>0,"No changed web resources supplied.");
  files.set(versionKey,Buffer.from(JSON.stringify(release)));
  const {data,count} = routeMap(files);
  files.set(mapKey,data);
  return {additions,replacements,routes:count};
}

// M.verifyUniversal has already validated the architecture table and every
// signed page. Preserve each original slice, including its signature placeholder.
function slices(binary) {
  return [8,28].map(pos=>{
    const start=binary.readUInt32BE(pos+8), size=binary.readUInt32BE(pos+12);
    return binary.subarray(start,start+size);
  });
}
function verifyNative(original, updated, info, seal) {
  M.verifyUniversal(updated,info,seal);
  const before = slices(original), after = slices(updated);
  for (let i=0;i<before.length;i++) {
    // Compare every byte before LC_CODE_SIGNATURE's data offset, including
    // the complete native window, server bootstrap, linked libraries and ABI.
    const from = before[i];
    let pos=32;
    while (pos<from.readUInt32LE(20)+32 && from.readUInt32LE(pos)!==0x1d)
      pos+=from.readUInt32LE(pos+4);
    check(pos<from.readUInt32LE(20)+32, "Missing signature command.");
    const boundary=from.readUInt32LE(pos+8);
    check(from.subarray(0,boundary).equals(after[i].subarray(0,boundary)), "Native code changed.");
  }
}

function update({base=source,overlay="overlay",out,verify=false}) {
  check(out && out.toLowerCase().endsWith(".zip"), "Choose an --out filename ending in .zip.");
  check(verify || !fs.existsSync(out), "Choose a fresh output filename.");
  const {native,files}=fromBase(base);
  const release=readVersion();
  const changes=applyOverlay(files,overlay,release);
  const api=P.resources+"server/hospital.py";
  check(files.has(api),"Missing bundled clinic API");
  for(const script of P.scripts){
    files.set(P.resources+"server/"+script,fs.readFileSync(path.resolve(__dirname,"../../server",script)));
  }
  for(const [name,file] of P.extras)files.set(P.resources+'server/'+name,fs.readFileSync(file));
  for(const guide of ['HOSPITAL-1.md','RIM-ALIGNMENT.md','OPERATIONS.md','PRECISION.md','MAC-INTEGRATED.md']){
    files.set(P.resources+'docs/'+guide,fs.readFileSync(path.resolve(__dirname,'../../',guide)));
  }
  const info=P.metadata(release), seal=M.resourceSeal(files);
  const exe=M.universal(slices(native),info,seal);
  verifyNative(native,exe,info,seal);
  const bytes=verify ? fs.readFileSync(out) :
    M.zip(new Map([[M.exe,exe],[M.manifest,info],[M.seal,seal],...files]));
  const report=P.verify(bytes,{files,info,release});
  // A separately signed native program is never acceptable here, even if
  // that program was signed against the correct web resources.
  const archiveNative=M.unpack(bytes,[M.exe,M.manifest,M.seal,...files.keys()]).get(M.exe);
  check(archiveNative.equals(exe),"Unexpected executable in archive.");
  if (!verify) {
    fs.mkdirSync(path.dirname(out),{recursive:true});
    fs.writeFileSync(out,bytes,{flag:"wx"});
    check(M.hex(fs.readFileSync(out)) === report.sha256, "Archive write failed.");
  }
  return {...report,...changes,unchangedNativeCode:true,out};
}
if (require.main === module) {
  const {values}=parseArgs({options:{base:{type:"string"},overlay:{type:"string"},
    out:{type:"string"},verify:{type:"boolean"}}});
  console.log(JSON.stringify(update(values),null,2));
}
module.exports={update,fromBase,applyOverlay,verifyNative};
