// Generated from Oyudent Crown Trainer / Source/build-studio.cjs. Synthetic practice coefficients only.
(() => {
  "use strict";
  // Software import filters for experimental projected surface models.
  // All distances in mm. No implicit rotation, scale fitting, or realignment.
  const N=25, M=N*N, CHUNK=8192*50, MAX_TRIANGLES=20000000;
  const finite=Number.isFinite;
  function fail(reason){throw new Error(reason)}
  function invalid(){fail("Unreadable or unsupported STL")}
  function orientation(axis){
    if(!["-X","+X","-Y","+Y","-Z","+Z"].includes(axis))fail("Select the occlusal direction");
    const w="XYZ".indexOf(axis[1]);
    return {u:w===0?1:0,v:w===2?1:2,w,sign:axis[0]==="+"?1:-1};
  }
  async function read(file,start,end){
    const raw=await file.slice(start,end).arrayBuffer();
    if(raw.byteLength!==end-start)invalid();
    return raw;
  }
  async function binary(file,emit){
    for(let start=84;start<file.size;start+=CHUNK){
      const raw=new DataView(await read(file,start,Math.min(file.size,start+CHUNK)));
      for(let i=0;i<raw.byteLength;i+=50){
        emit(raw.getFloat32(i+12,true),raw.getFloat32(i+16,true),raw.getFloat32(i+20,true),
             raw.getFloat32(i+24,true),raw.getFloat32(i+28,true),raw.getFloat32(i+32,true),
             raw.getFloat32(i+36,true),raw.getFloat32(i+40,true),raw.getFloat32(i+44,true));
      }
    }
  }
  async function ascii(file,emit){
    const decode=new TextDecoder("utf-8",{fatal:true});
    const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    const tri=new Float64Array(9);
    let state=0,tail="";
    function line(raw){
      if(raw.length>4096||raw.includes("\0"))invalid();
      const text=raw.trim().toLowerCase();
      if(!text)return;
      if(state===0){
        if(!/^solid(?:\s|$)/.test(text))invalid();
        state=1;
      }else if(state===1&&/^endsolid(?:\s|$)/.test(text)){
        state=0;
      }else if(state===1||(state>=3&&state<=5)){
        const words=text.split(/\s+/);
        if(state===1?words.length!==5||words[0]!=="facet"||words[1]!=="normal":
                     words.length!==4||words[0]!=="vertex")invalid();
        for(let i=0;i<3;i++){
          const s=words[words.length-3+i];
          if(!number.test(s)||!finite(+s))invalid();
          if(state!==1)tri[3*(state-3)+i]=+s;
        }
        state++;
      }else if(state===2&&/^outer\s+loop$/.test(text)){
        state=3;
      }else if(state===6&&text==="endloop"){
        state=7;
      }else if(state===7&&text==="endfacet"){
        emit(...tri);state=1;
      }else invalid();
    }
    for(let start=0;start<file.size;start+=CHUNK){
      const end=Math.min(file.size,start+CHUNK);
      const lines=(tail+decode.decode(await read(file,start,end),{stream:end<file.size})).split(/[\r\n]/);
      tail=lines.pop();
      if(tail.length>4096)invalid();
      for(const value of lines)line(value);
    }
    line(tail);
    if(state!==0)invalid();
  }

  // Apply identical orientation and triangle checks to file and in-memory scans.
  function triangleStream(axis,raster){
    const {u,v,w,sign}=orientation(axis);
    let count=0,valid=0;
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    const tri=new Float64Array(9);
    function emit(a,b,c,d,e,f,g,h,i){
      if(++count>MAX_TRIANGLES||!(Math.max(Math.abs(a),Math.abs(b),Math.abs(c),
          Math.abs(d),Math.abs(e),Math.abs(f),Math.abs(g),Math.abs(h),Math.abs(i))<=100000))invalid();
      const dx=d-a,dy=e-b,dz=f-c,ex=g-a,ey=h-b,ez=i-c;
      if(Math.max(Math.abs(dy*ez-dz*ey),Math.abs(dz*ex-dx*ez),Math.abs(dx*ey-dy*ex))<1e-10)return;
      valid++;
      if(raster){
        tri[0]=a;tri[1]=b;tri[2]=c;tri[3]=d;tri[4]=e;tri[5]=f;tri[6]=g;tri[7]=h;tri[8]=i;
        raster(tri[u],tri[v],sign*tri[w],tri[u+3],tri[v+3],sign*tri[w+3],tri[u+6],tri[v+6],sign*tri[w+6]);
      }else{
        low[0]=Math.min(low[0],a,d,g);high[0]=Math.max(high[0],a,d,g);
        low[1]=Math.min(low[1],b,e,h);high[1]=Math.max(high[1],b,e,h);
        low[2]=Math.min(low[2],c,f,i);high[2]=Math.max(high[2],c,f,i);
      }
    }
    function finish(){
      if(!valid||valid*2<count)invalid();
      if(raster)return;
      const width=high[u]-low[u],height=high[v]-low[v];
      if(!(width>0&&height>0))fail("Mesh has no projected area on this axis");
      return {cx:(high[u]+low[u])/2,cy:(high[v]+low[v])/2,width,height,depth:high[w]-low[w]};
    }
    return {emit,finish};
  }
  // Decode a triangle stream without keeping the whole mesh or its metadata.
  async function scan(file,axis,raster){
    const {emit,finish}=triangleStream(axis,raster);
    try{
      if(!file||!Number.isSafeInteger(file.size)||file.size<84||file.size>1024**3)invalid();
      const declared=new DataView(await read(file,0,84)).getUint32(80,true);
      if(84+declared*50===file.size){
        if(!declared||declared>MAX_TRIANGLES)invalid();
        await binary(file,emit);
      }else await ascii(file,emit);
    }catch{invalid()}
    return finish();
  }
  async function bounds(file,axis="+Z"){
    const {cx,cy,width,height}=await scan(file,axis);
    return {cx,cy,width,height};
  }
  // Broad filters for the projected envelope, not accepted clinical dimensions.
  // A veneer may be nearly edge-on. A partial denture can occupy an entire arch.
  const rules={
    crown: {min:2,  max:20, minSpan:2, aspect:3.5,minDepth:.2, maxDepth:24,minPrep:100,minDesign:190},
    veneer:{min:.3, max:20, minSpan:2, aspect:35, minDepth:.04,maxDepth:24,minPrep:32, minDesign:48},
    bridge:{min:2,  max:80, minSpan:10,aspect:14, minDepth:.2, maxDepth:38,minPrep:30, minDesign:56},
    rpd:   {min:3,  max:105,minSpan:12,aspect:10, minDepth:.08,maxDepth:45,minPrep:18, minDesign:18},
  };
  function limits(kind="crown"){
    if(typeof kind!=="string"||!Object.hasOwn(rules,kind))fail("Choose the restoration type");
    return Object.freeze(rules[kind]);
  }
  function checkCrop({cx,cy,width,height},kind){
    if(![cx,cy,width,height].every(finite)||Math.max(Math.abs(cx),Math.abs(cy))>100000)fail("Invalid crop coordinates");
    const {min,max,minSpan,aspect}=limits(kind),span=Math.max(width,height),breadth=Math.min(width,height);
    if(breadth<min||span>max||span<minSpan||span>aspect*breadth)
      fail("Check "+(kind==="crown"?"single crown":kind)+" size and STL units");
  }

  // Sample both extreme intersections of each axis-parallel ray. Vertical
  // faces have zero projected area. Barycentric interpolation is independent
  // of STL face ordering, winding and stored normals.
  function projection({cx,cy,width,height},N=25){
    const M=N*N;
    const top=new Float64Array(M).fill(-Infinity),bottom=new Float64Array(M).fill(Infinity);
    const sx=N/width,sy=N/height,mid=(N-1)/2,eps=1e-8;
    let budget=40000000;
    function raster(x,y,z,x2,y2,z2,x3,y3,z3){
      const l=Math.max(0,Math.ceil((Math.min(x,x2,x3)-cx)*sx+mid-eps));
      const r=Math.min(N-1,Math.floor((Math.max(x,x2,x3)-cx)*sx+mid+eps));
      if(l>r)return;
      const b=Math.max(0,Math.ceil((Math.min(y,y2,y3)-cy)*sy+mid-eps));
      const t=Math.min(N-1,Math.floor((Math.max(y,y2,y3)-cy)*sy+mid+eps));
      if(b>t)return;
      const dx=x2-x,dy=y2-y,ex=x3-x,ey=y3-y,det=dx*ey-ex*dy;
      if(Math.abs(det)<1e-12)return;
      budget-=(r-l+1)*(t-b+1);
      if(budget<0)invalid();
      for(let j=b;j<=t;j++){
        const py=(j-mid)/sy+(cy-y);
        for(let i=l;i<=r;i++){
          const px=(i-mid)/sx+(cx-x);
          const a=(px*ey-py*ex)/det,d=(py*dx-px*dy)/det;
          if(a< -eps||d< -eps||a+d>1+eps)continue;
          const depth=z+a*(z2-z)+d*(z3-z),k=j*N+i;
          if(depth>top[k])top[k]=depth;
          if(depth<bottom[k])bottom[k]=depth;
        }
      }
    }
    return {raster,top,bottom};
  }
  async function maps(file,axis,crop,N=25){
    const {raster,top,bottom}=projection(crop,N);
    await scan(file,axis,raster);
    return {top,bottom};
  }
  async function overview(file,axis="+Z"){
    const crop=await bounds(file,axis);
    const grid=(await maps(file,axis,crop,256)).top;
    if(!coverage(grid))fail("No visible surface on this axis");
    return {...crop,grid:Float32Array.from(grid,h=>finite(h)?h:NaN)};
  }
  function median(values){
    if(!values.length)return NaN;
    values.sort((a,b)=>a-b);
    const h=values.length>>1;
    return values.length%2?values[h]:(values[h-1]+values[h])/2;
  }
  function central(surface,other){
    const list=[];
    for(let j=8;j<=16;j++)for(let i=8;i<=16;i++){
      const k=j*N+i;
      if(finite(surface[k])&&(!other||finite(other[k])))list.push(surface[k]-(other?other[k]:0));
    }
    return list;
  }
  function relative(surface,anchor){
    const out=new Float32Array(M);
    for(let k=0;k<M;k++)out[k]=finite(surface[k])?surface[k]-anchor:NaN;
    return out;
  }
  function coverage(surface){
    let samples=0;
    for(const h of surface)if(finite(h))samples++;
    return samples;
  }

  // For curved or disconnected spans the center can be empty. Aggregate only
  // where both scans contribute hits. Never fill in a missing central region.
  function shared(a,b,mask){
    const values=[];
    for(let i=0;i<M;i++)if(finite(a[i])&&(!b||finite(b[i]))&&(!mask||finite(mask[i])))
      values.push(a[i]-(b?b[i]:0));
    return values;
  }
  function preparation(crop,kind,axis,p,o){
    const crown=kind==="crown",region=crown?central:shared;
    const support=region(p);
    if((crown&&support.length<36)||coverage(p)<rules[kind].minPrep)fail("Insufficient prep coverage in the crop");
    const anchor=median(support),source=relative(p,anchor);
    let opp=null;
    if(o){
      const gaps=region(o,p);
      if(gaps.length<(crown?12:8)||(crown&&coverage(o)<35))fail("Opposing scan does not cover this crop");
      const gap=median(gaps);
      if(gap<0.05||gap>30)fail("Check opposing scan, occlusal axis and alignment");
      opp=relative(o,anchor);
    }
    const {cx,cy,width,height}=crop;
    return {cx,cy,width,height,kind,axis,anchor,prep:source,opp,top:null,bottom:null};
  }
  async function prepare({prep,opposing=null,axis="+Z",kind="crown",cx,cy,width,height}){
    const crop={cx,cy,width,height};
    checkCrop(crop,kind);
    const p=(await maps(prep,axis,crop)).top;
    const o=opposing==null?null:(await maps(opposing,axis,crop)).bottom;
    return preparation(crop,kind,axis,p,o);
  }
  // Chairside meshes are already registered and oriented with +Z toward the bite.
  // Use their actual coordinates directly without re-encoding them as STL.
  function prepareMesh(mesh,crop,kind="crown"){
    checkCrop(crop??{},kind);
    const v=mesh?.vertices,t=mesh?.triangles;
    const buffer=a=>a&&(Array.isArray(a)||ArrayBuffer.isView(a))&&a.length>=3&&a.length%3===0;
    if(!buffer(v)||!buffer(t)||t.length>3*MAX_TRIANGLES||v.length>9*MAX_TRIANGLES)invalid();
    for(const value of v)if(!finite(value)||Math.abs(value)>100000)invalid();
    const {raster,top}=projection(crop);
    const {emit,finish}=triangleStream("+Z",raster);
    const offset=index=>{
      if(!Number.isInteger(index)||index<0||index>=v.length/3)invalid();
      return 3*index;
    };
    for(let i=0;i<t.length;i+=3){
      const a=offset(t[i]),b=offset(t[i+1]),c=offset(t[i+2]);
      emit(v[a],v[a+1],v[a+2],v[b],v[b+1],v[b+2],v[c],v[c+1],v[c+2]);
    }
    finish();
    return preparation(crop,kind,"+Z",top,null);
  }
  async function target(file,kind,axis){
    const crop=await scan(file,axis);
    checkCrop(crop,kind);
    const {minDepth,maxDepth,minDesign}=rules[kind];
    if(crop.depth<minDepth||crop.depth>maxDepth)fail("Check finished "+kind+" thickness and units");
    const pair=await maps(file,axis,crop);
    const crown=kind==="crown";
    const spans=(crown?central:shared)(pair.top,pair.bottom);
    if((crown&&spans.length<50)||coverage(pair.top)<minDesign||median(spans)<(crown ? .05 : .025))
      fail("Incomplete or unsupported "+kind+" surface");
    return {crop,pair};
  }
  function checkPair(sample,pair){
    const {kind,anchor,prep,opp}=sample,crown=kind==="crown";
    sample.top=relative(pair.top,anchor);
    sample.bottom=relative(pair.bottom,anchor);
    if(sample.top.some(v=>Math.abs(v)>64)||sample.bottom.some(v=>Math.abs(v)>64))fail("Check target extent and units");
    const diff=(crown?central:shared)(sample.top,prep);
    const delta=median(diff);
    const issue="Check scan and design pairing, axis and position";
    if(crown){
      if(diff.length<32||!(delta>0.03&&delta<14))fail(issue);
    }else{
      const footprint=coverage(sample.top);
      const supported=shared(sample.bottom,prep);
      // A bridge can span an empty pontic site. Require actual overlap with
      // several nearby support samples, even when the center is unobserved.
      if(diff.length<Math.max(10,footprint*(kind==="bridge" ? .23 : .38))||
         !(delta>.015&&delta<(kind==="rpd"?26:18))||
         supported.filter(g=>Math.abs(g)<2).length<Math.max(5,diff.length*.15))fail(issue);
    }
    if(opp){
      const gap=crown?central(opp,sample.top):shared(opp,sample.top,prep);
      if(gap.length<(crown?10:6)||median(gap)< -1.5)fail("Check "+kind+" and opposing scan orientation");
    }
    return sample;
  }
  async function extract({prep,crown,opposing=null,axis="+Z",kind="crown"}){
    const {crop,pair}=await target(crown,kind,axis);
    return checkPair(await prepare({prep,opposing,axis,kind,...crop}),pair);
  }

  // One pass per arch for both possible signs. Reversing the projection swaps
  // the upper and lower intersections; the in-plane coordinates are unchanged.
  const reverse=pair=>({top:pair.bottom.map(v=>-v),bottom:pair.top.map(v=>-v)});
  async function resolveArch({upper,lower,crown,axis="+Z",kind="crown"}){
    if(!upper||!lower||!crown||new Set([upper,lower,crown]).size!==3)return null;
    try{
      const {crop,pair}=await target(crown,kind,axis);
      const upperMap=await maps(upper,axis,crop),lowerMap=await maps(lower,axis,crop);
      const candidates=[];
      for(const flip of [false,true]){
        const sign=flip?(axis[0]==="+"?"-":"+")+axis[1]:axis;
        const [a,b,design]=flip?[reverse(upperMap),reverse(lowerMap),reverse(pair)]:[upperMap,lowerMap,pair];
        for(const [arch,p,o] of [["upper",a.top,b.bottom],["lower",b.top,a.bottom]]){
          let s;
          try{s=checkPair(preparation(crop,kind,sign,p,o),design)}
          catch{continue}
          // Only suggest an arch where the inner surface is substantially
          // closer to that scan than the outer surface is to its antagonist.
          const inside=shared(s.bottom,s.prep,s.opp).map(Math.abs);
          const outside=shared(s.opp,s.top,s.prep).map(Math.abs);
          if(inside.length<Math.max(16,coverage(s.top)*.35))continue;
          const med=median(inside),other=median(outside);
          if(med<=.65&&other-med>=.25&&other>=med*1.5)candidates.push({arch,axis:sign});
        }
      }
      return candidates.length===1?candidates[0]:null;
    }catch{
      // An unreadable scan, inappropriate scale, or ambiguous orientation
      // remains in manual review. It will still be checked during training.
      return null;
    }
  }
  globalThis.CrownGeometry=Object.freeze({extract,prepare,prepareMesh,bounds,overview,limits,resolveArch});
})();

