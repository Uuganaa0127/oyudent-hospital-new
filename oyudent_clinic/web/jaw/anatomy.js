"use strict";
globalThis.anatomyLayers=(()=>{
  const mn=typeof location!=="undefined" && new URLSearchParams(location.search).get("lang")==="mn";
  const text=(en,mo)=>mn?mo:en;
  const panel=$("anatomy"), rows=$("regions"), note=$("layerNote");
  let filtered, ids, study, entries=[];
  const traces=[text("Left","Зүүн"),text("Right","Баруун")].map((side,i)=>({
    side,initial:i?"#ffad54":"#49e6ef",points:[],visible:true,alpha:1
  }));
  function button(title,action) {
    const b=document.createElement("button");
    b.type="button";b.textContent=title;b.onclick=action;
    return b;
  }
  function row(parent,title,checked,toggle) {
    const line=document.createElement("div"),label=document.createElement("label");
    const box=document.createElement("input");
    line.className="actions";line.style.margin="5px 0";
    box.type="checkbox";box.checked=checked;box.onchange=()=>toggle(box.checked);
    label.style.flex="1";label.append(box," "+title);
    line.append(label);parent.append(line);
    return {line,label,box};
  }
  function traceRows(){
    const parent=$("traces");
    parent.replaceChildren();
    for(const t of traces){
      const name=t.side+text(" canal path"," сувгийн зам");
      const title=t.side+" ("+t.points.length+")"+text(" · canal path"," · сувгийн зам");
      const {line,label}=row(parent,title,t.visible,v=>{t.visible=v;drawScene()});
      label.style.flexBasis="100%";
      const undo=button(text("Undo","Буцаах"),()=>{t.points.pop();traceRows();drawScene()});
      undo.setAttribute("aria-label",name+text(" · undo last point"," · сүүлийн цэгийг буцаах"));
      undo.disabled=!t.points.length;
      const add=button(text("+ Point","+ Цэг"),()=>{
        t.points.push(world(volume,mpr.cursor()));t.visible=true;traceRows();drawScene();
      });
      add.setAttribute("aria-label",name+text(" · add crosshair point"," · чагтын байрлалд цэг нэмэх"));
      add.disabled=!volume || !jawMask;
      line.append(add,undo);
      const style=document.createElement("div"),color=document.createElement("input");
      const opacity=document.createElement("input"),output=document.createElement("output");
      style.className="actions";style.style.flexBasis="100%";
      color.type="color";color.value=t.color;color.style.width="32px";
      color.setAttribute("aria-label",name+text(" color"," · өнгө"));
      color.oninput=()=>{t.color=color.value;drawScene()};
      opacity.type="range";opacity.min=0;opacity.max=100;
      opacity.style.flex="1";opacity.style.minWidth="55px";
      opacity.setAttribute("aria-label",name+text(" opacity"," · тодрол"));
      function refresh(){
        color.value=t.color;opacity.value=Math.round(t.alpha*100);
        output.textContent=opacity.value+"%";
        opacity.setAttribute("aria-valuetext",output.textContent);
      }
      opacity.oninput=()=>{t.alpha=opacity.valueAsNumber/100;refresh();drawScene()};
      const restore=button(text("Reset","Сэргээх"),()=>{t.color=t.initial;t.alpha=1;refresh();drawScene()});
      restore.title=name+text(" · restore color and opacity"," · өнгө, тодролыг сэргээх");
      restore.setAttribute("aria-label",restore.title);
      refresh();
      style.append(color,opacity,output,restore);line.append(style);
    }
    if(!jawMask){
      const help=document.createElement("p");
      help.className="hint";
      help.textContent=text("Use Auto separate in Movement to enable manual paths.",
        "Гараар зам тэмдэглэхийн тулд Хөдөлгөөн хэсгээс Автоматаар ялгахыг сонгоно уу.");
      parent.append(help);
    }
  }
  function apply(select){
    if(!ids)return;
    const show=new Set();
    for(const e of entries){
      if(select)e.box.checked=select(e.id);
      if(e.box.checked)show.add(e.id);
    }
    filtered=null;
    if(show.size!==entries.length){
      const src=mesh.triangles,out=new Uint32Array(src.length);
      let n=0;
      for(let i=0;i<ids.length;i++)if(show.has(ids[i])){
        out[n++]=src[3*i];out[n++]=src[3*i+1];out[n++]=src[3*i+2];
      }
      filtered={...mesh,triangles:out.subarray(0,n)};
    }
    drawScene();
  }
  function build(){
    if(ids || !mesh || !jawMask)return;
    const T=ToothLab,bite=$("bite").valueAsNumber,path=panorama.path();
    const {local}=T.frame(volume,dental,bite);
    ids=new Uint16Array(mesh.triangles.length/3);
    for(let i=0;i<ids.length;i++)ids[i]=mesh.moving[mesh.triangles[i*3]];
    const warnings=[];
    for(const sign of [1,-1]){
      const jaw=sign===1?2:1;
      try {
        const indices=[],raw=T.collect([mesh],local,path,sign,jaw,indices);
        const cuts=T.boundaries(dental,path,bite,sign,$("threshold").valueAsNumber,6);
        const labels=T.partition(raw,cuts,6,new Uint16Array(indices.length));
        labels.forEach((v,i)=>{if(v && v<cuts.length)ids[indices[i]]=jaw*100+v});
      }catch(err){warnings.push((sign===1?text("Upper","Дээд"):text("Lower","Доод"))+" · "+err.message)}
    }
    const keys=[...new Set(ids)].sort((a,b)=>a-b);
    const names=mn?["Бусад / ангилаагүй","Доод эрүүний хэсэг","Дээд эрүүний хэсэг"]:
      ["Other / unassigned","Mandible region","Maxilla region"];
    for(const id of keys){
      const title=names[id] || (id>=200?text("Upper crown ","Дээд шүдний цөгц "):
        text("Lower crown ","Доод шүдний цөгц "))+(id%100);
      const {line,box}=row(rows,title,true,()=>apply());
      const solo=button(text("Solo","Дан"),()=>apply(k=>k===id));
      solo.setAttribute("aria-label",text("Isolate "+title,title+" · дангаар харуулах"));
      line.append(solo);entries.push({id,box});
    }
    const count=keys.filter(k=>k>2).length;
    $("onlyCrowns").disabled=!count;
    note.textContent=text(count+" estimated crown regions. ","Ялгасан цөгцний хэсэг "+count+". ")+warnings.join(" ");
  }
  function reset(){
    if(study!==volume || !study){
      study=volume;
      for(const t of traces){t.points=[];t.visible=true;t.color=t.initial;t.alpha=1}
    }
    filtered=ids=null;entries=[];rows.replaceChildren();traceRows();
    note.textContent=jawMask?"":text("Load a study and use Auto separate in Movement.",
      "Дүрсээ оруулаад Хөдөлгөөн хэсгээс Автоматаар ялгахыг сонгоно уу.");
    $("onlyCrowns").disabled=true;
    if(panel.open)build();
  }
  function overlay(ctx,project,poses,ratio,isolate){
    if(!jawMask || isolate===2)return;
    for(const t of traces){
      if(!t.visible || !t.points.length || !t.alpha)continue;
      ctx.save();ctx.globalAlpha=t.alpha;ctx.lineCap=ctx.lineJoin="round";
      const pts=t.points.map(p=>project(poses[1]?poses[1].transform(p):p));
      // Dark outer rim and bright inner edge keep both paths legible over bone
      // and empty space, even when the chosen color matches the background.
      for(const [color,width] of [["#07101e",6],["#ffffff",4],[t.color,2.5]]){
        ctx.lineWidth=width*ratio;ctx.strokeStyle=ctx.fillStyle=color;
        ctx.beginPath();
        pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
        for(const [x,y] of pts){
          ctx.beginPath();ctx.arc(x,y,(width/2+1.5)*ratio,0,2*Math.PI);ctx.fill();
        }
      }
      ctx.restore();
    }
  }
  panel.ontoggle=()=>{if(panel.open)build()};
  $("allLayers").onclick=()=>apply(()=>true);
  $("onlyCrowns").onclick=()=>apply(k=>k>2);
  reset();
  return {reset,overlay,surface:()=>filtered};
})();
