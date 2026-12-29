"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const Margin=require("./margin"),PairedCase=require("./paired-case"),ToothLab=require("./tooth");
require("./restoration-trainer");
const Export=require("./restoration-export");
const source=fs.readFileSync(require.resolve("./margin"),"utf8");

function screen(pair,hash="",search=""){
  const ids={},events={},downloads=[];
  class Control{
    constructor(){
      this.clientWidth=280;this.clientHeight=240;this.classList={toggle(){}};
      this.options=[];this.style={};
    }
    set id(x){ids[x]=this}
    set innerHTML(str){for(const match of str.matchAll(/id="([^"]+)"/g))ids[match[1]]=new Control()}
    get valueAsNumber(){return Number(this.value)}
    add(option){this.options.push(option)}
    replaceChildren(){this.options=[]}
    setAttribute(){}
    addEventListener(key,fn){this[key+"Handler"]=fn}
    setPointerCapture(id){this.pointer=id}
    hasPointerCapture(id){return this.pointer===id}
    releasePointerCapture(){delete this.pointer}
    close(){this.open=false;this.closeHandler()}
    showModal(){this.open=true}
    getContext(){
      return {beginPath(){},arc(){},lineTo(){},closePath(){},fill(){},stroke(){},fillText(){},
        createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),
        clearRect:()=>{this.drawn=false},putImageData:img=>{
          this.drawn=img.data.some(v=>v>0);
          this.pixels=Buffer.from(img.data);
        }};
    }
  }
  const $=id=>ids[id]??=new Control();
  $("bite").value=48.375;
  const context={
    $,location:{hash,search},URLSearchParams,document:{createElement:()=>new Control(),
      body:{append(){}},addEventListener:(event,fn)=>events[event]=fn,getElementById:$},
    Option:class{constructor(label,value){Object.assign(this,{label,value})}},
    ResizeObserver:class{observe(){}},PairedCase,ToothLab,Surface,ToothAI,CrownPractice,CrownGeometry,CrownML,
    MarginModel:require("./margin-model"),volume:pair.scan,arches:pair,Oral:require("./oral"),
    RestorationExport:{inverse:Export.inverse,download(mesh,convert,kind){
      downloads.push({kind,bytes:Export.encode(mesh,convert),toNative:convert,mesh});
    }},
    dental:dentalGeometry(pair.scan,[0,1,2],[1,1,1]),oralReads:new Set(),alignment:false,
  };
  vm.runInNewContext(source,context);
  return {ids,events,downloads,context};
}

test("DenCT copy requires matched AI oral correspondences",()=>{
  assert.throws(()=>Margin.copySites({educational:true},Margin.fixture(),true),/correspondences/);
  assert.throws(()=>Margin.copySites({crownVotes:[11]},Margin.fixture(),true),/correspondences/);
});

function practice(){
  Object.assign(globalThis,{Surface:require("./surface"),ToothAI:require("./tooth-ai"),CBCT:require("./core"),
    dentalGeometry:require("./dental").dentalGeometry});
  const ui=screen({scan:{dims:[274,274,217],origin:[0,0,0],basis:[[.3,0,0],[0,.3,0],[0,0,.45]]}});
  ui.ids.marginOpen.onclick();
  return ui;
}

test("crown orbit captures, batches, releases and works without pointer capture or a wheel",()=>{
  const {ids:d,context}=practice();
  const view=d.marginPreview,original=view.pixels;
  const queue=[];
  context.requestAnimationFrame=fn=>queue.push(fn);
  const paint=()=>{assert.equal(queue.length,1);queue.shift()();return view.pixels};
  const p={button:0,pointerId:7,clientX:142,clientY:99,preventDefault(){},stopPropagation(){}};
  view.onpointerdown(p);assert.ok(view.hasPointerCapture(7));
  view.onpointermove({...p,clientX:165});
  view.onpointermove({...p,clientX:236,clientY:63});
  assert.ok(!paint().equals(original));
  view.onpointerup(p);assert.ok(!view.hasPointerCapture(7));
  view.onpointermove({...p,clientX:75});assert.equal(queue.length,0);
  view.onkeydown({...p,key:"0"});assert.ok(paint().equals(original));
  view.onwheel({...p,deltaY:-160,deltaMode:0});assert.ok(!paint().equals(original));
  d.marginReset.onclick();assert.ok(paint().equals(original));
  d.marginTop.onclick();const top=paint();
  d.marginInside.onclick();assert.ok(!paint().equals(top));
  d.marginRight.onclick();const turned=paint();
  d.marginLeft.onclick();assert.ok(!paint().equals(turned));
  view.setPointerCapture=()=>{throw Error("embedded view")};
  view.onpointerdown(p);view.onpointermove({...p,clientX:52});paint();
  view.onpointerleave(p);view.onpointermove({...p,clientX:200});assert.equal(queue.length,0);
  view.onkeydown({...p,key:"Home"});assert.ok(paint().equals(original));
});

