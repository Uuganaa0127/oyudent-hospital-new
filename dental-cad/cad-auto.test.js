"use strict";
// Exercise the same structured-clone boundary, worker scripts and geometry
// as the offline page, without a browser, external services or user cases.
const assert=require("node:assert/strict"),test=require("node:test"),vm=require("node:vm");
const {resolveObjectURL}=require("node:buffer");
const {bundle}=require("./cad-build.cjs");
const Auto=require("./cad-auto"),P=require("./cad-project"),I=require("./cad-import");
const Contact=require("./cad-contacts"),Learn=require("./cad-learn"),Library=require("./cad-library");

function roundTrip(p){
  const q=P.load(P.save(p));
  assert.deepEqual(q.sites,p.sites);
  assert.deepEqual(q.trace?.indices,p.trace?.indices);
  assert.deepEqual(q.base,p.base);
  assert.deepEqual(q.result.mesh.vertices,p.result.mesh.vertices);
  assert.deepEqual(P.exportSTL(q),P.exportSTL(p));
  return q;
}
function addStroke(p){
  const center=Array.from(p.result.mesh.vertices.slice(-3));
  const edited=P.sculpt(p,{mode:"add",center,radius:2,strength:.1});
  assert(edited.sculpted);
  assert.notDeepEqual(edited.result.mesh.vertices,p.result.mesh.vertices);
  const count=3*p.result.outerStart;
  assert.deepEqual(edited.result.mesh.vertices.slice(0,count),p.base.slice(0,count));
  return edited;
}

test("only a single unambiguous FDI number is inferred, and invalid orders stop",()=>{
  for(const [fdi,kind] of [[21,"incisor"],[43,"canine"],[25,"premolar"],[16,"molar"],[36,"five"],[48,"molar"]]){
    assert.equal(Auto.namedFDI("scan_"+fdi+"-working.ply"),fdi);
    assert.equal(Auto.toothForm(fdi),kind);
  }
  for(const name of ["scan_11_12.stl","20261229.obj","scan_111.ply","case.ply","tooth.36"])
    assert.equal(Auto.namedFDI(name),null);
  const p=P.demo();
  for(const tooth of [0,39,51,32.5,"36",null,NaN]){
    assert.equal(Auto.validFDI(tooth),false);
    assert.throws(()=>Auto.toothForm(tooth),/FDI/);
    assert.throws(()=>Auto.solve(Auto.input({...p,tooth})),/FDI/);
  }
  assert.throws(()=>Auto.solve(Auto.input({...p,kind:"cast"})),/cast/);
  assert.throws(()=>Auto.restore(p,{results:[]},0),/proposal/);
});

test("the job excludes order notes and scan metadata, and the accepted margin survives an overlapping bite",()=>{
  const p=P.demo(),other=Contact.pose(p.other,{close:.78});
  const source=P.opposite({...p,title:"Private title",notes:"Private note",material:"Test",shade:"A1"},other);
  const saved=P.save(source),job=Auto.input(source,{orient:true});
  assert.equal(job.adapt,false);
  delete job.adapt; // A packet with no explicit permission also leaves the bite intact.
  for(const key of ["title","notes","shade","material","raw","other","base","result"])
    assert.equal(key in job.packet,false);
  for(const mesh of [job.packet.scan,job.packet.opposing])
    assert.deepEqual(Object.keys(mesh).sort(),["triangles","vertices"]);
  const output=Auto.solve(job);
  assert.equal(output.origin,"Existing margin");
  assert.deepEqual(output.indices,Array.from(source.trace.indices));
  assert.equal(output.orientation,null);
  assert.equal(output.results.length,3);
  assert(output.results.every(r=>r.metrics.verified&&r.metrics.gap<0&&!r.metrics.changed&&!r.metrics.reduction));
  assert(output.results.every(r=>r.metrics.flags.some(s=>/overlap/i.test(s))));
  const order=output.results.findIndex(r=>r.title==="Order settings");
  assert.deepEqual(Auto.restore(source,output,order).result.mesh.vertices,p.result.mesh.vertices);
  assert.throws(()=>Auto.solve({...job,adapt:"false"}),/controls|adapt|reduction/i);
  const allowed=Auto.solve({...job,adapt:true,limit:1.2});
  const i=allowed.results.findIndex(r=>r.title==="Order settings");
  const m=allowed.results[i].metrics;
  assert(m.changed>0&&m.reduction>0&&m.reduction<=.3&&m.gap>output.results[order].metrics.gap);
  const edited=roundTrip(Auto.restore(source,allowed,i));
  assert.equal(edited.notes,source.notes);
  assert.deepEqual(edited.trace.ring,source.trace.ring);
  assert.deepEqual(P.save(source),saved);
});

