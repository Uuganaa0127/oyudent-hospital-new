'use strict';
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),test=require('node:test');
const source=fs.readFileSync(require('node:path').join(__dirname,'../web/jaw/rim-launch.js'),'utf8');
const origin='http://127.0.0.1:8791',foreign='http://localhost:8791';
class Events {
 constructor(){this.handlers=new Map();}
 addEventListener(t,fn,options={}){let handlers=this.handlers.get(t);if(!handlers)this.handlers.set(t,handlers=new Set());handlers.add(fn)}
 removeEventListener(t,fn){this.handlers.get(t)?.delete(fn)}
 emit(t,v={}){const e={...v,preventDefault(){this.defaultPrevented=true}};for(const f of this.handlers.get(t)||[])f(e);this['on'+t]?.(e);return e;}
}
class Element extends Events {
 constructor(tag,d){super();Object.assign(this,{tagName:tag.toUpperCase(),nodeType:1,ownerDocument:d,style:{},children:[],attributes:{}});
 if(tag==='iframe')this.contentWindow={sent:[],postMessage(m,o){this.sent.push([m.type,o])}};}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentNode?.isConnected}
 getAttribute(k){return this.attributes[k]}
 setAttribute(k,v){this.attributes[k]=v}
 append(e){e.parentNode=this;this.children.push(e);this.obs?.([{addedNodes:[e]}])}
 before(e){e.parentNode=this.parentNode;this.parentNode.children.splice(this.parentNode.children.indexOf(this),0,e)}
 remove(){if(!this.parentNode)return;this.parentNode.children.splice(this.parentNode.children.indexOf(this),1);this.parentNode=null}
 click(){this.emit('click')}
 focus(){this.ownerDocument.activeElement=this}
 showModal(){assert(this.isConnected);this.open=true}
 close(){if(!this.open)return;this.open=false;this.emit('close')}
 esc(){if(!this.emit('cancel').defaultPrevented)this.close()}
 querySelectorAll(q){return this.children.flatMap(c=>[...(q.split(',').includes(c.tagName.toLowerCase())?[c]:[]),...c.querySelectorAll(q)])}
}
function make(url='/',parent=null,frameElement=null){
 const w=new Events(),location=new URL(url,origin);
 const intervals=new Map();
 const d={location,documentElement:{lang:'en'},currentScript:{src:origin+'/jaw/rim-launch.js'},defaultView:w,
 getElementById(id){return this.body.querySelectorAll('button,dialog,iframe').find(c=>c.id===id)},
 querySelector(q){return this.selectors[q]},selectors:{},createElement(tag){return new Element(tag,this)}};
 d.body=d.createElement('body');
 const jaw=location.pathname.endsWith('/jaw/index.html')||location.pathname.endsWith('/jaw/');
 const target=d.createElement('button');d.body.append(target);
 if(jaw)d.selectors['.scanHeader #demo']=d.selectors['.scanHeader']=target;
 else if(location.pathname.endsWith('ortho.html'))d.selectors['header > .actions #localAIOpen']=target;
 Object.assign(w,{window:w,parent:parent||w,document:d,location,frameElement,length:0,URL,URLSearchParams,
 MutationObserver:class {constructor(cb){this.cb=cb}observe(el){el.obs=this.cb}},
 setInterval(cb,ms){intervals.set(cb,ms);return cb},clearInterval(cb){intervals.delete(cb)},
 tick(ms){for(const [cb,n] of intervals)if(n===ms)cb()},run(){vm.runInNewContext(source,w,{filename:'rim-launch.js'})},
 msg(f,type,o=origin){this.emit('message',{data:{type},source:f,origin:o})},
 getDialog(){return d.getElementById('oyudent-rim-overlay')},
 study:Object.freeze({id:'0987',points:[{x:2,y:3}]}),stops:[]});
 for(const x of jaw?['stopVideo']:['stopCamera','stopPlay'])w[x]=()=>w.stops.push(x);
 return w;
}
function mount(w,path,mode='normal'){
 const f=w.document.createElement('iframe'),c=make(path,w,f);
 f.src=c.location.href;f.contentDocument=c.document;f.contentWindow=c;
 w[w.length++]=c;
 if(mode==='late'){w.tick(1000);return c}
 if(mode==='load')f.contentDocument=null;
 w.document.body.append(f);
 f.contentDocument=c.document;f.emit('load');return c;
}
for(const [name,path,mode] of [['Ortho','/assets/assets/studios/ortho.html#case','load'],['Jaw MN','/jaw/index.html?lang=mn&tool=viewer#case','normal'],['Jaw EN','/jaw/','normal'],['Ortho late shadow','/assets/assets/studios/ortho.html','late']]){
 test(name+': launch, duplicate, ready, wrong messages, cancel/close, study preservation, reopen, fallback',()=>{
  const w=make();w.run();
  const c=mount(w,path,mode),d=c.document,study=c.study,src=c.frameElement.src;
  if(name.startsWith('Jaw'))c.run();
  for(let i=0;i<3;i++)c.frameElement.emit('load');
  assert.equal(d.body.querySelectorAll('button').length,2);
  const b=d.getElementById('rimOpen');assert(b);b.click();b.click();
  assert.deepEqual(c.stops,name.startsWith('Jaw')?['stopVideo']:['stopCamera','stopPlay']);
  const dialog=w.getDialog();assert(dialog?.open);assert.equal(w.document.body.querySelectorAll('dialog').length,1);
  const [f,bail]=dialog.children,frame=f.contentWindow;
  assert.equal(f.src,origin+'/jaw/rim.html'+(name.includes('MN')?'#mn':''));
  assert.equal(f.referrerPolicy,'no-referrer');assert(f.allow.includes("camera 'none'"));
  for(const t of ['oyudent-rim-ready','oyudent-close-rim']){
   w.msg(frame,t,foreign);w.msg(c,t);w.msg(null,t);assert(bail.isConnected);assert(dialog.open);
  }
  w.msg(frame,'oyudent-rim-ready');assert(!bail.isConnected);dialog.esc();
  assert.deepEqual(frame.sent,[['oyudent-request-close-rim',origin]]);assert(dialog.open);
  w.tick(400);assert(dialog.open);w.msg(frame,'oyudent-close-rim');assert(!w.getDialog());
  assert.equal(w.handlers.get('message').size,0);assert.equal(d.activeElement,b);assert.equal(c.study,study);assert.equal(c.frameElement.src,src);assert.equal(c.frameElement.contentDocument,d);
  b.click();w.msg(frame,'oyudent-close-rim');assert(w.getDialog()?.open);w.getDialog().children[1].click();assert(!w.getDialog());
  b.click();w.getDialog().esc();assert(!w.getDialog());
 });
}
test('skip wrong-origin, null document, throwing frame, camera, arbitrary page',()=>{
 const w=make();w.run();
 for(const p of [foreign+'/jaw/index.html',foreign+'/assets/assets/studios/ortho.html','/jaw/index.html#camera','/assets/assets/studios/splint.html','/unrelated/ortho.html']){
   const c=mount(w,p);assert(!c.document.getElementById('rimOpen'));
 }
 const f=w.document.createElement('iframe');f.contentDocument=null;w.document.body.append(f);
 Object.defineProperty(f,'contentDocument',{get(){throw Error('Permission denied')}});
 f.emit('load');assert(!w.getDialog())
});
test('case loses its document during overlay',()=>{
 const w=make();w.run();const c=mount(w,'/jaw/index.html#case');c.document.getElementById('rimOpen').click();
 c.frameElement=null;w.tick(400);assert(!w.getDialog());
});
test('native top Jaw MN with no query; anatomy AI disabled; direct attach mechanism',()=>{
 const w=make('/jaw/index.html');w.document.documentElement.lang='mn';w.run();
 w.document.getElementById('rimOpen').click();assert.equal(w.getDialog().children[0].src,origin+'/jaw/rim.html#mn');w.tick(400);assert(w.getDialog().open);
 const a=make('/jaw/index.html');a.document.selectors['meta[name="anatomy-ai"]']={};a.run();assert(!a.document.getElementById('rimOpen'));
 const parent=make();parent.run();const f=parent.document.createElement('iframe'),child=make('/jaw/index.html',parent,f);f.contentDocument=child.document;child.run();assert(child.document.getElementById('rimOpen'));
});

