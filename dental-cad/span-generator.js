"use strict";
// Research geometry in the occlusal frame. The scan supplies the support
// heights, shoulder widths, gap and arch bend. The paired outer samples are
// indexed by tooth for the subsequent model pass in restoration-design.js.
const SpanGenerator=(()=>{
  const SurfaceAPI=typeof module==="undefined"?Surface:require("./surface.js");
  const finite=Number.isFinite,sq=x=>x*x,mix=(a,b,t)=>a+(b-a)*t;
  const clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x));
  const ramp=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
  const peak=(u,v,x,y,w,h)=>Math.exp(-sq((u-x)/w)-sq((v-y)/h));
  const requireScan=(ok,message)=>{if(!ok)throw Error(message)};
  // Unit indices follow the two picked supports, including reversed orders.
  // Explicit defaults reproduce the original fitting surface on old cases.
  const ponticForms=Object.freeze({convex:"Convex",ovate:"Ovate",ridge:"Modified ridge lap",
    conical:"Conical",hygienic:"Hygienic"});
  function ponticAt(options,index){
    const item=options.pontics?.[index];
    requireScan(item===undefined||item&&typeof item==="object"&&!Array.isArray(item),
      "Choose a pontic form and a vertical gap.");
    const {form="convex",clearance=.12}=item||{};
    requireScan(typeof form==="string"&&Object.hasOwn(ponticForms,form),"Choose a supported pontic form.");
    requireScan(finite(clearance)&&clearance>=0&&clearance<=3,"Set the pontic gap between 0 and 3 mm.");
    return {form,clearance};
  }
  function pontics(options,units=options.units){
    const out={},src=options.pontics;
    if(src===undefined)return out;
    requireScan(src&&typeof src==="object"&&!Array.isArray(src)&&Number.isInteger(units)&&units>=3&&units<=6,
      "Check the bridge unit count and pontic settings.");
    for(const key of Object.keys(src)){
      requireScan(/^[1-4]$/.test(key)&&Number(key)<units-1,"Only the teeth between the two supports can be pontics.");
      out[key]=ponticAt(options,key);
    }
    return out;
  }

  // Keep the marked supports and projected widths. Use the FDI arch order
  // to orient distal features, even when a span passes the midline or its
  // endpoints were selected in reverse. Older bridges keep their measured
  // posterior approximation to preserve the saved editing mask.
  function setAnatomy(teeth,targets){
    const message="Select a continuous bridge in FDI order, including both supports.";
    requireScan(Array.isArray(targets)&&targets.length===teeth.length&&targets.every(n=>
      Number.isInteger(n)&&/^[1-4][1-8]$/.test(String(n))&&(n<30)===(targets[0]<30)),message);
    const positions=targets.map(n=>(n<20||n>40?-1:1)*(n%10-.5));
    const direction=positions[1]-positions[0];
    requireScan(Math.abs(direction)===1&&positions.every((v,i)=>v===positions[0]+direction*i),message);
    teeth.forEach((t,i)=>{
      const fdi=targets[i],order=fdi%10,upper=fdi<30;
      t.fdi=fdi;t.distal=direction*Math.sign(positions[i]);
      t.type=order<=2?"incisor":order===3?"canine":order<=5?"premolar":"molar";
      t.fifth=!upper&&order===6;
      // Anterior units have a narrower facial-lingual envelope. These are
      // geometric priors for preview, blended with the measured arch depth.
      if(order<=3){
        const target=(upper?[0,6.9,6.35,7.65]:[0,5.55,5.95,7.15])[order];
        t.height=clamp(mix(target,t.height,.22),target-.65,target+.68);
      }
    });
  }

  function anterior(u,v,tooth){
    const canine=tooth.type==="canine",lateral=tooth.fdi%10===2;
    // A single cusp or continuous incisal edge, a lingual depression
    // bounded by marginal ridges, and a low cervical prominence.
    const line=.14-(lateral?.16:.1)*u*u-.04*u;
    const tip=canine?1.38*peak(u,v,-.08,line,.48,.39):
      (1-.24*u*u-.095*u)*Math.exp(-sq((v-line)/(lateral?.26:.22)));
    const facial=.31*peak(u,v,-.06,.34,.72,.39);
    const fossa=(canine?.28:.39)*peak(u,v,0,-.25,.55,.32);
    const ridges=.29*peak(Math.abs(u),v,.62,-.27,.16,.39)+.34*peak(u,v,.06,-.65,.41,.2);
    const ridge=canine?.37*peak(u,v,-.05,-.28,.18,.42):.04*Math.cos(8*u)*peak(u,v,0,line,.86,.19);
    return -.43-.42*v*v+tip+facial-fossa+ridges+ridge;
  }
  function localTop(z,x,y,r=1.5){
    let best=-Infinity;
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)if(i*i+j*j<=4)
      best=Math.max(best,z(x+r*i/2,y+r*j/2));
    return best;
  }

  function layout({z,lo,hi},[a,b],count,rpd){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const pitch=length/(count+1);
    requireScan(pitch>=3.3&&pitch<=13.5&&length<=62,
      "Support spacing "+length.toFixed(1)+" mm is outside the generator range for "+(count+(rpd?0:2))+
      " units. Pick both support centers or change the number of teeth.");
    const dx=(b[0]-a[0])/length,dy=(b[1]-a[1])/length;
    const xy=(s,t)=>[a[0]+dx*s-dy*t,a[1]+dy*s+dx*t];
    const at=(s,t)=>z(...xy(s,t));
    const left=localTop(z,...a),right=localTop(z,...b);
    requireScan(finite(left+right)&&Math.abs(left-right)<8,"Support heights differ too much. Review scan orientation.");
    // At each support, measure how far the visible slopes continue on each
    // side. A selected cusp is not necessarily the anatomical tooth centre.
    function support(s,top){
      function extent(sign){
        let d=.2;
        while(d<=6.4&&at(s,d*sign)>top-3.8)d+=.2;
        return d-.1;
      }
      const positive=extent(1),negative=extent(-1);
      return {shift:clamp((positive-negative)/2,-2.1,2.1),radius:clamp((positive+negative)/2,2.8,5.45)};
    }
    const first=support(0,left),last=support(length,right);
    const reference=s=>mix(left,right,clamp(s/length));
    let total=0,mass=0;
    for(let i=2;i<=8;i++){
      const s=length*i/10,center=mix(first.shift,last.shift,i/10);
      for(let k=-14;k<=14;k++){
        const h=at(s,center+k*.5);
        if(!finite(h))continue;
        const w=Math.exp(clamp((h-reference(s))/2.3,-7,0));
        total+=k*.5*w;mass+=w;
      }
    }
    const limit=Math.min(4.8,length*.145),bend=clamp(1.47*total/(mass||1),-limit,limit);
    const spine=s=>{
      const t=s/length;
      return mix(first.shift,last.shift,t)+4*bend*t*(1-t);
    };
    const path=(s,t)=>xy(s,spine(s)+t);
    // Trace at the raster pitch. A narrow strip of missing data must not
    // become a bridge across a void in the source STL.
    const steps=Math.ceil(length/.2);
    let relief=0;
    for(let i=0;i<=steps;i++){
      const s=length*i/steps,h=z(...path(s,0));
      requireScan(finite(h),"The scan is incomplete across this span. Pick sites on a continuous ridge.");
      if(i>=.28*steps&&i<=.72*steps&&reference(s)-h>.9)relief++;
    }
    requireScan(relief>=steps*.14,"No visible gap between these teeth. Review the sites or flip the scan.");

    // Choose contacts from the measured transitions between raised support
    // and low ridge. Larger posterior units receive proportionally more space.
    function shoulder(s,sign){
      let d=.6;
      for(;d<=pitch*.73;d+=.1){
        const x=s+sign*d;
        const h=Math.max(...[-.8,0,.8].map(t=>z(...path(x,t))));
        if(h<reference(x)-3.5)break;
      }
      return clamp(d,pitch*.36,pitch*.64);
    }
    const start=shoulder(0,1),stop=length-shoulder(length,-1);
    const cuts=[start],sizes=[];
    for(let i=1;i<=count;i++)sizes.push(mix(first.radius,last.radius,i/(count+1)));
    const sum=sizes.reduce((n,x)=>n+x,0);
    for(const size of sizes)cuts.push(cuts.at(-1)+(stop-start)*size/sum);
    // Derive buccal direction from the arch centre in this frame.
    const sign=dy*((lo[0]+hi[0])/2-a[0])-dx*((lo[1]+hi[1])/2-a[1])>=0?1:-1;
    const teeth=[];
    const rear=first.radius>last.radius?-1:1;
    function add(from,to,role,radius,posterior){
      const s=(from+to)/2,width=to-from;
      const type=(posterior>.55||radius>=4.7)?"molar":"premolar";
      const height=2*clamp(.7*radius+.3*width*(type==="molar"?.57:.62),2.75,5.5);
      const center=path(s,0);
      if(role!=="abutment")requireScan(reference(s)-localTop(z,...center,.7)>.65,
        "A proposed tooth overlaps a raised site. Review the span and unit count.");
      teeth.push({from,to,center,width,height,role,type,posterior,
        axis:[dx,dy],facial:[-sign*dy,sign*dx]});
    }
    if(!rpd)add(-start,start,"abutment",first.radius,rear>0?0:1);
    for(let j=0;j<count;j++){
      const t=(j+1)/(count+1);
      add(cuts[j],cuts[j+1],rpd?"replacement":"pontic",sizes[j],rear>0?t:1-t);
    }
    if(!rpd)add(stop,2*length-stop,"abutment",last.radius,rear>0?1:0);
    return {length,pitch,reference,path,first,last,start,stop,sign,rear,teeth};
  }

  // Rounded cusp tips, triangular ridges, a curved central groove with its
  // two pits and the accessory grooves that run between posterior cusps.
  // u increases distally, v toward the facial surface. These shape priors
  // are subsequently conditioned on scan and model samples per tooth.
  function occlusion(u,v,tooth){
    if(tooth.type==="incisor"||tooth.type==="canine")return anterior(u,v,tooth);
    const molar=tooth.type==="molar",p=tooth.posterior;
    const groove=.075*Math.sin(4*u)-.045+.04*p;
    let h=-.24+.13*v+.11*u*u;
    if(molar){
      const split=.03+.14*(p-.55);
      h+=.91*peak(u,v,-.40,.43,.36,.355)+.85*peak(u,v,.35,.43,.33,.34)
        +.88*peak(u,v,-.37,-.43,.35,.34)+.74*peak(u,v,.42,-.41,.31,.34);
      // The transverse fissure is offset on the facial and lingual sides.
      const line=split-.14*v+.056*Math.sin(6*v);
      h-=.22*peak(u,v,line,0,.065,.59);
      h+=.17*peak(u,v,.36+.12*v,.02,.13,.48)+.21*peak(u,v,-.34-.11*v,.04,.15,.49);
      if(tooth.fifth)h+=.63*peak(u,v,.67,.18,.19,.21)-.14*peak(u,v,.52,.28,.08,.27);
      else if(!tooth.fdi&&p<.9)h+=.32*peak(u,v,.70,.13,.19,.21);
    }else{
      h+=1.02*peak(u,v,-.07,.41,.48,.39)+.87*peak(u,v,.07,-.44,.44,.33);
      h+=.24*peak(u,v,-.16*v,.01,.18,.52);
      h-=.12*peak(u,v,.28+.26*v,-.37,.07,.23);
    }
    for(const k of [-1,1]){
      h+=.33*peak(u,v,k*.69,.015,.13,.5);
      h-=.16*peak(u,v,k*.48,groove,.105,.105);
      h-=.11*peak(u,v,k*(.47+.28*Math.abs(v)),0,.055,.39);
    }
    h-=(molar?.25:.17)*peak(u,v,0,groove,.60,.064);
    if(tooth.role==="replacement"){
      // Vary the triangular ridges and pits in the local tooth frame. Avoid
      // repeating an identical, orthogonal cross on every replacement.
      h+=.16*peak(u,v,-.12+.2*v,.39,.15,.32);
      if(molar){
        h+=.28*peak(u,v,.64,.2,.19,.26);
        h-=.16*peak(u,v,.34+.49*v,.32,.055,.28);
        h-=.17*peak(u,v,-.07+.38*v,-.39,.06,.22);
      }else{
        h+=.12*peak(u,v,-.15,-.39,.28,.24);
        h-=.1*peak(u,v,.41-.47*v,.21,.056,.21);
      }
      h-=.09*peak(u,v,-.47+.47*Math.abs(v),.06,.05,.32);
      h+=.09*peak(u,v,.45,.58,.21,.24);
    }
    return h;
  }

  // Follow the visible side of a support with a curved band. Keep the
  // centreline on the scanned side of a cropped wall whenever possible.
  function claspPath(layout,z,join,dir,side,radius,width,root,length,reachScale){
    const {pitch,path,reference}=layout;
    const reach=reachScale*((dir<0?join:layout.length-join)+Math.min(.23*pitch,1.45));
    const route=[];
    for(let i=0;i<=length;i++){
      const q=i/length;
      const f=q<.8?q:.8+.20*Math.sin((q-.8)*Math.PI*2.5);
      const s=join+dir*reach*f;
      const radiusScale=Math.sqrt(Math.max(.003,1-sq(Math.max(0,5*f-4))));
      const band=mix(width*(1-root),1.12,ramp(0,.74,f))*radiusScale;
      const bend=Math.sin(f*Math.PI*.86);
      const level=reference(s);
      let extent=0,edge=Infinity;
      for(let d=.2;d<=radius+1.6;d+=.16){
        const h=z(...path(s,side*d));
        if(!finite(h)){edge=d;break}
        if(h>level-3.5)extent=d;
      }
      const fallback=radius+.28+.32*bend-.46*ramp(.73,1,f);
      const goal=extent?clamp(extent+.32,fallback-1.1,fallback+.38):fallback;
      const limit=Math.max(width*.54,edge-.45*band-.2);
      const center=mix(width*(1+root)/2,Math.min(limit,goal),ramp(0,.48,f));
      route.push({s,f,radiusScale,band,bend,center,level});
    }
    // Fit a single outward bow to this support, averaging several measured
    // sections at the free end. A noisy shoulder cannot kink the clasp tip.
    const start=route[0].center;
    const end=route.slice(-7).reduce((a,p)=>a+p.center,0)/7-.12;
    let dot=0,norm=0;
    for(const {center,f} of route){
      const basis=4*f*(1-f);
      dot+=basis*(center-mix(start,end,f));norm+=basis*basis;
    }
    const bow=clamp(dot/norm,.28,.96);
    for(const p of route)p.center=mix(start,end,p.f)+4*p.f*(1-p.f)*bow;
    return route;
  }

  // Each sample has an inner and outer vertex with the same XY. Across the
  // strip, the sagittal coordinate is monotone and each section has a strictly
  // positive width, so the two height fields can share a single closed rim.
  function generate(surface,points,kind,units,thickness,mesh,reachScale=1,bridge={}){
    const rpd=kind==="rpd",count=rpd?units:units-2;
    requireScan(!rpd||[.75,1,1.15].includes(reachScale),"Select a supported clasp length.");
    requireScan((rpd||kind==="bridge")&&Number.isInteger(count)&&count>0&&count<=(rpd?8:4),
      "Review restoration unit count.");
    requireScan((!mesh||mesh.vertices)&&finite(thickness)&&thickness>=.3&&thickness<=3,"Check scan and thickness.");
    const span=layout(surface,points,count,rpd);
    const {length,pitch,path,reference,first,last,start,stop,sign,rear,teeth}=span;
    const {connector:connectorScale=1,embrasure=0}=rpd?{}:bridge;
    requireScan(finite(connectorScale)&&connectorScale>=.75&&connectorScale<=1.35&&
      finite(embrasure)&&embrasure>=0&&embrasure<=1.5,"Check connector width and embrasure height.");
    if(!rpd){
      if(bridge.fdiAnatomy)setAnatomy(teeth,bridge.targets);
      const set=pontics(bridge,units);
      for(let k=1;k<units-1;k++)teeth[k].pontic=set[k]||ponticAt({},k);
    }
    const {z}=surface;
    const n=(rpd?64:48)*units,m=rpd?96:64,row=n+1,body=row*(m+1);
    // A clasp is its own curved strip welded to a subset of the saddle
    // boundary. The four strips retain a nearly round tip cross section
    // without stretching the saddle or the replacement teeth around them.
    const armLength=32,armWidth=21,armSize=armLength*(armWidth+1);
    const size=body+(rpd?4*armSize:0);
    const unit=new Int16Array(size).fill(-1),u=new Float32Array(size),v=new Float32Array(size),weight=new Float32Array(size);
    const vertices=new Float32Array(size*6),materials=new Uint8Array(size*2),triangles=[];
    const tone=rpd?new Float32Array(size*2):null;
    const clearance=new Float32Array(size);
    let supported=0;
    const quad=(a,b,c,d)=>triangles.push(a,b,c,a,c,d);
    const adjacent=new Int32Array(size*4).fill(-1);
    // Track neighbours on the structured grid so smoothing can continue
    // across the shared edge of each arm. Corners need no duplicate vertices.
    function connect(a,b,c,d){
      adjacent[4*a+2]=b;adjacent[4*b]=a;
      adjacent[4*a+3]=c;adjacent[4*c+1]=a;
      adjacent[4*c+2]=d;adjacent[4*d]=c;
      adjacent[4*b+3]=d;adjacent[4*d+1]=b;
      quad(2*a,2*c,2*d,2*b);quad(2*a+1,2*b+1,2*d+1,2*c+1);
    }
    const shellStart=teeth[0].from,shellEnd=teeth.at(-1).to;
    const arc=(rpd?.72:.94)*Math.PI;
    const cross=j=>Math.sin((j/m-.5)*arc)/Math.sin(.5*arc);
    const root=Math.abs(cross(armWidth));
    const saddleWidth=s=>mix(first.radius,last.radius,clamp(s/length))+.92;
    for(let j=0;j<=m;j++){
      const across=cross(j);
      const side=Math.abs(across);
      for(let i=0;i<=n;i++){
        const id=j*(n+1)+i,offset=id*6;
        const q=i/n;
        let s=mix(shellStart,shellEnd,q);
        // Concave seats at the two adjacent teeth. Arm roots stay straight
        // so their paired end vertices exactly match the boundary rows.
        if(rpd)s+=.24*(1-ramp(0,root,side))*((1-q)**2-q**2);
        let k=0;
        while(k<teeth.length-1&&s>teeth[k].to)k++;
        const tooth=teeth[k];
        let axis=2*(s-tooth.from)/tooth.width-1;
        const end=axis<0?k===0:k===teeth.length-1;
        if(end&&rpd)axis+=.12*axis**3;
        const radius=tooth.height/2,power=tooth.type==="molar"?2.95:tooth.type==="incisor"?3.2:tooth.type==="canine"?2.15:2.42;
        const a=Math.min(1,Math.abs(axis)),distal=axis*(tooth.distal??rear);
        // Round off contacts without pinching through to the other surface.
        const connector=end?.11:clamp(.215*pitch,1.15,1.86)*connectorScale;
        const envelope=(1-(1-(connector/radius)**power)*a**power)**(1/power);
        const asymmetric=1+sign*across*.035-.056*distal-.037*sq(distal);
        const contact=ramp(.71,1,a);
        const cervical=mix(asymmetric,1,contact);
        const scallop=.44*(1-a*a)**2-.26*ramp(.6,1,a)*(end?0:1);
        const saddle=saddleWidth(s)+scallop;
        const width=rpd?saddle:radius*envelope*cervical;
        const t=across*width,point=path(s,t),base=z(...point),level=reference(s);
        if(finite(base))supported++;
        const floor=finite(base)?base+.12:level-9;
        clearance[id]=floor;
        const buccal=sign*t/(radius*cervical);
        const rho=(Math.abs(axis)**power+Math.abs(buccal)**power)**(1/power);
        const cap=1-ramp(.69,.99,rho);
        const relief=rho<1.1?occlusion(distal,buccal,tooth):0;
        const drop=.16*rho**2+.55*rho**5+2.65*rho**11;
        const table=level+thickness+.17+relief-drop;
        let inner,outer,inside=0,outside=0;
        if(rpd){
          const link=end?0:ramp(.82,1,a)*(1-ramp(.18,.58,Math.abs(buccal)));
          const emergence=Math.max(1-ramp(.88,1.04,rho),link);
          const extension=1-ramp(0,pitch*.52,Math.min(s-start,stop-s));
          const ridge=z(...path(s,0));
          const depth=finite(ridge)?clamp(level-ridge,5.6,10.8):7.3;
          const saddleDepth=depth+.94*side*side-1.3*extension;
          inner=Math.max(floor,level-saddleDepth+.33*ramp(.9,1,side));
          const gingiva=.62*peak(rho,side,1,.64,.21,.36);
          const baseHeight=inner+thickness*(1.27-.88*side**6)+gingiva;
          const slope=.12*rho**2+.41*rho**5+1.28*rho**10+1.76*rho**24;
          const tip=level+thickness+.03+1.17*relief-slope;
          const crown=mix(tip,level-1.65-.9*buccal*buccal,link);
          outer=baseHeight+emergence*Math.max(0,crown-baseHeight);
          inside=1;outside=emergence>.29?0:1;
          tone[2*id+1]=ramp(.035,.50,emergence);
        }else{
          // Pontics are convex underneath. The underside at a contact rises
          // into the connector, leaving a visible gingival embrasure.
          const link=end?0:contact;
          const support=tooth.role==="abutment";
          const depth=support?2.65:5.85;
          const bottom=level-depth+(depth-(support?1.58:2.12))*rho**5;
          const edgeLift=support&&end?.84*ramp(.34,.96,a):0;
          const roof=mix(table,level-.72+thickness*.27-1.15*side**4,link);
          const neck=level-2.84+.99*side**3;
          const lift=Math.min(embrasure,Math.max(0,roof-.45-neck));
          inner=Math.max(floor,mix(bottom+edgeLift,neck+lift,link));
          outer=Math.max(inner+(support?.53:.31),roof);
        }
        if(outside===0){
          unit[id]=k;u[id]=clamp(axis,-1,1);v[id]=clamp(buccal,-1,1);weight[id]=cap;
        }
        vertices.set([point[0],point[1],inner,point[0],point[1],outer],offset);
        materials[id*2]=inside;materials[id*2+1]=outside;
        if(!i||!j)continue;
        connect(id-row-1,id-row,id-1,id);
      }
    }
    if(rpd){
      let id=body;
      for(const dir of [-1,1])for(const side of [-1,1]){
        const atStart=dir===-1,join=atStart?start:stop;
        const radius=(atStart?first:last).radius;
        const route=claspPath(span,z,join,dir,side,radius,saddleWidth(join),root,armLength,reachScale);
        const j0=side<0?0:m-armWidth;
        for(let i=1;i<=armLength;i++){
          const {s,f,radiusScale,band,bend,center,level}=route[i];
          for(let j=0;j<=armWidth;j++,id++){
            const across=(Math.abs(cross(j+j0))-root)/(1-root);
            const t=side*(center+(across-.5)*band);
            const point=path(s,t),h=z(...point);
            if(finite(h))supported++;
            const floor=finite(h)?h+.12:level-9;
            // The ellipse rounds both rails of the clasp and its tip.
            const round=radiusScale*Math.sqrt(Math.max(0,1-sq(2*across-1)));
            const lower=level-5.32+1.24*bend+.41*f;
            const inner=Math.max(floor,lower-.34*round);
            const outer=inner+.38+.88*round*thickness;
            vertices.set([point[0],point[1],inner,point[0],point[1],outer],6*id);
            clearance[id]=floor;materials[id*2]=materials[id*2+1]=2;
            tone[id*2]=tone[id*2+1]=ramp(0,.12,f);
            if(!j)continue;
            const prev=i===1?(j0+j)*row+(atStart?0:n):id-armWidth-1;
            const below=prev-(i===1?row:1);
            if(atStart)connect(id-1,below,id,prev);
            else connect(below,id-1,prev,id);
          }
        }
      }
    }
    // Close only exposed edges. Shared root edges inside the saddle have
    // exactly two neighbouring cells and therefore acquire no internal wall.
    for(let i=0;i<size;i++){
      const j=4*i,left=adjacent[j],down=adjacent[j+1],right=adjacent[j+2],up=adjacent[j+3];
      const a=2*i;
      if(right>=0){
        const b=2*right;
        if(down<0||adjacent[4*right+1]<0)quad(a,b,b+1,a+1);
        if(up<0||adjacent[4*right+3]<0)quad(a,a+1,b+1,b);
      }
      if(up>=0){
        const c=2*up;
        if(left<0||adjacent[4*up]<0)quad(a,a+1,c+1,c);
        if(right<0||adjacent[4*up+2]<0)quad(a,c,c+1,a+1);
      }
    }
    // Smooth both exterior slopes and the contact transitions, preserving
    // the lower bounds imposed by measured scan clearance. Never smooth
    // laterally across a connector in XY, where that could fold the rim.
    // Bound steep descents at the edge of a sampled shoulder. A single
    // missed scan ray should not extend a thin spike under an arm. Sweep in
    // both directions so the closest measured constraint reaches the rim.
    const extend=(k,near)=>{
      const distance=Math.hypot(vertices[k]-vertices[near],vertices[k+1]-vertices[near+1]);
      clearance[k/6]=Math.max(clearance[k/6],clearance[near/6]-(rpd?1.85:1.15)*distance);
    };
    for(const direction of [1,-1])for(let i=0;i<size;i++){
      const id=direction>0?i:size-1-i,k=6*id;
      for(let j=id*4;j<id*4+4;j++){
        const near=adjacent[j];
        if(near>=0&&(id-near)*direction>0)extend(k,near*6);
      }
      vertices[k+2]=Math.max(vertices[k+2],clearance[k/6]);
      vertices[k+5]=Math.max(vertices[k+5],vertices[k+2]+.38);
    }
    const initial=vertices.slice(),previous=vertices.slice();
    for(let pass=0;pass<18;pass++){
      previous.set(vertices);
      for(let id=0;id<size;id++){
        const k=6*id;
        for(let axis=2;axis<=5;axis+=3){
          const index=k+axis;
          let sum=0,count=0;
          for(let j=id*4;j<id*4+4;j++)if(adjacent[j]>=0){sum+=previous[adjacent[j]*6+axis];count++}
          const strength=axis===2?.85:.79-(rpd?.72:.59)*weight[id];
          const smooth=mix(previous[index],sum/count,strength);
          const lower=axis===2?initial[k+2]:vertices[k+2]+.31;
          vertices[index]=Math.max(lower,smooth);
        }
      }
    }
    const coverage=supported/size;
    requireScan(coverage>.8,"Insufficient scanned support. Review arch orientation and selected teeth.");
    const metrics={span:length,coverage};
    if(!rpd)metrics.pontics=contourBases(vertices,teeth,unit,u,v,z);
    const colors=[[255,243,210],rpd?[255,243,210]:[228,140,148],[183,211,218]];
    const result=SurfaceAPI.fromTriangles(vertices,triangles,colors[0]);
    result.moving.set(materials);result.colors=colors;
    // Interpolate the scalloped transition at the cervical edge instead of
    // assigning a gum colour to an entire triangle from its first corner.
    if(rpd){result.crownTone=[223,137,145];result.tone=tone}
    return {mesh:result,parts:rpd?["saddle","replacement teeth","support arms"]:["abutments","pontics","connectors"],
      metrics,anatomy:{teeth,unit,u,v,weight}};
  }

  // Sculpt only the basal interior. Keep the same exterior, protected
  // abutment seats, connector boundaries and vertex ownership. The target
  // gap is a vertical distance sampled over the central part of each site,
  // not a distance along a tissue normal. A thin area can limit the lift.
  function contourBases(vertices,teeth,unit,u,v,z){
    const report=teeth.slice(1,-1).map((t,i)=>({index:i+1,...t.pontic,samples:0,minGap:null,limited:0}));
    for(let i=0;i<unit.length;i++){
      const row=report[unit[i]-1];
      if(!row)continue;
      const x=u[i],y=v[i],a=Math.abs(x),b=Math.abs(y);
      const fade=(1-ramp(.48,.71,a))*(1-ramp(.57,.93,b));
      if(fade===0)continue;
      const k=6*i,base=vertices[k+2],sample=z(vertices[k],vertices[k+1]);
      if(!finite(sample))continue;
      if(row.form!=="convex"||row.clearance!==.12){
        // y is positive toward the estimated facial side of the arch.
        let change=0;
        switch(row.form){
          case "ovate":change=.74-1.5*peak(x,y,0,.1,.48,.55);break;
          case "conical":change=-.38+2.2*(Math.hypot(x,y,.09)-.09);break;
          case "ridge":change=1.32*(1-ramp(-.65,.36,y))-.44*peak(x,y,0,.32,.56,.3);break;
          case "hygienic":change=1.68+.62*(x*x+y*y);break;
        }
        const goal=Math.max(sample+row.clearance,base+change+row.clearance-.12);
        const top=Math.max(base,vertices[k+5]-.38);
        vertices[k+2]=mix(base,Math.min(top,goal),fade);
      }
      if(a<=.48&&b<=.57){
        const gap=vertices[k+2]-sample;
        row.minGap=row.samples?Math.min(row.minGap,gap):gap;
        if(gap+1e-5<row.clearance)row.limited++;
        row.samples++;
      }
    }
    return report;
  }
  return Object.freeze({generate,layout,ponticAt,pontics,ponticForms});
})();
if(typeof module!=="undefined")module.exports=SpanGenerator;
