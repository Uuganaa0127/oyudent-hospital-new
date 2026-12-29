"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const Surface=require("./surface"),Oral=require("./oral"),Shapes=require("./restoration-shapes");
globalThis.Surface=Surface;
require("./restoration-trainer");
const R=require("./restoration-studio"),STL=require("./restoration-export");
test("each bite direction round-trips through registration and STL export",()=>{
  const convert=([x,y,z])=>[-y+14,z-37,x+6],point=[1.75,-3.125,92.6];
  for(const axis of ["+X","-X","+Y","-Y","+Z","-Z"]){
    const frame=R.workingFrame(axis,convert);
    assert.deepEqual(STL.inverse(frame)(frame(point)),point,axis);
  }
});
const fixture=(v,path)=>Object.assign(new Blob([v]),{name:path.split("/").at(-1),webkitRelativePath:"Orders/2026/A/"+path});
const binary=mesh=>{
  const {vertices,triangles}=mesh,buf=new ArrayBuffer(84+triangles.length/3*50),view=new DataView(buf);
  view.setUint32(80,triangles.length/3,true);
  for(let i=0;i<triangles.length;i++){
    const start=84+Math.floor(i/3)*50+12+i%3*12;
    for(let j=0;j<3;j++)view.setFloat32(start+4*j,vertices[triangles[i]*3+j],true);
  }
  return buf;
};
const password="synthetic laboratory password";
const file=fixture(binary(Shapes.fixture()),"Lower.stl");
// Exercise the complete encrypted model reader using only generated geometry.
// Use four projected example surfaces that differ slightly in height.
async function trained(kind,demo=false){
  const stats=CrownML.create(),scan=Shapes.fixture();
  const {center:[cx,cy],size:[width,height]}=R.box(Shapes.generate(scan,{kind,thickness:kind==="veneer"?.6:1}).mesh);
  const input=CrownGeometry.prepareMesh(scan,{cx,cy,width,height},kind);
  const {top,bottom}=CrownML.predict(CrownPractice[kind],input);
  for(let i=0;i<4;i++)CrownML.add(stats,{...input,top:top.map(z=>z+.04*i),bottom});
  const metrics=CrownML.evaluate(CrownML.fit(stats),[{...input,top,bottom}]);
  const reports=[{lab:"C",train:4,held:1,duplicate:0,skipped:0,metrics}];
  return CrownUSB.seal({...CrownModel.header(kind),kind:"lab",stats,demo,reports},password);
}
test("chair runtime has no 3Shape folder, lab order importer, or batch training workflow",()=>{
  const src=fs.readFileSync(__dirname+"/restoration-studio.js","utf8");
  assert.doesNotMatch(src,/webkitdirectory|3Shape|rsFolder|rsOrder|rsScan|rsDepth|rsPrediction|CrownOrders/);
  assert.equal(typeof globalThis.CrownOrders,"undefined");
  assert.equal(typeof globalThis.CrownTrainer,"undefined");
  assert.match(src,/AI Veneer/);assert.match(src,/AI Bridge/);assert.match(src,/AI RPD/);
});
test("an imported STL uses the unlocked model in the actual mesh for each design",async()=>{
  const scan=Oral.read(await file.arrayBuffer(),"stl",true),incoming=scan.mesh.vertices.slice();
  const oriented=R.orient(scan,"+Z");
  for(const kind of R.kinds){
    const model=await trained(kind),lab=await R.unlock(kind,model,password);
    const options={kind,thickness:kind==="veneer"?.6:1};
    const result=R.generate(oriented,options,lab);
    assert.ok(result.ai.changed>5,kind);
    assert.equal(result.practice,false);assert.equal(result.trainingCases,4);
    assert.notDeepEqual(result.mesh.vertices,Shapes.generate(oriented,options).mesh.vertices);
    assert.throws(()=>R.generate(oriented,options,null),/Unlock/);
    assert.throws(()=>R.generate(oriented,options,{...lab,kind:"crown"}),/Unlock/);
    await assert.rejects(R.unlock(kind==="veneer"?"bridge":"veneer",model,password),/matching type/);
  }
  await assert.rejects(R.unlock("rpd",await trained("rpd",true),password),/non-practice/);
  await assert.rejects(R.unlock("rpd",await trained("rpd"),"wrong password"),/passphrase/);
  assert.deepEqual(incoming,scan.mesh.vertices);assert.throws(()=>R.orient(scan,"+Q"));
});
function studio(){
  const ids={},events={},downloads=[];
  class El{
    hasAttribute(){return true}
    getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight}}
    focus(){}
    setPointerCapture(id){this.captured=id}
    hasPointerCapture(id){return this.captured===id}
    constructor(){this.style={};this.dataset={};this.options=[];this.clientWidth=250;this.clientHeight=192;this.value="";this.files=[];this.attrs={}}
    set id(v){ids[v]=this}
    set innerHTML(s){for(const m of s.matchAll(/id="([^"]+)"/g))ids[m[1]]=new El()}
    setAttribute(k,v){this.attrs[k]=v}
    showModal(){this.open=true}
    close(){this.open=false;this.closeListener()}
    addEventListener(k,cb){if(k==="close")this.closeListener=cb}
    add(o){if(!this.options.length)this.value=o.value;this.options.push(o)}
    replaceChildren(){this.options=[];this.value=""}
    get selectedOptions(){return this.options.filter(o=>o.value===this.value)}
    getContext(){return {createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{
      this.drew=img.data.some(x=>x>0);
      this.pixels=img.data;
      // The overlay scan is cool gray. Count warm enamel and acrylic pixels
      // in front of it so a camera showing only the arch cannot pass.
      this.warmPixels=0;
      for(let i=0;i<img.data.length;i+=4)if(img.data[i]>img.data[i+1]+2)this.warmPixels++;
    },clearRect(){},beginPath(){},arc(){},fill(){},stroke(){},fillText(){}}}
  }
  const document={createElement:()=>new El(),body:{append(){}},querySelector:()=>null,
    getElementById:id=>ids[id]??=new El(),addEventListener:(name,cb)=>events[name]=cb};
  const ctx={document,requestAnimationFrame:callback=>callback(),RestorationEdits:require("./restoration-edits"),RestorationExport:{...STL,download(mesh,fn,kind){
    const bytes=STL.encode(mesh,fn);
    downloads.push({bytes,kind,facets:mesh.triangles.length/3});
  }},location:{hash:"#case",search:"?lang=mn"},URLSearchParams,Surface,Oral,RestorationShapes:Shapes,
    CrownModel,CrownML,CrownUSB,CrownPractice,CrownGeometry,RestorationDesign:require("./restoration-design"),arches:{},volume:{},oralReads:new Set(),alignment:false,dental:{},ToothLab:{frame:()=>({local:p=>[p[0]-100,p[1]+50,p[2]]})},ResizeObserver:class{observe(){}},
    Option:class{constructor(label,value){this.value=value;this.textContent=label}}};
  vm.runInNewContext(fs.readFileSync(__dirname+"/restoration-studio.js","utf8"),ctx);
  return {ids,events,ctx,downloads};
}
async function unlockUI(d,kind){
  d.rsModel.files=[await trained(kind)];d.rsModel.onchange();d.rsPass.value=password;
  await d.rsUnlock.onclick();assert.equal(d.rsPass.value,"");
}
test("chair auto-design starts from a single STL, switches types, locks and clears stale cases",async()=>{
  const {ids:d,events,downloads}=studio();
  d.veneerOpen.onclick();assert.ok(d.restorationStudio.open);
  assert.ok(d.rsExport.disabled);d.rsExport.onclick();assert.equal(downloads.length,0);
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
  await d.rsFile.onchange({target:{files:[file]}});
  assert.ok(d.rsMap.drew);assert.equal(d.rsDetails.textContent,"");
  for(const kind of R.kinds){
    if(kind!=="veneer")d[kind+"Open"].onclick();
    assert.equal(d.restorationStudio.dataset.kind,kind);
    assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
    await unlockUI(d,kind);
    assert.ok(!d.rsCreate.disabled,d.rsModelStatus.textContent);
    assert.equal(d.rsView.drew,true,d.rsReport.textContent);
    assert.match(d.rsDetails.textContent,/AI /);assert.match(d.rsReport.textContent,/%/);
    assert.ok(d.rsPick.hidden);
  }
  d.veneerOpen.onclick();assert.match(d.rsDetails.textContent,/AI нүүрэвч/);
  d.rsLock.onclick();assert.ok(d.rsExport.disabled);d.rsExport.onclick();assert.equal(downloads.length,0);
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
  events.studyreset();assert.equal(d.rsSource.textContent,"");assert.ok(d.rsCreate.disabled);
  let done;
  const reading=d.rsFile.onchange({target:{files:[{name:"stale.stl",size:100,arrayBuffer:()=>new Promise(r=>done=r)}]}});
  d.rsClose.onclick();done(await file.arrayBuffer());await reading;
  d.rpdOpen.onclick();assert.equal(d.rsSource.textContent,"");assert.equal(d.rsDetails.textContent,"");
});
test("synthetic models are confined to practice and never used on a patient import",async()=>{
  const {ids:d}=studio();
  d.veneerOpen.onclick();d.rsExample.onclick();
  for(const kind of R.kinds){
    d[kind+"Open"].onclick();
    assert.match(d.rsDetails.textContent,/AI /,d.rsReport.textContent);
    assert.match(d.rsModelStatus.textContent,/дадлага/);assert.ok(d.rsPick.hidden);
  }
  await d.rsFile.onchange({target:{files:[file]}});
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");assert.ok(!d.rsPick.hidden);
});
test("registered study coordinates generate without reopening a file, with stale unlock rejected",async()=>{
  const {ids:d,events,ctx}=studio();
  ctx.arches.lower={aligned:true,mesh:Shapes.fixture(),registration:p=>[p[0]+100,p[1]-50,p[2]]};
  d.bridgeOpen.onclick();assert.ok(d.rsMap.drew,d.rsReport.textContent);
  await unlockUI(d,"bridge");assert.match(d.rsDetails.textContent,/AI гүүр/,d.rsReport.textContent);
  events.studyreset();assert.equal(d.rsDetails.textContent,"");
  d.bridgeOpen.onclick();assert.ok(d.rsCreate.disabled);
  d.rsModel.files=[await trained("bridge")];d.rsModel.onchange();d.rsPass.value=password;
  const pending=d.rsUnlock.onclick();events.studyreset();await pending;
  d.bridgeOpen.onclick();assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
});