test('Ortho side panel survives tab changes, keeps study state, and returns to the same case',()=>{
 const w=make();w.run();
 const c=mount(w,'/assets/assets/studios/ortho.html#case');
 const d=c.document,study=c.study;
 const panel=d.createElement('section');panel.id='panel';d.body.append(panel);
 const lookup=d.getElementById.bind(d);
 d.getElementById=id=>id==='panel'?panel:lookup(id);
 d.head=d.createElement('head');
 let tabs=null;
 panel.querySelector=query=>query==='#orthomeasures'&&tabs?{closest:k=>k==='.tabs'?tabs:null}:
   query==='#rimOrtho'?lookup('rimOrtho'):null;
 function redraw(enabled){
   for(const el of [...panel.children])el.remove();
   tabs=enabled?{after:b=>panel.append(b)}:null;
   panel.obs([{addedNodes:[]}]);
 }
 c.frameElement.emit('load'); c.frameElement.emit('load');
 assert.equal(d.head.children.length,1);
 for(const page of ['setup','measures','reviews']){
   redraw(true);const b=d.getElementById('rimOrtho');
   assert.ok(b,page);assert.equal(panel.children.length,1);
   b.click();const dialog=w.getDialog();assert.ok(dialog.open);
   assert.equal(dialog.children[0].src,origin+'/jaw/rim.html');
   redraw(true);w.tick(400);assert.ok(dialog.open);
   w.msg(dialog.children[0].contentWindow,'oyudent-close-rim');
   assert.ok(!w.getDialog());assert.equal(c.study,study);
   assert.equal(d.activeElement,d.getElementById('rimOpen'));
 }
 redraw(false);assert.ok(!d.getElementById('rimOrtho'));assert.ok(d.getElementById('rimOpen'));
});
