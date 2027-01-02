'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {applianceStudio,hospitalDownload}=require('./appliance_studio.js');
const html=fs.readFileSync(path.join(__dirname,'../assets/studios/splint.html'),'utf8');
function editor(){
 const ctx=vm.createContext({TextEncoder,TextDecoder,atob,btoa});
 for(const [,name,src] of html.matchAll(/<script data-cad-kernel>\s*\/\/ ([^\r\n]+)\r?\n([\s\S]*?)<\/script>/g))vm.runInContext(src,ctx,{filename:name});
 const a=vm.runInContext('({S:CadSplintCase,O:CadOutline,surface:Surface,read:CadImport.read})',ctx);
 return {...a,mode:m=>applianceStudio(a.S,a.surface,m)};
}
test('packaged editor includes the mode switch, kernels, export fallback and no teaching scan dependency',()=>{
 assert.ok(html.includes(applianceStudio.toString().replace(/\r\n/g,'\n')));
 assert.ok(html.includes(hospitalDownload.toString().replace(/\r\n/g,'\n')));
 assert.doesNotMatch(html,/if\(CadSamples\.upper\)splints\(\)/);
 for(const [,src] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(src);
});
test('four appliance drafts use different exterior geometry, round trip in native coordinates and export research STL',()=>{
 const {S,O,mode}=editor();
 for(const arch of ['upper','lower']){
  const baseline=[];
  for(const id of ['splint','nightguard']){
   const A=mode(id),initial=A.practice(arch);
   const draft=S.build(initial,initial.options,O.suggest(initial.scan));
   assert.equal(draft.appliance,id);
   assert.equal(draft.axis,arch==='upper'?'-Z':'+Z');
   assert.equal(draft.result.metrics.estimated,0);
   assert.ok(draft.outline.length>6);
   assert.equal(draft.options.flatness,id==='splint'?1:.3);
   const serialized=S.save(draft);
   const reopened=A.load(serialized.buffer);
   assert.equal(reopened.appliance,id);
   assert.deepEqual(reopened.result.mesh.vertices,draft.result.mesh.vertices);
   const stl=S.stl(reopened);
   assert.match(Buffer.from(stl.subarray(0,80)).toString(),/RESEARCH ONLY.*NOT FOR FABRICATION/);
   assert.equal(stl.byteLength,84+50*draft.result.mesh.triangles.length/3);
   baseline.push(draft.result.mesh.vertices);
   assert.throws(()=>mode(id==='nightguard'?'splint':'nightguard').load(serialized.buffer),/Open this project in/);
   if(arch==='upper'&&id==='nightguard'){
    const review=S.inspect(reopened);
    assert.ok(review.wall.count>0);
    assert.ok(review.bite.count>0);
    assert.equal(S.report(reopened,review,null).appliance,id);
    assert.match(A.worklist(reopened,review).scope,/Research/);
   }
  }
  assert.notDeepEqual(baseline[0],baseline[1]);
 }
});
test('hospital scans are not silently replaced, and changing arch swaps meshes',async()=>{
 const {mode,read}=editor(),A=mode('nightguard');
 const file=(kind,z)=>({kind,name:kind+'.obj',arrayBuffer:async()=>new TextEncoder().encode('v 0 0 '+z+'\nv 20 0 '+z+'\nv 0 20 '+z+'\nf 1 2 3').buffer});
 const upper=file('upper',3),lower=file('lower',1);
 const p=await A.linked([lower,upper],read);
 assert.equal(p.demo,false);assert.equal(p.arch,'upper');
 const swapped=A.swap(p,'lower');assert.equal(swapped.raw,p.other);assert.equal(swapped.other,p.raw);
 assert.equal(swapped.axis,'+Z');assert.equal(swapped.appliance,'nightguard');
 const single=await A.linked([lower],read);assert.equal(single.arch,'lower');assert.equal(single.other,null);
 assert.match(A.worklist(single,null).open.join(' '),/Opposing scan missing/);
 await assert.rejects(A.linked([upper,upper],read),/one scan per arch/);
 await assert.rejects(A.linked([upper,{...lower,arrayBuffer:async()=>new ArrayBuffer(0)}],read));
});
