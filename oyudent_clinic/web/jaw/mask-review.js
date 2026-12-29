"use strict";
// Inspect the original model labels before surface simplification. Keep the
// prediction in its own voxel grid, mapped back through the oriented CBCT axes.
const MaskReview=(()=>{
  const eligible=id=>id===3 || id===4 || (id>=11 && id<=42);
  function prepare(data,grid,id){
    const box=data.boxes[id];
    if(!eligible(id) || !box?.count)return null;
    const {bytes,start,step,shape}=data,{lo,hi}=box;
    const normal=id<=4?1:2; // walk canals anterior to posterior, teeth inferior to superior
    const origin=grid.voxel(...start);
    const delta=step.map((s,i)=>grid.signs[i]*s/grid.pitch[i]);
    const strides=[1,shape[0],shape[0]*shape[1]];
    const planes=[];
    const edge=lo.some((v,k)=>!v || hi[k]===shape[k]-1);
    const q=[0,0,0];
    const u=0,v=normal===1?2:1;
    // Choose a point inside the mask on each plane, including forked roots.
    // A bounding-box midpoint can lie completely outside a curved structure.
    let missing=0;
    for(q[normal]=lo[normal];q[normal]<=hi[normal];q[normal]++){
      let best=Infinity,pick;
      for(q[v]=lo[v];q[v]<=hi[v];q[v]++){
        let src=q[v]*strides[v]+q[normal]*strides[normal]+lo[u];
        for(q[u]=lo[u];q[u]<=hi[u];q[u]++,src++){
          if(bytes[src]!==id)continue;
          const d=(2*q[u]-lo[u]-hi[u])**2+(2*q[v]-lo[v]-hi[v])**2;
          if(d<best){best=d;pick=q.slice();}
        }
      }
      if(!pick){missing++;continue;}
      planes.push(grid.voxel(...pick.map((n,i)=>start[i]+n*step[i])));
    }
    if(!planes.length)return null;
    const cache=[];
    function outline(axis,index) {
      const k=grid.axes.indexOf(axis);
      if(k<0)return [];
      const plane=Math.round((index-origin[axis])/delta[k]);
      if(plane<lo[k] || plane>hi[k])return [];
      if(cache[k]?.plane===plane)return cache[k].segments;
      const a=(k+1)%3,b=(k+2)%3;
      const segments=[];
      const point=(x,y)=>{
        const p=origin.slice();
        p[axis]=index;
        p[grid.axes[a]]+=x*delta[a];
        p[grid.axes[b]]+=y*delta[b];
        return p;
      };
      for(let y=lo[b];y<=hi[b];y++){
        let n=plane*strides[k]+y*strides[b]+lo[a]*strides[a];
        for(let x=lo[a];x<=hi[a];x++,n+=strides[a]){
          if(bytes[n]!==id)continue;
          for(const side of [-1,1]){
            if(x+side<lo[a] || x+side>hi[a] || bytes[n+side*strides[a]]!==id)
              segments.push(point(x+side/2,y-.5),point(x+side/2,y+.5));
            if(y+side<lo[b] || y+side>hi[b] || bytes[n+side*strides[b]]!==id)
              segments.push(point(x-.5,y+side/2),point(x+.5,y+side/2));
          }
        }
      }
      cache[k]={plane,segments};
      return segments;
    }
    return {planes,edge,missing,outline};
  }
  if(typeof document==="undefined")return {prepare};
  const datasets=new WeakMap();
  const t=(en,mn)=>document.documentElement.lang==="mn" ||
    new URLSearchParams(location.search).get("lang")==="mn"?mn:en;
  const get=id=>document.getElementById(id);
  const wide=get("wideAnatomyLabel");
  wide.lastChild.textContent=" "+t("Wider field for joint review","Үений хэсгийг өргөн хүрээгээр ялгах");
  wide.title=t("Uses more memory. Requires a scan covering both joints.","Илүү их санах ой хэрэглэнэ. Хоёр үеийг хамарсан дүрс шаардлагатай.");
  const panel=document.createElement("section");
  panel.id="maskReview";panel.hidden=true;
  panel.innerHTML='<strong></strong><select id="maskLabel"></select>'+
    '<div class="reviewSteps"><button id="maskBack">−</button>'+
    '<input type="range" id="maskPosition" min="0" step="1"><button id="maskNext">+</button></div>'+
    '<label><input id="maskShow" type="checkbox"><span></span></label><p class="hint" id="maskNote"></p>';
  get("predictionList").before(panel);
  const label=get("maskLabel"),range=get("maskPosition"),show=get("maskShow");
  const back=get("maskBack"),next=get("maskNext"),note=get("maskNote");
  panel.querySelector("strong").textContent=t("Review on CBCT slices","CBCT зүслэгээр шалгах");
  label.setAttribute("aria-label",t("Estimated structure","Таамагласан бүтэц"));
  range.setAttribute("aria-label",t("Position within estimate","Таамагласан хэсэг дэх байрлал"));
  show.nextSibling.textContent=t("Show outline","Хүрээ харуулах");
  back.setAttribute("aria-label",t("Previous section","Өмнөх зүслэг"));
  next.setAttribute("aria-label",t("Next section","Дараах зүслэг"));
  let source,review,section;
  function reset(){
    const active=show.checked;
    source=review=section=null;
    label.replaceChildren();panel.hidden=true;show.checked=false;
    if(active && typeof drawSlice==="function")drawSlice();
  }
  function mount(model){
    reset();
    const dataset=datasets.get(model);
    if(!dataset)return;
    const layers=model.sections.filter(s=>eligible(s.id));
    if(!layers.length)return;
    source={...dataset,layers};
    label.add(new Option(t("Select tooth or canal","Шүд эсвэл суваг сонгох"),""));
    for(const s of layers)label.add(new Option(s.title,String(s.id)));
    panel.hidden=false;note.textContent=t("Check the outline against the scan.","Хүрээг эх дүрстэй харьцуулна уу.");
    range.disabled=show.disabled=back.disabled=next.disabled=true;
  }
  function locate(i){
    if(!review || source.scan!==volume)return;
    const {planes,edge,missing}=review;
    const pos=Math.max(0,Math.min(planes.length-1,i));
    range.value=String(pos);
    back.disabled=!pos;next.disabled=pos===planes.length-1;
    const warnings=[];
    if(edge)warnings.push(t("Touches crop edge","Зургийн захад тулсан"));
    if(missing)warnings.push(t("Gaps in estimate","Тасарсан хэсэгтэй"));
    note.classList.toggle("checkMask",!!warnings.length);
    note.textContent=[(pos+1)+" / "+planes.length,...warnings,
      t("AI estimate. Verify on the scan.","AI таамаглал. Эх зураг дээр шалгана уу.")].join(" · ");
    mpr.locate(planes[pos]);
  }
  function select(){
    if(!source || source.scan!==volume)return;
    section=source.layers.find(s=>s.id===Number(label.value));
    review=section?prepare(source.data,source.grid,section.id):null;
    show.disabled=range.disabled=!review;
    show.checked=!!review;
    if(!review){
      back.disabled=next.disabled=true;note.textContent="";drawSlice();return;
    }
    locate(Math.floor(review.planes.length/2));
  }
  function open(id){
    if(!source || source.scan!==volume)return;
    const target=source.layers.find(s=>s.id===id) || source.layers[0];
    if(typeof expand==="function")expand(null);
    openTab("display");get("anatomy").open=true;
    label.value=String(target.id);select();
    panel.scrollIntoView({block:"nearest"});
  }
  function draw(ctx,scan,axis,index,project){
    if(!show.checked || !review || source.scan!==scan)return;
    const points=review.outline(axis,index);
    if(!points.length)return;
    ctx.save();ctx.beginPath();
    for(let i=0;i<points.length;i+=2){
      ctx.moveTo(...project(points[i]));ctx.lineTo(...project(points[i+1]));
    }
    ctx.strokeStyle="#111b22";ctx.lineWidth=3;ctx.stroke();
    ctx.strokeStyle=section.color;ctx.lineWidth=1.6;ctx.stroke();ctx.restore();
  }
  label.onchange=select;
  range.oninput=()=>locate(Number(range.value));
  back.onclick=()=>locate(Number(range.value)-1);
  next.onclick=()=>locate(Number(range.value)+1);
  show.onchange=()=>drawSlice();
  return {register(model,data,scan,grid){datasets.set(model,{data,scan,grid});},mount,open,draw,reset,prepare};
})();
if(typeof module!=="undefined")module.exports=MaskReview;
else globalThis.MaskReview=MaskReview;
