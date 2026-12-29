"use strict";
// A trim line is one open-ended array of unique samples around a closed
// perimeter. The editor works along +Z in millimetres, never in screen pixels.
const CadOutline=(()=>{
  const projections=new WeakMap(),pitch=.35,bin=1.5;
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const range=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const coordinate=p=>Array.isArray(p)&&[2,3].includes(p.length)&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e5);
  const area=line=>line.reduce((sum,p,i)=>sum+turn(line[0],p,line[(i+1)%line.length]),0)/2;
  function intersects(a,b,c,d){
    for(let k=0;k<2;k++)if(Math.max(a[k],b[k])+1e-8<Math.min(c[k],d[k])||
      Math.max(c[k],d[k])+1e-8<Math.min(a[k],b[k]))return false;
    const side=(p,q,r)=>{const v=turn(p,q,r);return Math.abs(v)<1e-8?0:Math.sign(v)};
    return side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0;
  }
  function validate(line){
    check(Array.isArray(line)&&line.length>=6&&line.length<=256,"Use 6–256 border points. The last point closes to the first automatically.");
    const n=line.length;
    for(let i=0;i<n;i++)check(coordinate(line[i]),"Invalid border coordinates.");
    for(let i=0;i<n;i++){
      const a=line[i],b=line[(i+1)%n],c=line[(i+2)%n];
      check(dist(a,b)>=.08,"Border points are too close. Remove one or move it farther away.");
      check(Math.abs(turn(a,b,c))>1e-8||(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])>0,
        "The border doubles back on itself. Adjust the points in sequence.");
      for(let j=i+2;j<n;j++){
        if(i===0&&j===n-1)continue;
        check(!intersects(a,b,line[j],line[(j+1)%n]),"The border crosses itself. Move or remove a point near "+(i+1)+" or "+(j+1)+".");
      }
    }
    const extent=[0,1].map(k=>{
      const x=line.map(p=>p[k]);return Math.max(...x)-Math.min(...x);
    });
    check(Math.abs(area(line))>=12&&Math.min(...extent)>=2&&Math.max(...extent)<=180,
      "Check border width and scan units. Include the biting surfaces.");
    return true;
  }

  // Compressed 2D bins index triangles for exact surface queries. Bounds on
  // occupancy and raster work also cover dense or degenerate input meshes.
  function index(mesh){
    if(projections.has(mesh))return projections.get(mesh);
    const v=mesh?.vertices,t=mesh?.triangles;
    check(v?.length>=9&&t?.length>=3&&v.length%3===0&&t.length%3===0&&v.length<=6000000&&t.length<=6000000,
      "Use a triangulated scan with at most two million faces and vertices.");
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(let k=0;k<t.length;k++){
      const id=t[k],i=id*3;
      check(Number.isInteger(id)&&i>=0&&i<v.length,"Invalid scan triangle.");
      const x=v[i],y=v[i+1],z=v[i+2];
      check(Math.abs(x)<=1e5&&Math.abs(y)<=1e5&&Math.abs(z)<=1e5,"Check the scan coordinates.");
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const sx=x1-x0,sy=y1-y0;
    check(Math.min(sx,sy)>1&&Math.max(sx,sy)<=180,"Verify scan scale in millimetres and view along the insertion direction.");
    const cols=1+Math.floor(sx/bin),rows=1+Math.floor(sy/bin);
    const start=new Uint32Array(cols*rows+1),counts=new Uint32Array(cols*rows);
    let references;
    for(let pass=0;pass<2;pass++){
      let budget=14000000;
      for(let i=0;i<t.length;i+=3){
        const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
        const l=Math.floor((Math.min(v[a],v[b],v[c])-x0)/bin),r=Math.floor((Math.max(v[a],v[b],v[c])-x0)/bin);
        const j=Math.floor((Math.min(v[a+1],v[b+1],v[c+1])-y0)/bin),h=Math.floor((Math.max(v[a+1],v[b+1],v[c+1])-y0)/bin);
        budget-=(r-l+1)*(h-j+1);
        check(budget>=0,"Too many overlapping scan triangles. Isolate one arch.");
        for(let y=j;y<=h;y++)for(let x=l;x<=r;x++){
          const q=y*cols+x;
          if(pass===0)counts[q]++;
          else references[start[q]+ --counts[q]]=i;
        }
      }
      if(!pass){
        for(let i=0;i<counts.length;i++)start[i+1]=start[i]+counts[i];
        references=new Uint32Array(start.at(-1));
      }
    }
    function top(x,y,meter){
      if(x<x0||x>x1||y<y0||y>y1)return -Infinity;
      const q=Math.floor((x-x0)/bin)+cols*Math.floor((y-y0)/bin);
      if(meter&&(meter.left-=start[q+1]-start[q])<0)throw Error("The projected scan is too dense. Use a smaller model.");
      let value=-Infinity;
      for(let i=start[q];i<start[q+1];i++){
        const j=references[i],a=3*t[j],b=3*t[j+1],c=3*t[j+2];
        const dx=x-v[a],dy=y-v[a+1],ux=v[b]-v[a],uy=v[b+1]-v[a+1],vx=v[c]-v[a],vy=v[c+1]-v[a+1];
        const det=ux*vy-uy*vx;
        if(Math.abs(det)<1e-12)continue;
        const u=(dx*vy-dy*vx)/det,w=(dy*ux-dx*uy)/det;
        if(u< -1e-7||w< -1e-7||u+w>1+1e-7)continue;
        value=Math.max(value,v[a+2]+u*(v[b+2]-v[a+2])+w*(v[c+2]-v[a+2]));
      }
      return value;
    }
    const projected={x0,y0,sx,sy,top};
    projections.set(mesh,projected);
    return projected;
  }
  function point(scan,p){
    check(coordinate(p),"Choose a point on the scan.");
    const z=index(scan).top(p[0],p[1]);
    check(Number.isFinite(z),"This point is outside the visible scan. Move it onto the arch.");
    return [p[0],p[1],z];
  }
  function snap(scan,line){
    validate(line);
    return line.map(p=>point(scan,p));
  }
  // Slide by the requested fraction or stop at the last supported position.
  function travel(map,p,q){
    const d=dist(p,q),parts=Math.max(1,Math.ceil(d/.2));
    let u=0;
    const at=t=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
    for(let i=1;i<=parts;i++){
      const [x,y]=at(i/parts);
      if(!Number.isFinite(map.top(x,y)))break;
      u=i/parts;
    }
    return at(u);
  }
  function pull(scan,line,id,target,radius=0){
    validate(line);
    const n=line.length;
    check(Number.isInteger(id)&&id>=0&&id<n,"Select a border point to move.");
    check(Number.isFinite(radius)&&radius>=0,"Choose a non-negative brush radius in millimetres.");
    const map=index(scan),p=line[id],q=travel(map,p,point(scan,target)),length=dist(p,q);
    if(length<1e-8)return snap(scan,line);
    const dx=(q[0]-p[0])/length,dy=(q[1]-p[1])/length;

    // Distance along the original projected contour keeps the lingual edge
    // still when the brush overlaps it in screen space. Wrap at the seam.
    const arc=[0];
    for(let i=0;i<n;i++)arc.push(arc[i]+dist(line[i],line[(i+1)%n]));
    const reach=Math.min(radius,arc[n]/2);
    const shift=line.map((a,i)=>{
      if(i===id)return length;
      const d=Math.abs(arc[i]-arc[id]),s=Math.min(d,arc[n]-d);
      if(s>=reach)return 0;
      const t=1-s/reach,move=length*t*t*(3-2*t);
      return dist(a,travel(map,a,[a[0]+move*dx,a[1]+move*dy]));
    });

    // In the drag frame each point moves horizontally. For each point and
    // non-incident edge, the height and interpolation fraction stay fixed.
    // Cap the entire stroke before first contact, even on a fast mouse jump.
    const x=line.map(a=>a[0]*dx+a[1]*dy),y=line.map(a=>a[1]*dx-a[0]*dy);
    let factor=1;
    for(let j=0;j<n;j++){
      const k=(j+1)%n,delta=shift[k]-shift[j],span=dist(line[j],line[k]);
      // Leave some original spacing along the tangent and limit sudden spikes.
      const shrink=-(x[k]-x[j])*delta/span;
      if(shrink>0)factor=Math.min(factor,Math.max(0,span-Math.max(.08001,span*.2))/shrink);
      if(delta)factor=Math.min(factor,1.8*span/Math.abs(delta));
      for(let i=0;i<n;i++){
        if(i===j||i===k||(!delta&&shift[i]===shift[j]))continue;
        if(y[i]<Math.min(y[j],y[k])-1e-9||y[i]>Math.max(y[j],y[k])+1e-9)continue;
        const t=Math.abs(y[k]-y[j])<1e-9?(Math.abs(x[i]-x[j])<Math.abs(x[i]-x[k])?0:1):
          range((y[i]-y[j])/(y[k]-y[j]),0,1);
        const gap=x[j]+t*(x[k]-x[j])-x[i],closing=shift[i]-shift[j]-t*delta;
        if(gap*closing>0)factor=Math.min(factor,.85*gap/closing);
      }
    }
    const out=line.map((a,i)=>{
      if(!shift[i])return a;
      if(i===id&&factor===1)return q;
      return [a[0]+shift[i]*factor*dx,a[1]+shift[i]*factor*dy];
    });
    return snap(scan,out);
  }
  function smooth(scan,line,amount=.45){
    check(Number.isFinite(amount)&&amount>=0&&amount<=1,"Choose a smoothing factor between zero and one.");
    validate(line);
    const n=line.length,map=index(scan);
    const points=line.map((p,i)=>{
      const a=line[(i+n-1)%n],b=line[(i+1)%n],weight=dist(a,p)/(dist(a,p)+dist(p,b));
      const target=[0,1].map(k=>p[k]+amount*(a[k]+weight*(b[k]-a[k])-p[k]));
      return travel(map,p,target);
    });
    return snap(scan,points);
  }
  function offset(scan,line,mm){
    check(Number.isFinite(mm)&&Math.abs(mm)<=4,"Adjust the outline by at most 4 mm at a time.");
    validate(line);
    const n=line.length,map=index(scan),sign=Math.sign(area(line));
    const normal=(p,q)=>[sign*(q[1]-p[1])/dist(p,q),sign*(p[0]-q[0])/dist(p,q)];
    const points=line.map((p,i)=>{
      const a=normal(line[(i+n-1)%n],p),b=normal(p,line[(i+1)%n]);
      const l=Math.max(.001,Math.hypot(a[0]+b[0],a[1]+b[1]));
      const miter=Math.min(1.35,2/l)*mm/l;
      const target=[p[0]+miter*(a[0]+b[0]),p[1]+miter*(a[1]+b[1])];
      return travel(map,p,target);
    });
    return snap(scan,points);
  }
  function resample(scan,line,count=line?.length){
    validate(line);
    check(Number.isInteger(count)&&count>=6&&count<=256,"Use 6–256 border points.");
    const n=line.length,lens=[0];
    for(let i=0;i<n;i++)lens.push(lens[i]+dist(line[i],line[(i+1)%n]));
    let j=0;
    const points=Array.from({length:count},(_,i)=>{
      const d=i*lens[n]/count;
      while(d>lens[j+1]&&j<n-1)j++;
      const u=(d-lens[j])/(lens[j+1]-lens[j]);
      return [0,1].map(k=>line[j][k]+u*(line[(j+1)%n][k]-line[j][k]));
    });
    return snap(scan,points);
  }

  const unsupported="No clear full arch. Check the insertion view or trace the border manually.";
  function surface(map){
    const {x0,y0,sx,sy,top}=map;
    check(Math.min(sx,sy)>=20,unsupported);
    const w=Math.ceil(sx/pitch),h=Math.ceil(sy/pitch);
    const depth=new Float32Array(w*h),seen=new Uint8Array(w*h);
    const meter={left:165000000};
    for(let i=0;i<w*h;i++)depth[i]=top(x0+(i%w+.5)*pitch,y0+(Math.floor(i/w)+.5)*pitch,meter);
    const q=new Uint32Array(w*h);
    let main=[];
    for(let i=0;i<depth.length;i++){
      if(seen[i]||!Number.isFinite(depth[i]))continue;
      let n=1;seen[i]=1;q[0]=i;
      for(let j=0;j<n;j++){
        const k=q[j],x=k%w;
        for(let b=k-w;b<=k+w;b+=w)for(let dx=x>0?-1:0;dx<=(x<w-1?1:0);dx++){
          const id=b+dx;
          if(!seen[id]&&Number.isFinite(depth[id])){seen[id]=1;q[n++]=id}
        }
      }
      if(n>main.length)main=q.slice(0,n);
    }
    check(main.length*pitch*pitch>=240,unsupported);
    const points=[],z=[];
    seen.fill(0);
    for(let j=0;j<main.length;j++){
      const i=main[j];seen[i]=1;
      if(j%Math.max(1,Math.floor(main.length/2500))===0){
        points.push([x0+(i%w+.5)*pitch,y0+(Math.floor(i/w)+.5)*pitch]);z.push(depth[i]);
      }
    }
    z.sort((a,b)=>a-b);
    const ceiling=z[Math.floor(.98*z.length)],floor=z[Math.floor(.08*z.length)];
    const delta=range(ceiling-floor,1.5,16);
    function at(x,y){
      const i=Math.floor((x-x0)/pitch),j=Math.floor((y-y0)/pitch);
      return i>=0&&i<w&&j>=0&&j<h&&seen[i+j*w]?depth[i+j*w]:-Infinity;
    }
    return {points,at,ceiling,delta};
  }

  // Sweep candidate arch frames in the occlusal plane. Prefer the orientation
  // with a continuous high band, a lower or open central vault and open ends.
  function fit({points,at,ceiling,delta}){
    let winner=null;
    for(let i=0;i<72;i++){
      const theta=i*Math.PI/36,c=Math.cos(theta),s=Math.sin(theta);
      let left=Infinity,right=-Infinity,front=Infinity,back=-Infinity;
      for(const p of points){
        const x=c*p[0]+s*p[1],y=c*p[1]-s*p[0];
        left=Math.min(left,x);right=Math.max(right,x);front=Math.min(front,y);back=Math.max(back,y);
      }
      const r=(right-left)/2,d=back-front;
      if(r<10||d<18||r>60||d>114||r*2/d<.68||r*2/d>2.3)continue;
      const center=(left+right)/2;
      const xy=(x,y)=>[c*(x+center)-s*(front+y),s*(x+center)+c*(front+y)];
      const sample=(x,y)=>at(...xy(x,y));
      const weight=z=>Number.isFinite(z)?range(1+(z-ceiling)/delta,0,1.1):-.88;
      let vault=0;
      for(let j=1;j<=7;j++)for(const k of [-1,0,1])vault+=weight(sample(k*r*.15,d*(.22+.10*j)));
      vault/=21;
      for(const width of [.67,.755,.84]){
        const ax=width*r,ay=.38*d,yc=.465*d;
        const line=[];
        function station(x,y,nx,ny){
          line.push({x,y,nx,ny,xy:t=>xy(x+nx*t,y+ny*t),depth:t=>sample(x+nx*t,y+ny*t)});
        }
        for(let j=6;j>0;j--)station(-ax,yc+.06*d*j,-1,0);
        for(let j=0;j<=20;j++){
          const a=j*Math.PI/20,x=-Math.cos(a),y=-Math.sin(a),l=Math.hypot(x/ax,y/ay);
          station(ax*x,yc+ay*y,x/ax/l,y/ay/l);
        }
        for(let j=1;j<=6;j++)station(ax,yc+.06*d*j,1,0);
        let crest=0,coverage=0;
        for(const cross of line){
          let best=-2;
          for(const t of [-4,-2,0,2,4])best=Math.max(best,weight(cross.depth(t))-.035*Math.abs(t));
          crest+=best;
          if(best>-.5)coverage++;
        }
        crest/=line.length;coverage/=line.length;
        const score=crest-.34*vault+.55*coverage;
        if(coverage>.88&&(!winner||score>winner.score))winner={line,score,crest,vault,r,d,theta,width};
      }
    }
    check(winner&&winner.crest-winner.vault>.17&&winner.crest>.13,unsupported);
    return winner;
  }
  function suggest(scan){
    const map=index(scan),field=surface(map),frame=fit(field);
    const {line,r}=frame,n=line.length;
    // Locate the crest within each cross-section. Bound changes between
    // consecutive positions so that isolated high spots cannot pull a
    // complete border across the palate.
    const columns=[],step=.35,reach=Math.min(8,r*.26),m=Math.floor(reach/step);
    for(let i=0;i<n;i++){
      const cross=line[i],choices=[];
      for(let j=-m;j<=m;j++){
        const t=j*step,depth=cross.depth(t);
        if(!Number.isFinite(depth)||!Number.isFinite(map.top(...cross.xy(t))))continue;
        const side=Math.min(cross.depth(t-2.1),cross.depth(t+2.1));
        const score=range((depth-field.ceiling)/field.delta,-1.2,.1)*8-.038*t*t-
          (Number.isFinite(side)?Math.min(1,Math.max(0,(depth-side)*.12)):2.8);
        let prev=null,prior=i?-Infinity:0;
        if(i)for(const parent of columns[i-1]){
          const total=parent.score-.27*(t-parent.t)**2;
          if(total>prior){prior=total;prev=parent}
        }
        choices.push({score:score+prior,t,prev,depth});
      }
      check(choices.length>0,unsupported);
      columns.push(choices);
    }
    let selected=columns.at(-1).reduce((a,b)=>a.score>b.score?a:b);
    const path=[];
    for(;selected;selected=selected.prev)path.unshift(selected);
    const outer=[],inner=[];
    for(let i=0;i<n;i++){
      const cross=line[i],center=path[i],t=center.t;
      // Posterior teeth normally occupy a wider band than anterior teeth.
      // Clip at the measured boundary or a persistent gingival drop.
      const width=range(r/31,.7,1.14)*(3.5+2.4*Math.min(1,Math.abs(i-16)/9));
      for(const side of [1,-1]){
        let last=0,low=0;
        for(let j=.2;j<=width;j+=.2){
          const depth=cross.depth(t+side*j);
          if(!Number.isFinite(depth))break;
          if(j>2.2&&depth<center.depth-4.9){if(++low>=2)break}
          else{low=0;last=j}
        }
        let u=last;
        if(!Number.isFinite(cross.depth(t+side*(u+.5))))u=Math.max(0,u-.52);
        const list=side===1?outer:inner;
        const p=travel(map,cross.xy(t),cross.xy(t+side*u));
        check(Number.isFinite(map.top(...p)),unsupported);
        list.push(p);
      }
    }
    // A single best-fit ellipse rarely stops at both distal ends. Advance
    // each terminal cross-section independently until only a narrow tongue
    // of support, a large height drop or an unsupported edge remains.
    function extend(first){
      if(first){outer.reverse();inner.reverse()}
      while(outer.length>28&&dist(outer.at(-1),inner.at(-1))<4.8){outer.pop();inner.pop()}
      const s=Math.sin(frame.theta),c=Math.cos(frame.theta),sign=first?-1:1;
      for(let step=0;step<5;step++){
        const a=outer.at(-1),b=inner.at(-1),p=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        const xy=(t,k)=>[p[0]+sign*c*t-s*k,p[1]+sign*s*t+c*k];
        const target=2.8;
        let best=-Infinity,t0=0;
        for(let i=-14;i<=14;i++){
          const t=.25*i,score=map.top(...xy(t,target))-.16*t*t;
          if(score>best){t0=t;best=score}
        }
        if(!Number.isFinite(best)||best<map.top(...p)-4.4)break;
        function edge(side){
          let u=t0;
          for(let j=.25;j<=5.75;j+=.25){
            const t=t0+side*j;
            if(map.top(...xy(t,target))<best-5.2)break;
            u=t;
          }
          return u;
        }
        const lo=edge(-1)+.3,hi=edge(1)-.3;
        if(hi-lo<4.8)break;
        outer.push(xy(hi,target));inner.push(xy(lo,target));
      }
      if(first){outer.reverse();inner.reverse()}
    }
    extend(true);extend(false);
    let border=outer.concat(inner.reverse());
    for(let i=0;i<2;i++)border=smooth(scan,border,.47);
    // Reject proposals that mainly run along a near-vertical wall or the
    // underside of the scan. This is only a coarse orientation check.
    let width=0,drop=0;
    for(let i=0;i<border.length/2;i++){
      const a=border[i],b=border.at(-i-1);
      width+=dist(a,b);drop+=Math.abs(a[2]-b[2]);
    }
    check(drop<width*.75,"The border follows a steep surface. Point the biting surfaces toward +Z or trace manually.");
    return border;
  }
  return Object.freeze({suggest,point,snap,pull,offset,smooth,resample,validate});
})();
if(typeof module!=="undefined")module.exports=CadOutline;
