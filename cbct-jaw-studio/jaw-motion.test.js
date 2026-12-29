"use strict";
const assert = require("node:assert/strict");
const JawMotion = require("./jaw-motion.js");

function frame({open=.05, left=.02, right=.02, forward=.01, yaw=0, pitch=0, roll=0} = {}) {
  const scores = {jawOpen:open, jawLeft:left, jawRight:right, jawForward:forward};
  const categories = Object.entries(scores).map(([categoryName, score]) => ({categoryName, score}));
  const [x,y,z] = [pitch, yaw, roll].map(Math.sin);
  const [a,b,c] = [pitch, yaw, roll].map(Math.cos);
  // Column-major Rz * Ry * Rx, with an arbitrary translation and scale.
  const data = [
    c*b, z*b, -y, 0,
    c*y*x-z*a, z*y*x+c*a, b*x, 0,
    c*y*a+z*x, z*y*a-c*x, b*a, 0,
    3, 5, -24, 1
  ].map((v, i) => i < 12 ? v*1.2 : v);
  const landmarks = [];
  for (const [index,x,y] of [[10,.5,.18],[152,.5,.84],[234,.28,.5],[454,.72,.5],[13,.5,.62],[14,.5,.64]]) {
    landmarks[index] = {x,y};
  }
  return {faceLandmarks:[landmarks], faceBlendshapes:[{categories}], facialTransformationMatrixes:[{data}]};
}

function calibrate(controller, pose = {}) {
  for (let t=0; t<1000; t+=100) {
    const reading = controller.update(frame(pose), t);
    assert.equal(reading.state, "calibrating");
    assert.equal(reading.progress, t / 1000);
  }
  const reading = controller.update(frame(pose), 1000);
  assert.equal(reading.state, "tracking");
  for (const key of ["yaw","pitch","roll","open","side","forward"]) assert.equal(reading[key], 0);
}

const controller = JawMotion.create();
calibrate(controller);
const small = controller.update(frame({open:.06, yaw:.005, left:.03, forward:.02}), 1033);
assert.equal(small.open + small.yaw + small.side + small.forward, 0);
const moving = frame({open:.99, left:.8, forward:.6, yaw:.4, pitch:.25, roll:-.1});
const first = controller.update(moving, 1066);
assert.ok(first.open > 0 && first.open < .5);
const peak = controller.update(moving, 1533);
assert.ok(peak.open > .99 && peak.side > .99 && peak.forward > .99);
assert.ok(Math.abs(peak.yaw + .4) < .02);
assert.ok(Math.abs(peak.pitch + .25) < .02);
assert.ok(Math.abs(peak.roll - .1) < .02);
assert.ok(controller.update(frame({right:.85}), 1980).side < -.98);
const lost = controller.update({}, 2000);
assert.equal(lost.state, "lost");
assert.equal(lost.side, 0);
assert.equal(controller.update(frame(), 2150).state, "tracking");
assert.equal(controller.update(frame(), 3000).state, "calibrating");
assert.equal(controller.update(frame({open:.6}), 3300).progress, 0);
assert.equal(controller.update(frame({forward:NaN}), 3350).state, "lost");
const two = frame();
two.faceBlendshapes.push(two.faceBlendshapes[0]);
assert.equal(controller.update(two, 3400).state, "lost");
controller.reset();
calibrate(controller, {yaw:.4, pitch:.16, roll:-.1, open:.09});
controller.reset();
assert.equal(controller.update(frame(), 4200).progress, 0);
for (const [index,key,value,reason] of [
  [10,"y",-.02,"center"], [152,"y",1.19,"back"], [13,"x",NaN,"absent"]
]) {
  const cropped = frame();
  cropped.faceLandmarks[0][index][key] = value;
  const invalid = controller.update(cropped, 4300);
  assert.equal(invalid.state, "lost");
  assert.equal(invalid.reason, reason);
  assert.equal(invalid.focus, undefined);
}
const distant = frame();
for (const point of distant.faceLandmarks[0].filter(Boolean)) {
  point.x = .5 + (point.x - .5) / 4;
  point.y = .5 + (point.y - .5) / 4;
}
assert.equal(controller.update(distant,4350).reason,"closer");
controller.reset();
calibrate(controller);
const drift = frame({open:.09});
drift.faceLandmarks[0][13].x += .006;
const steady = controller.update(drift, 1040);
assert.ok(steady.open < .007);
assert.deepEqual(steady.focus,[.5,.63]);
drift.faceLandmarks[0][13].x += .1;
const moved = controller.update(drift,1080);
assert.ok(moved.focus[0] > .5 && moved.focus[0] < .55);
assert.equal(controller.update(two,1120).reason,"multiple");
assert.equal(controller.update(frame(),1160).state,"calibrating");
assert.equal(controller.update(frame({open:.18}),1500).progress,0);
assert.equal(controller.update(frame({open:.5}),1600).reason,"close");
console.log("Camera calibration, motion, jitter filtering, face loss and reset passed.");

{
  const adaptive = JawMotion.create();
  // Repeated, independent side and forward noise during the one-second
  // baseline must not become an animated movement immediately afterwards.
  for (let i=0; i<=20; i++) {
    const d = (i%2 ? -1 : 1)*.02;
    const reading = adaptive.update(frame({open:.09+d,left:.05+d,forward:.06+d}),i*50);
    assert.equal(reading.state,i===20 ? "tracking" : "calibrating");
  }
  const still = adaptive.update(frame({open:.13,left:.09,forward:.10}),1050);
  assert.equal(still.open+still.side+still.forward,0);
  assert.equal(still.framingHint,"clear");
  assert.ok(adaptive.update(frame({open:.65}),1200).open>.5);
  assert.equal(adaptive.update(frame({yaw:1.22}),1250).state,"lost");
  adaptive.reset();
  assert.equal(adaptive.update(frame({yaw:.81}),0).reason,"angle");
  let shaky;
  for(let i=0;i<=10;i++) shaky=adaptive.update(frame({forward:i%2?.078:.002}),i*100);
  assert.equal(shaky.reason,"unsteady");
  assert.equal(shaky.progress,0);
  assert.equal(adaptive.update(frame(),1200).state,"calibrating");
}
{
  const cropped = JawMotion.create();
  calibrate(cropped);
  const close = frame();
  close.faceLandmarks[0][61]={x:.36,y:.63};
  close.faceLandmarks[0][291]={x:.64,y:.63};
  assert.ok(Math.abs(cropped.update(close,1040).zoom-1.5)<1e-6);
  close.faceLandmarks[0][61].x=.46;
  close.faceLandmarks[0][291].x=.54;
  assert.equal(cropped.update(close,1080).zoom,4);
  close.faceLandmarks[0][13].y=.5;
  close.faceLandmarks[0][14].y=.8;
  assert.ok(cropped.update(close,1120).zoom<2);
  // A second pose invalidates tracking even when only one set of
  // expression scores was returned by the detector.
  close.facialTransformationMatrixes.push(close.facialTransformationMatrixes[0]);
  assert.equal(cropped.update(close,1160).reason,"multiple");
  assert.equal(cropped.update(frame(),1200).state,"calibrating");
}
console.log("Resting noise, pose and crop safety, and adaptive mouth magnification passed.");
