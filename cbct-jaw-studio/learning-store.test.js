"use strict";
const assert = require("node:assert/strict");
const store = require("./learning-store.js");
const sequence = i => i.toString(16).padStart(64, "0");
const makeRow = i => ({id:sequence(i), x:[-200,0,0,0,1,200], y:[-10,0,10], base:[0,0,0]});

async function test() {
  const scope = "demo:scan";
  const example = makeRow(0);
  const pending = store.save(scope, example);
  example.x[0] = 198;
  const first = await pending;
  assert.deepEqual(first, [makeRow(0)]);
  first[0].y[2] = 7;
  assert.deepEqual(await store.read(scope), [makeRow(0)]);
  assert.deepEqual(await store.read("demo:guard:upper:single"), []);
  for (let i = 1; i < 128; i++) await store.save(scope, makeRow(i));
  const updated = await store.save(scope, {...makeRow(0), base:[3,4,5]});
  assert.equal(updated.length, 128);
  assert.deepEqual(updated.at(-1).base, [3,4,5]);
  const capped = await store.save(scope, makeRow(128));
  assert.equal(capped.length, 128);
  assert.equal(capped[0].id, sequence(2));
  assert.equal(capped.at(-2).id, sequence(0));
  assert.equal((await store.remove(scope, sequence(0))).length, 127);
  assert.equal((await store.remove(scope, sequence(0))).length, 127);
  const saved = await store.read(scope);
  for (const bad of [
    null, {}, {...example, patient:"unexpected"}, {...example, id:"A".repeat(64)},
    {...example, x:Array(6)}, {...example, x:[1,2,3,4,5,201]},
    {...example, y:[0,-11,2]}, {...example, y:[NaN,0,0]}, {...example, base:[0,"2",2]},
    {...example, base:[1,2,3,4]}, {...example, base:[0,Infinity,0]}
  ]) await assert.rejects(store.save(scope, bad), /Invalid learning/);
  await assert.rejects(store.remove(scope, "bad"), /Invalid learning/);
  assert.deepEqual(await store.read(scope), saved);
  assert.deepEqual(await store.clear(scope), []);
  assert.deepEqual(await store.read(scope), []);
  if (typeof indexedDB === "undefined") {
    await assert.rejects(store.save("local:scan", makeRow(0)), /storage unavailable/);
    await assert.rejects(store.read("local:scan"), /storage unavailable/);
  }
  console.log("Learning store isolation, validation, replacement, capacity, removal and clear passed.");
}
test().catch(error => { console.error(error); process.exitCode = 1; });
