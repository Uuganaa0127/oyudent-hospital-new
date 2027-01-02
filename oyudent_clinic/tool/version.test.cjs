'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {readVersion}=require('./version.cjs');
const V=require('../web/hub/version.js');
const yaml=(v='1.1.0+10')=>'name: oyudent_clinic\nversion: '+v+'\n';
const current=V.local(readVersion(yaml()));
test('Update states explain progress, restart and failure in both languages',()=>{
 const text=(phase,mn=false)=>V.describe({phase,done:3,total:4,target:'v1.1.1+11'},(en,local)=>mn?local:en);
 assert.match(text('downloading'),/75%/);
 assert.match(text('ready'),/Save your work/);
 assert.match(text('ready',true),/хадгал/);
 assert.match(text('invalid'),/unchanged/);
 assert.doesNotMatch(text('offline'),/No newer/);
 assert.match(text('available'),/v1\.1\.1\+11/);
});
const row=(tag_name,file='Oyudent-Hospital-1.2.0-Windows-x64.zip')=>({tag_name,assets:[{name:file,state:'uploaded',size:3999}]});
const online=(source,list)=>async(url,opts)=>{
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.referrerPolicy,'no-referrer');
 assert.equal(opts.redirect,'error');
 assert.equal(opts.cache,'no-store');
 assert.equal(opts.body,undefined);
 if(url==='https://raw.githubusercontent.com/Uuganaa0127/oyudent-hospital-new/main/oyudent_clinic/pubspec.yaml'){
  return {ok:true,text:async()=>source};
 }
 assert.equal(url,'https://api.github.com/repos/Uuganaa0127/oyudent-hospital-new/releases?per_page=30');
 return {ok:true,json:async()=>list};
};
test('Desktop packaging and the main version check use the same pubspec',()=>{
 const s=fs.readFileSync(path.join(__dirname,'../pubspec.yaml'),'utf8');
 assert.deepEqual(V.mainVersion(s),V.local(readVersion()));
 assert.equal(V.mainVersion(yaml().replace('oyudent_clinic','other')),null);
 for(const x of [yaml('1.0+3'),yaml('1.1.0+65535'),yaml('1.0.0+0'),yaml()+yaml()]){
  assert.throws(()=>readVersion(x));assert.equal(V.mainVersion(x),null);
 }
});
test('Build numbers and patch numbers compare numerically, including multi-digit numbers',async()=>{
 for(const [value,state] of [['1.1.0+10','current'],['1.0.9+59','ahead'],['1.1.0+11','source'],['1.10.0+12','source']]){
  const result=await V.check(current,'win',online(yaml(value),[]));
  assert.equal(result.status,state);
  assert.equal(result.release,null);
 }
});
test('A public version needs a matching uploaded stable package to offer a download',async()=>{
 const rows=[row('v1.1.0'),row('v1.2.0','Oyudent-Hospital-1.2.0-macOS-universal.zip'),row('v2.0.0-beta'),row('v2.1.0','other-Windows.zip'),
  {...row('v3.0.0'),prerelease:true},{...row('v4.0.0'),draft:true},row('v1.5.0','fake.txt')];
 assert.equal((await V.check(current,'win',online(yaml('1.2.0+11'),rows))).status,'source');
 const mac=await V.check(current,'mac',online(yaml('1.2.0+11'),rows));
 assert.equal(mac.status,'download');
 assert.equal(mac.release.url,'https://github.com/Uuganaa0127/oyudent-hospital-new/releases/tag/v1.2.0');
 assert.equal((await V.check(current,'win',online(yaml(),[row('v1.1.0+11')]))).status,'download');
});
test('Offline and malformed responses never report that an installation is current',async()=>{
 for(const f of [async()=>{throw Error('offline')},async()=>({ok:false}),online('not a pubspec',[]),online(yaml(),{})]){
  assert.equal((await V.check(current,'win',f)).status,'unknown');
 }
});
