'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const P=require('../web/jaw/precision-core.js');
const mesh=xyz=>({points:new Float64Array(xyz.flat()),skipped:0});
function plane(z=0,m=0,n=0,l=0,r=10,b=0,t=10){
  const p=(x,y)=>[x,y,z+m*x+n*y];
  return mesh([p(l,b),p(r,b),p(r,t),p(l,b),p(r,t),p(l,t)]);
}
const near=(x,y,tol=1e-9)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tol,[x,y]);
function binary(a){
 const count=a.points.length/9;
 const arr=new ArrayBuffer(84+50*count),d=new DataView(arr);
 new Uint8Array(arr).set(new TextEncoder().encode('solid binary test'));
 d.setUint32(80,count,true);
 for(let i=0;i<count;i++)for(let k=0;k<9;k++)d.setFloat32(96+50*i+4*k,a.points[9*i+k],true);
 return arr;
}
const ascii=s=>new TextEncoder().encode(s).buffer;
const triangle='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0.0 0 0\nvertex 1e1 0 -1.5\nvertex 0 +10. .5\nendloop\nendfacet\nendsolid test\n';

test('STL parsing respects a binary solid header, ASCII notation, and the supplied coordinates',()=>{
 const shape=plane(7);assert.deepEqual(P.parse(binary(shape)),shape);
 assert.deepEqual(Array.from(P.parse(ascii(triangle)).points),[0,0,0,10,0,-1.5,0,10,.5]);
 const mixed=mesh([...shape.points,...Array(9).fill(0)]);
 assert.equal(P.parse(binary(mixed)).skipped,1);
});
test('STL rejects truncation, empty or malformed surfaces and invalid coordinates',()=>{
 const b=binary(plane(1));
 assert.throws(()=>P.parse(b.slice(0,-1)));
 new DataView(b).setFloat32(96,NaN,true);
 assert.throws(()=>P.parse(b),/coordinate/);
 assert.throws(()=>P.parse(binary(mesh(Array(9).fill(0)))),/empty/);
 for(const bad of ['',triangle.slice(0,-14),triangle.replace('1e1','1.2.3'),triangle.replace('endloop',''),triangle.replace('1e1','1e100'),triangle+triangle])
   assert.throws(()=>P.parse(ascii(bad)));
});
test('opposing envelopes use nearest facing layers irrespective of facet order',()=>{
 const combine=(a,b)=>mesh([...a.points,...b.points]);
 const g=P.scan(combine(plane(-1),plane(.2)),combine(plane(1.5),plane(.25)),{resolution:100});
 const s=P.stats(g,.05);near(s.area,100);near(s.near,100);near(s.min,.05);
 assert.equal(s.negative,0);assert.equal(s.count,10000);
 near(P.stats(g,.05,-.1).negative,100);near(P.stats(g,.05,.1).near,0);
 const flipped=P.scan(plane(.2),plane(.25),{direction:'-Z',resolution:32});
 near(P.stats(flipped,.1).negative,100);
 const swap=P.scan(plane(.25),plane(.2),{direction:'-Z',resolution:32});
 near(P.stats(swap,.1).mean,.05);
});
test('empty rays are not counted as zero, missing regions remain empty',()=>{
 const g=P.scan(plane(),plane(.25,0,0,0,5),{resolution:100});
 const s=P.stats(g,.2);near(s.coverage,.5);near(s.area,50);near(s.near,0);near(s.min,.25);
 assert.equal(P.sample(g,80,10,true),null);assert.equal(P.sample(g,100,10),null);
 assert.equal(P.sample(g,10,2.1),null);
 const out=P.scan(plane(),plane(0,0,0,12,18),{resolution:100});
 assert.equal(P.stats(out,.1).count,0);assert.equal(P.stats(out,.1).min,null);
 assert.equal(P.stats(P.scan(plane(),null,{resolution:64}),.1).coverage,0);
});
test('signed gap map partitions the projected footprint without threshold leakage',()=>{
 const g=P.scan(plane(),plane(-.1,.04),{resolution:100});
 const s=P.stats(g,.1);near(s.area,100);near(s.near,25);near(s.negative,25);near(s.mean,.1);
 const touch=P.scan(plane(2),plane(2),{resolution:31});
 near(P.stats(touch,0).near,100);near(P.stats(touch,0).negative,0);
});
test('caliper measures the 3D distance, not screen pixels or only projected width',()=>{
 const g=P.scan(plane(0,.5),null,{resolution:10});
 const a=P.sample(g,0,0),b=P.sample(g,6,8);
 near(P.distance(a,b),Math.sqrt(109));near(a[0],.5);near(a[1],.5);near(a[2],.25);
 assert.equal(P.sample(g,5,-1),null);
});
test('basis remains orthonormal with tilt in all signed axis modes',()=>{
 for(const direction of ['+X','+Y','+Z','-X','-Y','-Z']){
  const axes=P.axes(direction,23,-17);
  axes.forEach((u,i)=>axes.forEach((v,j)=>near(u.reduce((s,k,n)=>s+k*v[n],0),i===j?1:0)));
 }
 assert.throws(()=>P.axes('Z'));assert.throws(()=>P.axes('+X',90,0));
 assert.throws(()=>P.scan(plane(),null,{direction:'+X'}),/extent/);
 assert.throws(()=>P.scan(plane(),null,{resolution:Infinity}),/grid/);
});
test('analytic plane benchmark compares 3D ray interpolation against an independent plane equation',t=>{
 let maxError=0,maxPick=0,count=0,worstNearest=0,sum=0;
 for(const res of [48,96,192]){
   for(const tiltX of [-20,0,15]){
    const g=P.scan(plane(1,.17,-.045),plane(1.37,.11,.032),{tiltX,tiltY:7,resolution:res});
    const [u,v,n]=g.basis;
    for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){
     const index=y*g.width+x;
     const d=P.gap(g,index);if(!Number.isFinite(d))continue;
     const o=u.map((z,k)=>z*(g.x0+g.step*x)+v[k]*(g.y0+g.step*y));
     function zplane(a,m,l){return (a+m*o[0]+l*o[1]-o[2])/(n[2]-m*n[0]-l*n[1])}
     const expected=zplane(1.37,.11,.032)-zplane(1,.17,-.045);
     const p=P.sample(g,x,y);
     maxError=Math.max(maxError,Math.abs(d-expected));
     maxPick=Math.max(maxPick,Math.abs(p[2]-1-.17*p[0]+.045*p[1]));
     // Sensitivity to replacing a planar hit with the nearest projected corner.
     const cornerA=(p[0]<5?0:10)*.17-(p[1]<5?0:10)*.045+1;
     worstNearest=Math.max(worstNearest,Math.abs(p[2]-cornerA));
     sum+=(d-expected)**2;count++;
    }
   }
 }
 assert.ok(count>100000&&maxError<1e-9&&maxPick<1e-9&&worstNearest>.5);
 t.diagnostic(JSON.stringify({pairedRays:count,maxErrorMm:maxError,rmsErrorMm:Math.sqrt(sum/count),maxReprojectionMm:maxPick,maxNearestCornerZErrorMm:worstNearest}));
});
test('practice model retains nontrivial projected bands across grid refinement',t=>{
 const [a,b]=P.example();
 const runs=[384,640,1024].map(resolution=>{
  const g=P.scan(a,b,{resolution}),s=P.stats(g,.1);
  assert.ok(s.near>20&&s.negative>15&&s.area>500);
  return {resolution,stepMm:g.step,bandMm2:s.near,negativeMm2:s.negative};
 });
 assert.ok(Math.abs(runs[2].bandMm2-runs[1].bandMm2)<1);
 t.diagnostic(JSON.stringify(runs));
});
test('web assets are local, all IDs available, no external scripts or storage',()=>{
 const base=path.resolve(__dirname,'../web/jaw');
 const page=fs.readFileSync(path.join(base,'precision.html'),'utf8'),js=fs.readFileSync(path.join(base,'precision.js'),'utf8');
 assert.match(page,/connect-src 'none'/);assert.doesNotMatch(js,/localStorage|sessionStorage|fetch\(|XMLHttpRequest/);
 for(const [,id]of js.matchAll(/\$\('(\w+)'\)/g))assert.ok(page.includes('id="'+id+'"'),id);
 for(const [,file]of page.matchAll(/(?:href|src)="([^"]+)"/g)){
  assert.match(file,/^precision[-\w]*\.(?:js|css)$/);assert.ok(fs.statSync(path.join(base,file)).size>0);
 }
});
function fixture(){
 const vm=require('node:vm'),dir=path.resolve(__dirname,'../web/jaw');
 const html=fs.readFileSync(path.join(dir,'precision.html'),'utf8');
 const listeners={},nodes={},logs=[],messages=[],pending=[],timers=[];
 const origin='http://127.0.0.1:8791',parent={postMessage:(m,o)=>{assert.equal(o,origin);logs.push(m.type);messages.push(structuredClone(m))}};
 const noop=()=>{};
 const create=(tag='div')=>{
  const obj={tag,children:[],style:{},dataset:{},setAttribute(k,v){this[k]=v},append(el){this.children.push(el)},replaceChildren(){this.children=[]},
   click(){if(!this.disabled)this.onclick?.()},focus:noop,remove:noop,
   close(v){this.open=false;this.returnValue=v;this.onclose?.()},showModal(){this.open=true},setPointerCapture:noop};
  if(tag==='canvas'){
   obj.getBoundingClientRect=()=>({width:840,height:obj===nodes.section?128:560,left:0,top:0});
   const ctx=new Proxy({createImageData:(x,y)=>({data:new Uint8ClampedArray(x*y*4)})},{get:(o,k)=>o[k]||noop});
   obj.getContext=()=>ctx;
  }
  return obj;
 };
 for(const [,tag,id]of html.matchAll(/<(\w+)[^>]* id="([^"]+)"/g))nodes[id]=create(tag);
 const document={getElementById:id=>nodes[id],documentElement:{},body:create(),createElement:create,querySelectorAll:q=>Array.from(html.matchAll(new RegExp(q.slice(1,-1)+'="([^"]+)"','g')),m=>Object.assign(nodes[m[1]]||create(),{dataset:{[q.at(-2)]:m[1]}}))};
 const env={document,parent,location:{origin,hash:'#splint-mn'},Precision:P,
  URL:{createObjectURL(blob){pending.push(blob);return 'blob:test'},revokeObjectURL:noop},Blob,
  addEventListener:(name,f)=>{listeners[name]=f},setTimeout:(fn,delay)=>{if(delay<1000)timers.push(fn)},
  ResizeObserver:class{observe(){}disconnect(){}}};
 env.window=env;vm.runInNewContext(fs.readFileSync(path.join(dir,'precision.js'),'utf8'),env);
 assert.deepEqual(logs,['oyudent-precision-ready']);assert.equal(document.documentElement.lang,'mn');
 const files=[{kind:'upper',name:'private-A.stl',bytes:binary(plane(0.25))},{kind:'lower',name:'private-B.stl',bytes:binary(plane(0))}];
 const send=(type='oyudent-precision-case',o=origin,source=parent,linkId,items=files)=>listeners.message({origin:o,source,data:{type,files:items,linkId}});
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 async function finish(){assert.equal(timers.length,1);timers.shift()();await tick()}
 const linkId='deadcafe0123456789abcdef01020304';
 async function link(items=files,id=linkId){send(undefined,origin,parent,id,items);await finish()}
 function pick(x,y){const e={clientX:x,clientY:y,isPrimary:true,pointerId:1,button:0};nodes.view.onpointerdown(e);nodes.view.onpointerup(e)}
 function confirm(value=true){nodes.confirmed.checked=value;nodes.confirmed.onchange()}
 return {files,origin,parent,nodes,send,tick,finish,pick,confirm,link,linkId,logs,messages,pending,timers,document};
}
test('Ortho/Splint integration rejects foreign packets, keeps one pair and requires axial confirmation',async()=>{
 const {origin,nodes,logs,pending,timers,document,send,pick}=fixture();
 send(undefined,'https://invalid.test');send(undefined,origin,{});assert.equal(timers.length,0);
 send();assert.equal(timers.length,1);timers.shift()();await new Promise(resolve=>setImmediate(resolve));
 nodes.language.click();assert.equal(document.documentElement.lang,'en');
 assert.equal(nodes.map.disabled,true);assert.match(nodes.source.textContent,/Hospital STL/);
 nodes.confirmed.checked=true;nodes.confirmed.onchange();
 assert.equal(nodes.map.disabled,false);assert.match(nodes.detail.textContent,/0\.25 mm/);
 nodes.surface.click();
 pick(300,200);pick(510,350);assert.equal(nodes.calipers.children.length,1);
 assert.equal(nodes.chart.hidden,true);nodes.review.onclick();assert.equal(logs.length,1);
 nodes.export.click();assert.equal(pending.length,1);
 const csv=await pending[0].text();
 assert.match(csv,/straight_3d/);assert.match(csv,/projected_in_band/);assert.doesNotMatch(csv,/private|\.stl/);
 send();assert.equal(timers.length,0);
 send('oyudent-request-close-precision');assert.equal(nodes.info.open,true);
 nodes.cancel.click();await new Promise(resolve=>setImmediate(resolve));assert.equal(logs.length,1);
 send('oyudent-request-close-precision');nodes.proceed.click();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(logs,['oyudent-precision-ready','oyudent-close-precision']);
});
test('only the linked parent can review a confirmed two-mesh assessment, with no raw chart or mesh data',async()=>{
 const {nodes,send,link,linkId,origin,files,confirm,messages,pick}=fixture();
 assert.equal(nodes.chart.hidden,true);nodes.review.onclick();
 send(undefined,origin,{},linkId);send(undefined,'https://foreign.invalid',undefined,linkId);
 await link(files.slice().reverse());
 assert.equal(nodes.chart.hidden,false);assert.equal(nodes.review.disabled,true);
 assert.match(nodes.review.textContent,/Картанд/);nodes.language.click();assert.equal(nodes.review.textContent,'Review for chart');
 nodes.review.onclick();assert.equal(messages.length,1);
 confirm();assert.equal(nodes.review.disabled,false);
 nodes.threshold.value='0.3';nodes.threshold.onchange();nodes.review.click();
 assert.deepEqual(messages.at(-1),{type:'oyudent-study-review',linkId,report:{kind:'arch',axis:'-Z',tiltX:0,tiltY:0,step:10/640,
  distances:[],gap:{band:.3,within:100,negative:0}}});
 nodes.surface.click();pick(300,200);assert.equal(nodes.review.disabled,true);nodes.review.onclick();
 assert.equal(messages.length,2);assert.match(nodes.reviewHint.textContent,/Finish/);
 pick(510,350);nodes.review.click();
 assert.equal(messages.at(-1).report.distances.length,1);
 near(messages.at(-1).report.distances[0],parseFloat(nodes.value.textContent),.00501);
 pick(420,230);nodes.map.click();assert.equal(nodes.review.disabled,true);
 nodes.remove.click();assert.equal(nodes.review.disabled,false);
 confirm(false);assert.equal(nodes.review.disabled,true);nodes.review.onclick();
 assert.equal(messages.length,3);
});
test('reprojection preserves case identity, resets confirmation and reports the actual new sample pitch',async()=>{
 const {nodes,link,linkId,confirm,finish,messages}=fixture();
 await link();confirm();
 nodes.res.value='384';nodes.tiltX.value='10';nodes.tiltY.value='-2';
 await nodes.res.onchange();nodes.review.onclick();assert.equal(messages.length,1);
 await finish();assert.equal(nodes.confirmed.checked,false);
 assert.equal(nodes.review.disabled,true);confirm();nodes.review.click();
 const result=messages.at(-1),grid=P.scan(plane(.25),plane(),{resolution:384,direction:'-Z',tiltX:10,tiltY:-2});
 assert.equal(result.linkId,linkId);near(result.report.step,grid.step);
 assert.equal(result.report.tiltX,10);assert.equal(result.report.tiltY,-2);
 assert.deepEqual(result.report.gap,{band:.1,within:P.stats(grid,.1).near,negative:P.stats(grid,.1).negative});
});
test('single arch requires a full 3D distance, then opening a local opposing STL revokes the chart link',async()=>{
 const {nodes,link,linkId,files,confirm,finish,messages,pick}=fixture();
 await link([{...files[1],bytes:binary(plane(0,.5))}]);
 assert.equal(nodes.review.disabled,true);pick(300,200);nodes.review.onclick();assert.equal(messages.length,1);
 pick(510,200);assert.equal(nodes.review.disabled,false);nodes.review.click();
 const review=messages.at(-1);
 assert.equal(review.linkId,linkId);assert.equal(review.report.axis,'+Z');
 assert.equal(review.report.gap,null);assert.equal(review.report.distances.length,1);
 const span=parseFloat(nodes.detail.textContent.match(/[0-9]+\.[0-9]+/)[0]);
 near(review.report.distances[0],span*Math.sqrt(1.25),.006);
 nodes.openB.click();
 const opened=nodes.file.onchange({target:{files:[{name:'other.stl',arrayBuffer:async()=>files[0].bytes}]}});
 nodes.proceed.click();await opened;await finish();
 confirm();assert.equal(nodes.chart.hidden,true);nodes.review.onclick();
 assert.equal(messages.length,2);
});
test('zero overlap, malformed links, duplicate cases and practice resets cannot generate chart entries',async()=>{
 const {nodes,link,files,confirm,messages,finish}=fixture();
 await link([files[0],{...files[1],bytes:binary(plane(0,0,0,20,30))}]);confirm();
 assert.equal(nodes.review.disabled,true);nodes.review.onclick();assert.equal(messages.length,1);
 const reset=nodes.new.onclick();nodes.proceed.click();await reset;await finish();
 assert.equal(nodes.chart.hidden,true);nodes.review.onclick();assert.equal(messages.length,1);
 for(const [double,id]of [[false,'not-a-link'],[true,undefined]]){
  const f=fixture();await f.link(double?[...files,files[1]]:files,id);f.confirm();
  assert.equal(f.nodes.chart.hidden,true);f.nodes.review.onclick();assert.equal(f.messages.length,1);
 }
});
