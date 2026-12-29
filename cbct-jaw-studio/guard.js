"use strict";
const GuardDraft=(()=>{
  const renderer=typeof module==="undefined"?Surface:require("./surface.js");
  const exampleOrigins=new WeakMap();

  // These are designed connectors over two low ridges, not replacement teeth.
  // Fit a curved centreline to the scanned crest between each pair of anchors.
  // Build both into the same height field so the seams share vertices, and
  // leave the scan-derived cavity and cusp detail calculation intact.
  function connectSpans(spans,{field,outer,margin,w,h,x0,y0,step,reference,wall}){
    const cap=new Float32Array(field.length),radius=3.2/step;
    for(const [[ax,ay],[bx,by]] of spans){
      const x=(ax-x0)/step,y=(ay-y0)/step,dx=(bx-ax)/step,dy=(by-ay)/step;
      const length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length;
      const at=(t,d)=>Math.round(x+t*dx+d*nx)+w*Math.round(y+t*dy+d*ny);
      if(!outer[at(0,0)] || !outer[at(1,0)])return false;
      let bend=0,weight=0;
      // Fit the middle of the ridge, away from the high crowns at either end.
      for(let s=3;s<=7;s++){
        const t=s/10,basis=4*t*(1-t);
        let peak=0,offset=0;
        for(let d=-radius;d<=radius;d++){
          const value=field[at(t,d)];
          if(value>peak){peak=value;offset=d;}
        }
        if(!peak)return false;
        bend+=basis*offset;weight+=basis*basis;
      }
      bend/=weight;
      const steps=Math.ceil(length*2);
      for(let s=0;s<=steps;s++){
        const t=s/steps,d=4*t*(1-t)*bend,cx=x+t*dx+d*nx,cy=y+t*dy+d*ny;
        if(cx<radius || cy<radius || cx+radius>=w || cy+radius>=h)return false;
        for(let j=Math.ceil(cy-radius);j<=cy+radius;j++)
          for(let k=Math.ceil(cx-radius);k<=cx+radius;k++){
            const u=1-((k-cx)**2+(j-cy)**2)/(radius*radius);
            if(u<=0)continue;
            const i=j*w+k;
            // A gap in the actual scan is different from a low scanned ridge.
            if(!field[i] && !outer[i])return false;
            cap[i]=Math.max(cap[i],reference-margin[i]+wall+1.25*Math.sqrt(u));
          }
      }
    }
    for(let i=0;i<outer.length;i++)outer[i]=Math.max(outer[i],cap[i]);
    return true;
  }
  function projectScan(xyz,faces,x0,y0,w,step,sign,reference,field){
    for(let i=0;i<faces.length;i+=3) {
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2];
      const ax=(xyz[a]-x0)/step,ay=(xyz[a+1]-y0)/step;
      const bx=(xyz[b]-x0)/step,by=(xyz[b+1]-y0)/step;
      const cx=(xyz[c]-x0)/step,cy=(xyz[c+1]-y0)/step;
      const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
      if(Math.abs(det)<1e-9) continue;
      for(let y=Math.ceil(Math.min(ay,by,cy));y<=Math.max(ay,by,cy);y++)
        for(let x=Math.ceil(Math.min(ax,bx,cx));x<=Math.max(ax,bx,cx);x++) {
          const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det,v=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/det;
          if(u<-.00001||v<-.00001||u+v>1.00001) continue;
          const z=xyz[a+2]*(1-u-v)+xyz[b+2]*u+xyz[c+2]*v;
          const at=x+y*w;
          field[at]=Math.max(field[at],reference-sign*z);
        }
    }
  }

  // A coarse grid can cut across steep faces between rays. Re-sample the
  // lower scan on a finer grid, including vertex tips that fall between
  // scan lines. Keep the original rim XY and the minimum vertical wall.
  function relieveLower({xyz,faces},points,indices,{step,w,h,x0,y0,wall,gap}){
    const sub=4,pitch=step/sub,width=w*sub;
    const field=new Float32Array(width*h*sub).fill(-Infinity),offset=field.slice();
    for(let i=0;i<xyz.length;i+=3){
      const j=Math.round((xyz[i]-x0)/pitch)+width*Math.round((xyz[i+1]-y0)/pitch);
      field[j]=Math.max(field[j],xyz[i+2]);
    }
    projectScan(xyz,faces,x0,y0,width,pitch,-1,0,field);
    // Grow the finer projection by the requested relief plus a sampling
    // allowance, then test the *interior* of each final cavity triangle.
    const radius=gap+pitch,r=Math.ceil(radius/pitch);
    const shifts=[],lifts=[];
    for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
      const z2=radius**2-(x*x+y*y)*pitch**2;
      if(z2>=0){shifts.push(y*width+x);lifts.push(Math.sqrt(z2));}
    }
    let floor=Infinity;
    for(let i=5;i<points.length;i+=6)floor=Math.min(floor,points[i]);
    for(let i=0;i<field.length;i++){
      const z=field[i];
      if(z+radius<floor)continue;
      for(let j=0;j<shifts.length;j++){
        const k=i+shifts[j];
        if(offset[k]<z+lifts[j])offset[k]=z+lifts[j];
      }
    }
    const height=(x,y)=>offset[Math.round((x-x0)/pitch)+width*Math.round((y-y0)/pitch)];
    // Consecutive pairs store the outer and inner vertex at the same XY.
    for(let i=3;i<points.length;i+=6){
      points[i+2]=Math.max(points[i+2],height(points[i],points[i+1]));
      points[i-1]=Math.max(points[i-1],points[i+2]+wall);
    }
    const rise=new Float32Array(points.length/3);
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      if(!(a&b&c&1))continue; // Only inner triangles have three odd indices.
      const p=a*3,q=b*3,s=c*3;
      // Raise only vertices below the sampled height. A uniform change
      // would move the high end of a steep facet above the scan envelope.
      for(let j=0;j<=sub;j++)for(let k=0;k<=sub-j;k++){
        const u=j/sub,v=k/sub,t=1-u-v;
        const x=points[p]*u+points[q]*v+points[s]*t,y=points[p+1]*u+points[q+1]*v+points[s+1]*t;
        const target=height(x,y);
        if(!Number.isFinite(target))continue;
        const da=target-points[p+2],db=target-points[q+2],dc=target-points[s+2];
        const deficit=u*da+v*db+t*dc;
        if(deficit<=0)continue;
        // The weighted change at this sample must equal the deficit.
        // Max over samples preserves earlier constraints without adding them.
        const share=deficit/(u*Math.max(0,da)+v*Math.max(0,db)+t*Math.max(0,dc));
        if(u)rise[a]=Math.max(rise[a],share*da);
        if(v)rise[b]=Math.max(rise[b],share*db);
        if(t)rise[c]=Math.max(rise[c],share*dc);
      }
    }
    for(let i=1;i<rise.length;i+=2)if(rise[i]>0){
      points[3*i+2]+=rise[i];
      points[3*i-1]=Math.max(points[3*i-1],points[3*i+2]+wall);
    }
  }

  function cutError(code,message){
    throw Object.assign(Error(message),{code});
  }

  // Strokes are in the centred scan XY plane, independent of view and zoom.
  // Remove whole cells under each swept disk. Using the closest point on a
  // segment keeps even fast, sparsely sampled pointer drags continuous.
  function trimFootprint(filled,cuts,{w,h,step,x0,y0,total}){
    const seen=new Uint8Array(filled.length),queue=new Int32Array(filled.length);
    function flood(seed){
      const target=filled[seed];
      let end=1;
      queue[0]=seed;seen[seed]=1;
      function visit(i){
        if(!seen[i] && filled[i]===target){queue[end++]=i;seen[i]=1;}
      }
      for(let j=0;j<end;j++){
        const i=queue[j];
        if(i%w)visit(i-1);
        if(i%w!==w-1)visit(i+1);
        if(i>=w)visit(i-w);
        if(i<filled.length-w)visit(i+w);
      }
      return end;
    }
    let remaining=total;
    for(const cut of cuts){
      const {points,radius}=cut||{};
      if(!Array.isArray(points) || !points.length || points.length>4096 ||
          !Number.isFinite(radius) || radius<step || radius>20)
        cutError("CUT_INVALID","Use a valid trim stroke and a radius from 0.25 to 20 mm.");
      const removed=[],r=radius/step;
      let ax,ay;
      for(const point of points){
        if(!Array.isArray(point) || point.length!==2 ||
            !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            Math.max(Math.abs(point[0]),Math.abs(point[1]))>1e5)
          cutError("CUT_INVALID","Invalid trim coordinates.");
        const bx=(point[0]-x0)/step,by=(point[1]-y0)/step;
        if(ax===undefined){ax=bx;ay=by;}
        const dx=bx-ax,dy=by-ay,length2=dx*dx+dy*dy;
        const left=Math.max(0,Math.ceil(Math.min(ax,bx)-r)),right=Math.min(w-1,Math.max(ax,bx)+r);
        const top=Math.max(0,Math.ceil(Math.min(ay,by)-r)),bottom=Math.min(h-1,Math.max(ay,by)+r);
        for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
          const i=x+y*w;
          if(!filled[i])continue;
          const u=x-ax,v=y-ay;
          const t=length2?Math.max(0,Math.min(1,(u*dx+v*dy)/length2)):0;
          if((u-t*dx)**2+(v-t*dy)**2<=r*r){
            filled[i]=0;removed.push(i);
          }
        }
        ax=bx;ay=by;
      }
      if(!removed.length)cutError("CUT_MISS","The stroke missed the splint. Drag across its edge.");
      remaining-=removed.length;
      if(remaining<180)cutError("CUT_EMPTY","Too little splint would remain. Use a smaller cut.");
      // The grid is padded around the source. Each cut must join that
      // exterior through an edge, and leave a single edge-connected part.
      seen.fill(0);
      flood(0);
      if(removed.some(i=>!seen[i]))cutError("CUT_INTERIOR","Drag from the edge to avoid cutting a hole.");
      if(flood(filled.indexOf(2))!==remaining)
        cutError("CUT_SPLIT","The cut would separate the splint. Use a smaller cut.");
      // An existing interior void must not meet the cut at just a vertex.
      for(const i of removed)for(const dx of [-1,1])for(const dy of [-w,w]){
        if(filled[i+dx] && filled[i+dy] && !filled[i+dx+dy])
          cutError("CUT_SPLIT","The cut would leave a pinch point. Move the stroke slightly.");
      }
    }
    return total-remaining;
  }

  // Take the first surface visible along the acquisition axis. The one-sided
  // envelope deliberately blocks undercuts and cannot establish retention.
  function create(raw,sign,trim,wall,gap,detail=0,full=false,cuts=[]) {
    if(!Array.isArray(cuts) || cuts.length>128)cutError("CUT_INVALID","Use up to 128 trim strokes.");
    if(!Number.isFinite(detail)||detail<0||detail>1)throw Error("Invalid occlusal detail.");
    if(![1,-1].includes(sign)||![trim,wall,gap].every(Number.isFinite)||
      trim<2 || trim>9 || wall<.8 || wall>4 || gap<0 || gap>1) throw Error("Invalid draft parameters.");
    const {xyz,faces}=raw,step=.25;
    // Full mode needs the first visible surface past the requested trim, so
    // a deeper rim can stop short of any scanned tissue that lies beneath it.
    const join=sign===-1 && raw.educational===true && full && raw.guardSpans?.length===2;
    // Keep the deeper ridge in the projection only for the DenCT lower arch.
    const reference=join?21:trim+(full?3:0);
    const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(let i=0;i<xyz.length;i+=3) for(let k=0;k<2;k++) {
      lo[k]=Math.min(lo[k],xyz[i+k]);hi[k]=Math.max(hi[k],xyz[i+k]);
    }
    const pad=wall+gap+2,x0=lo[0]-pad,y0=lo[1]-pad;
    const [w,h]=lo.map((v,k)=>Math.ceil((hi[k]-v+2*pad)/step)+1);
    if(!Number.isSafeInteger(w*h)||w*h>340000 || w*h<100) throw Error("Check scan scale and alignment.");
    const n=w*h,field=new Float32Array(n),inner=new Float32Array(n),outer=new Float32Array(n);
    projectScan(xyz,faces,x0,y0,w,step,sign,reference,field);
    let crowns,margin;
    if(full) {
      // Local occlusal peaks follow the curve of the arch. Use a sliding
      // neighbourhood so that shorter terminal teeth have their own datum.
      // The field is measured toward the opposing arch, hence larger is nearer.
      const radius=Math.ceil(5/step),row=new Float32Array(n);
      crowns=new Uint8Array(n);margin=new Float32Array(n);
      for(let i=0;i<n;i++){
        const x=i%w;
        for(let j=i-Math.min(x,radius);j<=i+Math.min(w-1-x,radius);j++)
          if(field[j]>row[i])row[i]=field[j];
      }
      for(let i=0;i<n;i++){
        let peak=0;
        for(let j=i-radius*w;j<=i+radius*w;j+=w)
          if(j>=0 && j<n && row[j]>peak)peak=row[j];
        const tip=reference-peak,depth=reference-field[i];
        // A projected footprint is an estimate, not a gingival segmentation.
        // Never expand the whole base sheet just because the trim is deep.
        if(field[i]>0 && tip<3 && depth<Math.min(5,tip+3.95))crowns[i]=1;
        margin[i]=trim+Math.max(.6,Math.min(2.1,.7+.85*tip));
      }
      if(join){
        // Tall, narrow folds along the back edges of the lower scan can be
        // mistaken for cusp tips. Keep posterior seeds only where a broad
        // patch supports them, leaving the source and relief field untouched.
        const support=new Uint8Array(n),disk=[];
        const radius=Math.round(1.75/step);
        for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++)
          if(x*x+y*y<=radius*radius)disk.push(x+y*w);
        const start=w*Math.ceil(-y0/step);
        for(let i=start;i<n;i++)if(crowns[i] && disk.every(d=>crowns[i+d]))
          for(const d of disk)support[i+d]=1;
        for(let i=start;i<n;i++)if(!support[i])crowns[i]=0;
      }
    }
    function inflate(radius,out,footprintOnly=false) {
      const r=Math.ceil(radius/step),kernel=[];
      for(let y=-r;y<=r;y++) for(let x=-r;x<=r;x++) {
        const z2=radius**2-(x*x+y*y)*step*step;
        if(z2>=0) kernel.push([x+y*w,Math.sqrt(z2)]);
      }
      for(let i=0;i<n;i++) if(field[i]>0 && (!footprintOnly ||
        (crowns[i] && reference-field[i]<margin[i]))) for(const [off,delta] of kernel)
        out[i+off]=Math.max(out[i+off],field[i]+delta);
    }
    inflate(gap,inner);
    inflate(wall+gap,outer,full);
    if(full) for(let i=0;i<n;i++)inner[i]=Math.max(inner[i],reference-margin[i]);
    const joined=join && connectSpans(raw.guardSpans,{field,outer,margin,w,h,x0,y0,step,reference,wall});
    // Make a single planar footprint. Bridge diagonal grid contacts before
    // pairing its boundary edges, avoiding non-manifold point junctions.
    const filled=Uint8Array.from(outer,x=>x>0);
    let more=true;
    while(more) {
      more=false;
      for(let i=w+1;i<n-w-1;i++) if(!filled[i] &&
        ((filled[i-1] && filled[i-w] && !filled[i-w-1]) ||
         (filled[i+1] && filled[i-w] && !filled[i-w+1]))) {
        filled[i]=1;outer[i]=wall;more=true;
      }
    }
    const start=filled.indexOf(1),total=filled.reduce((a,b)=>a+b,0);
    if(total<180) throw Error("Insufficient surface at this trim. Check alignment and coverage.");
    // A teaching preview may show disjoint patches. Preserve the gaps and
    // count the parts. All other drafts still require one connected surface.
    const queue=[];
    let pieces=0;
    for(let seed=start;seed<n;seed++)if(filled[seed]===1){
      if(pieces && raw.educational!==true)
        throw Error("Draft contains separate pieces. Review the source, trim and gaps.");
      pieces++;
      const next=queue.length;
      queue.push(seed);filled[seed]=2;
      for(let i=next;i<queue.length;i++) for(const j of [queue[i]-1,queue[i]+1,queue[i]-w,queue[i]+w])
        if(filled[j]===1) {filled[j]=2;queue.push(j);}
    }
    function appendCorner(i,points) {
      const x=x0+(i%w-.5)*step,y=y0+(Math.floor(i/w)-.5)*step;
      let low=0,high=0,count=0;
      for(const j of [i,i-1,i-w,i-w-1]) if(filled[j]) {
        low+=inner[j];high+=outer[j];count++;
      }
      low/=count;high=Math.max(high/count,low+wall);
      // Recover local cusp/fissure contrast from the oral height field.
      // Skip trim edges and voids, preserve the inner surface and leave
      // opposition and wall verification to BiteLab after shaping.
      if(detail && count===4 && i%w>=5 && i%w<w-4 && i>=5*w && i<n-4*w){
        let sum=0,weight=0,covered=true;
        for(let y=-4;y<=3;y++)for(let x=-4;x<=3;x++){
          const z=field[i+x+y*w],d=(x+.5)**2+(y+.5)**2;
          if(d>16)continue;
          if(!z || (full && !crowns[i+x+y*w]))covered=false;
          sum+=z;weight++;
        }
        if(covered){
          const center=(field[i]+field[i-1]+field[i-w]+field[i-w-1])/4;
          const relief=full?Math.max(-.32,Math.min(.32,1.7*(center-sum/weight))):
            Math.max(-.2,Math.min(.2,center-sum/weight));
          high=Math.max(low+wall,high+detail*relief);
        }
      }
      points.push(x,y,sign*(reference-high),x,y,sign*(reference-low));
    }
    function stitch(append) {
      const points=[],indices=[],slots=new Int32Array(n).fill(-1),rim=new Map();
      function corner(i){
        if(slots[i]<0){slots[i]=points.length/3;append(i,points);}
        return slots[i];
      }
      function side(p,q){indices.push(q,p,p+1,q,p+1,q+1);rim.set(p,q);}
      for(const i of queue)if(filled[i]){
        const a=corner(i),b=corner(i+1),c=corner(i+w+1),d=corner(i+w);
        indices.push(a,b,c,a,c,d,a+1,c+1,b+1,a+1,d+1,c+1);
        if(!filled[i-w]) side(a,b);
        if(!filled[i+1]) side(b,c);
        if(!filled[i+w]) side(c,d);
        if(!filled[i-1]) side(d,a);
      }
      if(sign===1)for(let i=0;i<indices.length;i+=3) [indices[i],indices[i+1]]=[indices[i+1],indices[i]];
      return {points,indices,slots,rim};
    }
    let {points,indices,slots,rim}=stitch(appendCorner);
    // Round the grid corners by less than a quarter cell. Both sides of
    // the rim share this displacement so the perimeter stays joined.
    const original=points.slice();
    for(const [a,b] of rim) {
      const c=rim.get(b);
      for(let k=0;k<2;k++) {
        const delta=.22*(original[3*a+k]+original[3*c+k]-2*original[3*b+k]);
        points[3*b+k]+=delta;points[3*b+3+k]+=delta;
      }
    }
    if(joined)relieveLower(raw,points,indices,{step,w,h,x0,y0,wall,gap});
    let trimmedCells=0;
    if(cuts.length){
      if(pieces!==1)cutError("CUT_SPLIT","Start with a one-piece splint before trimming.");
      trimmedCells=trimFootprint(filled,cuts,{w,h,step,x0,y0,total});
      // Reuse the exact fitted vertex pairs. Close newly exposed sides
      // without re-averaging the cavity or shifting the remaining surface.
      const originalPoints=points,originalSlots=slots;
      ({points,indices,slots,rim}=stitch((i,out)=>{
        const k=3*originalSlots[i];
        for(let j=k;j<k+6;j++)out.push(originalPoints[j]);
      }));
    }
    const model=renderer.fromTriangles(points,indices,[123,205,165]);
    model.cutCount=cuts.length;
    model.trimmedCells=trimmedCells;
    if(raw.educational===true){
      model.educational=true;
      model.pieces=pieces;
      if(joined)model.connectors=raw.guardSpans.length;
      if((sign===1 || joined) && pieces===1 && raw.nativeCenter?.length===3 && raw.nativeCenter.every(Number.isFinite))
        exampleOrigins.set(model,{arch:sign===1?"upper":"lower",origin:raw.nativeCenter.slice()});
      if(pieces>1)model.colors=[[241,176,95]];
    }
    check(model);
    if(full) {
      let samples=0,covered=0,minDepth=Infinity,maxDepth=-Infinity;
      const missed=[];
      for(let i=0;i<n;i++)if(crowns[i]){
        samples++;
        const depth=reference-field[i];
        if(filled[i] && depth<margin[i]){
          // Cell centres lie on the diagonal joining corners a and c.
          const a=slots[i],c=slots[i+w+1];
          const cavity=sign*(points[3*a+5]+points[3*c+5])/2;
          if(cavity<=depth+.0001){covered++;continue;}
        }
        missed.push(x0+(i%w)*step,y0+Math.floor(i/w)*step,sign*depth);
      }
      for(const a of rim.keys()){
        const depth=sign*points[3*a+5];
        minDepth=Math.min(minDepth,depth);maxDepth=Math.max(maxDepth,depth);
      }
      model.coverage={samples,covered,percent:100*covered/samples,minDepth,maxDepth,
        missed:Float32Array.from(missed)};
    }
    return model;
  }
  // A closed, consistently oriented surface is a file check only.
  function check({vertices:v,triangles:t}) {
    const edge=new Map(),n=v.length/3;
    let volume=0;
    for(let i=0;i<t.length;i+=3) {
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      volume+=v[a]*(v[b+1]*v[c+2]-v[b+2]*v[c+1])+v[a+1]*(v[b+2]*v[c]-v[b]*v[c+2])+v[a+2]*(v[b]*v[c+1]-v[b+1]*v[c]);
      for(let k=0;k<3;k++) {
        const x=t[i+k],y=t[i+(k+1)%3],id=Math.min(x,y)*n+Math.max(x,y),dir=x<y?1:-1;
        const old=edge.get(id);
        if(old===undefined) edge.set(id,dir);
        else if(old===-dir) edge.set(id,0);
        else throw Error("Invalid shell edge. Change draft parameters.");
      }
    }
    for(const x of edge.values()) if(x!==0) throw Error("Open shell boundary.");
    if(!Number.isFinite(volume)||volume<=0) throw Error("Invalid shell volume.");
    return volume/6;
  }
  function stl(model,toWorld=p=>p) {
    if(model.educational===true)throw Error("Educational examples cannot be exported.");
    return serialize(model,toWorld,"RESEARCH GUARD DRAFT | NOT FOR WEAR OR CLINICAL USE | mm");
  }
  function exampleStl(model,arch){
    const info=exampleOrigins.get(model);
    if(!info || info.arch!==arch || model.educational!==true || model.pieces!==1)
      throw Error("Only a connected "+arch+" teaching draft can be downloaded.");
    // Each oral scan has its own native coordinates, independent of the CBCT.
    return serialize(model,p=>p.map((v,k)=>v+info.origin[k]),arch==="upper"?
      "DenCT | UPPER NIGHT GUARD | TEST DRAFT | NOT FOR WEAR | ORAL SCAN mm":
      "DenCT | LOWER NIGHT GUARD + 2 CONNECTORS | TEST DRAFT | NOT FOR WEAR | mm");
  }
  function serialize(model,toWorld,header){
    const t=model.triangles,buf=new ArrayBuffer(84+t.length/3*50),view=new DataView(buf);
    new Uint8Array(buf).set(new TextEncoder().encode(header));
    view.setUint32(80,t.length/3,true);
    const v=model.vertices.slice();
    for(let i=0;i<v.length;i+=3) v.set(toWorld(Array.from(v.subarray(i,i+3))),i);
    check({vertices:v,triangles:t});
    for(let i=0,at=84;i<t.length;i+=3,at+=50) {
      const [a,b,c]=[0,1,2].map(k=>v.subarray(t[i+k]*3,t[i+k]*3+3));
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],r=c[0]-a[0],s=c[1]-a[1],u=c[2]-a[2];
      const normal=[y*u-z*s,z*r-x*u,x*s-y*r],len=Math.hypot(...normal);
      if(!len) throw Error("Degenerate triangle in export.");
      [...normal.map(x=>x/len),...a,...b,...c].forEach((x,j)=>view.setFloat32(at+4*j,x,true));
    }
    return buf;
  }
  return {create,check,stl,exampleStl,upperExampleStl:model=>exampleStl(model,"upper")};
})();
if(typeof module!=="undefined") module.exports=GuardDraft;
