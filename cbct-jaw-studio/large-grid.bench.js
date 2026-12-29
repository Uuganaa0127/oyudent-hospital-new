"use strict";
// node --expose-gc large-grid.bench.js [viewer directory]
// A synthetic volume over the 32M-voxel packed-grid boundary. Measures only
// threshold-driven Rust/Wasm extraction plus labeling, excluding file IO and UI.
const assert = require("node:assert/strict");
const path = require("node:path");
const {performance} = require("node:perf_hooks");
const engine = require(path.resolve(process.argv[2] || __dirname, "rust-engine.js"));
assert.ok(engine.available);
const n = 320, dims = [n,n,n], data = new Float32Array(n*n*n);
for (let z=0, i=0; z<n; z++) {
  for (let y=0; y<n; y++) {
    const yz = (y-160)**2 + (z-160)**2;
    for (let x=0; x<n; x++) data[i++] = 10000 - yz - (x-160)**2;
  }
}
const scan = {dims,data,origin:[0,0,0],basis:[[.3,0,0],[0,.3,0],[0,0,.3]]};
const label = q => q[2] < 160 ? 1 : 2;
const results = new Map();
for (let i=0; i<8; i++) {
  for (const threshold of [500,1000]) {
    global.gc?.();
    const start=performance.now();
    const mesh=engine.surface(scan,threshold,label);
    const elapsed=performance.now()-start;
    assert.ok(mesh && mesh.triangles.length);
    if (!results.has(threshold)) results.set(threshold,{vertices:mesh.voxel.length,times:[]});
    const result=results.get(threshold);
    assert.equal(mesh.voxel.length,result.vertices);
    if (i>0) result.times.push(elapsed);
  }
}
for (const [threshold, {vertices,times}] of results) {
  times.sort((a,b)=>a-b);
  console.log(process.version,dims,threshold,vertices,"vertices, median ms",times[3].toFixed(1),
    "samples",times.map(t=>t.toFixed(1)).join(", "));
}
engine.reset();
