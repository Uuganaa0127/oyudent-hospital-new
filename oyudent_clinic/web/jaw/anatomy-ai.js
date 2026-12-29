"use strict";
// Label IDs are the consecutive Dataset119 ToothFairy2 classes, not FDI numbers.
const AnatomyAI=(()=>{
  const mn=typeof location!=="undefined" && new URLSearchParams(location.search).get("lang")==="mn";
  const text=(en,mo)=>mn?mo:en;
  const names=mn?["Дэвсгэр","Доод эрүү","Дээд эрүү","Доод эрүүний зүүн суваг","Доод эрүүний баруун суваг",
    "Зүүн гайморын хөндий","Баруун гайморын хөндий","Залгиур","Гүүрэлсэн шүдэлбэр","Бүрээс","Суулгац"]:
    ["Background","Mandible","Maxilla","Left inferior alveolar canal","Right inferior alveolar canal",
    "Left maxillary sinus","Right maxillary sinus","Pharynx","Bridge","Crown","Implant"];
  const groups=[
    [2,text("Jawbones","Эрүүний яс")],
    [4,text("Mandibular canals","Доод эрүүний сувгууд")],
    [7,text("Sinuses and airway","Дайвар хөндий ба амьсгалын зам")],
    [10,text("Restorations and implants","Шүдэлбэр ба суулгац")],
    [26,text("Upper teeth","Дээд шүд")],
    [42,text("Lower teeth","Доод шүд")],
  ];
  const groupOf=id=>groups.find(([end])=>id<=end)[1];
  const canal=id=>id===3 || id===4;
  const airway=id=>id>=5 && id<=7;
  const tooth=id=>id>10;
  const palette=["#d1d5db","#72d6c5","#bcabed","#ff495f","#ff9736","#5ca7ff","#25d3ef",
    "#e99ade","#bcbdbf","#ffe08e","#73a0d0"];
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  function material(id){
    const color=palette[id] || "#"+[0,2,4].map(k=>Math.round(167+82*Math.cos(id*2.4+k)).toString(16).padStart(2,"0")).join("");
    return {id,title:names[id] || text("Tooth ","Шүд ")+ToothAI.fdi(id-10)+" ?",color,rgb:rgb(color),
      alpha:id<=2?.27:id>=5 && id<=7?.22:1,visible:true};
  }
  function extract(data,id,scan,grid){
    const {lo,hi}=data.boxes[id],dims=lo.map((v,k)=>hi[k]-v+3);
    const [nx,ny]=data.shape,[w,h]=dims;
    const mask=new Uint8Array(w*h*dims[2]);
    for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++){
      let src=(z*ny+y)*nx+lo[0],dst=((z-lo[2]+1)*h+y-lo[1]+1)*w+1;
      for(let x=lo[0];x<=hi[0];x++)mask[dst++]=Number(data.bytes[src++]===id);
    }
    const start=lo.map((v,k)=>data.start[k]+(v-1)*data.step[k]);
    const origin=CBCT.world(scan,grid.voxel(...start));
    const basis=grid.axes.map((axis,k)=>scan.basis[axis].map(v=>v*grid.signs[k]*data.step[k]/grid.pitch[k]));
    return Surface.extract({data:mask,dims,origin,basis},.5,null,id===3||id===4?640:260);
  }
  async function assemble(data,scan,grid,live,progress){
    const parts=[];
    let coords=0,indices=0;
    for(let id=1;id<=42;id++){
      if(!data.boxes[id].count)continue;
      if(!live())return;
      const title=material(id).title;
      progress(text("Building "+title+" ...",title+" · гадаргууг үүсгэж байна ..."));
      await new Promise(resolve=>setTimeout(resolve,0));
      const part=extract(data,id,scan,grid);
      if(!part.triangles.length)continue;
      const s=material(id);
      s.start=indices;s.vertex=coords/3;
      indices+=part.triangles.length;
      coords+=part.vertices.length;
      if(coords>18000000 || indices>36000000)throw Error(text("Surface too large. Try a smaller synthetic volume.",
        "Гадаргуу хэт том байна. Бага хэмжээтэй хиймэл дүрс ашиглана уу."));
      parts.push({s,part});
    }
    if(!parts.length)throw Error(text("No surfaces in the model output.","Загварын үр дүнд гадаргуу олдсонгүй."));
    const vertices=new Float32Array(coords),normals=new Float32Array(coords);
    const moving=new Uint8Array(coords/3),triangles=new Uint32Array(indices);
    let base=0;
    for(const {part,s} of parts){
      vertices.set(part.vertices,base*3);
      normals.set(part.normals,base*3);
      const jaw=s.id===1||s.id===3||s.id===4||s.id>=27?1:
        [2,5,6].includes(s.id)||s.id>=11?2:0;
      moving.fill(jaw,base,base+part.vertices.length/3);
      for(let i=0;i<part.triangles.length;i++)triangles[s.start+i]=part.triangles[i]+base;
      base+=part.vertices.length/3;
    }
    const extent={origin:CBCT.world(scan,grid.voxel(...data.start)),dims:data.shape,
      basis:grid.axes.map((axis,k)=>scan.basis[axis].map(v=>v*grid.signs[k]*data.step[k]/grid.pitch[k]))};
    const assembled={vertices,normals,moving,triangles,extent,sections:parts.map(p=>p.s),projected:new Float32Array(base*4)};
    globalThis.MaskReview?.register(assembled,data,scan,grid);
    return assembled;
  }
  function raster(model,frame,depth,project,poses,light,cut,isolate){
    const {width,height,data}=frame;
    const tmp={width,height,data:new Uint8ClampedArray(data.length)};
    const z=new Float32Array(depth.length);
    const order=model.sections.map((s,i)=>({s,i})).filter(({s})=>s.visible && s.alpha>0);
    order.sort((a,b)=>Number(b.s.alpha===1)-Number(a.s.alpha===1) || b.s.id-a.s.id);
    for(const {s,i} of order){
      const next=model.sections[i+1],v=s.vertex,end=next?.vertex??model.moving.length;
      const color=s.rgb.map(c=>255*c);
      const part={vertices:model.vertices.subarray(v*3,end*3),normals:model.normals.subarray(v*3,end*3),
        projected:model.projected.subarray(v*4,end*4),moving:model.moving.subarray(v,end),
        triangles:model.triangles.subarray(s.start,next?.start).map(index=>index-v),colors:[color,color,color]};
      z.fill(Infinity);
      Surface.raster(part,tmp,z,project,poses,light,cut,isolate);
      for(let j=0;j<depth.length;j++){
        if(z[j]>=depth[j])continue;
        depth[j]=z[j];
        const p=j*4,back=data[p+3]/255*(1-s.alpha),alpha=s.alpha+back;
        for(let k=p;k<p+3;k++)data[k]=(tmp.data[k]*s.alpha+data[k]*back)/alpha;
        data[p+3]=alpha*255;
      }
    }
  }
  if(typeof document==="undefined")return {extract,assemble,material,raster};
  const run=$("predictAnatomy"),msg=$("predictionStatus"),list=$("predictionList");
  const enabled=!!document.querySelector('meta[name="anatomy-ai"]');
  let model,epoch=0,busy=false,rows=[];
  function preset(id,label,hint,action){
    const button=document.createElement("button");
    button.type="button";button.id=id;button.textContent=label;button.title=hint;
    button.onclick=action;
    $("canalPredictions").parentElement?.append(button);
    return button;
  }
  // Focus presets temporarily change opacity. Keep manual styles separate so
  // switching back to All or Solo restores the user's chosen opacity.
  function show(test,focus){
    if(!model)return;
    for(const {s,box,style,refresh} of rows){
      const target=test(s.id);
      let alpha=target && focus?1:style.alpha;
      const lower=focus==="canals" && (s.id===1 || s.id>=27);
      const upper=focus==="airway" && (s.id===2 || (s.id>=11 && s.id<=26));
      if(lower || upper)alpha=tooth(s.id)?.28:.16;
      box.checked=s.visible=target || lower || upper;
      s.alpha=alpha;
      refresh();
    }
    $("isolate").checked=false;
    $("usePredictions").checked=$("showCBCT").checked=true;
    drawScene();
  }
  const canals=preset("canalFocus",text("Canal focus","Сувгийг тодруулах"),
    text("Show estimated canals with translucent mandible and lower teeth.",
      "Сувгийн таамаглалыг хагас тунгалаг доод эрүү, шүдтэй хамт харуулна."),()=>show(canal,"canals"));
  const sinuses=preset("airwayPredictions",text("Sinuses and airway","Хөндий ба амьсгалын зам"),
    text("Show estimated sinuses and pharynx with translucent maxilla and upper teeth.",
      "Дайвар хөндий, залгиурыг хагас тунгалаг дээд эрүү, шүдтэй хамт харуулна."),()=>show(airway,"airway"));
  preset("resetPredictions",text("Reset layers","Давхаргыг сэргээх"),
    text("Show all layers with their original colors and opacity.",
      "Бүх давхаргын өнгө, тунгалаг байдлыг анхны тохиргоонд сэргээнэ."),()=>{
      for(const row of rows){
        const {s,color,style}=row,initial=material(s.id);
        color.value=s.color=initial.color;s.rgb=initial.rgb;style.alpha=initial.alpha;
      }
      show(()=>true);
    });
  $("showPredictions").onclick=()=>show(()=>true);
  $("teethPredictions").onclick=()=>show(tooth);
  $("canalPredictions").onclick=()=>show(canal);
  function summary(){
    const ids=new Set(rows.map(({s})=>s.id)),teeth=rows.filter(({s})=>tooth(s.id)).length;
    const missing=[1,2,3,4,5,6,7].filter(id=>!ids.has(id)).map(id=>names[id]);
    if(!teeth)missing.push(text("Teeth","Шүд"));
    const total=text("AI estimates · "+teeth+" tooth labels, "+(rows.length-teeth)+" other layers.",
      "AI таамаглал · Шүдний тэмдэглэгээ "+teeth+", бусад давхарга "+(rows.length-teeth)+".");
    const gap=missing.length?text(" No estimate in this crop for "," Энэ хэсэгт дараах бүтцийг ялгаагүй. ")+missing.join(", ")+".":"";
    return total+gap+text(" Check each estimate. A missing label does not establish absence.",
      " Таамаглал бүрийг нягтална уу. Тэмдэглэгээ дутуу байх нь тухайн бүтэц байхгүй гэсэн үг биш.");
  }
  function controls(){
    list.replaceChildren();rows=[];
    let previous;
    for(const s of model.sections){
      const row=document.createElement("div"),group=groupOf(s.id);
      row.className="anatomyRow";
      row.innerHTML=(group===previous?"":'<h3 style="grid-column:1/-1"></h3>')+
        '<label><input type="checkbox" checked> </label><input type="color"><button type="button"></button><input type="range" min="0" max="100"><output></output>';
      if(group!==previous)row.querySelector("h3").textContent=group;
      previous=group;
      const [box,color,opacity]=row.querySelectorAll("input");
      const style={alpha:s.alpha},solo=row.querySelector("button");
      row.querySelector("label").append(s.title);
      box.setAttribute("aria-label",s.title+text(" estimate"," · таамаглал"));
      box.onchange=()=>{s.visible=box.checked;drawScene()};
      color.setAttribute("aria-label",s.title+text(" color"," · өнгө"));color.value=s.color;
      color.oninput=()=>{s.color=color.value;s.rgb=rgb(s.color);drawScene()};
      opacity.setAttribute("aria-label",s.title+text(" opacity"," · тодрол"));
      function refresh(){
        opacity.value=Math.round(s.alpha*100);
        row.querySelector("output").textContent=opacity.value+"%";
        opacity.setAttribute("aria-valuetext",opacity.value+"%");
      }
      refresh();
      opacity.oninput=()=>{s.alpha=style.alpha=opacity.valueAsNumber/100;refresh();drawScene()};
      solo.textContent=text("Solo","Дан");
      solo.setAttribute("aria-label",text("Isolate "+s.title,s.title+" · дангаар харуулах"));
      solo.onclick=()=>show(id=>id===s.id);
      rows.push({s,box,color,style,refresh});
      list.append(row);
    }
    canals.disabled=$("canalPredictions").disabled=!rows.some(({s})=>canal(s.id));
    sinuses.disabled=!rows.some(({s})=>airway(s.id));
    $("teethPredictions").disabled=!rows.some(({s})=>tooth(s.id));
  }
  function reset(){
    globalThis.MaskReview?.reset();
    epoch++;model=null;rows=[];busy=false;list.replaceChildren();
    $("predictionTools").hidden=true;
    $("usePredictions").checked=false;
    run.textContent=text("Run AI","AI ажиллуулах");run.disabled=!enabled || !volume;
    msg.textContent=enabled?(volume?text("Local model ready.","Дотоод загвар бэлэн."):
      text("Import a synthetic CBCT to estimate layers.","Хиймэл CBCT дүрс оруулж давхаргуудыг ялгана уу.")):
      text("Open Start Offline AI.cmd with the anatomy weights for AI layers.",
        "AI давхарга ашиглахын тулд анатомийн загварыг суулгаад Start Offline AI.cmd файлыг нээнэ үү.");
  }
  function display(next){
    model=next;controls();
    globalThis.MaskReview?.mount(model);
    $("predictionTools").hidden=false;
    $("usePredictions").checked=true;
    $("showCBCT").checked=true;
    msg.textContent=summary();
    drawScene();
  }
  async function predict(){
    if(busy){ToothAI.reset();reset();drawScene();msg.textContent=text("Stopped.","Зогсоолоо.");return}
    if(!enabled || !volume)return;
    const request=++epoch,scan=volume,grid=dental;
    const live=()=>request===epoch && scan===volume && grid===dental;
    const report=text=>{if(live())msg.textContent=text};
    busy=true;run.textContent=text("Stop AI","AI зогсоох");
    report(text("Preparing local volume ...","Дүрсийг энэ төхөөрөмж дээр бэлтгэж байна ..."));
    try{
      const result=await ToothAI.infer(scan,grid,panorama.path(),$("bite").valueAsNumber,report,"anatomy",
        $("wideAnatomy").checked===true);
      if(!live())return;
      const next=await assemble(result,scan,grid,live,report);
      if(!live())return;
      display(next);
    }catch(e){report(text("AI unavailable. ","AI ашиглах боломжгүй. ")+e.message)}
    finally{if(request===epoch){busy=false;run.textContent=text("Run AI","AI ажиллуулах")}}
  }
  run.onclick=predict;
  $("usePredictions").onchange=drawScene;
  $("autoPrediction").disabled=!enabled;
  $("wideAnatomy").disabled=!enabled;
  reset();
  return {reset,raster,predict,assemble,material,model:()=>model,
    showExample(scan,next){
      if(scan!==volume || !scan.educational || busy)return;
      next.example=true;
      display(next);
    },imported(demo){
    reset();
    if(!demo && enabled && $("autoPrediction").checked){
      $("anatomy").open=true;
      return predict();
    }
  },surface:()=>$("usePredictions").checked?model:null};
})();
if(typeof module!=="undefined")module.exports=AnatomyAI;
else globalThis.AnatomyAI=AnatomyAI;
