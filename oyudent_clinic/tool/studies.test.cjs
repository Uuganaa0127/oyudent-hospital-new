'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const S=require('../web/hub/studies.js'),M=require('../web/hub/model.js');
const code=name=>fs.readFileSync(path.join(__dirname,'../web/hub',name+'.js'),'utf8');
const photo={id:1,patient:1,case:'Source A',name:'portrait.jpg',kind:'photo',size:3,blob:'0'.repeat(48),date:'2026-12-30',author:'Test'};
const upper={...photo,id:2,kind:'upper',name:'a.STL'};
const lower={...photo,id:3,kind:'lower',name:'b.stl'};
const profile={kind:'rim',view:'left',site:'middle',angle:-89,first:89,radius:4,sensitivity:0.5};
const front={...profile,view:'front',site:''},smile={...front,kind:'smile',view:'smile'};
const arch={kind:'arch',axis:'-Z',tiltX:-2,tiltY:1.5,step:0.12,distances:[6.125],gap:null};
const pair={...arch,distances:[],gap:{band:.2,within:45.61,negative:10.2}};
const input=(report,files=[1])=>({patient:1,case:photo.case,files,comment:'Verified',report,requestId:'a'.repeat(32)});
const row=(report,files=[1])=>S.demoRow(input(report,files),'Reviewer',1,1);
test('profiles use their own tragus definition and angular differences wrap at a half turn',()=>{
 for(const r of [profile,front,smile])assert.ok(S.bind(r,[photo],1,photo.case));
 assert.equal(S.separation(-89,89),2);assert.equal(S.separation(90,-90),0);
 assert.match(S.summary(profile),/Repeat difference 2.00°/);
 assert.match(S.summary({...front,sensitivity:null}),/Unbounded/);
 assert.match(S.summary({...front,angle:0}),/Signed angle 0.00°/);
 assert.equal(S.valid({...front,site:'middle'}),false);
 assert.equal(S.valid({...profile,site:''}),false);
 assert.equal(S.valid({...profile,view:'smile'}),false);
 for(const p of [{angle:NaN},{first:Infinity},{angle:-91},{radius:3},{sensitivity:-1},{author:'Other'}])
  assert.equal(S.valid({...profile,...p}),false);
});
test('source IDs, case, file kinds, gap confirmation, distance and axis constraints are enforced',()=>{
 assert.ok(S.bind(arch,[lower],1,photo.case));assert.ok(S.bind(pair,[upper,lower],1,photo.case));
 for(const group of [[upper],[lower,upper],[upper,upper],[photo,lower],[upper,{...lower,patient:2}],
   [upper,{...lower,case:'B'}],[upper,{...lower,name:'file.ply'}]])assert.equal(S.bind(pair,group,1,photo.case),false);
 assert.equal(S.bind(smile,[photo],2,photo.case),false);
 assert.equal(S.bind(profile,[photo],1,'Other'),false);
 for(const p of [{gap:null},{axis:'Y'},{step:0},{step:NaN},{tiltX:31},{distances:Array(9).fill(1)},
   {gap:{...pair.gap,band:0}},{gap:{...pair.gap,within:Infinity}},{gap:{...pair.gap,negative:-1}}])
  assert.equal(S.valid({...pair,...p}),false);
 assert.match(S.summary(pair),/45.61 mm²/);
});
test('do not compute differences across patients, files, profiles, projections, bands or arbitrary caliper picks',()=>{
 const a=row(profile),b=row({...profile,angle:87});
 assert.ok(S.comparable(a,b));
 for(const changed of [{...b,patient:2},{...b,case:'Other'},row({...profile,site:'inferior'}),row({...profile,view:'right'}),
    row(front),row(smile),row({...profile,radius:1}),row(profile,[2])])assert.equal(S.comparable(a,changed),false);
 assert.equal(S.comparable(row(arch,[2]),row(arch,[2])),false);
 const measure=r=>row({...pair,...r},[2,3]);
 assert.ok(S.comparable(measure({}),measure({gap:{...pair.gap,within:7}})));
 for(const p of [{axis:'+Z'},{step:.125},{tiltX:0},{tiltY:2},{gap:{...pair.gap,band:.1}}])
  assert.equal(S.comparable(measure(p),measure({})),false);
});

