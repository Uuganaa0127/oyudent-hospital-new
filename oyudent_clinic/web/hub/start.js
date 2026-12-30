(() => {
'use strict';
// WKWebView needs a native delegate for window.confirm. This modal also
// works in the embedded client, including inside a second open dialog.
window.oyudentConfirm=(message,mn=false)=>new Promise(resolve=>{
 const d=document.createElement('dialog');
 d.style.cssText='padding:26px;border:1px solid #a3b7c8;border-radius:16px;max-width:min(430px,90vw);color:#132744;background:#fff;font:500 15px/1.6 system-ui,sans-serif;box-shadow:0 20px 64px #071b3640';
 const p=document.createElement('div');p.textContent=message;d.append(p);
 for(const [label,value] of [[mn?'Буцах':'Back','back'],[mn?'Батлах':'Confirm','ok']]){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  b.style.cssText='display:inline-block;cursor:pointer;font:600 14px system-ui,sans-serif;padding:10px 16px;margin:20px 8px 0 0;border-radius:9px;border:none;'+(value==='ok'?'color:white;background:#006d77':'color:#173957;background:#edf3f8');
  b.onclick=()=>d.close(value);d.append(b);
 }
 d.onclose=()=>{resolve(d.returnValue==='ok');d.remove()};document.body.append(d);d.showModal();
});
const query=new URLSearchParams(location.search);
const skip=['portal','invite','invitation','doctor-invitation'].some(k=>query.has(k)) ||
 [...query.keys()].some(k=>!['station','chair'].includes(k)) || (!!location.hash && location.hash!=='#/');
function script(src,done){
 const tag=document.createElement('script'); tag.src=src; tag.onload=done;
 tag.onerror=()=>{document.getElementById('loading').textContent='Could not load '+src+'. Reopen the complete Hospital installation.'};
 document.body.append(tag);
}
if(skip||sessionStorage.getItem('oyudent.classic')==='yes'){
 if(!skip)window.addEventListener('flutter-first-frame',()=>{
  const btn=document.createElement('button');
  btn.textContent='Patient 360';
  btn.style.cssText='position:fixed;right:12px;bottom:10px;z-index:1000;color:#fff;background:#12314b;border:1px solid #ffffff30;padding:8px 14px;border-radius:20px;font:600 12px system-ui;cursor:pointer';
  btn.onclick=async()=>{if(await window.oyudentConfirm('Open Patient 360? Finish all edits first. Shared workspaces require a new sign-in.')){sessionStorage.removeItem('oyudent.classic');location.replace(location.pathname+location.search);location.reload()}};
  document.body.append(btn);
 },{once:true});
 script('flutter_bootstrap.js'); return;
}
for(const name of ['style','ops']){
 const link=document.createElement('link');link.rel='stylesheet';link.href='hub/'+name+'.css';document.head.append(link);
}
const names=['qr','ops','model','studies','studios','app'];
function next(){if(names.length)script('hub/'+names.shift()+'.js',next)}
next();
})();
