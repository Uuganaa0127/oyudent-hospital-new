'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm');
const {matrix}=require('../web/hub/qr.js');
const source=fs.readFileSync(require.resolve('../web/hub/desk-public.js'),'utf8');
const screen=fs.readFileSync(require.resolve('../server/desk_public.html'),'utf8');
const privateURL='https://192.168.55.102:8843/api/desk-screen#'+'g'.repeat(22);

test('the desk QR admits only a fixed HTTPS endpoint with an opaque fragment',()=>{
 assert.equal(matrix(privateURL).length,33);
 for(const invalid of [privateURL.replace('https:','http:'),privateURL.slice(0,-1),privateURL+'3',
  privateURL.replace('#','?user='),privateURL.replace('192.168.55.102','user:pass@localhost'),
  privateURL.replace('api/desk-screen','phone'),privateURL+'?phone=00000000'])assert.equal(matrix(invalid),null);
});

function fixtures(role,options={}){
 const nodes=new Map(), calls=[], sent=[];
 const at=k=>{if(!nodes.has(k))nodes.set(k,{innerHTML:'',textContent:'',value:'',checked:false});return nodes.get(k)};
 const d={open:true,querySelector:at,classList:{add(){}},addEventListener(){}};
 const w={location:{origin:'http://127.0.0.1:8791'},URL,setTimeout(){},clearTimeout(){},oyudentQR:url=>sent.push(url)};
 vm.runInNewContext(source,w);
 const context={role,valid:()=>true,revision:13,branch:{id:1,name:'Test'},T:a=>a,
  E:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
  clinic:{patients:[{id:3,name:'<Test>'}],visits:[{id:4,patient:3,start:'2027-01-02T12:00:00.000'}]},
  api:async (route,method,data)=>{
   assert.equal(route,'desk-links');assert.equal(method,'POST');calls.push(data);
   if(data.action==='issue')return {kind:data.kind,uid:'abc',expires:1,url:options.url||privateURL};
   if(data.action==='results')return {surveys:{count:0},items:[{kind:'consent',decision:'declined',visit:4,
     prompt:'<img src="x">',signedBy:'<i>',submitted:1}],links:[]};
  },
  modal(){return d}
 };
 const open=kind=>w.OyudentDeskPublic.open(context,4,kind);
 const panel=at('.dp-panel');
 const click=async action=>{
  panel.onclick({target:{closest:()=>({dataset:{dp:action},disabled:false})}});
  await new Promise(r=>setImmediate(r));
 };
 return {calls,sent,open,click,at,panel};
}
test('an existing consent draft loses staff approval when edited and is escaped when read',async()=>{
 const {open,at,calls,sent,panel,click}=fixtures('reception');
 open('consent');
 assert.ok(panel.innerHTML.includes('&lt;Test&gt;'));
 const input=at('[name=prompt]'),checkbox=at('[name=reviewed]');
 checkbox.checked=true;input.value='I accept this fictional form.';input.oninput();
 assert.equal(checkbox.checked,false);await click('issue');assert.equal(calls.length,0);
 checkbox.checked=true;await click('issue');
 assert.equal(calls[0].revision,13);assert.equal(calls[0].visit,4);assert.equal(calls[0].prompt,input.value);
 assert.deepEqual(sent,[privateURL]);
 await click('results');
 assert.ok(panel.innerHTML.includes('Declined'));assert.ok(panel.innerHTML.includes('&lt;img'));
 assert.doesNotMatch(panel.innerHTML,/<img|<i>/);
});
test('loopback samples offer a preview and do not show an unreachable phone QR',async()=>{
 const f=fixtures('admin',{url:'http://127.0.0.1:41325/api/desk-screen#'+'f'.repeat(22)});
 f.open('checkin');await f.click('issue');assert.equal(f.sent.length,0);
 assert.match(f.panel.innerHTML,/Open form here/);assert.match(f.panel.innerHTML,/This computer only/);
 for(const role of ['doctor','billing','lab','patient']){
  const restricted=fixtures(role);restricted.open('survey');assert.equal(restricted.panel.innerHTML,'');
 }
});
test('the phone page has no app code, third party scripts, patient data or credential store',()=>{
 assert.doesNotThrow(()=>new vm.Script(screen.split('<script>')[1].split('</script>')[0]));
 assert.match(screen,/history\.replaceState/);
 assert.match(screen,/credentials:'omit'/);
 assert.match(screen,/fetch\('\/api\/desk-submit'/);
 assert.doesNotMatch(screen,/localStorage|indexedDB|document\.cookie|sessionStorage|\/api\/state|<script src=|<link /);
});
