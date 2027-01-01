/* Offline orthographic mesh renderer. Positions are in metres, +Y is up.
   Camera projection is shared with the DOM labels and the CPU fallback. */
((root)=>{
'use strict';
const tau=2*Math.PI;
const add=(a,b)=>a.map((n,i)=>n+b[i]),mul=(v,n)=>v.map(x=>x*n);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function unit(v){return mul(v,1/(Math.hypot(...v)||1))}
const paint=new Map();
function rgb(c){
 if(Array.isArray(c))return c;
 if(!paint.has(c))paint.set(c,[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
 return paint.get(c);
}
function blend(a,b,t){return rgb(a).map((v,i)=>v+(rgb(b)[i]-v)*t)}
function light(c,n){
 const dot=-.46*n[0]+.83*n[1]+.31*n[2];
 const b=.715+.115*n[1]+.22*Math.max(0,dot)+.061*Math.abs(n[2]);
 return rgb(c).map((v,i)=>Math.min(255,v*b+[0,5,11][i]*(1-n[1])));
}
function spin(v,yaw,pitch){
 const a=Math.cos(pitch),b=Math.sin(pitch),c=Math.cos(yaw),d=Math.sin(yaw);
 const x=v[0],y=v[1]*a-v[2]*b,z=v[1]*b+v[2]*a;
 return [c*x+d*z,y,-d*x+c*z];
}
class Mesh {
 constructor(){this.points=[];this.origin=[0,0,0];this.turn=0}
 group(x,y,z,angle,build){
  const old=this.origin,rotation=this.turn;
  this.origin=add(old,spin([x,y,z],rotation,0));this.turn+=angle;
  build();this.turn=rotation;this.origin=old;
 }
 point(p){return add(this.origin,spin(p,this.turn,0))}
 write(v){this.points.push(...v[0],...v[1])}
 tri(a,b,c){this.write(a);this.write(b);this.write(c)}
 quad(a,b,c,d){this.tri(a,b,c);this.tri(a,c,d)}
 // A rounded bevel on the six faces keeps small ceramic components legible.
 box(x,y,z,w,h,d,color,r=0,pitch=0,yaw=0){
  const center=this.point([x,y,z]),extent=[w/2,h/2,d/2],a=this.turn+yaw;
  r=Math.min(r,...extent.map(v=>v*.98));
  const rot=v=>spin(v,a,pitch);
  const axis=extent.map(v=>r?[ -v,-v+r,v-r,v ]:[-v,v]);
  for(let side=0;side<3;side++)for(const sign of [-1,1]){
   const u=(side+1)%3,v=(side+2)%3;
   const grid=axis[u].map(i=>axis[v].map(j=>{
    const p=[];p[u]=i;p[v]=j;p[side]=sign*extent[side];
    const inner=p.map((val,k)=>Math.max(-extent[k]+r,Math.min(extent[k]-r,val)));
    const normal=r?unit(p.map((val,k)=>val-inner[k])):[0,1,2].map(k=>k===side?sign:0);
    const world=add(center,rot(add(inner,mul(normal,r))));
    return [world,light(color,rot(normal))];
   }));
   for(let i=1;i<grid.length;i++)for(let j=1;j<grid[i].length;j++){
    this.quad(grid[i-1][j-1],grid[i][j-1],grid[i][j],grid[i-1][j]);
   }
  }
 }
 rod(start,end,r,c,r2=r,sides=12){
  const a=this.point(start),b=this.point(end),axis=unit(b.map((v,i)=>v-a[i]));
  const tangent=unit(cross(axis,Math.abs(axis[1])>.9?[0,0,1]:[0,1,0])),bitangent=cross(axis,tangent);
  const low=light(c,mul(axis,-1)),high=light(c,axis);
  let prev;
  for(let i=0;i<=sides;i++){
   const t=tau*i/sides,n=add(mul(tangent,Math.cos(t)),mul(bitangent,Math.sin(t)));
   const p=add(a,mul(n,r)),q=add(b,mul(n,r2)),ink=light(c,n);
   if(prev){
    this.quad(prev[0],[p,ink],[q,ink],prev[1]);
    this.tri([a,low],[prev[0][0],low],[p,low]);
    this.tri([b,high],[prev[1][0],high],[q,high]);
   }
   prev=[[p,ink],[q,ink]];
  }
 }
 cylinder(x,y,z,r,h,c,r2=r,sides=20){this.rod([x,y-h/2,z],[x,y+h/2,z],r,c,r2,sides)}
 // Radial contact shadow, feathered into the floor without a texture or network assets.
 shadow(x,z,w,d,floor,shade,y=.008){
  const center=[this.point([x,y,z]),rgb(shade)];
  let last;
  for(let i=0;i<=28;i++){
   const a=tau*i/28;
   const next=[this.point([x+Math.cos(a)*w,y,z+Math.sin(a)*d]),light(floor,[0,1,0])];
   if(last)this.tri(center,last,next);
   last=next;
  }
 }
 data(){return new Float32Array(this.points)}
}
function camera(w,h,yaw,elevation,zoom=1,focusX,focusZ,plan){
 const s=Math.sin(yaw),c=Math.cos(yaw),a=Math.sin(elevation),b=Math.cos(elevation);
 // Editor plans start at the north-west corner. The original showcase is centred on zero.
 const width=plan?plan.width+.48:12.1,depth=plan?plan.depth+.48:9.4;
 focusX??=plan?plan.width/2:0;
 focusZ??=plan?plan.depth/2:0;
 const spanX=width*Math.abs(c)+depth*Math.abs(s);
 const spanY=(depth*Math.abs(c)+width*Math.abs(s))*a+(plan?2.55:2.3)*b;
 const scale=Math.min(w/(spanX+.82),h/(spanY+.66))*zoom;
 const ox=w/2-(focusX*c-focusZ*s)*scale,oy=h/2+(.79*b-(focusX*s+focusZ*c)*a)*scale;
 // Centre the depth range too, so the full diagonal of a 30 x 30 m plan fits WebGL's clip volume.
 const offset=plan?-(plan.width*s+plan.depth*c)*b/2:0;
 const rows=[[c*scale,0,-s*scale,ox],[s*a*scale,-b*scale,c*a*scale,oy],[s*b,a,c*b,offset]];
 function project(x,y,z){return [ox+(x*c-z*s)*scale,oy+((x*s+z*c)*a-y*b)*scale,(x*s+z*c)*b+y*a+offset]}
 function floor(x,y){
  const u=(x-ox)/scale,v=(y-oy)/scale/a;
  return [c*u+s*v,-s*u+c*v];
 }
 return {w,h,rows,project,floor,scale};
}
// Small depth-buffered rasterizer for workstations without WebGL.
function raster(data,cam,out){
 const {w,h,rows}=cam,buf=out||new Uint8ClampedArray(w*h*4),depth=new Float32Array(w*h);
 depth.fill(-100);buf.fill(0);
 const p=new Float32Array(9);
 for(let k=0;k<data.length;k+=18){
  for(let i=0;i<3;i++){
   const q=k+6*i;
   for(let j=0;j<3;j++){
    const a=rows[j];p[3*i+j]=a[0]*data[q]+a[1]*data[q+1]+a[2]*data[q+2]+a[3];
   }
  }
  const x=p[0],y=p[1],u=p[3]-x,v=p[4]-y,r=p[6]-x,s=p[7]-y,det=u*s-r*v;
  if(Math.abs(det)<.00001)continue;
  const x1=Math.max(0,Math.ceil(Math.min(x,p[3],p[6]))),x2=Math.min(w-1,Math.max(x,p[3],p[6]));
  const y1=Math.max(0,Math.ceil(Math.min(y,p[4],p[7]))),y2=Math.min(h-1,Math.max(y,p[4],p[7]));
  for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
   const f=((i-x)*s-(j-y)*r)/det,g=((j-y)*u-(i-x)*v)/det,t=1-f-g;
   if(t<-.0001||f<-.0001||g<-.0001)continue;
   const n=j*w+i,z=t*p[2]+f*p[5]+g*p[8];
   if(depth[n]>z)continue;
   depth[n]=z;
   for(let ch=0;ch<3;ch++)buf[4*n+ch]=t*data[k+3+ch]+f*data[k+9+ch]+g*data[k+15+ch];
   buf[4*n+3]=255;
  }
 }
 return buf;
}
function renderer(canvas,data){
 const gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
 if(!gl){
  const ctx=canvas.getContext('2d');
  return {gpu:false,draw(cam){const img=ctx.createImageData(cam.w,cam.h);raster(data,cam,img.data);ctx.putImageData(img,0,0)}};
 }
 const program=gl.createProgram();
 function shader(type,src){
  const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  gl.attachShader(program,s);gl.deleteShader(s);
 }
 shader(gl.VERTEX_SHADER,'attribute vec3 pos,ink;uniform vec4 rowX,rowY,rowZ;uniform vec2 size;varying vec3 color;void main(){vec4 p=vec4(pos,1.0);color=ink/255.0;gl_Position=vec4(2.0*dot(rowX,p)/size.x-1.0,1.0-2.0*dot(rowY,p)/size.y,-dot(rowZ,p)/25.0,1.0);}');
 shader(gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 color;void main(){gl_FragColor=vec4(color,1.0);}');
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 const buffer=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 for(const [name,off] of [['pos',0],['ink',12]]){
  const at=gl.getAttribLocation(program,name);gl.vertexAttribPointer(at,3,gl.FLOAT,false,24,off);gl.enableVertexAttribArray(at);
 }
 const uniforms=['rowX','rowY','rowZ','size'].map(k=>gl.getUniformLocation(program,k));
 return {gpu:true,update(from,to){
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER,from*data.BYTES_PER_ELEMENT,data.subarray(from,to));
 },dispose(){
  gl.deleteBuffer(buffer);
  gl.deleteProgram(program);
  // A layout edit may remount the same connected canvas immediately.
  if(!canvas.isConnected)gl.getExtension('WEBGL_lose_context')?.loseContext();
 },draw(cam){
  gl.viewport(0,0,cam.w,cam.h);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform2f(uniforms[3],cam.w,cam.h);
  for(let j=0;j<3;j++)gl.uniform4fv(uniforms[j],cam.rows[j]);
  gl.drawArrays(gl.TRIANGLES,0,data.length/6);
 }};
}
const api={Mesh,camera,renderer,raster,blend};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChairRender=api;
})(globalThis);
