'use strict';
// Exercise the real controller and its same-origin handoff with a minimal
// DOM. Image decoding and model output are stubbed, not a detector test.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const test=require('node:test'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(path.join(__dirname,'../web/jaw',file));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(hash){
  const html=read('rim.html').toString(),nodes={},calls=[],listeners=[],origin='http://127.0.0.1';
  const context=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]||(()=>{})});
  class Node{
    constructor(){
      this.children=[];this.style={};this.classList={toggle(){},add(){},remove(){}};
    }
    set innerHTML(value){this.children=Array.from(value.matchAll(/<(\w+)>/g),()=>new Node())}
    append(node){this.children.push(node)}
    addEventListener(name,cb){this['on'+name]=cb}
    setAttribute(k,v){this[k]=v}
    getContext(){return context}
    getBoundingClientRect(){return {width:1000,height:760,left:0,top:0}}
    click(){if(!this.disabled)this.onclick?.()}
    showModal(){this.open=true}
    close(val){this.open=false;this.returnValue=val;this.onclose?.()}
    focus(){}
    setPointerCapture(){}
  }
  for(const [,id]of html.matchAll(/\bid="([^"]+)"/g))nodes[id]=new Node();
  const document={documentElement:{},createElement:()=>new Node(),getElementById:id=>nodes[id],querySelector:()=>new Node(),querySelectorAll:()=>[]};
  const reviews=[];
  const parent={postMessage:(m,target)=>{
    calls.push(m.type);
    if(m.type==='oyudent-study-review')reviews.push({message:JSON.parse(JSON.stringify(m)),target});
  }};
  let job;
  const env={document,parent,devicePixelRatio:1,location:{hash,origin,search:''},URLSearchParams,Blob,ArrayBuffer,URL,
    setTimeout,clearTimeout,Image:class {async decode(){this.naturalWidth=1000;this.naturalHeight=760}},
    ResizeObserver:class {observe(){}},createImageBitmap:async()=>({close(){}}),
    addEventListener:(type,cb)=>{if(type==='message')listeners.push(cb)},
    Worker:class {constructor(){job=this}postMessage(){}terminate(){this.stopped=true}}};
  env.window=env;
  vm.createContext(env);
  for(const file of ['rim-geometry.js','rim.js'])vm.runInContext(read(file).toString(),env,{filename:file});
  const send=async(overrides={},mime='image/png',fields={})=>{
    const bytes=await new Blob([read('rim-front.png')]).arrayBuffer();
    for(const cb of listeners)cb({source:parent,origin,data:{type:'oyudent-rim-photo',bytes,mime,...fields},...overrides});
    await tick();
  };
  return {nodes,calls,reviews,send,job:()=>job};
}
test('only the embedding origin can offer a photo and the first valid request needs confirmation',async()=>{
  const {nodes,calls,send}=setup('#smile-mn');
  assert.equal(nodes.toolName.textContent,'Инээмсэглэлийн шугам');
  assert.deepEqual(calls,['oyudent-rim-ready']);
  nodes.lang.click();
  await send({source:{}});await send({origin:'https://other.invalid'});
  assert.ok(!nodes.modal.open);
  await send();assert.ok(nodes.modal.open);
  assert.equal(nodes.source.textContent,'No photo');
  nodes.cancel.click();await tick();await send();
  assert.ok(!nodes.modal.open);
  assert.equal(nodes.source.textContent,'No photo');
});
test('inconsistent MIME fails before replacing the image',async()=>{
  const {nodes,send}=setup('#smile');
  await send({},'image/jpeg');
  assert.ok(nodes.modal.open);assert.match(nodes.modalTitle.textContent,/open this image/);
  assert.equal(nodes.source.textContent,'No photo');
});
test('model preview requires acceptance, undo restores the previous state, tab change cancels inference',async()=>{
  const {nodes,send,job}=setup('#smile');
  await send();nodes.ok.click();await tick();
  assert.equal(nodes.source.textContent,'Local photo');
  const points=new Array(478);
  points[468]={x:.3,y:.3};points[473]={x:.7,y:.3};
  points[61]={x:.4,y:.65};points[291]={x:.6,y:.65};
  nodes.detect.click();await tick();
  job().onmessage({data:{points}});
  assert.equal(nodes.angle.textContent,'—');
  assert.ok(!nodes.accept.hidden);nodes.accept.click();
  assert.equal(nodes.angle.textContent,'0.0°');
  nodes.repeat.click();assert.equal(nodes.angle.textContent,'—');
  nodes.repeat.click();assert.equal(nodes.angle.textContent,'0.0°');
  nodes.undo.click();assert.equal(nodes.angle.textContent,'—');
  nodes.detect.click();await tick();
  const delayed=job();
  nodes.tabs.children[0].click();assert.ok(delayed.stopped);
  delayed.onmessage({data:{points}});
  nodes.tabs.children[3].click();assert.ok(nodes.proposal.hidden);
  assert.equal(nodes.angle.textContent,'—');
});

