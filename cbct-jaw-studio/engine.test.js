"use strict";
const assert = require("node:assert/strict");
const engine = require("./rust-engine.js");
const Surface = require("./surface.js");
const createCorrections = require("./corrections.js");
const {dentalGeometry, dentalPath, segmentJaws} = require("./dental.js");
const {demo} = require("./core.js");

assert.ok(engine.available, "The bundled WebAssembly engine should load without a server");

function compare(scan, threshold, classify, referenceLimit = 260) {
  const actual = engine.surface(scan, threshold, classify);
  assert.ok(actual, "Unexpected JavaScript fallback");
  const reference = Surface.extract(scan, threshold, classify, referenceLimit);
  for (const key of ["vertices", "triangles", "voxel", "automatic", "moving"]) {
    assert.deepEqual(actual[key], reference[key], key);
  }
  assert.equal(actual.projected.length, reference.projected.length);
  assert.equal(actual.normals.length, reference.normals.length);
  for (let i = 0; i < reference.normals.length; i++) {
    // Math.hypot and the Wasm square root can round differently.
    assert.ok(Math.abs(actual.normals[i] - reference.normals[i]) < 1e-7, "normal " + i);
  }
  return actual;
}

const oblique = {
  dims:[7, 11, 9], origin:[-1.25, 11, 15.3],
  basis:[[0, .4, 0], [-.3, 0, .4], [.8, 0, .6]],
  data:Float32Array.from({length:7*11*9}, (_,i) => (i*13 % 19) - 9)
};
const box = ([x,y,z]) => x <= 3.5 && y < 7 && z >= 2.5 ? 2 : 0;
compare(oblique, 10, box);
const original = compare(oblique, .5, box);
const version = original.maskVersion;
original.moving.fill(0);
const changed = compare(oblique, .5, () => 1);
assert.ok(changed.maskVersion > version, "Cached mesh must invalidate the GPU mask");
assert.notEqual(changed.moving.buffer, changed.automatic.buffer);
const saved = changed.vertices.slice();
compare(oblique, -2, box);
assert.deepEqual(changed.vertices, saved, "Previously returned buffers must survive extraction");
assert.equal(engine.surface({...oblique, data:new Float32Array(3)}, .5, box), null);
engine.reset();

function checkDemo() {
  const scan = demo();
  const threshold = 555.083251953125;
  const dental = dentalGeometry(scan, [0,1,2], [1,1,1]);
  const detected = dental.detect(1280);
  const path = dentalPath(detected.points, .3);
  const mask = segmentJaws(dental, path, detected.bite, threshold, 23);
  const automaticLabel = point => mask.at(...dental.local(point));
  const mesh = compare(scan, threshold, automaticLabel);
  const edits = createCorrections(scan);
  const centers = edits.apply(mesh);
  assert.ok(centers[1][2] < centers[2][2]);
  const id = mesh.automatic.indexOf(1);
  assert.ok(id >= 0);
  const [w,h] = scan.dims;
  const index = mesh.voxel[id];
  edits.begin(2, .3, true, 2);
  edits.paint([index % w, Math.floor(index/w) % h, Math.floor(index/(w*h))]);
  edits.finish();
  edits.apply(mesh);
  assert.equal(mesh.moving[id], 2);
  assert.equal(mesh.automatic[id], 1);
  edits.replay(false);
  edits.apply(mesh);
  assert.equal(mesh.moving[id], 1);
  engine.reset();
}

function checkLargeStudy() {
  // A sparse fixture exceeds 32M voxels. At limit 260 all 259*259*10 cells
  // cross the threshold, forcing a retry from the original data at limit 187.
  const dims = [2001, 1501, 11];
  const [w,h,d] = dims;
  const data = new Float32Array(w*h*d);
  for (let z = 1; z < d; z += 2) {
    for (let j = 0; j < 260; j++) {
      const row = (z*h + Math.round(j*(h-1)/259))*w;
      for (let i = 0; i < 260; i++) data[row + Math.round(i*(w-1)/259)] = 1;
    }
  }
  // A high-intensity sample visible at 260 but absent at 187 checks that
  // a retry on one threshold never lowers the next threshold's resolution.
  const marker=(5*h + Math.round((h-1)/259))*w + Math.round((w-1)/259);
  data[marker] = 2;
  const scan = {...oblique,dims,data};
  const label = ([,,z]) => z <= 5 ? 1 : 2;
  const mesh = compare(scan, .5, label, 187);
  assert.ok(mesh.voxel.length > 0);
  assert.ok(mesh.voxel.every(i => data[i] === 1), "Voxel IDs must address the original scan");
  const restored = compare(scan, 1.5, label);
  assert.ok(restored.voxel.includes(marker));
  const cached = compare(scan, 1.7, label);
  assert.ok(cached.voxel.includes(marker));
  assert.notDeepEqual(cached.vertices, restored.vertices, "Re-extract geometry on a cached grid");
  engine.reset();
  data[marker]=1;
  assert.equal(compare(scan, 1.7, label).voxel.length, 0, "Reset discards the packed grid");
  engine.reset();
}

checkLargeStudy();
checkDemo();
console.log("Wasm geometry, classification, mask edits, cache reuse and large-study retry passed.");
