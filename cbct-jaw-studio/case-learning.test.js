"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const learner = require("./case-learning.js");
const engine = require("./rust-engine.js");
const store = require("./learning-store.js");
const makeRow = (i,x,y=[.6,.5,.3]) => ({
  id:i.toString(16).padStart(64,"0"),x:[x,0,0,0,0,0], y, base:[.5,.5,.5]
});

test("Rust predictor uses nearby cases, rejects invalid input and caps support", () => {
  const query = [0,0,0,0,0,0];
  const rows = [makeRow(1,0,[1,1,1]),makeRow(2,1,[0,0,0])];
  assert.equal(engine.predict([],query), null);
  assert.equal(engine.predict([makeRow(3,2.501)],query), null);
  assert.equal(engine.predict([makeRow(3,NaN)],query), null);
  assert.equal(engine.predict(rows,[Infinity,...query.slice(1)]), null);
  const estimate = engine.predict(rows,query);
  assert.equal(estimate.support,2);
  assert.ok(Math.abs(estimate.y[0]-5/6)<1e-10);
  const many = Array.from({length:128},(_,i)=>makeRow(i,i/100));
  assert.equal(engine.predict(many,query).support,7);
  assert.equal(engine.predict([...many,...rows],query),null);
});

test("leave-one-out check suppresses individual controls that fail to beat defaults", () => {
  const rows = Array.from({length:8},(_,i)=>makeRow(i,i/10,[.6,.5,i%2?.6:.4]));
  const ctx = {id:"other",x:rows[0].x,decode:x=>x};
  const result = learner.advise(ctx,rows);
  assert.deepEqual(result.score.accepted,[true,false,false]);
  assert.equal(result.score.checked,8);
  assert.deepEqual(result.values.slice(1),[null,null]);
  assert.ok(Math.abs(result.values[0]-.6)<1e-10);
  assert.equal(learner.advise(ctx,rows.map(row=>({...row,y:row.base}))).held,true);
  assert.equal(learner.advise(ctx,rows.slice(0,1)).score.checked,0);
  assert.equal(learner.advise({...ctx,x:[8,0,0,0,0,0]},rows).values,undefined);
  const saved = learner.advise({...ctx,id:rows[1].id},rows);
  assert.equal(saved.saved,true);
  assert.deepEqual(saved.values, rows[1].y);
});

test("settings adapt to scan scale and demo and weak-signal records stay separate", async () => {
  const dental = {span:[100,100,100],pitch:[1,1,1],axes:[0,1,2],signs:[1,1,1]};
  function scan(scale,demo,found=true) {
    const data = Float32Array.from({length:1000},(_,i)=>scale*i);
    return learner.scan({dims:[10,10,10],data},dental,{found,bite:45},data,0,scale*1000,
      [570*scale,45,23],demo);
  }
  const original = await scan(1,true);
  const second = await scan(2,true);
  assert.notEqual(original.id,second.id);
  assert.equal(original.id,(await scan(1,true)).id);
  assert.notEqual(original.scope,(await scan(1,false)).scope);
  assert.notEqual(original.scope,(await scan(1,true,false)).scope);
  const row = original.row([620,49,20]);
  assert.deepEqual(Object.keys(row).sort(),["base","id","x","y"]);
  const rows = await store.save(original.scope,row);
  const suggestion = learner.advise(second,rows);
  assert.deepEqual(suggestion.values,[1240,49,20]);
  assert.equal((await store.save(original.scope,original.row([580,47,22]))).length,1);
  await store.clear(original.scope);
});

test("design learning separates arches, demo, single, static and motion groups", async () => {
  const raw = {xyz:Float32Array.from([0,0,0,54,2,1,-4,35,7])};
  const defaults = [4,1.6,.4];
  const paired = {raw,opposing:raw};
  const source = await learner.guard({raw},"upper",false,defaults,false);
  const groups = await Promise.all([
    learner.guard({raw},"upper",false,defaults,true),
    learner.guard({raw},"lower",false,defaults,false),
    learner.guard(paired,"upper",true,defaults,false),
    learner.guard(paired,"upper",false,defaults,false)
  ]);
  assert.equal(new Set([...groups,source].map(ctx=>ctx.scope)).size,5);
  const values = [5,2,.5];
  assert.deepEqual(source.decode(source.row(values).y),values);
});

test("distinct scans with blank edges do not share a fixed-stride fingerprint", async () => {
  const dental = {span:[100,100,100],pitch:[1,1,1],axes:[0,1,2],signs:[1,1,1]};
  const volume = {dims:[128,128,64],data:new Float32Array(128*128*64)};
  const make = () => learner.scan(volume,dental,{found:true,bite:45},[1,2,3,4],0,4,[2,45,23],true);
  const a = await make();
  for (let i=0; i<volume.data.length; i++) if (i%128>32 && i%128<96) volume.data[i] = 2;
  assert.notEqual(a.id,(await make()).id);
});
