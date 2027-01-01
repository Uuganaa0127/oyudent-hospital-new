/* Shared 2D editor. Plan coordinates are metres from the top-left corner.
   Input belongs to the caller. Only a validated copy reaches onSave. */
(function(global){
'use strict';
const CHAIR_TYPES=['general','implant','ortho','pediatric','surgery','other'];
const EPS=1e-7, round=x=>Math.round(x*1000)/1000, clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const copy=obj=>JSON.parse(JSON.stringify(obj));
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=value=>String(value).toLowerCase().trim();
const inRange=(n,lo,hi)=>Number.isFinite(n)&&n>=lo-EPS&&n<=hi+EPS;
const snap=(v,grid,lo,hi)=>round(clamp(Math.round(v/grid)*grid,lo,hi));
const length=w=>round(Math.hypot(w.x1-w.x2,w.z1-w.z2));
function rect(kind,item){
 const h=kind==='lab'?1.2:2.4;
 const [width,depth]=item.angle%180?[h,1.6]:[1.6,h];
 return {x1:item.x-width/2,x2:item.x+width/2,z1:item.z-depth/2,z2:item.z+depth/2,width,depth};
}
const overlaps=(a,b)=>a.x1<b.x2-EPS&&a.x2>b.x1+EPS&&a.z1<b.z2-EPS&&a.z2>b.z1+EPS;
// Parameter clipping handles vertical, horizontal and diagonal segments. Edges
// may touch, but neither the segment nor one of its ends can enter the footprint.
function through(wall,b){
 let lo=0,hi=1;
 for(const axis of ['x','z']){
  const a=wall[axis+'1'],delta=wall[axis+'2']-a;
  const low=b[axis+'1']+EPS,high=b[axis+'2']-EPS;
  if(Math.abs(delta)<EPS){if(a<=low||a>=high)return false;continue}
  const u=(low-a)/delta,v=(high-a)/delta;
  lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
  if(lo>=hi)return false;
 }
 return true;
}
function validate(plan,doctors,devices){
 const issues=[];
 const push=(code,...targets)=>issues.push({code,targets});
 const {kind,width,depth,items,walls}=plan;
 const lab=kind==='lab';
 if(!inRange(width,4,30)||!inRange(depth,4,30))push('size');
 if(items.length>40||walls.length>60)push('count');
 const names=new Map(),assigned=new Map(),linked=new Map();
 const roster=doctors&&new Set(doctors.map(d=>String(d.id)));
 const machines=devices&&new Set(devices.map(d=>String(d.id)));
 walls.forEach((wall,i)=>{
  const ref='w'+i;
  if(![wall.x1,wall.x2].every(x=>inRange(x,0,width))||![wall.z1,wall.z2].every(z=>inRange(z,0,depth)))push('outside',ref);
  if(Math.hypot(wall.x1-wall.x2,wall.z1-wall.z2)<.5-EPS)push('short',ref);
 });
 const boxes=items.map(d=>rect(kind,d));
 items.forEach((item,i)=>{
  const ref='i'+i, name=key(item.name||''),b=boxes[i];
  if(!name||name.length>60)push('name',ref);
  if(names.has(name))push('duplicate',ref,names.get(name));
  if(name)names.set(name,ref);
  if(![0,90,180,270].includes(item.angle))push('angle',ref);
  if(!inRange(b.x1,0,width)||!inRange(b.x2,0,width)||!inRange(b.z1,0,depth)||!inRange(b.z2,0,depth))push('outside',ref);
  if(lab){
   const id=String(item.deviceId||'');
   if(!id||(machines&&!machines.has(id)))push('device',ref);
   if(linked.has(id))push('deviceDuplicate',ref,linked.get(id));
   linked.set(id,ref);
  }else{
   if(!CHAIR_TYPES.includes(item.type))push('type',ref);
   for(const id of item.doctorIds||[]){
    if(roster&&!roster.has(String(id)))push('doctor',ref);
    if(assigned.has(id))push('assigned',ref,assigned.get(id));
    assigned.set(id,ref);
   }
  }
  for(let j=0;j<i;j++)if(overlaps(b,boxes[j]))push('overlap',ref,'i'+j);
  walls.forEach((w,j)=>{if(through(w,b))push('wall',ref,'w'+j)});
 });
 return issues;
}
// Sweeping along the x and z axes finds a free position even in a narrow gap.
function firstSpot(plan){
 const boxes=plan.items.map(item=>rect(plan.kind,item));
 for(const angle of [0,90]){
  const {width,depth}=rect(plan.kind,{x:0,z:0,angle});
  const xs=new Set([0,round(plan.width-width)]),zs=new Set([0,round(plan.depth-depth)]);
  for(const b of boxes){xs.add(round(b.x2));xs.add(round(b.x1-width));zs.add(round(b.z2));zs.add(round(b.z1-depth))}
  for(let x=0;x<=plan.width-width+EPS;x+=.2)xs.add(round(x));
  for(let z=0;z<=plan.depth-depth+EPS;z+=.2)zs.add(round(z));
  const valid=(arr,limit)=>[...arr].filter(x=>inRange(x,0,limit)).sort((x,y)=>x-y);
  const cols=valid(xs,plan.width-width),rows=valid(zs,plan.depth-depth);
  for(const z of rows)for(const x of cols){
   const candidate={x:round(x+width/2),z:round(z+depth/2),angle};
   const b=rect(plan.kind,candidate);
   if(!boxes.some(a=>overlaps(a,b))&&!plan.walls.some(w=>through(w,b)))return candidate;
  }
 }
 return null;
}
function move(plan,src,dx,dz,grid,handle){
 const wall='x1' in src;
 if(!wall){
  const b=rect(plan.kind,src);
  return {...src,x:snap(src.x+dx,grid,b.width/2,plan.width-b.width/2),z:snap(src.z+dz,grid,b.depth/2,plan.depth-b.depth/2)};
 }
 const out={...src};
 for(const [axis,d,bound] of [['x',dx,plan.width],['z',dz,plan.depth]]){
  if(handle){
   out[axis+handle]=snap(src[axis+handle]+d,grid,0,bound);
  }else{
   const a=src[axis+'1'],b=src[axis+'2'];
   const delta=snap(d,grid,-Math.min(a,b),bound-Math.max(a,b));
   out[axis+'1']=round(a+delta);out[axis+'2']=round(b+delta);
  }
 }
 return out;
}
function assignDoctor(plan,index,id,enabled){
 for(const item of plan.items)item.doctorIds=(item.doctorIds||[]).filter(x=>x!==id);
 if(enabled)plan.items[index].doctorIds.push(id);
}
const icons={
 add:'M12 5v14M5 12h14',rotate:'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
 undo:'M4 11h10a6 6 0 0 1 0 12 M4 11 10 5M4 11l6 6',
 redo:'M20 11H10a6 6 0 0 0 0 12 M20 11 14 5M20 11l-6 6',
 wall:'M4 13 13 4l7 7-9 9zM7 10l7 7M10 7l7 7',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
 save:'M4 13l5 5L20 6',cursor:'M4 3 20 12 13 13 11 20z',
 grid:'M4 4h16v16H4ZM4 12h16M12 4v16'
};
const icon=id=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[id]+'"/></svg>';
let mounts=0;
function mount(host,ctx){
 const T=ctx.T||((en,mn)=>ctx.mn?mn:en),E=escape;
 const lab=ctx.layout.kind==='lab',doctors=ctx.doctors||[],devices=ctx.devices||[];
 const unit=T('m','м'),unitValue=v=>round(v)+' '+unit;
 const types={general:T('General','Ерөнхий'),implant:T('Implant','Имплант'),ortho:T('Orthodontics','Гажиг засал'),pediatric:T('Pediatric','Хүүхэд'),surgery:T('Surgery','Мэс засал'),other:T('Other','Бусад')};
 const itemName=lab?T('Machine','Төхөөрөмж'):T('Chair','Сандал'),wallName=T('Wall','Хана');
 const problems={
  size:T('Room width and depth must each be 4–30 m.','Өрөөний өргөн, гүн тус бүр 4–30 м байна.'),
  count:T('Use at most 40 placements and 60 walls.','40 хүртэл байрлал, 60 хүртэл хана оруулна уу.'),
  outside:T('Move the highlighted item inside the room.','Тодруулсан зүйлийг өрөөн дотор байрлуулна уу.'),
  short:T('Make the wall at least 0.5 m long.','Хана 0.5 м-ээс багагүй урттай байна.'),
  name:T('Enter a name of 1–60 characters.','1–60 тэмдэгттэй нэр оруулна уу.'),
  duplicate:T('Use a different name for each placement.','Байрлал бүрт ялгаатай нэр өгнө үү.'),
  angle:T('Choose a 90° rotation.','90°-ын алхмаар эргүүлнэ үү.'),
  device:T('Remove the unregistered machine from the plan.','Бүртгэлгүй төхөөрөмжийг зураглалаас хасна уу.'),
  deviceDuplicate:T('Place each machine once.','Төхөөрөмж бүрийг нэг удаа байрлуулна уу.'),
  type:T('Select a chair type.','Сандлын төрөл сонгоно уу.'),
  doctor:T('The roster changed. Reopen the editor.','Эмчийн бүртгэл өөрчлөгдсөн тул дахин нээнэ үү.'),
  assigned:T('A doctor can use one chair at a time.','Нэг эмчид нэг сандал холбоно уу.'),
  overlap:T('Separate the overlapping items.','Давхардсан зүйлсийг салгана уу.'),
  wall:T('Move the object clear of the wall.','Ханатай давхардсан байрлалыг өөрчилнө үү.')
 };
 const btn=(id,label,glyph='',cls='')=>'<button type="button" data-le="'+id+'" class="le-btn '+cls+'" title="'+E(label)+'" aria-label="'+E(label)+'">'+(glyph?icon(glyph):'')+(cls.includes('le-icon')?'':'<span>'+E(label)+'</span>')+'</button>';
 const option=(id,label,selected)=>'<option value="'+E(id)+'"'+(id===selected?' selected':'')+'>'+E(label)+'</option>';
 const num=(id,label,v)=>'<label>'+label+'<input type="number" inputmode="decimal" required step="any" data-field="'+id+'" value="'+E(v)+'" min="'+(['width','depth'].includes(id)?4:0)+'" max="30"></label>';
 const stamp='le'+(++mounts);
 const base=JSON.stringify(ctx.layout);
 let plan=copy(ctx.layout),sel=plan.items.length?'i0':plan.walls.length?'w0':'',grid=.1;
 let drag=null,origin=null,preview=null,drawing=false,dead=false,busy=false,error='',typing=null;
 const undo=[],redo=[];
 const current=()=>sel?Number(sel.slice(1)):-1;
 const wall=()=>sel.startsWith('w');
 const target=()=>wall()?plan.walls[current()]:plan.items[current()];
 const dirty=()=>!dead&&JSON.stringify(plan)!==base;
 const alive=()=>!dead&&shell.parentNode===host;
 const state=()=>({plan:copy(plan),sel});
 const remember=s=>{
  if(JSON.stringify(plan)===JSON.stringify(s.plan))return;
  undo.push(s);if(undo.length>60)undo.shift();redo.length=0;error='';
 };
 const mutate=fn=>{const before=state();fn();remember(before);refresh()};
 const confirm=msg=>global.oyudentConfirm?global.oyudentConfirm(msg,ctx.mn):Promise.resolve(global.confirm(msg));
 const shell=document.createElement('section');shell.className='le-shell';shell.dataset.layoutEditor='';
 host.dataset.layoutEditor='';host.replaceChildren(shell);
 const q=s=>shell.querySelector(s),act=id=>q('[data-le="'+id+'"]');
 const title=lab?T('Lab floor plan','Лабораторийн зураглал'):T('Clinic floor plan','Эмнэлгийн зураглал');
 shell.innerHTML='<div class="le-head"><div><h2>'+title+'</h2><small data-summary></small></div><div class="le-row">'+btn('undo',T('Undo','Буцаах'),'undo','le-icon')+btn('redo',T('Redo','Давтах'),'redo','le-icon')+btn('close',T('Cancel','Болих'))+btn('save',T('Save layout','Хадгалах'),'save','le-primary')+'</div></div>'+
  '<div class="le-grid"><section class="le-work"><div class="le-tools"><div class="le-row">'+
  (lab?'<select data-dev aria-label="'+T('Registered machines','Бүртгэлтэй төхөөрөмжүүд')+'"></select>':'')+
  btn('add',lab?T('Place machine','Байрлуулах'):T('Add chair','Сандал нэмэх'),'add','le-primary')+
  btn('wall',T('Draw wall','Хана зурах'),'wall')+'</div>'+
  '<label class="le-snap">'+icon('grid')+T('Snap','Алхам')+'<select data-snap>'+[.05,.1,.25,.5,1].map(n=>option(n,unitValue(n),grid)).join('')+'</select></label></div>'+
  '<div class="le-map"><svg class="le-svg" tabindex="0" role="group" aria-label="'+title+'" aria-describedby="'+stamp+'-tip"></svg></div>'+
  '<div class="le-foot"><span id="'+stamp+'-tip" data-tip></span><strong data-pos></strong></div></section>'+
  '<aside class="le-side"><div class="le-room"><div class="le-row"><b>'+T('Room size','Өрөөний хэмжээ')+'</b><small data-area></small></div>'+
  '<div class="le-pair">'+num('width',T('Width (m)','Өргөн (м)'),plan.width)+num('depth',T('Depth (m)','Гүн (м)'),plan.depth)+'</div></div>'+
  '<div data-inspector></div></aside></div><div class="le-feedback" role="alert"></div>';
 const svg=q('.le-svg'),inspector=q('[data-inspector]'),message=q('.le-feedback');

 function label(ref){
  const n=Number(ref.slice(1));
  return ref.startsWith('w')?wallName+' '+(n+1):plan.items[n]?.name||itemName+' '+(n+1);
 }
 function inspect(){
  const d=target(),i=current();
  const refs=[...plan.items.map((_,n)=>'i'+n),...plan.walls.map((_,n)=>'w'+n)];
  const chooser='<label>'+T('Select on plan','Зураглал дээр сонгох')+'<select data-select>'+refs.map((ref,j)=>option(ref,(j<plan.items.length?String(j+1).padStart(2,'0')+' · ':'')+label(ref),sel)).join('')+'</select></label>';
  let form='';
  if(d&&wall()){
   form='<div class="le-pair">'+num('x1',T('A · X (m)','A · X (м)'),d.x1)+num('z1',T('A · Z (m)','A · Z (м)'),d.z1)+num('x2',T('B · X (m)','B · X (м)'),d.x2)+num('z2',T('B · Z (m)','B · Z (м)'),d.z2)+'</div>'+
    '<small data-wall-length></small>';
  }else if(d){
   const machine=devices.find(m=>m.id===d.deviceId);
   form='<label>'+T('Display name','Харагдах нэр')+'<input type="text" required autocomplete="off" maxlength="60" data-field="name" value="'+E(d.name)+'"></label>'+
    (lab?'<small>'+E(machine?.name||d.deviceId)+' · '+E(machine?.type||d.type)+'</small>':
     '<label>'+T('Chair type','Сандлын төрөл')+'<select data-field="type">'+CHAIR_TYPES.map(k=>option(k,types[k],d.type)).join('')+'</select></label>')+
    '<div class="le-pair">'+num('x',T('Centre X (m)','Төв X (м)'),d.x)+num('z',T('Centre Z (m)','Төв Z (м)'),d.z)+'</div>'+
    '<div class="le-row le-rotation"><small data-size></small>'+btn('rotate',T('Rotate 90°','90° эргүүлэх'),'rotate')+'</div>';
   if(!lab){
    const assigned=d.doctorIds||[];
    const list=doctors.map((doctor,n)=>{
     const elsewhere=plan.items.find((item,m)=>m!==i&&item.doctorIds?.includes(doctor.id));
     return '<label class="le-doctor"><input type="checkbox" data-doc="'+n+'"'+(assigned.includes(doctor.id)?' checked':'')+'><span>'+E(doctor.name)+
      (elsewhere?'<small>'+T('Move from ','Шилжүүлнэ · ')+E(elsewhere.name)+'</small>':'')+'</span></label>';
    }).join('');
    form+='<fieldset><legend>'+T('Assigned dentists','Холбосон эмч нар')+' · '+assigned.length+'</legend><div class="le-doctors">'+list+'</div>'+
     (!assigned.length?'<small class="le-note">'+T('Assign a dentist to accept bookings.','Захиалга авахын тулд эмч холбоно уу.')+'</small>':'')+'</fieldset>';
   }
  }
  inspector.innerHTML=(d?chooser+form+btn('remove',T('Remove from plan','Зураглалаас хасах'),'trash','le-remove'):
    '<small>'+E(lab?T('Choose a registered machine to place it on the plan.','Бүртгэлтэй төхөөрөмж сонгож зураглал дээр байрлуулна уу.'):T('Add a chair or draw an interior wall.','Сандал нэмэх эсвэл дотор хана зурна уу.'))+'</small>')+
    (lab&&ctx.openEquipment?btn('equipment',T('Manage equipment','Төхөөрөмжийн бүртгэл')):'');
 }
 function available(){return devices.filter(m=>!plan.items.some(d=>d.deviceId===m.id))}
 function refresh(){
  typing=null;
  if(!target())sel=plan.items.length?'i0':plan.walls.length?'w0':'';
  if(lab){
   const select=q('[data-dev]'),free=available();
   select.innerHTML=free.length?free.map(d=>option(d.id,d.name,select.value)).join(''):option('',T('No unplaced machines','Байрлуулах төхөөрөмж алга'),'');
   select.disabled=!free.length;
  }
  inspect();render();
 }
 function draw(issues){
  const w=plan.width,h=plan.depth,scale=clamp(Math.max(w/12,h/9),.85,1.8);
  const pad=.65*scale,warning=new Set(issues.flatMap(p=>p.targets));
  const sw=round(.04*scale),font=round(.24*scale);
  const text=(x,y,name,size=font,cls='')=>'<text x="'+x+'" y="'+y+'" class="'+cls+'" font-size="'+size+'">'+E(name)+'</text>';
  const line=(x,z,X,Z,cls,width)=>'<line x1="'+x+'" y1="'+z+'" x2="'+X+'" y2="'+Z+'" class="'+cls+'" stroke-width="'+width+'"/>';
  const dot=(x,z,r,cls)=>'<circle cx="'+x+'" cy="'+z+'" r="'+r+'" class="'+cls+'"/>';
  const ref=(k,i)=>' data-pick="'+k+i+'" class="le-shape'+(sel===k+i?' is-selected':'')+(warning.has(k+i)?' has-issue':'')+'"';
  svg.setAttribute('viewBox',[-pad,-pad,w+pad*2,h+pad*2].join(' '));
  svg.classList.toggle('is-drawing',drawing);
  const step=grid>=.25?grid:.5;
  let markup='<defs><pattern id="'+stamp+'-sub" patternUnits="userSpaceOnUse" width="'+step+'" height="'+step+'">'+
   dot(step/2,step/2,.013*scale,'le-dot')+'</pattern><pattern id="'+stamp+'-grid" patternUnits="userSpaceOnUse" width="1" height="1">'+
   '<rect width="1" height="1" fill="url(#'+stamp+'-sub)"/><path d="M1 0H0V1" class="le-line" stroke-width="'+.018*scale+'"/></pattern></defs>'+
   '<rect width="'+w+'" height="'+h+'" class="le-floor"/><rect width="'+w+'" height="'+h+'" fill="url(#'+stamp+'-grid)"/>'+
   '<rect width="'+w+'" height="'+h+'" class="le-outer" stroke-width="'+sw*1.9+'"/>'+
   text(w/2,-pad*.45,unitValue(w))+'<g transform="translate('+(-pad*.48)+' '+h/2+') rotate(-90)">'+text(0,0,unitValue(h))+'</g>';
  for(let x=0;x<=w;x++)markup+=line(x,0,x,-.10*scale,'le-tick',sw*.55);
  for(let z=0;z<=h;z++)markup+=line(0,z,-.10*scale,z,'le-tick',sw*.55);
  const selected=target();
  if(selected&&!wall()&&!drawing){
   const b=rect(plan.kind,selected);
   const {x,z}=selected;
   for(const [a,c,xEnd,zEnd,gap] of [[0,z,b.x1,z,b.x1],[x,0,x,b.z1,b.z1],[b.x2,z,w,z,w-b.x2],[x,b.z2,x,h,h-b.z2]]){
    if(gap<.08)continue;
    markup+=line(a,c,xEnd,zEnd,'le-guide',sw*.55);
    if(gap>=scale*1.2)markup+=text((a+xEnd)/2,(c+zEnd)/2-.16*scale,unitValue(gap),font*.82,'le-gap');
   }
  }
  plan.walls.forEach((d,i)=>{
   markup+='<g'+ref('w',i)+'><title>'+E(wallName+' '+(i+1)+' · '+unitValue(length(d)))+'</title>'+
    line(d.x1,d.z1,d.x2,d.z2,'le-hit',.42*scale)+line(d.x1,d.z1,d.x2,d.z2,'le-wall',.115*scale)+'</g>';
  });
  plan.items.forEach((d,i)=>{
   const b=rect(plan.kind,d),width=1.6,height=lab?1.2:2.4;
   const name=Array.from(d.name||'');
   const left=b.width*9;
   const tag=name.length>left?name.slice(0,Math.floor(left)-1).join('')+'…':d.name;
   markup+='<g'+ref('i',i)+' transform="translate('+d.x+' '+d.z+')">'+
    '<title>'+E(d.name)+' · '+E(lab?d.type:types[d.type])+'</title>'+
    '<g transform="rotate('+d.angle+')"><rect class="le-body" x="-.8" y="'+(-height/2)+'" width="'+width+'" height="'+height+'" rx=".145" stroke-width="'+sw+'"/>'+
    (lab?'<rect x="-.60" y="-.41" width="1.2" height=".66" rx=".08" class="le-cushion"/><path d="M-.46 .39H.46" class="le-arm" stroke-width=".08"/>':
     '<rect class="le-cushion" x="-.24" y="-.99" width=".48" height=".36" rx=".12"/><path d="M-.3-.59H.3Q.46-.59.46-.43V.12L.31.84Q.31.94.18.94H-.18Q-.31.94-.31.84L-.46.12V-.43Q-.46-.59-.3-.59Z" class="le-cushion"/><path d="M-.57-.3v.47m1.14 0V-.3" class="le-arm" stroke-width=".085"/>')+
    '<path class="le-mark" d="M-.12 '+(height/2-.16)+'h.24l-.12 .10z"/></g>'+
    text(0,-.06,String(i+1).padStart(2,'0'),.34,'le-num')+text(0,b.depth/2-.17,tag,.158,'le-tag')+'</g>';
  });
  if(selected&&wall()&&!drawing){
   for(const k of [1,2]){
    const x=selected['x'+k],z=selected['z'+k];
    markup+='<g'+ref('w',current())+' data-end="'+k+'">'+dot(x,z,.20*scale,'le-handle')+text(x,z+.005,k===1?'A':'B',font*.9,'le-letter')+'</g>';
   }
  }
  if(origin){
   if(preview)markup+=line(origin.x,origin.z,preview.x,preview.z,'le-preview',sw*2);
   markup+=dot(origin.x,origin.z,.11*scale,'le-start');
  }
  svg.innerHTML=markup;
 }
 function render(){
  const item=target(),issues=validate(plan,doctors,devices);
  const first=issues[0];
  const count=plan.items.length;
  const hasChange=dirty();
  shell.dataset.dirty=hasChange?'yes':'no';
  q('[data-summary]').textContent=(lab?T('Machines','Төхөөрөмж'):T('Chairs','Сандал'))+' · '+count+'   /   '+T('Walls','Хана')+' · '+plan.walls.length+
      (hasChange?'   /   '+T('Unsaved','Хадгалаагүй'):'');
  q('[data-area]').textContent=round(plan.width*plan.depth)+' '+unit+'²';
  act('save').disabled=busy||!hasChange||!!first||drawing;
  act('add').disabled=count>=40||(lab&&!available().length);
  act('wall').disabled=plan.walls.length>=60&&!drawing;
  act('wall').setAttribute('aria-pressed',String(drawing));
  act('undo').disabled=!undo.length;act('redo').disabled=!redo.length;
  q('[data-tip]').textContent=drawing?(origin?T('Choose the other end. Esc cancels.','Хоёр дахь үзүүрийг сонгоно уу. Esc дарж цуцална.'):T('Drag a wall or tap two points. Press Enter to insert a short wall.','Чирэх эсвэл хоёр цэг сонгож хана зурна уу. Enter дарж богино хана нэмнэ.')):
   T('Drag to move or use arrow keys. X goes right and Z goes down.','Чирэх эсвэл сумтай товчоор зөөнө. X баруун тийш, Z доош хэмжинэ.');
  const wallHint=q('[data-wall-length]'),size=q('[data-size]'),position=q('[data-pos]');
  let hint='';
  if(item&&wall()&&wallHint)hint=wallHint.textContent=T('Length','Урт')+' · '+unitValue(length(item));
  if(item&&!wall()&&size){
   const b=rect(plan.kind,item);
   size.textContent=unitValue(b.width)+' × '+unitValue(b.depth)+' · '+item.angle+'°';
   hint='X '+unitValue(item.x)+'  /  Z '+unitValue(item.z);
  }
  position.textContent=origin&&preview?unitValue(Math.hypot(preview.x-origin.x,preview.z-origin.z)):hint;
  message.textContent=error||(first?problems[first.code]+(first.targets.length?'  '+first.targets.map(label).join(' · '):''):'');
  const tip=q('[data-select]')?.selectedOptions?.[0];
  if(tip&&item&&!wall())tip.textContent=String(current()+1).padStart(2,'0')+' · '+item.name;
  shell.querySelectorAll('input[data-field]').forEach(input=>{
   const k=input.dataset.field;
   const value=['width','depth'].includes(k)?plan[k]:item?.[k];
   if(document.activeElement!==input&&value!==undefined)input.value=value;
  });
  draw(issues);
 }

 function stopDrawing(){drawing=false;origin=preview=null}
 function select(ref){stopDrawing();sel=ref;error='';refresh()}
 function fail(text){error=text;render()}
 function newId(prefix){
  let id;
  do{id=prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)}while([...plan.items,...plan.walls].some(r=>r.id===id));
  return id;
 }
 function add(){
  stopDrawing();
  const machine=lab&&available().find(d=>d.id===q('[data-dev]').value);
  if(lab&&!machine)return;
  const position=firstSpot(plan);
  if(!position)return fail(T('No open space. Move a wall or enlarge the room.','Сул зай алга. Хана зөөх эсвэл өрөөг томруулна уу.'));
  let n=plan.items.length+1;
  while(plan.items.some(d=>key(d.name)===key(itemName+' '+n)))n++;
  mutate(()=>{
   sel='i'+plan.items.length;
   plan.items.push({id:newId(lab?'machine':'chair'),name:(machine?.name||itemName+' '+n).slice(0,60),
     type:machine?.type||'general',deviceId:machine?.id||'',doctorIds:[],...position});
  });
  const input=q('[data-field=name]');input?.focus({preventScroll:true});input?.select();
 }
 function addWall(a,b){
  const d={x1:a.x,z1:a.z,x2:b.x,z2:b.z};
  if(length(d)<.5)return fail(problems.short);
  stopDrawing();
  mutate(()=>{sel='w'+plan.walls.length;plan.walls.push({...d,id:newId('wall')})});
 }
 function restore(from,to){
  if(!from.length)return;
  stopDrawing();to.push(state());
  ({sel,plan}=from.pop());error='';refresh();
 }
 async function run(action){
  if(busy||drag||!alive())return;
  const d=target(),i=current();
  if(action==='undo')return restore(undo,redo);
  if(action==='redo')return restore(redo,undo);
  if(action==='add')return add();
  if(action==='rotate'&&d&&!wall()){
   stopDrawing();mutate(()=>{
    d.angle=(d.angle+90)%360;
    const b=rect(plan.kind,d);
    d.x=clamp(d.x,b.width/2,plan.width-b.width/2);
    d.z=clamp(d.z,b.depth/2,plan.depth-b.depth/2);
   });
   return act('rotate')?.focus({preventScroll:true});
  }
  if(action==='wall'){
   if(drawing)stopDrawing();else drawing=true;
   error='';render();svg.focus({preventScroll:true});return;
  }
  busy=true;shell.inert=true;
  try{
   if(action==='save'){
    if(!dirty()||drawing||validate(plan,doctors,devices).length)return;
    if(!await confirm(T('Save this floor plan for the branch?','Салбарын зураглалыг хадгалах уу?'))||!alive())return;
    const payload={kind:plan.kind,width:plan.width,depth:plan.depth,
     walls:plan.walls.map(({id,x1,z1,x2,z2})=>({id,x1,z1,x2,z2})),
     items:plan.items.map(({id,x,z,name,angle,type,doctorIds,deviceId})=>({
      id,x,z,name:name.trim(),angle,type:lab?devices.find(m=>m.id===deviceId)?.type:type,
      doctorIds:lab?[]:[...doctorIds],deviceId:lab?deviceId:''
     }))};
    await ctx.onSave(payload);
   }
   if(action==='remove'&&d){
    const info=wall()?T('Remove this wall?','Энэ ханыг хасах уу?'):
     lab?T('Remove this placement? The registered machine stays in Equipment.','Зураглалаас хасах уу? Төхөөрөмжийн бүртгэл хэвээр үлдэнэ.'):
         T('Remove this chair and its dentist assignments from the plan?','Сандал болон холбоотой эмч нарын байрлалыг зураглалаас хасах уу?');
    if(await confirm(info+'  '+label(sel))&&alive()){
     stopDrawing();mutate(()=>{(wall()?plan.walls:plan.items).splice(i,1);sel=''});
    }
   }
   if(action==='close'||action==='equipment'){
    if(dirty()&&!await confirm(T('Discard unsaved layout changes?','Хадгалаагүй өөрчлөлтийг цуцлах уу?')))return;
    if(alive())await (action==='equipment'?ctx.openEquipment():ctx.onClose());
   }
  }catch(e){
   if(alive())error=e?.message||T('Could not save. Your changes are still here.','Хадгалсангүй. Таны өөрчлөлт хадгалагдаагүй байна.');
  }finally{
   busy=false;shell.inert=false;if(alive())render();
  }
 }
 shell.onclick=e=>{const b=e.target.closest('[data-le]');if(b&&!b.disabled)run(b.dataset.le)};
 shell.oninput=e=>{
  if(busy||drag)return;
  const input=e.target,k=input.dataset.field;
  if(!k)return;
  const value=input.type==='number'?input.valueAsNumber:input.value;
  const size=['width','depth'].includes(k);
  if(input.type==='number'&&(!Number.isFinite(value)||!inRange(value,size?4:0,30))){
   input.setAttribute('aria-invalid','true');
   fail(size?problems.size:T('Use coordinates from 0 to 30 m.','0–30 м-ийн хооронд утга оруулна уу.'));
   act('save').disabled=true;return;
  }
  input.removeAttribute('aria-invalid');
  if(typing!==input){
   typing=input;undo.push(state());if(undo.length>60)undo.shift();redo.length=0;
  }
  (size?plan:target())[k]=value;
  stopDrawing();error='';render();
 };
 shell.onfocusout=e=>{
  if(!e.target.matches('input[data-field]'))return;
  typing=null;
  const k=e.target.dataset.field;
  const model=['width','depth'].includes(k)?plan:target();
  if(model&&k in model)e.target.value=model[k];
  if(e.target.getAttribute('aria-invalid')==='true'){
   e.target.removeAttribute('aria-invalid');error='';render();
  }
 };
 shell.onchange=async e=>{
  if(busy||drag)return;
  const input=e.target;
  if(input.hasAttribute('data-select'))return select(input.value);
  if(input.hasAttribute('data-snap')){grid=+input.value;return render()}
  if(input.dataset.doc===undefined)return;
  const doctor=doctors[+input.dataset.doc],i=current(),checked=input.checked;
  const previous=plan.items.find((d,n)=>n!==i&&d.doctorIds?.includes(doctor.id));
  if(checked&&previous){
   input.checked=false;
   if(!await confirm(T('Move this dentist to the selected chair?','Энэ эмчийг сонгосон сандалд шилжүүлэх үү?')+
    '  '+doctor.name+' · '+previous.name+' → '+target().name)||!alive()||wall()||current()!==i)return;
  }
  stopDrawing();mutate(()=>assignDoctor(plan,i,doctor.id,checked));
 };
 function point(e){
  const m=svg.getScreenCTM();
  if(!m)return null;
  const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
  const pos=p.matrixTransform(m.inverse());return {x:pos.x,z:pos.y};
 }
 function endPoint(p,lock){
  const out={x:snap(p.x,grid,0,plan.width),z:snap(p.z,grid,0,plan.depth)};
  if(lock&&origin){
   if(Math.abs(p.x-origin.x)<Math.abs(p.z-origin.z))out.x=origin.x;
   else out.z=origin.z;
  }
  return out;
 }
 svg.onpointerdown=e=>{
  if(busy||drag||e.button!==0||!e.isPrimary)return;
  const p=point(e);
  if(!p)return;
  const hit=e.target.closest('[data-pick]');
  if(!drawing&&!hit)return;
  e.preventDefault();svg.focus({preventScroll:true});svg.setPointerCapture(e.pointerId);
  const hadStart=!!origin;
  if(drawing){
   if(!origin)origin=endPoint(p,false);
   preview=endPoint(p,e.shiftKey);
  }else{
   sel=hit.dataset.pick;inspect();
  }
  drag={pointer:e.pointerId,a:p,cx:e.clientX,cy:e.clientY,hadStart,before:state(),src:target()&&copy(target()),handle:hit?.dataset.end};
  error='';render();
 };
 function updateDrag(e){
  if(!drag||drag.pointer!==e.pointerId)return;
  const p=point(e);if(!p)return;
  if(Math.hypot(e.clientX-drag.cx,e.clientY-drag.cy)>=3)drag.moved=true;
  if(drawing)preview=endPoint(p,e.shiftKey);
  else if(drag.moved){
   (wall()?plan.walls:plan.items)[current()]=move(plan,drag.src,p.x-drag.a.x,p.z-drag.a.z,grid,drag.handle);
  }
 }
 svg.onpointermove=e=>{
  if(!drag&&drawing&&origin){
   const p=point(e);if(p){preview=endPoint(p,e.shiftKey);draw(validate(plan,doctors,devices))}return;
  }
  if(!drag||drag.pointer!==e.pointerId)return;
  updateDrag(e);render();
 };
 svg.onpointerup=e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  updateDrag(e);
  const done=drag;drag=null;
  if(drawing){
   if(done.hadStart||done.moved)addWall(origin,preview);
  }else remember(done.before);
  render();
 };
 function cancelDrag(){
  if(drag){plan=drag.before.plan;drag=null}
  stopDrawing();error='';render();
 }
 svg.onlostpointercapture=svg.onpointercancel=e=>{if(drag?.pointer===e.pointerId)cancelDrag()};
 shell.onkeydown=e=>{
  if(busy||e.target.matches('input,select,textarea'))return;
  if(e.key==='Escape'&&(drawing||drag)){e.preventDefault();cancelDrag();return}
  if(drag)return;
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
   e.preventDefault();run(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo');return;
  }
  if(e.target!==svg)return;
  if(drawing){
   if(e.key==='Enter'){
    e.preventDefault();const a=origin||{x:0,z:round(plan.depth/2)};
    addWall(a,{x:round(a.x+(a.x+2<=plan.width?2:-2)),z:a.z});
   }
   return;
  }
  const d=target();
  if(!d)return;
  if(e.key==='Delete'){e.preventDefault();run('remove');return}
  if(e.key.toLowerCase()==='r'&&!wall()&&!e.ctrlKey&&!e.metaKey){e.preventDefault();run('rotate');return}
  const vector={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!vector)return;
  e.preventDefault();
  const amount=grid*(e.shiftKey?5:1);
  mutate(()=>{(wall()?plan.walls:plan.items)[current()]=move(plan,d,vector[0]*amount,vector[1]*amount,grid)});
 };
 function dispose(){
  dead=true;drag=typing=null;
  if(shell.parentNode===host){delete host.dataset.layoutEditor;shell.remove()}
 }
 refresh();
 return {dirty,dispose};
}
const api={mount};
if(typeof module==='object'&&module.exports)module.exports={...api,validate,rect,through,firstSpot,move,assignDoctor};
else global.OyudentLayoutEditor=api;
})(typeof window!=='undefined'?window:globalThis);
