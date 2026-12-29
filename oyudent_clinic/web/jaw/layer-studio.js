"use strict";
(() => {
  const mn=document.documentElement.lang==="mn" || new URLSearchParams(location.search).get("lang")==="mn";
  const t=(en,mo)=>mn?mo:en;
  const el=id=>document.getElementById(id), atlas=HeadAtlas;
  const dlg=document.createElement("dialog");
  dlg.id="layerStudio";
  dlg.setAttribute("aria-labelledby","lsTitle");
  dlg.innerHTML=`
    <div class="lsTop">
      <div class="lsIdentity"><strong id="lsTitle">${t("3D anatomy","3D анатоми")}</strong>
        <span id="lsKind"></span></div>
      <div class="lsPair">
        <button id="lsStudy">${t("Scan layers","Сканы давхарга")}</button>
        <button id="lsRef">${t("Reference atlas","Атлас")}</button>
      </div>
      <button id="lsClose" autofocus>${t("Back to CBCT","CBCT руу буцах")} &nbsp;×</button>
    </div>
    <div class="lsStage">
      <div class="lsView">
        <div id="lsViews"></div>
        <div id="lsViewport">
          <canvas id="lsCanvas" tabindex="0" aria-label="${t("3D anatomy. Drag or use arrows to rotate. Select a structure to inspect it.","3D анатоми. Хулганаар чирэх эсвэл сумаар эргүүлнэ. Бүтэц сонгож үзнэ үү.")}"></canvas>
          <div id="lsStamp"></div>
          <div id="lsMessage" role="status"></div>
          <div class="lsZoom"><button id="lsMinus" aria-label="Zoom out">−</button>
          <button id="lsFit">${t("Fit","Багтаах")}</button><button id="lsPlus" aria-label="Zoom in">+</button></div>
        </div>
        <div id="lsPlanes">
          <label>${t("Section","Зүсэлт")} <select id="lsPlane">
            <option value="view">${t("View","Харагдац")}</option>
            <option value="front">${t("Coronal","Нүүрэн")}</option>
            <option value="side">${t("Sagittal","Сумын")}</option>
            <option value="axial">${t("Axial","Хөндлөн")}</option>
          </select></label>
          <input id="lsSlice" type="range" min="0" max="99" value="0" aria-label="${t("Cut depth","Зүсэлтийн гүн")}">
          <output id="lsPercent"></output>
          <button id="lsClear">${t("Clear","Цэвэрлэх")}</button>
          <label><input type="checkbox" id="lsLabels" checked>${t("Labels","Нэр")}</label>
        </div>
      </div>
      <div class="lsInspector">
        <div class="lsFixed">
          <div id="lsTools"></div>
          <div id="lsNote" role="status"></div>
          <div id="lsTMJ" hidden>
            <strong>${t("TMJ · experimental regions","Эрүүний үе · туршилтын бүс")}</strong>
            <div id="lsTMJInfo" role="status"></div>
            <div id="lsSideTools"></div>
            <div class="lsButtons">
              <label>${t("Radius","Радиус")} <select id="lsRadius">
                <option>6 mm</option><option>9 mm</option><option selected>12 mm</option><option>15 mm</option>
              </select></label>
              <button id="lsSuggest">${t("Suggest again","Дахин хайх")}</button>
            </div>
            <small>${t("Verify sides in CBCT. Surface patches only. No disc, joint center or measured motion.","Талыг CBCT дээр шалгана уу. Зөвхөн гадаргуугийн хэсэг. Жийргэвч, үений төв, хөдөлгөөн тодорхойлохгүй.")}</small>
          </div>
          <div id="lsSelected"></div>
          <input id="lsSearch" type="search" placeholder="${t("Search anatomy or FDI number","Бүтэц эсвэл шүдний дугаар")}" aria-label="${t("Search layers","Давхарга хайх")}">
        </div>
        <div id="lsTree"></div>
        <div class="lsFoot"><button id="lsReset">${t("Reset layers","Сэргээх")}</button>
          <span id="lsCount"></span><button id="lsCredit">${t("Sources","Эх сурвалж")}</button></div>
      </div>
    </div>
    <div id="lsSources" hidden><strong>3D educational reference · CC BY-SA 4.0</strong>
      <p>BodyParts3D, © The Database Center for Life Science licensed under CC Attribution-Share Alike 2.1 Japan.
      Z-Anatomy © Lluís Vinent and contributors. Adapted from Dental Scope by Yoosseph and contributors.</p>
      <p>${t("Fitted and schematic geometry including nerves, tooth interiors and sinuses. Simplified and recolored for teaching. This model is independent of your scan.","Мэдрэл, шүдний дотоод бүтэц, хөндий нь сургалтын зориулалттай загвар. Сканаас тусдаа үзүүлнэ.")}</p>
      <a href="HEAD-ATLAS.md" download>${t("Credits & licenses","Эх сурвалж, лиценз")}</a>
      <button id="lsDismiss">${t("Close","Хаах")}</button>
    </div>`;
  document.body.append(dlg);
  const canvas=el("lsCanvas"),ctx=canvas.getContext("2d"),tree=el("lsTree");
  const target=el("lsSelected"), search=el("lsSearch");
  const controls=el("lsTools"), views=el("lsViews"), slice=el("lsSlice");
  const note=el("lsNote"), message=el("lsMessage");
  const showMsg=text=>{message.hidden=!text;message.textContent=text};
  const button=(parent,title,fn,tip)=>{
    const b=document.createElement("button");
    b.type="button";b.textContent=title;b.onclick=fn;
    if(tip){b.title=tip;b.setAttribute("aria-label",tip);}
    parent.append(b);return b;
  };
  const press=(b,v)=>b.setAttribute("aria-pressed",String(v));
  const create=(type,parent,cls,text)=>{
    const n=document.createElement(type);n.className=cls;
    if(text)n.textContent=text;parent.append(n);return n;
  };
  const assets=new Map();
  function resource(teeth){
    const id=teeth?"OyudentToothData":"OyudentHeadData";
    if(!assets.has(id))assets.set(id,new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src=teeth?"head-teeth.js":"head-data.js";
      tag.onload=()=>globalThis[id]?resolve(globalThis[id]):tag.onerror();
      tag.onerror=()=>{assets.delete(id);tag.remove();reject(Error("Missing atlas resource."))};
      document.head.append(tag);
    }));
    return assets.get(id);
  }

  let model,mode,number,waiting,selected=-1,activeView,raw=false,epoch=0;
  let yaw,pitch,zoom,origin,size,drag,raf,lastRender,groups=new Map(),observer;
  let defaultDemo=false,studyModel,review,markSide;
  const reviews=new WeakMap();
  const names={
    head:t("Head","Толгой"),dental:t("Nerves","Мэдрэл"),blood:t("Vessels","Судас"),
    muscle:t("Muscles & TMJ","Булчин, үе"),airway:t("Sinuses","Хөндий"),teeth:t("Teeth","Шүд"),
    study:t("Overview","Ерөнхий"),channel:t("Canals","Суваг"),scans:t("Oral scans","Амны скан"),
    tmj:t("TMJ regions","Эрүүний үе"),
    whole:t("Outer surface","Гадна тал"),through:t("Inside","Дотор тал"),roots:t("Pulp & canals","Зөөлц, суваг")
  };
  const originLabels={
    source:t("Atlas mesh","Атлас"),derived:t("Derived atlas mesh","Атласын загвар"),atlas:t("Fitted atlas path","Атласын зам"),
    schematic:t("Schematic reference","Схемчилсэн загвар"),ai:t("AI estimate · verify","AI таамаг · шалгана уу"),
    cbct:t("Threshold surface","Босгоор ялгасан гадаргуу"),oral:t("Aligned oral scan","Тааруулсан амны скан"),
    points:t("Aligned sample points","Тааруулсан цэгүүд"),
    proposal:t("Experimental estimate · verify","Туршилтын таамаг · шалгана уу"),
    manualROI:t("Manually marked surface","Гараар тэмдэглэсэн гадаргуу")
  };
  function describe(surface){
    const boxes=LayerGeometry.bounds(surface);
    surface.sections.forEach((s,i)=>{s.box=boxes[i];atlas.describe(s,mode,mn)});
    return surface;
  }
  const sideNames={left:t("Patient left","Зүүн"),right:t("Patient right","Баруун")};
  const tmjHints={
    absent:t("Separate the lower jaw first. Use Movement or load mandibular AI layers.","Эхлээд Хөдөлгөөн цэсээр доод эрүүг ялгах эсвэл AI давхаргыг ачаална уу."),
    manual:t("Raw surface. Mark a side only if the condyle is visible.","Эх гадаргуу. Үений толгой харагдсан тохиолдолд тэмдэглэнэ үү."),
    partial:t("Limited coverage. No automatic regions. Mark only visible anatomy.","Хамрах хүрээ дутуу. Автомат бүс үүсгэсэнгүй. Зөвхөн харагдах бүтцийг тэмдэглэнэ үү."),
    weak:t("Uncertain landmarks. No automatic regions. Inspect the scan first.","Бүтэц тодорхойгүй. Автомат бүс үүсгэсэнгүй. Эхлээд сканаа шалгана уу."),
    orientation:t("Cannot verify study orientation. No automatic regions.","Сканы чиглэлийг шалгах боломжгүй. Автомат бүс үүсгэсэнгүй."),
    suggested:t("Estimated on the AI mandible. Check both sides before use.","AI-аар ялгасан доод эрүүн дээр тооцоолсон. Хоёр талыг шалгана уу."),
    edited:t("Surface regions for review only. Changes stay in this open study.","Гадаргуугийн бүсийг шалгах зориулалттай. Өөрчлөлт зөвхөн нээлттэй сканд хадгалагдана."),
    failed:t("Could not separate this patch. Check the side and visible lower jaw.","Бүсийг ялгаж чадсангүй. Тал болон доод эрүүний гадаргууг шалгана уу.")
  };
  function reviewControls(hint){
    const panel=el("lsSideTools"),available=!!TMJRegions.mandible(studyModel);
    panel.replaceChildren();
    canvas.classList.toggle("lsMarking",!!markSide);
    el("lsTMJInfo").textContent=hint || (markSide?
      t("Click the visible condyle on the patient's "+markSide+". Drag to rotate.",
        "Үйлчлүүлэгчийн "+sideNames[markSide].toLowerCase()+" үений толгой дээр дарна уу. Чирж эргүүлнэ үү."):
      tmjHints[review.reason]);
    for(const side of ["left","right"]){
      const item=review.regions[side],label=sideNames[side];
      const row=create("div",panel,"lsButtons");
      create("span",row,"",label+(item?" · r "+item.radius+" mm":""));
      const mark=button(row,markSide===side?t("Cancel","Болих"):item?t("Move","Зөөх"):t("Mark","Тэмдэглэх"),()=>{
        markSide=markSide===side?null:side;
        if(markSide){
          for(const s of model.sections){s.visible=true;s.alpha=s.group==="joints"?1:.65;}
          selected=-1;update();
        }
        reviewControls();
      },label+" · "+t("Place on bone","Ясан дээр тэмдэглэх"));
      press(mark,side===markSide);mark.disabled=!available;
      const remove=button(row,"×",()=>{
        const next={...review.regions};delete next[side];
        replaceRegions({regions:next,reason:"edited"});
      },label+" · "+t("Clear region","Бүс арилгах"));
      remove.disabled=!item;
    }
    el("lsRadius").disabled=!available;
    el("lsSuggest").disabled=!review.hasProposal;
  }
  function replaceRegions(next){
    const split=next&&TMJRegions.split(studyModel,next.regions);
    if(!split){reviewControls(tmjHints.failed);return;}
    Object.assign(review,next);
    model=describe(split);markSide=null;lastRender=null;
    atlas.preset(model,"tmj");
    selected=-1;search.value="";buildTree();update();reviewControls();
  }
  const suggestions=()=>TMJRegions.suggest(studyModel,volume,AnatomyAI.model()?.extent);
  el("lsSuggest").onclick=()=>replaceRegions(suggestions());
  function enterRegions(){
    const key=raw?mesh:(AnatomyAI.model()||mesh);
    review=reviews.get(key);
    if(!review || review.scan!==volume || review.version!==maskVersion){
      const initial=suggestions();
      review={...initial,hasProposal:initial.reason==="suggested",scan:volume,version:maskVersion};
      reviews.set(key,review);
    }
    const split=TMJRegions.split(studyModel,review.regions);
    if(split)model=describe(split);
    else if(review.reason!=="absent"){
      review.reason="failed";review.regions={};review.hasProposal=false;
    }
    reviewControls();
  }
  function fit(parts){
    if(!parts.length)return;
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
    for(const part of parts)for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],part.box.min[k]);hi[k]=Math.max(hi[k],part.box.max[k]);
    }
    origin=lo.map((v,k)=>(v+hi[k])/2);
    size=Math.max(.5,...hi.map((v,k)=>v-lo[k]));zoom=1;
    slice.value=0;el("lsPlane").value="view";
  }
  function frameVisible(){
    const on=model.sections.filter(s=>s.visible&&s.alpha>0);
    fit(on.length?on:model.sections);requestDraw();
  }
  function preset(name){
    activeView=name;selected=-1;lastRender=null;markSide=null;
    canvas.classList.remove("lsMarking");
    const regions=mode==="case"&&name==="tmj";
    el("lsTMJ").hidden=!regions;
    el("lsTools").hidden=el("lsNote").hidden=regions;
    if(mode==="case"){
      model=studyModel;
      if(regions)enterRegions();
    }
    atlas.preset(model,name);
    for(const b of views.querySelectorAll("[data-view]"))press(b,b.dataset.view===name);
    yaw=mode==="tooth"?.44:name==="dental"?-.86:name==="head"?-.54:-.38;
    pitch=mode==="tooth"?.12:-.08;
    frameVisible();
    if(mode==="atlas" && ["dental","blood","muscle","airway"].includes(name)){
      origin=name==="airway"?[0,17,48]:[0,21,16];
      size=name==="muscle"?157:name==="airway"?142:124;
    }
    search.value="";buildTree();update();tree.scrollTop=0;
  }
  function select(i,solo=false){
    selected=i;
    const s=model.sections[i];
    s.visible=true;if(s.alpha===0)s.alpha=1;
    if(solo){
      for(const part of model.sections)part.visible=part===s;
      s.alpha=1;fit([s]);
    }
    update();
  }
  const reviewable=id=>id===3 || id===4 || Number.isInteger(id) && id>=11 && id<=42;
  function sliceReview(parent,id){
    if(!globalThis.MaskReview?.open)return;
    button(parent,t("Review slices","Зүслэг шалгах"),()=>{
      dlg.close();
      globalThis.MaskReview?.open(id);
    });
  }
  function update(){
    if(!model)return;
    target.replaceChildren();target.hidden=selected<0;
    if(selected>=0){
      const s=model.sections[selected];
      const bar=create("div",target,"lsFocus");
      create("strong",bar,"",s.title);
      button(bar,"×",()=>{selected=-1;update()},t("Deselect","Сонголт цуцлах"));
      create("small",target,"",originLabels[s.source]);
      const actions=create("div",target,"lsButtons");
      button(actions,t("Focus","Томруулах"),()=>{fit([s]);requestDraw()});
      button(actions,t("Solo","Дангаар"),()=>select(selected,true));
      button(actions,t("Hide","Нуух"),()=>{s.visible=false;selected=-1;update()});
      if(mode==="case" && s.source==="ai"){
        // The renderer replaces s.id with a paint priority, so use the
        // original class ID stored by CaseLayers in the section name.
        const label=Number(s.name.slice(3));
        if(reviewable(label))sliceReview(actions,label);
      }
      if(s.fdi){
        const b=button(actions,mode==="case"?t("Atlas only","Атласаас үзэх"):t("Inside tooth","Задлах"),()=>switchMode("tooth",s.fdi));
        b.classList.add("lsAccent");
      }
    }
    let visible=0;
    for(const s of model.sections){
      if(s.visible && s.alpha>0)visible++;
      if(!s.row)continue;
      s.boxEl.checked=s.visible;
      s.slider.value=Math.round(s.alpha*100);
      s.value.textContent=s.slider.value+"%";
      s.paintEl.value=s.color;
      s.row.classList.toggle("lsOff",!s.visible);
      s.row.classList.toggle("lsActive",model.sections[selected]===s);
    }
    for(const {items,master,badge} of groups.values()){
      const n=items.filter(s=>s.visible&&s.alpha>0).length;
      master.checked=n===items.length;master.indeterminate=n>0 && n<items.length;
      badge.textContent=n+"/"+items.length;
    }
    el("lsCount").textContent=visible+" / "+model.sections.length+" "+t("visible","харагдаж байна");
    showMsg(visible?"":t("All layers hidden. Reset layers to restore.","Бүх давхарга нуугдсан. Сэргээх товчийг дарна уу."));
    requestDraw();
  }
  function buildTree(){
    groups.clear();tree.replaceChildren();
    const order=Object.keys(atlas.labels);
    const first={dental:"nerves",head:"nerves",muscle:"muscles",blood:"vessels",airway:"sinus",
      teeth:"upper",study:"oral",scans:"oral",channel:"canals",tmj:"joints",through:"outer",roots:"pulp",whole:"outer"}[activeView];
    const sorted=model.sections.map((s,i)=>({s,i}));
    const rank=s=>s.group===first?-1:(s.visible?0:100)+order.indexOf(s.group);
    sorted.sort((a,b)=>rank(a.s)-rank(b.s) || (a.s.fdi&&b.s.fdi?a.s.fdi-b.s.fdi:0));
    for(const {s,i} of sorted){
      const key=s.group;
      if(!groups.has(key)){
        const group=create("details",tree,"lsGroup");
        const top=create("summary",group,""), master=create("input",top,"");
        const title=activeView==="tmj"&&key==="joints"?t("Review regions","Шалгах бүсүүд"):atlas.labels[key][mn?1:0];
        master.type="checkbox";master.setAttribute("aria-label",title);
        create("span",top,"",title);
        const badge=create("small",top,""),items=[];
        group.open=groups.size===0;
        groups.set(key,{group,master,badge,items,title});
        master.onchange=()=>{
          for(const item of items){item.visible=master.checked;if(!item.alpha)item.alpha=1;}
          selected=-1;update();
        };
      }
      const {group,items}=groups.get(key);
      items.push(s);
      const row=s.row=create("div",group,"lsLayer");
      const on=s.boxEl=create("input",row,"");on.type="checkbox";on.setAttribute("aria-label",s.title);
      on.onchange=()=>{s.visible=on.checked;if(s.visible&&!s.alpha)s.alpha=1;if(selected===i&&!on.checked)selected=-1;update()};
      button(row,s.title,()=>select(i)).className="lsName";
      button(row,t("Solo","Дан"),()=>select(i,true),t("Isolate ","Дангаар харах ")+s.title).className="lsSolo";
      const paint=s.paintEl=create("input",row,"");paint.type="color";paint.setAttribute("aria-label",s.title+t(" color"," өнгө"));
      paint.oninput=()=>{atlas.paint(s,paint.value);requestDraw()};
      const a=s.slider=create("input",row,"");a.type="range";a.min=0;a.max=100;
      a.setAttribute("aria-label",s.title+t(" opacity"," тодрол"));
      a.oninput=()=>{s.alpha=a.valueAsNumber/100;s.visible=s.alpha>0;update()};
      s.value=create("output",row,"");
    }
    filter();
  }
  function filter(){
    const q=search.value.toLowerCase().trim().replace(/^fdi\s*/,"");
    let matches=0;
    for(const {items,title,group} of groups.values()){
      let show=false;
      for(const s of items){
        const terms=[s.name,s.title,title,s.group,s.fdi,s.key,
          s.key==="inferior-alveolar-nerve"?"ian":s.group==="tissue"?"gums":""
        ].join(" ").replaceAll("-"," ").toLowerCase();
        s.row.hidden=!terms.includes(q.replaceAll("-"," "));
        if(!s.row.hidden){show=true;matches++}
      }
      group.hidden=!show;
      if(q)group.open=show;
    }
    tree.querySelector(".lsEmpty")?.remove();
    if(!matches)create("p",tree,"lsEmpty",t("No matching layers in this view.","Энэ харагдацад тохирох давхарга алга."));
  }

  function present(){
    const options=mode==="case"?["study","teeth","channel","tmj","airway","scans"]:
      mode==="tooth"?["through","whole","roots"]:["head","dental","blood","muscle","teeth","airway"];
    const requires={teeth:["upper","lower"],channel:["canals"],airway:["sinus"],scans:["oral"]};
    controls.replaceChildren();views.replaceChildren();note.textContent="";
    if(mode==="tooth")button(views,t("‹ Head","‹ Толгой"),()=>switchMode("atlas"));
    for(const name of options){
      const b=button(views,names[name],()=>preset(name));
      b.dataset.view=name;
      if(requires[name]&&!model.sections.some(s=>requires[name].includes(s.group))){
        b.disabled=true;b.title=t("Unavailable in this study","Энэ сканд байхгүй");
      }
    }
    if(mode==="case"){
      const run=el("predictAnatomy");
      const start=button(controls,run.textContent,async()=>{
        const ticket=epoch,prior=AnatomyAI.model();
        const task=AnatomyAI.predict();
        start.textContent=run.textContent;
        await task;
        if(epoch!==ticket)return;
        start.textContent=run.textContent;
        if(AnatomyAI.model()!==prior){raw=false;switchMode("case")}
      });
      start.disabled=run.disabled;start.className="lsAccent";
      if(AnatomyAI.model())button(controls,raw?t("AI layers","AI давхарга"):t("Raw CBCT","Эх CBCT"),()=>{
        raw=!raw;switchMode("case");
      });
      if(AnatomyAI.model()?.sections.some(s=>reviewable(s.id)))sliceReview(controls);
      if(volume.educational)button(controls,t("View scans","Амны скан"),()=>preset("scans"));
      else button(controls,t("Align scans","Скан тааруулах"),()=>JawNav.open("scans"));
      const inform=()=>{
        start.textContent=run.textContent;start.disabled=run.disabled;
        const text=[waiting.length?t("Unaligned oral scans excluded.","Тааруулаагүй амны скан харагдахгүй."):"",
          volume.educational?(arches.upper?.supplied?t("Original fit has a visible offset.","Эх байрлалд зөрүү байна."):
            t("Approximate AI fit.","AI тааруулалт ойролцоо.")):"",
          volume.educational && AnatomyAI.model()?.example?t("Only the largest connected part of each estimated canal is shown. Tooth 36 has a very small prediction.",
            "Суваг бүрийн хамгийн том үргэлжилсэн хэсгийг харуулав. 36-р шүдний таамагласан хэсэг маш жижиг."):"",
          el("predictionStatus").textContent,
          t("Canals are bone channels. Nerve fibers are not segmented.","Суваг нь ясны бүтэц. Мэдрэлийн ширхэгийг тусад нь ялгаагүй.")];
        note.textContent=text.filter(Boolean).join(" ");
      };
      observer=new MutationObserver(inform);
      observer.observe(el("predictionStatus"),{childList:true,subtree:true,characterData:true});
      observer.observe(run,{attributes:true,childList:true});inform();
    }else{
      const label=create("label",controls,"",t("FDI tooth","Шүдний дугаар"));
      const choose=create("select",label,"");
      choose.append(new Option(t("Select","Сонгох"),""));
      for(const q of [1,2,3,4])for(let i=1;i<=8;i++){
        const id=10*q+i;choose.append(new Option(String(id),String(id),false,id===number));
      }
      choose.onchange=()=>{if(choose.value)switchMode("tooth",Number(choose.value))};
      note.textContent=mode==="tooth"?
        t("Illustrative tooth interior. Canal count and shape vary. No scan data is shown.","Шүдний бүтцийн жишээ. Сувгийн тоо, хэлбэр өөр байж болно. Сканы өгөгдөл агуулаагүй."):
        t("Educational model. Nerves and vessels include schematic paths. Separate from all scans.","Сургалтын загвар. Мэдрэл, судасны зарим салааг схемээр үзүүлэв. Сканаас тусдаа.");
    }
    preset(options[0]);
  }
  async function switchMode(next,fdi=null){
    const token=++epoch;
    observer?.disconnect();observer=null;
    mode=next;number=fdi;model=null;selected=-1;lastRender=null;drag=null;
    studyModel=review=markSide=null;el("lsTMJ").hidden=true;
    canvas.classList.remove("lsMarking");
    el("lsTools").hidden=el("lsNote").hidden=false;
    groups.clear();target.replaceChildren();controls.replaceChildren();tree.replaceChildren();views.replaceChildren();
    el("lsCount").textContent="";note.textContent="";el("lsSources").hidden=true;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    press(el("lsStudy"),mode==="case");press(el("lsRef"),mode!=="case");
    el("lsCredit").hidden=mode==="case";
    dlg.dataset.source=mode;
    el("lsStamp").textContent=mode==="case"?(volume.educational?t("DenCT · teaching example","DenCT · сургалтын жишээ"):
      defaultDemo?t("Synthetic demo","Хиймэл жишээ"):t("Current study · research only","Одоогийн скан · зөвхөн судалгаанд")):
      t("Reference only · no scan","Сургалтын загвар · скан биш");
    el("lsKind").textContent=mode==="case"?t("Study surfaces","Сканы гадаргуу"):
      mode==="tooth"?"FDI "+fdi:t("Head & neck","Толгой, хүзүү");
    showMsg(t("Preparing surfaces…","Гадаргуу бэлдэж байна…"));
    try{
      if(mode==="case"){
        const data=CaseLayers.build({mesh,model:raw?null:AnatomyAI.model(),arches,demo:defaultDemo});
        model=data.mesh;waiting=data.waiting;
      }else{
        const data=await resource(mode==="tooth");
        if(token!==epoch || !dlg.open)return;
        model=atlas.unpack(data,number);
      }
      if(!model.sections.length)throw Error("No visible surface. Check threshold.");
      describe(model);
      if(mode==="case")studyModel=model;
      showMsg("");present();
    }catch(e){
      if(token!==epoch)return;
      model=null;
      showMsg(t("Could not open layers. ","Давхарга нээгдсэнгүй. ")+e.message);
    }
  }

  function requestDraw(){
    if(!raf && dlg.open)raf=requestAnimationFrame(()=>{raf=0;if(dlg.open&&model)draw()});
  }
  function draw(){
    const cw=canvas.clientWidth,ch=canvas.clientHeight;
    if(!cw||!ch)return;
    const ratio=Math.min(drag?1:1.8,(drag?850:1550)/Math.max(cw,ch));
    const w=Math.round(cw*ratio),h=Math.round(ch*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    const scale=.86*Math.min(w,h)*zoom/size;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const project=point=>{
      const x=point[0]-origin[0],y=point[1]-origin[1],z=point[2]-origin[2],d=sy*x+cy*y;
      return [w/2+(cy*x-sy*y)*scale,h/2-(cp*z-sp*d)*scale,cp*d+sp*z];
    };
    const fraction=slice.valueAsNumber/100;
    const cut=fraction?(fraction-.5)*size:-Infinity;
    el("lsPercent").textContent=fraction?slice.value+"%":t("Off","Унт.");
    const poses=[null,null,null];
    const frame=typeof JawGPU==="function"&&JawGPU({mesh:model,w,h,poses,scans:[null,{},{}],
      opacity:[1,0,0],origin,size,scale,cut,isolate:0,
      camera:[cy,-sp*sy,cp*sy,-sy,-sp*cy,cp*cy,0,cp,sp]});
    ctx.clearRect(0,0,w,h);
    if(frame)ctx.drawImage(frame,0,0);
    else{
      const data=ctx.createImageData(w,h);
      const light=([x,y,z],depth)=>{
        const d=sy*x+cy*y;
        return .26+.72*Math.max(0,-.32*(cy*x-sy*y)+.47*(cp*z-sp*d)-.825*(cp*d+sp*z))-depth*.24/size;
      };
      AnatomyAI.raster(model,data,new Float32Array(w*h).fill(Infinity),project,poses,light,cut,0);
      ctx.putImageData(data,0,0);
    }
    lastRender={project,cut,ratio};
    if(el("lsLabels").checked && !drag && !markSide)callouts(w,h,ratio,project,cut);
  }
  function callouts(w,h,r,project,cut){
    const featured={
      head:["trigeminal-nerve","maxillary-nerve","mandibular-nerve","inferior-alveolar-nerve","mental-nerve","frontal-bone"],
      dental:["maxillary-nerve","mandibular-nerve","inferior-alveolar-nerve","mental-nerve","lingual-nerve"],
      muscle:["temporalis","masseter-superficial","mandibular-condyle","articular-disc"],
      airway:["frontal-sinus","sphenoidal-sinus","maxillary-sinus"],
      blood:["external-carotid-artery","facial-artery","maxillary-artery","internal-jugular-vein"],
      teeth:["tooth-16","tooth-21","tooth-36","tooth-43"],
      through:["enamel","dentin-radicular","pulp-chamber","canal"],whole:["enamel","cementum"],roots:["pulp-chamber","canal"],
    };
    let candidates=featured[activeView]?.map((key,i)=>{
      const match=s=>s.visible && (s.key===key||key==="canal"&&s.key.startsWith("canal-"));
      return model.sections.find(s=>match(s)&&s.side===(i%2?"L":"R"))||model.sections.find(match);
    }) || model.sections.filter(s=>s.visible && ["oral","canals","sinus","jaws","cbct","joints"].includes(s.group)).slice(0,6);
    if(selected>=0)candidates=[model.sections[selected]];
    const slots=[[],[]];
    ctx.save();ctx.scale(r,r);
    const width=w/r,height=h/r;
    ctx.font="600 12px Segoe UI, sans-serif";
    ctx.textBaseline="middle";
    for(const s of candidates){
      if(!s?.visible||!s.alpha)continue;
      const [px,py,pz]=project(s.box.anchor),x=px/r,y=py/r;
      if(pz<cut||x<3||x>width-3||y<3||y>height-3)continue;
      const right=x>width/2,slot=slots[+right];
      if(slot.length>=(width<460?1:3))continue;
      const caption=s.title,tw=Math.min(ctx.measureText(caption).width+18,width*.38);
      const left=right?width-12-tw:12,edge=right?left:left+tw;
      let base=Math.max(52,Math.min(height-55,y-32));
      for(let j=0;j<6 && slot.some(v=>Math.abs(base-v)<34);j++)base+=34;
      if(base>height-41)continue;
      slot.push(base);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(edge+(right?-10:10),base);ctx.lineTo(edge,base);
      ctx.lineWidth=2.8;ctx.strokeStyle="#081120a0";ctx.stroke();
      ctx.lineWidth=1;ctx.strokeStyle=s.color;ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,3.4,0,Math.PI*2);ctx.fillStyle=s.color;ctx.fill();ctx.strokeStyle="#142139";ctx.stroke();
      ctx.beginPath();ctx.roundRect(left,base-12,tw,24,5);
      ctx.fillStyle="#0c1828f2";ctx.fill();ctx.strokeStyle=s.color+"80";ctx.stroke();
      ctx.fillStyle="#eff6ff";ctx.fillText(caption,left+9,base+.5,tw-18);
    }
    ctx.restore();
  }

  function rotate(dx,dy){
    yaw+=dx;pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,pitch+dy));
    el("lsPlane").value="view";requestDraw();
  }
  function scaleBy(f){zoom=Math.max(.36,Math.min(10,zoom*f));requestDraw()}
  function centerCamera(){
    yaw=0;pitch=0;frameVisible();
  }
  canvas.onpointerdown=e=>{
    if(drag || !lastRender || e.button!==0)return;
    canvas.focus();canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,rotated:false};
  };
  canvas.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.rotated&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4)return;
    drag.rotated=true;
    rotate((e.clientX-drag.lastX)*.009,(e.clientY-drag.lastY)*.009);
    drag.lastX=e.clientX;drag.lastY=e.clientY;
  };
  canvas.onpointerup=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    const hit=!drag.rotated;drag=null;
    if(hit&&model&&lastRender){
      const {project,cut,ratio}=lastRender,rect=canvas.getBoundingClientRect();
      const hitPoint=LayerGeometry.hitTest(model,project,(e.clientX-rect.left)*ratio,(e.clientY-rect.top)*ratio,cut);
      const idx=hitPoint?.index??-1;
      if(markSide && activeView==="tmj"){
        const next=hitPoint&&TMJRegions.place(review.regions,markSide,hitPoint.point,parseInt(el("lsRadius").value,10));
        replaceRegions(next && {regions:next,reason:"edited"});return;
      }
      if(idx!==-1){
        const s=model.sections[idx];search.value="";filter();groups.get(s.group).group.open=true;
        select(idx);
        s.row.scrollIntoView({block:"nearest"});
      }else{selected=-1;update()}
    }
    requestDraw();
  };
  canvas.onlostpointercapture=()=>{drag=null;requestDraw()};
  canvas.addEventListener("wheel",e=>{e.preventDefault();scaleBy(Math.exp(-e.deltaY*.0015))},{passive:false});
  canvas.onkeydown=e=>{
    const act={ArrowLeft:()=>rotate(-.12,0),ArrowRight:()=>rotate(.12,0),ArrowUp:()=>rotate(0,-.12),
      ArrowDown:()=>rotate(0,.12),"+":()=>scaleBy(1.15),"=":()=>scaleBy(1.15),"-":()=>scaleBy(1/1.15),"0":centerCamera}[e.key];
    if(act){e.preventDefault();act()}
  };
  el("lsPlane").onchange=e=>{
    const angles={front:[0,0],side:[-Math.PI/2,0],axial:[0,Math.PI/2]}[e.target.value];
    if(angles){[yaw,pitch]=angles;if(!slice.valueAsNumber)slice.value=50;}
    requestDraw();
  };
  el("lsClear").onclick=()=>{slice.value=0;requestDraw()};
  el("lsFit").onclick=()=>{if(model)centerCamera()};
  el("lsPlus").onclick=()=>scaleBy(1.2);el("lsMinus").onclick=()=>scaleBy(1/1.2);
  slice.oninput=requestDraw;el("lsLabels").onchange=requestDraw;search.oninput=filter;
  el("lsClose").onclick=()=>dlg.close();
  el("lsStudy").onclick=()=>{raw=false;switchMode("case")};
  el("lsRef").onclick=()=>switchMode("atlas");
  el("lsReset").onclick=()=>{
    if(!model)return;
    for(const s of model.sections)atlas.paint(s,s.defaultColor);
    preset(activeView);
  };
  el("lsCredit").onclick=()=>{el("lsSources").hidden=!el("lsSources").hidden};
  el("lsDismiss").onclick=()=>{el("lsSources").hidden=true};
  const resize=new ResizeObserver(requestDraw);resize.observe(canvas);
  dlg.onkeydown=e=>{e.stopPropagation();if(e.key==="Escape"&&!el("lsSources").hidden){
    e.preventDefault();el("lsSources").hidden=true;
  }};
  function clear(){
    epoch++;observer?.disconnect();observer=null;
    model=studyModel=review=markSide=null;lastRender=null;groups.clear();drag=null;
    tree.replaceChildren();controls.replaceChildren();target.replaceChildren();
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  dlg.addEventListener("close",()=>{if(!dlg.open)clear()});
  document.addEventListener("studyreset",()=>{if(dlg.open)dlg.close();clear()});
  function open(which){
    if(!volume||dlg.open||document.querySelector("dialog[open]"))return;
    defaultDemo=volume===globalThis.jawDemoVolume;
    raw=false;
    dlg.showModal();
    switchMode(which||(defaultDemo&&!AnatomyAI.model()?"atlas":"case"));
  }
  el("exploreStudy").onclick=()=>open("case");
  el("exploreAtlas").onclick=()=>open("atlas");
  globalThis.openLayerStudio=()=>open();
})();
