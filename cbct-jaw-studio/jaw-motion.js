"use strict";

// A visual controller. Expression scores are unitless, not joint measurements.
const JawMotion = (() => {
  const neutral = {open:0, side:0, forward:0, yaw:0, pitch:0, roll:0};
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

  // These are framing hints for a preview. Work on the uncropped frame even
  // when the viewer zooms in. Only the crop and framing hints leave the worker.
  function framing(result) {
    const faces = result?.faceLandmarks;
    if (faces?.length > 1 || result?.faceBlendshapes?.length > 1 ||
        result?.facialTransformationMatrixes?.length > 1) return {reason:"multiple"};
    const points = faces?.[0];
    if (!points) return {reason:"absent"};
    const outline = [10, 152, 234, 454].map(index => points[index]);
    const lips = [points[13], points[14]];
    if (![...outline, ...lips].every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y)))
      return {reason:"absent"};
    const xx = outline.map(p => p.x), yy = outline.map(p => p.y);
    const left = Math.min(...xx), right = Math.max(...xx);
    const top = Math.min(...yy), bottom = Math.max(...yy);
    if (bottom-top > .98 || right-left > .98) return {reason:"back"};
    if (top < 0 || bottom > 1 || left < 0 || right > 1) return {reason:"center"};
    if (bottom-top < .22 || right-left < .08) return {reason:"closer"};
    const x = (lips[0].x + lips[1].x) / 2, y = (lips[0].y + lips[1].y) / 2;
    if (x < left || x > right || y < top || y > bottom) return {reason:"center"};
    const width = Math.abs(points[61]?.x - points[291]?.x);
    const span = Number.isFinite(width) && width > .025 ? width : (right-left) * .38;
    const gap = Math.abs(lips[0].y-lips[1].y);
    // Preserve room around the lips, including when the mouth opens.
    const zoom = clamp(Math.min(.42/span, .53/Math.max(.01, gap)), 1, 4);
    const framingHint = bottom-top < .35 ? "small" :
      Math.min(left, top, 1-right, 1-bottom) < .035 ? "edge" : "clear";
    return {focus:[x, y], zoom, framingHint};
  }

  function sample(result) {
    const faces = result?.faceBlendshapes;
    const poses = result?.facialTransformationMatrixes;
    if (faces?.length !== 1 || poses?.length !== 1) return null;
    const data = poses[0]?.data;
    if (data?.length !== 16) return null;
    const scores = {};
    for (const item of faces[0]?.categories || []) scores[item.categoryName] = item.score;
    const {jawOpen, jawLeft, jawRight, jawForward} = scores;
    if (![jawOpen, jawLeft, jawRight, jawForward].every(Number.isFinite)) return null;
    // MediaPipe returns a column-major transform. Remove scale and translation.
    const rows = [];
    for (let i = 0; i < 3; i++) {
      const row = [data[i], data[i+4], data[i+8]];
      const length = Math.hypot(...row);
      if (!Number.isFinite(length) || length < 1e-6) return null;
      rows.push(row.map(value => value / length));
    }
    if (rows[2][2] < .45) return null;
    return {open:jawOpen, side:jawLeft-jawRight, forward:jawForward, rows};
  }

  function removeNoise(value, threshold) {
    return Math.sign(value) * Math.max(0, Math.abs(value) - threshold);
  }

  function relative(face, base, band) {
    // Rotation relative to the resting pose is R * transpose(R0). Signs match
    // mirrored video, with screen-right yaw, upward pitch and CCW roll.
    const [x, y, z] = face.rows;
    const [x0, y0, z0] = base.rows;
    const yaw = Math.asin(clamp(dot(z, x0), -1, 1));
    const pitch = -Math.atan2(dot(z, y0), dot(z, z0));
    const roll = -Math.atan2(dot(y, x0), dot(x, x0));
    return {
      open:clamp((face.open - base.open - band.open) / .60, 0, 1),
      side:clamp(removeNoise(face.side - base.side, band.side) / .35, -1, 1),
      forward:clamp((face.forward - base.forward - band.forward) / .40, 0, 1),
      yaw:clamp(removeNoise(yaw, .012), -.9, .9),
      pitch:clamp(removeNoise(pitch, .012), -.6, .6),
      roll:clamp(removeNoise(roll, .012), -.6, .6)
    };
  }

  function create() {
    const minimum = {open:.025, side:.025, forward:.035};
    let base, started, count, lastSeen, filtered, focus, variance, band;
    function reset() {
      base = null;
      started = lastSeen = null;
      count = 0;
      variance = {open:0, side:0, forward:0};
      band = {...minimum};
      filtered = {...neutral};
      focus = null;
    }
    reset();

    function update(result, now) {
      if (lastSeen !== null && (now - lastSeen > 650 || now <= lastSeen)) reset();
      const guide = framing(result);
      const face = !guide.reason && sample(result);
      if (!face || !Number.isFinite(now)) {
        // Never show stale motion. Keep the last filter values only for brief
        // dropouts. A second face invalidates the previous calibration at once.
        if (started !== null || guide.reason === "multiple") reset();
        return {...neutral, state:"lost", reason:guide.reason || "angle", progress:0};
      }
      const elapsed = now - lastSeen;
      lastSeen = now;
      if (!focus) focus = guide.focus;
      else focus = focus.map((v, i) => {
        const delta = guide.focus[i] - v;
        return Math.abs(delta) < .004 ? v : v + delta * (1 - Math.exp(-elapsed / 135));
      });
      if (!base || started !== null) {
        if (face.rows[2][2] < .8) {
          reset();
          return {...neutral, state:"calibrating", reason:"angle", progress:0};
        }
        if (face.open > .22) {
          reset();
          return {...neutral, state:"calibrating", reason:"close", progress:0};
        }
        if (!base || face.rows.some((row, i) => dot(row, base.rows[i]) < .99) ||
            Math.abs(base.open - face.open) > .08 || Math.abs(base.side - face.side) > .1 ||
            Math.abs(base.forward - face.forward) > .1) {
          base = face;
          started = now;
          count = 0;
          variance = {open:0, side:0, forward:0};
        }
        count++;
        // Estimate resting noise independently on each axis. Freeze the
        // thresholds once calibrated to avoid learning an intentional motion.
        for (const key of Object.keys(minimum)) {
          const delta = face[key] - base[key];
          base[key] += delta / count;
          variance[key] += delta * (face[key] - base[key]);
        }
        for (let i = 0; i < 3; i++) {
          const row = base.rows[i];
          for (let j = 0; j < 3; j++) row[j] += (face.rows[i][j] - row[j]) / count;
        }
        const progress = Math.min(1, (now - started) / 1000, count / 5);
        if (progress < 1) return {...neutral, state:"calibrating", progress, focus};
        for (const key of Object.keys(minimum)) {
          const sigma = Math.sqrt(Math.max(0, variance[key]) / (count-1));
          if (sigma > .032) {
            reset();
            return {...neutral, state:"calibrating", reason:"unsteady", progress:0};
          }
          band[key] = clamp(2.5*sigma, minimum[key], .08);
        }
        started = null;
      }
      const target = relative(face, base, band);
      for (const key of Object.keys(filtered)) {
        const delta = target[key] - filtered[key];
        // More damping for small tremors, less lag for deliberate movement.
        const tau = 145 - 70 * Math.min(1, Math.abs(delta) / .15);
        filtered[key] += (1 - Math.exp(-elapsed / tau)) * delta;
      }
      return {...filtered, state:"tracking", progress:1, focus, zoom:guide.zoom,
        framingHint:face.rows[2][2]<.72 ? "angle" : guide.framingHint};
    }
    return {update, reset};
  }
  return {create};
})();
if (typeof module !== "undefined") module.exports = JawMotion;
