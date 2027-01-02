(() => {
'use strict';
const M=window.OyudentClinic;
const limit=128*1024*1024;
const types={upper:['stl','ply','obj'],lower:['stl','ply','obj'],cbct:['zip','dicom','dcm'],photo:['jpg','jpeg','png','webp'],document:['pdf']};
const ext=f=>f.name.split('.').pop().toLowerCase();
const mime=f=>({jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png'})[ext(f)];
const designs=['cad','splint','nightguard'];
const list=mn=>[
 ['cad','Oyudent CAD','cad',mn?'Бүрээс, гүүр, өнгөлгөө загварчлах':'Design crowns, bridges and veneers'],
 ['splint','Auto Splint','arch',mn?'Хавтгай гадаргуутай чигийн ноорог':'Trace a border and build a flat-plane draft'],
 ['nightguard',mn?'Шөнийн капп':'Night Guard','nightguard',mn?'Гадаргууг дагасан каппын ноорог':'Shape a contoured guard and check the fit'],
 ['alignment',mn?'Хоршилтын хавтгай':'Rim alignment','rim',mn?'Зураг, нумын хэмжилт, хоёр нумын зай':'Photo alignment, arch measurements and splint clearance'],
 ['smile',mn?'Инээмсэглэл AI':'Smile AI','smile',mn?'Нүүрний цэг ба инээмсэглэл':'Facial landmarks & smile cant'],
 ['ortho','Oyudent Ortho','tooth',mn?'CBCT ба скан':'3D anatomy, CBCT & scans'],
 ['jaw',mn?'Эрүүний хөдөлгөөн':'Jaw Studio','camera',mn?'Хөдөлгөөн ба дүрслэл':'Motion, scans & visualization']
];
const measurements=mn=>[
 ['rim',mn?'Зураг дээрх хавтгай':'Photo alignment','rim',
  mn?'Зурган дээр Кампер, хүүхэн хараа эсвэл Фоксын шугамтай харьцуулж налалтыг шалгана.':'Compare the rim angle with facial reference lines on a front or profile photo.',
  mn?'Нэг зураг сонгоно':'One selected photo'],
 ['arch',mn?'Нумын хэмжилт':'Arch measurements','arch',
  mn?'Нэг нумын хоёр цэгийн хоорондох зайг мм-ээр хэмжиж, огтлолыг харна.':'Pick two points on a scan to measure a distance in mm or inspect a cross-section.',
  mn?'Дээд эсвэл доод нумын STL':'One upper or lower STL'],
 ['gap',mn?'Чигийн зай':'Splint clearance','studios',
  mn?'Хоёр нумын хоорондох зайг сонгосон чиглэлд өнгөөр харуулна. Чигийн зузааныг хэмжихгүй.':'Map the gap between two arches along a chosen direction. This measures space between scans, not guard thickness.',
  mn?'Нэг хоршилд тааруулсан хоёр STL':'Upper and lower STLs in the same recorded bite']
];
function alignmentMenu(ctx,group,name){
 const {mn,T,E,icon}=ctx,photo=+document.getElementById('photo')?.value;
 const choices=measurements(mn).map(([id,label,art,description,needs],i)=>{
  const available=!group||selectFiles(id,group,photo).length>=(id==='gap'?2:1);
  return '<button type="button" class="studio" data-measure="'+id+'"'+(available?'':' disabled')+'>'+
   '<span class="tile tone'+i+'">'+icon(art)+'</span><span><strong>'+E(label)+'</strong><small>'+E(description)+'</small>'+
   '<small class="measure-source">'+E(available?needs:T('Required · ','Шаардлагатай · ')+needs)+'</small></span>'+icon('arrow')+'</button>';
 }).join('');
 const dialog=ctx.modal(T('Rim alignment','Хоршилтын хавтгай'),'<div class="measure-choices">'+choices+'</div>');
 dialog.classList.add('measure-picker');
 for(const button of dialog.querySelectorAll('[data-measure]'))button.onclick=async()=>{
  if(button.disabled||!dialog.open||!ctx.active())return;
  dialog.close();
  try{await open(ctx,button.dataset.measure,group,name)}catch(e){ctx.error(e)}
 };
}
function local(mode,key,value){
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('oyudent-case-files',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('attachments');
  r.onerror=()=>reject(r.error);
  r.onsuccess=()=>{
   const db=r.result;
   try{
    const tx=db.transaction('attachments',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('attachments');
    const req=mode==='put'?store.add(value,key):store[mode](key);
    tx.oncomplete=()=>{db.close();resolve(req.result)};
    tx.onabort=()=>{db.close();reject(tx.error||Error('File storage failed.'))};
   }catch(e){db.close();reject(e)}
  };
 });
}
async function get(ctx,f){
 const data=ctx.remote?await ctx.api('blob/'+f.blob):await local('get',f.blob);
 const bytes=new Uint8Array(data);
 if(bytes.length!==f.size)throw Error('Missing file. Check the source workstation.');
 return bytes;
}
async function attach(ctx,file,kind,name,done){
 const {T,patient:p}=ctx;
 if(!ctx.active())throw Error('Chart changed. Reopen the case.');
 name=name.trim();
 if(!name||name.length>80||!file?.name?.includes('.')||!types[kind]?.includes(ext(file))||file.size<1||file.size>limit)throw Error(T('Check case name, file type and size (128 MB limit).','Кейс нэр, файлын төрөл, хэмжээг (128 МБ) шалгана уу.'));
 const rows=ctx.rows('files'),group=rows.filter(f=>f.patient===p.id&&f.case===name);
 if(group.reduce((a,b)=>a+b.size,file.size)>2*limit)throw Error('Maximum case size is 256 MB.');
 if(group.some(f=>f.kind===kind&&(['upper','lower'].includes(kind)||kind==='cbct'&&(ext(f)==='zip'||ext(file)==='zip'))))throw Error(T('Scan already present. Use a new case name.','Скан бүртгэсэн байна. Шинэ кейс нээнэ үү.'));
 const data=new Uint8Array(await file.arrayBuffer());
 if(!ctx.active())throw Error('Chart changed. Reopen the case.');
 let key;
 if(ctx.remote)key=(await ctx.api('blob','POST',data)).key;
 else {key=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');await local('put',key,data)}
 try{
  if(!ctx.active())throw Error('Chart changed. Reopen the case.');
  await ctx.commit('files',[{id:M.next(rows),patient:p.id,author:ctx.actor,case:name,name:file.name,kind,blob:key,date:new Date().toISOString(),size:file.size}]);
 }catch(e){
  if(ctx.remote)await ctx.api('blob/'+key,'DELETE').catch(()=>{});
  else await local('delete',key).catch(()=>{});
  throw e;
 }
 if(ctx.active())done(name);
}
function preview(ctx,file,accept){
 if(!ctx.active())return;
 const {T,E}=ctx,url=URL.createObjectURL(file);
 const dlg=ctx.modal(ctx.patient.name+' · '+M.chart(ctx.patient.id),'<img class="photo" alt="Photo" src="'+url+'"><p>'+E(file.name)+'</p>',accept?T('Confirm & attach','Шалгаж хадгалах'):null,accept);
 dlg.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
 dlg.querySelector('img').onerror=()=>{dlg.querySelector('.warn').textContent='Invalid photo.';const ok=dlg.querySelector('[type=submit]');if(ok)ok.disabled=true};
}
async function phone(ctx,name,done){
 const {api,E,T}=ctx;
 const d=ctx.modal(T('Receive a phone photo','Утаснаас зураг авах'),'<b>'+E(ctx.patient.name)+' · '+E(name)+'</b><div class="pairing"></div>');
 const slot=d.querySelector('.pairing');let info,timer,received=false;
 const cancel=()=>{clearTimeout(timer);if(info&&!received)api('phone/'+info.code,'DELETE').catch(()=>{})};
 d.addEventListener('close',cancel);
 try{
  info=await api('phone/start','POST');
  if(!d.open||!ctx.active())return cancel();
  slot.innerHTML='<p>'+T('Connect to the clinic Wi-Fi. Verify the server certificate. Open the address, then enter the separate code.','Эмнэлгийн Wi-Fi-д холбогдож гэрчилгээг шалгана уу. Хаягийг нээгээд код оруулна уу.')+'</p><div id="qr"></div><strong>'+E(info.url)+'</strong><h1>'+E(info.code)+'</h1><small>'+info.expires+' '+T('seconds · one photo','секунд · нэг зураг')+'</small>';
  if(window.oyudentQR)window.oyudentQR(info.url,d.querySelector('#qr'));
  async function check(){
   try{
    if(!d.isConnected||!d.open||!ctx.active())return cancel();
    const r=await api('phone/'+info.code);if(!d.open||!ctx.active())return;
    if(r.status==='waiting'){timer=setTimeout(check,1500);return}
    const file=new File([Uint8Array.from(atob(r.image),x=>x.charCodeAt(0))],'phone-'+Date.now()+'.jpg',{type:'image/jpeg'});
    received=true;d.close();preview(ctx,file,()=>attach(ctx,file,'photo',name,done));
   }catch(e){slot.textContent=e.message}
  }
  timer=setTimeout(check,1200);
 }catch(e){slot.textContent=e.message}
}
function selectFiles(id,files,photo){
 if(['rim','smile'].includes(id))return files.filter(f=>f.kind==='photo'&&f.id===photo);
 if(id==='ortho')return files.filter(f=>f.kind==='cbct'||['upper','lower'].includes(f.kind)&&ext(f)==='stl');
 if(['gap','arch'].includes(id))return files.filter(f=>['upper','lower'].includes(f.kind)&&ext(f)==='stl').sort((a,b)=>Number(a.kind==='lower')-Number(b.kind==='lower'));
 if(designs.includes(id))return files.filter(f=>['upper','lower'].includes(f.kind)&&types[f.kind].includes(ext(f)))
  .sort((a,b)=>Number(a.kind==='lower')-Number(b.kind==='lower'));
 return [];
}
async function open(ctx,id,group,name){
 const {mn,T,E}=ctx,linked=!!group;
 if(id==='alignment')return alignmentMenu(ctx,group,name);
 const selected=[...list(mn),...measurements(mn)].find(x=>x[0]===id);if(!selected)return;
 const title=selected[1],isRim=['rim','smile'].includes(id),isArch=['arch','gap'].includes(id);
 const files=linked?selectFiles(id,group,+document.getElementById('photo')?.value):[];
 if(linked&&!files.length)throw Error(id==='jaw'?T('Open Jaw Studio from Dental studios and import your scan there.','Студи хэсэгт Эрүүний хөдөлгөөн нээнэ үү.'):isRim?T('Choose a photo first.','Эхлээд зураг сонгоно уу.'):T('Attach a compatible scan in this case first.','Тохирох скан нэмж оруулна уу.'));
 if(isRim&&files[0]?.size>16777216)throw Error('Use an image under 16 MB.');
 if(linked&&id==='gap'&&files.length!==2)throw Error('Select a case containing both STL arches.');
 const view=isArch?'arch':id==='smile'?'smile':document.getElementById('rimView')?.value||'front';
 const review=linked&&(isRim||isArch)?window.OyudentStudies.channel(ctx,files,name,view):null;
 const source=isRim?'jaw/rim.html'+(id==='smile'?(mn?'#smile-mn':'#smile'):mn?'#mn':''):
 isArch?'jaw/precision.html'+(id==='gap'?(mn?'#splint-mn':'#splint'):mn?'#mn':''):
 id==='jaw'?'jaw/index.html':(designs.includes(id)?'assets/assets/studios/splint.html?mode='+id:'assets/assets/studios/ortho.html')+(linked?'#case':'');
 const dlg=document.createElement('dialog');dlg.className='embed';dlg.setAttribute('aria-label',title);
 dlg.innerHTML='<div class="hrow"><b>'+E(title)+'</b><small>'+E(linked?M.chart(ctx.patient.id)+' · '+ctx.patient.name+' / '+name+' · '+files.map(f=>f.name).join(', '):T('Practice workspace · no patient linked','Туршилт · үйлчлүүлэгч сонгоогүй'))+'</small><button class="hbtn mini">'+T('Back to clinic','Эмнэлэг рүү буцах')+'</button></div><div class="loading">'+T('Opening…','Нээж байна…')+'</div>';
 document.body.append(dlg);dlg.showModal();
 dlg.onclose=()=>dlg.remove();
 const frame=document.createElement('iframe');frame.title=title;frame.referrerPolicy='no-referrer';
 let ready=false,sent=false;const kind=isRim?'rim':isArch?'precision':null;
 async function close(){
  if(kind&&ready&&frame.isConnected){frame.contentWindow.postMessage({type:'oyudent-request-close-'+kind},location.origin);return}
  if(!frame.isConnected||await window.oyudentConfirm(T('Close the studio? Export any unsaved work first.','Студи хаах уу? Хадгалаагүй ажлаа экспортлоорой.'),mn))dlg.close();
 }
 dlg.querySelector('button').onclick=close;
 dlg.oncancel=e=>{e.preventDefault();close()};
 try{
  const payload=[];
  for(const f of files)payload.push({name:f.name,kind:f.kind,ext:ext(f),bytes:await get(ctx,f)});
  if(!dlg.isConnected||!dlg.open||!ctx.active()){dlg.remove();return}
  function send(){
   if(!linked||sent||!dlg.open||!ctx.active())return;sent=true;
   const msg=isRim?{type:'oyudent-rim-photo',view,linkId:review.linkId,name:files[0].name,mime:mime(files[0]),bytes:payload[0].bytes.buffer}:isArch?{type:'oyudent-precision-case',linkId:review.linkId,files:payload.map(x=>({...x,bytes:x.bytes.buffer}))}:{type:'oyudent-case',files:payload};
   frame.contentWindow.postMessage(msg,location.origin,payload.map(p=>p.bytes.buffer));
  }
  function receive(e){
   if(e.origin==='null'||e.origin!==location.origin||e.source!==frame.contentWindow||!kind||!dlg.open||!dlg.isConnected)return;
   if(e.data?.type==='oyudent-study-review'&&ready&&sent&&review){
    if(document.querySelector('dialog.hmodal[open]'))return;
    review.receive(e.data);
    return;
   }
   if(e.data?.type==='oyudent-'+kind+'-ready'){ready=true;send()}
   if(e.data?.type==='oyudent-close-'+kind&&!document.querySelector('dialog.hmodal[open]'))dlg.close();
  }
  window.addEventListener('message',receive);
  const cleanup=()=>{window.removeEventListener('message',receive);observer.disconnect();dlg.remove()};
  const observer=new MutationObserver(()=>{if(!dlg.isConnected)cleanup()});
  observer.observe(document.body,{childList:true});
  dlg.onclose=cleanup;
  frame.onload=()=>{if(!kind)send();try{for(const k of ['pointerdown','keydown','wheel'])frame.contentDocument.addEventListener(k,ctx.touch,{capture:true,passive:true})}catch{}};
  frame.src=source;dlg.lastChild.replaceWith(frame);
 }catch(e){dlg.remove();throw e}
}
async function action(ctx,a,id,name,done){
 const {E,T}=ctx;
 if(a==='file'){
  const d=ctx.modal(T('Attach to ','Файл нэмэх · ')+ctx.patient.name,
   '<label>'+T('Case name','Кейсийн нэр')+'<input name="case" maxlength="80" required value="'+E(name)+'"></label><label>'+T('Type','Төрөл')+
   '<select name="kind">'+Object.keys(types).map((k,i)=>'<option value="'+k+'" '+(k==='photo'?'selected':'')+'>'+E(T(['Upper','Lower','CBCT','Photo','Document'][i],['Дээд','Доод','CBCT','Зураг','Баримт'][i]))+'</option>').join('')+'</select></label><input type="file" required name="file" accept=".jpg,.jpeg,.png,.webp">',
   T('Attach to chart','Картанд хадгалах'),f=>attach(ctx,f.file,f.kind,f.case,done));
  const i=d.querySelector('input[type=file]');d.querySelector('select').onchange=e=>{i.value='';i.accept=types[e.target.value].map(x=>'.'+x).join(',')};
 }else if(a==='phone')await phone(ctx,name,done);
 else if(a==='preview'){
  const f=ctx.rows('files').find(x=>x.patient===ctx.patient.id&&x.kind==='photo'&&x.id===+id);if(f)preview(ctx,new File([await get(ctx,f)],f.name,{type:mime(f)}));
 }else await open(ctx,id,a==='caseStudio'?ctx.rows('files').filter(x=>x.patient===ctx.patient.id&&x.case===name):null,name);
}
window.OyudentStudios={list,action,selectFiles,measurements};
})();
