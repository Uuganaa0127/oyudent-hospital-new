"use strict";

// Only normalized, reviewed settings and coarse descriptors enter the model.
const CaseLearning = (() => {
  const engine = typeof module !== "undefined" ? require("./rust-engine.js") : JawEngine;
  const group = (demo, type) => (demo ? "demo" : "local") + ":v1:" + type;

  // A bounded sample avoids duplicating a full volume for Web Crypto. This key
  // is for suppressing duplicate votes, never for identifying a patient.
  async function fingerprint(meta, arrays) {
    if (!globalThis.crypto?.subtle) throw Error("Open on localhost to use case learning.");
    const sample = [...meta];
    for (const array of arrays) {
      const n = Math.min(4096, array.length);
      sample.push(array.length);
      // A fixed stride can hit only the blank first column of a power-of-two
      // volume. Jitter deterministically inside each stratum to cover the field.
      let seed = 0x35117c41;
      for (let i = 0; i < n; i++) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const offset = (seed >>> 0) / 4294967296;
        sample.push(array[Math.floor((i+offset)*array.length/n)]);
      }
    }
    const digest = await crypto.subtle.digest("SHA-256", new Float64Array(sample));
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
  }

  function context(scope, id, x, offset, scale, defaults) {
    if (!x.every(v => Number.isFinite(v) && Math.abs(v) <= 200) ||
        !scale.every(v => Number.isFinite(v) && v > 0)) throw Error("Unsupported geometry for learning.");
    const encode = values => values.map((v,i) => (v-offset[i])/scale[i]);
    const decode = values => values.map((v,i) => offset[i]+v*scale[i]);
    const base = encode(defaults);
    return {scope, id, x, base, decode, row: values => ({id, x, y:encode(values), base})};
  }

  async function scan(volume, dental, detected, sample, start, end, defaults, demo) {
    if(volume.educational===true)throw Error("Educational examples are excluded from learning.");
    const {span, pitch} = dental;
    const percentile = p => (sample[Math.floor(p*sample.length)]-start)/(end-start);
    const x = [...span.map(v => 3*Math.log(v/100)), 4*percentile(.5),
      4*percentile(.9), 4*detected.bite/span[2]];
    const id = await fingerprint([...volume.dims, ...pitch, ...dental.axes, ...dental.signs], [volume.data]);
    return context(group(demo, "scan:" + (detected.found ? "normal" : "weak")), id, x,
      [start, detected.bite, 8], [end-start, span[2], 37], defaults);
  }

  // Coarse dimensions and spatial spread, in the existing aligned bite frame.
  function describe(xyz) {
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
    const sum = [0,0,0], square = [0,0,0];
    const count = Math.min(8192, xyz.length/3);
    for (let i = 0; i < count; i++) {
      const j = 3*Math.floor((i+.5)*(xyz.length/3)/count);
      for (let k = 0; k < 3; k++) {
        const v = xyz[j+k];
        lo[k] = Math.min(lo[k], v);
        hi[k] = Math.max(hi[k], v);
        sum[k] += v;
        square[k] += v*v;
      }
    }
    const spans = hi.map((v,k) => (v-lo[k])/[12,12,6][k]);
    const spread = sum.map((s,k) => Math.sqrt(Math.max(0,square[k]/count-(s/count)**2))/[5,5,3][k]);
    return {spans, spread};
  }

  async function guard(current, arch, motion, defaults, demo) {
    if(current.educational===true || current.arch?.educational===true)
      throw Error("Educational examples are excluded from learning.");
    const arrays = [current.raw.xyz];
    if (current.opposing) arrays.push(current.opposing.xyz);
    const {spans,spread} = describe(arrays[0]);
    const x = spans.concat(current.opposing ? describe(arrays[1]).spans : spread);
    const mode = current.opposing ? (motion ? "motion" : "static") : "single";
    return context(group(demo, "guard:" + arch + ":" + mode), await fingerprint([], arrays), x,
      [2,.8,0], [7,3.2,1], defaults);
  }

  function evaluate(rows) {
    // Leave each reviewed case out in turn. Test the same predictor used for
    // suggestions against that case's original defaults, per setting.
    const error = [0,0,0], baseline = [0,0,0];
    let checked = 0;
    for (const row of rows) {
      const pred = engine.predict(rows.filter(other => other.id !== row.id), row.x);
      if (!pred) continue;
      checked++;
      for (let k = 0; k < 3; k++) {
        error[k] += Math.abs(row.y[k]-pred.y[k]);
        baseline[k] += Math.abs(row.y[k]-row.base[k]);
      }
    }
    const accepted = error.map((value,k) => checked < 4 || value + 1e-8 < baseline[k]);
    return {checked, accepted, error, baseline};
  }

  function advise(ctx, rows) {
    const saved = rows.find(row => row.id === ctx.id);
    const score = evaluate(rows);
    if (saved) return {saved:true, values:ctx.decode(saved.y), score};
    const pred = engine.predict(rows, ctx.x);
    if (!pred) return {score};
    if (!score.accepted.some(Boolean)) return {score, held:true};
    // A suppressed control stays at its current setting, including manual edits.
    const values = ctx.decode(pred.y).map((v,k) => score.accepted[k] ? v : null);
    return {values, support:pred.support, score};
  }
  return {scan, guard, evaluate, advise};
})();
if (typeof module !== "undefined") module.exports = CaseLearning;