test("an unsuccessful point can be retried with a local example and a replacement tooth library",()=>{
  const p=P.demo(),source=P.mark(P.opposite(p,null),[]);
  assert.throws(()=>Auto.solve(Auto.input(source,{hint:[110,-80,25],orient:true})),/shoulder|preparation/);
  assert.equal(source.trace,null);
  const example=addStroke(P.generate({...p,options:{...p.options,extra:1.75,detail:1.2}}));
  const profile=Learn.add(Learn.empty(),example);
  const pack=Library.create("Study surfaces",[{label:"Molar",fdi:36,mesh:Library.exterior(p.result)}]);
  const items=pack.items.map(({label,reference,fdi})=>({name:pack.name,label,reference,fdi}));
  const job=Auto.input(source,{hint:p.sites[0],orient:true,profile,items,adapt:true});
  assert(!job.packet.raw);
  const output=Auto.solve(job);
  assert.equal(output.origin,"Point-guided margin");
  assert.equal(output.examples,1);
  assert.equal(output.orientation,null);
  assert(output.results.every(({metrics:m})=>m.gap===null&&m.overlap===null&&m.changed===0&&
    m.flags.some(s=>/no opposing/i.test(s))));
  const donor=output.results.findIndex(r=>r.options.library?.fdi===36);
  const learned=output.results.findIndex(r=>r.title==="Learned style");
  assert(donor>=0&&learned>=0&&donor!==learned);
  const a=roundTrip(Auto.restore(source,output,donor)),b=roundTrip(Auto.restore(source,output,learned));
  assert.deepEqual(a.options.library,{name:pack.name,fdi:36});
  assert(b.sculpted);
  assert.deepEqual(a.trace.ring,b.trace.ring);
  assert.notDeepEqual(a.result.mesh.vertices,b.result.mesh.vertices);
  const broken=structuredClone(output);
  broken.results[learned].final[0]+=.01;
  assert.throws(()=>Auto.restore(source,broken,learned),/margin|fitting surface/);
  assert.equal(source.result,null);
});

test("an ambiguous scan can switch preparations without changing the original scan or earlier result",()=>{
  const die=require("./margin").fixture(),n=die.vertices.length;
  const vertices=new Float32Array(2*n),triangles=new Uint32Array(2*die.triangles.length);
  for(const i of [0,1]){
    vertices.set(die.vertices,i*n);
    for(let k=0;k<n;k+=3)vertices[k+i*n]+=i?12:-12;
    triangles.set(die.triangles.map(j=>j+i*n/3),i*die.triangles.length);
  }
  const p=P.create({vertices,triangles}),before=P.save(p);
  const output=Auto.solve(Auto.input(p,{search:true}));
  assert.equal(output.alternatives.length,2);
  assert(output.chosen.ambiguous&&output.alerts.some(s=>/more than one/i.test(s)));
  const second=structuredClone(output.alternatives[1]);
  const retry=Auto.solve(Auto.input(p,{candidate:second}));
  assert.equal(retry.origin,"Selected preparation");
  assert.deepEqual(retry.indices,second.indices);
  assert(Math.abs(retry.sites[0][0]-output.sites[0][0])>20);
  const picked=roundTrip(Auto.restore(p,retry,0));
  assert.deepEqual(picked.sites,[second.center]);
  assert.throws(()=>Auto.solve(Auto.input(p,{candidate:{...second,indices:[1,2]}})),/margin/);
  assert.deepEqual(P.save(p),before);
});

test("a failed axis can be retried with both scans reoriented, then exported in the original frame",()=>{
  const p=P.demo(),raw=I.orient(p.raw,"-Z"),other=I.orient(p.other,"-Z");
  const source=P.create(raw,"crown","+Z",other),before=P.save(source);
  assert.throws(()=>Auto.solve(Auto.input(source)),/preparation|axis/);
  const out=Auto.solve(Auto.input(source,{orient:true}));
  assert.equal(out.orientation.axis,"-Z");
  assert(out.alerts.some(s=>/orientation/i.test(s)));
  const q=roundTrip(Auto.restore(source,out,0));
  assert.equal(q.axis,"-Z");
  assert.deepEqual(q.tilt,out.orientation.tilt);
  assert.deepEqual(q.opposing.vertices,P.work(other,q.axis,q.tilt).vertices);
  assert.deepEqual(P.save(source),before);
});

