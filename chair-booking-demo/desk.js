((root)=>{
'use strict';
const $=id=>document.getElementById(id);
let ctx,web,history=[],lastLanguage=null,lastDays='',lastData=null;
function node(tag,cls,text){
 const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
}
function action(text,fn,cls){
 const b=node('button',cls,text);b.type='button';b.onclick=fn;return b;
}
function bubble(msg,who){
 const box=node('div','message '+who);
 if(who==='reply'){
  const n=node('span','bot');n.innerHTML=ctx.svg('spark');box.append(n);
 }
 const text=node('div','chatText',msg);box.append(text);$('chatLog').append(box);
 return text;
}
function proposal(host,request){
 const {room,doctor,day,start,service}=request;
 const card=action('',()=>{$('secretaryPane').close();ctx.propose(request)},'proposal');
 const time=node('strong','',ctx.clock(start)+' – '+ctx.clock(start+ctx.service(service).duration));
 const body=node('div');body.append(time,node('small','',ctx.calendar(day)),
  node('small','',ctx.label(ctx.dentist(doctor))+' · '+ctx.roomLabel(room)));
 const more=node('i');more.innerHTML=ctx.svg('arrow');card.append(body,more);host.append(card);
}
function reply(entry){
 const {T}=ctx;
 bubble(entry.query,'mine');
 const response=bubble(entry.answer.text,'reply');
 for(const r of entry.answer.options)proposal(response,r);
 if(entry.answer.intent==='bookings'){
  response.append(action(T('Manage bookings','Захиалга удирдах'),()=>{
   $('secretaryPane').close();ctx.bookings();
  },'manage'));
 }
}
function welcome(){
 const log=$('chatLog'),{T}=ctx;
 log.replaceChildren();
 bubble(T('I can find a chair, check a dentist’s schedule or show your bookings. What time works for you?',
 'Би сул сандал, эмчийн хуваарь эсвэл захиалгыг тань шалгана. Танд аль цаг тохиромжтой вэ?'),'reply');
 if(ctx.get().updating)bubble(T('You are changing an existing visit. Any time you select will be reviewed as a replacement.','Та захиалгын цаг сольж байна. Сонгосон цагийг хадгалахаас өмнө шалгана.'),'reply');
 history.forEach(reply);
 const choices=[
  [T('Cleaning tomorrow','Маргааш цэвэрлэгээ'),T('Earliest cleaning tomorrow morning','Өглөө хамгийн эрт маргааш шүд цэвэрлэх')],
  [T('Dr. Anu at 10','Ану эмч 10 цагт'),T('Consultation with Dr. Anu tomorrow at 10 am','Маргааш 10:00 цагт Ану эмчид зөвлөгөө авах')],
  [T('My visits','Миний захиалга'),T('My bookings','Миний захиалгууд')],
  [T('Chair usage','Ачаалал'),T('How busy is tomorrow?','Маргааш хэр ачаалалтай вэ?')]
 ];
 $('questions').replaceChildren(...choices.map(([title,q])=>action(title,()=>ask(q),'quick')));
 const placeholder=T('Ask about a visit…','Цаг захиалгын талаар асуух…');
 $('prompt').placeholder=placeholder;$('prompt').setAttribute('aria-label',placeholder);
 log.scrollTop=log.scrollHeight;
}
function ask(value){
 const input=value.trim();if(!input)return;
 const {mn,state,bookings,updating}=ctx.get();
 const result=root.ClinicSecretary.ask(input,{mn,state,bookings:updating?bookings.filter(r=>r.id!==updating):bookings,today:ctx.dayKey(new Date())});
 const entry={query:input,answer:result};history.push(entry);
 if(history.length>12){history.shift();welcome()}else reply(entry);
 $('prompt').value='';
 const log=$('chatLog');log.scrollTop=log.scrollHeight;
 $('prompt').focus();
}
function open(){
 if(ctx.dialog.open)return;
 const pane=$('secretaryPane');
 if(!pane.open)pane.showModal();
 welcome();$('prompt').focus();
}
function updateDays(){
 const {T,dayKey}=ctx,{state:{day},mn}=ctx.get();
 const today=dayKey(new Date()),k=[day,mn,today].join('/');
 if(k===lastDays)return;lastDays=k;
 const adjacent=(key,offset)=>{
  const d=new Date(key+'T12:00:00');d.setDate(d.getDate()+offset);return d;
 };
 const strip=$('days'),base=day>=today&&day<=dayKey(adjacent(today,4))?today:day;
 const step=(id,offset,icon,title)=>{
  const d=adjacent(day,offset);
  const b=action('',()=>ctx.chooseDay(dayKey(d)),'day-step');
  b.innerHTML=ctx.svg(icon);b.title=title;b.setAttribute('aria-label',title);b.id=id;
  b.disabled=d.getFullYear()<=0||d.getFullYear()>9999;return b;
 };
 const prev=step('earlier',-1,'arrow',T('Previous day','Өмнөх өдөр'));
 const next=step('later',1,'arrow',T('Next day','Дараах өдөр'));
 strip.replaceChildren(prev);
 for(let i=0;i<5;i++){
  const date=adjacent(base,i);if(date.getFullYear()>9999)continue;
  const value=dayKey(date);
  const title=value===today?T('Today','Өнөөдөр'):date.toLocaleDateString(mn?'mn-MN':'en-GB',{weekday:'short'});
  const b=action('',()=>ctx.chooseDay(value),'day');
  b.append(node('span','',title),node('b','',String(date.getDate())));
  b.setAttribute('aria-pressed',day===value);b.setAttribute('aria-label',ctx.calendar(value));strip.append(b);
 }
 strip.append(next);
 if(base!==today)strip.append(action(T('Today','Өнөөдөр'),()=>ctx.chooseDay(today),'today'));
}
function lab(s){
 if(s?.kind!=='equipment')return;
 lastData=s;
 const {T}=ctx;
 const captions={closed:T('Open monitor','Самбар нээх'),error:T('Unavailable','Идэвхгүй'),offline:T('No reading','Мэдээлэл алга'),
  running:T('Running','Ажиллаж байна'),idle:T('Ready','Бэлэн'),paused:T('Paused','Түр зогссон'),
  complete:T('Complete','Дууссан'),fault:T('Fault','Алдаа')};
 if(!Object.hasOwn(captions,s.status))return;
 const percent=Math.max(0,Math.min(100,Number(s.progress)||0));
 const device=({mill:T('Mill','Фрезер'),printer:T('Printer','Хэвлэгч'),furnace:T('Furnace','Зуух')})[s.device];
 const label=s.status==='running'&&s.runningCount>1?s.runningCount+T(' running',' ажиллаж байна'):
  s.status==='fault'&&s.faultCount>1?s.faultCount+T(' faults',' алдаа'):
  s.status==='offline'&&s.offlineCount>1?s.offlineCount+T(' offline',' холболтгүй'):
  device&&s.status!=='idle'?device+' · '+captions[s.status]:captions[s.status];
 const title=(s.mode==='simulation'?T('Demo · ','Туршилт · '):'')+label+(s.status==='running'?' '+Math.round(percent)+'%':'');
 $('labSummary').hidden=false;
 $('labSummary').dataset.phase=s.status;
 $('labStatus').textContent=title;$('labProgress').style.width=percent+'%';
 $('openLab').dataset.phase=s.status;$('openLab').title=title;
}
function attach(context){
 ctx=context;
 const theme='oyudent.chairs.theme';
 try{document.body.dataset.theme=localStorage.getItem(theme)==='dark'?'dark':'light'}catch{}
 $('promptForm').onsubmit=e=>{e.preventDefault();ask($('prompt').value)};
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='j'){e.preventDefault();open()}
 });
 document.addEventListener('click',e=>{
  const a=e.target.closest('[data-action]')?.dataset.action;
  switch(a){
   case 'assistant':open();break;
   case 'secClear':history=[];welcome();$('prompt').value='';$('prompt').focus();break;
   case 'secClose':$('secretaryPane').close();break;
   case 'equipment':if(web)web.postMessage('equipment:open');else ctx.equipmentHelp();break;
   case 'theme':{
    const v=document.body.dataset.theme==='dark'?'light':'dark';
    document.body.dataset.theme=v;try{localStorage.setItem(theme,v)}catch{}break;
   }
  }
 });
 web=root.chrome?.webview;
 if(web){
  web.addEventListener('message',e=>{
   if(e.data?.kind==='equipment'&&e.data.status==='error')ctx.equipmentHelp();
   lab(e.data);
  });
  const check=()=>{if(!document.hidden)web.postMessage('equipment:status')};
  check();setInterval(check,4000);document.addEventListener('visibilitychange',check);
 }
}
function refresh(){
 if(!ctx)return;
 const {mn}=ctx.get();
 if(lastLanguage!==mn){
  lastLanguage=mn;if(lastData)lab(lastData);
 }
 updateDays();
}
root.ClinicDesk={attach,refresh};
})(window);
