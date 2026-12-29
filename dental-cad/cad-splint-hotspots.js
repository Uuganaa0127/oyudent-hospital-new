"use strict";
// Navigation only. These patches summarize sampled outer vertices, not
// between-vertex contacts, an editable reduction field, or a clearance check.
const CadSplintHotspots=(()=>{
  const epsilon=1e-5,owners=new WeakMap(),snapshots=new WeakMap();
  const array=a=>Array.isArray(a)||ArrayBuffer.isView(a)&&Number.isInteger(a.length);
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  const recheck="Recheck the current splint before locating areas.";
  const invalid="Invalid paired splint surface. Rebuild before inspecting areas.";
  // Edits normally replace the mesh. Share exact snapshots between maps to
  // catch accidental in-place edits too, including a change in connectivity.
  function snapshot(buffer){
    if(!snapshots.has(buffer))snapshots.set(buffer,buffer.slice());
    return snapshots.get(buffer);
  }
  function empty(kind,threshold,error){
    return {kind,threshold,available:false,error,total:0,patches:[],area:0,measured:0,
      unmeasured:0,partial:0,coverage:0,belowArea:0,count:0,min:null};
  }

  // The interleaved vertex indices are 2*i for the fitting surface and
  // 2*i+1 for the actual top surface. The mask and edge arrays are per pair.
  function find(p,map,options={}){
    const kind=options?.kind??map?.mode??"wall";
    const threshold=kind==="wall"?p?.checks?.minWall:p?.checks?.target;
    try{
      const limit=options?.limit??6;
      check((kind==="gap"||kind==="wall")&&Number.isFinite(threshold)&&
        (kind==="gap"?threshold>=0&&threshold<=2:threshold>=.1&&threshold<=5),
        "Check the wall or gap threshold.");
      check(Number.isSafeInteger(limit)&&limit>=0,"Choose a non-negative patch count.");
      const r=p?.result,mesh=r?.mesh,v=mesh?.vertices,t=mesh?.triangles;
      const edge=r?.edge,mask=r?.mask,n=edge?.length;
      check(r?.kind==="splint"&&array(edge)&&n>=3&&n<=40000&&array(v)&&v.length===6*n&&
        array(t)&&t.length>=3&&t.length%3===0&&t.length<=12*n,invalid);
      check(mask==null||array(mask)&&mask.length===n,"Invalid protection mask. Recheck the current splint.");
      const values=map?.values,complete=map?.completeMask;
      const priorV=snapshots.get(v),priorT=snapshots.get(t);
      check((!priorV||priorV.length===v.length)&&(!priorT||priorT.length===t.length),recheck);
      if(map!=null){
        check(array(values)&&values.length===2*n&&(!map.mode||map.mode===kind)&&
          (map.source===undefined||map.source===mesh)&&
          (complete==null||array(complete)&&complete.length===2*n),recheck);
        // Some original wall/bite maps have no source field. Even in that
        // case a values buffer already associated with another shell is stale.
        const owner=owners.get(values);
        check(!owner||(owner.mesh===mesh&&owner.v===v&&owner.t===t&&owner.kind===kind&&
          (kind==="wall"||owner.opposing===p.opposing&&owner.opening===p.checks.opening)),recheck);
      }
      const weights=new Float64Array(n),parent=new Int32Array(n).fill(-1),rank=new Uint8Array(n);
      for(let i=0;i<n;i++){
        const k=i*6,j=2*i+1;
        if(priorV)for(let h=k;h<k+6;h++)check(priorV[h]===v[h],recheck);
        check(v[k]===v[k+3]&&v[k+1]===v[k+4]&&v[k+5]>v[k+2]&&
          [v[k],v[k+1],v[k+2],v[k+5]].every(h=>Number.isFinite(h)&&Math.abs(h)<=1e5)&&
          (edge[i]===0||edge[i]===1)&&(mask==null||mask[i]===0||mask[i]===1),invalid);
        check(complete==null||complete[j]===0||complete[j]===1,recheck);
        if(Number.isFinite(values?.[j])&&values[j]<threshold-epsilon)parent[i]=i;
      }
      function root(i){
        while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
        return i;
      }
      function link(a,b){
        if(parent[a]===-1||parent[b]===-1)return;
        a=root(a);b=root(b);
        if(a===b)return;
        if(rank[a]<rank[b])[a,b]=[b,a];
        parent[b]=a;
        if(rank[a]===rank[b])rank[a]++;
      }
      // Only actual top triangles define adjacency. A side face, an
      // unmeasured corner or spatial proximity alone cannot bridge patches.
      const seen=new Set();
      for(let k=0;k<t.length;k+=3){
        for(let j=k;j<k+3;j++){
          check(!priorT||priorT[j]===t[j],recheck);
          check(Number.isInteger(t[j])&&t[j]>=0&&t[j]<2*n,invalid);
        }
        if(!(t[k]&t[k+1]&t[k+2]&1))continue;
        const a=t[k]>>1,b=t[k+1]>>1,c=t[k+2]>>1;
        const lo=Math.min(a,b,c),hi=Math.max(a,b,c),mid=a+b+c-lo-hi;
        const key=(lo*n+mid)*n+hi; // n <= 40000, exactly representable
        check(!seen.has(key),invalid);
        seen.add(key);
        const x=6*a+3,y=6*b+3,z=6*c+3;
        // A vertex owns one third of each adjacent projected triangle.
        const w=Math.abs((v[y]-v[x])*(v[z+1]-v[x+1])-(v[z]-v[x])*(v[y+1]-v[x+1]))/6;
        check(w>0,invalid);
        weights[a]+=w;weights[b]+=w;weights[c]+=w;
        link(a,b);link(b,c);link(c,a);
      }
      const out=empty(kind,threshold,null),groups=new Map();
      for(let i=0;i<n;i++){
        const w=weights[i],j=2*i+1,value=values?.[j];
        check(w>0,invalid);
        out.area+=w;
        if(!Number.isFinite(value)){out.unmeasured+=w;continue}
        out.measured+=w;
        if(complete&&!complete[j])out.partial+=w;
        if(out.min===null||value<out.min)out.min=value;
        if(parent[i]===-1)continue;
        out.count++;out.belowArea+=w;
        const id=root(i);
        let patch=groups.get(id);
        if(!patch){
          patch={count:0,min:Infinity,area:0,locked:0,rim:0,fixed:0,editable:0};
          // Coordinates and mesh indices are for the current session only.
          Object.defineProperties(patch,{indices:{value:[]},witness:{value:[]},
            witnessIndex:{value:-1,writable:true}});
          groups.set(id,patch);
        }
        patch.count++;patch.area+=w;
        patch.indices.push(j);
        if(edge[i])patch.rim++;
        if(mask?.[i])patch.locked++;
        const fixed=!!(edge[i]||mask?.[i]);
        if(fixed)patch.fixed++;else patch.editable++;
        if(value<patch.min){
          patch.min=value;
          patch.shortfall=threshold-value;
          patch.severity=patch.shortfall;
          patch.witnessIndex=j;
          patch.witnessFixed=fixed;
          patch.witness.splice(0,3,v[j*3],v[j*3+1],v[j*3+2]);
        }
      }
      if(values){
        snapshot(v);snapshot(t);
        owners.set(values,{mesh,v,t,kind,opposing:kind==="gap"?p.opposing:null,opening:p.checks.opening});
      }
      out.total=groups.size;
      // Most deficient point first. For equal deficits prefer a larger
      // footprint, then the smallest outer vertex index for stable navigation.
      out.patches=Array.from(groups.values()).sort((a,b)=>
        b.severity-a.severity||b.area-a.area||a.witnessIndex-b.witnessIndex
      ).slice(0,Math.min(32,limit));
      out.coverage=out.measured/out.area;
      out.available=out.measured>0;
      if(!out.available)out.error=kind==="gap"?"No measured opposing gaps.":"No measured wall samples.";
      return out;
    }catch(error){
      return empty(kind,Number.isFinite(threshold)?threshold:null,error.message||recheck);
    }
  }
  return Object.freeze({find});
})();
if(typeof module!=="undefined")module.exports=CadSplintHotspots;