test("missing sites require operator action before proposing a span or veneer",()=>{
  for(const kind of ["bridge","rpd","veneer"]){
    const q=P.demo(kind),p=P.mark(q,q.sites.slice(1));
    assert.throws(()=>Auto.solve(Auto.input(p)),/mark/i);
    if(kind!=="bridge")continue;
    const output=Auto.solve(Auto.input(p,{autoSites:true}));
    assert.equal(output.origin,"Suggested sites");
    assert.equal(output.sites.length,2);
    assert(output.alerts.some(s=>/confirm site/i.test(s)));
    const selected=roundTrip(Auto.restore(p,output,1));
    assert.deepEqual(selected.sites,output.sites);
    assert.equal(p.sites.length,1);
  }
});

// The outer VM executes the production execute() path, including Blob assembly,
// worker lifecycle and cancellation. A second VM starts from the resulting
// script and actually detaches the postMessage transfer list on completion.
function offlinePage(t){
  const html=bundle(__dirname);
  assert.match(html,/worker-src blob:/);
  const modules=Array.from(html.matchAll(/<script data-cad-kernel>([\s\S]*?)<\/script>/g),
    m=>({textContent:m[1]}));
  assert(modules.some(m=>m.textContent.includes("// cad-auto.js")));
  assert(modules.every(m=>!m.textContent.includes("// cad-app.js")));
  const workers=[],urls=new Set();
  t.after(()=>{for(const url of urls)URL.revokeObjectURL(url)});
  const document={querySelectorAll(query){assert.equal(query,"script[data-cad-kernel]");return modules}};
  const globals={atob,btoa,TextEncoder,TextDecoder,performance,Math};
  class Worker{
    constructor(url){
      this.stopped=false;
      this.url=url;
      workers.push(this);
      urls.add(url);
    }
    terminate(){this.stopped=true}
    postMessage(job){
      const data=structuredClone(job);
      this.run=resolveObjectURL(this.url).text().then(script=>{
        if(this.stopped)return;
        const scope={...globals,postMessage:(message,transfer=[])=>{
          if(message.data){
            const buffers=new Set(message.data.results.flatMap(r=>[r.base.buffer,r.final.buffer]));
            assert.equal(transfer.length,buffers.size);
            assert(transfer.every(b=>buffers.has(b)));
          }
          const data=structuredClone(message,{transfer});
          assert(transfer.every(b=>b.byteLength===0));
          this.onmessage({data});
        }};
        scope.self=scope;
        vm.runInNewContext(script,scope,{filename:"offline-worker.js"});
        scope.onmessage({data});
      }).catch(e=>this.onerror({message:e.message,preventDefault(){}}));
    }
  }
  const script=modules.map(m=>m.textContent).join("\n;\n")+"\n;CadAuto";
  const page=vm.runInNewContext(script,{...globals,Worker,document,URL,Blob,DOMException,setTimeout});
  return {page,workers};
}

test("embedded offline worker reports failures, handles cancellation, then returns transferable and editable alternatives",async t=>{
  const {page,workers}=offlinePage(t);
  const p=P.mark(P.demo(),[]),before=P.save(p),job=page.input(p);
  const bad=page.execute(page.input({...p,tooth:52}));
  await assert.rejects(bad.promise,/FDI/);
  assert(workers[0].stopped);
  const canceled=page.execute(job);
  canceled.cancel();
  await assert.rejects(canceled.promise,{name:"AbortError"});
  assert(workers[1].stopped);
  const progress=[];
  const call=page.execute(job,(fraction,message)=>progress.push({fraction,message}));
  const output=await call.promise;
  assert(workers[2].stopped);
  assert(progress.every(({fraction,message},i)=>message&&fraction>=0&&fraction<=1&&
    (!i||fraction>=progress[i-1].fraction)));
  assert.equal(progress.at(-1).fraction,1);
  assert.equal(output.origin,"Detected preparation");
  assert.equal(output.indices.length,96);
  assert.equal(output.results.length,3);
  for(const [i,r] of output.results.entries()){
    assert(r.metrics.verified&&r.final.byteLength>0&&r.base.byteLength>0);
    const q=Auto.restore(p,output,i);
    assert.deepEqual(q.result.mesh.vertices,r.final);
    if(i===1)roundTrip(addStroke(q));
  }
  assert.deepEqual(P.save(p),before);
});
