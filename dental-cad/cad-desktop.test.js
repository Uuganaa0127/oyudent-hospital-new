"use strict";
// Simulate WebKit's message replies to exercise byte transfers without a Mac.
// Does not stand in for a macOS launch or test the native Apple frameworks.
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const test=require("node:test"),assert=require("node:assert/strict");
const source=fs.readFileSync(path.join(__dirname,"cad-desktop.js"),"utf8");
function host(postMessage,existing){
  class FileReader{
    readAsDataURL(blob){
      blob.arrayBuffer().then(buffer=>{
        this.result="data:application/octet-stream;base64,"+Buffer.from(buffer).toString("base64");
        this.onload();
      },()=>this.onerror());
    }
  }
  const page={Blob,File,FileReader,Uint8Array,atob,setTimeout,navigator:{userActivation:{isActive:false}},
    webkit:{messageHandlers:{oyudentCAD:{postMessage}}},oyudentDesktop:existing};
  page.window=page;
  vm.runInNewContext(source,page);
  return page;
}
test("WebKit transfers binary subranges in bounded chunks and handles save cancellation",async()=>{
  const chunks=[],names=[];
  const {oyudentDesktop:d}=host(async({op,value})=>{
    if(op===1)chunks.length=0;
    if(op===2){
      assert.ok(value.length<=1048576);chunks.push(Buffer.from(value,"base64"));
    }
    if(op===3){names.push(value);return names.length>1?"cancelled":"saved"}
    if(op===4)return JSON.stringify({area:10,volume:4,faces:7,device:"Test"});
    return "ok";
  });
  const bytes=Uint8Array.from({length:1800000},(_,i)=>i%251).subarray(3,1799999);
  assert.equal(d.platform,"macos");
  assert.equal(await d.save(bytes,"Crown.oycad"),true);
  assert.equal(chunks.length,3);
  assert.deepEqual(Buffer.concat(chunks),Buffer.from(bytes));
  assert.equal(await d.save(bytes.subarray(3,30),"Crown.oycad"),false);
  assert.deepEqual(names,["Crown.oycad","Crown.oycad"]);
  assert.equal((await d.auditSTL(bytes.slice(0,250))).device,"Test");
  assert.deepEqual(Buffer.concat(chunks),Buffer.from(bytes.slice(0,250)));
});
test("WebKit rejects conflicting calls and recovers after a native failure",async()=>{
  let n=0;
  const {oyudentDesktop:d}=host(async({op})=>{
    if(op===3&&n++===0)throw Error("Disk full");
    return "saved";
  });
  const a=new Uint8Array([5,7,8]);
  const first=d.save(a,"test.json");
  await assert.rejects(d.auditSTL(a),/Finish/);
  await assert.rejects(first,/Disk full/);
  await assert.rejects(d.save(new Uint8Array(),"empty.json"),/256 MiB/);
  assert.equal(await d.save(a,"test.json"),true);
});
test("only changed dirty state crosses the native bridge and existing host is left alone",()=>{
  const values=[];
  const app=host(async({op,value})=>values.push([op,value]));
  app.oyudentDirty=false;app.oyudentDirty=true;app.oyudentDirty=true;app.oyudentDirty=false;
  assert.deepEqual(values,[[0,1],[0,0]]);
  const win={platform:"windows"};
  assert.equal(host(()=>{},win).oyudentDesktop,win);
});
test("WebKit catalog requires user activation, permits fixed keys and passes no case bytes",async()=>{
  const data=Buffer.alloc(800000,0x65);data.set([80,75,3,4]);
  const parts=[".",data.subarray(0,786432).toString("base64"),data.subarray(786432).toString("base64"),""];
  const log=[];
  const page=host(async({op,value})=>{
    log.push([op,value]);
    if(op===5)return "opened";
    if(op===6)return "started";
    if(op===7)return parts.shift();
  });
  const d=page.oyudentDesktop;
  await assert.rejects(d.openLibrary("dundee"),/Select/);
  await assert.rejects(d.downloadLibrary(),/Select/);
  page.navigator.userActivation.isActive=true;
  await assert.rejects(d.openLibrary("https://example.com"),/Unknown/);
  assert.deepEqual(log,[]);
  for(const key of ["dundee","teethzip"])assert.equal(await d.openLibrary(key),true);
  const request=d.downloadLibrary();
  await assert.rejects(d.downloadLibrary(),/already/);
  const file=await request;
  assert.equal(file.name,"Dundee.zip");assert.equal(file.type,"application/zip");
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),data);
  assert.deepEqual(log,[[5,"dundee"],[5,"teethzip"],[6,""],[7,""],[7,""],[7,""],[7,""],[8,""]]);
});
test("WebKit rejects incomplete, malformed and oversized archives and clears the native operation",async()=>{
  for(const chunks of [[],["PGh0bWw+"],["a".repeat(1048577)],
    [Buffer.from("PK\x03\x04"+"x".repeat(700000)).toString("base64"),...Array(6).fill(Buffer.alloc(700000).toString("base64"))]]){
    const ops=[];
    const page=host(async({op})=>{
      ops.push(op);
      if(op===6)return "started";
      if(op===7)return chunks.shift()??"";
    });
    page.navigator.userActivation.isActive=true;
    await assert.rejects(page.oyudentDesktop.downloadLibrary(),/ZIP|response/);
    assert.equal(ops.at(-1),8);
  }
});