test("AI crown regenerates from source, groups slider changes and exports only the current edits",()=>{
  const {ids:d,downloads,context}=practice();
  const api=context.CrownML;
  let predictions=0;
  context.CrownML={...api,predict(...args){predictions++;return api.predict(...args)}};
  const generate=()=>{
    d.marginGenerate.onclick();
    assert.match(d.marginReport.textContent,/Generated AI crown #\d+ · 22848 triangles/);
    d.marginExport.onclick();return downloads.pop();
  };
  const initial=generate();assert.equal(predictions,1);
  d.marginWidth.value="107";d.marginWidth.oninput();
  d.marginWidth.value="111";d.marginWidth.oninput();d.marginWidth.onchange();
  assert.equal(predictions,1);
  const edited=generate();assert.equal(predictions,2);
  assert.ok(initial.mesh.vertices.some((x,k)=>Math.abs(x-edited.mesh.vertices[k])>.1));
  const interior=Margin.N*48*3;
  assert.deepEqual(initial.mesh.vertices.slice(0,interior),edited.mesh.vertices.slice(0,interior));
  d.marginUndo.onclick();assert.ok(d.marginUndo.disabled);assert.equal(d.marginWidth.value,"100");
  assert.ok(Buffer.from(generate().bytes).equals(initial.bytes));
  d.marginAngle.value="50";d.marginAngle.onchange();
  d.marginForm.value="canine";d.marginForm.onchange();
  d.marginRelief.value="125";d.marginRelief.onchange();
  const next=generate();assert.ok(!Buffer.from(next.bytes).equals(initial.bytes));
  d.marginRestore.onclick();assert.ok(Buffer.from(generate().bytes).equals(initial.bytes));
  d.marginUndo.onclick();assert.ok(Buffer.from(generate().bytes).equals(next.bytes));
  d.marginWidth.value="200";d.marginWidth.oninput();
  assert.ok(d.marginExport.disabled);d.marginExport.onclick();assert.equal(downloads.length,0);
  d.marginUndo.onclick();assert.ok(!d.marginExport.disabled);
});

test("AI Crown generates from both DenCT arches without inventing a preparation margin",{
  skip:!fs.existsSync(__dirname+"/paired-data.js")
},async()=>{
  Object.assign(globalThis,{
    fflate:require("./vendor/fflate/umd/index.js"),Surface:require("./surface"),
    PairedArch:require("./paired-arch"),CBCT:require("./core"),ToothAI:require("./tooth-ai"),
    AnatomyAI:require("./anatomy-ai"),dentalGeometry:require("./dental").dentalGeometry
  });
  require("./paired-data");
  const pair=await PairedCase.prepare(OyudentExample,()=>true,()=>{});
  const frame=ToothLab.frame(pair.scan,dentalGeometry(pair.scan,[0,1,2],[1,1,1]),48.375);
  for(const key of ["upper","lower"]){
    const scan=pair[key],upper=key==="upper",before=scan.mesh.vertices.slice();
    const {mesh}=Margin.surface(scan,p=>{
      const [x,y,z]=frame.local(scan.registration(p));
      return upper?[x,-y,-z]:[x,y,z];
    });
    const sites=Margin.copySites(scan,mesh,upper);
    assert.ok(sites.length>=10);
    assert.equal(sites[0].fdi,upper?16:44);
    for(const site of sites){
      const proposal=Margin.anatomicalCopy(mesh,site,CrownPractice.crown);
      assert.ok(proposal.copy&&proposal.supported>=24);
      const generated=Margin.copyMesh(proposal,1);
      const {vertices}=generated;
      const inverse=Export.inverse(p=>{
        const [x,y,z]=frame.local(scan.registration(p));
        return upper?[x,-y,-z]:[x,y,z];
      });
      const encoded=Export.encode(generated,([x,y,z])=>inverse([x+site.center[0],y+site.center[1],z]));
      assert.equal(encoded.byteLength,84+50*generated.triangles.length/3);
      const z=vertices.filter((_,k)=>k%3===2);
      assert.ok(Math.max(...z)-Math.min(...z)>5,"full crown wall and relief cavity");
      const noModel=Margin.copyMesh({...proposal,offset:proposal.offset.map(()=>0)},1);
      assert.ok(vertices.every(Number.isFinite));
      assert.ok(vertices.some((v,i)=>Math.abs(v-noModel.vertices[i])>.01),"Learned relief reaches the surface");
      proposal.ring.forEach((p,i)=>p.forEach((v,k)=>assert.ok(Math.abs(vertices[3*i+k]-v)<1e-5)));
    }
    assert.deepEqual(scan.mesh.vertices,before);
  }
  const {ids:d,events,downloads,context}=screen(pair);
  d.marginOpen.onclick();
  assert.match(d.marginReport.textContent,/FDI 16 .*anatomical copy.*no verified/);
  assert.ok(d.marginPreview.drawn && d.marginScan.drawn && d.marginCheck.hidden && d.marginExample.hidden);
  d.marginExport.onclick();
  assert.equal(downloads.length,1,d.marginReport.textContent);
  assert.equal(downloads[0].kind,"crown");
  const projected=Margin.surface(pair.upper,p=>{
    const [x,y,z]=frame.local(pair.upper.registration(p));
    return [x,-y,-z];
  });
  const site=Margin.copySites(pair.upper,projected.mesh,true)[0];
  const xyz=frame.local(pair.upper.registration(downloads[0].toNative([0,0,site.peak])));
  assert.ok(Math.abs(xyz[0]-site.center[0])<1e-6 && Math.abs(xyz[1]+site.center[1])<1e-6 && Math.abs(xyz[2]+site.peak)<1e-6);
  assert.ok(!d.marginAnatomy.hidden&&!d.marginGenerate.disabled);
  assert.equal(d.marginForm.value,"molar");
  d.marginForm.value="five";d.marginForm.onchange();
  d.marginAngle.value="-25";d.marginAngle.oninput();d.marginAngle.onchange();
  d.marginRelief.value="145";d.marginRelief.oninput();
  d.marginWidth.value="112";d.marginWidth.oninput();
  d.marginGenerate.onclick();assert.match(d.marginReport.textContent,/Generated AI crown #1 · FDI 16/);
  d.marginExport.onclick();
  const edited=downloads.pop();
  assert.ok(!Buffer.from(edited.bytes).equals(downloads[0].bytes));
  assert.deepEqual(edited.mesh.vertices.slice(0,Margin.N*48*3),downloads[0].mesh.vertices.slice(0,Margin.N*48*3));
  d.marginRestore.onclick();d.marginExport.onclick();assert.ok(Buffer.from(downloads.pop().bytes).equals(downloads[0].bytes));
  d.marginTooth.value="26";d.marginTooth.onchange();assert.match(d.marginReport.textContent,/FDI 26/);
  assert.ok(d.marginUndo.disabled);assert.equal(d.marginAngle.value,"0");
  d.marginZoom.onclick();assert.ok(d.marginScan.drawn);
  d.marginLower.onclick();assert.match(d.marginReport.textContent,/FDI 44/);
  d.marginHeight.value="1.4";d.marginHeight.oninput();assert.ok(d.marginPreview.drawn);
  d.marginExport.onclick();
  assert.equal(downloads.length,2,d.marginReport.textContent);
  d.marginPick.onclick();assert.ok(!d.marginPreview.drawn&&!d.marginCheck.hidden&&d.marginExport.disabled);
  d.marginCopy.onclick();assert.match(d.marginReport.textContent,/FDI 44/);
  context.RestorationStudio={unlock:async kind=>{
    assert.equal(kind,"crown");
    return {kind,weights:{...CrownPractice.crown,count:106}};
  }};
  d.marginWeights.files=[{}];d.marginPass.value="temporary test value";
  await d.marginUnlock.onclick();
  assert.equal(d.marginPass.value,"");assert.match(d.marginModelInfo.textContent,/106/);
  assert.ok(d.marginPreview.drawn && !d.marginExport.disabled);
  d.marginLock.onclick();assert.doesNotMatch(d.marginModelInfo.textContent,/106/);
  events.studyreset();assert.ok(!d.marginPreview.drawn&&d.marginCopyTools.hidden);
  d.marginExport.onclick();assert.equal(downloads.length,2);assert.ok(d.marginExport.disabled);
  const lower=screen(pair,"","?arch=lower&lang=mn").ids;
  lower.marginOpen.onclick();assert.match(lower.marginReport.textContent,/FDI 44 .*анатомийн хуулбар/);
  // The same objects are still ineligible on a linked patient route.
  const blocked=screen(pair,"#case").ids;
  blocked.marginOpen.onclick();blocked.marginUpper.onclick();
  assert.ok(!blocked.marginPreview.drawn&&blocked.marginCopyTools.hidden&&blocked.marginExample.hidden);
  const replaced=screen({...pair,lower:{...pair.lower}}).ids;
  replaced.marginOpen.onclick();replaced.marginUpper.onclick();
  assert.ok(!replaced.marginPreview.drawn&&replaced.marginCopyTools.hidden);
});

test("prepared STL export restores original XY position and reversed axes after a manual pick",async()=>{
  Object.assign(globalThis,{Surface:require("./surface"),ToothAI:require("./tooth-ai"),CBCT:require("./core"),
    dentalGeometry:require("./dental").dentalGeometry});
  const scan={dims:[274,274,217],origin:[0,0,0],basis:[[.3,0,0],[0,.3,0],[0,0,.45]]};
  const {ids:d,downloads}=screen({scan});
  d.marginOpen.onclick();
  assert.ok(!d.marginExport.disabled,d.marginReport.textContent);
  const fixture=Margin.fixture();
  const bytes=new ArrayBuffer(84+50*fixture.triangles.length/3),dv=new DataView(bytes);
  dv.setUint32(80,fixture.triangles.length/3,true);
  for(let i=0;i<fixture.triangles.length;i++){
    const index=fixture.triangles[i]*3;
    const [x,y,z]=fixture.vertices.slice(index,index+3);
    const offset=84+Math.floor(i/3)*50+12+i%3*12;
    for(const [k,v] of [x+32,-y+14,-z+3].entries())dv.setFloat32(offset+4*k,v,true);
  }
  const file={name:"test.stl",size:bytes.byteLength,arrayBuffer:async()=>bytes};
  await d.marginFile.onchange({target:{files:[file]}});
  assert.ok(d.marginExport.disabled);
  d.marginFlip.onclick();
  d.marginGenerate.onclick();
  assert.ok(!d.marginExport.disabled&&d.marginPreview.drawn,d.marginReport.textContent);
  d.marginPick.onclick();assert.ok(d.marginExport.disabled);
  d.marginScan.getBoundingClientRect=()=>({left:0,top:0,width:280,height:240});
  d.marginScan.onpointerdown({button:0,isPrimary:true,clientX:140,clientY:120});
  assert.ok(!d.marginExport.disabled,d.marginReport.textContent);
  d.marginForm.value="premolar";d.marginForm.onchange();d.marginGenerate.onclick();
  assert.match(d.marginReport.textContent,/AI margin · geometric crown #1/);
  d.marginExport.onclick();
  assert.equal(downloads.length,1,d.marginReport.textContent);
  const [x,y,z]=downloads[0].toNative([0,0,1]);
  assert.ok(Math.abs(x-32)<.2&&Math.abs(y-14)<.2&&Math.abs(z+1)<1e-6);
  d.marginClose.onclick();d.marginExport.onclick();assert.equal(downloads.length,1);
});