// Oyudent Crown Trainer • additive sufficient statistics for conditional height maps.
// All cases share a fixed nonlinear basis, so ridge is applied once after pooling.
(() => {
  'use strict';
  const SIZE = 25, PIXELS = SIZE * SIZE, SPATIAL = 28, D = SPATIAL + 17;
  const FORMAT = 'oyudent.crown.ridge.25.v1', LIMIT = 1000000, SCALE = 64;
  const tri = n => n * (n + 1) / 2;
  const clip = x => Math.max(-1, Math.min(x, 1));
  const empty = n => new Array(tri(n)).fill(0);
  const create = () => ({format: FORMAT, count: 0, inside: empty(D + 2), outside: empty(D)});
  const invalid = () => {throw Error('Invalid or incompatible crown training statistics.');};
  const badSample = () => {throw Error('Invalid scan or restoration grid. Check scale, coverage and orientation.');};
  // Keep the single-crown basis unchanged for archived model files. Larger
  // spans need a different normalization to avoid clipping every input at 17 mm.
  const profiles = {
    crown:  {center:9, spread:8, max:20},
    veneer: {center:9, spread:11, max:20},
    bridge: {center:40, spread:40, max:80},
    rpd:    {center:53, spread:52, max:105},
  };

  // Packed lower triangular cross-products. The two last columns for covered
  // cells store targets, scaled so every diagonal is bounded by its sample count.
  function accumulate(a, f, n, weight=1) {
    let k = 0;
    for (let i = 0; i < n; i++) {
      const v = weight*f[i];
      for (let j = 0; j <= i; j++) a[k++] += v * f[j];
    }
  }

  const basis = Array.from({length: PIXELS}, (_, i) => {
    const x = (2 * (i % SIZE) + 1) / SIZE - 1;
    const y = (2 * Math.floor(i / SIZE) + 1) / SIZE - 1;
    const r = (x*x + y*y) / 2;
    const f = [1, x, y, x*x, y*y, x*y, r*r, x*x*x, y*y*y, x*x*y, x*y*y, x*x*y*y];
    for (const u of [-.75, -.25, .25, .75])
      for (const v of [-.75, -.25, .25, .75])
        f.push(Math.exp(-7 * ((x-u)**2 + (y-v)**2)));
    return Float64Array.from(f);
  });
  const fixed = empty(SPATIAL);
  for (const f of basis) accumulate(fixed, f, SPATIAL);

  function verifySample(s, training) {
    if (!s || (s.kind!==undefined && (typeof s.kind!=='string' || !Object.hasOwn(profiles,s.kind)))) badSample();
    const max = s.kind===undefined ? 50 : profiles[s.kind].max;
    if (![s.width,s.height].every(x => Number.isFinite(x) && x>0 && x<=max)) badSample();
    const fields = [s.prep];
    if (s.opp != null) fields.push(s.opp);
    if (training) fields.push(s.top, s.bottom);
    for (const grid of fields) {
      if (!grid || grid.length !== PIXELS) badSample();
      for (let i=0; i<PIXELS; i++) {
        if (!Number.isFinite(grid[i]) && !Number.isNaN(grid[i])) badSample();
      }
    }
    let count = 0, area = 0, sum = 0;
    for (let i=0; i<PIXELS; i++) {
      if (Number.isFinite(s.prep[i])) {count++; sum += clip(s.prep[i]/6);}
      if (!training) continue;
      const t = s.top[i], b = s.bottom[i];
      if (Number.isNaN(t) && Number.isNaN(b)) continue;
      if (!(t >= b && Math.abs(t)<=SCALE && Math.abs(b)<=SCALE)) badSample();
      area++;
    }
    if (count < 4 || (training && area < 4)) badSample();
    return sum/count;
  }

  // The predictor needs only an operator-defined crop, preparation and optional
  // opposing arch. Restoration heights are used as responses, never as features.
  function features(s, mean, f, i) {
    f.set(basis[i]);
    const p = s.prep, v = i % SIZE, h = Math.floor(i/SIZE);
    const pMissing = !Number.isFinite(p[i]);
    const q = s.opp == null ? NaN : s.opp[i];
    const oMissing = !Number.isFinite(q);
    const {center,spread} = profiles[s.kind??'crown'];
    const x = (s.width-center)/spread, y = (s.height-center)/spread;
    const a = pMissing ? 0 : p[i];
    const left = v>1 && Number.isFinite(p[i-2]) ? p[i-2] : a;
    const right = v<SIZE-2 && Number.isFinite(p[i+2]) ? p[i+2] : a;
    const down = h>1 && Number.isFinite(p[i-2*SIZE]) ? p[i-2*SIZE] : a;
    const up = h<SIZE-2 && Number.isFinite(p[i+2*SIZE]) ? p[i+2*SIZE] : a;
    const z = clip(a/6), gap = oMissing ? 0 : clip((q-a)/6);
    let k = SPATIAL;
    f[k++] = clip(x);
    f[k++] = clip(y);
    f[k++] = clip(x)*f[3];
    f[k++] = clip(y)*f[4];
    f[k++] = +pMissing;
    f[k++] = z;
    f[k++] = z*z;
    f[k++] = z*(f[3]+f[4])*.5;
    f[k++] = clip(((left+right+down+up)*.25-a)/3);
    f[k++] = clip((right-left)/4);
    f[k++] = clip((up-down)/4);
    f[k++] = clip((Math.min(left,right,down,up)-a)/4);
    f[k++] = +oMissing;
    f[k++] = oMissing ? 0 : clip(q/8);
    f[k++] = gap;
    f[k++] = gap*gap;
    f[k++] = mean;
  }

  // Factor a packed positive definite matrix using diagonal regularization.
  function factor(a, n, lambda) {
    const L = new Float64Array(tri(n));
    for (let i=0; i<n; i++) {
      const ii = tri(i);
      for (let j=0; j<=i; j++) {
        const jj = tri(j);
        let t = a[ii+j];
        for (let k=0;k<j;k++) t -= L[ii+k]*L[jj+k];
        if (i===j) {
          if (!(t+lambda > 0)) invalid();
          L[ii+j] = Math.sqrt(t+lambda);
        } else L[ii+j] = t/L[jj+j];
      }
    }
    return L;
  }
  function solve(L, rhs) {
    const z = Float64Array.from(rhs);
    for (let i=0;i<D;i++) {
      const ii=tri(i);
      for (let j=0;j<i;j++) z[i] -= L[ii+j]*z[j];
      z[i] /= L[ii+i];
    }
    for (let i=D-1;i>=0;i--) {
      for (let j=i+1;j<D;j++) z[i] -= L[tri(j)+i]*z[j];
      z[i] /= L[tri(i)+i];
      if (!Number.isFinite(z[i])) invalid();
    }
    return z;
  }

  function checkMatrix(a,n) {
    if (!Array.isArray(a) || a.length!==tri(n) ||
        !Number.isSafeInteger(a[0]) || a[0]<0 || a[0]>LIMIT*PIXELS) invalid();
    const tol = a[0]*1e-8;
    for (let k=0;k<a.length;k++) if (!Number.isFinite(a[k]) || Math.abs(a[k])>a[0]+tol) invalid();
    for (let i=0;i<n;i++) if (a[tri(i)+i]<0) invalid();
    factor(a,n,Math.max(1e-8,tol));
  }
  // A shared ridge surface is smooth. Learn a second, spatial intercept
  // for each normalized cell, including cells between separate units. The
  // sufficient statistics for a ridge residual are sum(y) and sum(features).
  // Keep them additive so merging does not freeze the first lab's weights.
  const LOCAL = D - SPATIAL;
  const detailFields = ['hits','top','bottom','covered','empty'];
  const lengthOf = key => (key==='covered'||key==='empty' ? LOCAL : 1)*PIXELS;
  function detailStats(kind) {
    const d={version:1,kind,count:0};
    for (const key of detailFields) d[key]=Array(lengthOf(key)).fill(0);
    return d;
  }
  function checkDetail(d,s) {
    if (!d || Object.keys(d).sort().join(',')!=='bottom,count,covered,empty,hits,kind,top,version' ||
        d.version!==1 || !['veneer','bridge','rpd'].includes(d.kind) ||
        !Number.isSafeInteger(d.count) || d.count<1 || d.count>s.count) invalid();
    for (const key of detailFields)
      if (!Array.isArray(d[key]) || d[key].length!==lengthOf(key)) invalid();
    let area=0,top=0,bottom=0;
    const sumsIn=new Float64Array(LOCAL),sumsOut=new Float64Array(LOCAL);
    for (let i=0;i<PIXELS;i++) {
      const n=d.hits[i],t=d.top[i],b=d.bottom[i];
      if (!Number.isSafeInteger(n) || n<0 || n>d.count || !Number.isFinite(t) ||
          !Number.isFinite(b) || b>t || t>SCALE*n || b< -SCALE*n) invalid();
      area+=n; top+=t; bottom+=b;
      for (let j=0;j<LOCAL;j++) {
        const k=i*LOCAL+j, a=d.covered[k], c=d.empty[k];
        if (!Number.isFinite(a) || !Number.isFinite(c) ||
            Math.abs(a)>n+1e-8 || Math.abs(c)>d.count-n+1e-8) invalid();
        sumsIn[j]+=a; sumsOut[j]+=c;
      }
    }
    const extra=s.count-d.count;
    if (area<4*d.count || s.inside[0]-area<4*extra || s.inside[0]-area>PIXELS*extra) invalid();
    // New snapshots include every order. A mixed-age merge may include
    // additional legacy observations in the global model only.
    const exceeds=(a,b,left)=>Math.abs(a-b)>left+1e-8*s.count*PIXELS;
    const left=s.inside[0]-area;
    if (exceeds(top/SCALE,s.inside[tri(D)],left) ||
        exceeds(bottom/SCALE,s.inside[tri(D+1)],left)) invalid();
    for(let j=0;j<LOCAL;j++){
      const k=tri(SPATIAL+j);
      if(exceeds(sumsIn[j],s.inside[k],left) ||
         exceeds(sumsOut[j],s.outside[k],PIXELS*extra-left)) invalid();
    }
  }

  function addDetail(d,s,f,i,weight) {
    const hit=Number.isFinite(s.top[i]);
    if (hit) {
      d.hits[i]+=weight;
      d.top[i]+=weight*s.top[i];
      d.bottom[i]+=weight*s.bottom[i];
    }
    const sums=hit?d.covered:d.empty;
    for (let j=0;j<LOCAL;j++) sums[i*LOCAL+j]+=weight*f[SPATIAL+j];
  }
  function mergeDetail(s,d){
    if (s.detail && s.detail.kind!==d.kind) invalid();
    const out=s.detail??=detailStats(d.kind);
    out.count+=d.count;
    for (const key of detailFields)
      for(let i=0;i<out[key].length;i++) out[key][i]+=d[key][i];
  }

  function fitDetail(d,model) {
    const detail={kind:d.kind,mask:[],top:[],bottom:[]};
    // Spatial features are identical across orders at a given cell. Only
    // scan-dependent features need per-cell accumulators.
    function total(weights,i,all=false) {
      let z=0;
      for(let j=0;j<SPATIAL;j++)z+=weights[j]*basis[i][j];
      z*=all?d.count:d.hits[i];
      for(let j=0;j<LOCAL;j++){
        const k=i*LOCAL+j;
        z+=weights[SPATIAL+j]*(d.covered[k]+(all?d.empty[k]:0));
      }
      return z;
    }
    const fraction=d.count/model.count;
    for(let i=0;i<PIXELS;i++) {
      const n=d.hits[i];
      // Shrink sparse cells toward the shared model. Avoid highly localized
      // corrections from single observations and bound extrapolation.
      const delta=n-total(model.mask,i,true);
      detail.mask.push(d.count<4?0:fraction*.32*clip(delta/(.32*(d.count+4))));
      for(const key of ['top','bottom']){
        const residual=d[key][i]-SCALE*total(model[key],i);
        detail[key].push(n<3?0:fraction*.65*clip(residual/(.65*(n+2))));
      }
    }
    return detail;
  }

  function validate(s) {
    const extended=s&&Object.hasOwn(s,'detail');
    const fields=extended?'count,detail,format,inside,outside':'count,format,inside,outside';
    if (!s || Object.keys(s).sort().join(',')!==fields ||
        s.format!==FORMAT || !Number.isSafeInteger(s.count) ||
        s.count<0 || s.count>LIMIT) invalid();
    checkMatrix(s.inside,D+2); checkMatrix(s.outside,D);
    if (s.inside[0]+s.outside[0]!==s.count*PIXELS || s.inside[0]<4*s.count) invalid();
    // Positional moments are invariant across all orders and labs.
    for (let k=0;k<fixed.length;k++)
      if (Math.abs(s.inside[k]+s.outside[k]-fixed[k]*s.count)>1e-8*s.count*PIXELS) invalid();
    if (extended) checkDetail(s.detail,s);
    return s;
  }

  function add(stats,sample) {
    validate(stats);
    if (stats.count===LIMIT) invalid();
    const mean = verifySample(sample,true);
    if (stats.detail && stats.detail.kind!==sample.kind) badSample();
    const detail=sample.kind&&sample.kind!=='crown'?(stats.detail??=detailStats(sample.kind)):null;
    const f = new Float64Array(D+2);
    // A chair may provide just one STL even when the lab exported both.
    // Share one case's weight between the two input conditions. This happens
    // only for training rows, after holdout assignment. Preserve v1 crowns.
    const variants=sample.kind && sample.kind!=='crown' && sample.opp
      ? [sample,{...sample,opp:null}] : [sample];
    for(const input of variants)for(let i=0;i<PIXELS;i++) {
      features(input,mean,f,i);
      if(detail)addDetail(detail,sample,f,i,1/variants.length);
      if (Number.isNaN(sample.top[i])) accumulate(stats.outside,f,D,1/variants.length);
      else {
        f[D] = sample.top[i]/SCALE;
        f[D+1] = sample.bottom[i]/SCALE;
        accumulate(stats.inside,f,D+2,1/variants.length);
      }
    }
    if(detail)detail.count++;
    stats.count++;
    return stats;
  }

  function merge(list) {
    if (!Array.isArray(list) || !list.length) invalid();
    const out = create();
    for (const s of list) {
      validate(s);
      if (!s.count || out.count+s.count>LIMIT) invalid();
      out.count += s.count;
      if(s.detail)mergeDetail(out,s.detail);
      for (const key of ['inside','outside']) {
        const dst=out[key], src=s[key];
        for (let i=0;i<dst.length;i++) dst[i]+=src[i];
      }
    }
    return validate(out);
  }

  function fit(stats) {
    const {count,inside,outside} = validate(stats);
    if (!count) invalid();
    // Occupancy is least squares on {0,1}. Because the first feature is the
    // intercept, the occupied cells' first column already equals X' y.
    const all = outside.map((x,i)=>x+inside[i]);
    const mask = solve(factor(all,D,count*PIXELS*.0002),
      Array.from({length:D},(_,i)=>inside[tri(i)]));
    const surface = factor(inside,D,inside[0]*.0002);
    const target = j => solve(surface,inside.slice(tri(j),tri(j)+D));
    const model={mask,top:target(D),bottom:target(D+1),count};
    if(stats.detail)model.detail=fitDetail(stats.detail,model);
    return model;
  }

  function score(weights,f) {
    let value=0;
    for (let k=0;k<D;k++) value+=weights[k]*f[k];
    return value;
  }
  function predict(model,sample) {
    const mean = verifySample(sample,false);
    const local=model.detail;
    if(local && local.kind!==sample.kind)badSample();
    const f = new Float64Array(D);
    const top = new Float32Array(PIXELS).fill(NaN);
    const bottom = new Float32Array(PIXELS).fill(NaN);
    for (let i=0;i<PIXELS;i++) {
      features(sample,mean,f,i);
      if (score(model.mask,f)+(local?local.mask[i]:0)<.5) continue;
      const t=score(model.top,f)*SCALE, b=score(model.bottom,f)*SCALE;
      const correctedTop=t+(local?local.top[i]:0),correctedBottom=b+(local?local.bottom[i]:0);
      if(correctedTop>=correctedBottom && correctedTop<=SCALE && correctedBottom>=-SCALE){
        top[i]=correctedTop; bottom[i]=correctedBottom;
      }else if(t>=b && t<=SCALE && b>=-SCALE){
        top[i]=t; bottom[i]=b;
      }
    }
    return {top,bottom};
  }

  // Top-envelope error in mm over truth-covered cells of all validation orders.
  // Missing predictions incur 4 mm. Baseline is prep + 1.5 mm, or anchor + 1.5
  // where no prep exists. Coverage measures recall of the true footprint.
  function evaluate(model,samples) {
    if (!Array.isArray(samples) || !samples.length) badSample();
    let n=0,hits=0,err=0,base=0;
    for (const s of samples) {
      verifySample(s,true);
      const output=predict(model,s);
      for (let i=0;i<PIXELS;i++) {
        const t=s.top[i]; if (Number.isNaN(t)) continue;
        n++;
        base+=Math.abs(t-((Number.isFinite(s.prep[i]) ? s.prep[i] : 0)+1.5));
        if (Number.isFinite(output.top[i])) {hits++;err+=Math.abs(t-output.top[i]);}
        else err+=4;
      }
    }
    return {mae:err/n, baseline:base/n, coverage:hits/n};
  }
  globalThis.CrownML = Object.freeze({create,add,validate,merge,fit,predict,evaluate});
})();

(() => {
  'use strict';

  // Binary v1: OYCROWN | version | salt (16) | IV (12) | ciphertext | tag (16).
  // Authenticate the entire header. The version fixes the KDF cost and key size,
  // so a file cannot request excessive work or select a weaker algorithm.
  const magic = new Uint8Array([79, 89, 67, 82, 79, 87, 78, 1]);
  const headerSize = 36, tagSize = 16, maxSize = 16 * 1024 * 1024;
  const maxPlain = maxSize - headerSize - tagSize;
  const readError = 'Cannot open this model. Check the passphrase, file and trainer version.';
  const writer = new TextEncoder();

  function ensureReady(passphrase) {
    if (!globalThis.crypto?.subtle || typeof globalThis.crypto.getRandomValues !== 'function') {
      throw new Error('Web Crypto is unavailable. Use a current browser with local file encryption support.');
    }
    if (typeof passphrase !== 'string' || Array.from(passphrase.trim()).length < 12) {
      throw new Error('Use a passphrase of at least 12 characters, excluding surrounding spaces.');
    }
  }

  async function getKey(passphrase, salt, usage) {
    const bytes = writer.encode(passphrase);
    const subtle = globalThis.crypto.subtle;
    try {
      const material = await subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
      return await subtle.deriveKey(
        {name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt},
        material, {name: 'AES-GCM', length: 256}, false, [usage]
      );
    } finally {
      bytes.fill(0);
    }
  }

  function params(header) {
    return {name: 'AES-GCM', iv: header.subarray(24), additionalData: header, tagLength: 128};
  }

  async function seal(payload, passphrase) {
    ensureReady(passphrase);
    let plain;
    try {
      const text = JSON.stringify(payload);
      if (!text || text.length > maxPlain) throw new Error();
      plain = writer.encode(text);
      if (plain.length > maxPlain) throw new Error();
      const header = new Uint8Array(headerSize);
      header.set(magic);
      globalThis.crypto.getRandomValues(header.subarray(8));
      const key = await getKey(passphrase, header.subarray(8, 24), 'encrypt');
      const body = await globalThis.crypto.subtle.encrypt(params(header), key, plain);
      return new Blob([header, body], {type: 'application/octet-stream'});
    } catch {
      throw new Error('Could not encrypt this model. Use a valid model smaller than 16 MiB.');
    } finally {
      plain?.fill(0);
    }
  }

  async function open(fileBlob, passphrase) {
    ensureReady(passphrase);
    let plain;
    try {
      const size = fileBlob.size;
      if (!Number.isSafeInteger(size) || size <= headerSize + tagSize || size > maxSize) throw new Error();
      const bytes = new Uint8Array(await fileBlob.arrayBuffer());
      if (bytes.length !== size || !magic.every((byte, i) => bytes[i] === byte)) throw new Error();
      const header = bytes.subarray(0, headerSize);
      const key = await getKey(passphrase, header.subarray(8, 24), 'decrypt');
      plain = new Uint8Array(await globalThis.crypto.subtle.decrypt(
        params(header), key, bytes.subarray(headerSize)
      ));
      return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(plain));
    } catch {
      throw new Error(readError);
    } finally {
      plain?.fill(0);
    }
  }

  globalThis.CrownUSB = Object.freeze({seal, open});
})();

(() => {
  'use strict';
  // Legacy crowns retain their original schema, including practice files.
  // Every other kind must match both its schema ID and its explicit type.
  const schemes=Object.freeze({
    crown:'oyudent-single-crown-25-v1',
    veneer:'oyudent-veneer-25-v2',
    bridge:'oyudent-bridge-25-v2',
    rpd:'oyudent-rpd-25-v2'
  });
  const labIds=['A','B','C','D','E'];
  const MAX=20000;
  const fail=message=>{throw new Error(message)};
  const keys=(obj,props)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).sort().join('|')===props.split(' ').sort().join('|') &&
    Object.keys(obj).length===props.split(' ').length;
  const int=x=>Number.isSafeInteger(x)&&x>=0&&x<=MAX;
  const invalid=()=>fail('Model contents do not match this trainer. Use an original supported export.');
  const known=kind=>typeof kind==='string'&&Object.hasOwn(schemes,kind);
  function kindOf(payload){
    if(!payload||typeof payload!=='object')invalid();
    const kind=Object.hasOwn(payload,'restoration')?payload.restoration:'crown';
    if(!known(kind)||payload.scheme!==schemes[kind]||
       (kind==='crown'&&Object.hasOwn(payload,'restoration')))invalid();
    return kind;
  }
  const header=kind=>kind==='crown'?{scheme:schemes.crown}:{scheme:schemes[kind],restoration:kind};
  function validate(payload) {
    const expected=kindOf(payload)==='crown'?'scheme kind demo reports stats':'scheme kind demo reports stats restoration';
    if(!keys(payload,expected) ||
       !['lab','combined'].includes(payload.kind) || typeof payload.demo!=='boolean' ||
       !Array.isArray(payload.reports)||payload.reports.length<1||payload.reports.length>5||
       (payload.kind==='lab')!==(payload.reports.length===1))invalid();
    const seen=new Set();let count=0;
    for(const r of payload.reports) {
      if(!keys(r,'lab train held skipped duplicate metrics')||!labIds.includes(r.lab)||seen.has(r.lab)||
          ![r.train,r.held,r.skipped,r.duplicate].every(int)||r.train<4||r.held<1||
          r.held!==Math.floor((r.train+r.held)/5)||!keys(r.metrics,'mae baseline coverage'))invalid();
      const {mae,baseline,coverage}=r.metrics;
      if(![mae,baseline,coverage].every(n=>Number.isFinite(n)&&n>=0&&n<1000)||coverage>1)invalid();
      count+=r.train;seen.add(r.lab);
    }
    CrownML.validate(payload.stats);
    if(payload.stats.count!==count)invalid();
    const detail=payload.stats.detail;
    if(detail && (detail.kind!==kindOf(payload) || payload.kind==='lab' && detail.count!==count))invalid();
    return payload;
  }
  globalThis.CrownModel=Object.freeze({labIds,kindOf,validate,known,header,MAX});
})();

