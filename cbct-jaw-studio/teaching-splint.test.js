"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const Surface=require("./surface"),GuardDraft=require("./guard");
const {dentalGeometry,dentalPath}=require("./dental");
const read=file=>fs.readFileSync(__dirname+"/"+file,"utf8");
const installed=fs.existsSync(__dirname+"/paired-data.js");

test("disconnected previews and unrecognized lower arches cannot use the test download",()=>{
  const raw={xyz:[0,0,0, 6,0,0, 6,5,0, 0,5,0, 20,0,0, 26,0,0, 26,5,0, 20,5,0],
    faces:[0,1,2,0,2,3,4,5,6,4,6,7]};
  const preview=GuardDraft.create({...raw,educational:true},1,4,1.6,.4);
  assert.equal(preview.pieces,2);
  assert.throws(()=>GuardDraft.stl(preview),/cannot be exported/);
  assert.throws(()=>GuardDraft.upperExampleStl(preview),/connected upper/);
  const island={...raw,faces:raw.faces.slice(0,6),educational:true,nativeCenter:[2,4,1]};
  const lower=GuardDraft.create(island,-1,4,1.6,.4);
  assert.equal(lower.pieces,1);
  assert.throws(()=>GuardDraft.upperExampleStl(lower),/connected upper/);
  assert.throws(()=>GuardDraft.exampleStl(lower,"lower"),/connected lower/);
  assert.throws(()=>GuardDraft.upperExampleStl({...lower,pieces:1}),/connected upper/);
  assert.throws(()=>GuardDraft.create(raw,1,4,1.6,.4),/separate pieces/);
  const teaching={educational:true};
  assert.throws(()=>require("./splint").registered({upper:teaching,lower:teaching}),/independent fits/);
});

