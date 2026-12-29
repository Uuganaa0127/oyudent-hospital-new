"use strict";
const assert=require("node:assert/strict");
Object.assign(globalThis,{Surface:require("./surface"),fflate:require("./vendor/fflate/umd/index.js"),
  ToothAI:require("./tooth-ai"),AnatomyAI:require("./anatomy-ai")});
const A=require("./head-atlas"),G=require("./layer-geometry");
require("./head-data");require("./head-teeth");

const head=A.unpack(OyudentHeadData);
assert.equal(head.sections.length,165);
const bounds=G.bounds(head);
head.sections.forEach((s,i)=>{
  A.describe(s,"atlas");
  assert(s.title && A.labels[s.group] && s.rgb.every(Number.isFinite));
  if(s.side==="L")assert(bounds[i].anchor[0]>0);
  if(s.side==="R")assert(bounds[i].anchor[0]<0);
});
assert.equal(head.sections.filter(s=>s.fdi).length,32);
A.preset(head,"dental");
assert.equal(head.sections.filter(s=>s.visible && s.key==="inferior-alveolar-nerve").length,2);
assert(!head.sections.some(s=>s.group==="vessels" && s.visible));
A.preset(head,"blood");
assert(head.sections.some(s=>s.group==="veins" && s.visible));
assert(!head.sections.some(s=>s.group==="nerves" && s.visible));

for(const tooth of head.sections.filter(s=>s.fdi)){
  const part=A.unpack(OyudentToothData,tooth.fdi);
  for(const s of part.sections){
    A.describe(s,"tooth");
    assert(s.name.endsWith("-"+tooth.fdi));
    assert.equal(s.source,"schematic");
    assert(["outer","pulp","ligament"].includes(s.group));
  }
  assert(part.sections.some(s=>s.key.startsWith("canal-")));
  assert(part.sections.some(s=>s.key==="enamel"));
}
assert.throws(()=>A.unpack(OyudentToothData,99));
for(let i=1;i<=42;i++){
  const s={name:"ai-"+i};
  A.describe(s,"case");
  assert(s.title && A.labels[s.group]);
  if(i>10)assert.equal(s.fdi,ToothAI.fdi(i-10));
  if(i===3||i===4)assert.equal(s.group,"canals");
  assert(!["nerves","cranial","vessels"].includes(s.group));
}
console.log("Atlas geometry, laterality, 32 internal models and 42 case classes passed.");
