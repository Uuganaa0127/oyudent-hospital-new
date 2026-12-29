"use strict";
// Run with node --expose-gc engine.bench.js [viewer directory]
const assert = require("node:assert/strict");
const path = require("node:path");
const {performance} = require("node:perf_hooks");
const viewer = path.resolve(process.argv[2] || __dirname);
const CBCT = require(path.join(viewer, "core.js"));
const Surface = require(path.join(viewer, "surface.js"));
const JawEngine = require(path.join(viewer, "rust-engine.js"));
const createCorrections = require(path.join(viewer, "corrections.js"));
const {dentalGeometry, dentalPath, segmentJaws} = require(path.join(viewer,"dental.js"));
assert.ok(JawEngine.available, "Wasm unavailable");
const scan = CBCT.demo();
const dental = dentalGeometry(scan, [0,1,2], [1,1,1]);
const edits = createCorrections(scan);
let min=Infinity, max=-Infinity;
for(let i=0;i<scan.data.length;i++) {
  min=Math.min(scan.data[i],min);
  max=Math.max(scan.data[i],max);
}
const arch=dental.detect(min + (max-min)*.75);
const curve=dentalPath(arch.points,Math.max(.16,Math.min(...dental.pitch.slice(0,2))*.7));
const threshold=555.083251953125;
const mask=segmentJaws(dental,curve,arch.bite,threshold,23);
const automaticLabel = q => mask.at(...dental.local(q));
const results = new Map();
const expected={};
function measurement(label, method, record) {
  global.gc?.();
  const t=performance.now();
  const mesh=method(scan,threshold,automaticLabel);
  const end=performance.now();
  const centers=edits.apply(mesh);
  const finish=performance.now();
  const measurements={
    vertices:mesh.automatic.length, triangles:mesh.triangles.length/3,
    upper:mesh.automatic.filter(id=>id===2).length,
    lower:mesh.automatic.filter(id=>id===1).length, centers
  };
  if(!expected.vertices) Object.assign(expected,measurements);
  else assert.deepEqual(measurements,expected);
  if(record) {
    if(!results.has(label))results.set(label,[]);
    results.get(label).push([end-t,finish-t]);
  }
}
for(let run=0;run<6;run++) {
  const record=run>0;
  JawEngine.reset();
  if(run%2===0)measurement("JS", Surface.extract, record);
  measurement("Wasm / new study",JawEngine.surface,record);
  measurement("Wasm / relabel cached mesh",JawEngine.surface,record);
  JawEngine.surface(scan,1100,automaticLabel);
  measurement("Wasm / threshold change",JawEngine.surface,record);
  if(run%2!==0)measurement("JS", Surface.extract, record);
}
console.log("Node", process.version, "demo", scan.dims, expected);
for(const [label, rows] of results) {
  const medians=[0,1].map(i=>rows.map(row=>row[i]).sort((a,b)=>a-b)[2]);
  console.log(label,"median ms (extract+label, including corrections)",...medians.map(t=>t.toFixed(1)),
    "samples",rows.map(row=>row[0].toFixed(1)).join(", "));
}
