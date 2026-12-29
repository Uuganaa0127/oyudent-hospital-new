"use strict";

// Anatomy layers use contiguous vertex ranges and global triangle indices.
// Section.start is an offset into the index array, not a triangle number.
const LayerGeometry=(()=>{
  function bounds({sections,vertices}){
    return sections.map((section,i)=>{
      const start=3*section.vertex;
      const end=3*(sections[i+1]?.vertex ?? vertices.length/3);
      if(end<=start)throw new RangeError("An anatomy layer has no vertices.");
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      const center=[0,0,0];
      for(let j=start;j<end;j+=3){
        for(let axis=0;axis<3;axis++){
          const value=vertices[j+axis];
          min[axis]=Math.min(min[axis],value);
          max[axis]=Math.max(max[axis],value);
          center[axis]+=value;
        }
      }
      const count=(end-start)/3;
      for(let axis=0;axis<3;axis++)center[axis]/=count;
      // The centroid may be inside a cavity or between disconnected pieces.
      // Anchor the label to an actual sampled point on the layer instead.
      let best=Infinity,nearest=start;
      for(let j=start;j<end;j+=3){
        const d=(vertices[j]-center[0])**2+(vertices[j+1]-center[1])**2+(vertices[j+2]-center[2])**2;
        if(d<best){best=d;nearest=j;}
      }
      return {min,max,anchor:[vertices[nearest],vertices[nearest+1],vertices[nearest+2]]};
    });
  }

  function hitTest({sections,vertices,triangles},project,px,py,cut=-Infinity){
    const solid=[],faint=[];
    let capacity=0;
    for(let i=0;i<sections.length;i++){
      const {visible=true,alpha=1,vertex}=sections[i];
      if(!visible || !(alpha>0))continue;
      const end=sections[i+1]?.vertex ?? vertices.length/3;
      capacity=Math.max(capacity,end-vertex);
      (alpha<.35?faint:solid).push(i);
    }
    // Project each vertex once per pick, leaving the renderer's cache intact.
    const screen=new Float64Array(3*capacity);
    for(const group of [solid,faint]){
      let hit=null,depth=Infinity;
      for(const i of group){
        const section=sections[i],next=sections[i+1];
        const base=3*section.vertex,end=3*(next?.vertex ?? vertices.length/3);
        for(let j=base;j<end;j+=3){
          const point=project([vertices[j],vertices[j+1],vertices[j+2]]);
          screen[j-base]=point[0];
          screen[j-base+1]=point[1];
          screen[j-base+2]=point[2];
        }
        const stop=next?.start ?? triangles.length;
        for(let j=section.start;j<stop;j+=3){
          const a=3*triangles[j]-base,b=3*triangles[j+1]-base,c=3*triangles[j+2]-base;
          const ax=screen[a],bx=screen[b],cx=screen[c];
          if(px<Math.min(ax,bx,cx) || px>Math.max(ax,bx,cx))continue;
          const ay=screen[a+1],by=screen[b+1],cy=screen[c+1];
          if(py<Math.min(ay,by,cy) || py>Math.max(ay,by,cy))continue;
          const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
          if(Math.abs(det)<1e-7)continue;
          const u=((px-ax)*(cy-ay)-(py-ay)*(cx-ax))/det;
          const v=((bx-ax)*(py-ay)-(by-ay)*(px-ax))/det;
          if(u<0 || v<0 || u+v>1)continue;
          const az=screen[a+2];
          const z=az+u*(screen[b+2]-az)+v*(screen[c+2]-az);
          if(z>=cut && z<depth){
            depth=z;
            const point=[0,1,2].map(k=>vertices[base+a+k]*(1-u-v)+vertices[base+b+k]*u+vertices[base+c+k]*v);
            hit={index:i,point};
          }
        }
      }
      // Let the user select a structure behind translucent context layers.
      if(hit)return hit;
    }
    return null;
  }
  function pick(...args){return hitTest(...args)?.index??-1;}
  return {bounds,pick,hitTest};
})();
if(typeof module!=="undefined")module.exports=LayerGeometry;
