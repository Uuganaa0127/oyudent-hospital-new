"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const path=require("node:path");
const {mime,metadata,scripts,resources,extras}=require("./package.cjs");
const M=require("./macho.cjs");
const fs=require("node:fs");

test("Mac refresh includes every current Hospital launcher module",()=>{
  const source=path.join(__dirname,"../../web/hub");
  const expected=fs.readdirSync(source).filter(f=>/\.(js|css|png)$/.test(f)).sort();
  const overlay=require("./desktop_release.cjs").files.filter(f=>f.startsWith("hub/")).map(f=>f.slice(4));
  assert.deepEqual(overlay.sort(),expected);
  for(const file of extras.values())assert.ok(fs.lstatSync(file).isFile(),file);
});

test("the public demo asset filter rejects private keys, records and foreign scans",()=>{
  for(const file of ["cert.pem","test.sqlite","clinic.oyuhospital","x.py","private.stl",
    "jaw/examples/private.stl","records.zip","secret.pfx","key.pem","notes.db","patient.dcm"]){
    assert.throws(()=>mime(file),/Unknown (mesh|archive)|Unrecognized web asset/);
  }
  assert.equal(mime("canvaskit/canvaskit.wasm"),"application/wasm");
  assert.equal(mime("assets/assets/scan/demo.zip"),"application/zip");
  assert.equal(mime("jaw/examples/upper.stl"),"model/stl");
  for(const script of ["desktop_app.py","stations.py","workforce.py","coordination.py",
    "equipment.py","care.py","shift_handover.py","hr.py","finance.py","supply.py","floorplans.py"]){
    assert.ok(scripts.includes(script));
  }
  assert.ok(scripts.every(s=>!s.startsWith("test_")));
  assert.equal(path.basename(extras.get("tour.py")),"dentist_sample.py");
  for(const script of ["monitor.py","telegram_alerts.py","passport_demo.py"])assert.ok(extras.has(script));
});

test("the universal binary covers both Mac architectures, Info.plist and resource seal",()=>{
  const info=metadata({version:"0.3.0",build_number:5});
  const file=resources+"web/index.html";
  const seal=M.resourceSeal(new Map([[file,Buffer.from("<title>Demo</title>")]]));
  const executable=M.universal(M.compile(path.join(__dirname,"application.rs")),info,seal);
  const slices=M.verifyUniversal(executable,info,seal);
  for(const key of ["Dentist sample","Offline admin demo","window.oyudentOpenDoctor=true",
    "station=tour","nonPersistentDataStore","initWithSource:injectionTime:forMainFrameOnly:"]){
    assert.ok(executable.includes(Buffer.from(key)),key);
  }
  assert.deepEqual(slices.map(s=>s.arch),["x86_64","arm64"]);
  for(const i of [0,1]){
    const damaged=Buffer.from(executable), start=executable.readUInt32BE(16+20*i);
    damaged[start+4096]^=1;
    assert.throws(()=>M.verifyUniversal(damaged,info,seal),/hash mismatch/);
  }
  assert.throws(()=>M.verifyUniversal(executable,Buffer.from("other"),seal),/slot -1/);
  assert.throws(()=>M.verifyUniversal(executable,info,Buffer.from("other")),/slot -3/);
});

test("ZIP preserves Finder executable mode and rejects corrupt permissions or traversal",()=>{
  const files=new Map([[M.exe,Buffer.from("mock")],[resources+"web/index.html",Buffer.from("demo")]]);
  const zip=M.zip(files);
  assert.deepEqual(M.unpack(zip,files.keys()),files);
  const central=zip.readUInt32LE(zip.length-6),pos=zip.indexOf(Buffer.from(M.exe),central);
  assert.equal(zip.readUInt16LE(pos-6),0o100755);
  zip.writeUInt16LE(0o100644,pos-6);
  assert.throws(()=>M.unpack(zip,files.keys()),/ZIP mode/);
  assert.throws(()=>M.zip(new Map([[resources+"../other",Buffer.from("")]])),/Invalid bundle path/);
});
