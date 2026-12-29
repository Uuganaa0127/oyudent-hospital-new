"use strict";
const assert=require("node:assert/strict");
const CBCT=require("./core"),engine=require("./rust-engine");
const {dentalGeometry,dentalPath,segmentJaws}=require("./dental");
const volume=CBCT.demo(),dental=dentalGeometry(volume,[0,1,2],[1,1,1]);
const auto=dental.detect(1280),path=dentalPath(auto.points,.3);
const jawMask=segmentJaws(dental,path,auto.bite,555,23);
const mesh=engine.surface(volume,555,q=>jawMask.at(...dental.local(q)));
const element=()=>({style:{},children:[],append(...items){this.children.push(...items)},
  replaceChildren(){this.children=[]},setAttribute(){}});
const nodes={},$=id=>nodes[id]??=element();
$("bite").valueAsNumber=auto.bite;
$("threshold").valueAsNumber=555;
$("anatomy").open=true;
Object.assign(global,{volume,dental,jawMask,mesh,$,world:CBCT.world,
  ToothLab:require("./tooth"),panorama:{path:()=>path},drawScene(){},
  mpr:{cursor:()=>[10,10,10]},document:{createElement:element}});
require("./anatomy");
const layers=global.anatomyLayers;
console.log($("layerNote").textContent);
const rows=$("regions").children;
for(const arch of ["Upper","Lower"]){
  const crowns=rows.filter(r=>r.children[0].children[1].includes(arch+" crown"));
  assert(crowns.length>=2);
  crowns[0].children[1].onclick();
  const n=layers.surface().triangles.length;
  assert(n>0 && n<mesh.triangles.length);
  $("onlyCrowns").onclick();
  assert(layers.surface().triangles.length>n);
  $("allLayers").onclick();
  assert.equal(layers.surface(),null);
}
const trace=()=>$("traces").children[0].children;
trace()[1].onclick();
assert.match(trace()[0].children[1],/Left \(1\)/);
global.volume={...volume};layers.reset();
assert.match(trace()[0].children[1],/Left \(0\)/);
