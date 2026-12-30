"use strict";
// Image coordinates use the source pixels, with +y down. Each edge is an
// undirected line. Report the acute difference, invariant to endpoint order.
(function(root) {
  function orientation(p, q) {
    if (!p || !q || ![p.x,p.y,q.x,q.y].every(Number.isFinite) ||
        Math.hypot(p.x-q.x,p.y-q.y) < 2) return null;
    return normalize(Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI);
  }
  function normalize(degrees) {
    const d = ((degrees+90)%180+180)%180-90;
    return Math.abs(d)<1e-9 ? 0 : d;
  }
  function measure([p,q,u,v]) {
    const ref = orientation(p,q), fox = orientation(u,v);
    const delta = ref===null || fox===null ? null : normalize(fox-ref);
    return {ref,fox,delta,absolute:delta===null?null:Math.abs(delta)};
  }
  function viewport(w,h,bw,bh,zoom=1,panX=0,panY=0) {
    const scale = Math.min(bw/w,bh/h)*zoom;
    const dx = Math.max(0, (w*scale-bw)/2);
    const dy = Math.max(0, (h*scale-bh)/2);
    const x = (bw-w*scale)/2+Math.max(-dx,Math.min(dx,panX));
    const y = (bh-h*scale)/2+Math.max(-dy,Math.min(dy,panY));
    return {scale,x,y,panX:x-(bw-w*scale)/2,panY:y-(bh-h*scale)/2,
      project: p => ({x:x+scale*p.x,y:y+scale*p.y}),
      local: (p,clamp=false) => {
        const a=(p.x-x)/scale,b=(p.y-y)/scale;
        if(!clamp && (a<0||a>w||b<0||b>h))return null;
        return {x:Math.max(0,Math.min(w,a)),y:Math.max(0,Math.min(h,b))};
      }};
  }
// All distances are in source pixels. If each endpoint can move within
  // radius R, each segment vector can move by 2R. The largest rotation
  // comes from a tangent to that disk, provided it excludes the origin.
  function sensitivity(points, radius=2) {
    const {absolute}=measure(points);
    if(absolute===null||!Number.isFinite(radius)||radius<0)return null;
    const lengths=[0,2].map(i=>Math.hypot(points[i].x-points[i+1].x,points[i].y-points[i+1].y));
    const saturated=lengths.some(d=>2*radius>=d);
    const limit=saturated?90:Math.min(90,lengths.reduce((total,d)=>total+Math.asin(2*radius/d)*180/Math.PI,0));
    return {lengths,limit,saturated:saturated||limit===90,low:Math.max(0,absolute-limit),high:Math.min(90,absolute+limit)};
  }

  // Use signed separations modulo 180. Opposite tilts must not cancel.
  function repeatGap(first,second){
    if(!first||!second||first.site!==second.site)return null;
    const a=measure(first.points),b=measure(second.points);
    if(a.delta===null||b.delta===null)return null;
    return Math.abs(normalize(b.delta-a.delta));
  }

  // Convert normalized image landmarks into proposed image coordinates.
  // Iris centers are only a first approximation of the pupil landmarks.
  function facePoints(landmarks,width,height,smile=false){
    if(!Array.isArray(landmarks)||landmarks.length<478||![width,height].every(n=>Number.isFinite(n)&&n>0))return null;
    const pair=(a,b)=>{
      const pts=[landmarks[a],landmarks[b]];
      if(pts.some(p=>!p||![p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)))return null;
      const xy=pts.map(p=>({x:p.x*width,y:p.y*height})).sort((p,q)=>p.x-q.x);
      return orientation(...xy)===null?null:xy;
    };
    const eyes=pair(468,473);
    if(!eyes||!smile)return eyes;
    const corners=pair(61,291);
    if(!corners||Math.max(...eyes.map(p=>p.y))>=Math.min(...corners.map(p=>p.y)))return null;
    return eyes.concat(corners);
  }

  function stripFrame(a,b){
    if(orientation(a,b)===null)return null;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<40)return null;
    const ux=dx/len,uy=dy/len;
    const radius=Math.max(4,Math.min(20,Math.ceil(len*.024)));
    const width=192,height=2*radius+5,k=width/len;
    return {width,height,radius,
      // Project onto a 192-column strip along the marked segment. Normal
      // displacement stays in original image pixels even at high zoom.
      transform:[ux*k,-uy,uy*k,ux,-k*(ux*a.x+uy*a.y),height/2+uy*a.x-ux*a.y],
      offset:(p,d)=>({x:p.x-uy*d,y:p.y+ux*d})};
  }

  // Find a coherent straight edge near the two hand-marked points. Reject
  // weak, short, incomplete or competing edges rather than picking at random.
  function fitEdge(a,b,rgba,imgWidth,imgHeight){
    const frame=stripFrame(a,b);
    if(!frame||rgba?.length!==frame.width*frame.height*4)return null;
    const {height:H,width:W,radius}=frame;
    const at=(x,y)=>{
      const i=(y*W+x)*4;
      return rgba[i+3]<254?NaN:.2126*rgba[i]+.7152*rgba[i+1]+.0722*rgba[i+2];
    };
    const cols=[];
    for(let x=7;x<W-6;x+=3){
      const row=Array.from({length:H},(_,i)=>at(x,i));
      const grad=row.map((_,i)=>row[i+1]-row[i-1]);
      const peaks=[];
      for(let i=2;i<H-2;i++){
        const left=Math.abs(grad[i-1]),v=Math.abs(grad[i]),right=Math.abs(grad[i+1]);
        if(!(v>=18&&v>=left&&v>right))continue;
        const fraction=.5*(left-right)/(left-2*v+right);
        const y=i+.5+fraction-H/2;
        if(Math.abs(y)<=radius)peaks.push({x:(x+.5)/W,y,sign:Math.sign(grad[i]),v});
      }
      peaks.sort((p,q)=>q.v-p.v);
      cols.push(peaks.slice(0,3));
    }
    const peaks=cols.flat();
    if(peaks.length<cols.length*.6)return null;
    function assess(start,end,sign){
      if(Math.max(Math.abs(start),Math.abs(end))>radius)return null;
      const slope=end-start, hits=[];
      let score=0;
      for(const col of cols){
        let best=null,d=1.35;
        for(const p of col){
          if(p.sign!==sign)continue;
          const diff=Math.abs(p.y-(start+slope*p.x));
          if(diff<d){best=p;d=diff}
        }
        if(!best)continue;
        hits.push(best);
        score+=(1-.24*d)*(.75+.25*Math.min(1,best.v/85))*(1-.4*Math.abs(best.y)/radius);
      }
      if(hits.length<cols.length*.6||hits[0].x>.25||hits[hits.length-1].x<.75)return null;
      return {start,end,sign,score,hits};
    }
    let best=null;
    const candidates=[];
    for(let i=0;i<peaks.length;i++){
      const p=peaks[i];
      for(let j=i+1;j<peaks.length;j++){
        const q=peaks[j];
        if(q.x-p.x<.5||p.sign!==q.sign)continue;
        const slope=(q.y-p.y)/(q.x-p.x),start=p.y-p.x*slope;
        const fit=assess(start,start+slope,p.sign);
        if(!fit)continue;
        if(!best||fit.score>best.score)best=fit;
        candidates.push({score:fit.score,start:fit.start,end:fit.end});
      }
    }
    if(!best)return null;
    if(candidates.some(c=>c.score>=best.score*.95&&Math.min(Math.abs(c.start-best.start),Math.abs(c.end-best.end))>2.5))return null;
    // Refit to all inliers. Points are normalized along the manually
    // chosen segment, so vertical and reversed segments work as well.
    for(let pass=0;pass<2;pass++){
      const hits=best.hits,n=hits.length;
      const mx=hits.reduce((sum,p)=>sum+p.x,0)/n,my=hits.reduce((sum,p)=>sum+p.y,0)/n;
      const slope=hits.reduce((sum,p)=>sum+(p.x-mx)*(p.y-my),0)/hits.reduce((sum,p)=>sum+(p.x-mx)**2,0);
      const start=my-slope*mx;
      const refined=assess(start,start+slope,best.sign);
      if(!refined)return null;
      best=refined;
    }
    const {start,end,hits}=best;
    const points=[frame.offset(a,start),frame.offset(b,end)];
    if(points.some(p=>p.x<0||p.y<0||p.x>imgWidth||p.y>imgHeight))return null;
    const rms=Math.sqrt(hits.reduce((sum,p)=>sum+(p.y-start-p.x*(end-start))**2,0)/hits.length);
    return {points,support:hits.length,total:cols.length,rms,radius};
  }
  const api={orientation,normalize,measure,viewport,sensitivity,repeatGap,facePoints,stripFrame,fitEdge};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else root.RimGeometry=api;
})(globalThis);
