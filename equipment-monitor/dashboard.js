(()=>{
'use strict';
const {$,T,write,pick,render,duration,connection,error,request}=window.Lab;
let token=location.hash.slice(1);
try{
 if(token)sessionStorage.setItem('lab.session',token);
 else token=sessionStorage.getItem('lab.session')||'';
}catch{}
history.replaceState(null,'','/');
let current=null,buttonsKey='',addresses='',lastCode='',epoch=0,busy=false,polling=false;
function controls(s){
 const sim=s.machine.mode==='simulation';
 $('controls').hidden=!sim;
 if(!sim){buttonsKey='';$('buttons').replaceChildren();return}
 write('cycleTime',duration(s.machine.duration));
 const labels={start:T('Start demo cycle','Туршилт эхлүүлэх'),pause:T('Pause','Түр зогсоох'),
  resume:T('Resume','Үргэлжлүүлэх'),fault:T('Simulate fault','Алдаа турших'),
  complete:T('Finish now','Одоо дуусгах'),reset:T('Reset','Эхлэх төлөв')};
 const key=labels.start+s.status+s.id;
 if(key===buttonsKey)return;
 buttonsKey=key;
 const list={idle:['start'],running:['pause','complete','fault','reset'],paused:['resume','complete','fault','reset'],
  complete:['start','reset'],fault:['reset']}[s.status]||[];
 $('buttons').replaceChildren();
 for(const [i,action] of list.entries()){
  const b=document.createElement('button');b.type='button';b.textContent=labels[action];
  b.className=action==='fault'?'danger':i===0?'primary':'';
  b.onclick=()=>run({action,device:s.id});$('buttons').append(b);
 }
}
function phones({phone:p,now}){
 const ids=p.addresses.join(',');
 if(addresses!==ids){
  addresses=ids;$('address').replaceChildren();
  for(const ip of p.addresses)$('address').append(new Option(ip,ip));
 }
 $('linkBox').hidden=p.active||!p.addresses.length;
 $('revoke').hidden=!p.active;$('codeBox').hidden=!p.url;
 if(lastCode!==p.url){
  lastCode=p.url;$('qr').replaceChildren();
  if(p.url&&!window.oyudentQR(p.url,$('qr')))write('qr',T('Please disconnect and try again.','Салгаад дахин оролдоно уу.'));
 }
 if(p.url)write('expiry',T('Expires in ','Үлдсэн хугацаа ')+duration((Date.parse(p.expiresAt)-Date.parse(now))/1000));
 write('phoneStatus',p.paired?T('Phone paired · Live page only','Утас холбогдсон · Хуудас нээлттэй байхад'):
  !p.addresses.length?T('Connect this computer to a private Wi-Fi or LAN first.','Энэ компьютерийг дотоод сүлжээнд холбоно уу.'):
  p.active?T('Waiting for phone…','Утас холбогдохыг хүлээж байна…'):
  T('Local network off · No background push','Сүлжээний холболт унтраалттай · Далд мэдэгдэлгүй'));
}
let lastLink='',editing=null;
function channel(wifi){
 $('localTab').setAttribute('aria-pressed',wifi);$('telegramTab').setAttribute('aria-pressed',!wifi);
 $('wifi').hidden=!wifi;$('telegram').hidden=wifi;
 if(wifi)$('botToken').value='';
}
$('localTab').onclick=()=>channel(true);$('telegramTab').onclick=()=>channel(false);
$('bot').onsubmit=e=>{
 e.preventDefault();const token=$('botToken').value.trim();$('botToken').value='';
 if(token)run({action:'telegramPair',token});
};
$('botStop').onclick=()=>run({action:'telegramRevoke'});
function telegram(t={status:'off'}){
 const status=t.status;
 const texts={
  off:T('Telegram is off','Telegram идэвхгүй'),
  connecting:T('Connecting to your bot…','Боттой холбогдож байна…'),
  waiting:T('Waiting for your private chat…','Хувийн чат хүлээж байна…'),
  active:T('Telegram alerts enabled','Telegram мэдэгдэл асаалттай'),
  error:T('Pairing failed. Verify the dedicated bot and internet connection.','Холболт амжилтгүй. Бот болон сүлжээгээ шалгана уу.')
 };
 $('bot').hidden=status!=='off'&&status!=='error';
 $('botStop').hidden=status==='off';$('botPair').hidden=status!=='waiting';
 const link=status==='waiting'?t.link:'';
 if(link!==lastLink){
  lastLink=link;$('botQr').replaceChildren();
  if(link)window.oyudentQR(link,$('botQr'),'telegram');
  write('botCode',status==='waiting'?'/start '+t.code:'');
 }
 $('telegramTab').dataset.live=status==='active';
 $('botStatus').dataset.phase=status;
 write('botStatus',(texts[status]||texts.error)+(t.message?' · '+t.message:''));
}
function display(s){
 current=s;connection(true);render(s);controls(pick(s));phones(s);telegram(s.telegram);
 $('localTab').dataset.live=!!s.phone.paired;
 write('doneN',s.totals?.complete??0);write('faultN',s.totals?.fault??0);
 const live=(s.devices||[s]).filter(d=>d.machine.mode==='file').length;
 write('source',live===0?T('All devices are simulated. No physical machines are connected.','Бүх төхөөрөмж туршилтын горимд байна.'):
  live<(s.devices?.length||1)?T(live+' read-only file inputs. Totals include simulated cycles.',live+' төхөөрөмж файлаас уншина. Нийтэд туршилтын үр дүн багтана.'): 
  T('Reading a local file. The dashboard cannot operate the machine.','Төлвийн файл уншиж байна. Самбараас төхөөрөмж удирдахгүй.'));
}
async function poll(){
 if(polling||busy)return;polling=true;
 const generation=epoch;
 try{
  const data=await request('/api/state',token);
  if(generation!==epoch)return;
  if(!current||$('board').classList.contains('disconnected'))error('');
  display(data);
 }catch(e){
  if(generation!==epoch)return;
  connection(false);error(e.status===401?T('Reopen the monitor to sign in.','Самбарыг дахин нээнэ үү.'):
   T('Service unavailable. Retrying…','Холболт тасарлаа. Дахин оролдож байна…'));
 }finally{polling=false}
}
async function run(body){
 if(busy)return;busy=true;epoch++;error('');write('formError','');
 $('board').setAttribute('aria-busy','true');
 try{
  const data=await request('/api/action',token,body);
  if(body.action==='configure')$('config').close();
  display(data);
 }catch(e){
  const msg=e.status?e.message:T('Could not reach the monitor. Check its current status before retrying.','Самбарын төлөвийг дахин шалгана уу.');
  if($('config').open)write('formError',msg);else error(msg);
 }finally{busy=false;$('board').removeAttribute('aria-busy')}
}
function inputs(){
 const file=$('machineMode').value==='file';
 $('durationBox').hidden=file;$('duration').disabled=file;
 $('pathBox').hidden=!file;$('file').required=file;$('file').disabled=!file;
}
$('machineMode').onchange=inputs;
$('settings').onclick=()=>{
 if(!current)return;
 const d=pick(current),p=d.machine;editing=d.id;
 $('machineName').value=p.name;$('machineMode').value=p.mode;$('machineType').value=p.type;
 $('duration').value=p.duration;$('file').value=p.path;write('formError','');inputs();$('config').showModal();
};
$('close').onclick=()=>$('config').close();
$('form').onsubmit=e=>{
 e.preventDefault();const mode=$('machineMode').value;
 run({action:'configure',device:editing,name:$('machineName').value.trim(),type:$('machineType').value,mode,
  duration:Number($('duration').value),path:mode==='file'?$('file').value.trim():''});
};
$('pair').onclick=()=>run({action:'pair',address:$('address').value});
$('revoke').onclick=()=>run({action:'revoke'});
window.addEventListener('lab-select',()=>{if(current)controls(pick(current))});
window.addEventListener('lab-language',()=>{if(current)display(current)});
setInterval(poll,1500);poll();
})();
