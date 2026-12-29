"use strict";
// The installed file contains only the public DenCT pair and locally generated
// estimates. Decode and build a complete study before touching the active one.
const PairedCase=(()=>{
  const fail=()=>{throw Error("Invalid DenCT example.")};
  // Track the actual decoded objects, including replacements after a fit
  // switch. A label or an educational flag alone cannot identify this pair.
  const sources=new WeakMap(),crownVotes=new WeakMap();
  function installed(scan,arches){
    const data=sources.get(scan);
    return !!data && data===globalThis.OyudentExample &&
      sources.get(arches.upper)===data.upper && sources.get(arches.lower)===data.lower;
  }
  function inflate(encoded,size){
    if(typeof encoded!=="string" || encoded.length>size*2)fail();
    let bytes;
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
    else{
      const str=atob(encoded);
      bytes=new Uint8Array(str.length);
      for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i);
    }
    if(bytes.length<18 || new DataView(bytes.buffer).getUint32(bytes.length-4,true)!==size)fail();
    const result=fflate.gunzipSync(bytes,{out:new Uint8Array(size)});
    if(result.length!==size)fail();
    return result;
  }
  // Specific to the five hash-pinned DenCT files. Independent rigid ICP fits
  // against the estimated crown surfaces, in column-major order. Never apply
  // these transforms to user data, and never infer a bite from the pair.
  const fitted={
    upper:[0.9995895,-0.0170386,0.0230333,0,0.0151951,0.9968389,0.0779795,0,-0.0242893,-0.0775975,0.9966888,0,-5.3659725,-8.1532625,31.8929077,1],
    lower:[0.9990987,0.0284802,0.0314726,0,-0.0321469,0.9918966,0.1229154,0,-0.0277172,-0.1238162,0.9919178,0,-3.1986097,-13.2722873,24.334568,1]
  };
  function decodeArch(data,key,supplied=false){
    const {transform,ply}=data[key],upper=key==="upper";
    const arch=PairedArch.decode(inflate(ply,upper?1515212:1449897).buffer,supplied?transform:fitted[key],key);
    sources.set(arch,data[key]);
    // The displayed registration may change. Keep the correspondence
    // measured in the refined fit tied to the original PLY vertex order.
    arch.crownVotes=crownVotes.get(data[key]);
    // The four attachment sites are on the adjacent crowns in the pinned
    // lower PLY's native XY plane (mm). Never apply them to another study.
    if(!upper && data===globalThis.OyudentExample)arch.guardSpans=[
      [[-11.65,-6.16],[-20.65,10.84]],
      [[23.35,-9.16],[34.35,14.84]]
    ];
    arch.supplied=supplied;
    // Keep separate, stable world and scan-space buffers. The viewer uses
    // world space, while CaseLayers and CAD start with the source geometry.
    const positions=new Float32Array(arch.points.length*3);
    arch.aligned.forEach((point,i)=>positions.set(point,3*i));
    const color=upper?[148,199,255]:[255,153,125];
    arch.overlay=Surface.fromTriangles(positions,arch.mesh.triangles,color);
    arch.overlay.moving.fill(upper?2:1);
    arch.overlay.colors=[color,color,color];
    return arch;
  }
  async function prepare(data,live,progress){
    const {dims,origin,spacing}=data;
    if(JSON.stringify(dims)!=="[274,274,217]" || JSON.stringify(spacing)!=="[0.3,0.3,0.45]" ||
        JSON.stringify(origin)!=="[-41.1,-41.1,-19.393396]")fail();
    if(!live())return;
    const raw=inflate(data.volume,274*274*217*2);
    const scan={dims,origin,educational:true,photo:"MONOCHROME2",
      data:Float32Array.from(new Int16Array(raw.buffer)),
      basis:spacing.map((s,i)=>spacing.map((_,j)=>i===j?s:0))};
    const upper=decodeArch(data,"upper"),lower=decodeArch(data,"lower");
    const spec={dims,start:[0,0,0],step:spacing};
    const labels=ToothAI.labels(spec,[274,274,325],inflate(data.labels,274*274*325),null,42);
    const grid=dentalGeometry(scan,[0,1,2],[1,1,1]);
    const model=await AnatomyAI.assemble(labels,scan,grid,live,progress);
    if(live()){
      for(const [key,arch] of Object.entries({upper,lower})){
        arch.crownVotes=Uint8Array.from(arch.aligned,([x,y,z])=>
          labels.at(x-origin[0],y-origin[1],z-origin[2]));
        crownVotes.set(data[key],arch.crownVotes);
      }
      sources.set(scan,data);
      return {scan,upper,lower,model};
    }
  }
  return {prepare,decodeArch,installed};
})();
if(typeof module!=="undefined")module.exports=PairedCase;
else (()=>{
  // A linked record must never load, fetch or fall back to a teaching case.
  if(location.hash==="#case" || location.hash==="#camera" || $("demo").disabled)return;
  const params=new URLSearchParams(location.search);
  const mn=params.get("lang")==="mn";
  const t=(en,mo)=>mn?mo:en;
  const wait=$("exampleLoading"),button=$("pairedDemo"),bar=$("exampleBar");
  button.textContent=t("DenCT example","DenCT жишээ");
  let token=0;
  function cancel(){
    token++;
    if(wait.open)wait.close();
  }
  function skip(){
    cancel();
    if(!volume)$("demo").click();
  }
  $("skipExample").textContent=t("Cancel","Цуцлах");
  $("skipExample").onclick=skip;
  wait.oncancel=e=>{e.preventDefault();skip()};
  document.addEventListener("importstart",cancel);
  document.addEventListener("studyreset",cancel);
  window.addEventListener("pagehide",cancel);
  $("exampleType").textContent=t("De-identified example","Таних мэдээлэлгүй жишээ");
  $("exampleName").textContent=t("CBCT + both oral scans","CBCT ба хоёр эрүүний амны скан");

  $("exampleLayers").textContent=t("Explore layers","Давхаргууд");
  $("exampleLayers").onclick=()=>openLayerStudio();
  $("exampleFit").options[0].textContent=t("Refined fit","Сайжруулсан");
  $("exampleFit").options[1].textContent=t("Original fit","Эх байрлал");
  $("exampleContoursLabel").textContent=t("Scan outlines","Сканы хүрээ");
  $("exampleContours").onchange=drawSlice;
  function showArches(pair,supplied){
    for(const key of ["upper","lower"]){
      arches[key]=pair[key];
      arches[key].label="DenCT · "+$("exampleFit").selectedOptions[0].textContent;
      refreshArch(key);
    }
    $("exampleHint").textContent=supplied?
      t("Original alignment has a visible offset. Teaching only.",
        "Эх байрлалд сканууд зөрүүтэй байна. Зөвхөн сургалтад."):
      t("Teaching only. Approximate AI fit. Tooth and canal labels may be incomplete.",
        "Зөвхөн сургалтад. AI тааруулалт ойролцоо. Шүд, сувгийн тэмдэглэгээ дутуу байж болно.");
    drawScene();drawSlice();
  }
  $("exampleFit").onchange=()=>{
    if(!volume?.educational)return;
    const supplied=$("exampleFit").value==="supplied";
    const get=key=>PairedCase.decodeArch(globalThis.OyudentExample,key,supplied);
    showArches({upper:get("upper"),lower:get("lower")},supplied);
  };
  function updateView(){
    $("exampleRaw").textContent=$("usePredictions").checked?t("Raw CBCT","Эх CBCT"):t("AI layers","AI давхарга");
  }
  $("usePredictions").addEventListener("change",updateView);
  $("exampleRaw").onclick=()=>{
    $("usePredictions").checked=!$("usePredictions").checked;
    $("showCBCT").checked=true;
    updateView();drawScene();
  };
  function read(){
    if(globalThis.OyudentExample)return Promise.resolve(globalThis.OyudentExample);
    return new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src="paired-data.js";
      tag.onload=()=>{tag.remove();resolve(globalThis.OyudentExample)};
      tag.onerror=()=>{tag.remove();reject(Error("Example unavailable."))};
      document.head.append(tag);
    });
  }
  async function start(event){
    if(location.hash==="#case" || $("demo").disabled || wait.open)return;
    // An explicit request from a personal study opens a separate clean viewer.
    // Never pass the current URL, record identifiers or scan data to that tab.
    if(volume && volume!==globalThis.jawDemoVolume && !volume.educational){
      if(event)window.open(mn?"index.html?lang=mn":"index.html","_blank","noopener,noreferrer");
      return;
    }
    discardImport();
    const ticket=++token;
    const live=()=>ticket===token && wait.open && location.hash!=="#case";
    let present=false,committing=false;
    $("exampleProgress").textContent=t("Opening CBCT and both arches…","CBCT болон амны скануудыг нээж байна…");
    bar.removeAttribute("value");
    wait.showModal();
    try{
      const data=await read();
      if(!live())return;
      // Keep the installed case available if preparation is cancelled.
      $("demo").hidden=true;
      button.hidden=false;
      present=true;
      let count=0;
      const item=await PairedCase.prepare(data,live,message=>{
        $("exampleProgress").textContent=message;bar.value=++count;
      });
      if(!live() || !item)return;
      committing=true;
      // Keep the loading dialog active through studyreset so Flutter's
      // pending tool selection survives the switch to this example.
      load(item.scan,false);
      if(wait.open)cancel();
      $("exampleFit").selectedIndex=0;
      $("exampleContours").checked=true;
      showArches(item,false);
      AnatomyAI.showExample(item.scan,item.model);
      const teeth=item.model.sections.filter(s=>s.id>10).length;
      const others=item.model.sections.length-teeth;
      $("exampleDetails").textContent=t(teeth+" tooth labels · "+others+" other AI estimates",
        "AI таамаглал · "+teeth+" шүд, "+others+" бусад бүтэц");
      $("oralStatus").textContent=t("Teaching pair. Open your own CBCT first to add other scans.",
        "Сургалтын хос скан. Өөр амны скан оруулахын тулд эхлээд өөрийн CBCT-г нээнэ үү.");
      $("anatomy").open=false;
      updateView();expand(null);openTab("display");
      document.querySelector("aside").scrollTop=0;
    }catch(error){
      if(!live() && !committing)return;
      if(committing){cancel();$("demo").click();}else skip();
      if(present)status(t("The paired example could not load. Check the local sample files.",
        "Хос сканы жишээ нээгдсэнгүй. Файлуудаа шалгана уу."),true);
      return;
    }
    // A failed shortcut must never replace the successfully loaded study.
    const tool=params.get("tool"),side=params.get("arch");
    if(!event && window.parent===window && ["veneer","bridge","rpd","crown"].includes(tool)){
      JawNav.open(tool);
      return;
    }
    if(!event && window.parent===window && (tool==="splint" || tool==="teeth")){
      try{
        if(!JawNav.open(tool))throw Error();
        if(side==="lower" || side==="upper")
          document.querySelector('#studio [data-arch="'+side+'"]:not([aria-pressed="true"])')?.click();
      }catch{
        status(tool==="teeth"?t("Open Tooth studio from the menu.","Цэснээс Шүдний студи нээнэ үү."):
          t("Open Auto splint from the menu.","Цэснээс Автомат сплинт нээнэ үү."),true);
      }
    }
  }
  button.onclick=start;
  start();
})();
