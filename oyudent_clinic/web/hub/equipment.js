/* Equipment Monitor lives inside the signed-in hospital shell. Credentials
   and access checks stay with the host, even when a dashboard is remounted. */
((window)=>{
'use strict';
const glyphs={
 add:'M5 12h14M12 5v14',
 other:'M3 4h18v13H3zM8 21h8m-4-4v4M6 11h3l2-4 3 7 2-3h2',
 maintenance:'M21 8a6 6 0 0 1-8 7L7 21a3 3 0 0 1-4-4l6-6a6 6 0 0 1 7-8l-4 4 4 4z',
 stock:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4l9 5',
 mill:'M4 4h16v16H4zM10 4v6h4V4m-2 6v3m-4 3h8',
 printer:'M5 8V3h14v5M7 16H3V8h18v8h-4M7 13h10v8H7zM17 10h1',
 furnace:'M12 3c1 5-5 6-2 11 1-4 5-4 5-7 5 4 6 12-2 14C4 22 2 12 8 8c-1 4 1 4 1 4-1-4 2-6 3-9Z',
 phone:'M6 4q0-2 2-2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2zM11 18h2',
 settings:'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h2m4 0h12M9 4h4v4H9zM15 10h4v4h-4zM5 16h4v4H5z',
 complete:'M4 12l5 5L20 6',fault:'M12 8v5m0 3v.5M12 2l10 18H2Z'
};
const validId=id=>typeof id==='string'&&/^(mill|printer|furnace|other)(-[1-9]\d*)?$/.test(id);
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[k]}"/></svg>`;
const illustration=`<svg class="eq-machine" id="eq-illustration" aria-hidden="true" viewBox="0 0 342 266">
 <defs>
  <linearGradient id="eq-shell" x1="0" x2=".85" y1="0" y2=".72">
   <stop stop-color="#ffffff"/><stop offset=".58" stop-color="#e1edfb"/><stop offset="1" stop-color="#b8cde5"/>
  </linearGradient>
  <linearGradient id="eq-body" x1=".3" y1="0" x2=".7" y2="1"><stop stop-color="#819dbf"/><stop offset="1" stop-color="#405d83"/></linearGradient>
  <linearGradient id="eq-cabinet" x1=".4" y1="0" x2=".45" y2="1"><stop stop-color="#25446a"/><stop offset=".8" stop-color="#0b1c35"/><stop offset="1" stop-color="#1b3d60"/></linearGradient>
  <linearGradient id="eq-metal"><stop stop-color="#97aec9"/><stop offset=".43" stop-color="#f8ffff"/><stop offset="1" stop-color="#7997b5"/></linearGradient>
  <radialGradient id="eq-lit"><stop stop-color="currentColor" stop-opacity=".58"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>
 </defs>
 <ellipse cx="175" cy="236" rx="145" ry="16" fill="#051836" opacity=".4"/>
 <path d="M71 214h33v23H71zM223 214h33v23h-33zM251 204h29v21h-29z" fill="#071c36"/>
 <path d="M243 47l46-19q16 0 16 19v150q0 14-14 19l-46 16Z" fill="url(#eq-body)"/>
 <path d="M41 58Q42 40 52 37L93 23h190q9 0 14 7l-43 24z" fill="#eff7ff"/>
 <rect x="37" y="39" width="226" height="192" rx="21" fill="url(#eq-shell)"/>
 <rect x="48" y="51" width="166" height="147" rx="14" fill="#6e89a7"/>
 <rect x="51" y="54" width="160" height="142" rx="12" fill="url(#eq-cabinet)"/>
 <path d="M67 68v110h127V68M66 164h129M74 79h111" fill="none" stroke="#4c6889" stroke-width="4"/>
 <ellipse cx="132" cy="131" rx="82" ry="74" fill="url(#eq-lit)" opacity=".62"/>
 <g class="eq-other">
  <path d="M77 123h24l15-28 22 56 15-28h32" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-width="6"/>
 </g>
 <g class="eq-mill">
  <rect x="65" y="140" width="126" height="22" rx="7" fill="#7b97af"/>
  <rect x="82" y="127" width="98" height="43" rx="18" fill="url(#eq-metal)"/>
  <ellipse cx="131" cy="145" rx="43" ry="19" fill="#2c4660"/>
  <ellipse cx="131" cy="145" rx="35" ry="14" fill="#dde9f3"/>
  <ellipse cx="131" cy="143" rx="32" ry="12" fill="#fbfbfd"/>
  <g class="eq-cut"><rect x="112" y="66" width="38" height="35" rx="5" fill="url(#eq-metal)"/>
  <path d="M115 101h32l-6 15h-20Z" fill="#8799b1"/><path d="M125 116h12v11h-12z" fill="#ebf6ff"/>
  <path d="M131 125v15" stroke="#a0aebb" stroke-width="3"/><circle cx="131" cy="141" r="3" fill="currentColor"/></g>
 </g>
 <g class="eq-printer">
  <rect x="76" y="151" width="112" height="20" rx="6" fill="#5795be"/>
  <path d="M99 151v-28l12-17 13 21v24M134 151v-40l15-10 13 10v40" fill="#c7e3fc"/>
  <g class="eq-cut"><path d="M125 66h12v26h-12zM78 91h105v10H78z" fill="url(#eq-metal)"/></g>
 </g>
 <g class="eq-furnace"><rect x="82" y="77" width="96" height="90" rx="12" fill="#a04e33"/>
  <path d="M95 93h69l-65 16h65l-65 15h65l-65 16h65" stroke="#ffc17d" stroke-width="6" fill="none"/>
  <path d="M90 148h80v9H90z" fill="#fff9ed"/></g>
 <path d="M58 72h144" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
 <path d="M55 59h66L56 172Z" fill="white" opacity=".075"/>
 <rect x="221" y="63" width="34" height="60" rx="6" fill="#192e4d"/>
 <path d="M227 81h21m-21 6h14m-14 6h17" stroke="#b3d6fc" stroke-width="2" stroke-linecap="round"/>
 <circle cx="238" cy="110" r="5" fill="currentColor"/>
 <rect x="57" y="207" width="141" height="5" rx="2" fill="#7289a6"/>
 <path d="M276 113l18-7m-18 16 18-7m-18 16 18-7m-18 16 18-7m-18 16 18-7m-18 16 18-7m-18 16 18-7" stroke="#364e6d" stroke-width="3" stroke-linecap="round"/>
</svg>`;
function duration(seconds){
 if(!Number.isFinite(seconds))return '—';
 const n=Math.max(0,Math.round(seconds)),pad=v=>String(v).padStart(2,'0');
 return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60);
}
function controls(device,permission){
 if(!permission||device.machine.mode!=='simulation')return [];
 return ({idle:['start'],running:['pause','complete','fault','reset'],paused:['resume','complete','fault','reset'],
  fault:['reset'],complete:['start','reset']})[device.status]||[];
}
const percent=d=>d.status==='offline'||!Number.isFinite(d.progress)?null:Math.max(0,Math.min(100,Math.round(d.progress)));
const preview=n=>n===null?'—':n+'%';
let dispose;
function unmount(){if(dispose)dispose();dispose=null}