// Keep the real input defaults, studio handlers, registration, mesh generator
// and software rasterizer. Only the browser elements and side effects are fake.
function studio(volume,arches){
  const dental=dentalGeometry(volume,[0,1,2],[1,1,1]);
  // DenCT has its own initial MPR window in app.js. Match panorama.js's path.
  const detected=dental.detect(-950+(1550+950)*.75);
  const path=dentalPath(detected.points,Math.max(.16,Math.min(...dental.pitch.slice(0,2))*.7));
  const nodes=new Map(),buttons={},html=read("index.html");
  const calls={serialize:0,picker:0,learn:0},urls=new Map(),events={};
  let serial=0;
  let frame,draft,projectGuard;
  function element(id){
    return {
      id,textContent:"",value:"",checked:false,hidden:false,style:{setProperty(){}},options:[{}],
      get valueAsNumber(){return Number(this.value)},
      set valueAsNumber(n){this.value=String(n)},
      classList:{add(){},remove(){},toggle(){}},addEventListener(){},replaceChildren(){},
      querySelectorAll(q){return q==="[data-arch]"?Object.values(buttons):[]},
      setAttribute(k,v){this[k]=String(v)},getAttribute(k){return this[k]},
      hasAttribute(k){return k in this},removeAttribute(k){delete this[k]},
      showModal(){this.open=true},close(){this.open=false},
      clientWidth:320,clientHeight:320,setPointerCapture(){},
      getContext(){
        return {
          clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){},
          createImageData:(width,height)=>({id,width,height,data:new Uint8ClampedArray(width*height*4)}),
          putImageData:image=>{this.painted=image.data.some((v,i)=>i%4===3 && v>0)}
        };
      }
    };
  }
  const $=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id)};
  for(const [tag] of html.matchAll(/<input\b[^>]*>/g)){
    const id=tag.match(/\bid="([^"]+)"/)?.[1];
    if(!id)continue;
    const field=$(id);
    field.value=field.defaultValue=tag.match(/\bvalue="([^"]+)"/)?.[1]??"";
    field.checked=/\bchecked\b/.test(tag);
  }
  for(const [,arch] of html.matchAll(/<button data-arch="([^"]+)"/g))
    buttons[arch]={...element(arch),dataset:{arch}};
  const sources=html.match(/<select id="guardSource"[^>]*>([\s\S]*?)<\/select>/)[1];
  $("guardSource").options=Array.from(sources.matchAll(/<option value="([^"]+)"([^>]*)>/g),
    ([,value,attrs])=>({value,selected:attrs.includes("selected")}));
  $("guardSource").value=$("guardSource").options.find(o=>o.selected).value;
  const shared=$("guardSource").options.find(o=>o.value==="registered");
  $("guardSource").querySelector=q=>q==='option[value="registered"]'?shared:null;
  $("bite").valueAsNumber=detected.bite;
  const ctx=vm.createContext({
    $,volume,arches,dental,panorama:{path:()=>path},selectedJaw:1,maskVersion:1,
    alignment:null,oralReads:new Set(),PairedCase:require("./paired-case"),
    document:{createElement:element,addEventListener(name,fn){events[name]=fn},documentElement:{lang:"en"}},
    window:{showSaveFilePicker(){calls.picker++}},location:{search:"",protocol:"file:"},
    URLSearchParams,Blob,URL:{
      createObjectURL(blob){const id="blob:demo-"+(++serial);urls.set(id,blob);return id},
      revokeObjectURL(id){assert(urls.delete(id))}
    },
    clearInterval,setTimeout,clearTimeout,fields:()=>[],stopVideo(){},ResizeObserver:class{observe(){}},
    requestAnimationFrame(fn){frame=fn;return 1},cancelAnimationFrame(){frame=null},
    createRootReview:()=>({reset(){},summary(){}}),
    createLearningPanel:()=>({refresh(){},set(factory){if(factory)calls.learn++}}),
    ToothAI:require("./tooth-ai"),ToothLab:require("./tooth"),RootLab:require("./roots"),
    SplintLab:require("./splint"),BiteLab:require("./bite"),
    GuardDraft:{...GuardDraft,stl(){calls.serialize++;throw Error("Unexpected teaching export")}},
    Surface:{...Surface,raster(model,image,...args){
      if(image.id==="scanB"){draft=model;projectGuard=args[1];}
      return Surface.raster(model,image,...args);
    }}
  });
  for(const script of ["bite-panel.js","studio.js"])vm.runInContext(read(script),ctx,{filename:script});
  function trim(a,b){
    frame();
    const canvas=$("scanB");
    function pointer(point){
      const [u,v]=projectGuard([...point,0]);
      return {pointerId:1,button:0,offsetX:u*canvas.clientWidth/canvas.width,offsetY:v*canvas.clientHeight/canvas.height};
    }
    canvas.onpointerdown(pointer(a));canvas.onpointermove(pointer(b));canvas.onpointerup(pointer(b));
  }
  async function preview(arch,report,blocked=false){
    assert.equal($("guardSource").value,"single",$("shellReport").textContent);
    assert.equal(shared.disabled,true,"Independent registrations cannot establish a shared bite");
    assert.equal(buttons[arch]["aria-pressed"],"true");
    assert.match($("shellReport").textContent,report);
    draft=null;$("scanA").painted=$("scanB").painted=false;
    frame();
    assert($("scanA").painted && $("scanB").painted,"Both the source and draft must be visible");
    assert(draft?.triangles.length>0 && draft.educational===true);
    if(blocked){
      assert(draft.pieces>1);
      assert.throws(()=>GuardDraft.exampleStl(draft,arch),/connected/);
    }else{
      assert.equal(draft.pieces,1);
      assert(GuardDraft.check(draft)>0);
      assert.throws(()=>GuardDraft.exampleStl(draft,arch==="upper"?"lower":"upper"),/connected/);
      if(arch==="lower"){
        assert.equal(draft.connectors,2);
        assert.match($("shellReport").textContent,draft.cutCount?/Estimated coverage/:/connectors/);
        if(!draft.cutCount)assert.equal(draft.coverage.percent,100);
        assert.equal(draft.vertices.length/3-draft.triangles.length/6,2,"No tunnels in the closed shell");
      }else assert.equal(draft.connectors,undefined);
    }
    assert.equal(draft.file,undefined);
    assert.equal($("exportShell").disabled,true);
    await $("exportShell").onclick();
    assert.deepEqual(calls,{serialize:0,picker:0,learn:0});
    const link=$("downloadShell");
    let stopped=false;
    link.onclick({preventDefault(){stopped=true}});
    assert.equal(stopped,blocked);
    assert.equal(urls.size,blocked?0:1);
    if(blocked){
      assert.equal(link.hidden,true);
      assert.equal(link.href,undefined);
      return;
    }
    assert(!link.hidden);
    assert.equal(link.download,arch==="lower"?"DenCT-lower-night-guard-v2"+(draft.cutCount?"-trimmed":"")+"-TEST-NOT-FOR-WEAR.stl":
      "DenCT-upper-night-guard-TEST-NOT-FOR-WEAR.stl");
    const blob=urls.get(link.href);
    assert.equal(blob.type,"model/stl");
    const bytes=await blob.arrayBuffer(),view=new DataView(bytes);
    const header=new TextDecoder().decode(bytes.slice(0,80));
    assert(header.includes(arch.toUpperCase()+" NIGHT GUARD"));
    assert.match(header,/TEST DRAFT.*NOT FOR WEAR.*mm/);
    if(arch==="lower")assert.match(header,/2 CONNECTORS/);
    const faces=view.getUint32(80,true);
    assert.equal(faces*3,draft.triangles.length);
    assert.equal(bytes.byteLength,84+faces*50);
    // Each arch stays in its native coordinates regardless of CBCT registration.
    const {raw}=require("./splint").teachingArch(arches[arch],arch);
    const delta=arches[arch].mesh.vertices.slice(0,3).map((v,k)=>v-raw.xyz[k]);
    let error=0;
    for(let f=0;f<faces;f++)for(let k=0;k<9;k++){
      const i=draft.triangles[f*3+Math.floor(k/3)]*3+k%3;
      error=Math.max(error,Math.abs(view.getFloat32(96+50*f+4*k,true)-draft.vertices[i]-delta[k%3]));
    }
    assert(error<.00001,"STL must match every preview facet in "+arch+" oral coordinates");
    return Buffer.from(bytes);
  }
  return {$,buttons,preview,urls,events,trim};
}

