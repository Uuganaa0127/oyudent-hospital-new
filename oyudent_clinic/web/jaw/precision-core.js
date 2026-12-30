'use strict';
// All model coordinates are in the unmodified input frame. No fitting,
// recentering one arch independently, synthetic hole filling or normal repair.
((root)=>{
  const binaryLimit=32*1024*1024, textLimit=12*1024*1024, maxFaces=660000;
  function check(value,code='format'){if(!value)throw new Error(code)}
  function parse(buffer){
    check(buffer instanceof ArrayBuffer && buffer.byteLength>0);
    check(buffer.byteLength<=binaryLimit,'size');
    const v=new DataView(buffer);
    const count=v.byteLength>=84?v.getUint32(80,true):0;
    const binary=count>0&&84+count*50===v.byteLength;
    let points,i=0,skipped=0;
    // Repeated vertices and zero-area triangles are never used as landmarks.
    function face(t){
      const [a,b,c,d,e,f,g,h,j]=t;
      check(t.every(x=>Number.isFinite(x)&&Math.abs(x)<1e6),'coordinate');
      const x=d-a,y=e-b,z=f-c,u=g-a,w=h-b,r=j-c;
      if((y*r-z*w)**2+(z*u-x*r)**2+(x*w-y*u)**2<1e-24){skipped++;return}
      points.set(t,i);i+=9;
    }
    if(binary){
      check(count<=maxFaces,'size');points=new Float64Array(count*9);
      const t=new Array(9);
      for(let f=0;f<count;f++){
        for(let k=0;k<9;k++)t[k]=v.getFloat32(96+50*f+4*k,true);
        face(t);
      }
    }else{
      check(v.byteLength<=textLimit,'size');
      const s=new TextDecoder().decode(buffer);
      check(/^\s*solid\b/i.test(s)&&!s.includes('\0'));
      const n=(s.match(/\bfacet\b/ig)||[]).length;
      check(n>0&&n<=maxFaces);points=new Float64Array(n*9);
      const tok=s.match(/\S+/g);let m=0;
      const literal=word=>check(tok[m++]?.toLowerCase()===word);
      function num(){
        const raw=tok[m++];
        check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw));
        const val=Number(raw);check(Number.isFinite(val));return val;
      }
      literal('solid');
      while(m<tok.length&&tok[m].toLowerCase()!=='facet')m++;
      for(let f=0;f<n;f++){
        literal('facet');literal('normal');num();num();num();
        literal('outer');literal('loop');
        const t=[];
        for(let k=0;k<3;k++){literal('vertex');t.push(num(),num(),num())}
        literal('endloop');literal('endfacet');face(t);
      }
      literal('endsolid');
      check(!tok.slice(m).some(w=>/^(solid|vertex|endsolid|outer|endfacet|endloop)$/i.test(w)));
    }
    check(i>0,'empty');
    return {points:points.subarray(0,i),skipped};
  }
  function axes(direction='+Z',tiltX=0,tiltY=0){
    check(/^[+-][XYZ]$/.test(direction)&&[tiltX,tiltY].every(x=>Number.isFinite(x)&&Math.abs(x)<=75),'axis');
    const sign=direction[0]==='+'?1:-1,index='XYZ'.indexOf(direction[1]);
    const u=[0,0,0],v=[0,0,0],n=[0,0,0];n[index]=sign;
    u[(index+1)%3]=1;v[(index+2)%3]=sign;
    // Fixed order: rotate n towards u, then towards v in the new frame.
    for(const [vector,angle] of [[u,tiltX],[v,tiltY]]){
      const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
      for(let k=0;k<3;k++)[vector[k],n[k]]=[vector[k]*c-n[k]*s,n[k]*c+vector[k]*s];
    }
    return [u,v,n];
  }
  function project({points},basis){
    const a=new Float64Array(points.length);
    let lo=Infinity,hi=-Infinity,bottom=Infinity,top=-Infinity;
    for(let i=0;i<points.length;i+=3){
      const x=points[i],y=points[i+1],z=points[i+2];
      for(let j=0;j<3;j++){
        const b=basis[j];
        a[i+j]=x*b[0]+y*b[1]+z*b[2];
      }
      lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i]);
      bottom=Math.min(bottom,a[i+1]);top=Math.max(top,a[i+1]);
    }
    return {a,lo,hi,bottom,top};
  }
  function raster({a},grid,front){
    const {step,x0,y0,width,height}=grid;
    const depth=new Float64Array(width*height).fill(NaN);
    let budget=120000000;
    for(let i=0;i<a.length;i+=9){
      const x=(a[i]-x0)/step,y=(a[i+1]-y0)/step;
      const x1=(a[i+3]-x0)/step,y1=(a[i+4]-y0)/step;
      const x2=(a[i+6]-x0)/step,y2=(a[i+7]-y0)/step;
      const ax=x1-x,ay=y1-y,bx=x2-x,by=y2-y,det=ax*by-ay*bx;
      if(Math.abs(det)<1e-10)continue;
      const l=Math.max(0,Math.ceil(Math.min(x,x1,x2)-1e-9)),r=Math.min(width-1,Math.floor(Math.max(x,x1,x2)+1e-9));
      const t=Math.max(0,Math.ceil(Math.min(y,y1,y2)-1e-9)),b=Math.min(height-1,Math.floor(Math.max(y,y1,y2)+1e-9));
      if(l>r||t>b)continue;
      budget-=(r-l+1)*(b-t+1);check(budget>=0,'complex');
      const z=a[i+2],az=a[i+5]-z,bz=a[i+8]-z;
      for(let j=t;j<=b;j++){
        for(let k=l;k<=r;k++){
          const u=((k-x)*by-(j-y)*bx)/det;
          if(u< -1e-9||u>1+1e-9)continue;
          const v=(ax*(j-y)-ay*(k-x))/det;
          if(v< -1e-9||u+v>1+1e-9)continue;
          const id=j*width+k,d=z+u*az+v*bz;
          if(Number.isNaN(depth[id])||(front?d>depth[id]:d<depth[id]))depth[id]=d;
        }
      }
    }
    return depth;
  }
  function scan(source,other,{resolution=640,direction='+Z',tiltX=0,tiltY=0}={}){
    check(Number.isInteger(resolution)&&resolution>=4&&resolution<=1250,'grid');
    const basis=axes(direction,tiltX,tiltY),front=project(source,basis);
    const dx=front.hi-front.lo,dy=front.top-front.bottom;
    const step=Math.max(dx,dy)/resolution;
    check(step>1e-8&&step<=2000/resolution&&Math.min(dx,dy)>=step,'extent');
    const width=Math.round(dx/step),height=Math.round(dy/step);
    const x0=(front.hi+front.lo-(width-1)*step)/2,y0=(front.bottom+front.top-(height-1)*step)/2;
    const g={width,height,x0,y0,step,basis,direction,tiltX,tiltY,resolution};
    g.front=raster(front,g,true);
    check(g.front.some(Number.isFinite),'extent');
    g.back=other?raster(project(other,basis),g,false):null;
    return g;
  }
  function sample(g,col,row,back=false){
    if(!Number.isInteger(col)||!Number.isInteger(row)||col<0||row<0||col>=g.width||row>=g.height)return null;
    const id=row*g.width+col;
    const z=(back?g.back:g.front)?.[id];if(!Number.isFinite(z))return null;
    const [a,b,n]=g.basis,x=g.x0+col*g.step,y=g.y0+row*g.step;
    return [0,1,2].map(k=>x*a[k]+y*b[k]+z*n[k]);
  }
  const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]));
  // Keep numerical roundoff at exact equality out of the negative class.
  const gap=(g,id)=>{const d=g.back?.[id]-g.front[id];return Math.abs(d)<1e-9?0:d};
  function stats(g,band,shift=0){
    check(Number.isFinite(band)&&band>=0&&Number.isFinite(shift));
    let hit=0,count=0,cross=0,near=0,sum=0,min=Infinity,max=-Infinity;
    for(let i=0;i<g.front.length;i++){
      if(!Number.isFinite(g.front[i]))continue;
      hit++;
      const d=gap(g,i)+shift;
      if(!Number.isFinite(d))continue;
      count++;sum+=d;min=Math.min(d,min);max=Math.max(d,max);
      if(d< -1e-9)cross++;else if(d<=band+1e-9)near++;
    }
    const da=g.step*g.step;
    return {hit,count,area:count*da,negative:cross*da,near:near*da,coverage:hit?count/hit:0,
      mean:count?sum/count:null,min:count?min:null,max:count?max:null};
  }
  // Two independently sampled analytic surfaces, deliberately not patient scans.
  function example(){
    const a=[],b=[];
    for(const sign of [-1,1]){
      for(let k=0;k<7;k++){
        const x0=[3.5,10.15,16.1,20.65,23.25,24.45,25][k];
        const y0=[-22,-20.65,-16.5,-10,-2,7,17][k];
        const angle=[0,.33,.78,1.11,1.4,1.54,1.65][k];
        const rx=[3.22,3.08,3.38,3.9,4,4.77,4.72][k],ry=[3.6,3.7,3.85,4.1,4.5,5,5.15][k];
        const steps=32,rows=[];
        for(let j=0;j<=steps;j++){
          const pts=[];
          for(let i=0;i<=steps;i++){
            const u=2*i/steps-1,v=2*j/steps-1;
            const x=sign*(x0+rx*u*Math.cos(angle)-ry*v*Math.sin(angle));
            const y=y0+rx*u*Math.sin(angle)+ry*v*Math.cos(angle);
            const pit=(u,v)=>Math.exp(-u*u-v*v);
            const cusp=k<2?1.7*pit(u,v*3):k===2?1.8*pit(u*2,v*2):
              1.25*pit((Math.abs(u)-.46)*3,(Math.abs(v)-.44)*3);
            const z=1.4+cusp-2.5*(u**4+v**4)+1.25*(y/22)**2;
            const off=.025+.15*(u-.23)**2+.38*(v+.2)**2+.035*k+.002*x-(k===4&&sign<0 ? .26 : 0);
            pts.push({x,y,z,d:z+off,valid:u**4+v**4<1});
          }
          rows.push(pts);
        }
        function triangle(...pts){
          if(!pts.every(p=>p.valid))return;
          for(const p of pts){a.push(p.x,p.y,p.z);b.push(p.x,p.y,p.d)}
        }
        for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
          const r=rows[j],s=rows[j+1];triangle(r[i],r[i+1],s[i]);triangle(s[i],r[i+1],s[i+1]);
        }
      }
    }
    return [a,b].map(arr=>({points:new Float64Array(arr),skipped:0}));
  }
  const api={binaryLimit,parse,axes,scan,sample,distance,gap,stats,example};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.Precision=api;
})(globalThis);
