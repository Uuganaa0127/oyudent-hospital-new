"use strict";
// Orthographic camera. World coordinates, picking and the scale bar all use mm.
const CadView=(()=>{
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  function bounds(mesh){
    const v=mesh.vertices,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<v.length;i++){
      const j=i%3;lo[j]=Math.min(v[i],lo[j]);hi[j]=Math.max(v[i],hi[j]);
    }
    const size=hi.map((x,i)=>x-lo[i]);
    return {lo,hi,size,span:Math.max(...size),center:hi.map((x,i)=>(x+lo[i])*.5)};
  }
  function basis(yaw,tilt){
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.sin(tilt),b=Math.cos(tilt);
    return [[c,s,0],[-s*a,c*a,b],[s*b,-c*b,a]];
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  // Intersect a parallel ray with the projected triangles in camera order.
  function hit(mesh,origin,rows,best=-Infinity,clip=null,detail=null){
    const {vertices:v,triangles:t}=mesh,[x,y,n]=rows;
    const u=dot(x,origin),w=dot(y,origin);
    let point=null;
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const ax=x[0]*v[a]+x[1]*v[a+1]-u,bx=x[0]*v[b]+x[1]*v[b+1]-u,cx=x[0]*v[c]+x[1]*v[c+1]-u;
      if(Math.min(ax,bx,cx)>0||Math.max(ax,bx,cx)<0)continue;
      const ay=y[0]*v[a]+y[1]*v[a+1]+y[2]*v[a+2]-w,by=y[0]*v[b]+y[1]*v[b+1]+y[2]*v[b+2]-w,
        cy=y[0]*v[c]+y[1]*v[c+1]+y[2]*v[c+2]-w;
      if(Math.min(ay,by,cy)>0||Math.max(ay,by,cy)<0)continue;
      const d=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
      if(Math.abs(d)<1e-12)continue;
      const p=(bx*cy-by*cx)/d,q=(cx*ay-cy*ax)/d,r=1-p-q;
      if(Math.min(p,q,r)<-1e-6)continue;
      const h=[0,1,2].map(j=>p*v[a+j]+q*v[b+j]+r*v[c+j]);
      if(clip&&(h[clip.axis]-clip.value)*clip.sign>0)continue;
      if(dot(n,h)>best){
        point=h;best=dot(n,h);
        if(detail)detail.vertex=p>=q&&p>=r?t[i]:q>=r?t[i+1]:t[i+2];
      }
    }
    return point;
  }
  function heat(value,mode){
    if(!Number.isFinite(value))return [.37,.45,.53];
    const t=mode==="fit"||mode==="relief"?1-value/.5:mode==="lift"?1-value:mode==="survey"?1-value/.8:mode==="wall"||mode==="near"?value/2:(value+.2)/1.2;
    const stops=[[.97,.25,.28],[1,.72,.15],[.14,.88,.66],[.1,.68,.96],[.29,.32,.86]];
    const pos=clamp(t,0,1)*4,i=Math.min(3,Math.floor(pos));
    return stops[i].map((v,j)=>v+(pos-i)*(stops[i+1][j]-v));
  }
  function colorAt(layer,i){
    const {mesh,role,map}=layer;
    if(layer.mask?.[i>>1])return [.91,.43,.98];
    if(map?.mode==="cut")return heat(map.values[i]/Math.max(map.max,1e-7),"lift");
    if(map?.mode==="rescan")return heat(map.values[i]/(4*map.tolerance),"fit");
    if(map)return heat(map.values[i],map.mode);
    if(role==="design"){
      if(layer.splint)return layer.ivory?[.94,.93,.85]:[.25,.79,.89];
      if(layer.ivory)return [.99,.91,.76];
      if(mesh.moving?.[i]===1)return [.91,.52,.56];
      if(mesh.moving?.[i]===2)return [.7,.77,.86];
      return [.24,.86,.81];
    }
    if(role==="opposing")return [.56,.68,.94];
    if(mesh.rgb){
      const d=mesh.rgb.BYTES_PER_ELEMENT===1?255:1;
      return [mesh.rgb[i*3]/d,mesh.rgb[i*3+1]/d,mesh.rgb[i*3+2]/d];
    }
    return mesh.moving?.[i]===1?[.84,.51,.52]:[.95,.9,.8];
  }

  // Screen-space contact shading uses actual scene depth in millimetres.
  const vertex=`#version 300 es
    layout(location=0) in vec3 pos;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 tint;
    uniform mat3 rotation;
    uniform vec3 center;
    uniform vec2 scale,offset;
    uniform vec4 plane;
    out float cut;
    out vec3 color,dir;
    void main(){
      vec3 p=rotation*(pos-center);
      gl_Position=vec4(p.xy*scale+offset,-p.z/512.,1.);
      dir=rotation*normal;color=tint;cut=dot(plane,vec4(pos,1.));
    }`;
  const fragment=`#version 300 es
    precision highp float;
    in vec3 color,dir;
    in float cut;
    uniform float opacity,shine;
    out vec4 pixel;
    void main(){
      if(cut>0.)discard;
      vec3 n=normalize(dir);
      if(n.z<0.)n=-n;
      float key=max(0.,dot(n,normalize(vec3(-.42,.64,.71))));
      float fill=max(0.,dot(n,normalize(vec3(.76,.32,.44))));
      float light=.43+.47*key+.19*fill+.09*n.z;
      float rim=pow(1.-abs(n.z),3.);
      float spec=pow(max(0.,dot(n,normalize(vec3(-.25,.39,.92)))),46.);
      spec+=.6*pow(max(0.,dot(n,normalize(vec3(.52,.25,.8)))),60.);
      vec3 body=color*light+vec3(.04,.085,.13)*(1.-key);
      pixel=vec4(body+vec3(.15,.22,.26)*rim+spec*shine,opacity);
    }`;
  const quad=`#version 300 es
    out vec2 uv;
    void main(){
      uv=vec2(gl_VertexID==2?2.:0.,gl_VertexID==1?2.:0.);
      gl_Position=vec4(uv*2.-1.,0.,1.);
    }`;
  const shade=`#version 300 es
    precision highp float;
    precision highp sampler2D;
    uniform sampler2D rgb,zbuf;
    uniform vec2 stepMM;
    in vec2 uv;out vec4 pixel;
    void main(){
      vec4 base=texture(rgb,uv);
      if(base.a==0.){pixel=base;return;}
      float z=texture(zbuf,uv).x;
      float shadow=0.;
      vec2 dir=vec2(1.,0.);
      for(int i=0;i<12;i++){
        float r=.09+.15*float(i);
        vec2 off=stepMM*dir*r;
        float a=(z-texture(zbuf,uv+off).x)*1024.;
        float b=(z-texture(zbuf,uv-off).x)*1024.;
        float ca=clamp(a/r,-1.,1.)*(1.-smoothstep(1.,5.,a));
        float cb=clamp(b/r,-1.,1.)*(1.-smoothstep(1.,5.,b));
        shadow+=max(0.,ca+cb);
        dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
      }
      pixel=vec4(base.rgb*max(.48,1.-shadow*.048),base.a);
    }`;
  function webgl(gl){
    function program(v,f){
      const p=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
        const s=gl.createShader(type);
        gl.shaderSource(s,src);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      return p;
    }
    const main=program(vertex,fragment),post=program(quad,shade),cache=new Map();
    const frame=gl.createFramebuffer(),textures=[gl.createTexture(),gl.createTexture()];
    let dims;
    function target(w,h){
      gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
      if(dims===w+"x"+h)return;
      dims=w+"x"+h;
      textures.forEach((t,i)=>{
        gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texImage2D(gl.TEXTURE_2D,0,i?gl.DEPTH_COMPONENT24:gl.RGBA8,w,h,0,
          i?gl.DEPTH_COMPONENT:gl.RGBA,i?gl.UNSIGNED_INT:gl.UNSIGNED_BYTE,null);
        for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
        for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,i?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
      });
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Depth target unavailable");
    }
    function buffers(layer){
      const {mesh,role,map,ivory,mask}=layer;
      let entry=cache.get(role);
      if(!entry){
        entry={vao:gl.createVertexArray(),buffers:Array.from({length:4},()=>gl.createBuffer())};
        cache.set(role,entry);
      }
      gl.bindVertexArray(entry.vao);
      const put=(i,data)=>{
        gl.bindBuffer(gl.ARRAY_BUFFER,entry.buffers[i]);
        gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,0,0);
      };
      if(entry.mesh!==mesh){
        put(0,mesh.vertices);put(1,mesh.normals);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,entry.buffers[3]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.triangles,gl.STATIC_DRAW);
      }
      if(entry.mesh!==mesh||entry.map!==map||entry.ivory!==ivory||entry.mask!==mask){
        const cols=new Float32Array(mesh.vertices.length);
        for(let i=0;i<cols.length;i+=3)cols.set(colorAt(layer,i/3),i);
        put(2,cols);
      }
      Object.assign(entry,{mesh,map,ivory,mask});
    }
    return ({w,h,s,ox,oy,rows,center,layers,clip})=>{
      for(const [key,entry] of cache)if(!layers.some(l=>l.role===key)){
        for(const b of entry.buffers)gl.deleteBuffer(b);
        gl.deleteVertexArray(entry.vao);cache.delete(key);
      }
      target(w,h);
      gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
      gl.useProgram(main);
      const loc=k=>gl.getUniformLocation(main,k);
      gl.uniformMatrix3fv(loc("rotation"),false,[0,1,2].flatMap(i=>rows.map(r=>r[i])));
      gl.uniform3fv(loc("center"),center);
      gl.uniform2f(loc("scale"),2*s/w,2*s/h);
      gl.uniform2f(loc("offset"),2*ox/w,-2*oy/h);
      const plane=[0,0,0,0];
      if(clip){plane[clip.axis]=clip.sign;plane[3]=-clip.value*clip.sign}
      gl.uniform4fv(loc("plane"),plane);
      for(const l of [...layers].sort((a,b)=>b.opacity-a.opacity)){
        buffers(l);
        gl.uniform1f(loc("opacity"),l.opacity);
        gl.uniform1f(loc("shine"),l.map?.04:l.role==="design"?.24:.12);
        const draw=()=>gl.drawElements(gl.TRIANGLES,l.mesh.triangles.length,gl.UNSIGNED_INT,0);
        if(l.opacity<1){
          gl.colorMask(false,false,false,false);draw();gl.colorMask(true,true,true,true);
          gl.depthFunc(gl.EQUAL);gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        }
        draw();gl.disable(gl.BLEND);gl.depthFunc(gl.LESS);
      }
      gl.bindVertexArray(null);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);
      gl.useProgram(post);
      textures.forEach((tex,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.uniform1i(gl.getUniformLocation(post,i?"zbuf":"rgb"),i);
      });
      gl.uniform2f(gl.getUniformLocation(post,"stepMM"),s/w,s/h);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
  }
  // CPU rasterization is available on machines without WebGL 2.
  function software(ctx){
    return ({w,h,s,ox,oy,rows,center,layers,clip})=>{
      const frame=ctx.createImageData(w,h),depth=new Float32Array(w*h).fill(-Infinity);
      for(const l of [...layers].sort((a,b)=>b.opacity-a.opacity)){
        const {vertices:v,normals:n,triangles:t}=l.mesh,p=new Float32Array(v.length*2);
        for(let j=0;j<v.length;j+=3){
          const q=2*j,d=[v[j]-center[0],v[j+1]-center[1],v[j+2]-center[2]];
          p[q]=w/2+ox+s*dot(rows[0],d);p[q+1]=h/2+oy-s*dot(rows[1],d);p[q+2]=dot(rows[2],d);
          const normal=n.subarray(j,j+3),sign=dot(rows[2],normal)<0?-1:1;
          const lit=.55+.55*Math.max(0,sign*(.77*dot(rows[2],normal)+.52*dot(rows[1],normal)-.36*dot(rows[0],normal)));
          const color=colorAt(l,j/3);
          for(let k=0;k<3;k++)p[q+3+k]=color[k]*255*lit;
        }
        const front=new Float32Array(depth);
        for(let i=0;i<t.length;i+=3){
          const a=6*t[i],b=6*t[i+1],c=6*t[i+2],x=p[a],y=p[a+1],u=p[b]-x,r=p[b+1]-y,m=p[c]-x,n=p[c+1]-y;
          const det=u*n-r*m;if(Math.abs(det)<1e-7)continue;
          const x1=Math.max(0,Math.ceil(Math.min(x,p[b],p[c]))),x2=Math.min(w-1,Math.max(x,p[b],p[c]));
          const y1=Math.max(0,Math.ceil(Math.min(y,p[b+1],p[c+1]))),y2=Math.min(h-1,Math.max(y,p[b+1],p[c+1]));
          for(let iy=y1;iy<=y2;iy++)for(let ix=x1;ix<=x2;ix++){
            const k=iy*w+ix,B=((ix-x)*n-(iy-y)*m)/det,C=((iy-y)*u-(ix-x)*r)/det,A=1-B-C;
            if(Math.min(A,B,C)<-1e-6)continue;
            const z=A*p[a+2]+B*p[b+2]+C*p[c+2];
            if(z<=front[k])continue;
            if(clip&&(A*v[a/2+clip.axis]+B*v[b/2+clip.axis]+C*v[c/2+clip.axis]-clip.value)*clip.sign>0)continue;
            front[k]=z;
            for(let j=3;j<6;j++)frame.data[k*4+j-3]=(A*p[a+j]+B*p[b+j]+C*p[c+j])*l.opacity+
              (1-l.opacity)*frame.data[k*4+j-3];
            frame.data[k*4+3]=Math.max(frame.data[k*4+3],l.opacity*255);
          }
        }
        depth.set(front);
      }
      ctx.putImageData(frame,0,0);
    };
  }
  function create(canvas,overlay){
    const gl=canvas.getContext("webgl2",{alpha:true,antialias:false,premultipliedAlpha:true});
    let render=gl?webgl(gl):software(canvas.getContext("2d"));
    const ctx=overlay.getContext("2d");
    const cam={center:[0,0,0],yaw:.26,tilt:.79,zoom:1,x:0,y:0,span:32};
    let layers=[],clip=null,s=1,width,height,rows,detail={},pending=false;
    function fit(mesh,factor=1){
      const b=bounds(mesh);
      Object.assign(cam,{center:b.center,span:b.span*factor,zoom:1,x:0,y:0});
    }
    const project=p=>{
      const d=p.map((v,i)=>v-cam.center[i]);
      return [width/2+cam.x+s*dot(rows[0],d),height/2+cam.y-s*dot(rows[1],d)];
    };
    function pick(x,y,role){
      const origin=cam.center.map((v,i)=>v+((x-width/2-cam.x)*rows[0][i]-(y-height/2-cam.y)*rows[1][i])/s);
      let result=null,best=-Infinity;
      for(const l of layers){
        if(role&&role!==l.role)continue;
        const detail={},p=hit(l.mesh,origin,rows,best,clip,detail);
        if(p){result={point:p,role:l.role,vertex:detail.vertex};best=dot(rows[2],p)}
      }
      return result;
    }
    function line(points,color,weight=2,closed=false,dots=0){
      if(!points?.length)return;
      ctx.lineWidth=weight;ctx.lineJoin="round";ctx.strokeStyle=color;ctx.beginPath();
      for(const p of points)ctx.lineTo(...project(p));
      if(closed)ctx.closePath();
      ctx.stroke();
      for(let i=0;dots&&i<points.length;i+=dots){
        ctx.beginPath();ctx.arc(...project(points[i]),3.7,0,2*Math.PI);
        ctx.fillStyle=color;ctx.fill();ctx.strokeStyle="#13273a";ctx.lineWidth=1.3;ctx.stroke();
      }
    }
    function annotate(){
      const {ring,sites,manual,ruler,sections}=detail;
      if(detail.border?.length){
        const {border,closed,hot}=detail;
        line(border,"#1b303e",5,closed);
        line(border,closed?"#ffd57e":"#65ffee",2.5,closed);
        for(let i=0;i<border.length;i++){
          const [x,y]=project(border[i]),r=hot===i?6:i===0?5:3.7;
          ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
          ctx.fillStyle=hot===i?"#ff9859":i===0?"#58f4d3":"#fff4c9";ctx.fill();
          ctx.strokeStyle="#172938";ctx.lineWidth=1.4;ctx.stroke();
        }
      }
      if(detail.highlights?.length){
        for(const {point,color,radius} of detail.highlights){
          const [x,y]=project(point);
          ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);
          ctx.strokeStyle="#1b2736";ctx.lineWidth=4;ctx.stroke();
          ctx.strokeStyle=color;ctx.lineWidth=2.3;ctx.stroke();
          ctx.beginPath();ctx.arc(x,y,1.6,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
        }
      }
      if(detail.donor){
        line(detail.donor,"#173041",5,true);
        line(detail.donor,"#68f2fc",2,true,1);
      }
      if(detail.reference){
        line(detail.reference,"#151f2d",5,true);
        line(detail.reference,"#68f2fc",3,true);
      }
      if(ring){
        line(ring,"#23414c",4,true);
        line(ring,"#ffcc70",2,true,detail.handles?6:0);
      }
      if(detail.sector){
        const [x,y]=project(detail.sector);
        ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fillStyle="#42beff";ctx.fill();ctx.lineWidth=2;ctx.strokeStyle="#142c45";ctx.stroke();
      }
      line(sites,"#ffcb62",2,false,1);line(manual,"#fc8d55",2,false,1);
      if(detail.labels?.length){
        ctx.save();ctx.font="600 11px Segoe UI, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
        const placed=[];
        for(const {point,text,active} of detail.labels){
          const [x,y]=project(point);
          if(x<0||x>width||y<0||y>height)continue;
          const u=clamp(x,24,width-24);
          let top=clamp(y-52,67,height-95);
          while(placed.some(([a,b])=>Math.abs(a-u)<44&&Math.abs(b-top)<23))top+=24;
          if(top>height-70)continue;
          placed.push([u,top]);
          const c=active?"#ffe09a":text.startsWith("S")?"#accefa":"#77ecdb";
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,top);ctx.lineWidth=1;ctx.strokeStyle="#173243";ctx.stroke();
          ctx.beginPath();ctx.roundRect(u-20,top-10,40,20,5);ctx.fillStyle=c;ctx.fill();
          ctx.fillStyle="#0e2535";ctx.fillText(text,u,top);
        }
        ctx.restore();
      }
      for(const {lines,color} of sections||[]){
        ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle=color;
        for(const [p,q] of lines){ctx.moveTo(...project(p));ctx.lineTo(...project(q))}
        ctx.stroke();
      }
      if(ruler?.length){
        line(ruler,"#12243b",5);line(ruler,"#fff",2,false,1);
        if(ruler.length===2){
          const [a,b]=ruler,[x,y]=project(a.map((v,i)=>(v+b[i])*.5));
          const mm=Math.hypot(...a.map((v,i)=>v-b[i])).toFixed(2)+" mm";
          ctx.fillStyle="#102335";ctx.beginPath();ctx.roundRect(x-40,y-33,80,24,5);ctx.fill();
          ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="600 12px Segoe UI";ctx.fillText(mm,x,y-17);
        }
      }
      const mm=10**Math.floor(Math.log10(86/s)),unit=[5,2,1].find(n=>n*mm*s<=86)*mm;
      const y=height-30,x=24;
      ctx.strokeStyle="#b4c2d1";ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(x,y-5);ctx.lineTo(x,y);
      ctx.lineTo(x+unit*s,y);ctx.lineTo(x+unit*s,y-5);ctx.stroke();
      ctx.fillStyle="#b4c2d1";ctx.textAlign="left";ctx.font="12px Segoe UI";ctx.fillText(+unit.toPrecision(3)+" mm",x,y-11);
      const cx=width-53,cy=height-54;
      for(let i=0;i<3;i++){
        const c=["#ff968b","#54dfbc","#80b8ff"][i],dx=rows[0][i],dy=-rows[1][i];
        ctx.strokeStyle=ctx.fillStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cx,cy);
        ctx.lineTo(cx+dx*26,cy+dy*26);ctx.stroke();ctx.textAlign="center";ctx.font="600 11px Segoe UI";
        ctx.fillText("XYZ"[i],cx+dx*36,cy+dy*36+4);
      }
    }
    function draw(){
      pending=false;
      width=canvas.clientWidth;height=canvas.clientHeight;
      if(!width||!height){
        // Hidden auxiliary windows should not keep the last patient's
        // geometry or a full-resolution render target resident on the GPU.
        if(!layers.length){
          for(const target of [canvas,overlay])if(target.width>1||target.height>1){target.width=1;target.height=1}
          if(gl&&!gl.isContextLost())render({w:1,h:1,s:1,ox:0,oy:0,rows:basis(0,0),center:[0,0,0],layers:[],clip:null});
        }
        return;
      }
      const d=gl?Math.min(2,Math.max(1.2,window.devicePixelRatio),Math.sqrt(4500000/(width*height))):1,w=Math.round(width*d),h=Math.round(height*d);
      for(const target of [canvas,overlay])if(target.width!==w||target.height!==h){target.width=w;target.height=h}
      s=Math.min(width*.85,height*1.04)*cam.zoom/cam.span;
      rows=basis(cam.yaw,cam.tilt);
      render({w,h,s:s*d,ox:cam.x*d,oy:cam.y*d,rows,center:cam.center,layers,clip});
      ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,width,height);annotate();
    }
    function update(next){
      if(next){layers=next.layers;clip=next.clip;detail=next}
      if(!pending){pending=true;requestAnimationFrame(draw)}
    }
    canvas.addEventListener("webglcontextlost",event=>event.preventDefault());
    canvas.addEventListener("webglcontextrestored",()=>{render=webgl(gl);update()});
    new ResizeObserver(()=>update()).observe(canvas);
    return {cam,fit,update,pick,project,get scale(){return s},gpu:!!gl};
  }
  return {create,hit,basis,bounds,heat};
})();
if(typeof module!=="undefined")module.exports=CadView;