function mount(ctx,element){
 unmount();
 if(!['admin','lab'].includes(ctx.role))return;
 const {T,E,mn}=ctx;
 const type={mill:T('Milling machine','Фрезер'),printer:T('3D printer','3D хэвлэгч'),furnace:T('Sintering furnace','Шатаах зуух'),other:T('Other equipment','Бусад төхөөрөмж')};
 const phase={idle:T('Ready','Бэлэн'),paused:T('Paused','Түр зогссон'),running:T('Running','Ажиллаж байна'),
  complete:T('Complete','Дууссан'),fault:T('Fault','Алдаа гарлаа'),offline:T('No recent data','Шинэ мэдээлэл алга')};
 const source=mode=>mode==='simulation'?T('Simulation','Туршилт'):T('Read-only file','Файлаас унших');
 const actions={start:T('Start demo cycle','Туршилт эхлүүлэх'),pause:T('Pause','Түр зогсоох'),resume:T('Resume','Үргэлжлүүлэх'),
  complete:T('Finish now','Дуусгах'),fault:T('Simulate fault','Алдаа турших'),reset:T('Reset','Шинэчлэх')};
 const clocks=[{second:'2-digit'},{day:'numeric',month:'short'}].map(options=>
  new Intl.DateTimeFormat(mn?'mn-MN':'en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',...options}));
 const date=(value,full=false)=>Number.isFinite(Date.parse(value))?clocks[+full].format(new Date(value)):'—';
 const pane=document.createElement('section');
 pane.className='eq-page';
 element.replaceChildren(pane);
 const $=key=>pane.querySelector('#eq-'+key);
 const write=(key,text)=>{if($(key).textContent!==String(text))$(key).textContent=text};
 const hide=(key,condition)=>{$(key).hidden=!!condition};
 const press=(key,value)=>$(key).setAttribute('aria-pressed',String(value));
 let current=null,selected=ctx.equipmentFocus,roster='',addDialog=null,admin=false,operate=false,busy=false,polling=false,stopped=false,
     epoch=0,wifi=true,editing='',lastCodes={},lastActions='',lastEvents='',lastIPs=null,online=false;
 const selectedDevice=()=>current.devices.find(d=>d.id===selected);
 const alive=()=>!stopped&&pane.isConnected!==false;
 pane.innerHTML=`<div class="eq-row eq-head"><h1>${T('Equipment monitor','Төхөөрөмжийн хяналт')}</h1>
  <div class="eq-row"><span id="eq-connection" class="eq-tag" role="status">${T('Connecting…','Холбогдож байна…')}</span>
  ${ctx.openLabMap?'<button type="button" class="eq-button" id="eq-lab-map">'+T('3D lab','3D лаборатори')+'</button>':''}
  <span id="eq-adminTools"></span></div></div>
  <p id="eq-error" class="eq-error" role="alert" hidden></p><div id="eq-board"></div>`;
 if(ctx.openLabMap)$('lab-map').onclick=()=>{if(!busy&&!editing)ctx.openLabMap()};
 function layout(){
  lastIPs=null;lastCodes={};roster=lastActions=lastEvents=editing='';wifi=true;
  if(!admin&&addDialog?.open)addDialog.close();
  $('adminTools').innerHTML=admin?`<button type="button" id="eq-add" aria-haspopup="dialog" class="eq-button eq-primary">${icon('add')}${T('Add equipment','Төхөөрөмж нэмэх')}</button>`:'';
  $('board').innerHTML=`
  <div class="eq-devices" id="eq-devices" role="group" aria-label="${T('Choose equipment','Төхөөрөмж сонгох')}"></div>
  <div class="eq-grid">
   <div class="eq-stack">
    <section class="eq-panel eq-unit">
     <div class="eq-hero" id="eq-hero">
      <div><div id="eq-mode"></div><h2 id="eq-name"></h2><b id="eq-phase" role="status"></b>
       <div class="eq-reading"><strong id="eq-percent"></strong><span id="eq-left"></span></div>
       <div class="eq-bar" role="progressbar" aria-label="${T('Cycle progress','Ажлын явц')}" aria-valuemin="0" aria-valuemax="100" id="eq-track"><div id="eq-fill"></div></div>
      </div>${illustration}
     </div>
     <div class="eq-body"><div class="eq-row"><div><strong id="eq-run"></strong><small id="eq-updated"></small></div>
      ${admin?`<button type="button" id="eq-settings" class="eq-button" aria-expanded="false" aria-controls="eq-config">${icon('settings')}${T('Machine settings','Тохиргоо')}</button>`:''}</div>
      <p id="eq-detail"></p><div id="eq-actions" class="eq-actions"></div>
      ${admin?configuration():''}
     </div>
    </section>
    <section class="eq-panel eq-history">
     <div class="eq-row"><h2>${T('Machine activity','Төхөөрөмжийн түүх')}</h2><small id="eq-count"></small></div>
     <div id="eq-events"></div>
    </section>
   </div>
   <div class="eq-stack">
    <section class="eq-panel eq-today">
     <div class="eq-row"><h2 id="eq-todayTitle"></h2></div>
     <div class="eq-stats"><div><strong id="eq-done"></strong><small>${T('Completed','Дууссан')}</small></div>
      <div><strong id="eq-faults"></strong><small>${T('Faults','Алдаа')}</small></div></div>
     <p id="eq-info"></p>
     ${ctx.openCare?`<button type="button" class="eq-button" id="eq-care">${T('View this machine’s service log','Энэ төхөөрөмжийн арчилгааны түүх')} →</button>`:''}
    </section>
    ${admin?channels():''}
   </div>
  </div>`;
  if(ctx.openCare)$('care').onclick=()=>{if(!busy&&!editing)ctx.openCare(selected)};
  if(admin)wireAdmin();
 }
 function renderTiles(){
  const next=current.devices.map(d=>d.id+':'+d.machine.type).join(',');
  if(roster===next)return;
  roster=next;
  $('devices').innerHTML=current.devices.map(({id,machine})=>`<button type="button" class="eq-device" id="eq-tile-${id}" data-eq-device="${id}" data-category="${machine.type}">
   <span class="eq-icon">${icon(machine.type)}</span>
   <span class="eq-caption"><strong id="eq-title-${id}"></strong><small id="eq-status-${id}"></small></span>
   <b id="eq-number-${id}"></b><span class="eq-mini" id="eq-mini-${id}"></span></button>`).join('');
  for(const {id} of current.devices)$('tile-'+id).onclick=()=>{
   if(busy||id===selected||editing)return;
   selected=id;renderDevice();
  };
 }
 function configuration(){
  return `<form class="eq-form" id="eq-config" autocomplete="off" hidden>
   <div class="eq-row"><h2 id="eq-configTitle"></h2><button type="button" class="eq-button" id="eq-cancel">${T('Cancel','Болих')}</button></div>
   <label>${T('Machine name','Төхөөрөмжийн нэр')}<input id="eq-machineName" required maxlength="64"></label>
   <label>${T('Data source','Мэдээллийн эх үүсвэр')}<select id="eq-source"><option value="simulation">${source('simulation')}</option>
    <option value="file">${source('file')}</option></select></label>
   <label id="eq-secondsLabel">${T('Demo cycle length (seconds)','Туршилтын хугацаа (секунд)')}<input id="eq-seconds" type="number" min="10" max="86400" required></label>
   <div id="eq-localFile" hidden><label>${T('Local JSON status file','Компьютер дээрх JSON файл')}<input id="eq-path" placeholder="C:\\Lab\\status.json" maxlength="1024" required></label>
    <p>${T('Use an equipment-only file on the host PC. Refresh it at least every 90 seconds. Exclude patient details.',
      'Үндсэн компьютер дээрх төхөөрөмжийн файлыг 90 секунд тутам шинэчилнэ үү. Өвчтөний мэдээлэл оруулахгүй.')}</p></div>
   <button class="eq-button eq-primary">${T('Save settings','Хадгалах')}</button></form>`;
 }
 function addEquipment(){
  if(!admin||!online||busy||editing||addDialog?.open)return;
  const title=T('Add equipment','Төхөөрөмж нэмэх');
  const fields=`<div class="eq-new">
   <p>${T('Each machine has its own service plans and cycle history. Use a unique name without patient details.',
   'Төхөөрөмж бүр тусдаа үйлчилгээний хуваарь, мөчлөгийн түүхтэй. Өвчтөний мэдээлэлгүй, давхардаагүй нэр өгнө үү.')}</p>
   <label>${T('Machine name','Төхөөрөмжийн нэр')}<input autofocus name="name" maxlength="64" required placeholder="${T('Lab mill 02','Фрезер 02')}"></label>
   <div class="pair"><label>${T('Equipment type','Төхөөрөмжийн төрөл')}<select name="type">${Object.entries(type).map(([id,text])=>`<option value="${id}">${text}</option>`).join('')}</select></label>
   <label>${T('Data source','Мэдээллийн эх үүсвэр')}<select name="mode"><option value="simulation">${source('simulation')}</option>
    <option value="file">${source('file')}</option></select></label></div>
   <div id="eq-addDemo"><label>${T('Demo cycle length (seconds)','Туршилтын хугацаа (секунд)')}<input type="number" min="10" max="86400" required name="duration" value="45"></label>
    <small>${T('Try a simulated cycle. You can switch to a file later in Machine settings.',
     'Мөчлөг туршина уу. Дараа нь тохиргооноос файл сонгож болно.')}</small></div>
   <div id="eq-addFile" hidden><label>${T('JSON status file on the host PC','Үндсэн компьютерын JSON файл')}<input name="path" placeholder="C:\\Lab\\mill02.json" maxlength="1024" required disabled></label>
    <small>${T('Use a different status file for each machine. The exporter must refresh it at least every 90 seconds. See docs/machine-example.json in the Hospital folder.',
     'Төхөөрөмж бүрд тусдаа файл ашиглана. Файлыг 90 секунд тутам шинэчилнэ. Hospital хавтасны docs/machine-example.json жишээг үзнэ үү.')}</small></div>
  </div>`;
  const dialog=ctx.modal(title,fields,title,async values=>{
   if(!alive()||!admin||addDialog!==dialog||!dialog.open)return;
   if(!online||busy)throw Error(T('Check the connection and try again.','Холболтоо шалгаад дахин оролдоно уу.'));
   const name=values.name.trim();
   if(!name||current.devices.some(d=>d.machine.name.toLowerCase()===name.toLowerCase()))
    throw Error(T('Enter a unique machine name.','Давхардаагүй нэр оруулна уу.'));
   const file=values.mode==='file';
   await submit({action:'add',type:values.type,name,mode:values.mode,path:file?values.path.trim():'',duration:file?45:Number(values.duration)});
  });
  addDialog=dialog;
  const mode=dialog.querySelector('[name=mode]');
  mode.onchange=()=>{
   const file=mode.value==='file';
   dialog.querySelector('#eq-addDemo').hidden=file;
   dialog.querySelector('#eq-addFile').hidden=!file;
   dialog.querySelector('[name=duration]').disabled=file;
   dialog.querySelector('[name=path]').disabled=!file;
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.querySelector('[data-do=dismiss]').onclick=()=>{if(!busy)dialog.close()};
 }
 function channels(){
  return `<section class="eq-panel eq-pair">
   <div class="eq-row"><h2>${T('Phone alerts','Утасны мэдэгдэл')}</h2>${icon('phone')}</div>
   <div id="eq-services" hidden>
    ${['maintenance','stock'].map(k=>`<button type="button" role="switch" aria-checked="false" class="eq-pref" id="eq-pref-${k}">
     <span class="eq-icon">${icon(k)}</span><span><b>${k==='maintenance'?T('Maintenance due','Үйлчилгээний хугацаа'):T('Low stock','Нөөц багасах')}</b>
      <small id="eq-preview-${k}"></small></span><span class="eq-switch" aria-hidden="true"></span></button>`).join('')}
    <small id="eq-serviceGuide"></small>
   </div>
   <div class="eq-tabs"><button type="button" id="eq-wifiTab" aria-pressed="true">${T('Wi-Fi display','Wi-Fi дэлгэц')}</button>
    <button type="button" id="eq-telegramTab" aria-pressed="false">Telegram</button></div>
   <div id="eq-wifi"><p>${T('Pair on the same trusted Wi-Fi. Keep the phone page open for selected alerts, cycle completions and faults.',
    'Ижил Wi-Fi сүлжээнд холбоно уу. Сонгосон мэдэгдэл, мөчлөг дуусах болон алдааны мэдээлэл авахын тулд утасны хуудсыг нээлттэй байлгана уу.')}</p>
    <div id="eq-connect"><label>${T('Lab PC address','Лабораторийн компьютерын IP хаяг')}<select id="eq-address"></select></label>
    <button type="button" class="eq-button eq-primary" id="eq-pair">${T('Pair a phone','Утас холбох')}</button></div>
    <div id="eq-codeBox" hidden><div class="eq-qr" id="eq-phoneQR"></div><b id="eq-expiry"></b>
     <p>${T('Scan once with the phone camera for read-only access.','Утасны камераар нэг удаа уншуулж зөвхөн харах эрх авна.')}</p>
     <div id="eq-lanCheck" hidden>
      <strong>${T('Connection test only','Зөвхөн холболт шалгах')}</strong>
      <code id="eq-testAddress" dir="ltr"></code>
      <p id="eq-lanHelp" hidden>${T('No request yet. Type this address in the phone browser. If it times out, check both devices are on the same private Wi-Fi, outside the guest network. If the page asks for a QR code, scan the code above.',
       'Хүсэлт ирээгүй байна. Утасны хөтөч дээр энэ хаягийг оруулна уу. Нээгдэхгүй бол хоёр төхөөрөмж зочны биш, нэг хувийн Wi-Fi сүлжээнд байгаа эсэхийг шалгана уу. QR код асуувал дээрх кодыг уншуулна уу.')}</p>
     </div></div>
    <p class="eq-state" id="eq-phoneState" role="status"></p>
    <button type="button" class="eq-button" id="eq-disconnect" hidden>${T('Disconnect phone','Утас салгах')}</button>
   </div>
   <div id="eq-telegram" hidden>
    <p>${T('Receive alerts in a private Telegram chat while Hospital is running on the main PC.',
     'Үндсэн компьютер дээр Hospital ажиллаж байх үед Telegram хувийн чатаар мэдэгдэл авна.')}</p>
    <form id="eq-bot" autocomplete="off">
     <label>${T('Dedicated bot token from @BotFather','@BotFather-аас авсан тусгай ботын токен')}
      <input id="eq-token" type="password" required autocomplete="new-password" spellcheck="false" maxlength="256"></label>
     <p>${T('Pairing connects to Telegram. Use a separate lab bot. Alerts can include machine type and number, mode, event, time, stock reference, quantity and minimum.',
      'Telegram-д лабораторийн тусдаа бот ашиглана уу. Мэдэгдэлд төхөөрөмжийн төрөл, дугаар, горим, үйл явдал, цаг, нөөцийн код, үлдэгдэл, доод хэмжээ орно.')}</p>
     <button class="eq-button eq-primary">${T('Pair Telegram','Telegram холбох')}</button>
    </form>
    <div id="eq-botPair" hidden><div class="eq-qr" id="eq-botQR"></div>
     <p>${T('Scan and press Start, or send this command privately to your bot.',
      'QR кодыг уншуулж Start дарна уу. Эсвэл энэ командыг өөрийн бот руу хувийн чатаар илгээнэ үү.')}</p>
     <code id="eq-botCode"></code></div>
    <p class="eq-state" role="status" id="eq-botState"></p>
    <button type="button" class="eq-button" id="eq-revokeBot" hidden>${T('Disconnect Telegram','Telegram салгах')}</button>
   </div>
  </section>`;
 }

 function renderDevice(){
  renderTiles();
  for(const d of current.devices){
   const key=d.id, val=percent(d);
   $('tile-'+key).dataset.status=d.status;
   $('tile-'+key).disabled=!!editing&&editing!==key;
   press('tile-'+key,key===selected);
   write('title-'+key,d.machine.name);write('number-'+key,preview(val));
   write('status-'+key,(d.machine.mode==='simulation'?T('Demo · ','Туршилт · '):'')+phase[d.status]);
   $('mini-'+key).style.width=(val||0)+'%';
  }
  const d=selectedDevice(),m=d.machine,val=percent(d),sim=m.mode==='simulation';
  $('hero').dataset.status=d.status;$('hero').dataset.machine=m.type;
  write('mode',type[m.type]+' · '+source(m.mode));
  write('name',m.name);write('phase',phase[d.status]);write('percent',preview(val));
  const timed=['running','paused'].includes(d.status)&&Number.isFinite(d.remaining);
  write('left',timed?duration(d.remaining)+T(' remaining',' үлдсэн'):'');
  $('fill').style.width=(val||0)+'%';
  if(val===null)$('track').removeAttribute('aria-valuenow');else $('track').setAttribute('aria-valuenow',val);
  write('run',d.runId||T('No current cycle','Идэвхтэй ажил алга'));
  write('updated',T('Updated ','Шинэчилсэн ')+date(d.updatedAt));
  const disabled=sim&&['running','paused'].includes(d.status);
  if(admin){$('settings').disabled=disabled;$('add').disabled=!!editing}
  const help=sim?(operate?T('Simulator · ','Туршилт · ')+duration(m.duration)+(admin&&disabled?
   T(' · Reset to change settings',' · Тохиргоог өөрчлөхийн тулд шинэчилнэ үү'):''):T('Simulation · View only','Туршилт · Зөвхөн харах')):
   (admin&&d.detail?d.detail:d.status==='offline'?T('Waiting for a valid status file.','Төлөвийн шинэ файл хүлээж байна.'):
    T('Read-only machine data','Зөвхөн харах төхөөрөмжийн мэдээлэл'));
  write('detail',help);
  const buttons=controls(d,operate),key=selected+':'+buttons.join();
  if(key!==lastActions){
   lastActions=key;
   $('actions').innerHTML=buttons.map((action,i)=>`<button type="button" data-eq-action="${action}" class="eq-button ${action==='fault'?'eq-danger':!i?'eq-primary':''}">${actions[action]}</button>`).join('');
   $('actions').onclick=ev=>{
    const action=ev.target.closest('[data-eq-action]')?.dataset.eqAction;
    if(!editing&&controls(selectedDevice(),operate).includes(action))submit({action,device:selected});
   };
  }
  hide('actions',!!editing||!buttons.length);
  const events=current.events.filter(e=>e.device===selected&&['fault','complete'].includes(e.kind));
  const signature=selected+JSON.stringify(events);
  if(signature!==lastEvents){
   lastEvents=signature;
   write('count',events.length+' · '+type[m.type]);
   $('events').innerHTML=events.map(e=>`<div class="eq-event" data-status="${e.kind}">
    <span class="eq-icon">${icon(e.kind)}</span><div><strong>${phase[e.kind]} · ${source(e.mode)}</strong>
    <small>${E(e.runId)}</small></div><time>${date(e.at,true)}</time></div>`).join('')||
     `<p>${T('Completed cycles and faults for this machine will appear here.','Энэ төхөөрөмжийн дууссан ажил болон алдааны түүх энд харагдана.')}</p>`;
  }
 }
 function updateQR(key,url,channel){
  if(lastCodes[key]===url)return;
  lastCodes[key]=url;$(key).replaceChildren();
  if(url&&!window.labPairQR?.(url,$(key),channel))write(key,T('QR unavailable. Disconnect and pair again.','QR код үүссэнгүй. Салгаад дахин холбоно уу.'));
 }
 function alerts(){
  const {phone:p,telegram:t,now}=current;
  const prefs=current.servicePrefs;
  hide('services',!prefs);
  if(prefs){
   for(const key of ['maintenance','stock']){
    const enabled=prefs[key]===true,kind=key==='stock'?'low_stock':'maintenance';
    const count=(current.serviceAlerts||[]).filter(alert=>alert.kind===kind).length;
    $('pref-'+key).setAttribute('aria-checked',String(enabled));
    const text=key==='stock'?T('At or below minimum','Доод хэмжээнд хүрсэн'):T('Due or overdue','Хугацаа болсон эсвэл хэтэрсэн');
    write('preview-'+key,enabled?text+' · '+count:T('Off','Идэвхгүй'));
   }
   write('serviceGuide',t.status==='active'?T('Enabled alerts also go to Telegram. Stock alerts include a reference, quantity and minimum.',
    'Идэвхтэй мэдэгдлийг Telegram руу илгээнэ. Нөөцийн код, тоо, доод хэмжээг харуулна.'):p.paired?
    T('Enabled alerts appear on the paired phone.','Идэвхтэй мэдэгдэл холбосон утсанд харагдана.'):
    T('Pair below to receive alerts. Choose Telegram for background notifications.',
    'Утсаа доор холбоно уу. Арын горимд мэдэгдэл авах бол Telegram сонгоно уу.'));
  }
  const list=p.addresses.join(',');
  if(lastIPs!==list){
   lastIPs=list;
   const old=$('address').value;
   $('address').innerHTML=p.addresses.map(a=>`<option value="${E(a)}">${E(a)}</option>`).join('');
   if(p.addresses.includes(old))$('address').value=old;
  }
  $('wifiTab').dataset.live=!!p.paired;
  hide('connect',p.active||!list);hide('disconnect',!p.active);
  const expiry=(Date.parse(p.expiresAt)-Date.parse(now))/1000;
  const phoneURL=p.active&&!p.paired&&expiry>0?p.url:'';
  hide('codeBox',!phoneURL);updateQR('phoneQR',phoneURL,'wifi');
  write('expiry',phoneURL?T('Expires in ','Дуусах хугацаа ')+duration(expiry):'');
   // Only display the bare test URL. The one-use fragment belongs in the QR alone.
   const bare=phoneURL&&/^http:\/\/[0-9.]+:\d+\/phone$/.test(p.testAddress)?p.testAddress:'';
   const reached=!!phoneURL&&p.pageReached;
   const stalled=!!bare&&!reached&&Date.parse(now)-Date.parse(p.startedAt)>=12000;
   hide('lanCheck',!bare);write('testAddress',bare);hide('lanHelp',!stalled);
  write('phoneState',p.paired?T('Phone paired · Live display','Утас холбогдсон · Шууд хяналт'):p.active?
    reached?T('Page reached · A preview may have opened it. Scan the QR to pair.','Хуудас нээгдлээ · Урьдчилж харсан байж болно. QR кодыг уншуулж холбоно уу.'):
    T('Waiting for the phone','Утас холбогдохыг хүлээж байна'):!list?
   T('Connect the lab computer to a private network.','Лабораторийн компьютерыг дотоод сүлжээнд холбоно уу.'):
   T('Local sharing is off','Дотоод сүлжээнд хуваалцах идэвхгүй'));
  const texts={off:T('Telegram is off','Telegram идэвхгүй'),connecting:T('Connecting to your bot…','Боттой холбогдож байна…'),
   waiting:T('Waiting for your private chat','Хувийн чат хүлээж байна'),active:T('Telegram alerts enabled','Telegram мэдэгдэл идэвхтэй'),
   error:T('Could not connect. Check your bot token and internet connection.','Холбогдсонгүй. Ботын токен болон интернетээ шалгана уу.')};
  const waiting=t.status==='waiting',show=['off','error'].includes(t.status);
  $('telegramTab').dataset.live=t.status==='active';
  if(!show)$('token').value='';
  hide('bot',!show);hide('revokeBot',t.status==='off');hide('botPair',!waiting);
  updateQR('botQR',waiting?t.link:'','telegram');
  write('botCode',waiting?'/start '+t.code:'');
  $('botState').dataset.status=t.status;
  write('botState',texts[t.status]||texts.error);
 }
 function display(data){
  if(!Array.isArray(data?.devices)||!data.devices.length||!data.devices.every(d=>validId(d.id)&&Object.hasOwn(type,d.machine?.type)))throw Error();
  if(!data.devices.some(d=>d.id===selected))selected=data.devices[0].id;
  const full=data.admin===true&&ctx.role==='admin';
  operate=data.operate===true&&(full||ctx.role==='lab');
  if(!current||full!==admin){admin=full;layout()}
  current=data;online=true;pane.dataset.offline='false';
  write('connection',T('Connected','Холбогдсон'));
  renderDevice();
  const live=data.devices.filter(d=>d.machine.mode==='file').length;
  const totals=data.totals;
  write('todayTitle',totals?T('Today in the lab','Өнөөдрийн тойм'):T('Recent lab activity','Лабораторийн сүүлийн үйл явдал'));
  write('done',totals?.complete??data.events.filter(e=>e.kind==='complete').length);
  write('faults',totals?.fault??data.events.filter(e=>e.kind==='fault').length);
  write('info',live===0?T('All machines are simulated. No physical equipment is connected.','Бүх төхөөрөмж туршилтын горимд байна. Бодит төхөөрөмж холбогдоогүй.'):
   live===data.devices.length?T('Read-only monitoring. No commands are sent to machines.','Зөвхөн хянана. Төхөөрөмжид команд илгээхгүй.'):
   T('Read-only feeds · '+live+' · Totals include simulations.',live+' төхөөрөмжийн файлыг уншиж байна. Нийт дүнд туршилт багтсан.'));
  if(admin)alerts();
 }
 function wireAdmin(){
  $('add').onclick=addEquipment;
  for(const key of ['maintenance','stock'])$('pref-'+key).onclick=()=>{
   const prefs=current.servicePrefs;
   if(!prefs||!online||busy)return;
   submit({action:'servicePrefs',maintenance:prefs.maintenance,stock:prefs.stock,[key]:!prefs[key]});
  };
  const syncMode=()=>{
   const file=$('source').value==='file';
   hide('secondsLabel',file);hide('localFile',!file);$('seconds').disabled=file;$('path').disabled=!file;
  };
  $('source').onchange=syncMode;
  $('settings').onclick=()=>{
   if(busy||!online)return;
   if(editing)return cancel();
   const d=selectedDevice(),m=d.machine;
   editing=d.id;write('configTitle',type[m.type]);$('machineName').value=m.name;
   $('source').value=m.mode;$('seconds').value=m.duration;$('path').value=m.path||'';
   syncMode();hide('config',false);$('settings').setAttribute('aria-expanded','true');
   renderDevice();$('machineName').focus();
  };
  $('cancel').onclick=cancel;
  $('config').onsubmit=e=>{
   e.preventDefault();
   if(!editing)return;
   const mode=$('source').value;
   submit({action:'configure',device:editing,type:selectedDevice().machine.type,name:$('machineName').value.trim(),mode,
    duration:Number($('seconds').value),path:mode==='file'?$('path').value.trim():''});
  };
  function channel(local){
   wifi=local;press('wifiTab',wifi);press('telegramTab',!wifi);
   hide('wifi',!wifi);hide('telegram',wifi);if(wifi)$('token').value='';
  }
  $('wifiTab').onclick=()=>channel(true);$('telegramTab').onclick=()=>channel(false);
  $('pair').onclick=()=>submit({action:'pair',address:$('address').value});
  $('disconnect').onclick=()=>submit({action:'revoke'});
  $('revokeBot').onclick=()=>submit({action:'telegramRevoke'});
  $('bot').onsubmit=e=>{
   e.preventDefault();
   if(busy||!online)return;
   const token=$('token').value.trim();$('token').value='';
   if(token)submit({action:'telegramPair',token});
  };
 }
 function cancel(){
  if(!admin)return;
  editing='';hide('config',true);$('path').value='';$('settings').setAttribute('aria-expanded','false');renderDevice();
 }
 function error(message){write('error',message);hide('error',!message)}
 function denied(e){
  if(![401,403].includes(e.status))return false;
  unmount();ctx.error(e);return true;
 }
 async function submit(body){
  if(!alive()||busy||!online||(!admin&&!controls(selectedDevice(),operate).includes(body.action)))return;
  busy=true;epoch++;error('');
  $('board').setAttribute('aria-busy','true');
  try{
   const next=await ctx.equipmentRequest(body);
   if(!alive())return;
   if(body.action==='add')selected=next.addedDevice;
   display(next);
   if(body.action==='add'){
    $('tile-'+selected)?.scrollIntoView?.({block:'nearest'});
    ctx.notice(T('Equipment added','Төхөөрөмж нэмэгдлээ'));
   }
   if(body.action==='servicePrefs')ctx.notice(T('Alert settings saved','Мэдэгдлийн тохиргоог хадгаллаа'));
   if(body.action==='configure'){cancel();ctx.notice(T('Machine settings saved','Төхөөрөмжийн тохиргоог хадгаллаа'))}
  }catch(e){
   if(!alive()||denied(e))return;
   if(body.action==='add')throw e.status?e:Error(T('Unable to confirm. Check the equipment list before retrying.',
    'Баталгаажуулж чадсангүй. Дахин оролдохоос өмнө жагсаалтыг шалгана уу.'));
   const message=body.action==='telegramPair'?T('Check the dedicated bot token and try again.','Ботын токеныг шалгаад дахин оролдоно уу.'):
    e.status?e.message:T('Check the machine status before trying again.','Дахин оролдохоос өмнө төхөөрөмжийн төлөвийг шалгана уу.');
   error(message);ctx.notice(message);
  }finally{busy=false;if(alive())$('board').removeAttribute('aria-busy')}
 }
 async function poll(){
  if(!alive()||busy||polling||document.hidden)return;
  polling=true;
  const stamp=epoch;
  try{
   const data=await ctx.equipmentRequest();
   if(!alive()||stamp!==epoch)return;
   if(!online)error('');
   display(data);
  }catch(e){
   if(!alive()||stamp!==epoch||denied(e))return;
   online=false;pane.dataset.offline='true';
   write('connection',T('Disconnected','Холболт тасарлаа'));
   error(T('Monitor unavailable. Readings may be outdated. Retrying…','Холболт тасарсан тул мэдээлэл хуучирсан байж болно. Дахин холбогдож байна…'));
   if(admin){
    hide('codeBox',true);hide('botPair',true);updateQR('botQR','');updateQR('phoneQR','');write('botCode','');
   }
  }finally{polling=false}
 }
 const interval=setInterval(poll,1500);
 document.addEventListener('visibilitychange',poll);
 dispose=()=>{
  stopped=true;epoch++;clearInterval(interval);document.removeEventListener('visibilitychange',poll);
  if($('token'))$('token').value='';
  if(addDialog?.open)addDialog.close();
  current=null;lastCodes={};pane.remove();
 };
 return poll();
}
window.OyudentEquipment={mount,unmount};
})(window);
