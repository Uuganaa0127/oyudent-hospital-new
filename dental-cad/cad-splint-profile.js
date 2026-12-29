"use strict";
// Orthographic inset. Store ruler points in the plane's millimetres, independent
// of canvas pixel ratio, window size, camera and zoom.
const CadSplintProfile=(()=>{
  const states=new WeakMap();
  const names={working:"Scan",design:"Splint",opposing:"Opp."};
  const light="#e5f2fa",muted="#a9c0d1",mint="#6aefdc";
  const help="Click two points to measure in this plane. A third click starts again. Hold Shift to ignore edges. Scroll to zoom. Right-click to fit and clear.";
  const font='px "Segoe UI", system-ui, sans-serif';

  function interval(max){
    const base=10**Math.floor(Math.log10(max));
    return base*(max>=5*base?5:max>=2*base?2:1);
  }

  function project(sections,clip){
    const {axis,sign}=clip;
    // Look from the removed half toward the kept surface. Keep +Z up on
    // vertical cuts, +Y up on a horizontal cut, and label the screen-right axis.
    const i=axis===0?1:0,j=axis===2?1:2;
    const dir=(axis===1?-1:1)*(sign<0?-1:1);
    const layers=[];
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(const {lines,color,role} of sections){
      const points=[];
      for(const [a,b] of lines){
        const x=a[i]*dir,y=a[j],u=b[i]*dir,v=b[j];
        if(![x,y,u,v].every(Number.isFinite)||(x===u&&y===v))continue;
        points.push(x,y,u,v);
        left=Math.min(left,x,u);right=Math.max(right,x,u);
        bottom=Math.min(bottom,y,v);top=Math.max(top,y,v);
      }
      if(points.length)layers.push({points,color,role});
    }
    layers.sort((a,b)=>Number(a.role==="design")-Number(b.role==="design"));
    return {layers,xLabel:(dir<0?"−":"+")+"XYZ"[i],yLabel:"+"+"XYZ"[j],
      midX:(left+right)/2,midY:(bottom+top)/2,dx:right-left,dy:top-bottom};
  }

  function draw(canvas,s){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!s.data||canvas.hidden||!w||!h)return;
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    const dpr=Math.min(2,globalThis.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
    if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.textBaseline="middle";
    const {layers,xLabel,yLabel,midX,midY,dx,dy}=s.data;
    function text(str,x,y,color=muted,size=10,align="left",weight=500){
      ctx.font=weight+" "+size+font;
      ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(str,x,y);
    }
    function line(x,y,u,v,color,width=1){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
      ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
    }
    const caption="XYZ"[s.axis]+" = "+s.value.toFixed(2)+" mm";
    text(caption,10,13,light,11,"left",600);
    const limit=ctx.measureText(caption).width+18;
    let cursor=w-10;
    for(const layer of layers){
      const title=names[layer.role]||"Model";
      ctx.font="500 10"+font;
      const width=ctx.measureText(title).width;
      if(cursor-width-12<limit)break;
      text(title,cursor,13,light,10,"right");
      cursor-=width+4;line(cursor-8,13,cursor,13,layer.color,2.3);cursor-=17;
    }
    const x0=9,x1=w-9,y0=26,y1=h-26;
    s.plot=null;
    if(x1-x0<30||y1-y0<28)return;
    ctx.fillStyle="#07121e88";ctx.fillRect(x0,y0,x1-x0,y1-y0);
    if(!layers.length){
      const visible=s.hasLayers;
      text(visible?"No intersection here":"No visible layers",w/2,h/2-7,light,12,"center",600);
      text(visible?"Move the cut or switch axes":"Show a scan or the splint",w/2,h/2+11,muted,11,"center");
      return;
    }
    const scale=s.zoom*Math.min((x1-x0-16)/Math.max(dx,.05),(y1-y0-16)/Math.max(dy,.05));
    const cx=w/2-((s.focus?.[0]??midX)*scale),cy=h/2+((s.focus?.[1]??midY)*scale);
    const X=x=>cx+scale*x,Y=y=>cy-scale*y;
    s.plot={x0,x1,y0,y1,w,h,scale,cx,cy};
    ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();
    // One major division always matches the labelled bar. Grid origin stays
    // fixed in model space while scrolling and measuring.
    const step=interval(Math.min(46,w*.16)/scale),pitch=step*scale;
    const grid="#9abeda24";
    for(let x=x0+((cx-x0)%pitch+pitch)%pitch;x<=x1;x+=pitch){
      line(x,y0,x,y1,grid);line(x,y1-3,x,y1,"#a4bfd577");
    }
    for(let y=y0+((cy-y0)%pitch+pitch)%pitch;y<=y1;y+=pitch){
      line(x0,y,x1,y,grid);line(x0,y,x0+3,y,"#a4bfd577");
    }
    ctx.lineCap="round";
    for(const {points,color,role} of layers){
      ctx.beginPath();
      for(let i=0;i<points.length;i+=4){
        ctx.moveTo(X(points[i]),Y(points[i+1]));
        ctx.lineTo(X(points[i+2]),Y(points[i+3]));
      }
      ctx.strokeStyle=color;ctx.lineWidth=role==="design"?1.8:1.2;ctx.stroke();
    }

    const a=s.anchors[0],b=s.anchors[1]||s.hover;
    if(a&&b){
      line(X(a[0]),Y(a[1]),X(b[0]),Y(b[1]),"#06131f",3);
      line(X(a[0]),Y(a[1]),X(b[0]),Y(b[1]),mint,1.45);
    }
    for(const p of [a,b]){
      if(!p)continue;
      ctx.beginPath();ctx.arc(X(p[0]),Y(p[1]),p===s.hover?4:3.2,0,2*Math.PI);
      ctx.strokeStyle=mint;ctx.lineWidth=1.6;ctx.fillStyle="#0c2030";
      ctx.fill();ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle="#91b6d837";ctx.lineWidth=1;ctx.strokeRect(x0,y0,x1-x0,y1-y0);
    const foot=h-13;
    line(x0,foot+3,x0+pitch,foot+3,muted);
    for(const f of [0,.5,1]){
      const x=x0+pitch*f;line(x,foot+3,x,foot-(f===.5?0:3),muted);
    }
    text(+step.toPrecision(2)+" mm",x0+pitch+5,foot);
    const left=x0+pitch+5+ctx.measureText(+step.toPrecision(2)+" mm").width;
    const axes=xLabel+" →  "+yLabel+" ↑";
    text(axes,x1,foot,muted,10,"right");
    const right=x1-ctx.measureText(axes).width;
    const noSplint=s.hasDesign&&!layers.some(l=>l.role==="design");
    const hint=noSplint?"Scan only":s.zoom>1?"Right-click to fit":w>=330?"Click twice to measure":"Click to measure";
    const value=a&&b?Math.hypot(b[0]-a[0],b[1]-a[1]).toFixed(2)+" mm":a?"Pick end point":hint;
    text(value,(left+right)/2,foot,a?mint:light,a?11:10,"center",a?650:500);
  }

  // Project onto the nearest actual cut segment within a 5 CSS-pixel aperture.
  // The end point may lie in the middle of an edge, not just at mesh vertices.
  function pick(canvas,s,event,snap){
    const g=s.plot;
    if(!g)return null;
    const bounds=canvas.getBoundingClientRect();
    const px=event.clientX-bounds.left-canvas.clientLeft,py=event.clientY-bounds.top-canvas.clientTop;
    if(px<g.x0||px>g.x1||py<g.y0||py>g.y1)return null;
    const x=(px-g.cx)/g.scale,y=(g.cy-py)/g.scale;
    let best=[x,y],limit=(5/g.scale)**2;
    if(!snap||event.shiftKey)return best;
    for(const {points:p} of s.data.layers){
      for(let i=0;i<p.length;i+=4){
        const u=p[i],v=p[i+1],dx=p[i+2]-u,dy=p[i+3]-v;
        const t=Math.min(1,Math.max(0,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy)));
        const a=u+t*dx,b=v+t*dy,d=(x-a)**2+(y-b)**2;
        if(d<=limit){limit=d;best=[a,b]}
      }
    }
    return best;
  }

  function reset(s){
    s.zoom=1;s.focus=s.hover=null;s.anchors=[];
  }

  function init(canvas){
    const s={};
    states.set(canvas,s);reset(s);
    canvas.title=help;
    canvas.addEventListener("pointerdown",e=>{
      e.stopPropagation();
      if(e.button!==0)return;
      const p=pick(canvas,s,e,true);
      if(!p)return;
      e.preventDefault();
      if(s.anchors.length===2)s.anchors=[];
      s.anchors.push(p);s.hover=null;
      draw(canvas,s);
    });
    canvas.addEventListener("pointermove",e=>{
      if(s.anchors.length!==1||e.pointerType==="touch")return;
      s.hover=pick(canvas,s,e,true);
      draw(canvas,s);
    });
    canvas.addEventListener("pointerleave",()=>{
      if(s.hover){s.hover=null;draw(canvas,s)}
    });
    canvas.addEventListener("contextmenu",e=>{
      e.stopPropagation();e.preventDefault();reset(s);draw(canvas,s);
    });
    canvas.addEventListener("wheel",e=>{
      const p=pick(canvas,s,e,false);
      if(!p||!e.deltaY||e.ctrlKey)return;
      e.stopPropagation();e.preventDefault();
      const next=Math.min(32,Math.max(1,s.zoom*Math.exp(-Math.sign(e.deltaY)*.25)));
      if(next===s.zoom)return;
      const center=s.focus||[s.data.midX,s.data.midY];
      s.focus=next===1?null:p.map((v,i)=>v+(center[i]-v)*s.zoom/next);
      s.zoom=next;s.hover=null;draw(canvas,s);
    },{passive:false});
    if(typeof ResizeObserver!=="undefined"){
      new ResizeObserver(()=>draw(canvas,s)).observe(canvas);
    }
    return s;
  }

  function render(canvas,sections,clip,mesh){
    const s=states.get(canvas)||init(canvas);
    if(!clip){
      reset(s);s.mesh=s.data=s.plot=null;return;
    }
    const list=sections||[],roles=list.map(l=>l.role).join(",");
    if(!s.data||s.axis!==clip.axis||s.sign!==clip.sign||s.value!==clip.value||s.mesh!==mesh||s.roles!==roles)reset(s);
    s.axis=clip.axis;s.value=clip.value;s.sign=clip.sign;s.mesh=mesh;s.roles=roles;
    s.hasLayers=!!list.length;s.hasDesign=list.some(l=>l.role==="design");
    s.data=project(list,clip);
    draw(canvas,s);
  }
  return Object.freeze({render});
})();
if(typeof module!=="undefined")module.exports=CadSplintProfile;