test("Design owns all four AI entries and Review only contains patient explanation and tracking",()=>{
  const html=fs.readFileSync(__dirname+"/index.html","utf8");
  const keys=name=>Array.from(html.split("<section><h2>"+name+"</h2>")[1].split("</section>")[0].matchAll(/data-studio-nav="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(keys("Design").sort(),["bridge","crown","rpd","splint","teeth","veneer"]);
  assert.deepEqual(keys("Review").sort(),["patient","tracking"]);
});
test("DenCT Design opens the correct registered arch and switches in place without supplying a file",
  {skip:!fs.existsSync(__dirname+"/paired-data.js")},async()=>{
  Object.assign(globalThis,{
    fflate:require("./vendor/fflate/umd/index.js"),PairedArch:require("./paired-arch"),
    CBCT:require("./core"),ToothAI:require("./tooth-ai"),AnatomyAI:require("./anatomy-ai"),
    dentalGeometry:require("./dental").dentalGeometry
  });
  require("./paired-data.js");
  const PairedCase=require("./paired-case");
  const {scan,upper,lower}=await PairedCase.prepare(OyudentExample,()=>true,()=>{});
  const {ids:d,ctx,events,downloads}=studio();
  ctx.location.hash="";ctx.location.search="";
  Object.assign(ctx,{PairedCase,volume:scan,arches:{upper,lower},ToothLab:require("./tooth"),
    dental:dentalGeometry(scan,[0,1,2],[1,1,1])});
  ctx.document.getElementById("bite").valueAsNumber=48.375;
  for(const [kind,side,units] of [["veneer","Upper",1],["bridge","Lower",4],["rpd","Lower",2],["veneer","Upper",1]]){
    d[kind+"Open"].onclick();
    assert.match(d.rsSource.textContent,/DenCT/);
    assert.equal(d["rs"+side].attrs["aria-pressed"],"true");
    assert.match(d.rsDetails.textContent,new RegExp(units+" нэгж"),d.rsReport.textContent);
    assert.match(d.rsModelStatus.textContent,/DenCT/);
    assert.equal(d.rsView.drew,true);
    assert.equal(d.rsOverlay.checked,true);
    assert.ok(d.rsView.warmPixels>200,kind+" design pixels visible on arch: "+d.rsView.warmPixels);
    assert.ok(d.rsExample.hidden);
    const first=d.rsRevision.textContent;
    d.rsCreate.onclick();
    assert.notEqual(first,d.rsRevision.textContent,kind+" reruns inference");
    assert.equal(d.rsOverlay.checked,false);
    assert.match(d.rsReport.textContent,/#2/);
    assert.equal(d.rsExport.disabled,false);
    d.rsExport.onclick();
    assert.equal(downloads.length,1,d.rsReport.textContent);
    const result=downloads.pop(),{bytes,facets}=result;
    assert.equal(result.kind,kind);
    assert.equal(new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(80,true),facets);
    assert.equal(bytes.length,84+50*facets);
    if(kind==="rpd"){
      assert.equal(d.rsClaspLabel.hidden,false);
      for(const reach of ["0.75","1.15"]){
        d.rsClasp.value=reach;d.rsClasp.onchange();
        d.rsExport.onclick();
        assert.equal(downloads.length,1,d.rsReport.textContent);
        assert.ok(!Buffer.from(downloads.pop().bytes).equals(bytes));
      }
    }
    assert.match(d.rsReport.textContent,/STL/);
    d.rsThickness.oninput();
    assert.ok(d.rsExport.disabled);d.rsExport.onclick();assert.equal(downloads.length,0);
  }
  d.bridgeOpen.onclick();
  d.rsUnits.value="3";d.rsAuto.onclick();
  assert.equal(d.rsUnits.value,"4");assert.match(d.rsDetails.textContent,/4 нэгж/);
  d.rsUpper.onclick();assert.ok(d.rsExport.disabled);
  assert.equal(d.rsDetails.textContent,"");assert.match(d.rsReport.textContent,/Доод/);
  d.rsLower.onclick();assert.match(d.rsDetails.textContent,/4 нэгж/);
  // A local STL, linked patient or lookalike educational record can never
  // inherit the installed pair's landmarks or practice coefficients.
  await d.rsFile.onchange({target:{files:[file]}});
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
  events.studyreset();assert.ok(d.rsExport.disabled);ctx.location.hash="#case";d.rsLower.onclick();
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
  ctx.location.hash="";ctx.volume={...scan};d.rsLower.onclick();
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
  ctx.volume=scan;ctx.arches.upper={...upper};d.rsLower.onclick();
  assert.ok(d.rsCreate.disabled);assert.equal(d.rsDetails.textContent,"");
});

test("rotation on either canvas, sculpting, undo and regeneration affect the visible and exported design",()=>{
  const {ids:d,downloads,events}=studio();
  const start=(x,y)=>({clientX:x,clientY:y,button:0,pointerId:3,isPrimary:true,preventDefault(){}});
  function drag(c){
    const before=c.pixels;
    c.onpointerdown(start(100,110));
    c.onpointermove(start(155,69));
    c.onpointerup(start(155,69));
    assert.notDeepEqual(c.pixels,before);
  }
  function exported(){
    d.rsExport.onclick();
    assert.equal(downloads.length,1,d.rsReport.textContent);
    return downloads.pop().bytes;
  }
  d.veneerOpen.onclick();d.rsExample.onclick();
  for(const kind of R.kinds){
    if(kind!=="veneer")d[kind+"Open"].onclick();
    const scan=d.rsMap.pixels,view=d.rsView.pixels,rev=d.rsRevision.textContent;
    drag(d.rsMap);d.rsMapReset.onclick();assert.deepEqual(d.rsMap.pixels,scan);
    drag(d.rsView);d.rsReset.onclick();assert.deepEqual(d.rsView.pixels,view);
    d.rsLeft.onclick();assert.notDeepEqual(d.rsView.pixels,view);
    d.rsView.onkeydown({key:"ArrowRight",preventDefault(){}});
    d.rsReset.onclick();assert.deepEqual(d.rsView.pixels,view);
    const original=exported();
    d.rsRaiseHeight.onclick();assert.equal(d.rsUndo.disabled,false);
    const raised=exported();assert.ok(!Buffer.from(raised).equals(original));
    d.rsUndo.onclick();assert.ok(Buffer.from(exported()).equals(original));
    d.rsRedo.onclick();assert.ok(Buffer.from(exported()).equals(raised));
    d.rsRestore.onclick();assert.ok(Buffer.from(exported()).equals(original));
    d.rsCreate.onclick();assert.notEqual(d.rsRevision.textContent,rev);
    assert.ok(Buffer.from(exported()).equals(original));
    assert.equal(d.rsUndo.disabled,true);
    d.rsTool.value="add";d.rsTool.onchange();
    const canvas=d.rsView;
    for(let j=0;j<canvas.pixels.length&&d.rsUndo.disabled;j+=4*13){
      if(canvas.pixels[j+3]===0)continue;
      const pointer=start(j/4%canvas.width,Math.floor(j/4/canvas.width));
      canvas.onpointerdown(pointer);canvas.onpointerup(pointer);
    }
    assert.equal(d.rsUndo.disabled,false,kind+" brush "+d.rsReport.textContent);
    assert.ok(!Buffer.from(exported()).equals(original));
  }
  events.studyreset();
  assert.ok(d.rsEdit.hidden&&d.rsExport.disabled);
});
