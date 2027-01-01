'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=path.join(__dirname,'../web');
const loader=fs.readFileSync(path.join(web,'hub/start.js'),'utf8');

// Hold every download until the test signals completion. This catches a
// request waterfall independently of the machine's local disk or HTTP speed.
function launch(search='?station=tour'){
 const tags=[],links=[],loading={textContent:'Oyudent'};
 const document={
  getElementById:id=>id==='loading'?loading:null,createElement:name=>({name}),
  body:{append:s=>tags.push(s)},head:{append:l=>links.push(l)}
 };
 vm.runInNewContext(loader,{URLSearchParams,location:{search,hash:''},
  sessionStorage:{getItem:()=>null},window:{},document});
 return {tags,links,loading};
}
test('Hospital requests all modules up front and starts once, in dependency order',()=>{
 const {tags,links}=launch();
 const deps=tags.slice(),names=deps.map(t=>t.src);
 assert.ok(deps.length>1);
 assert.ok(deps.every(t=>t.async===false));
 assert.ok(!names.includes('hub/app.js'));
 for(const [a,b] of [['model','studios'],['renderer','scene'],['scene','chairs'],['ops','supply']]){
  const index=names.indexOf('hub/'+a+'.js');
  assert.ok(index>=0&&index<names.indexOf('hub/'+b+'.js'));
 }
 const preloads=links.filter(l=>l.rel==='preload'&&l.as==='script').map(l=>l.href);
 assert.deepEqual(preloads,['hub/app.js']);
 const requested=new Set([...names,...preloads]);
 for(const url of requested)assert.ok(fs.statSync(path.join(web,url)).size>0);
 for(const tag of deps.slice(0,-1))tag.onload();
 assert.equal(tags.length,deps.length);
 deps.at(-1).onload();
 assert.deepEqual(tags.map(t=>t.src),[...requested]);
 assert.ok(tags.every(t=>t.async===false));
});
test('an unavailable module leaves the first diagnostic visible and keeps the shell closed',()=>{
 const {tags,loading}=launch('?station=join');
 for(const t of tags.slice()){
  if(['hub/model.js','hub/studios.js'].includes(t.src))t.onerror();
  else t.onload();
 }
 assert.match(loading.textContent,/Could not load hub\/model\.js/);
 assert.ok(!tags.some(t=>t.src==='hub/app.js'));
});
test('portal routes do not preload the staff application',()=>{
 const {tags,links}=launch('?portal=1');
 assert.deepEqual(tags.map(t=>t.src),['flutter_bootstrap.js']);
 assert.deepEqual(links,[]);
});
