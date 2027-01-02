/* Desktop releases are checked locally by the platform helper. The browser fallback is manual.
   Never send a session, local URL, patient data, or a clinic identifier. */
(function(root){
'use strict';
const repository='Uuganaa0127/oyudent-hospital-new';
const releases='https://github.com/'+repository+'/releases';
const source='https://raw.githubusercontent.com/'+repository+'/main/oyudent_clinic/pubspec.yaml';
const published='https://api.github.com/repos/'+repository+'/releases?per_page=30';
const number=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function parse(version,build){
 if(typeof version!=='string'||!number.test(version)||!/^[1-9]\d*$/.test(String(build)))return null;
 const parts=[...version.split('.'),build].map(Number);
 return parts.every(n=>Number.isSafeInteger(n)&&n<=65534)?{version,build:+build,parts}:null;
}
function local(data){
 return data?.app_name==='oyudent_clinic'?parse(data.version,data.build_number):null;
}
function mainVersion(yaml){
 if(typeof yaml!=='string'||!/^name:\s*oyudent_clinic\s*$/m.test(yaml))return null;
 const lines=yaml.split(/\r?\n/).filter(l=>/^version\s*:/.test(l));
 const m=lines.length===1&&/^version:\s*([\d.]+)\+(\d+)\s*(?:#.*)?$/.exec(lines[0]);
 return m?parse(m[1],m[2]):null;
}
function compare(a,b,withBuild=true){
 for(let i=0;i<(withBuild?4:3);i++)if(a.parts[i]!==b.parts[i])return Math.sign(a.parts[i]-b.parts[i]);
 return 0;
}
function latest(rows,platform){
 if(!Array.isArray(rows))throw Error('Invalid release list');
 const file=platform==='mac'?/mac(?:os)?/i:/windows/i;
 const result=[];
 for(const row of rows){
  if(!row||row.draft||row.prerelease||!Array.isArray(row.assets))continue;
  const m=/^(?:v|hospital-v?)?(\d+\.\d+\.\d+)(?:\+(\d+))?$/i.exec(row.tag_name);
  if(!m)continue;
  const candidate=parse(m[1],m[2]||1);
  if(!candidate||!row.assets.some(a=>a?.state==='uploaded'&&a.size>0&&
    /^oyudent[-_ ]hospital[-_ ]/i.test(a.name)&&file.test(a.name)&&
    (platform==='mac'?/\.(zip|dmg|pkg)$/i:/\.(zip|exe|msi)$/i).test(a.name)))continue;
  result.push({...candidate,hasBuild:!!m[2],url:releases+'/tag/'+encodeURIComponent(row.tag_name)});
 }
 return result.sort((a,b)=>compare(b,a))[0]||null;
}
async function read(url,fetcher,asText=false){
 const timer=new AbortController(),timeout=setTimeout(()=>timer.abort(),8500);
 try{
  const response=await fetcher(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
   redirect:'error',signal:timer.signal});
  if(!response.ok)throw Error('Version lookup failed');
  return asText?await response.text():await response.json();
 }finally{clearTimeout(timeout)}
}
async function check(installed,platform,fetcher){
 const [git,feed]=await Promise.allSettled([read(source,fetcher,true).then(mainVersion),
   read(published,fetcher).then(data=>latest(data,platform))]);
 const release=feed.value||null,main=git.value||null;
 const newer=release&&installed&&compare(release,installed,release.hasBuild)>0;
 const status=newer?'download':main&&installed&&compare(main,installed)>0?'source':
   feed.status==='rejected'||!main||!installed?'unknown':compare(main,installed)===0?'current':'ahead';
 return {status,main,release,feedOK:feed.status==='fulfilled'};
}
const label=v=>v.version+'+'+v.build;
let startup, snapshot, timer, listener;
const working=['checking','downloading','verifying','preparing'];
function mark(){
 const gear=document.querySelector('.top-settings');
 if(!gear)return;
 if(['ready','available'].includes(snapshot?.phase))gear.dataset.update=snapshot.phase;
 else delete gear.dataset.update;
}
async function command(action){
 const response=await fetch('/desktop-update/'+action,{method:'POST',cache:'no-store',credentials:'omit',
  headers:{'Content-Type':'application/json','X-Hospital-Update':'1'},body:'{}'});
 if(!response.ok)throw Error('Update helper unavailable');
 return response.json();
}
function report(status){
 snapshot=status;clearTimeout(timer);mark();
 if(listener?.host.isConnected)listener.show(status);
 else listener=null;
 if(working.includes(status.phase))timer=setTimeout(()=>run('status'),800);
}
async function run(action){
 try{report(await command(action))}
 catch{report({...snapshot,phase:'connection'})}
}
function start(){
 if(startup){mark();return startup}
 if(location.hostname!=='127.0.0.1'||location.protocol!=='http:'||window!==window.top)return Promise.resolve(false);
 startup=command('startup').then(state=>{
  if(state.phase==='unsupported')return false;
  report(state);return true;
 }).catch(()=>false);
 return startup;
}
function describe(state,T,main){
 const {phase,target,done,total}=state;
 const percent=total?Math.max(0,Math.min(100,Math.floor(done*100/total))):0;
 const lines={
  idle:T('Automatic downloads are off.','Автомат таталт идэвхгүй байна.'),
  checking:T('Checking published releases…','Нийтэлсэн хувилбаруудыг шалгаж байна…'),
  current:T('No newer published version for this computer.','Энэ компьютерт зориулсан шинэ хувилбар нийтлэгдээгүй байна.'),
  available:T('Update available','Шинэ хувилбар гарсан'),
  downloading:T('Downloading','Татаж байна')+' '+percent+'%',
  verifying:T('Verifying package…','Багц шалгаж байна…'),
  preparing:T('Preparing the installation…','Суулгацыг бэлдэж байна…'),
  ready:T('Verified and ready. Save your work before restarting.','Шалгаж бэлдсэн. Дахин эхлэхээс өмнө ажлаа хадгална уу.'),
  offline:T('GitHub is unreachable. Check your connection and try again.','GitHub холбогдсонгүй. Сүлжээгээ шалгаад дахин оролдоно уу.'),
  invalid:T('Package verification failed. Your current version is unchanged.','Багцын шалгалт амжилтгүй. Одоогийн хувилбар хэвээр байна.'),
  install_error:T('Could not stage the update. Check free space and permissions.','Шинэчлэлт бэлдсэнгүй. Дискний зай болон эрхээ шалгана уу.'),
  connection:T('Could not reach the local updater. Reopen Hospital and retry.','Дотоод шинэчлэгч холбогдсонгүй. Програмыг нээгээд дахин оролдоно уу.')
 };
 return [target||'',lines[phase]||lines.connection,main?'main '+label(main):''].filter(Boolean).join(' · ');
}
function desktop(host,node,T,confirm){
 const button=node('check'),apply=node('apply'),auto=node('auto'),progress=node('progress');
 const result=node('result');
 node('desktop').hidden=false;node('link').hidden=true;
 let main=null;
 function paint(state){
  const {phase,target,automatic,total,done}=state;
  button.disabled=working.includes(phase)||phase==='ready';
  button.hidden=phase==='ready';
  auto.checked=!!automatic;auto.disabled=working.includes(phase);
  apply.hidden=!['available','ready'].includes(phase);
  apply.disabled=false;
  apply.textContent=phase==='ready'?T('Restart and apply','Дахин эхлүүлж шинэчлэх'):T('Install update','Шинэчлэлт суулгах');
  progress.hidden=!working.includes(phase);
  if(phase==='downloading'&&total){progress.max=total;progress.value=done}
  else progress.removeAttribute('value');
  result.textContent=describe(state,T,main);
 }
 listener={host,show:paint};paint(snapshot);
 button.onclick=()=>{
  button.disabled=true;main=null;
  read(source,window.fetch.bind(window),true).then(mainVersion).then(v=>{
   if(host.isConnected){main=v;result.textContent=describe(snapshot,T,main)}
  }).catch(()=>{});
  return run('check');
 };
 auto.onchange=async()=>{
  auto.disabled=true;const on=auto.checked;
  await run(on?'enable':'disable');
  if(on&&snapshot.phase!=='ready'&&snapshot.phase!=='connection')await run('check');
 };
 apply.onclick=async()=>{
  if(apply.disabled)return;
  apply.disabled=true;
  if(snapshot.phase==='available'){await run('install');return}
  if(snapshot.phase!=='ready'||!await confirm(T('Restart Hospital to apply '+snapshot.target+'? Save your work first. Restarting a main server temporarily disconnects workstations.',
   snapshot.target+' хувилбарыг суулгаж дахин эхлүүлэх үү? Ажлаа хадгална уу. Үндсэн серверийг дахин эхлүүлэхэд бусад компьютер түр тасарна.'))){
   apply.disabled=false;return;
  }
  if(!host.isConnected)return;
  const fail=()=>{if(host.isConnected){apply.disabled=false;result.textContent=T('Restart did not finish. Try again.','Дахин эхлүүлж чадсангүй. Дахин оролдоно уу.')}};
  try{
   result.textContent=T('Restarting Hospital…','Дахин эхлүүлж байна…');
   if(window.webkit?.messageHandlers?.oyudentUpdate)window.webkit.messageHandlers.oyudentUpdate.postMessage('restart');
   else window.chrome.webview.postMessage('oyudent-update-restart');
   setTimeout(fail,30000);
  }catch{fail()}
 };
}
function mount(host,{T,server,shared,confirm}){
 const node=key=>host.querySelector('[data-build="'+key+'"]');
 const info=node('installed'),message=node('result'),button=node('check'),link=node('link');
 const platform=/Mac/i.test(navigator.platform)?'mac':'win';
 const peer=local(server);
 let installed=null;
 const show=v=>{
  installed=v;
  info.textContent=v?'Oyudent Hospital '+v.version+' · '+T('Build ','Хувилбар ')+v.build:
   T('Installed version unavailable','Суулгасан хувилбар тодорхойгүй');
  if(shared){
   const warning=node('server');
   warning.textContent=peer?T('Clinic server ','Эмнэлгийн сервер ')+label(peer):
    T('Clinic server version unavailable','Серверийн хувилбар тодорхойгүй');
   if(v&&peer&&compare(v,peer)){
    warning.className='build-mismatch';
    warning.textContent+=T(' · Versions differ. Update the main PC and workstations together.',' · Хувилбар зөрүүтэй. Үндсэн компьютер болон ажлын станцуудыг хамт шинэчилнэ үү.');
   }
  }
  start().then(supported=>{
   if(!host.isConnected)return;
   if(supported)desktop(host,node,T,confirm);
   else button.disabled=false;
  });
 };
 button.disabled=true;
 read('version.json',window.fetch.bind(window)).then(local).then(show).catch(()=>show(null));
 button.onclick=async()=>{
  if(button.disabled||!host.isConnected)return;
  button.disabled=true; link.hidden=true;
  message.textContent=T('Checking GitHub…','GitHub-аас шалгаж байна…');
  try{
   const result=await check(installed,platform,window.fetch.bind(window));
   if(!host.isConnected)return;
   const {status,release,main,feedOK}=result;
   const summary={
    current:T('Installed build matches main.','Суулгасан хувилбар main салбартай таарч байна.'),
    ahead:T('Installed build is ahead of main.','Суулгасан хувилбар main салбараас шинэ байна.'),
    source:T('Newer source code is on main.','Шинэ эх код main салбарт байна.'),
    download:T('A newer desktop package is available.','Шинэ суулгах багц байна.'),
    unknown:T('Could not verify all versions. Try again online.','Хувилбарыг бүрэн шалгаж чадсангүй. Сүлжээнд холбогдоод дахин оролдоно уу.')
   }[status];
   const feed=!feedOK?T('Release check unavailable.','Багцыг шалгаж чадсангүй.'):
    !release?T('No published package found for this platform.','Энэ системд зориулсан нийтэлсэн багц олдсонгүй.'):
    T('Published package ','Нийтэлсэн багц ')+(release.hasBuild?label(release):release.version);
   message.textContent=[summary,main?'main '+label(main):'',feed].filter(Boolean).join(' · ');
   if(status==='download'){
    link.value=release.url;link.hidden=false;
    message.textContent+=' '+T('Open the installed desktop app in a supported mode, or copy the link below.','Суулгасан програмыг дэмжигдсэн горимд нээх эсвэл холбоосыг хуулна уу.');
    link.onclick=()=>link.select();
   }
  }finally{button.disabled=false}
 };
}
const api={local,mainVersion,compare,latest,check,mount,start,describe};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentVersion=api;
})(globalThis);