// Minimal browser event fixture. Executes the real host controllers and renders
// their strings. Studio-specific canvas tests cover the other side of the link.
function shell({remote=false,source=photo,request=fetch}={}){
 const nodes={},store=new Map(),handlers={},dialogs=[],frames=[],sent=[];
 const origin='http://127.0.0.1:8791';
 class Node{
  constructor(tag='div'){this.tag=tag;this.dataset={};this.parts={};this.classList={add(){}};this.isConnected=true}
  get innerHTML(){return this.html}
  set innerHTML(v){
   this.html=v;
   for(const m of v.matchAll(/ id="([^"]+)"/g))nodes[m[1]]=new Node();
   if(v.startsWith('<form>'))this.firstChild=new Node('form');
   this.lastChild={replaceWith:f=>{frames.push(f)}};
  }
  showModal(){this.open=true;dialogs.push(this)}
  close(){this.open=false;this.onclose?.()}
  addEventListener(k,f){this[k]=f}
  setAttribute(k,v){this[k]=v}
  replaceWith(n){nodes.desk=n}
  append(){}
  replaceChildren(){}
  remove(){this.isConnected=false}
  get value(){return this._value||''}
  set value(v){this._value=v}
  querySelector(sel){if(sel[0]==='#')return nodes[sel.slice(1)];return this.parts[sel]??=new Node()}
 }
 const popup=()=>dialogs.filter(d=>d.open&&d.className==='hmodal').at(-1);
 const document={getElementById:k=>nodes[k],body:new Node(),documentElement:new Node(),addEventListener(){},
   querySelector:s=>s.includes('dialog')?popup():null,
   querySelectorAll:s=>s.includes('.warn')?dialogs.filter(d=>d.open).map(d=>d.querySelector('.warn')):dialogs,
   createElement(tag){
    const n=new Node(tag);
    if(tag==='iframe')n.contentWindow={postMessage:(data,target)=>{sent.push({data,target})}};
    return n;
   }};
 const clinic=M.seed(true);clinic.tables.files=[source];
 store.set(M.key,M.encode(clinic));nodes.loading=new Node();
 const w={document,location:{search:remote?'?station=join':'',origin,protocol:'http:'},navigator:{},
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},crypto:globalThis.crypto,URLSearchParams,
  setInterval(){},setTimeout,clearTimeout,AbortController,fetch:request,
  addEventListener:(k,f)=>handlers[k]=f,removeEventListener(){},
  MutationObserver:class{observe(){}disconnect(){}},FormData:class{constructor(form){return Object.entries(form.fields)}},
  indexedDB:{open(){const r={};queueMicrotask(()=>{
   r.result={close(){},transaction(){const tx={objectStore:()=>({get(){return {result:new Uint8Array([1,2,3])}}})};
    queueMicrotask(()=>tx.oncomplete());return tx}};
   r.onsuccess();
  });return r}}
 };
 // Suppress the transient notification timer without suppressing API timeouts.
 w.setTimeout=(cb,ms)=>ms===4700?null:setTimeout(cb,ms);
 w.window=w;vm.createContext(w);
 for(const n of ['qr','ops','model','studies','studios','passports','directory','launcher','app'])vm.runInContext(code(n),w);
 const click=(a,id='')=>nodes.desk.onclick({target:{closest:()=>({dataset:{do:a,id:String(id)},closest(){return null}})}});
 async function open(tool='rim',view='left'){
  await click('patient',1);await click('tab','files');
  if(nodes.photo)nodes.photo.value='1';
  if(nodes.rimView)nodes.rimView.value=view;
  await click('caseStudio',tool);
  const frame=frames.at(-1);assert.ok(frame);
  const message=(data,other={})=>handlers.message({origin,source:frame.contentWindow,data,...other});
  message({type:tool==='arch'?'oyudent-precision-ready':'oyudent-rim-ready'});
  assert.equal(sent.at(-1).target,origin);
  const {data}=sent.at(-1);assert.match(data.linkId,/^[0-9a-f]{32}$/);
  const review=(report,other={},overrides={})=>message({type:'oyudent-study-review',linkId:data.linkId,report,...overrides},other);
  return {review,data,frame};
 }
 async function submit(fields={checked:'on',comment:'Checked'}){
  const form=popup().firstChild;form.fields=fields;await form.onsubmit({preventDefault(){}});
 }
 return {w,store,nodes,dialogs,click,popup,open,submit,view:()=>nodes.workspace.innerHTML};
}
test('linked review validates frame, origin, token and view before opening, and never auto-signs',async()=>{
 const h=shell({source:{...photo,name:'<img onerror=demo>.jpg'}});
 const {review,data}=await h.open();
 assert.equal(data.view,'left');assert.equal(data.type,'oyudent-rim-photo');
 assert.equal(data.patient,undefined);
 review(profile,{source:{}});review(profile,{origin:'https://elsewhere.invalid'});
 review(profile,{},{linkId:'0'.repeat(32)});review(front);review({...profile,patient:999});
 assert.equal(h.popup(),undefined);
 review(profile);
 assert.match(h.popup().innerHTML,/PT-0001/);
 assert.match(h.popup().innerHTML,/&lt;img/);assert.doesNotMatch(h.popup().innerHTML,/<img onerror/);
 const chart=()=>M.decode(h.store.get(M.key));
 assert.equal(chart().tables.history,undefined);
 await h.submit({comment:'test'});assert.equal(chart().tables.history,undefined);
 // Another window adds an unrelated visit while the review remains open.
 const next=chart();next.visits[0].service='Another update';h.store.set(M.key,M.encode(next));
 await h.submit();assert.equal(chart().tables.history.length,1);
 assert.equal(chart().visits[0].service,'Another update');assert.equal(chart().tables.history[0].study.report.angle,-89);
 assert.match(h.popup().innerHTML,/Saved to chart/);
 h.popup().close();review(profile);assert.match(h.popup().innerHTML,/Already signed/);h.popup().close();
 review({...profile,angle:89});assert.match(h.popup().innerHTML,/Absolute angle difference  2.00°/);
 await h.submit();h.popup().close();assert.equal(chart().tables.history.length,2);
 assert.match(h.view(),/Signed measurements/);
 await h.click('study',2);assert.match(h.popup().innerHTML,/Previous reading/);
 h.popup().close();await h.click('tab','timeline');assert.match(h.view(),/data-do="study"/);
});
test('a replaced source in another demo window blocks saving, and a closed studio cannot submit',async()=>{
 const h=shell(),{review,frame}=await h.open('smile','smile');
 review(smile);
 const c=M.decode(h.store.get(M.key));c.tables.files[0].blob='f'.repeat(48);
 h.store.set(M.key,M.encode(c));await h.submit();
 assert.match(h.popup().querySelector('.warn').textContent,/source files changed/);
 assert.equal(M.decode(h.store.get(M.key)).tables.history,undefined);
 h.popup().close();h.dialogs[0].close();frame.isConnected=false;
 review(smile);assert.equal(h.popup(),undefined);
});
test('an interrupted reply after server commit can be retried without duplicating the note',async t=>{
 const bootstrap=[
  'import tempfile,sys','from pathlib import Path','from desktop import serve',
  'with tempfile.TemporaryDirectory() as root,serve(Path(root)/"test.sqlite",0) as port:',
  '    print(port,flush=True)','    sys.stdin.readline()'].join('\n');
 const proc=spawn(process.env.PYTHON||'python3',['-B','-c',bootstrap],{cwd:path.join(__dirname,'../server'),stdio:['pipe','pipe','inherit']});
 t.after(()=>proc.stdin.end());
 const [output]=await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>[0])]);
 const port=Number(output);assert.ok(port);
 const endpoint='http://127.0.0.1:'+port,admin=M.link(endpoint);
 const pass='fixture-only-'+port;
 await admin.login(true,'reviewer',pass);
 const info=await admin.api('state');
 info.clinic.patients=[M.patient(1,'Example','00001234')];
 const blob=await admin.api('blob','POST',new Uint8Array([1,2,3]));
 info.clinic.tables.files=[{...upper,id:1,blob:blob.key}];
 await admin.api('save','POST',info);
 const saves=[];
 const h=shell({remote:true,request:async (path,opts)=>{
  const res=await fetch(path.replace('http://127.0.0.1:8795',endpoint),opts);
  if(path.endsWith('/study')){
   saves.push(opts.body);
   if(saves.length===1){assert.equal(res.status,200);await res.json();throw Error('Reply was lost.')}
  }
  return res;
 }});
 for(let n=0;n<200&&!h.nodes.login?.onsubmit;n++)await new Promise(resolve=>setTimeout(resolve,10));
 const form=h.nodes.login;form.user={value:'reviewer'};form.password={value:pass};
 await form.onsubmit({preventDefault(){},target:form});
 const {review,data}=await h.open('arch');assert.equal(data.files[0].kind,'upper');
 review(arch);
 await h.submit();assert.match(h.popup().querySelector('.warn').textContent,/Receipt unavailable/);
 assert.equal((await admin.api('state')).clinic.tables.history.length,1);
 await h.submit();assert.equal(saves.length,2);assert.equal(saves[0],saves[1]);
 assert.match(h.popup().innerHTML,/Saved to chart/);assert.match(h.view(),/Signed measurements/);
 const result=await admin.api('state');
 assert.equal(result.clinic.tables.history.length,1);
 assert.equal(result.clinic.tables.history[0].author,'reviewer');
 assert.equal(result.clinic.tables.history[0].study.report.distances[0],6.125);
 assert.equal(result.clinic.tables.history[0].study.comment,'Checked');
 await admin.logout();
});