test("DenCT defaults and edited downloads match each arch and clear on changes",{skip:!installed},async()=>{
  Object.assign(globalThis,{Surface,CBCT:require("./core"),ToothAI:require("./tooth-ai"),
    AnatomyAI:require("./anatomy-ai"),PairedArch:require("./paired-arch"),dentalGeometry,
    fflate:require("./vendor/fflate/umd/index.js")});
  require("./paired-data.js");
  const {scan,upper,lower}=await require("./paired-case").prepare(OyudentExample,()=>true,()=>{});
  const source={upper,lower},pair=require("./paired-case");
  assert(pair.installed(scan,source));
  assert(!pair.installed({...scan},source));
  assert(!pair.installed(scan,{upper:{...upper},lower}));
  const {$,buttons,preview,urls,events,trim}=studio(scan,source);
  $("splintOpen").onclick();
  const original=await preview("upper",/Preview ready/i);
  assert($("shellFull").checked);
  assert.equal($("shellDetail").valueAsNumber,100);
  const upperUrl=$("downloadShell").href;
  buttons.lower.onclick();
  assert(!urls.has(upperUrl));
  const originalLower=await preview("lower",/Preview ready/i);
  assert(!original.equals(originalLower));
  const lowerUrl=$("downloadShell").href;
  $("onArch").checked=true;
  $("onArch").onchange();
  assert(!$("overlayLevel").hidden);
  $("guardOpacity").valueAsNumber=45;
  $("guardOpacity").oninput();
  assert.equal($("opacityText").textContent,"45%");
  assert((await preview("lower",/Preview ready/i)).equals(originalLower));
  assert.equal($("downloadShell").href,lowerUrl);
  $("onArch").checked=false;
  $("onArch").onchange();
  assert($("overlayLevel").hidden);
  // The high folds behind both terminal teeth must not seed extra lobes.
  // Reimport the actual STL, checking the posterior bounds in its oral frame.
  const loaded=require("./oral").read(originalLower.buffer.slice(originalLower.byteOffset,
    originalLower.byteOffset+originalLower.byteLength),"stl",true);
  assert(!loaded.reduced && GuardDraft.check(loaded.mesh)>0);
  const ends=[-Infinity,-Infinity],v=loaded.mesh.vertices;
  const originZ=require("./splint").teachingArch(lower,"lower").raw.nativeCenter[2];
  let peak=-Infinity;
  for(let i=0;i<v.length;i+=3){
    const side=v[i]<lower.center[0]?0:1;
    ends[side]=Math.max(ends[side],v[i+1]-lower.center[1]);
    peak=Math.max(peak,v[i+2]-originZ);
  }
  // Applying a whole triangle's relief to the high corner used to
  // create a 10.44 mm posterior spike in the centred DenCT frame.
  assert(peak>4 && peak<4.5,"Unexpected lower occlusal peak "+peak);
  assert(ends[0]>20 && ends[0]<24 && ends[1]>14 && ends[1]<18,"Unexpected molar extent "+ends);
  // Use the actual projected screen position. Test a real cut, a rejected
  // disconnect, a switch to the other arch and a byte-exact undo.
  $("cutToggle").onclick();
  trim([28,18],[27,16]);
  assert(!urls.has(lowerUrl));
  const trimmed=await preview("lower",/Edge cuts 1/);
  assert(!trimmed.equals(originalLower));
  const trimmedUrl=$("downloadShell").href;
  trim([-40,0],[0,0]);
  assert.match($("studioMessage").textContent,/Cut not applied/);
  assert.equal($("downloadShell").href,trimmedUrl);
  buttons.upper.onclick();
  assert((await preview("upper",/Preview ready/i)).equals(original));
  buttons.lower.onclick();
  assert((await preview("lower",/Edge cuts 1/)).equals(trimmed));
  $("cutToggle").onclick();
  $("undoCut").onclick();
  assert((await preview("lower",/Preview ready/i)).equals(originalLower));
  $("cutToggle").onclick();
  $("shellFull").checked=false;
  $("shellFull").onchange();
  await preview("lower",/separate/i,true);
  $("defaultGuard").onclick();
  assert((await preview("lower",/Preview ready/i)).equals(originalLower));
  $("shellDetail").valueAsNumber=0;
  $("shellDetail").onchange();
  assert(!(await preview("lower",/Preview ready/i)).equals(originalLower));
  $("shellDetail").valueAsNumber=100;
  for(const [id,value] of [["shellTrim",7.6],["shellWall",2.8],["shellGap",.4]]){
    $(id).valueAsNumber=value;
    $(id).oninput();
  }
  $("shellGap").onchange();
  assert(!(await preview("lower",/Preview ready/i)).equals(originalLower));
  buttons.upper.onclick();
  const edited=await preview("upper",/Preview ready/i);
  assert(!edited.equals(original));
  $("shellDetail").oninput();
  assert.equal(urls.size,0);
  $("defaultGuard").onclick();
  assert((await preview("upper",/Preview ready/i)).equals(original));
  $("studio").close();
  let stopped=false;
  $("downloadShell").onclick({preventDefault(){stopped=true}});
  assert(stopped);
  $("studio").onclose();
  assert.equal(urls.size,0);
  source.upper=pair.decodeArch(OyudentExample,"upper",true);
  source.lower=pair.decodeArch(OyudentExample,"lower",true);
  $("splintOpen").onclick();
  assert((await preview("upper",/Preview ready/i)).equals(original));
  buttons.lower.onclick();
  assert((await preview("lower",/Preview ready/i)).equals(originalLower));
  events.studyreset();
  assert.equal(urls.size,0);
});

test("exported default lower DenCT guard clears the full oral mesh",{skip:!installed},()=>{
  const {components,vertical,distance3D}=require("./check-lower-fit.cjs").audit();
  assert.equal(components,1);
  assert(vertical.covered>0 && vertical.min>0);
  assert.equal(distance3D.intersectingPairs,0);
  assert.equal(distance3D.guardFacetsBelow04mm,0);
  assert(distance3D.minimum>=.4 && distance3D.minimum<.5);
});
