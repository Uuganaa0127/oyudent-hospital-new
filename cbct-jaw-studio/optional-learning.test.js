"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Supply only the DOM operations used by the panels. The real storage code is
// loaded in each page so even an eager BroadcastChannel or database open fails.
function page() {
  const calls = {contexts:0, reads:0, predictions:0, channels:0, releases:0};
  const fields = new Map();
  function element(id) {
    const children = new Map();
    return {
      id, valueAsNumber:1, hidden:false, checked:true,
      append(...items) { this.children = items; },
      replaceChildren(...items) { this.children = items; },
      cloneNode() { return element(id); },
      querySelector(selector) {
        if (!children.has(selector)) children.set(selector, element(selector));
        return children.get(selector);
      },
      querySelectorAll() { return []; }
    };
  }
  const document = {createElement:element, getElementById(id) {
    if (!fields.has(id)) fields.set(id, element(id));
    return fields.get(id);
  }};
  const context = vm.createContext({
    document, window:{}, clearTimeout, setTimeout,
    BroadcastChannel:class extends EventTarget {
      constructor() { super(); calls.channels++; }
      close() { calls.channels--; }
    },
    indexedDB:{open() { calls.reads++; throw Error("Browser storage blocked"); }},
    JawEngine:{available:true, releaseLearning() { calls.releases++; }},
    CaseLearning:{advise(ctx, rows) {
      calls.predictions++;
      return {score:{checked:0, accepted:[true,true,true]}, values:rows[0]?.y || [2,2,2], support:1};
    }}
  });
  for (const filename of ["learning-store.js","learning-panel.js"]) {
    vm.runInContext(fs.readFileSync(require.resolve("./"+filename),"utf8"), context);
  }
  function panel(id, ids) {
    const root = element(id);
    const api = context.createLearningPanel({
      root, ids, names:ids, review:()=>"", beforeApply:()=>"", rebuild:()=>{}
    });
    const [label, details] = root.children;
    const toggle = label.children[0];
    return {
      ...api,
      details, toggle,
      check(enabled) { toggle.checked = enabled; toggle.onchange(); },
      load(scope) {
        return api.set(() => {
          calls.contexts++;
          return {scope, row:y => ({id:"a".repeat(64), x:Array(6).fill(0), y, base:[1,1,1]})};
        });
      }
    };
  }
  const scan = panel("scanLearning", ["threshold","bite","extent"]);
  const guard = panel("guardLearning", ["shellTrim","shellWall","shellGap"]);
  return {scan, guard, calls, fields};
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test("learning starts off, is shared for this page, and preserves approved choices while disabled", async () => {
  const {scan,guard,calls,fields} = page();
  await scan.load("local:scan");
  await scan.load("demo:scan");
  await guard.load("demo:guard");
  scan.refresh();
  assert.deepEqual(calls, {contexts:0, reads:0, predictions:0, channels:0, releases:0});
  assert.equal(scan.toggle.checked,false);
  guard.check(true);
  await settle();
  assert.equal(scan.toggle.checked,true);
  assert.equal(calls.contexts,2);
  assert.equal(calls.predictions,2);
  assert.equal(calls.channels,0);
  fields.get("threshold").valueAsNumber = 7;
  scan.details.querySelector(".learnSave").onclick();
  await settle();
  scan.check(false);
  assert.equal(guard.toggle.checked,false);
  assert.equal(guard.details.hidden,true);
  assert.equal(scan.details.querySelector(".learnAdvice").textContent,"");
  assert.equal(calls.releases,1);
  assert.equal(calls.reads,0);
  assert.equal(fields.get("threshold").valueAsNumber,7);
  await guard.set(null);
  scan.check(true);
  await settle();
  assert.equal(calls.contexts,3);
  assert.match(scan.details.querySelector(".learnAdvice").textContent,/threshold 7/);
  assert.equal(page().scan.toggle.checked,false);
});

test("a delayed context cannot trigger reads after disabling and channels close with the last panel", async () => {
  const {scan,guard,calls} = page();
  let resolve;
  await scan.set(() => new Promise(done => { resolve = done; }));
  scan.check(true);
  guard.check(false);
  resolve({scope:"local:scan"});
  await settle();
  assert.equal(calls.reads,0);
  assert.equal(calls.channels,0);
  await scan.load("local:scan");
  await guard.load("local:guard");
  scan.check(true);
  await settle();
  assert.equal(calls.channels,1);
  assert.equal(calls.reads,2);
  assert.equal(calls.predictions,0);
  await guard.set(null);
  assert.equal(calls.channels,1);
  scan.check(false);
  assert.equal(calls.channels,0);
  assert.equal(scan.details.hidden,true);
});