test('smile silhouettes are temporary, follow accepted lip marks and leave measurements unchanged',async()=>{
  const {nodes,send,job}=setup('#smile');
  await send();nodes.ok.click();await tick();
  assert.ok(nodes.previewSmile.disabled);
  nodes.detect.click();await tick();
  const points=new Array(478);
  points[468]={x:.3,y:.34};points[473]={x:.7,y:.34};
  points[61]={x:.3,y:.63};points[291]={x:.7,y:.70};
  job().onmessage({data:{points}});
  assert.ok(nodes.previewSmile.disabled);
  nodes.accept.click();
  const angle=nodes.angle.textContent;
  const ops=[],context=nodes.shapeCanvas.getContext('2d');
  context.rotate=value=>ops.push(value);
  context.fill=()=>ops.push('fill');
  nodes.previewSmile.click();
  assert.ok(nodes.shapeDialog.open);
  assert.equal(ops.filter(x=>x==='fill').length,12); // Six teeth with two shading passes.
  assert.ok(Math.abs(ops[0]-Math.atan(.07*760/400))<1e-8);
  nodes.shapeSquare.click();nodes.toothWidth.value='60';nodes.toothWidth.oninput();
  assert.equal(nodes.shapeSquare['aria-pressed'],'true');
  assert.equal(nodes.widthValue.textContent,'60%');
  ops.length=0;
  nodes.holdOriginal.onpointerdown({isPrimary:true,button:0,pointerId:4});
  assert.equal(ops.length,0);
  nodes.holdOriginal.onpointercancel();
  assert.equal(ops.filter(x=>x==='fill').length,12);
  nodes.shapeDone.click();
  assert.equal(nodes.shapeCanvas.width,1);
  assert.equal(nodes.shapeCanvas.height,1);
  assert.equal(nodes.angle.textContent,angle);
  nodes.previewSmile.click();
  assert.equal(nodes.shapeSoft['aria-pressed'],'true');
  assert.equal(nodes.toothWidth.value,'72');
  nodes.shapeDialog.oncancel({preventDefault(){}});
  assert.ok(!nodes.shapeDialog.open);
  nodes.undo.click();
  assert.equal(nodes.angle.textContent,'—');
  assert.ok(nodes.previewSmile.disabled);
});

