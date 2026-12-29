"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const S=require("./cad-splint-case"),I=require("./cad-splint-inspector"),F=require("./cad-splint-refine");
const plane=z=>require("./surface").fromTriangles([-20,-20,z,20,-20,z,20,20,z,-20,20,z],[0,1,2,0,2,3],[124,128,142]);
const outline=[[-8,-7,0],[0,-7,0],[8,-7,0],[8,7,0],[0,7,0],[-8,7,0]];
function shell(z=1.45){
  return S.build(S.create(plane(0),{title:"PRIVATE-CODE",other:z===null?null:plane(z),
    checks:{target:.1,limit:.4,minWall:.8},options:{pitch:1,thickness:2,edgeRound:0,gap:0}}),undefined,outline);
}
test("Preview preserves edit history and rejects stale cases and changed fitting geometry",()=>{
  const p=shell(),copy=p.result.mesh.vertices.slice(),data=structuredClone(F.preview(p)),proposal=I.prepare(p,data);
  assert.deepEqual(p.result.mesh.vertices,copy);
  assert.throws(()=>I.accept({...p},proposal),/no longer matches/);
  const q=I.accept(p,proposal);
  assert.equal(q.result.edge,p.result.edge);
  assert.deepEqual(q.result.mesh.vertices,data.candidate.mesh.vertices);
  assert.deepEqual(S.load(S.save(q)).result.mesh.vertices,q.result.mesh.vertices);
  assert.equal(proposal.cutMap.max,data.maxCut);
  const r=I.report(q,S.inspect(q),proposal.summary);
  assert.equal(r.appliedRefinement.changed,data.changed);
  assert.ok(r.localChecks.gap.total>0);
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE-CODE|witnessIndex|"vertices"|indices|"witness"/);
  data.candidate.mesh.vertices[0]+=1;
  assert.throws(()=>I.prepare(p,data),/fitting/);
  const missing=shell(null);
  assert.equal(I.report(missing,S.inspect(missing)).localChecks.gap,null);
  assert.throws(()=>I.accept(missing,I.prepare(missing,F.preview(missing))));
});

// Run the actual controller with a synthetic model and an in-memory view.
function editor(p){
  const els={},buttons={},el=()=>({style:{},classList:{toggle(){}},querySelectorAll(){return []}});
  const capture={};
  const scope={
    document:{getElementById:id=>els[id]??=el(),querySelectorAll(){return []}},
    window:{oyudentDesktop:{auditSTL:async()=>null}},setTimeout:(fn,ms)=>ms===28?setImmediate(fn):0,
    clearTimeout(){},console,TextEncoder,TextDecoder,Float32Array,Uint8Array,
    CadSplintCase:S,CadSplintTools:require("./cad-splint-tools"),CadSplint:require("./cad-splint"),
    CadSplintSurvey:require("./cad-splint-survey"),CadSplintRelief:require("./cad-splint-relief"),
    CadOutline:require("./cad-outline"),CadSplintCross:require("./cad-splint-cross"),
    CadSplintProfile:{render(){}},CadSplintInspector:I,CadSplintRefine:F,
    input:p,rootStub:{querySelector:k=>buttons[k]??=el()},capture
  };
  const text=fs.readFileSync(require.resolve("./cad-splint-ui"),"utf8").replace("  return {open,get dirty()",[
    '  root=rootStub;cam={};canvas={style:{},clientWidth:900,clientHeight:650};',
    '  view={fit(){},update(data){if(data)capture.scene=data}};ctx={icon:()=>"",restorationDirty:()=>false};',
    '  use(input);return {action,review,additions,get current(){return p},get preview(){return proposal},get analysis(){return analysis},get undo(){return undo.length}};',
    '  return {open,get dirty()'
  ].join("\n"));
  return {ui:vm.runInNewContext(text+"\nCadSplintUI",scope),els,capture,buttons};
}
test("Studio compares both meshes, discards, applies, focuses a gap area and undoes",async()=>{
  const p=shell(),{ui,els,capture}=editor(p);
  assert.match(els.spInspector.innerHTML,/Preview adjustments/);
  await ui.action("previewRefine");
  assert.ok(ui.preview?.next,els.spNotice.textContent);
  assert.match(els.spNext.innerHTML,/Apply changes/);
  assert.equal(ui.current,p);assert.equal(ui.undo,0);
  ui.action("compare-before");assert.equal(capture.scene.layers[0].mesh,p.result.mesh);
  ui.action("compare-after");assert.equal(capture.scene.layers[0].mesh,ui.preview.next.result.mesh);
  ui.action("compare-cut");assert.equal(ui.analysis.mode,"cut");
  ui.action("save");assert.equal(ui.current,p);
  ui.action("dismissPreview");assert.equal(ui.current,p);assert.equal(ui.undo,0);
  await ui.action("previewRefine");ui.action("applyPreview");
  assert.equal(ui.undo,1);assert.notEqual(ui.current,p);
  await ui.review();
  assert.match(els.spInspector.innerHTML,/Find areas/);
  ui.action("review-issues");ui.action("areas-gap");ui.action("issue-0");
  assert.match(els.spInspector.innerHTML,/Selected area/);
  assert.ok(capture.scene.highlights.length);
  assert.ok(ui.additions().appliedRefinement.changed>0);
  ui.action("undo");assert.equal(ui.current,p);assert.equal(ui.undo,0);
});
test("Studio never offers a cut without an antagonist or eligible movement",async()=>{
  const missing=editor(shell(null));
  assert.doesNotMatch(missing.els.spInspector.innerHTML,/Preview adjustments/);
  const {ui,els}=editor(shell(6));
  await ui.action("previewRefine");
  assert.equal(ui.preview.next,null);
  assert.doesNotMatch(els.spNext.innerHTML,/applyPreview/);
  ui.action("dismissPreview");assert.equal(ui.undo,0);
});
