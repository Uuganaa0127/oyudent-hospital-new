"use strict";

// The release bundle embeds Wasm so a file:// viewer needs no fetch or CDN.
const JawEngine = (() => {
  const binary = typeof module !== "undefined" ? require("./engine-wasm.js") :
    typeof JawWasm !== "undefined" ? JawWasm : null;
  let compiled, learner, study;
  try {
    if (binary) compiled = new WebAssembly.Module(Uint8Array.from(atob(binary), c => c.charCodeAt(0)));
  } catch (error) {
    console.warn("Rust engine unavailable. Using JavaScript surfaces.", error);
  }
  function instance() {
    return new WebAssembly.Instance(compiled).exports;
  }

  function predict(rows, features) {
    if (!compiled || rows.length > 128 || features.length !== 6) return null;
    learner ??= instance();
    const buffer = new Float64Array(learner.memory.buffer, learner.learning_ptr(), 129 * 9);
    for (let i = 0; i < rows.length; i++) {
      const {x, y} = rows[i];
      if (x.length !== 6 || y.length !== 3) return null;
      buffer.set(x, i * 9);
      buffer.set(y, i * 9 + 6);
    }
    buffer.set(features, 128 * 9);
    const support = learner.predict(rows.length);
    const result = support > 0 ? {support, y:Array.from(buffer.subarray(128 * 9 + 6))} : null;
    buffer.fill(0);
    return result;
  }

  function geometry(wasm, scan) {
    new Float64Array(wasm.memory.buffer, wasm.geometry_ptr(), 12)
      .set([...scan.origin, ...scan.basis.flat()]);
  }

  // For large volumes copy only the samples actually read by surface nets.
  // The Rust grid path still reports indices in the full-resolution volume.
  function prepareGrid(wasm, scan, limit) {
    const {dims, data} = scan;
    const [width,height] = dims;
    const ptr = wasm.prepare_grid(...dims, limit);
    if (!ptr) throw Error("Could not allocate the surface grid.");
    const [xs,ys,zs] = dims.map(length => {
      const n = Math.min(length, limit);
      return Uint32Array.from({length:n}, (_,i) => Math.round(i*(length-1)/(n-1)));
    });
    const grid = new Float32Array(wasm.memory.buffer, ptr, xs.length*ys.length*zs.length);
    let offset = 0;
    for (const z of zs) for (const y of ys) {
      const start = (z*height + y)*width;
      for (let i = 0; i < xs.length; i++) grid[offset++] = data[start + xs[i]];
    }
    geometry(wasm, scan);
  }

  function extractGrid(study, threshold) {
    const {wasm, scan} = study;
    // extract_grid clears only the mesh. Its immutable input stays in Rust,
    // so a threshold change need not copy up to 260³ samples a second time.
    // Always begin at full detail even if the previous surface needed a retry.
    let limit = 260;
    for (;;) {
      if (study.preparedLimit !== limit) {
        prepareGrid(wasm, scan, limit);
        study.preparedLimit = limit;
      }
      const status = wasm.extract_grid(threshold, limit);
      if (status !== 3) return status;
      limit = Math.floor(limit * .72);
    }
  }

  function extract(scan, threshold, classify) {
    if (!compiled || !(scan.data instanceof Float32Array) || scan.dims.length !== 3 ||
        scan.dims.some(d => !Number.isInteger(d) || d < 2) ||
        scan.data.length !== scan.dims.reduce((a,b) => a*b) || scan.data.length > 160000000) return null;
    if (study?.scan !== scan) {
      study = null;
      const wasm = instance();
      const grid = scan.data.length > 32000000;
      if (!grid) {
        const ptr = wasm.prepare(...scan.dims);
        if (!ptr) throw Error("Could not allocate the surface volume.");
        new Float32Array(wasm.memory.buffer, ptr, scan.data.length).set(scan.data);
        geometry(wasm, scan);
      }
      study = {scan, wasm, grid};
    }
    const {wasm, grid} = study;
    if (study.threshold !== threshold) {
      const status = grid ? extractGrid(study, threshold) : wasm.extract(threshold, 260);
      if (status) throw Error("Surface extraction failed (" + status + ").");
      const memory = wasm.memory.buffer;
      const n = wasm.vertex_count();
      // The next extract can grow Wasm memory and detach prior views.
      study.mesh = {
        vertices:new Float32Array(memory, wasm.vertices_ptr(), n*3).slice(),
        normals:new Float32Array(memory, wasm.normals_ptr(), n*3).slice(),
        triangles:new Uint32Array(memory, wasm.triangles_ptr(), wasm.index_count()).slice(),
        voxel:new Uint32Array(memory, wasm.voxel_ptr(), n).slice(),
        automatic:new Uint8Array(n), moving:new Uint8Array(n), projected:new Float32Array(n*4)
      };
      study.threshold = threshold;
    }
    const mesh = study.mesh;
    const coords = new Float64Array(wasm.memory.buffer, wasm.coords_ptr(), mesh.automatic.length*3);
    for (let i = 0, j = 0; i < mesh.automatic.length; i++, j += 3) {
      mesh.automatic[i] = classify([coords[j], coords[j+1], coords[j+2]]);
    }
    mesh.moving.set(mesh.automatic);
    mesh.maskVersion = (mesh.maskVersion || 0) + 1;
    return mesh;
  }

  function surface(scan, threshold, classify) {
    try {
      return extract(scan, threshold, classify);
    } catch (error) {
      study = null;
      console.warn("Using JavaScript surface extraction", error);
      return null;
    }
  }
  return {surface, predict, available:!!compiled, releaseLearning() { learner = null; }, reset() { study = null; }};
})();
if (typeof module !== "undefined") module.exports = JawEngine;
