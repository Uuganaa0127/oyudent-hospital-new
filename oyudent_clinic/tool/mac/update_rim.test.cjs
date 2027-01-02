"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const test = require("node:test");
const {execFileSync} = require("node:child_process");
const {readVersion} = require("../version.cjs");
const {update,applyOverlay,fromBase} = require("./update_rim.cjs");
const P = require("./package.cjs");

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"oyudent-mac-rim-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test("reject an unapproved base archive before trying to unpack it",t=>{
  const bad=path.join(temporary(t),"bad.zip");
  fs.writeFileSync(bad,"not a known release");
  assert.throws(()=>fromBase(bad),/verified Oyudent/);
});
test("reject case aliases, traversal, local teaching data, private files and links",t=>{
  const fixture=temporary(t);
  const fakeFiles=()=>new Map([[P.resources+"web/jaw/index.html",Buffer.from("sample")]]);
  assert.throws(()=>applyOverlay(fakeFiles(),fixture),/No changed/);
  for (const candidate of ["Jaw","x..js","paired-data.js","example.pem","dental.sqlite","clinic.oyuhospital","real.stl",".env",".DS_Store"]) {
    const name=path.join(fixture,candidate);
    fs.writeFileSync(name,"ignored");
    assert.throws(()=>applyOverlay(fakeFiles(),fixture));
    fs.unlinkSync(name);
  }
  if (process.platform!=="win32") {
    fs.symlinkSync(__filename,path.join(fixture,"unexpected.js"));
    assert.throws(()=>applyOverlay(fakeFiles(),fixture),/Symlinks/);
  }
});
test("overlay replaces an old release and rejects a mismatched build number",t=>{
  const overlay=temporary(t), release=readVersion(), web=P.resources+"web/";
  const files=new Map([[web+"version.json",Buffer.from('{"version":"0.3.0","build_number":"5"}')]]);
  fs.writeFileSync(path.join(overlay,"index.html"),"<title>test</title>");
  const requested=path.join(overlay,"version.json");
  fs.writeFileSync(requested,JSON.stringify({...release,build_number:"0"}));
  assert.throws(()=>applyOverlay(new Map(files),overlay),/overlay version must match/);
  fs.writeFileSync(requested,JSON.stringify(release));
  applyOverlay(files,overlay);
  assert.deepEqual(JSON.parse(files.get(web+"version.json")),release);
});
test("repackage and verify a local demo fixture on both architectures",t=>{
  const base=process.env.MAC_BASE || "base/Oyudent-Hospital-0.3.0-macOS-universal.zip";
  if(!process.env.MAC_BASE && !fs.existsSync(base)){
    return t.skip("Set MAC_BASE to the original 0.3.0 Mac ZIP to run the packaging fixture.");
  }
  const root=temporary(t), overlay=path.join(root,"fixture"),out=path.join(root,"test.zip");
  const asset="jaw/test-only/widget.js", index="jaw/test-only/index.html";
  fs.mkdirSync(path.join(overlay,"jaw/test-only"),{recursive:true});
  fs.writeFileSync(path.join(overlay,index),'<script src="widget.js"></script>');
  fs.writeFileSync(path.join(overlay,asset),"/* synthetic fixture */");
  fs.writeFileSync(path.join(overlay,"jaw/style.css"),"/* synthetic replacement */");
  const opts={base,overlay,out};
  const result=update(opts);
  assert.deepEqual(result.architectures.map(x=>x.arch),["x86_64","arm64"]);
  const release=readVersion();
  assert.equal(result.version,release.version);
  assert.equal(result.build,release.build_number);
  assert.deepEqual(result.additions,[index,asset]);
  assert.deepEqual(result.replacements,["jaw/style.css"]);
  assert.equal(update({...opts,verify:true}).sha256,result.sha256);
  assert.throws(()=>update(opts),/fresh output/);
  // Independently read the zip plus the XML plists, native load commands and
  // signatures. No bundled applications, JavaScript or Python modules are run.
  const py=String.raw`
import sys,zipfile,plistlib,json,hashlib,struct,pathlib
base, updated = (zipfile.ZipFile(p) for p in sys.argv[1:3])
expected=json.loads(sys.argv[3])
r='Oyudent Hospital.app/Contents/'
res=r+'Resources/'
web=res+'web/'
exe=r+'MacOS/OyudentHospital'
info=updated.read(r+'Info.plist')
seal=updated.read(r+'_CodeSignature/CodeResources')
metadata=plistlib.loads(info)
assert (metadata['CFBundleShortVersionString'],metadata['CFBundleVersion'])==(expected['version'],expected['build_number'])
assert json.loads(updated.read(web+'version.json'))==expected
assert updated.getinfo(exe).external_attr>>16==0o100755
assert updated.testzip() is None
assert len(set(updated.namelist()))==len(updated.namelist())
routes=plistlib.loads(updated.read(res+'routes.plist'))
assert routes['/jaw/test-only/']==routes['/jaw/test-only/index.html']
assert routes['/jaw/test-only/widget.js']=={'mime':'text/javascript','path':'web/jaw/test-only/widget.js'}
assert all(v['path'].startswith('web/') and res+v['path'] in updated.namelist() for v in routes.values())
assert updated.read(web+'jaw/style.css')==b'/* synthetic replacement */'
changed={exe, r+'Info.plist',r+'_CodeSignature/CodeResources',res+'routes.plist',web+'version.json',web+'jaw/style.css'}
for key,source in json.loads(sys.argv[4]).items():
    data=pathlib.Path(source).read_bytes()
    assert updated.read(res+key)==data
    if res+key in base.namelist() and base.read(res+key)!=data:
        changed.add(res+key)
assert {name for name in base.namelist() if base.read(name)!=updated.read(name)}==changed
for key,data in plistlib.loads(seal)['files2'].items():
    assert data['hash2']==hashlib.sha256(updated.read(r+key)).digest()
for index,cpu in enumerate([0x1000007,0x100000c]):
    before,after=base.read(exe),updated.read(exe)
    entry=8+20*index
    assert before[entry:entry+20]==after[entry:entry+20]
    arch,_,offset,size,alignment=struct.unpack_from('>IIIII',after,entry)
    assert arch==cpu and not (offset % (1<<alignment))
    code=after[offset:offset+size]
    pos=32
    for i in range(struct.unpack_from('<I',code,16)[0]):
        tag,length=struct.unpack_from('<II',code,pos)
        if tag==0x1D:
            limit=struct.unpack_from('<I',code,pos+8)[0]
            break
        pos+=length
    else:
        raise AssertionError('No signature')
    assert code[:limit]==before[offset:offset+limit]
    cd=limit+struct.unpack_from('>I',code,limit+16)[0]
    assert struct.unpack_from('>I',code,cd)[0]==0xfade0c02
    ptr=cd+struct.unpack_from('>I',code,cd+16)[0]
    assert code[ptr-32:ptr]==hashlib.sha256(info).digest()
    assert code[ptr-96:ptr-64]==hashlib.sha256(seal).digest()
    for start in range(0,limit,4096):
        assert code[ptr:ptr+32]==hashlib.sha256(code[start:min(start+4096,limit)]).digest()
        ptr+=32
`;
  const sources={};
  for(const name of P.scripts)sources['server/'+name]=path.resolve(__dirname,'../../server',name);
  for(const [name,file] of P.extras)sources['server/'+name]=file;
  for(const name of ['HOSPITAL-1.md','RIM-ALIGNMENT.md','OPERATIONS.md','PRECISION.md','MAC-INTEGRATED.md'])
    sources['docs/'+name]=path.resolve(__dirname,'../../',name);
  execFileSync(process.env.PYTHON||"python3",["-I","-B","-c",py,base,out,JSON.stringify(release),
    JSON.stringify(sources)]);
  fs.writeFileSync(path.join(overlay,asset),"/* changed since verification */");
  assert.throws(()=>update({...opts,verify:true}),/Modified resource/);
});
