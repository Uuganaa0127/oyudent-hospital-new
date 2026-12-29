"use strict";
// Exercise the worker assembled by the *packaged* app. Requiring the CAD
// modules directly would hide missing script tags and dependency ordering.
const test=require("node:test"),assert=require("node:assert/strict");
const vm=require("node:vm"),path=require("node:path");
const {bundle}=require("./cad-build.cjs");

function packageScripts(){
  const previous=process.env.OYUDENT_DENCT;
  // Prevent bundling external teaching scans even on the build workstation.
  process.env.OYUDENT_DENCT=path.join(__filename,"no-scans");
  try{
    const html=bundle(__dirname);
    const kernels=Array.from(html.matchAll(/<script data-cad-kernel>([\s\S]*?)<\/script>/g),m=>m[1]);
    const ui=html.match(/<script>\s*\/\/ cad-splint-ui\.js\b([\s\S]*?)<\/script>/)?.[1];
    assert(kernels.length&&ui,"Packaged kernel scripts and splint UI must be present.");
    const extract=name=>{
      const source=ui.match(new RegExp("^  function "+name+"\\([^\\n]*\\)\\s*\\{[\\s\\S]*?^  \\}","m"))?.[0];
      assert(source,"Missing bundled "+name+" function");
      return source;
    };
    return {kernels,job:extract("jobMain"),compute:extract("compute")};
  }finally{
    if(previous===undefined)delete process.env.OYUDENT_DENCT;
    else process.env.OYUDENT_DENCT=previous;
  }
}
const {kernels,job,compute}=packageScripts();
const engine=kernels.join("\n;\n")+"\n;\n";
const worker=new vm.Script(engine+"("+job+")()",{filename:"splint-worker.js"});
const outline=[[-10,10,0],[-10,-10,0],[10,-10,0],[10,10,0],[5,10,0],[5,-5,0],[-5,-5,0],[-5,10,0]];
const plane=z=>({vertices:[-20,-20,z,20,-20,z,20,20,z,-20,20,z],triangles:[0,1,2,0,2,3]});
const options={pitch:.9,thickness:2,edgeRound:0,gap:0};

function boot(){
  const messages=[];
  const context=vm.createContext({
    TextEncoder,TextDecoder,atob,btoa,performance,
    postMessage:message=>messages.push(structuredClone(message))
  });
  context.self=context;
  worker.runInContext(context,{timeout:10000});
  assert.equal(typeof context.onmessage,"function");
  function send(input){
    context.onmessage({data:structuredClone(input)});
    assert.equal(messages.length,1,"A worker task must post exactly one response.");
    return messages.pop();
  }
  return send;
}

test("packaged worker loads without a DOM, builds a synthetic shell and reports malformed input",()=>{
  const send=boot(),input={op:"build",scan:plane(0),outline,options};
  const bad=send({...input,options:{...options,pitch:0}});
  assert.match(bad.error,/pitch/i);
  const answer=send(input);
  assert.ifError(answer.error);
  assert.deepEqual(answer.line,outline);
  const {metrics,mesh}=answer.result;
  assert.equal(metrics.minThickness,2);
  assert.equal(metrics.coverage,1);
  assert(mesh.vertices.length>0&&mesh.vertices.every(Number.isFinite));
  assert(mesh.triangles.length>0&&mesh.triangles.every(i=>i<mesh.vertices.length/3));
  const frames=[{timeMs:0,matrix:[1,0,0,0,0,1,0,0,0,0,1,0]}];
  const project={result:answer.result,other:plane(1.85),axis:"+Z",tilt:[0,0],checks:{target:.1}};
  const motion=send({op:"motion",scan:null,options:{project,frames}});
  assert.ifError(motion.error);
  assert.equal(motion.rows.length,1);
  assert(Math.abs(motion.min+.15)<1e-5);
});

test("packaged refinement worker matches the non-Worker fallback and leaves the input untouched",async()=>{
  const send=boot();
  const result=send({op:"build",scan:plane(0),outline,options}).result;
  const project={kind:"splint",axis:"+Z",tilt:[0,0],arch:"lower",scan:plane(0),
    opposing:plane(1.85),result,checks:{minWall:.8,target:.1,limit:.4,opening:0}};
  const before=structuredClone(project);
  const preview=send({op:"refine",scan:null,outline:null,options:{project}});
  assert.ifError(preview.error);
  assert.equal(preview.before.poses,13);
  assert(preview.changed>0&&preview.passes>0&&preview.passes<=4);
  assert(preview.maxCut<=project.checks.limit);
  assert(preview.after.belowFaces<preview.before.belowFaces);
  assert(preview.after.minWall>=project.checks.minWall);
  assert.deepEqual(preview.candidate.mesh.triangles,result.mesh.triangles);
  assert.notDeepEqual(preview.candidate.mesh.vertices,result.mesh.vertices);

  // Use the real inline branch from compute(), with Worker unavailable.
  const context=vm.createContext({TextEncoder,TextDecoder,atob,btoa,performance,
    document:{querySelectorAll:()=>[]},p:project});
  const inline=new vm.Script(engine+compute+'\ncompute("refine",null,{project:p})',
    {filename:"splint-inline.js"});
  const fallback=await inline.runInContext(context,{timeout:10000});
  assert.deepEqual(structuredClone(fallback),preview);
  assert.deepEqual(project,before);

  const single=send({op:"refine",options:{project:{...project,opposing:null}}});
  assert.ifError(single.error);
  assert.equal(single.candidate,null);
  assert.equal(single.changed,0);
  assert.match(single.reason,/opposing/i);
});
