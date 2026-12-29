"use strict";
// Integrate measured vertex classes over the outer XY footprint. Every
// corner owns its two subtriangles between the edge midpoints and centroid.
// This avoids counting a dense rim as though it were a broad contact.
const CadSplintRegions=(()=>{
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const finite=Number.isFinite,fitLimit=.5,epsilon=1e-5;
  // Area fraction of a triangle to the left of a vertical line. Cutting
  // below or above the middle X gives a triangle or its complement.
  function fraction(c,a,b,d){
    if(b<a)[a,b]=[b,a];
    if(d<b)[b,d]=[d,b];
    if(b<a)[a,b]=[b,a];
    if(c<=a)return 0;
    if(c>=d)return 1;
    return c<b?(c-a)/(b-a)*((c-a)/(d-a)):1-(d-c)/(d-b)*((d-c)/(d-a));
  }
  function audit(p,quality){
    const mesh=p?.result?.mesh,v=mesh?.vertices,t=mesh?.triangles,n=p?.result?.edge?.length;
    check(p?.result?.kind==="splint"&&n>=3&&n<=40000&&v?.length===6*n&&t?.length>=3&&
      t.length%3===0&&t.length<=12*n,"Build a paired splint before reviewing regions.");
    const {target,minWall}=p.checks||{};
    check(finite(target)&&target>=0&&target<=2&&finite(minWall)&&minWall>=.1&&minWall<=5,"Check wall and gap limits.");
    const {wall,fit,bite,motion}=quality||{},envelope=motion?.envelope,complete=envelope?.completeMask;
    for(const map of [wall,fit,bite,envelope])if(map){
      check(map.values?.length===n*2&&(!map.source||map.source===mesh),"Recheck the current splint before reviewing regions.");
    }
    check(!complete||complete.length===2*n,"Recheck movement coverage on this splint.");
    let left=Infinity,right=-Infinity;
    for(let i=0;i<v.length;i+=6){
      check(v[i]===v[i+3]&&v[i+1]===v[i+4]&&v[i+5]>v[i+2]&&
        Math.max(Math.abs(v[i]),Math.abs(v[i+1]),Math.abs(v[i+2]),Math.abs(v[i+5]))<=1e5,"Invalid paired splint surface.");
      left=Math.min(left,v[i]);right=Math.max(right,v[i]);
    }
    const step=(right-left)/3,x1=left+step,x2=right-step;
    const weights=[new Float64Array(n),new Float64Array(n),new Float64Array(n)];
    const zone=x=>x<x1?0:x<x2?1:2;
    function corner(i,x,y,z,mid,area){
      const a=(x+y)/2,b=(x+z)/2;
      const lo=fraction(x1,x,a,mid)+fraction(x1,x,b,mid);
      const hi=fraction(x2,x,a,mid)+fraction(x2,x,b,mid);
      weights[0][i]+=area*lo;
      weights[1][i]+=area*(hi-lo);
      weights[2][i]+=area*(2-hi);
    }
    for(let i=0;i<t.length;i+=3){
      for(let j=i;j<i+3;j++)check(Number.isInteger(t[j])&&t[j]>=0&&t[j]<2*n,"Invalid splint triangle.");
      if(!(t[i]&t[i+1]&t[i+2]&1))continue; // skip the paired inside and rim
      const a=t[i]>>1,b=t[i+1]>>1,c=t[i+2]>>1,x=v[6*a],y=v[6*b],z=v[6*c];
      const area=Math.abs((y-x)*(v[6*c+1]-v[6*a+1])-(z-x)*(v[6*b+1]-v[6*a+1]))/2;
      if(!area)continue;
      const k=zone(x);
      if(k===zone(y)&&k===zone(z)){
        weights[k][a]+=area/3;weights[k][b]+=area/3;weights[k][c]+=area/3;
      }else{
        const mid=(x+y+z)/3;
        corner(a,x,y,z,mid,area/6);corner(b,y,z,x,mid,area/6);corner(c,z,x,y,mid,area/6);
      }
    }
    // A sample's projected cell can straddle a zone boundary. In that
    // case navigate to the associated edge just inside the selected zone.
    function focus(id,k){
      if(id<0)return null;
      const at=6*id+3,x=v[at],point=[x,v[at+1],v[at+2]];
      if(k===3||zone(x)===k)return point;
      const select=2*id+1,boundary=[left,x1,x2,right];
      for(let i=0;i<t.length;i+=3){
        if(!(t[i]&t[i+1]&t[i+2]&1)||(t[i]!==select&&t[i+1]!==select&&t[i+2]!==select))continue;
        for(let j=i;j<i+3;j++){
          const b=3*t[j],other=v[b],lo=Math.max(boundary[k],Math.min(x,other)),hi=Math.min(boundary[k+1],Math.max(x,other));
          if(hi<=lo)continue;
          const u=((lo+hi)/2-x)/(other-x);
          return point.map((h,d)=>h+u*(v[b+d]-h));
        }
      }
      return null;
    }
    const gaps=map=>map?{measured:0,coverage:0,overlap:0,near:0,min:null}:null;
    function addGap(out,gap,area){
      if(!out||!finite(gap))return;
      out.measured+=area;
      if(out.min===null||gap<out.min)out.min=gap;
      if(gap< -epsilon)out.overlap+=area;
      else if(gap<=target+epsilon)out.near+=area;
    }
    function row(label,k){
      const reference=gaps(bite),travel=gaps(envelope);
      let area=0,thin=0,largeFit=0,wallArea=0,fitArea=0,all=0,id=-1,priority=-1,best=-Infinity;
      for(let i=0;i<n;i++){
        const w=k===3?weights[0][i]+weights[1][i]+weights[2][i]:weights[k][i];
        if(w<=0)continue;
        const j=2*i+1,thickness=wall?.values[j],distance=fit?.values[j-1];
        const rest=bite?.values[j],path=envelope?.values[j];
        area+=w;
        if(finite(thickness)){wallArea+=w;if(thickness<minWall-epsilon)thin+=w}
        if(finite(distance)){fitArea+=w;if(distance>fitLimit)largeFit+=w}
        addGap(reference,rest,w);addGap(travel,path,w);
        if(complete?.[j]&&finite(path))all+=w;
        // Prefer overlap, then thin walls and large fit distances. Fall
        // back to the nearest bite sample, then the largest covered cell.
        const gap=finite(path)?path:rest;
        let rank=0,value=w;
        if(gap< -epsilon){rank=4;value=-gap}
        else if(thickness<minWall-epsilon){rank=3;value=-thickness}
        else if(distance>fitLimit){rank=2;value=distance}
        else if(finite(gap)){rank=1;value=-gap}
        if(rank>priority||rank===priority&&value>best){priority=rank;best=value;id=i}
      }
      const ratio=a=>area?a/area:0;
      if(reference)reference.coverage=ratio(reference.measured);
      if(travel){travel.coverage=ratio(travel.measured);travel.complete=complete?ratio(all):null}
      const result={label,area,thin:wall?thin:null,largeFit:fit?largeFit:null,
        wallCoverage:wall?ratio(wallArea):null,fitCoverage:fit?ratio(fitArea):null,reference,motion:travel};
      return Object.defineProperty(result,"focus",{value:focus(id,k)});
    }
    const rows=["−X","Center","+X"].map(row),overall=row("Overall",3);
    check(overall.area>0,"Missing exterior footprint for regional review.");
    return {rows,overall,target,minWall,fitLimit,areaUnit:"mm²",
      method:"Equal X thirds of the splint in its insertion frame. Each sample represents its share of adjacent triangles projected into XY. No patient anatomy is inferred.",
      limitations:"Overlap uses negative gaps. Near includes zero through the target. Motion uses the minimum measured gap per site across sampled poses. Coverage counts any measurement and complete counts every pose. Missing samples are unknown. Areas can miss between-sample contact and do not measure force."};
  }
  return Object.freeze({audit});
})();
if(typeof module!=="undefined")module.exports=CadSplintRegions;