globalThis.CrownPractice=Object.freeze({"crown":{"count":8,"mask":[1.0300914773982053,-0.004595181068613385,-0.08084392992848564,-0.6722061237009364,-0.6885975274858565,-0.0005832772731813298,0.023341258567933766,0.007338330845635219,0.005468756665403013,0.10565421578561834,-0.0043287662874574185,-0.1714132790440523,0.21687962054864918,0.6343045843190106,0.70039883425677,0.3364671614325477,0.5383210863755178,0.03455949254027884,0.09380190566612914,0.7659164143134553,0.5409982872782243,0.036135519801956895,0.09126660353139703,0.7708362637388019,0.22065927383358477,0.6305026709847078,0.69762331552687,0.33989413027837945,0.021697064196580053,0.061909202569422825,0.007331264883396489,0.026737415331588063,0,0.09730963950046918,0.06388610552667894,-0.07931840308105449,-1.0736277331045987,-0.002194444522671355,0.47623620572472075,2.0789117722338384,0,-0.32073621082303067,-0.5249579205978204,0.4551743721175737,-0.17564983108483756],"top":[-0.006697797766703887,0.00008548102231345606,0.00020290799321758966,-0.005836752612084369,-0.0017511686391038432,0.0001830732180306457,-0.005524768535311609,0.000006106625370289277,-0.00012350524986710952,0.0004722522993548088,-0.0000745391138384022,0.005219297090189573,0.0027832161959818916,0.0002854773880802813,-0.0006201459237292708,0.00277663380319454,0.0020682521796807317,-0.0003802702018687048,0.0002526772561325406,0.0020359151293522708,0.0021151928402107583,-0.0003420496087584847,0.0002431969800236647,0.002102301942611113,0.0028474459820060243,0.00031818387380818037,-0.0005593110259407461,0.0028642922963815747,0.000003940334260074937,0.00010698301914005955,0.000044179614474756856,0.00003945873241258886,0,0.030139709946856903,-0.010964010881399984,0.012113850550776965,-0.00022778454616688502,0.00005201921085213277,-0.00010782456327634927,0.004212007340531978,0,0.04051694918921269,0.023882888971985768,0.027548200120367596,0.0011742360935528503],"bottom":[-0.002342414194944975,0.00006717014093790224,-0.00009069321325558544,-0.005651098415938609,-0.005410064862566005,-0.000029483707984692873,-0.0020873785976669797,0.000006578210135595704,-0.00013479398751283582,0.0007907955441582596,0.00023243936110161088,0.0005043616573491108,-0.0004140145596054307,0.0008309702465321685,-0.0006782281056858212,0.000008452562291517058,0.00014393485083607414,0.0009205294036538674,0.0020147355092312545,0.0001700273268037516,0.000031914210184361404,0.0009891008092908072,0.0021050307294151853,0.00001706388390276557,-0.0005092678347176499,0.0009474684146776363,-0.000611987559689046,-0.00012573561379713408,0.000029853393531195512,-0.000054455651058317,0.000024359444594654656,0.0000356294862875004,0,0.0377999058147765,-0.011918732943321058,0.012175946247586915,-0.0033428104755934807,-0.00003406940380257278,-0.0004721125386498001,0.003741963814469061,0,0.022611515520259633,-0.007651218454187461,-0.007609994332859643,0.00043483687813264274]},"veneer":{"count":8,"mask":[0.8599608840456142,-0.0014656735222238829,1.1225694289965304,-0.016598080116055552,0.2279127694741228,0.0007404630277111625,-0.6933801273011864,-0.00006636617400233577,-0.9170183276237562,0.7046051940911423,-0.0025577326823380897,-1.396882271750991,1.0347092728856577,0.4367774848211323,-0.05750671570573064,0.08384764784431886,0.3207656813647921,0.2600872978589698,-0.08421331598317822,-0.18183384360875612,0.3211833705644493,0.258931742340851,-0.08501716415536616,-0.18259367124395748,1.0340411214561471,0.4357886673868728,-0.0594229974756478,0.08097825330348349,0.01840503470461601,0.07216561116434786,0.007501849540474224,0.011499040452823142,0.6323601293810321,0.26543432659820093,-0.09510621419486841,0.6635302566186257,0.4192353760151861,-0.012784579788995934,1.5864253249517288,0.5872856118727242,-0.07225344792933586,-0.361007531097622,0.1131920950839637,-0.031590046998693805,-0.00901666617280283],"top":[0.009042239565600466,0.0001311365400241284,-0.00016312066438687738,-0.00902771846432759,-0.0033824274354749,-0.000008269534293026256,-0.004747833171820847,0.000022018590967197218,0.00012742649931202958,0.00029206299293186574,0.000039380857507551605,-0.00032566400853175763,0.0010843871234590377,0.001988003592541514,0.0019307434475224184,0.0009814701401309443,0.0018707018065936775,0.003472049206263052,0.003527646142718105,0.0018842536012327082,0.001886772976235892,0.003488168326813044,0.003541291295941682,0.001902693696401201,0.0011123421657812302,0.0020384043621614295,0.001982944310713925,0.0010155314323662243,-0.0000332800377778914,0.0006658382279522544,0.00031274043107610297,-0.000691155589295449,0,0.02857204976767264,-0.0024093772786787245,0.011339337228074883,-0.001982643391678459,0.00008350506562807929,-0.0010484553917583558,0.0052906560047570545,0.0008643204327250229,0.003590057098374774,0.00011795317897739908,-0.0009025248570102712,-0.00004753649743638242],"bottom":[0.002090713541566695,0.0001308084269860055,-0.00016388995199811222,-0.007604576847149149,-0.0012242128008446423,-0.000040864130713655456,-0.0028322720695831156,0.000030882281188048194,0.00013016123580164097,0.0002907145682872844,0.000044536127484257155,0.00036792861101593723,0.0005242933917078142,0.0009536167214419213,0.0008948371209420635,0.00043008080742659873,0.0008165933040353831,0.0016842868728610915,0.0017395506131794283,0.0008268942738148589,0.0008315728179093561,0.0017004099322739472,0.001756349815818784,0.0008463119340048224,0.000558204490271198,0.0010009955063827874,0.0009476404209088137,0.0004608434906795378,-0.00012147051671866117,0.000026470456760809733,0.00020311798344062708,-0.0002602823083994996,0,0.027999527771473118,-0.0024067992090827965,0.011142857303244722,-0.001844489961975057,0.000051341362855151425,-0.0010665055202239572,0.005543482366569916,0.00023622030778417652,0.003523276836502332,-0.001498304964086084,-0.0012630372719567003,0.00002368754652825209],"detail":{"kind":"veneer","mask":[0.30608506899321936,0.029685476663878222,-0.10199419865611942,-0.11402859162215132,-0.2860080821343142,-0.32,-0.32,0.13772994421419305,0.0922196153984117,0.05654725713076163,0.029644041062399706,0.012104821043523211,0.00604504379533973,0.011542186156755285,0.029219367047425893,0.05618219689402075,0.09189042101787688,0.1376468010575791,-0.32,-0.32,-0.28437810786402706,-0.11210125777410991,-0.10934894301372028,0.03342469835252905,0.3122156763073677,0.15677990240410408,0.011757852894387988,-0.07670311565403998,0.32,0.24787718805526077,0.15900027105891062,0.10833743875195417,0.07821552858269273,0.05613364247156438,0.03843238764508761,0.024214348763478208,0.014393886898071605,0.010876963184530835,0.013809345346748863,0.02374953826645617,0.03791772657846071,0.055542596704405284,0.07821307777747818,0.108304147553519,0.15853761422544244,0.2475713607339294,0.32,-0.07493456923964698,0.004180207026773263,0.1605685695162279,-0.046837717921979466,-0.18825812940579695,-0.26084051740234204,0.197335771135433,0.09635095232626652,0.03342674542135615,0.008711282827223037,0.001145526307335739,-0.00233083342197693,-0.00442915652935616,-0.006308705933907088,-0.0076589848808500775,-0.00833384037303849,-0.007578327882136193,-0.006253044697980936,-0.004478847304619412,-0.002492505926050696,0.0015253746917636146,0.009131866954330103,0.034067135427300485,0.09674073270703198,0.1999834578807857,-0.25847208880279054,-0.1966496847691677,-0.04369084975609867,0.006502483682588418,-0.1253899664699654,0.26558674538845695,0.11693052306867006,0.014704825749179529,-0.029331294571457,-0.03629444704126916,-0.027622471978942784,-0.017649458101025438,-0.010698187234122525,-0.005915336819985129,-0.002716687572144642,-0.0018680640577001624,-0.002625190244833468,-0.005651771950892098,-0.01077321626870894,-0.01802928828353586,-0.02729524915464425,-0.03580257852047571,-0.029509945195344965,0.014710731002185007,0.11757752496553169,0.2673796703286856,-0.12449788594788512,-0.0025312223634264526,-0.13540433667654378,-0.23042577772672446,0.18648802506611495,0.059505820230187245,-0.026184522678879794,-0.05773225868672016,-0.054184336000865,-0.037207557712051496,-0.020364939030580828,-0.008456283104567882,-0.0001370714433854836,0.005298867143280095,0.007068002740875306,0.0053791088250588395,-0.0001848826990558846,-0.008778424441941842,-0.020452189496461624,-0.037306610028216156,-0.05473209492689435,-0.057818141028842834,-0.025636005063265355,0.0596197223302557,0.18847618309557013,-0.2293943708587706,-0.14378817582975006,-0.05201703825931874,-0.32,0.1693935612771575,0.03468936964648036,-0.03689294920605028,-0.06000579701775581,-0.0528868679164473,-0.03331026812483377,-0.014295225529770288,-0.001476372566916536,0.00798530268591513,0.013951228783952573,0.016125957939412554,0.014074645318885658,0.007876564325189017,-0.0016825625690056376,-0.01416092431063539,-0.03327142599131176,-0.05276258807643197,-0.05991089024930693,-0.03659626398273967,0.035218884992101206,0.16898643055081056,-0.32,-0.05118124982432196,-0.1387845735152066,0.28507477854903335,0.14336943590252482,0.026612419626163675,-0.034112917660979424,-0.05192969582915108,-0.04449654783794918,-0.026623751959996042,-0.008433859031411325,0.003990838181781919,0.01276356345625233,0.018465256670039253,0.02078100670554754,0.01864242520376247,0.012787911371312743,0.0037319477555387195,-0.008378709929635964,-0.02657277857747653,-0.044662003020578364,-0.051873670677842654,-0.03370295022583185,0.026292658982478942,0.14292757786570917,0.2865396409615676,-0.13912413388363232,-0.22715495183060636,0.23832457833181792,0.12209141610912586,0.021140326530959985,-0.030187293233405597,-0.044795541447795045,-0.038533902522683704,-0.022755366762185744,-0.007332465907262886,0.003653463379909609,0.01147706936658614,0.01653684893802258,0.018461972025207496,0.016541654953029283,0.011218403104018115,0.0035988523432827586,-0.007287689331206753,-0.023033836878072922,-0.03867315202933671,-0.04467504362766188,-0.030617351948766323,0.0208615067023971,0.12207808701666624,0.23950021669244081,-0.2268446772607485,-0.316573512899986,0.1917709491564322,0.09944740423722755,0.013552955208189964,-0.029802060836030986,-0.04085803577211437,-0.03569174375746886,-0.022436305128442566,-0.009097704392993696,0.0005267663638757192,0.0073842664772297475,0.011671303547983923,0.01306463290441736,0.011640928364780478,0.007282044722783265,0.0006172196815298718,-0.008880582370387321,-0.02220370280503866,-0.035470435956372004,-0.04050702932808234,-0.029757484333477358,0.013003639173250946,0.09895933522779073,0.1931678281180441,-0.3162199246091767,-0.32,0.1474569130504228,0.07655221375659653,0.0052616284550658,-0.030628632171852008,-0.03963714364513482,-0.03394911299823959,-0.022576458680420096,-0.011170761346807872,-0.0020524711644123173,0.004012880508991254,0.007512486852585543,0.008909198793814873,0.007431272164171315,0.0039224465658095715,-0.0019980955586998603,-0.010982940604896019,-0.022466139611320823,-0.03394746030358172,-0.03944288111728408,-0.030958498797354725,0.004608555407359013,0.07619443672556714,0.1483319346316918,-0.32,-0.32,0.10904466024178895,0.058253813816179376,0.00039728887667707846,-0.028533135545052733,-0.03496728403017639,-0.02900649764764296,-0.018834709623906914,-0.008655601230314947,-0.00017191158056976502,0.005218707095677585,0.007970402745384039,0.009388168984371855,0.007661423638895437,0.0050548465835609235,-0.000010963481693160304,-0.008635047423346828,-0.01889416319328241,-0.028815533154965767,-0.035175925171128185,-0.028966337766992943,0.000010247619596596518,0.057321365639246696,0.10962088955227633,-0.32,0.16918527501782632,0.07977116058712194,0.04742958059954114,0.002500543677434205,-0.020294496690391593,-0.024204537942172852,-0.017687822245411766,-0.00867385964257883,0.0007371684430660756,0.008758686747068294,0.013348784010125108,0.015647948710994695,0.016912599700784552,0.015354716640782511,0.013294542753081805,0.008899653259783074,0.0009194184962408869,-0.008452395559274944,-0.017452686445469677,-0.024121809553161164,-0.020384690942227987,0.002222110627152496,0.046670263738239015,0.08042890338242836,0.16953804730085054,0.12834411074058044,0.058035959767761255,0.04199947805833726,0.007781574184122508,-0.009207404955252704,-0.01143493033766093,-0.004822145229831895,0.00355402716408304,0.012055604062640207,0.019510598501527664,0.023427322768210468,0.02506303067844466,0.026067712664305562,0.024744120487754317,0.02327065453018322,0.019571329024872686,0.012120151218644924,0.003568596811960904,-0.004686174347646807,-0.011547659328283576,-0.00957254628253379,0.0074492620067593655,0.0410812233421681,0.058584396049351145,0.1287899518985931,0.09579483858380819,0.041052950598239185,0.03729992199492512,0.011477155148517253,-0.0009582348068433908,-0.001660230009928358,0.004667107640308199,0.012586303987222568,0.020571347284908212,0.02731931289685534,0.030639580910076347,0.03168660292895435,0.03241615396969426,0.031347080187215624,0.030461822414924386,0.027379465378885026,0.020572692132099155,0.0126136384497045,0.004819034672530679,-0.0017877664681855698,-0.001194773208414842,0.011148742170152902,0.03637245951089112,0.0416723262891822,0.09607300670219081,0.06758587970983418,0.024809734643067426,0.029167412885792984,0.00949116788564323,0.0006129265679427991,0.0008493395738309317,0.007125454124672137,0.01493690855962878,0.02254484465635794,0.02890344025564584,0.031748021087848764,0.032267879431663836,0.03275580157782465,0.03194640893165679,0.031585805741843,0.02891958392897561,0.022623186031813125,0.01505703406672702,0.007276983352947649,0.0009195135480966807,0.0005925976104069383,0.009224359684299873,0.028491785895800634,0.0256899089238114,0.06791857628047675,0.042942588444265656,0.006777075228516116,0.014943746094974397,-0.0017197195604450322,-0.008542342366022027,-0.007754682912991603,-0.0014628424623546188,0.006729149072750944,0.014409371089717442,0.020620464724807386,0.023261207975706265,0.023614926579678272,0.023792884075906594,0.023462008860403692,0.02303356557069007,0.020599874186217892,0.014394586039472745,0.006746868978444603,-0.001344511796914194,-0.007817733629881918,-0.008645665048156264,-0.00204025912087058,0.01402498524852732,0.007573132088239214,0.04300365024722479,0.023585044329747916,-0.011440713459739037,-0.003740763913346731,-0.019944630046847028,-0.0262518330665776,-0.025206423688009558,-0.018197129390224852,-0.008940641282197515,-0.0005299751041381029,0.0060974579084964,0.008811411542343514,0.009305981338910993,0.00943448935614962,0.009235619936158068,0.008595150394471748,0.006062210260260919,-0.00048055828393200883,-0.008843997531200909,-0.01801268943945885,-0.025057842357603707,-0.02622452337856511,-0.020156525434162617,-0.004485060516143502,-0.010630827123434994,0.023572917710656435,0.013380034589731325,-0.024848065257880414,-0.021006536453429835,-0.03912413212140731,-0.04574934265492736,-0.04462161999583729,-0.03685998568493343,-0.026155701134165987,-0.016722201067178,-0.009500673946051919,-0.006498631615103594,-0.00562656341124157,-0.005015311261442168,-0.005588488393042528,-0.0067368488490192995,-0.009565764551327998,-0.016765032670681634,-0.026122276469398464,-0.03668559139654226,-0.04454304684290866,-0.04576193050336905,-0.03926171232754043,-0.021527513495411675,-0.023865661554988968,0.01364312946790151,0.01909402515955979,-0.02581487861543301,-0.029674084291190006,-0.05255094073288044,-0.061477253044534524,-0.06104787183908908,-0.05281734491804757,-0.04088552414583117,-0.030323669897353987,-0.022420298035269834,-0.018957388584014044,-0.017798768614867438,-0.016942698024685697,-0.017604337971836692,-0.018995416636731065,-0.022468170823746934,-0.030308344938133988,-0.04084603339519581,-0.05260130743777491,-0.061038270914135356,-0.06149048660892535,-0.0526254619435845,-0.030572400214973726,-0.02510008435187805,0.0193181943384478,0.04686354651176505,-0.008305164140506527,-0.02266898940703814,-0.05229274703612008,-0.06534830555796386,-0.06717394228201783,-0.05897927774981164,-0.04634924353261649,-0.03535697044484243,-0.027138980731490125,-0.023359021285483283,-0.021998257822763698,-0.021235706876308935,-0.021801867352971183,-0.023332711947426255,-0.027215125029332807,-0.035241702164222996,-0.04619165766491781,-0.0586941001003658,-0.06670160555938143,-0.06510279018501919,-0.052156395579376014,-0.02330410276670166,-0.00788157910004994,0.047356874909228505,0.1041689573451213,0.03483132668157148,0.007697359290633976,-0.02994912757364447,-0.04891438239710204,-0.05506478722318775,-0.049658251092925404,-0.03854679079665354,-0.02899665074765364,-0.021994487008554962,-0.018722186283649894,-0.017625908510105447,-0.01717085378723097,-0.017470894461905456,-0.01862277636213842,-0.022017261287707278,-0.029076234680719626,-0.03863494700066017,-0.0493910004922625,-0.0549276690955014,-0.04893555757712613,-0.029833057052028433,0.007640844022305915,0.03554931040807441,0.1043980572052153,0.1958437268096991,0.11024462373504904,0.06890410710690713,0.020811463405573383,-0.008483709234407371,-0.02244497794020258,-0.02280736489158179,-0.017088485312434752,-0.011379944177943191,-0.006922489525118388,-0.005713271911746531,-0.005801682138592817,-0.005806606411783507,-0.0055986873490168065,-0.005380437569622181,-0.006782080979473934,-0.011307649370668749,-0.017036035346959043,-0.022568015227467583,-0.02233563228666406,-0.008926229001351132,0.020596889956383757,0.06847244111977406,0.11117789022724318,0.19558583003398522,-0.32,0.2222479473301804,0.16443820266012066,0.10307096485030875,0.05974302760961463,0.03440624054634271,0.025278618440365053,0.02219065217126441,0.020986650520228967,0.02107837115219291,0.018937651326036347,0.016585150116325074,0.015905487381874327,0.01672470405656753,0.019133538819759915,0.021145204597999845,0.021019241378614995,0.02225747192289792,0.025323244177162474,0.0349119393085046,0.0598434954844768,0.10232317464712554,0.16418696681594333,0.22237197978563752,-0.32,-0.21852749643200253,0.32,0.2631934065195854,0.1841009421874275,0.12573696297141054,0.08638622513822933,0.06242248969590233,0.04695748549436041,0.03577229486118457,0.026788365943377565,0.01717204525930057,0.009066283083141021,0.006578324278468791,0.008655927624072154,0.016846885774714975,0.026538733119632583,0.03570686181715425,0.0467957533144053,0.06228046351618015,0.08630885744881452,0.12546313471411658,0.18393504340456243,0.2627700783065574,0.32,-0.21840517821112554,0.013715163714714589,-0.13045358264075532,-0.21562261430858998,-0.32,-0.32,-0.32,0.15956991835289144,0.12852075117174655,0.10516111019643137,0.08691351179017671,0.0707627867766573,0.05920345347132454,0.05554334553623139,0.058738060020303434,0.07037302770586304,0.08658262641057306,0.10506347602710209,0.12854283808033248,0.15935559231287888,-0.32,-0.32,-0.32,-0.2168896986148264,-0.13058392658596904,0.013585622992394254],"top":[0,0,0,0,0,0,0,0.0015342237134844618,-0.00008091672104364456,-0.0006670506737266546,-0.0004520013716093452,-0.0001253746511783671,0.00027006550666737185,-0.00034136847439212307,-0.0005054391712976169,-0.0007460511063594132,0.00002269430760977187,0.0021486949568767953,0,0,0,0,0,0,0,0,0,0,-0.006695415697161167,0.004246518458728821,0.0019250920738601131,-0.0008953831649248568,-0.0032088763196504557,-0.004125380603375684,-0.0036108244853997992,-0.0026364760714463033,-0.001775203468409625,-0.001150675958729419,-0.002034657893196279,-0.002627672286347061,-0.0032762104885621923,-0.003612423331854009,-0.003047907461594379,-0.001156031707805294,0.0009281739923049592,0.003449687467340057,-0.006176116885355865,0,0,0,0,0,0,-0.0018937345115612877,0.0021488308503599066,-0.00007001229905898577,-0.0020115434773015028,-0.003800969340146798,-0.005282407996995797,-0.004302465656789867,-0.0013030974826961027,0.0020638198556757635,0.003788791548748716,0.00219285251929362,-0.0010650881880745367,-0.004288533557924801,-0.005806210468355655,-0.0047185763163109405,-0.002283803706730225,0.00012361889050138686,0.0026346088314506575,-0.000678949595424394,0,0,0,0,0,-0.0026394618384207704,0.002995493282020645,0.002382258339231802,0.001972027127182763,-0.00030203405196465026,-0.0027163157261603566,-0.004319024821673789,-0.0032434002491334543,-0.0004963724595458352,0.003052776740292185,0.005019091811933674,0.0031562279235859414,-0.0005140524304035666,-0.0038370620181255254,-0.005211055981248158,-0.0031446873781455944,-0.00011306893699378762,0.003060783249532673,0.0036530101371019977,0.0034621111793834984,-0.003298610220960058,0,0,0,0,-0.004191410570079094,0.0022684225282598503,0.001641630158146068,0.0031024749802834872,0.004054315092737327,0.0012135237566350376,-0.0011135045719267822,-0.0006305659798652386,0.0023661013883397256,0.0061525943738278245,0.008325899188363017,0.006253789031285706,0.002457486997516245,-0.0006489981834199909,-0.0011139972021886992,0.001692386933614465,0.005120758213092813,0.004021354853644344,0.0016857107790012372,0.0017727053428621578,-0.006191339350169522,0,0,0,0,0.005026862474318572,0.0023061912949393637,0.0018657967012514654,0.0026289256601301323,0.003511172243413796,0.002953084303036491,0.0007978734324028735,0.0010121125799321894,0.004105418975100772,0.008134802668826158,0.010691070051950113,0.008289704433694657,0.004310275305399003,0.0010966527091193611,0.0008877805157592178,0.0035203516638755874,0.0040611926715991235,0.002169627434814192,0.000834988425369998,0.0011143486052502371,0.004626927757985367,0,0,0,-0.002577817998953705,0.0045699701235307755,0.0013627287293582757,0.0012080516148401889,0.0014705467784990487,0.0016816278055942213,0.0013166438535606062,-0.0012046879327536786,-0.0013878371708717198,0.001186381245528878,0.004930405384948423,0.007621050908898664,0.004997550661408301,0.0009328535226756252,-0.0018834176663658831,-0.001362510867488531,0.0017067601993436376,0.0015248373199336918,0.00045436472534943206,0.00019094552475129592,0.0013046712874786428,0.005832726041170089,-0.0022026836429022106,0,0,-0.006871790809023223,0.002427380818477798,0.001134196898028117,0.00013656071935730374,0.000062017746248344,-0.00019859642305783968,-0.0013034468414652167,-0.003610577151319472,-0.004666810149268929,-0.0021990986024777114,0.0014500330572888133,0.004027593539200502,0.0014188376371663482,-0.002524342268095836,-0.005041754017201416,-0.003499468045399823,-0.000913640541728622,-0.0002696284300195195,-0.00010640039464355766,0.000331792009017029,0.0019543129521637503,0.0031720157080704415,-0.006117970311047089,0,0,-0.009481336009070206,-0.0005029798817568265,-0.00010839512857176992,0.0002980545836671844,-0.0003203854771865799,-0.0014868739457810421,-0.0027626674951622297,-0.004576648062828159,-0.006375603879507175,-0.004064283491186771,-0.0005266318517096025,0.0018934280537898475,-0.0005952899094090469,-0.004141752864545545,-0.006365681671818457,-0.0043906767962609726,-0.002307990501700008,-0.0010451562752471055,0.00017287553195801663,0.0007185188915005192,0.0003158471385586115,-0.0005275512186343256,-0.010040932496305222,0,0,-0.009965932709220216,-0.0007104550782305098,-0.0015204832547439206,0.0007966921357416722,-0.00016717215588544221,-0.0022974498989678516,-0.0037925599055145475,-0.004781982333018764,-0.006929231762126342,-0.0046361495962022655,-0.001254334397887824,0.0013615042392219224,-0.0014111211950380564,-0.004854073902976453,-0.007090280468538524,-0.00463211079895629,-0.0038823183335274796,-0.0025245119320962853,-0.0006306981282787838,0.0008824665186812909,-0.001651921781133936,-0.001476206205745223,-0.010876227068794696,0,0,-0.009292172847747282,0.0013050904498352444,0.00023195989556614726,0.003796525759576497,0.0026910668851374275,0.0003885718818201767,-0.0015158273736184393,-0.0021357307065370534,-0.004573001563655588,-0.002255961647245286,0.0009173751203588765,0.0037380179527570336,0.0006394643207844554,-0.0025424106697673923,-0.004727623774417111,-0.0018470567841331943,-0.001427111140943893,-0.00020806542252858052,0.0025407240137647947,0.004324129217696182,-0.00013399437951631122,0.0006349272760146186,-0.009383027718049353,0,0.00032143519004230737,-0.007317123224662271,0.003676565108125063,0.002953666318657655,0.006681436223737602,0.0065513632919087066,0.0038709266902042573,0.0020646147877656064,0.001342176534585171,-0.0006973210744543935,0.0015054229494465333,0.004764489103902214,0.007681617913288897,0.004492479400403759,0.0013673167923187182,-0.000765418333626755,0.0015958376881044956,0.002181938626763369,0.0037931816896161763,0.00655892740555002,0.006915908143874727,0.0027408109064832155,0.003733097331243096,-0.007127918124792609,0.0007045839650886649,-0.000010666267710363054,-0.005839862798382778,0.005735244837161791,0.004699045605417185,0.008395741817296099,0.009507403864219999,0.006325908024016158,0.004172800392105991,0.0036015664093135055,0.00188064585698271,0.003912696138146288,0.007199309957964673,0.01018228252407525,0.006957673063065606,0.003849739810335251,0.0019653529746399556,0.0038018660650163127,0.004436462647512673,0.006551116588767059,0.009655024599508089,0.008498089697206801,0.004825798868350439,0.00604215334679905,-0.005511600514395343,0.0005600499444710332,-0.0011214985541064038,-0.0063163208837988104,0.004731838868912597,0.0032023011844032113,0.006212385446039992,0.007986071739440527,0.004371213490930526,0.00160699084210032,0.0007765332930729231,-0.0007266298394227988,0.001026429421838948,0.004231256596331612,0.007222613247470378,0.003971506412304038,0.0009142038091754401,-0.0007337142144018927,0.0009709797888861615,0.0017214337859334352,0.0043399284922975845,0.008074889834386135,0.006139300173489203,0.0029982065089376067,0.004763503104628475,-0.00605128901631744,-0.0008826180758307934,-0.002750033133683494,-0.008364569851006554,0.0023834206924239877,0.0004943791321787572,0.0029634860645011865,0.005009306685567516,0.0008746571285393578,-0.0022255264791363415,-0.0032807630630713905,-0.004757837171257329,-0.0031998839978307106,-0.00006431565709164033,0.0029017289154346314,-0.00031645473638537426,-0.0033331449240730396,-0.004750067842394223,-0.0031435519074575423,-0.00214304406687722,0.0008540023871569602,0.005033132953630837,0.002834034055249735,0.00017767376903186086,0.00240813320481883,-0.008312665060259385,-0.002637673703951693,-0.003987478777023168,-0.009920404366649127,0.0005208206761594169,-0.0017428041501204472,0.000429157280180803,0.0028855808558351016,-0.0015070000566699273,-0.004730612902680331,-0.005684537779538435,-0.006997137213022598,-0.005584984630467283,-0.0023199821534554133,0.0005495611789291034,-0.0024402552735839577,-0.005689328700471741,-0.006984526120551137,-0.005584579310980154,-0.004591075335807027,-0.0014343480161619125,0.0028370511076322383,0.00031745987890587914,-0.001840591492626098,0.0005695614473086863,-0.009996272609149105,-0.0037727279644018453,-0.003850657132302615,-0.0094900023831051,0.0009114723576787886,-0.001151572281740787,0.0011833437095166489,0.004050861375298443,-0.0005093349330192787,-0.0037686303044720763,-0.004701727472070871,-0.005985127562050074,-0.004749575500274972,-0.0014237035005230326,0.0013882187230397137,-0.0015138269195340117,-0.004904478765381093,-0.00603248812542585,-0.004679253447390686,-0.0037208371128582664,-0.0005282499069394042,0.003913302122764239,0.00099010998055169,-0.0013066166890730367,0.000968457773962017,-0.009604509576970944,-0.0035417167394748987,-0.0016699063367737522,-0.007134184260162824,0.002053743003135233,-0.00044779110849684227,0.0015069709361203553,0.004256739766215478,0.000022911521902457823,-0.0026172392227199913,-0.002989628349435769,-0.00404363220004802,-0.002776603407998479,0.0008485555342948814,0.003972879813672136,0.000842191798161629,-0.002886757349399538,-0.004099759492081567,-0.003000884332987663,-0.002486737375597503,0.00014976214776130092,0.004065078887894558,0.001394457619508316,-0.0005882432975027995,0.0018622036125272247,-0.0074193254077338676,-0.001776673023938713,-0.00009530864802473893,-0.005756066829937392,0.002045829311597869,-0.00016793544851290143,0.0022223352413894394,0.005114632242453254,0.0016018219292012858,-0.00031158980000087764,0.00015516844649612337,-0.0005287468598906387,0.0010509664370148997,0.004857116838115516,0.008131420649837474,0.004945086027438528,0.0010814483171336599,-0.0005862440622930621,0.00013290947019903854,0.000031761334334934334,0.0019300048286047477,0.00503645436257596,0.0023002166703441685,0.0002511480223173379,0.00223973641194033,-0.006137782360832748,-0.00027402940722180973,0.000747821829226103,-0.004180291128864211,0.001981260074491942,0.00005862807467837961,0.003069356089381481,0.0059976251676512335,0.0031871649998945098,0.0021317235711541646,0.0029972667752831586,0.002473881600401473,0.004431812616513753,0.008429780702710055,0.011560108407498326,0.008439609496608292,0.004299194513039862,0.0022800882991813156,0.0028175502738910117,0.0020924161237615203,0.003325963700102186,0.005788255406022635,0.0031566939966130025,0.0007296609503486095,0.0025430744394397188,-0.004744495494555795,0.0012168377554952591,0.0024456254743007834,-0.003582919318105926,0.002010865531121012,0.00020118284261214648,0.0032279405167055853,0.005049377221097018,0.0018716676252849675,0.0007552641943950889,0.0014643208900357862,0.0001937494633070358,0.0023144787867124704,0.006383101516065004,0.009275717976933252,0.006410912878507436,0.0023553410733020645,0.00008920992723560062,0.0012270277403701791,0.0005673315353658559,0.0016991353725990701,0.00456587219439335,0.0028261292322927733,0.0002619780903640123,0.0023459980962154624,-0.004165630994123782,0.002568551473507563,0.0057620766504671295,-0.0028131002050086674,0.002156359389142859,-0.0008192072677224993,0.0007371653635427356,-0.0003728666463703068,-0.0031933724818749456,-0.0034104182711407025,-0.0022108314811062793,-0.0034993010987274253,-0.0011134653332429245,0.002997463636186826,0.005744377712583671,0.003029781906739171,-0.0007644786512909008,-0.003423244839877082,-0.0024866554572956726,-0.0030551626992209257,-0.002640286741036091,-0.0001965905772368437,0.0005303858419659413,-0.001148938350453288,0.001629312334316857,-0.003069366311501964,0.0053329522610993324,0,-0.00020357843919387443,0.0013796294947125754,-0.002533623508108791,-0.0004788711639025056,-0.0033322356131682443,-0.00591481664162874,-0.005490911259335275,-0.003896302166626864,-0.005423513093101029,-0.002549693199876923,0.0012160531636484784,0.003772872310107989,0.001218635792237599,-0.0024285103844185587,-0.005182878640872169,-0.004323535632114783,-0.00532752605449014,-0.004878701977303246,-0.0030594605896424824,-0.0010029068937567498,-0.0017526047199364627,0.0016201223803883114,-0.0013327234360982487,0,0,-0.0023712462075408777,0.006380126359305738,0.0028969080228492985,0.0023669266454998893,-0.0007320968316512967,-0.0025551060032023456,-0.0018450779892692283,-0.00045205934732290843,-0.0029499955194681074,-0.0020523388622640582,-0.0008446433469978309,0.000850228384011853,-0.0012423423876509964,-0.0024396499502262973,-0.00331288047776015,-0.0008176140481708227,-0.0020878974489535462,-0.0023326235564102406,-0.00009950278596697616,0.0017619736614281401,0.0030959420074473053,0.0076682037347028725,-0.0024321460984079394,0,0,0,0,0,0,0,0.0002194392382223631,0.00006586523947849088,-0.0004602665943178597,-0.002841586080362024,-0.001719486993426811,-0.0005816467598206198,0.0009012746171706887,-0.0009075810300946952,-0.0017372019569276808,-0.0025222171464304834,-0.0005961522122998275,0.0002892578656373157,0.00027908624911698876,0,0,0,0,0,0],"bottom":[0,0,0,0,0,0,0,0.002390965104272069,0.0008406651030393341,0.00009834841956449514,-0.00024743389022804376,-0.0007828845300851263,-0.0009639282169768726,-0.00126113086595403,-0.0005474256550498047,0.000011094855154369921,0.000788247274316442,0.001904974101682022,0,0,0,0,0,0,0,0,0,0,-0.006415257645017292,0.003988179253990509,0.0013638407784503982,-0.00036816924496956287,-0.0016014429967368322,-0.0019583928217708105,-0.0017707859408348182,-0.0017695394574581914,-0.002031711818853155,-0.002071342046442992,-0.002533527738406072,-0.002247956612134683,-0.0023214324507150777,-0.0022280200272104312,-0.001710038008854352,0.00017734008544912917,0.0027929829350596294,0.0055956441978600065,-0.006600671383941626,0,0,0,0,0,0,-0.0007249497832367169,0.0031837261066763878,0.00042089888025247384,-0.001450650216775118,-0.0026842330709996864,-0.0031194109434054765,-0.0019997933035845517,0.00017812856271504085,0.002427678320438953,0.0033961272879837745,0.0024157486223635783,0.00048204299030019104,-0.0016494771465712212,-0.0028270439186124266,-0.002142625142085786,-0.0009613868190039593,0.00047229357474146697,0.0025349693793510265,-0.001896094887198796,0,0,0,0,0,-0.002324188538620975,0.004075418397666031,0.002468014257768969,0.0016647380944569967,-0.0004843950303826394,-0.0021646754474212715,-0.003148578150636383,-0.0020631328031715415,0.00010127870012310858,0.0025258489671272422,0.003673461689163471,0.0025214866678662687,0.0003364090901850858,-0.0016009089716774619,-0.002888764546899614,-0.0021118567855861192,-0.0008852769821748653,0.0007494376915845037,0.0016851745397218122,0.0033814056568556962,-0.0018260072668681905,0,0,0,0,-0.005600387072607793,0.001815333699105404,0.0003826815099402969,0.0011457650107728702,0.0021072089581134325,0.0003561078417849251,-0.0010096271718361693,-0.0005539598315441596,0.0013782778669217067,0.003824339658212273,0.005115516649521057,0.003846005875787473,0.0015176110933975196,-0.0005585041943822367,-0.0011790023545998009,0.00025650067149225465,0.0017223169314410703,0.0007842375689346566,-0.000013756980021850662,0.0022926067476705557,-0.004171048583260495,0,0,0,0,0.005663387896627903,0.001022758741773111,-0.0007242146760297552,-0.0004261494451849278,0.0009955358370546507,0.0013648479780415282,0.00012505809611305097,0.0003629243928257253,0.0022138048552493572,0.004575204201168769,0.0060989122318644284,0.0045844208508041715,0.0021702424243339458,0.00016358139750614068,0.000001322689375093944,0.0012666437659304643,0.0010352063882182684,-0.00021684309758660813,-0.00017596225379162833,0.0016401644186397224,0.00549170828222314,0,0,0,-0.0020380176781277905,0.006117404312499009,0.001145776637475504,-0.0010561368415977768,-0.0016127704495541295,-0.00044991855903088186,0.0005639369819174345,-0.0010305669259796258,-0.0013073304674039222,0.00023263407667162284,0.0024381404689605814,0.004083091725948407,0.0024830391991575774,0.0002862088254834472,-0.0011882725025301965,-0.0010846485267707706,0.00015879095155495458,-0.000447218777278291,-0.0010408051305624499,-0.0004661169571500923,0.0011646369818521408,0.005532223729447594,-0.0027974968372331157,0,0,-0.005338541838028776,0.004534481159894499,0.001876885928882044,-0.0006561360494963253,-0.0014863252677659977,-0.001344362538681554,-0.0007679752473526369,-0.0017912504363254201,-0.0027788166585716923,-0.0014464230686006552,0.0006316577080313302,0.0021025082018790277,0.0005843580422452366,-0.0014106842453569524,-0.0026458819318351703,-0.0017926835089066451,-0.000766892744155534,-0.0009340540327465563,-0.0013310921264356403,-0.00048629129046510734,0.0016109724974516793,0.003721891926789134,-0.005794550113638541,0,0,-0.007918445541875707,0.002212543819694046,0.0013115698092673878,0.0002527517067850094,-0.0008464849758440308,-0.0014001222313177577,-0.0013034347102893308,-0.0018026340422882202,-0.0031191905465719036,-0.0019869347047232646,-0.00028594229141591936,0.000936875965219075,-0.00042093267557432587,-0.002159183188544178,-0.0032433957661178515,-0.001872026727576426,-0.0012864269520655113,-0.001608107868713371,-0.0012352766482013112,-0.00007956767278636813,0.0008841658440227218,0.001958072618503981,-0.00784676519717773,0,0,-0.008893466354399538,0.001592307284737804,0.000017509855605957193,0.0008480403747077251,-0.0009979937491402802,-0.002192309511521273,-0.002067502436448354,-0.0016709627711973595,-0.00342816296468107,-0.0022682142684389726,-0.0007692488270951258,0.0006023446817603695,-0.0009561202897371503,-0.0024642407868474157,-0.003483198346911953,-0.0018305325999135036,-0.001995229332137738,-0.0020845415673684587,-0.0009011599266758541,0.00045018725787328295,-0.00014573520347433978,0.002077162121478171,-0.008156673549066663,0,0,-0.008500215449214555,0.002741216494838139,0.0008073330098526621,0.0029273717545517247,0.0009645158161901924,-0.0008600660826569407,-0.0007483450085916665,0.0000010467844354877799,-0.0020641942750903477,-0.0009758386241704109,0.0004053871092877248,0.001970252828782293,0.00012629650166720018,-0.0009366772094685949,-0.0020078192783488102,-0.00002867255531220359,-0.0003746988675684904,-0.00028974397036802825,0.0012267169107563537,0.0027736110535485194,0.0008736671012953167,0.0035098905445820174,-0.0080078732371196,0,-0.00038364330360565193,-0.007465770665521454,0.00456205574079338,0.0023792368450501924,0.00430850255929355,0.0033385173844168725,0.0013943158300241398,0.0011667683571221499,0.0017092474387959912,0.000013412405711532573,0.0010322370189796094,0.0023636744432472766,0.003995032269121035,0.0020803374345897295,0.000980089717872934,0.00004918814846348596,0.0017481085516147577,0.001496688804553603,0.0016126308009851709,0.0034625458014248657,0.004225349635676845,0.002352428075732116,0.004722988891918201,-0.007330927597090975,-0.0004420787034685514,-0.001085849464137123,-0.006760761244927638,0.006058823787274426,0.0035446507054741287,0.00511047420944808,0.005250057665563124,0.0028879778803379665,0.0022614831390392444,0.0026850384603658737,0.001310545594478674,0.0021404892366699625,0.003413491657888068,0.0050569988972937185,0.0030952760823339974,0.0019406229992614324,0.0012145510990769104,0.002667603317327849,0.0022677761627620365,0.002819697952636679,0.005053679449756832,0.004791246398144261,0.0031482876893927647,0.005704551647417011,-0.0069856320647520235,-0.0012587774838050071,-0.0017814727165377242,-0.006682285630942753,0.005492732821034596,0.0027023545331242515,0.0038392006955189936,0.004646561496849566,0.0018696853041629603,0.0007969202831708878,0.001167371845602494,-0.00006230010198069458,0.000562121232110524,0.0018374024118862132,0.003508022513349873,0.0015635983066640158,0.0004955063218103018,-0.00003392857997641663,0.0012791699785104972,0.0010842033707556987,0.0020899182009759044,0.00471002317703575,0.0038569288158362748,0.0027135290152763727,0.005683980598656224,-0.006748023825768002,-0.0014497086324071428,-0.002466278538849931,-0.007667487002167617,0.0043752930229067795,0.0012674859107546844,0.0021003688722429554,0.003181981610661711,0.0000497935717760134,-0.001286233893263411,-0.0010952885276049873,-0.0022570441295004964,-0.001793971400429717,-0.0005557669402641796,0.0010832758034984736,-0.0008371778696342425,-0.0018941175237501275,-0.0022741932734074767,-0.0010209029953773374,-0.0010681065852775617,0.000211394740973736,0.003160319409713597,0.0020340414215691605,0.0013048741754515757,0.004432387378577674,-0.007706297284866315,-0.0021306992382347013,-0.002812718224251665,-0.008497180397231486,0.003299327365539573,0.00005176415485099728,0.0005205068168029313,0.0018954889788848294,-0.001315394968386907,-0.002765973807807232,-0.002567395027847974,-0.0035741368898275284,-0.00318304736962034,-0.0018101499898100393,-0.00027014567082699336,-0.0019655221004730274,-0.0033537394237910245,-0.0036290421889468407,-0.0025175341012106944,-0.0026690924448997235,-0.0012672250541146957,0.001851871642342262,0.00037541906591957166,-0.00013267312888814997,0.0031977185502827022,-0.008514092620255598,-0.0027267145493443667,-0.002567891306768555,-0.008221413097529195,0.0033375030346285864,0.00018338648679165902,0.0007430987813397988,0.0024792262868995607,-0.0008112563109635485,-0.002270268083252125,-0.0020330456922175166,-0.0029821680601786584,-0.002686096261694937,-0.001152205571792564,0.00037555000343121315,-0.001254513921961209,-0.002865622505673393,-0.0030333012773688943,-0.001978867330732159,-0.002151639710846043,-0.0007108247733682127,0.0024951231558528963,0.0006769487757511128,0.00006465612566123325,0.0032641315697780502,-0.008192965017277355,-0.0025884266797532086,-0.0013992884489096192,-0.006953210784487362,0.003582455889400116,0.00020634204907461483,0.0005884970129462541,0.002212724127520005,-0.0007520784978972684,-0.0018366026565949769,-0.0013141788268578036,-0.0021048393471667206,-0.0017367302324588607,0.00012212809431222382,0.0020058598502693758,0.00009808016146708454,-0.0019647711388100842,-0.0021893317921027667,-0.0012710170900393169,-0.0018036825258300083,-0.0007044181515288184,0.00227351672143139,0.0005209949982907761,0.00014983742674123945,0.00351075801776326,-0.006765594042904243,-0.0013070257172082655,-0.000324730261755235,-0.00606041778734796,0.0032336285994547078,0.0001463136991337599,0.0005404734631610953,0.002124318268534137,-0.00020142023141399567,-0.0007665126072267991,0.00020463304797790904,-0.0003037048349985305,0.0003955803918465506,0.0024973820442404813,0.004571761312936929,0.0025661772518991376,0.0002693750870881306,-0.00041149785373200136,0.00027313792564922503,-0.0007756294640500538,-0.00018639767866972522,0.002376912974817286,0.0005488480285672115,-0.00012004575987021315,0.0031441379478410526,-0.0058579072726518975,-0.0003251782436604067,0.0007439884141692944,-0.005010454086513905,0.0030126421173185315,0.00012385500410700968,0.0009410456236058407,0.002526246859116988,0.0005956247161593708,0.0005605403921404628,0.0019196528811654678,0.0014485636353903431,0.0025013586219293947,0.004952267414609014,0.006962981417279579,0.0050203424237322825,0.0024455037961288897,0.0013412285231449328,0.0018830630338763977,0.0006010088621464016,0.00067863600547573,0.0026547115598004522,0.0009426973316980169,-0.00022927608461793537,0.002895552161658177,-0.004596620379939909,0.0004923703528556978,0.002254861496559979,-0.004017801650140296,0.003254484480578679,-0.00010678499177558809,0.0008931770576738218,0.0017266060001749294,-0.0003987523786749936,-0.0002510205213423378,0.0010458865301237186,0.00019658592877906946,0.0015599740307941537,0.004217388342344109,0.006065331118926044,0.004260113049341108,0.001555658278702765,0.000055778064898470706,0.0010763801983572074,-0.0002107233010480769,-0.0001375703071833767,0.001983485858499326,0.0010365648366330027,-0.00007610769916113203,0.002652438174961569,-0.0039335059184475,0.0019912636040309017,0.004811721425312854,-0.002579332376933596,0.002873101631725117,-0.0008843607205539783,-0.00036239947149767636,-0.0013886136916070658,-0.003038972408859572,-0.0023922183765482277,-0.001099806435323103,-0.001835319685960135,0.000008425445132220766,0.0026344846965360214,0.004386688651540594,0.002661406842567482,-0.00008172107381230199,-0.0018823373177573768,-0.0010106511324244228,-0.0024856594977040627,-0.0031450617070662907,-0.0011129082800113044,-0.0000691485867256647,-0.0005302165448938468,0.0029937981612957023,-0.003084237961569958,0.004983009124257177,0,-0.0008944716518757722,0.0028605449339071053,-0.0010340860686087528,-0.000828214542444261,-0.0027992673974020607,-0.004280584413100458,-0.0034880039635189265,-0.0021458469509062607,-0.002982546399619612,-0.0008174620773022002,0.0016981490247715224,0.003331726262839641,0.0017192864671350396,-0.0008241709405881537,-0.0030132369773581582,-0.0020685533924742817,-0.003809597737018067,-0.004636988607059469,-0.002952004441997624,-0.0003254304825783372,-0.0011037636510004667,0.003099595856951565,-0.0007870407713472361,0,0,-0.0035542255458537396,0.00845862087136684,0.003761301266334982,0.002349529241381987,0.00006742877187744245,-0.0017736021855946807,-0.0008905671608669147,0.00037546181580866975,-0.0016748749525242856,-0.001245521353937984,-0.001053846784064927,-0.00012822978172812862,-0.0013478244139408127,-0.0014170140005337784,-0.0016156635119764949,0.0006125442629648315,-0.0007487733390210604,-0.0016553956023425797,-0.0002686436974121964,0.002338570733788936,0.003918766283747078,0.007516506689142499,-0.0034752502264765893,0,0,0,0,0,0,0,-0.00025761053855477556,0.0002880918012931111,0.000009882807706315666,-0.001609188409193607,-0.0011945713615506338,-0.0012125336334577463,-0.0004635164885588461,-0.0015491758487048203,-0.0016145812243189117,-0.0018571228112135962,0.00026772627973686917,0.0005752678257367251,0.000343270583321087,0,0,0,0,0,0]}},"bridge":{"count":8,"mask":[0.5554558025681299,-0.003656279752055536,-0.000003847685075703659,0.1348968186565368,-0.25067635017790957,-0.00010304907826902106,0.058250724888222596,0.002470715201535656,0.0000027845242692010026,4.0496739928765005e-7,0.002191074500884924,-0.2203927947780581,0.22918176870737486,0.0307994789372283,0.03085888475119025,0.229084902232067,0.09508569604734558,0.0665608250647615,0.06653767770805437,0.09502661420049029,0.09730334907874015,0.06829772704636031,0.06832341158921064,0.09736696793681299,0.2282789029455482,0.032604610490322095,0.032545719039019635,0.22837960500488777,-0.03362664282075108,-0.4294430531201179,-0.0010348175592092715,0.19329280589171624,-0.779323416303551,-0.41078960924290014,0.945766122260906,1.5405214012900796,-1.0047212985096807,0.0011445850660490476,-9.48121996883489e-7,0.14235813985061635,-0.06993362453594969,-0.4607359557624025,0.3056760377471453,-0.008112617457668407,-0.008889079834574536],"top":[0.014264183912066946,0.00017047823412405383,-1.3622298287328888e-7,-0.000052532675636210246,-0.0024109970869205482,-0.00003683671658958336,0.0034518690626983367,-0.00004337480783123378,3.8294442965441034e-8,-2.8378667706095216e-8,-0.000026882917044911472,-0.010269552963803974,-0.000545281034260742,0.0012131082276726575,0.0012309538427300343,-0.000593450369291044,0.0018359824750972592,0.005142577224620686,0.005115028328103189,0.0018444511552408536,0.0018576703557351294,0.00510625455437398,0.005133748601252912,0.001849420606007586,-0.0006022737110396521,0.001226752125325258,0.001208865177620708,-0.0005538082497687026,-0.000854052893694674,-0.010622429324025361,0.0003553939722221236,0.0019771665692111897,0,0.014790566548552637,0.03138981712423544,0.042873328846850634,-0.10518365078618475,0.0001140538025559433,4.343406055980934e-8,0.041328776160409024,0.01556408796580684,0.024949747037864664,0.0031083523667142262,0.0031477114011280206,0.00028889733213956713],"bottom":[0.0033109973273314857,0.0001603882127524173,-1.0609515676619336e-7,-0.0028196507622710075,-0.004949715554161447,-0.00010267755008279864,0.0030876499543165464,-0.000004973369270831136,4.105770710791092e-8,-4.449116710932915e-8,-0.0000022343709446099605,0.004893078965754832,-0.001824776272805174,0.0012375884651058973,0.0012279450059139373,-0.001944512373979167,0.0026884487481453182,0.002438791973901194,0.002441290254414443,0.002692845280809524,0.0027138491464096534,0.002447873517009857,0.00244534563655083,0.0027095918142015,-0.001953675119085606,0.0012211683346346604,0.0012307942191584196,-0.0018337065246952784,-0.00004577868485150782,-0.0021890031415250344,0.000379887111909482,0.003911718536646183,0,0.022151463300694153,0.02925779860988259,0.024069713492532528,-0.06970183797615695,0.00007423609897589081,-2.0408879081812433e-8,0.027944900780945248,0.0053305555397469605,0.01105074742898777,-0.002985403084513831,0.004306689702194942,0.0005229759860198014],"detail":{"kind":"bridge","mask":[0.12979105868742288,0.10659804354053279,-0.32,0.24433685270575614,0.2218813029138541,-0.32,-0.32,0.11158334530920108,0.035604729847654816,-0.023249329426191193,-0.32,0.2577008578286326,0.2454067047038952,0.2573965688735649,-0.32,-0.023912575460649985,0.03585713007583033,0.11216358127558268,-0.32,-0.32,0.22118586554429726,0.24320357125271616,-0.32,0.10876607349233819,0.12991983812111915,0.06329056369600163,-0.32,0.18778914478995912,0.14391966480039864,0.14230392253968013,0.1833632972398994,-0.32,0.03913649746097842,-0.006480843155909528,-0.06487159488138768,0.1925740877580861,0.19052312474381594,0.1791869958350222,0.1902208567425212,0.19227881713018208,-0.06561667936914291,-0.006184108648548299,0.04068721839851762,-0.32,0.18347958102403542,0.14210279469699735,0.1433928898920322,0.1866498173830291,-0.32,0.06426289616502351,-0.002681241732143936,0.16237432282207517,0.10581781693353147,0.0577377102432024,0.059821466191387326,0.1119400359922919,0.14932713675665962,-0.062495156729063285,-0.04155035308371501,-0.32,0.12352305831411693,0.11592085482217751,0.10819926756440909,0.11583371561674913,0.12307219683487708,-0.32,-0.041476482835788364,-0.061142507500784225,0.14956316807115985,0.11236562897465657,0.05987945771781093,0.05739314882917072,0.10513227719064645,0.16146024610062057,0.00009141483061664575,-0.03922656470159841,0.09562390329192218,0.05515361871658568,0.011856545950905094,0.016772800417630112,0.03295645537307642,0.10736698652054814,-0.32,-0.12858118548581313,0.13263371343058616,0.07837852403014578,0.07212727901134001,0.06523221752071628,0.07190288626387013,0.07794708702639364,0.13260947448489285,-0.12767790556710323,-0.32,0.10760462440805618,0.03306407200346125,0.01708008138880568,0.011936388512319745,0.05476429004332006,0.0951000582196971,-0.03604854655915612,-0.32,0.05847192080853751,-0.007717236529582561,-0.015221489331259885,-0.008148080074366515,0.008602029529700832,0.08078140403466876,0.09118713161944798,-0.13988018082572024,0.08891291410783599,0.04468035390218421,0.03918119918032674,0.0325259616704594,0.03915657364728564,0.044316806095787115,0.08875689889276694,-0.13916292260380686,0.09088556949542077,0.08124879045206276,0.008713026048600508,-0.007768699321606398,-0.014858861413832674,-0.007644237403845899,0.05808942361630247,-0.32,0.08927402685758372,0.0363657107948631,-0.022843891085233103,-0.027003859018032816,-0.018803642008879223,-0.0022300625416947404,0.017101160536055593,0.058157577854935846,-0.32,0.0649511056181286,0.029733311837130724,0.01496689156076229,0.008494855491382552,0.01494813715758947,0.02964366437626905,0.06481256027589177,-0.32,0.058126297166065585,0.01673700508744262,-0.0020641916734029193,-0.018332722543504598,-0.026764540729515993,-0.02250599907564703,0.03591872052018763,0.08853593261622036,0.06098537504498691,0.024708778889988535,-0.02775431861969506,-0.028689797477611467,-0.019542545684199997,-0.004620980957903717,0.011816584045729238,0.048863556619799686,0.07645966293543002,0.04818838035238675,0.011841777982746216,-0.0030427069695133646,-0.00937722343741143,-0.0031163163896096675,0.012002494077916648,0.04819955224140797,0.07632823530716046,0.04852569022561348,0.011630385321865631,-0.004462231302753287,-0.019206266321475596,-0.028508166467938967,-0.027486161523996522,0.024484119884441956,0.06069599558791754,0.04726303711270956,0.018703923703742447,-0.027789171859250825,-0.025820542628085086,-0.016187479942869842,-0.0026325368720473055,0.0108130607622677,0.0436811948743218,0.05517682237625765,0.03574795728348017,-0.0016621748564880079,-0.01686666363679897,-0.023029210709460443,-0.016811435763333403,-0.0015204256096308377,0.03587880986283739,0.055070542909965825,0.043142018380700975,0.010516283687548016,-0.0025198020866786432,-0.01588619769077715,-0.025623956654799628,-0.02770841004639084,0.018461790034241126,0.04741325617572109,0.03705265147382838,0.014933454412510077,-0.02625641078471401,-0.022427350496404028,-0.0125666642303283,0.000046545301662703764,0.010956910485703318,0.04041027426263022,0.04784673714338432,0.026244427874260776,-0.012028741466724835,-0.02778527822974297,-0.03346382450225753,-0.027673182531084084,-0.011872773271892772,0.026411334270947773,0.04781941124023836,0.03985337148347464,0.010726262094746586,0.00013799608431412186,-0.01237903511209441,-0.022359102042110113,-0.02620829313345959,0.014648178500201135,0.03717228266262618,0.02897412456020547,0.011747979841035448,-0.025505375846367404,-0.020036951881853803,-0.009909218502766198,0.0018364878629584989,0.011324708742382526,0.03802258450506887,0.04261577722277747,0.019299561111762564,-0.019867419812852265,-0.03577826327934641,-0.04105306691031989,-0.03579607853102311,-0.019659688374814504,0.019402375076136957,0.04271215081918234,0.037739327005616406,0.011033878254602374,0.0018578700184516501,-0.009722894359409059,-0.020068052778159227,-0.02544582650528919,0.011456682844937026,0.029017697965712783,0.02271974564342427,0.008685817028017517,-0.02547995291181889,-0.018708175761554813,-0.008218578148349032,0.0031121083007101813,0.011276767013984761,0.036311854466159,0.03936980109981951,0.014499947441972028,-0.025255975603321865,-0.040740349772034,-0.045882362278015495,-0.04078879298984228,-0.025095111410590253,0.014594289977206763,0.0394688242035172,0.036274797378165635,0.011080893836266613,0.003121662681484949,-0.008062592215607456,-0.01868636266513028,-0.025411953920206454,0.00841313756116972,0.022654198830046234,0.018449893205177835,0.006356462053836703,-0.025796044543208684,-0.01843315492096176,-0.007763716568489473,0.003604419858096305,0.011351253506855324,0.03540844928128658,0.03745271459939022,0.011514911633611367,-0.028531527326455183,-0.04346402800431992,-0.048730034091097885,-0.04346297910752059,-0.028300913098874947,0.011602407459405072,0.037581070995465815,0.03544285652942344,0.011160047322060922,0.003613068750818016,-0.007570077583474166,-0.01838209843955759,-0.02565771697673351,0.006108190757348217,0.01831614069239455,0.016508865372492448,0.004999845914914462,-0.026120247847789255,-0.018549935121946692,-0.007795475528121248,0.003548411095302055,0.01133452921401109,0.0352111686979939,0.036893037548093074,0.01009886609154783,-0.029992339665707732,-0.04435864342640332,-0.04964683738003503,-0.044401562492728974,-0.02981632471227351,0.010170944052762643,0.0370497847413754,0.03518096959296613,0.011189784273170227,0.003590799004253557,-0.007580191121504765,-0.01850600650101416,-0.025963027770882594,0.004761864349350775,0.016415594957263895,0.018425369914416123,0.006357370814055557,-0.025806955838786116,-0.01841967958540917,-0.007778934041694127,0.003578408440300329,0.011314774890827255,0.035485180430789486,0.03743734162821085,0.011542359235269695,-0.028467727913263616,-0.04341513318982612,-0.04873025932006256,-0.04351216486613327,-0.028364862899164553,0.01157495413538201,0.037596750124377465,0.03536635441100715,0.011196813808818394,0.0036391882126790938,-0.007554689852775631,-0.01839535757999104,-0.025646655970309837,0.006107511362671625,0.018340512272563947,0.02280354755930499,0.00869041824958113,-0.025544698613200786,-0.018712588925672218,-0.008259903399976991,0.0031037232671905137,0.011259626385627868,0.03634719062320032,0.03935808635368947,0.014565353222861937,-0.02523738636565802,-0.04072774556962644,-0.04588254863127483,-0.04080191047802892,-0.02511383418909737,0.014529092672386744,0.03948070575533902,0.03624026550779166,0.011098254023434784,0.0031300396276199294,-0.008020710835985323,-0.018681580333982005,-0.02534717088652154,0.008408879552230575,0.02256891819354194,0.029216397818474002,0.011756638305690625,-0.025576345202997196,-0.020100941534348937,-0.009925043575555275,0.001845355755854798,0.011231415449376374,0.03784416663227197,0.04264194290021976,0.019413739978089744,-0.019769648613677138,-0.03578522216783172,-0.041053483317977285,-0.035789443672513396,-0.01975769421334439,0.019288933213702585,0.042686829910940347,0.03791926755770891,0.01112812869983874,0.001848735928448105,-0.009706685642279982,-0.02000331535723395,-0.0253750385942461,0.011448505281720367,0.028772553618952187,0.0374175073851825,0.014953906075400925,-0.02636725143374452,-0.022434353347221478,-0.012621008125535571,0.00010210436320789995,0.010925078954093486,0.03998186378467613,0.04779102091020564,0.026466287034681756,-0.0119463195976941,-0.027710044327936778,-0.033464254278282965,-0.027749157880121444,-0.011955272622784584,0.02619085388383343,0.047866680685664104,0.04028435573406486,0.010758562773616791,0.00008171908976883913,-0.012323808707397948,-0.022351403285301462,-0.026097825767576285,0.014628171240587278,0.03680354202077056,0.0477044664963282,0.018756885996885263,-0.027921669945013626,-0.025774346475770635,-0.016198383451316932,-0.0026020700326352397,0.010701189353079659,0.04328845162515349,0.055186035754067,0.03598152243899529,-0.001551940956331599,-0.01682452250878767,-0.023027298219776636,-0.016854391761990627,-0.0016305773637711836,0.03564650963357496,0.05505589022548785,0.043537328379011184,0.010629598987573097,-0.0025509212773061254,-0.01587487860944048,-0.025669741451223548,-0.027576272610557506,0.01840935118492023,0.046967522859417674,0.061055948313239794,0.024776913619305008,-0.027755307438716535,-0.028737527607175448,-0.019593504548211037,-0.004591734167271433,0.011804358473619159,0.04869735342728025,0.07638849406286727,0.04836041358659153,0.012021461468284533,-0.003100609501219302,-0.009378090104783077,-0.0030589649348134653,0.011822643447843749,0.048028267918479806,0.07640099911940494,0.04869395738721553,0.011643128847733886,-0.004491722553977932,-0.01915454381893896,-0.02845992620554154,-0.02748530385842226,0.02441600117816904,0.06062362661918923,0.08901723378762323,0.03625908247443007,-0.022787443917006975,-0.027034322086702943,-0.018761392133251974,-0.0022132687232567783,0.016925033289737934,0.05834213344146244,-0.32,0.065043633244774,0.02972058871821119,0.014996492333381038,0.008494797196149614,0.014917439811798827,0.029656467701290865,0.06472026753983084,-0.32,0.05794311045700799,0.01691485769127129,-0.002080814558797458,-0.018375267936767102,-0.026733378992368273,-0.02256195686498952,0.03602660887242104,0.0887945124703653,-0.32,0.05856187650646483,-0.00785148192791052,-0.015091589226078415,-0.008170529219786449,0.008598212668256815,0.08077459671080563,0.09116783558215598,-0.1398937612048103,0.08905775959102995,0.04470301340316518,0.03923427106439078,0.03252464301908324,0.039102109413506,0.04429207423264396,0.08861218908739595,-0.1391469781061067,0.09090637670328702,0.08125604740309766,0.008716538903802862,-0.007745801135499017,-0.01498942099279758,-0.007510254055491069,0.05799881491867935,-0.32,-0.03933551760364268,0.0958253193081755,0.05522229576270325,0.011850930563679585,0.016794521320383726,0.03304889240704386,0.10721762060797721,-0.32,-0.12839917936921003,0.13295935424169544,0.07836791231209181,0.07199697056360085,0.06523175212001453,0.07203193388731337,0.07795692318331104,0.1322847150855718,-0.12785748166958552,-0.32,0.10775484433168352,0.03297030543609355,0.01705741592540348,0.01194127874582085,0.054695153750342035,0.09489725349041994,-0.03593724179365327,-0.0028785546175700257,0.1625632685249785,0.10591084904753956,0.05757170626790051,0.05980643626748283,0.11197806713567049,0.149291682885468,-0.06247697001984578,-0.04157939785628686,-0.32,0.12348967319412323,0.11592372842525656,0.10819807773966933,0.11582948539252311,0.12310368924485575,-0.32,-0.04144580874039461,-0.06115947042928137,0.14959883810102878,0.11232767032280622,0.05989408155882803,0.05755866036484156,0.1050385265285767,0.16126948891504145,0.00029094039968149325,0.06317448511132191,-0.32,0.1878674861596003,0.1439421351232344,0.14232655022686153,0.18330979535666944,-0.32,0.03925460219140772,-0.006348882685587039,-0.06503131051886603,0.19265670849062042,0.1905853330738389,0.17918604392074822,0.19015735598123212,0.19219472569697058,-0.06545517394580257,-0.006313419098135105,0.04056978612007733,-0.32,0.18353294152620517,0.1420788118486025,0.14336906145594064,0.18657052466546364,-0.32,0.06438382410384966,0.1296646953442288,0.10640049559433667,-0.32,0.2444376590376498,0.22178044994056392,-0.32,-0.32,0.11157521712271168,0.03560599897027433,-0.023371350259470455,-0.32,0.25772024570241775,0.24540600025766615,0.25737642751117695,-0.32,-0.023788924954269732,0.03585726538465969,0.11217196513986638,-0.32,-0.32,0.22128615635596444,0.2431014863915684,-0.32,0.10896481584366136,0.13004750118671252],"top":[0,0,0,0.009490792718960429,-0.0998755102620116,0,0,0,0,0,0,-0.009994655181019496,-0.021893776895234397,-0.019823740916779364,0,0,0,0,0,0,-0.09396499633207452,0.009462562130051744,0,0,0,0,0,0.06345859431875792,0.09278548359271284,0.005621985301184296,-0.057749026772367,0,0,0,0,-0.06911838833694849,0.06225863362238009,0.08391548181162882,0.05448156368660708,-0.07372866719506224,0,0,0,0,-0.05338856631966156,0.007814980025219853,0.09303216606576736,0.061855974386772594,0,0,0,-0.016675837341358603,0.11156209739634076,0.017877572714105127,-0.05967837275535395,0.024972831120949123,-0.14615562268704319,0,0,0,-0.04091368642205388,0.08786646078541978,0.10154679753203197,0.08390027829631706,-0.04111434159845082,0,0,0,-0.1409398315907943,0.027338266224981925,-0.05148790735208451,0.014923378164956346,0.09835942410967569,-0.01993421138174334,0,0,-0.031941554902752856,0.11673161745998116,0.09033613197103421,0.027981394760806567,-0.02627255629591652,-0.14095750922798606,0,0,-0.03776578159030581,-0.03920243086814033,0.1347139178734846,0.17143969273477105,0.12839759030685513,-0.042520032845424535,-0.03525015870942472,0,0,-0.1417525890964594,-0.024711476364758057,0.030110048521646605,0.08959281612198532,0.11511154010906868,-0.032477231489389705,0,0,-0.05324897942618154,0.03527323296850291,0.1306469435500251,0.07314780033787542,0.015289908437719647,-0.13361432902980255,-0.19282062218689636,0,-0.02356849816515272,-0.036393122873315774,0.15409412340097042,0.1982384725451084,0.15557769855277712,-0.03620580273836751,-0.020836101503243578,0,-0.19639135438867952,-0.13290166731287378,0.015571064358448794,0.07690621043017885,0.13043663132935848,0.032553711099572884,-0.05377092263682872,0,-0.18738839792313125,-0.055003543237758024,0.04913046460221793,0.13985315890672823,0.08594996222577045,0.03564014875563402,-0.13295119346781128,-0.28987010672864916,0,-0.016910950517566723,0.042889679126354,0.1480482575899778,0.19127121160648847,0.15093836334651806,0.043947268127073974,-0.013060566095745687,0,-0.2917873143968407,-0.1393142164965788,0.03573394713196123,0.08802602217444253,0.13759052509800185,0.05126055034055561,-0.05506010105674211,-0.18829723232892023,-0.1628531966678212,-0.03716801294532601,0.05546679835224566,0.12027647138589756,0.06653670371059732,0.039144624415133576,-0.09825183278872168,-0.24027201036925075,-0.24829794890440787,0.009294566516951087,0.043527159219626556,0.12014144418125383,0.14342419974706858,0.12235046080975849,0.04983132613442969,0.013023685239041604,-0.2462202372368074,-0.2444411409357512,-0.09926655435585624,0.040006912455842425,0.06612777945254429,0.11750158693572638,0.06129253605596965,-0.03513173914584016,-0.1630115071947655,-0.13621871476773323,-0.0043060530587485605,0.06108034476649955,0.078160145652447,0.022179751125543847,0.03287358470403525,-0.05041028746344729,-0.17693334115898232,-0.29665042568684735,0.04834735374037269,0.05071188735916898,0.06639701946994735,0.07325820140811211,0.07848049814220773,0.05246854123735538,0.051511591608469236,-0.29985881880111,-0.1817767240953998,-0.05945203078521502,0.031690943393639516,0.021447979183133726,0.07680463266821462,0.06822513775799913,-0.0021711459583325875,-0.13458758164080642,-0.09088319146751155,0.04316208178941707,0.06627257547718308,0.024918665827891574,-0.037754467734750816,0.019976485923074352,-0.0002696889549717696,-0.1034193664099412,-0.2528293438741578,0.09840169276229745,0.056618255162667094,0.01617818407737062,-0.0008799372831283847,0.01907418472868727,0.0634719141283771,0.10045606138204449,-0.25655814906763474,-0.1074804980948688,-0.006743587098377191,0.02052084055293513,-0.03858728314314313,0.021575438443253957,0.0719409218463074,0.042873261364237795,-0.09204560736768706,-0.04052906326715231,0.08826298803793868,0.07050050113790363,-0.029357484374426337,-0.09677700935526837,0.005849042590667964,0.04826705705354257,-0.027352625212874314,-0.1944265994650957,0.15414020487104949,0.06784372098399666,-0.038600670805615425,-0.0712838356971659,-0.027150853635552256,0.07358525505814306,0.15466964688344548,-0.19829570492663587,-0.02859334318119231,0.04698346005289231,0.0050786084270637135,-0.09919206438487543,-0.03248308623015106,0.08054460498419794,0.09035503543923583,-0.04036845741275741,0.001032173791590907,0.12520174601419107,0.07870986474566487,-0.07328915156063226,-0.14618125259804204,-0.0022912893659718494,0.09312497127986674,0.04082463340406726,-0.13766266135108085,0.20352667681134592,0.08118941781413512,-0.061463439939229404,-0.1256094112713992,-0.06262604602068578,0.0865963922290991,0.20392854174851607,-0.1404062741109538,0.04150571678287349,0.08794658395862989,-0.001847201467900561,-0.1450652023719151,-0.07577812825423073,0.08046650108232001,0.12648086945793616,0.00037890894212324613,0.02689367837343717,0.147017371392187,0.08204402730554748,-0.10231088086712994,-0.17797132925944012,-0.00731987298028649,0.1258667336354531,0.08952444637179618,-0.09845662385248417,0.23372863657427556,0.08597743211215593,-0.08009493487727362,-0.16102769807892656,-0.0767451017049833,0.08965212711117658,0.2339088540206287,-0.09791979273154042,0.09008699657678605,0.12295573262154491,-0.007208843264834286,-0.17819572026040725,-0.10486871720707464,0.08625987864797188,0.14725322595179868,0.026496686855641372,0.025584903537805206,0.14566642242804342,0.08538898152894206,-0.11476989054491149,-0.19258030042395405,-0.010178234745632508,0.13717339952357327,0.10804221679019933,-0.08366889967380864,0.23491857033323066,0.07967855515620706,-0.083927360745324,-0.17496039466821642,-0.08589602288986349,0.0811332910024678,0.23457607760787338,-0.08270276367006417,0.10753832451287479,0.13612887692602912,-0.009477409477620925,-0.19002937075521054,-0.11676052100913417,0.08509394464661035,0.14497094793765405,0.02674956582892989,0.02533010398451161,0.1479452908102239,0.08655230277447927,-0.10288008503601029,-0.18074745575879694,-0.007909091635382382,0.12400434230133932,0.09059917195598324,-0.09887425224549702,0.2342636233661992,0.0882075409018608,-0.07477062733632778,-0.16102735772054474,-0.08206748797827787,0.08742531701241418,0.23337797370417201,-0.09749673555186968,0.0890162499500967,0.12482130338550093,-0.006617509001124589,-0.17541780543990165,-0.10429729655932647,0.08175287224960782,0.14632744029481087,0.028060844950503493,-0.0008023768666845399,0.12716895707559212,0.0807510084772968,-0.07379045857880691,-0.14761363724265308,-0.002534772617391212,0.08901700301816468,0.0420478386047531,-0.1413275639673227,0.2043154291036675,0.08517878916821857,-0.06063732111218627,-0.12560715972366587,-0.06344861880405049,0.08261338448337342,0.20314880798385176,-0.1367346620460175,0.040290835230416634,0.09205954703302374,-0.0016017090282094415,-0.14362785234160286,-0.07527316059530947,0.07842560483035328,0.12451725353987086,0.0022099806937234236,-0.04157255152947137,0.0910263508665061,0.08081379366981345,-0.030498398336487043,-0.10172648978173945,0.004421273691951911,0.04809757505498951,-0.027992771413522632,-0.199150969684926,0.1551170123977805,0.07221628609328833,-0.026656995356628244,-0.07128250863693637,-0.03908801264066355,0.06922051609269139,0.15370715022885728,-0.19355821733674186,-0.027941981474360136,0.04716102372041818,0.0065063988986679535,-0.09423918867155266,-0.031336901150070776,0.07022963129796693,0.08759602765682467,-0.03933303721725778,-0.0932795025718768,0.04353156433549686,0.07219229044734946,0.02356383913877238,-0.04110274605802111,0.019905847911564224,-0.00555816837694394,-0.10678872114963306,-0.257248339068547,0.10100577120228565,0.06218207973408063,0.018089489787358203,-0.0008786521755926203,0.017166630281123217,0.05791741445841297,0.09787216956185249,-0.2523324609616095,-0.10409573581430252,-0.0014484934295794006,0.02058743243621599,-0.035232651665027245,0.022935066369776894,0.06601749801855875,0.04250825441220414,-0.08966084051525147,-0.13586068944233604,-0.0015324321807117516,0.06845989312948753,0.07879471852783695,0.0189638741212395,0.031140366983051136,-0.058170699034382524,-0.1809568967829833,-0.298094951616779,0.05219592042575787,0.05128903675012069,0.077554383730617,0.07330925515433329,0.06732527516888424,0.051900623360684864,0.047681828664623546,-0.2985507536667582,-0.17773786684186102,-0.05168331725709656,0.03341962633977964,0.0246654454337822,0.0761732797248051,0.06084068936982128,-0.004939725850714893,-0.13495884132233193,-0.1643160003353577,-0.03451909203971262,0.06150541433136248,0.1194951364505201,0.06367765541804396,0.03953685786832964,-0.09787151849408247,-0.24347199073760512,-0.24666015594446816,0.013861433636567,0.048778786402503015,0.121493009346689,0.14342094771822717,0.12100155680985089,0.04458731757672325,0.008470344722794822,-0.2478438981250859,-0.24122845361187187,-0.09964237840526415,0.03961235154489664,0.06899027897240159,0.11828489484349944,0.05525181377803001,-0.037778510636873014,-0.16155202135463684,-0.18963623122035997,-0.05446455374728618,0.05145324196564687,0.13959474165795704,0.08561199087905216,0.03534210611313107,-0.13780094027482548,-0.2906741782002914,0,-0.012064643012890031,0.043019280996147914,0.1501518921976704,0.19127359871635757,0.14883243170331328,0.04382388993760067,-0.01789759848098278,0,-0.29097271136216774,-0.13445766757036887,0.0360324826183394,0.0883595343564192,0.1378522640956316,0.048940924104132935,-0.05559223223122363,-0.18603995216449842,0,-0.05319856955961804,0.032729224295731996,0.13244085717408857,0.07452855119239991,0.015246385037944066,-0.1348662980611838,-0.19514918188897107,0,-0.019707465452556507,-0.034949882945913655,0.1548481126079839,0.19823099687801643,0.15481885201502552,-0.037656399295211786,-0.02468847856960892,0,-0.19405318118390316,-0.13164672351307052,0.015611888329193848,0.07552680866322348,0.12863963650581348,0.03509396676450863,-0.053820330253143395,0,0,-0.03190259255268888,0.11704578664636339,0.09161528448569847,0.027759891002563465,-0.024980467594656375,-0.14364735467417908,0,0,-0.03403819105726669,-0.04118761192019313,0.12770342991834482,0.17143891897730051,0.13540423007625826,-0.04053423623935437,-0.038964595827779294,0,0,-0.13906330229070693,-0.026012696737177876,0.030323763506358858,0.08831059430490919,0.11479756537434316,-0.032517007651807185,0,0,-0.01935064213172293,0.10032190402432946,0.01697560000801346,-0.05379767299262497,0.024892487649291438,-0.14279358258354408,0,0,0,-0.039765514544567004,0.08322173691149928,0.10154104096107197,0.0885418691354392,-0.042267290708399415,0,0,0,-0.14429850881593892,0.027422500644199488,-0.057369088755622855,0.015824645196576625,0.10960137949316007,-0.017261621905057114,0,0,0,0.063863144711876,0.09512518001221314,0.005535801367303251,-0.055816413134252583,0,0,0,0,-0.07239851959949545,0.0552200375710866,0.08391126572492631,0.06151723229230744,-0.07045087350520803,0,0,0,0,-0.05531809127085712,0.007894017989840662,0.09069081598704153,0.061454032981106896,0,0,0,0,0,0.009442303797631979,-0.09620209756469686,0,0,0,0,0,0,-0.019111120613093925,-0.021894564987124988,-0.010703308959417335,0,0,0,0,0,0,-0.09763473764784775,0.009515921887693502,0,0,0],"bottom":[0,0,0,-0.018837597335387257,-0.04878152134775238,0,0,0,0,0,0,0.04314400344773974,0.05079031281377946,0.04334848918735144,0,0,0,0,0,0,-0.05060834241552741,-0.02069407235466435,0,0,0,0,0,-0.0054256166156312685,0.023674748158156844,-0.014122806943164479,-0.02618018550675154,0,0,0,0,-0.0343200275875817,0.031143042929599206,0.03554459958214088,0.03275467522089152,-0.03384982356233983,0,0,0,0,-0.0262487045639044,-0.014215628170634933,0.02250154538971989,-0.0075285854372692095,0,0,0,-0.014076758952828288,0.055927628519883484,-0.0437431077987922,-0.08846092322629885,0.01820389935330082,-0.028193673538779086,0,0,0,-0.014355674811249327,0.0033985338647583466,-0.02328642759642783,0.004984595615332732,-0.014545654038042784,0,0,0,-0.03031931818533523,0.018976287173080354,-0.08746617580910075,-0.04550240278346372,0.05689306644869496,-0.013824923294090134,0,0,0.04006063937922999,0.08534890012901192,-0.010649208285673417,-0.059342198436128875,-0.022807874401648,-0.014744078203652644,0,0,0.03729331850497584,-0.013459541536475706,0.001878009468922093,-0.02508771029939383,0.002721753536118232,-0.013703099515334839,0.03869528339140003,0,0,-0.016056804650485937,-0.022810615270160595,-0.05759381581163581,-0.010555491657005155,0.08527198260255596,0.04088755748556845,0,0,0.060139438300499684,0.04421972821363842,0.009602903026665643,-0.041819349398224584,-0.003933542866713058,-0.007744135295874121,-0.02041105353675997,0,0.06359018968907619,-0.006813728108606743,0.007326687199612403,-0.02227815055166467,0.008797096198616529,-0.006208317556278686,0.06496908017152273,0,-0.023536485718328018,-0.008821500247922475,-0.003580947491883446,-0.03982462489570926,0.010269298954149254,0.045923465952984355,0.06029260293659329,0,-0.06115186401821819,0.0652962680943706,0.05780098611051364,0.019404361854765375,-0.03308905681181145,0.006162131130517778,-0.010256387987419568,-0.090507543902385,0,0.0704554123520549,0.051530517141792444,0.01616302746065097,-0.011952760240215899,0.01737883065667507,0.05173729310161522,0.07249494660371283,0,-0.0923082161197339,-0.01387288767042878,0.006675143218572721,-0.03107682922668529,0.018600677791838473,0.05874329066724906,0.06503864492999378,-0.06055062915491696,-0.04273800632476365,0.06155242430961603,0.06101120925468031,0.02308547468649209,-0.028558222677787272,0.010021431617021027,-0.005084172183572023,-0.08001639212878087,-0.14827434715877033,0.07511546464044756,0.05712215868723507,0.027144907108231035,0.00007853451325292581,0.026770009232537098,0.05943132864260368,0.07735883043272226,-0.14541153410524654,-0.08378575587610326,-0.006044650902033944,0.010687090406289014,-0.026938366847143944,0.02173435453791157,0.062119438636881255,0.06173864424868678,-0.04036316946964339,-0.04701264305871496,0.05142747110500632,0.059210133855324365,0.02332856736810127,-0.026080246886846046,0.012081811362656937,-0.001947875505266339,-0.07506815491953915,-0.19486113386903972,0.0742464532571978,0.06155044955358311,0.03515986343233202,0.014479607165422603,0.03629902495911441,0.06180023803593757,0.07663114951088759,-0.193712517701365,-0.07995431718585948,-0.005234252354692704,0.012302685880956154,-0.024819675066350657,0.022480221579443873,0.05923158121859063,0.05098341092689465,-0.04443628659526202,-0.05527829545169836,0.03926607260837569,0.05863219588614524,0.023863236753728676,-0.025259604858479,0.013833689800022775,-0.0027881675917987184,-0.07324241026578875,-0.19282891354531448,0.06997879178127764,0.06089615684572323,0.04186916934864646,0.03335375936824612,0.041898437421083304,0.06218728334478714,0.07202310824450897,-0.1906652576887417,-0.07815059198639279,-0.00449500669072318,0.014043283249355642,-0.024049385136124535,0.021763631355192107,0.05846921479317899,0.03837125041545333,-0.05185678435694139,-0.06327308330592815,0.027057481242463058,0.0579414430996148,0.025880212267996687,-0.02164724411761565,0.014691128640839235,-0.00090097699267222,-0.0726096352704388,-0.18807919615693208,0.06487324681476779,0.059823848802647725,0.04883570620420024,0.05112197708450239,0.04783679259328997,0.060629269117616146,0.06603290464156371,-0.1855956120209039,-0.07565285197589029,-0.0023664993369197696,0.015118737186030807,-0.020560116756357875,0.023662561039262363,0.057599891341746375,0.02648048645230805,-0.06054891605363602,-0.07248441947737336,0.016078403139096677,0.060177201734094424,0.031200721139021326,-0.015053304851755378,0.02012644296993127,-9.298167390703327e-7,-0.07190102123241943,-0.18219642414878745,0.058992345950659476,0.05595062108854947,0.06057640470866411,0.06747374190901781,0.058928776787136705,0.056823977901860535,0.059572187135280036,-0.1809985971390552,-0.07286089330659577,-0.0013390568845216499,0.020273980121956647,-0.013780033379100765,0.029418344232194294,0.05962640959275518,0.015476680557468647,-0.07004196703319328,-0.08125606026776752,0.006429346709060902,0.06207670683413067,0.034393350301497705,-0.01138100444738157,0.02299712046381455,0.0024948360754245336,-0.07054370198771794,-0.1787307495844138,0.05151471711616229,0.05055476482617474,0.06852329796202855,0.07674486152797969,0.06698814893678087,0.05167193299684696,0.05146885613726533,-0.17779114029952262,-0.07069720661561565,0.0014218049840741822,0.023485870832188917,-0.00998340680947525,0.032662471004876896,0.06164659946684293,0.005895983562241636,-0.07972936208530386,-0.09086865296840414,-0.004048096853116423,0.06277768002321134,0.035468494633985694,-0.010000855806830345,0.024079087158161275,0.0034511807137681317,-0.06960459378397399,-0.1774746301502368,0.041877872644619535,0.04187459924215907,0.07139925409423817,0.08036414542587708,0.06995014205048991,0.042707609022474904,0.041601924748943336,-0.17671803260853453,-0.06985765318546767,0.002793332265618442,0.0245671266251156,-0.008285403411936444,0.03407998737340438,0.0624927915284168,-0.004516886289985767,-0.09002691825282318,-0.08057367926929615,0.006361053616850399,0.06192839712485299,0.03404863311428752,-0.01169984591794915,0.02299837987662734,0.002083223283769975,-0.07043712420439711,-0.17853810844423976,0.05175469396026138,0.05084700353695864,0.06844188500433894,0.07674507714162725,0.0670708268781394,0.05138179178322151,0.05123149824829918,-0.17798021256073507,-0.07080113415602933,0.0018356404147608532,0.023485998623888275,-0.009663256426616407,0.03300863925807196,0.061795835157458436,0.005965736779649422,-0.08041143068746869,-0.0708991206999785,0.015937537962189552,0.059901744724198465,0.030802972504787366,-0.015494248791799059,0.01979608659561798,-0.0006606088286361,-0.07257771573871802,-0.18171974422467335,0.05988304630154615,0.056020034865176704,0.060393646782341735,0.06747520394729234,0.059113833294110754,0.05675868564006042,0.05868728396637617,-0.18147083939120737,-0.07217838063288902,-0.0006760794652952208,0.020605717360260203,-0.013335703643134524,0.029818528223838216,0.05990221002668043,0.015619985256002167,-0.07163027236546152,-0.06142478519872432,0.026928318688854435,0.05786436186345956,0.02504533255713728,-0.022264731706099283,0.014661747193609909,-0.0016583436216114577,-0.07532968651528847,-0.18627150944807602,0.06638537725759588,0.0598586424217876,0.048291248746607,0.05112285611172478,0.04838551705024115,0.06059947865868471,0.06453007226917759,-0.18739464948830364,-0.07292457983766237,-0.0016033752698444202,0.015148241109237227,-0.019940302952744026,0.02450108799694508,0.0576761390474295,0.026612735365762853,-0.06240388401582174,-0.052755704117000576,0.03881035565258495,0.058722052971827664,0.02314910107167041,-0.02574148848726896,0.013613015827989374,-0.00374163339354574,-0.07777012970798443,-0.19123471224253594,0.07243965011160534,0.06146614917813978,0.041350879233768276,0.03335464377138795,0.04241918349783065,0.0616233069613366,0.06957530933823117,-0.19239022659599547,-0.07361138831246042,-0.0035371106959608766,0.014261399407289233,-0.02356326228463228,0.022481013847290933,0.058377217875657285,0.03883010158478726,-0.054388788531607134,-0.04536392219410778,0.051410071480903645,0.05947573569941414,0.02386785308240187,-0.026491185945404894,0.011913001646141553,-0.004421931713019945,-0.07949619238971582,-0.1926325581134873,0.0771288122056663,0.06114587249842103,0.03578683377790881,0.014514168643634664,0.03567362442824438,0.062210876263957146,0.07376090596680818,-0.1960334589748608,-0.07551499140386389,-0.0027539755608739116,0.01246858617312423,-0.02440756581571204,0.021942925891651033,0.05896316562364863,0.051004272693635014,-0.04609562502836806,-0.04131384720001218,0.06214873619080255,0.062350297540891206,0.023126062706061833,-0.028587372352517716,0.010348313873965332,-0.005162804441836499,-0.08323744260612534,-0.14583339161236708,0.077948623159384,0.058853300176738135,0.02629907136739922,0.0000765327818207595,0.02761775470793353,0.057705022777316685,0.07453441418530168,-0.14784239872872185,-0.08055546180403736,-0.005962973584931497,0.010358697158666531,-0.02690691417943851,0.02169505345629581,0.060779075037202285,0.06114383732829736,-0.04179004554245107,-0.06152716374384424,0.06543796805783625,0.05896176995366957,0.019999993371897506,-0.03270276588636038,0.006383904144252294,-0.012919603840279636,-0.09167479244706217,0,0.07317878618719144,0.05123345086326463,0.016950137087288118,-0.011951084456034789,0.01659043639255673,0.052038624477491705,0.06977747495543829,0,-0.09113374528989018,-0.011204292091652059,0.006453554658360794,-0.03146617373354728,0.01800711819007237,0.0575845764985651,0.06490221327937246,-0.060167133730180095,0,0.06067442712069495,0.04613128971212532,0.011667259053531076,-0.041430361073325095,-0.003834939622506273,-0.010096360101983183,-0.022833388707911018,0,0.0657236098713095,-0.005272933173264559,0.008398613039571191,-0.022282927107288943,0.007722135195192248,-0.007754210396438622,0.06284098520154664,0,-0.021106936415256437,-0.00646735562818157,-0.003681578826625387,-0.040212969463277036,0.00820227539567835,0.04400970912003968,0.059758011180040184,0,0,0.0412715749036043,0.08657759913676949,-0.009147165876492913,-0.05918839148276565,-0.023041955609182676,-0.01730762572487281,0,0,0.03947357376631531,-0.012741985604480277,0.002332902477954857,-0.02508821109839814,0.0022643697392067622,-0.014420395372758743,0.03652382379373409,0,0,-0.01349269085121494,-0.022582941053325544,-0.05775302940688354,-0.012060083850796134,0.0840431457386191,0.03967565642267081,0,0,-0.01343293430578022,0.05821986706246143,-0.04407655551855192,-0.0890455783844783,0.01735030145759402,-0.03158166587642489,0,0,0,-0.013616603207449238,0.00458232722005032,-0.023290315492334027,0.003798421029679444,-0.015288535368380105,0,0,0,-0.026929320878605036,0.019831858250560153,-0.08688230369211994,-0.045169684563657955,0.05460167976347321,-0.014469809364217615,0,0,0,-0.006168054963236681,0.023950810967972514,-0.01579110956667349,-0.027896950597435313,0,0,0,0,-0.03299409918492174,0.033232809670996157,0.035541966882295196,0.030663143046811746,-0.035177407289956775,0,0,0,0,-0.02452968878254065,-0.012551458058334488,0.022224515801604495,-0.006783880452185242,0,0,0,0,0,-0.020747013483994135,-0.052176448141120345,0,0,0,0,0,0,0.04376798364887629,0.05078967490717334,0.04272676198535422,0,0,0,0,0,0,-0.04721048504598404,-0.01878137887649841,0,0,0]}},"rpd":{"count":8,"mask":[0.650713960397214,0.04941471636065523,-0.8492229799930294,0.09704904125670286,-0.2353697337683705,0.025750980561726592,0.14241264913005117,-0.06403219418152524,0.8598690226113855,-0.14715174825374291,-0.004807992585102679,0.09175555627777733,-0.04658567128634571,0.03684286882242304,0.2616355321953567,0.4125004089957624,0.032955071181797385,-0.12436953324331508,0.18646743337020502,0.6429508472096159,0.055445667960077036,-0.18547166848515587,0.16383108154420192,0.4030854173086502,-0.2677600708161669,0.20077193389676004,0.34194203798896944,0.3951838101968582,0.05423642930990643,-0.21160041294242485,0.03881017025295952,0.144674139943758,-0.6900352225458477,2.691566126957404,-0.5255481312680947,0.3165459038832705,-0.6588376933176869,-0.05532892286905208,0.04409329320290946,0.3908391133858139,-0.16939478093212604,-0.5162969715072914,0.5923978530452484,-0.42069009159462917,-0.010121564616988469],"top":[0.019726785607458004,-0.00021096577304035964,-0.016007778436351764,-0.01740531554229868,0.019592963645023474,-0.00012243908133628288,-0.015875297573919468,0.00007189879935476666,-0.017462098165342884,0.008921791460262705,-0.0001141313845665707,-0.013960737832462974,0.026724040971581868,0.044171949106235855,0.02698873745467855,-0.005294067953274092,-0.03738797658273696,-0.024204070999561837,-0.014918230264090455,0.001004897663694916,-0.0362390341807793,-0.02619850085962956,-0.013786933912494593,0.00270221458811864,0.027757741618083306,0.043436940669304695,0.025805628495230094,-0.004355536257235756,-0.003979864197133764,-0.010188971567463468,0.004201040136623866,-0.009300398771833482,0,0.06180430882763306,-0.00048780638390387557,0.030369860259835693,-0.011966483017300102,0.0003945665378238027,-0.0044812518530243225,-0.003321858998098774,-0.004631203956649057,-0.005412330202883761,-0.02179294046989315,0.02665223268032721,-0.000010827677566427707],"bottom":[-0.00039227719315686275,-0.0004254007002489485,0.00010935396139498005,-0.003494055087276128,0.0007639222791032889,-0.00044422438062654705,-0.003599745251454405,0.00008910316517092252,-0.001820719183446191,-0.003635970915740418,0.0005848458415434031,-0.0011197540809328597,0.0013740981318425746,0.0038432660130245993,0.004050412081438018,0.0017188509992801001,-0.00477783279835501,-0.002329631651184289,-0.0017832251126922067,-0.00015652726330485624,-0.001706065271818534,-0.00510820461255109,0.00012107277201695684,0.0030218026950853687,0.003079759833871116,0.0029423959478761972,0.0018323666663800588,0.0026457658666217713,-0.0011441701829472111,-0.0006183212861509557,0.00021497748697062052,-0.0005487176180735148,0,0.043581918448706,-0.0006146301866997383,0.015930320149534542,-0.014310981196245109,-0.000055008172050275264,-0.0011886872434797478,0.0010373491744991542,0.0007681660913233896,0.007425750180100605,-0.0029096059539817937,-0.002115358370767068,0.00011264423788451561],"detail":{"kind":"rpd","mask":[-0.2789554757926624,0.29640164730442825,-0.32,-0.32,-0.32,-0.2714257912039363,0.17197535568603736,0.17068385799089755,0.17466444956459223,0.18114553247498377,0.18515740679450218,0.18681353017338562,0.18644930759593428,0.18494983891471772,0.1838057698537673,0.18476442653729064,0.18910788811518894,0.2088731844360168,0.22859246690742271,-0.32,-0.32,-0.32,-0.32,0.28032354551230476,-0.3093966151306953,0.229008589338703,0.2010896913253731,0.2210231155533943,-0.32,-0.32,-0.32,-0.23386885219234926,0.08356589681071067,0.09928908547994068,0.0870184989613295,0.08970646792622015,0.09052324045538583,0.089849930891368,0.0886957496868987,0.08875976823854305,0.09203748710864078,0.10356434938414819,0.12284979747826143,-0.29469124017868153,-0.32,-0.32,-0.32,0.22131386366134856,0.20662670580421627,0.2284797175989662,0.15456584282792782,0.12321944896199194,0.134103815973799,0.15652954462820431,0.21623188470564395,-0.32,-0.2652594454609834,0.018445237169701156,0.03493795735413189,0.017354488400863132,0.019391247401156192,0.019848223206457953,0.019148942836151272,0.01833322088557039,0.01911430626606565,0.023499089379425603,0.035584729294207584,0.055463047966496266,-0.32,-0.32,0.21126251548574676,0.1645493532977587,0.15365183604690547,0.1469203459877732,0.17120358731874585,0.09466564222314468,0.06422020062198253,0.07044536471547813,0.09339381699348374,0.15568541868531222,0.22820537177191252,-0.24315613719264725,-0.026031098567339234,-0.01016536450960179,-0.027951780298682293,-0.025657177458269204,-0.02491061496352081,-0.025251419976412275,-0.02573862175493688,-0.02491274116581859,-0.021081904842689247,-0.00990601149255065,0.0051404265338635124,-0.31039843302307923,0.20085869942384535,0.1561532941909462,0.11121494992603748,0.09956062917083117,0.09481811545761185,0.11882401189523854,0.05379054771231448,0.02285165187373754,0.02444641349588661,0.051354556300230086,0.11052102146620868,0.19000647769539034,-0.1438275220994418,-0.051498242657854,-0.045154009669709234,-0.05007541288433738,-0.04653749045134638,-0.04479393410848677,-0.0443521980957458,-0.044509129378444506,-0.04434678424433788,-0.042838581374834844,-0.037793059635687215,-0.02946098038921281,-0.15667969225471828,0.17011158567937557,0.11091314171214524,0.06726182795338506,0.05169617804465018,0.05507924399504116,0.08117756920545877,0.030621361680350123,0.0029745523154055915,0.007543620627972352,0.03383846032866182,0.08593678716811472,0.16759573622335186,-0.07508404643920913,-0.06029358252750806,-0.06030928303415455,-0.0519368288626239,-0.04632243439502975,-0.042980381492533706,-0.04139207537347827,-0.04120723727606669,-0.042285039454915435,-0.044549884439815085,-0.047837081280889676,-0.04944716896033486,-0.04603232709021851,0.15419213265175635,0.08297512143712935,0.04135723102068749,0.020826206466763475,0.024633019445924997,0.052759147935581716,0.015651769211318427,-0.013256096705162701,-0.008758817706312113,0.01826493632301422,0.0739105564694722,0.15684840354188995,-0.07772315055909175,-0.05615341734680573,-0.050185789934287434,-0.03852170759579884,-0.03037792753852058,-0.025108781576446408,-0.022180529220090776,-0.021658168299347795,-0.02429428712222371,-0.03110207991217415,-0.04267298911208618,-0.05568961463014759,-0.07135972038924751,0.1490260424834573,0.06476749691258221,0.015134929473565872,-0.012581429569413626,-0.006582302637019016,0.028846069046103207,0.011233563139339507,-0.024051495808519327,-0.02444532688302381,-0.0027879721720892965,0.05382838156990226,0.1392569863483828,-0.07181879769142764,-0.04398704931072089,-0.031411499404376125,-0.016563613745501686,-0.005959191887617815,0.0011863920516582598,0.005398537763130587,0.006200394089226005,0.0019868790292042375,-0.009285529519705007,-0.028925976796104286,-0.052083047902978734,-0.0861695151058735,0.13932129818579853,0.03988863464753297,-0.015720315232905662,-0.045155429439315053,-0.031250385536615674,0.016223253125725888,0.013858598551766892,-0.032448459962288886,-0.04057152621275581,-0.026755895672787133,0.030968482092265624,0.12217687207417167,-0.04966060969870391,-0.029288269024932395,-0.010725249632971176,0.0065145194894585725,0.019000963965484334,0.02759983783517505,0.03278520115666979,0.03372983341250575,0.02816723290763652,0.013271711434303826,-0.012814700984884216,-0.04412750846089724,-0.0804090127242024,0.13140589084869808,0.01672833968392388,-0.043232288304181576,-0.07133113550869816,-0.04749014668852011,0.015929357043769375,0.028828279444909885,-0.024710172617651516,-0.03462054866836055,-0.025476108267823427,0.031211024207747316,0.11641421129674649,-0.032099028303982084,-0.016081629906252386,0.005808885416413584,0.024191804230173374,0.03764768044991088,0.04703590827693312,0.05271465619056748,0.05359980641959494,0.047052523027680995,0.02984024417356001,-0.0001881799047980715,-0.0364934017103448,-0.07631624850179265,0.136688551119442,0.02153830617297059,-0.041187927307480304,-0.06804875499860849,-0.0388756536613825,0.03556702903076755,0.059971250302500875,-0.004516912666401011,-0.017011799219790607,-0.016840999671048056,0.034793261937426344,0.11064681466953438,-0.2018391106924311,-0.007363257799124456,0.02022446519443219,0.0324442719048101,0.04590101562027093,0.05538694018933821,0.061063390454044034,0.06168023169176509,0.054533668097227664,0.03638883634696625,0.011043856035660651,-0.03285101496306671,-0.20351834822282133,0.1414281132711642,0.04150974758428591,-0.026378240614708545,-0.04328352938435684,-0.008032058187797139,0.0752713880555919,0.10052834095000973,0.027300923696770805,0.004039170531974223,-0.008868907924041824,0.02634995004642926,0.09104224516626781,-0.2961649008287159,-0.004640566257274558,0.02175035497274535,0.030660041440487205,0.04336055679549662,0.05243660692665733,0.05776593173047502,0.05799002418057793,0.05058702830654929,0.032655783680354815,0.011151607598822085,-0.0347071897113453,-0.2666298298836134,0.12514144631073773,0.044156437037445734,-0.007839580398260567,-0.01178872373016852,0.03254297216663423,0.12656789043167568,-0.32,0.05969556650846508,0.017353980781693222,-0.019283436903978934,0.009350857179513488,0.07584781460310601,-0.32,-0.008295341098576908,0.01532807126493549,0.021329788998418857,0.03288054817412851,0.04135690718716944,0.04627001447204296,0.04615921975176236,0.03881966105890381,0.02188767404898783,0.0037956756007293995,-0.04062222497806515,-0.303844175271583,0.10897036222505019,0.03335566732784982,-0.015565326741879826,0.012732012483414934,0.07907102066087639,-0.32,-0.32,0.09544576070049926,0.028697359269118802,-0.017943212165486926,0.002384224309335936,0.06467151145560276,-0.32,-0.014981693247894697,0.005997716535546493,0.008412620114024022,0.018782891156408476,0.02681577091372403,0.03157743510843173,0.031454419286856175,0.024569781922390038,0.009156472384191955,-0.005406289247470266,-0.04726579243020303,-0.32,0.09149963618059229,0.021933902543935943,-0.007864406693370038,0.0347597189674657,0.121510523150797,-0.32,-0.032896723309244986,0.12791519827096248,0.05179396244889249,-0.004185637300852345,0.0015073190249700703,0.05533007921253183,0.034302410792364256,-0.007751318488632355,-0.0069551132681956555,-0.005067475417181158,0.004346186432367236,0.012390079637547078,0.017599439890959533,0.018101631950582557,0.012254752585107656,-0.0011652300522980816,-0.014992919891178727,-0.04424263115886783,0.05371428469986647,0.0712201220583489,0.011848608045334164,0.008561290222056133,0.07020017974551696,0.1648514931192373,-0.09259060599786138,-0.005526020765561995,-0.32,0.10112270710692732,0.028897415003429648,0.005280086971252226,0.040316740228209566,0.16391194180679455,-0.01893695932813791,-0.02185807547239794,-0.019015978640708153,-0.010209812891952894,-0.0014785107961476642,0.005069157325858803,0.007143296301666463,0.0031768553414165306,-0.007624484717545409,-0.021186511718598082,-0.04743708774921377,0.1627655808347744,0.04264616316722325,0.005918710362440368,0.038997922157760545,0.1223567195458036,-0.32,-0.056479955078858037,0.013203086704651175,-0.006107099051835884,0.15590189150994366,0.08119611618707674,0.012821711928748446,0.03560338873485621,0.1220884869187037,-0.2404065798250137,-0.028439876500432865,-0.021494269020448292,-0.027918885775749573,-0.017692553104660308,-0.008725004434112995,-0.00392076895108685,-0.004960140476131369,-0.007211414919365066,-0.025495102514087126,-0.2790111168638039,0.10594792582573202,0.022887028932949104,0.020191645611070307,0.08973793705561774,0.17936631270664927,-0.06809432913544504,-0.013556900553348026,0.042102146820178675,0.007673934795858567,-0.32,0.1282083906700815,0.04944861292963329,0.023307818101483566,0.07319250651980158,0.18413611852171344,-0.05719490299217608,-0.056457613183764056,-0.034271329076585415,-0.0277267554170934,-0.02786149072954222,-0.011415035531189768,-0.01041220757615999,-0.016281690324169623,-0.01423905935172116,0.1434193864706977,0.04932132346805866,0.00663558430540275,0.05069278279287456,0.137343148457682,-0.32,-0.037838928565549414,0.026389433853654692,0.05477226936504065,0.02105756889821158,-0.014640274613333401,0.2135162310203762,0.10019147778802713,0.029649084384634504,0.029352918120455193,0.09674165875093549,0.19009330851619147,-0.094169642054535,-0.07604542152048241,-0.06432005116166918,-0.04980682518706545,-0.03998339424971214,-0.02724949569351314,-0.014103074220734377,0.14252858557221812,0.06161539866892127,-0.0034206756828516482,0.024163811964803036,0.09868211181212751,0.21981129239889263,-0.050763136980490446,-0.003549115816584098,0.031817895256745714,0.06493281808981377,0.022291022789170122,-0.02062847647805724,-0.04356742837806441,0.17977302076498636,0.07015707173743706,0.009993752117104515,0.009677365416617494,0.07412587343924108,0.13614415874574282,-0.046041656794112804,-0.2576536030979618,-0.06891871121489172,-0.2563136658255706,-0.07221310891673202,0.11115060053772327,0.049759125314748395,-0.013208164695760694,-0.001717417068334874,0.061798764790875024,0.17383764474521518,-0.05738214579158279,-0.036558435558513465,-0.0017427442113589397,0.05027482471382001,0.06881140778091961,0.023573865059323677,-0.017476954551449535,-0.05648285610529011,-0.07549598307995144,0.14460693856412177,0.062374255186806726,-0.011903222210597995,-0.01592935762027503,0.014031171376924261,0.04974635347282397,0.08116592709791474,0.09282606749930489,0.081672904393106,0.0503966600138579,0.009486091055652901,-0.032775402945990205,-0.027915195275435366,0.048703886114379896,0.13062283529170537,-0.05799837286406552,-0.05001797515685762,-0.03183267829810122,0.008835077459752122,0.0609027973037424,0.06907955964680534,0.024197648761490137,-0.017100653290492755,-0.0514353825992452,-0.08478816438310884,-0.1042600807784579,0.12150049416161712,0.025366835120541095,-0.021229465566047732,-0.03709544999673635,-0.018470761402950085,-0.0047292553078383355,-0.0014071463768936532,-0.007781234445423262,-0.028997973487920436,-0.05025220916790207,-0.03970260546436662,0.012709569406428312,0.10144171823967474,-0.04724259181603669,-0.05228611064903084,-0.04817125385525616,-0.02385492952802945,0.015551585585050052,0.06551363657768305,0.06714304363409018,0.026467040660917495,-0.011430563997414203,-0.04346594703841908,-0.05834906810171238,-0.10060564658082966,-0.32,0.1278530413175471,0.058791329072091475,0.00351514027752072,-0.019639954590660185,-0.02728632504219035,-0.029588836592772193,-0.030840697920930214,-0.02807180985824228,-0.013423005937174864,0.033638790028896734,0.10143563486972074,-0.32,-0.04498445790508759,-0.03527320555220371,-0.03739060663803751,-0.015291364683170024,0.020277454711477565,0.06522060299435839,0.061027440517405565,0.028389848380045945,-0.002497705286781366,-0.028946407194117573,-0.051896236336351,-0.07424550333546066,-0.10131156308982162,-0.11981589907893467,0.1757290966175656,0.09943177251083114,0.06897294125619066,0.04413828724628359,0.03245457769887228,0.027970462760284663,0.040179224145689835,0.07259648648336134,0.13943705727655176,-0.017562038485312525,-0.03029228995367122,-0.03338242332709463,-0.032733067932686905,-0.025557177011111792,-0.007753800350933399,0.02138344950747535,0.05834171081797826,0.04492599769133287,0.023124359174110848,0.0018821779053572276,-0.016576533514487894,-0.03296370603108179,-0.04955531289732123,-0.054018026241150575,-0.0888056052442618,-0.09777291620700858,-0.32,0.2011645642776913,0.17616506547840544,0.15261312660639156,0.14498913568738234,0.1683197490542423,-0.32,-0.0054435759698187695,-0.00812421113169216,-0.01357177526875509,-0.022280916977250775,-0.02353246773025076,-0.019815906286458067,-0.007840532908916148,0.012962547886635341,0.039764261244592126],"top":[0,0.12821301777881652,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.1363846976655001,0,-0.2137827579325192,0.06275448136402312,0.20691206767118936,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.20713331440013505,0.05436303931318384,-0.21466580158357867,-0.20406533316233963,-0.03554356957484082,0.0237647138688029,0.1534324411294076,0.24972899620088107,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.2516063839311869,0.1487417224258685,0.02161197644305517,-0.0364603023562573,-0.20740187063920568,-0.21451243326514985,-0.14151707455586582,-0.141879809226241,-0.07728750509562765,-0.018304113198976422,0.06259340297962161,0,0,0,0,0,0,0,0,0,0,0,0,0,0.06140879909622079,-0.016221527893168285,-0.07853123606215817,-0.1492299597348385,-0.14726214733801016,-0.21044027555838946,0.005205704682332169,0.028676692800035042,-0.10244458143338911,-0.22926942276723106,-0.2231120599266422,-0.1775504398620484,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.17722833516425818,-0.2275158402365168,-0.22954497629904083,-0.10319888513355621,0.03308244226571482,0.008877541527078137,0.17734151299950937,0.27694360734909973,0.21249778931521102,0.11898523143612715,0.050253868507445884,-0.12195092582034021,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.12501782339544718,0.04830836394861571,0.11910892717424773,0.21135316937937176,0.2766682697885163,0.18143039008236633,0.2180815297094373,0.3261285406641537,0.27038026767343626,0.21999492516775662,0.1845805977827201,0.011448871010628282,0,0,0,0,0,0,0,0,0,0,0,0,0,0.014591288091153487,0.1880059466369378,0.22158165391117066,0.2746521348879135,0.3286431296566871,0.2241159775207951,0.08447421389427633,0.13812128770303111,0.050604662828857984,-0.010421582280801546,-0.03492034533103201,-0.16501593302731515,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.153061337393493,-0.02625252889466694,-0.009621803426077947,0.05361774519193929,0.13853652571233185,0.07844287506217817,-0.16458517423416055,-0.20038782048751466,-0.30541198209649284,-0.32375913766192,-0.26921252486111236,-0.29380723556900035,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.28661764402481216,-0.2593409822487011,-0.32212529696538467,-0.29751061248688093,-0.19976241700150404,-0.16662604497541092,-0.23574239956769424,-0.21446385133530904,-0.2977564866833646,-0.30280225806195066,-0.13414432776996107,-0.0461413089746543,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.04530012595384712,-0.12639010612873774,-0.3094320777739043,-0.29319152144851907,-0.21633669360054703,-0.23808221553359452,-0.21818079279386496,-0.08632944550967743,-0.013465414329775882,0.1639545284000839,0.3087503071265104,0.1664771164912146,0,0,0,0,0,0,0,0,0,0,0,0,0,0.1697334440186349,0.2988487928129938,0.15671483645574436,-0.0027992063609499243,-0.08464450434620048,-0.22329127980874228,-0.0860631445080216,0.22470251718238857,0.3203792688129269,0.30803135295949213,0.2922498420401457,0.10664018014525532,0,0,0,0,0,0,0,0,0,0,0,0,0,0.10085785996269579,0.27749133500583306,0.3049729699511278,0.3207099635531051,0.21942177243726668,-0.08720078308261013,0,0.20292988122878233,0.27413547283544837,0.27295173915261123,0.08373033346572108,-0.022980476209304615,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.04116332678248469,0.07609552328412442,0.2655711379973507,0.2762092481553232,0.20113378723051661,0,0,0.12217129277979347,0.08719531457629337,0.0009547910474068999,-0.0015923397139168572,0.09026996366414083,0,0,0,0,0,0,0,0,0,0,0,0,0,0.07089291295851297,-0.00748794448756911,-0.0017211273371312787,0.09447930635300743,0.1188772837409619,0,0,-0.12115059038969136,-0.12400479189641303,-0.027558135511420903,0.09302502242634425,0.12223594474943164,-0.14337728034160346,0,0,0,0,0,0,0,0,0,0,0,-0.14503009562521896,0.1084353766089679,0.09387872391520347,-0.02215572009125886,-0.12123911065023912,-0.1271959626875459,0,0,0,-0.164295750242054,0.005355266741189624,0.09210275302355911,0.04567605682546372,-0.1765948849165076,0,0,0,0,0,0,0,0,0,0,0,-0.1878690338855897,0.03482256237083359,0.10493433574748856,0.011370042923043755,-0.14783575287128023,0,0,0,0,-0.12420569924300615,-0.015453304643633816,0.02212026088511436,-0.17265680736335637,-0.15582042713361552,0,0,0,0,0,0,0,0,0,0,0,-0.1632493722534912,-0.16238914376991112,0.02504705643409189,0.003638366855797592,-0.12472178466812629,0,0,0,0,0,-0.0009866429543459176,-0.1417650035376223,-0.17738356705225888,-0.08938603697554709,0.027664696600781993,0,0,0,0,0,0,0,0,0,0.03670432758919162,-0.09474290789124905,-0.16461197175874692,-0.13703346521587303,-0.0064783114164860935,0,0,0,0,0,0,-0.0986032067197117,-0.0578782582508012,-0.15951312350803734,-0.07103477035784937,0.038368030568168975,0.1157453295290918,0,0,0,0,0,0,0,0.1345667899231318,0.043904794970636464,-0.05418227389250845,-0.15870627351726319,-0.062235944293229296,-0.11124363421319919,0,0,0,0,0,0,0,-0.0017133180853899255,0.04103215095501484,-0.011725504738346972,0.026961071290579588,0.060021155297437054,0.09380841714987873,0.07841744889574162,0,0,0,0.10949533223260877,0.09875079480841142,0.060457132907709266,0.029116923768394365,-0.013659023272053617,0.03822074068028539,-0.010386939076204625,0,0,0,0,0,0,0,0,0,0.13247316226275685,0.03241915212955471,0.015619661707759481,0.020621479043799695,0.02905910597367045,0.02475345082190508,0.015147121510036943,0.00766321404954491,0.006730040113065706,0.013660957794481999,0.02464336527673803,0.02352136977059036,0.015990248720243905,0.04442346855458519,0.12823149808402104,0,0,0,0,0,0,0,0,0,0,0,0.1671912893159281,0.11053038098302453,-0.018365323031113337,-0.03127644064431356,-0.05596708493568316,-0.06536816433385191,-0.06277407562757338,-0.06975570700680517,-0.05879068558975345,-0.03338542565459708,-0.018640152147642298,0.11135397376324097,0.1633093941744381,0,0,0,0,0,0,0,0,0,0,0,0,0,0.13527730538569524,0.02573435251400649,-0.08186822290632999,-0.0989491770553035,-0.11081571608739536,-0.1165067752178624,-0.11513052578803967,-0.10600911533407356,-0.08906860207090155,0.018196564140884865,0.13378581126770345,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.10016438906037343,0.04251816345871418,-0.0331881047722912,-0.05006878831260666,-0.054133653313310146,-0.046078122101911666,-0.028469452581927436,0.03829334292020157,0.10300149849067859,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.05414028765641757,-0.006379566621711286,-0.007459991604909799,0.005145158847988985,0.049584803300530125,0,0,0,0,0,0,0,0,0,0],"bottom":[0,0.007004223203479443,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.017304656355330652,0,-0.017260412409175398,0.009677428333961435,0.0018515667147287252,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.0012636557749740264,0.008492879255881691,-0.014841488527679112,-0.0172140811836516,0.008180614778149886,-0.0015025871266738156,0.009536920054990983,0.003609958176026901,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.0013890923115690513,-0.0003888953215946956,-0.005625739683762232,0.00777716479308861,-0.016481581442080357,-0.010363491419081506,0.011973847418732858,-0.00033655173311935015,0.0038224526727974385,-0.00291486436031867,0.005263140999883076,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.0010146125847668274,-0.0055138291141043185,-0.003041744897619081,-0.008639832112737134,0.0058907938429095365,-0.010209658342565814,-0.006366473797061456,0.01465232308126947,-0.0016589620662556426,-0.0002672491450814718,0.007356002862524407,-0.007428486834167125,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.004876280283349954,0.003760194886370494,-0.004073119823905902,-0.006418568105248968,0.01166481666384045,-0.007418965371991315,-0.0027638460692394067,0.016259845831669114,-0.0013411676220681068,-0.002405680464470783,0.012072989385403644,-0.017854063798851728,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.00718556151433667,0.015514025736518455,-0.0019537459192255024,-0.0023974681355229954,0.016757186630415456,-0.0013449326262465922,-0.0019816145763166706,0.01519714539833027,-0.00416170883926652,-0.006604463089520518,0.00705708139681418,-0.023489008065976848,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.008339063223782268,0.016787698374858807,-0.0002524595269632002,-0.0003870337256177692,0.01848458471762149,0.0009880707694174486,-0.0037701110580425027,0.011836888299209704,-0.00876481375770477,-0.01142158468726624,0.0035920922844897567,-0.024428008616001085,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.009643465358885639,0.015606710488220012,-0.0017870339099032683,-0.0020151156542091986,0.017040889520707148,-0.0003121953840042435,-0.0025067555350433146,0.011260765169766974,-0.012099653486097584,-0.01436406148367686,0.0037417912447850646,-0.019247766587469132,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.010640657697008747,0.014262722543150962,-0.004431987079680643,-0.006053075308838052,0.013855433748779289,-0.0020597654015420907,-0.005381597270527202,0.010610092119867921,-0.009075663276951307,-0.007657412983223954,0.01065346753041463,-0.00963899247989728,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.009646400780094821,0.014742177004083978,-0.006747302058155946,-0.00794986275759495,0.010908156866828195,-0.007523370530700268,-0.0013695251045012736,0.011568992704092085,-0.00576562967745331,0.0005325373011006107,0.009061775162556929,0.001266619268300584,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.007203419250705712,-0.0007357626126454075,-0.002801463563496287,-0.005539210418606633,0.009860899501050669,-0.010149430548102866,-0.006291653155771603,0.017408917350538133,0.0007456650173549574,0.0053251373953173255,0.010249896734207774,0.012620743995807659,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.00774299271199197,-0.004396891058879993,0.004245493299588854,-0.004632871771952729,0.009094183276762192,-0.016819908369835004,0,0.006590411904384342,-0.0020451853435105695,0.008937051265526685,0.007738755305957534,0.02223038472518324,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.004924658621256528,-0.0012127594820066812,0.0014520720810305531,-0.005634084517653909,0.005339577622269908,0,0,0.004523582900481537,-0.015658588789472596,0.0038034321159926337,0.005441727011214636,0.028355308641474265,0,0,0,0,0,0,0,0,0,0,0,0,0,0.0016967257759016975,-0.002200932505855113,0.0031934142058884455,-0.010818428790863715,-0.001307484919126578,0,0,-0.007026979205764506,0.00604846583139973,-0.006795837186810783,0.005439758113157866,0.03347517884069129,-0.03950205936465141,0,0,0,0,0,0,0,0,0,0,0,-0.040568098544891185,0.01752884613675382,0.001801653086517252,0.0021815464599453495,0.010716143819476389,-0.0024290853431573555,0,0,0,-0.02340911119517859,-0.01869012718571068,-0.00024121613657572817,0.03876341544308368,-0.014964905589754524,0,0,0,0,0,0,0,0,0,0,0,-0.026085503136069544,0.028465658646774653,0.007680687822825894,-0.008141589535044801,-0.008045349135131153,0,0,0,0,-0.011904669802939595,-0.014333529719534388,-0.00835826230866883,0.013132403857712084,0.014825506398988459,0,0,0,0,0,0,0,0,0,0,0,0.009598783480380086,0.014800372637843862,0.0037054058467525853,0.004120536851965864,-0.007342130066583819,0,0,0,0,0,-0.003023411878423754,-0.02569477784758241,0.007120963689748772,0.037157183871074397,-0.011154941630398207,0,0,0,0,0,0,0,0,0,0.0025165401268347877,0.0331682909926758,0.013599950369077084,-0.015259428437101662,0.00007725064316059793,0,0,0,0,0,0,-0.03972615630867802,0.015083817270425647,-0.005775735572361373,0.01171655181293576,0.017928723097586113,-0.0364032695212003,0,0,0,0,0,0,0,-0.010491214806912563,0.024757757425341077,0.0145323301180039,-0.0015998207124217957,0.015065847338244603,-0.04532015925737314,0,0,0,0,0,0,0,-0.022224024213264096,0.03265726983651719,0.005125050191853143,0.011389888544034532,0.005389841811588336,-0.039851208535861396,-0.08798144949150599,0,0,0,-0.0465895519149287,-0.020341858190192984,0.013272601169770316,0.01076653742663698,0.0034797138518033234,0.029878310315717103,-0.03129132565769568,0,0,0,0,0,0,0,0,0,-0.004615283685758854,0.0038273148514360476,0.0071958336702092176,0.008616002105832311,0.009121473213405446,-0.01153051520564125,-0.029309603819266335,-0.03693616569743984,-0.026225201406462072,-0.006263400869509939,0.015329165415878476,0.007465976923023109,0.0020293340580551434,0.006519895681815901,-0.012389726025830267,0,0,0,0,0,0,0,0,0,0,0,0.0019596887875749534,0.04090493273461097,0.0036498866480117464,0.010915676430838206,0.00716601458039875,0.00701151425200346,0.015872709580014542,0.0036667549552038994,0.00031995037717704735,0.0026150133389636564,-0.005655062046955184,0.03832736616425545,-0.004596187632715765,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.0020125120152798327,0.011055947744205387,-0.0075481049727033735,0.005576351780406053,0.008067268970547237,0.006610870779267764,0.003755659362193331,-0.0025797280966296746,-0.018214016942831004,0.0007231832167494902,-0.0033802918849184403,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.01869037120031809,0.01503507116385625,0.0160042776896423,0.026749052849461562,0.02993209123501819,0.02489562094791706,0.01326717255899843,0.01448614314917043,-0.010314029836214468,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.022298458249530917,-0.023020495897596475,-0.01503198614061051,-0.01995870274700776,-0.017428034612575805,0,0,0,0,0,0,0,0,0,0]}}});