const linkId='0123456789abcdef'.repeat(2);
async function linked(view,hash=view==='smile'?'#smile':''){
  const h=setup(hash);
  await h.send({},'image/png',{view,linkId});
  assert.ok(h.nodes.modal.open);
  assert.ok(h.nodes.chartReview.hidden);
  h.nodes.ok.click();await tick();
  assert.ok(!h.nodes.chartReview.hidden);
  assert.ok(h.nodes.chartReview.disabled);
  return h;
}
function mark(nodes,points=[[200,250],[600,250],[100,450],[700,420]]){
  for(const [clientX,clientY] of points){
    const e={clientX,clientY,isPrimary:true,pointerId:1,button:0};
    nodes.canvas.onpointerdown(e);
    nodes.canvas.onpointerup({...e,type:'pointerup'});
  }
}
test('linked front review sends just the signed measurements and selected radius to the actual host',async()=>{
  const {nodes,reviews}=await linked('front');
  assert.equal(nodes.source.textContent,'Chart photo');
  mark(nodes);
  assert.equal(nodes.chartReview.disabled,false);
  assert.equal(reviews.length,0);
  nodes.radius.value='4';nodes.radius.onchange();nodes.chartReview.click();
  assert.equal(reviews.length,1);
  const {target,message}=reviews[0],{report}=message;
  assert.equal(target,'http://127.0.0.1');
  assert.deepEqual(message,{type:'oyudent-study-review',linkId,report:{
    kind:'rim',view:'front',site:'',angle:report.angle,first:null,radius:4,sensitivity:report.sensitivity
  }});
  assert.ok(Math.abs(report.angle-Math.atan(-30/600)*180/Math.PI)<1e-8);
  const limit=(Math.asin(8/400)+Math.asin(8/Math.hypot(600,30)))*180/Math.PI;
  assert.ok(Math.abs(report.sensitivity-limit)<1e-8);
  nodes.repeat.click();nodes.chartReview.onclick();assert.equal(reviews.length,1);
  mark(nodes,[[200,250],[600,250],[100,450]]);nodes.chartReview.onclick();assert.equal(reviews.length,1);
  mark(nodes,[[700,450]]);nodes.chartReview.click();
  assert.equal(reviews[1].message.report.first,report.angle);
  assert.equal(reviews[1].message.report.angle,0);
  nodes.undo.click();nodes.chartReview.onclick();assert.equal(reviews.length,2);
});
test('profile handoff asks for correct side, requires a tragus site, and never reports another tab',async()=>{
  for(const [view,index,label]of [['left',1,'Left profile'],['right',2,'Right profile']]){
    const {nodes,reviews}=await linked(view);
    assert.ok(nodes.modalTitle.textContent.endsWith(label));
    assert.equal(nodes.tabs.children[index]['aria-pressed'],'true');
    assert.ok(!nodes.tragus.hidden);
    mark(nodes,[[200,250],[600,250]]);nodes.chartReview.onclick();
    assert.equal(reviews.length,0);
    nodes.site.onchange({target:{value:'superior'}});
    mark(nodes,[[600,250],[100,450],[700,420]]);
    nodes.chartReview.click();
    assert.equal(reviews[0].message.report.site,'superior');
    assert.equal(reviews[0].message.report.view,view);
    nodes.tabs.children[0].click();
    assert.equal(nodes.chartReview.hidden,true);
    nodes.chartReview.onclick();assert.equal(reviews.length,1);
    nodes.tabs.children[index].click();
    nodes.site.onchange({target:{value:'middle'}});
    assert.equal(nodes.chartReview.disabled,true);
    nodes.chartReview.onclick();assert.equal(reviews.length,1);
  }
});
test('linked smile sends only accepted marks and never a pending suggestion or overlay',async()=>{
  const {nodes,reviews,job}=await linked('smile','#smile-mn');
  assert.equal(nodes.source.textContent,'Картын зураг');
  mark(nodes);
  nodes.detect.click();await tick();
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  const points=new Array(478);
  points[468]={x:.3,y:.3};points[473]={x:.7,y:.3};
  points[61]={x:.4,y:.65};points[291]={x:.6,y:.65};
  job().onmessage({data:{points}});
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  nodes.accept.click();nodes.previewSmile.click();
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  nodes.shapeDone.click();nodes.chartReview.click();
  assert.equal(reviews[0].message.report.kind,'smile');
  assert.equal(reviews[0].message.report.view,'smile');
  assert.equal(reviews[0].message.report.angle,0);
});
test('a local replacement cannot inherit a chart link even after undo, a new upload or reset to practice',async()=>{
  const {nodes,reviews,send}=await linked('front');
  mark(nodes);
  const file=new Blob([read('rim-front.png')],{type:'image/png'});
  nodes.file.onchange({target:{files:[file]}});
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  await tick();assert.ok(nodes.modal.open);
  nodes.ok.click();await tick();
  assert.equal(nodes.chartReview.hidden,true);
  mark(nodes);
  assert.equal(nodes.angle.textContent,'2.9°');
  nodes.undo.click();nodes.redo.click();
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  await send({},'image/png',{view:'front',linkId});
  assert.ok(!nodes.modal.open);
  nodes.new.click();nodes.ok.click();await tick();
  assert.equal(nodes.source.textContent,'Practice diagram');
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
});
test('reject mismatched views and malformed links, while keeping legacy image imports read-only',async()=>{
  const {nodes,reviews,send}=setup('');
  for(const fields of [{linkId},{view:'front'},{view:'left',linkId:'private'},{view:'front',linkId:[linkId]},
                        {view:'smile',linkId},{view:'unknown',linkId}]){
    await send({},'image/png',fields);assert.ok(!nodes.modal.open);
  }
  await send();nodes.ok.click();await tick();mark(nodes);
  assert.equal(nodes.source.textContent,'Local photo');
  assert.ok(nodes.chartReview.hidden);
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
});
test('declining a chart photo cannot make a practice image reportable',async()=>{
  const {nodes,reviews,send}=setup('');
  await send({},'image/png',{view:'left',linkId});
  nodes.cancel.click();await tick();
  assert.ok(nodes.chartReview.hidden);
  nodes.chartReview.onclick();assert.equal(reviews.length,0);
  assert.equal(nodes.source.textContent,'Practice diagram');
});
test('a saturated point movement range is sent as unavailable',async()=>{
  const {nodes,reviews}=await linked('front');
  mark(nodes,[[200,250],[215,250],[100,450],[700,420]]);
  nodes.radius.value='8';nodes.radius.onchange();
  assert.equal(nodes.range.textContent,'Marks too close for this pixel radius');
  nodes.chartReview.click();
  assert.equal(reviews[0].message.report.sensitivity,null);
  assert.equal(reviews[0].message.report.radius,8);
});
