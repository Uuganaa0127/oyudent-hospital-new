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
  const api={orientation,normalize,measure,viewport};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else root.RimGeometry=api;
})(globalThis);
