/* Each destination appears once in the role-aware bottom dock.
   Home contains tasks, upcoming visits and live conditions. */
((root)=>{
'use strict';
const glyphs={
 deskPayments:'M3 5h18v14H3zM3 10h18M7 15h4M15 15h2',
 deskMessages:'M3 4h18v13H9l-5 4v-4H3zM7 9h10M7 13h6',
 deskShift:'M5 5h14v16H5zM9 3h6v4H9zM8 12h8M8 16h5',
 deskReports:'M4 3v17h17M8 15v-4m5 4V5m5 10V8',
 ortho:'M2 11q10 4 20 0M3 8l4 1v6l-4-1zM10 10h4v6h-4zM21 8l-4 1v6l4-1zM4 4q8 4 16 0M4 18q8 4 16 0',
 frontdesk:'M3 16h18M4 20h16M6 16v-2a6 6 0 1 1 12 0v2M12 8V4m-2 0h4',
 reporting:'M5 21h14V8l-5-5H5zM14 3v5h5M8 12h5m-5 4h3m3-1 1.5 1.5 2.5-3',
 more:'M5 12h.01m6.99 0h.01m6.99 0h.01M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2M19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
 care:'M14 3a6 6 0 0 0-6 8L3 16a3.5 3.5 0 0 0 5 5l5-5a6 6 0 0 0 8-7l-4 4-5-5 4-4Z M5.8 18.2h.1',
 supply:'M3 8l9 5 9-5M12 13v9l-9-5V8l9-5 3 1.7M21 12v5l-9 5M7.5 5.5l9 5 M20 2v6m-3-3h6',
 chairs:'M4 5v6q0 4 4 4h8m-8 0v4m-3 2h12M8 8l3 3h7l3 4M5 4l3 4M16 8V4h4v2',
 secretary:'M20 14a3 3 0 0 1-3 3H9l-5 4V7a3 3 0 0 1 3-3h6m4-2q0 5-5 5 5 0 5 5 0-5 5-5-5 0-5-5M8 13h3',
 agenda:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
 moveVisit:'M3 12a9 9 0 1 1 3 6.7L3 16m0 5v-5h5M12 7v5l4 2',
 equipment:'M3 5q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2ZM6 7h9v9H6zM18 7v2m0 4v2M6 20v2m12-2v2',
 register:'M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 8v6m-3-3h6',
 book:'M20 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6M7 2v4m9-4v4M3 9h17m-3 4v8m-4-4h8',
 flow:'M8 5h12M8 12h8M8 19h3M3 5h.2M3 12h.2M3 19h.2M15 18l2 2 5-6',
 workforce:'M9 6V4q0-2 2-2h2q2 0 2 2v2M4 6h16q2 0 2 2v11q0 2-2 2H4q-2 0-2-2V8q0-2 2-2ZM2 10q10 6 20 0M12 12v3',
 shifts:'M12 3a9 9 0 1 0 9 9M12 7v5l3 2M16 4h5v5M21 4l-5 5',
 billing:'M4 6l13-3v4M20 7H5a2 2 0 0 1 0-4M3 5v14a2 2 0 0 0 2 2h15V7M20 11h-4a3 3 0 0 0 0 6h4M16 14h.1',
 stock:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5V13',
 lab:'M9 3h6M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M7 14q3-2 5 0t5 0',
 review:'M3 4h15M3 10h9M3 16h5M15 17l2 2 5-7',
 back:'M19 12H5m6-6-6 6 6 6',
 files:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2Z',
 plans:'M9 4H5v17h14V4h-4M9 2h6v4H9zM9 11h6m-6 5h5'
};
// A specialty selects a shortcut, never a permission. Keep free-form profiles usable.
const shortcuts=[
 {id:'ortho',icon:'ortho',label:['Ortho Studio','Гажиг заслын студи'],name:['Orthodontics','Гажиг засал'],
  match:/^(?:ortho|orthodontics?|orthodontist|orthodontology|(?:шүдний |нүүр амны )?гажиг зас(?:ал|лын))(?: |$)/u},
 {id:'cad',icon:'cad',label:['Oyudent CAD','Oyudent CAD'],name:['Prosthodontics','Согог засал'],
  match:/^(?:prostho|prosthodontics?|prosthodontist|restorative|(?:шүдний |нүүр амны )?согог зас(?:ал|лын)|шүд сэргээх|нөхөн сэргээх)(?: |$)/u},
 {id:'jaw',icon:'camera',label:['Jaw Studio','Эрүүний хөдөлгөөн'],name:['TMJ / TMD','Эрүүний үе'],
  match:/^(?:tmj|tmd|temporomandibular|gnathology|gnathologist|(?:чамархай )?эрүүний үе(?:ний)?)(?: |$)/u},
 {id:'smile',icon:'smile',label:['Smile AI','Инээмсэглэл AI'],name:['Cosmetic dentistry','Гоо сайхны шүдний эмчилгээ'],
  match:/^(?:cosmetic|aesthetic|esthetic|smile design|(?:шүдний )?гоо сайх(?:ан|ны))(?: |$)/u}
];
function specialtyShortcut(value){
 if(typeof value!=='string')return null;
 const normalized=value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 return shortcuts.find(s=>s.match.test(normalized))||null;
}
function specialtyOptions(T){
 return [T('General dentistry','Ерөнхий шүдний эмчилгээ'),...shortcuts.map(s=>T(...s.name))];
}
function workspace(role,linked,tabs,T,hasEquipment=false,hasCare=false,hasSupply=false,hasFinance=false,hasHR=false,hasDesk=false,hasReporting=false,specialty='',receptionTools=false){
 const titles={
  admin:T('Clinic overview','Эмнэлгийн тойм'),doctor:T('Dentist','Шүдний эмч'),
  reception:T('Reception','Хүлээн авах'),billing:T('Finance','Санхүү'),
  stock:T('Inventory','Агуулах'),lab:T('Laboratory','Лаборатори')
 };
 const admin=role==='admin',clinical=admin||role==='doctor'&&!!linked,desk=admin||role==='reception';
 const allowed=clinical||desk||['billing','stock','lab'].includes(role);
 const liveDesk=desk&&hasDesk&&receptionTools,deskOnly=liveDesk&&!admin;
 const names=deskOnly?{}:{overview:T('Home','Нүүр')};
 if(desk&&hasDesk)names.frontdesk=deskOnly?T('Today','Өнөөдөр'):T('Front desk','Хүлээн авах');
 if(clinical||desk||role==='billing')names.patients=T('All patients','Бүх үйлчлүүлэгч');
 if(desk||clinical)names.appointments=deskOnly?T('Booking','Цаг захиалга'):T('Schedule','Хуваарь');
 if(liveDesk){
  names.deskPayments=deskOnly?T('Payments','Төлбөр'):T('Checkout','Тооцоо');
  names.deskMessages=T('Messages','Зурвас');
  names.deskReports=T('Reports','Тайлан');
 }
 const shortcut=role==='doctor'&&clinical?specialtyShortcut(specialty):null;
 if(shortcut)names.specialty=T(...shortcut.label);
 if(admin&&hasReporting)names.reporting=T('Health reports','ЭМ тайлан');
 if(clinical)names.studios=T('Dental studios','Шүдний студи');
 if(clinical||role==='lab')names.passports=T('Passports','Паспорт');
 const departments={
  appointments:[T('Patient flow','Үзлэгийн явц'),'flow'],
  workforce:[T('Staff & pay','Ажилтан, цалин'),'workforce'],
  shifts:[T('Attendance','Ирц, ээлж'),'shifts'],
  billing:[T('Payments','Төлбөр'),'billing'],
  stock:[T('Stock lots','Нөөцийн цуврал'),'stock'],
  lab:[T('Lab cases','Лабораторийн ажил'),'lab']
 };
 const finance=hasFinance&&(admin||role==='billing')&&tabs.includes('billing');
 if(finance)names.finance=T('Finance','Санхүү');
 const hr=admin&&hasHR;
 if(hr)names.hr=T('HR','Хүний нөөц');
 const dentist=role==='doctor'&&clinical;
 const supply=hasSupply&&(names.frontdesk||tabs.includes('stock')&&(admin||role==='stock'));
 // Keep the clinical workspace independent of services advertised by older hosts.
 const own=allowed?tabs.filter(k=>Object.hasOwn(departments,k)&&!((dentist||names.frontdesk)&&k==='appointments')&&
  !(dentist&&k!=='lab')&&
  !(finance&&k==='billing')&&!(hr&&['workforce','shifts'].includes(k))):[];
 if(own.length)names.operations=own.length===1?departments[own[0]][0]:T('Operations','Үйл ажиллагаа');
 if(hasEquipment&&(admin||role==='lab')){
  names.equipment=T('Equipment','Төхөөрөмж');
  if(hasCare)names.care=T('Equipment Care','Засвар үйлчилгээ');
 }
 if(supply)names.supply=T('Smart Supply','Ухаалаг хангамж');
 if(names.frontdesk)names.deskShift=T('Shift handover','Ээлж хүлээлцэх');
 if(admin)names.assistants=T('Branch summary','Салбарын тойм');
 names.settings=T('Settings','Тохиргоо');
 return {names,departments:own,deskOnly,title:allowed?titles[role]:names.overview,
  studioId:shortcut?.id,studioIcon:shortcut?.icon,
  badge:admin?T('Administrator','Удирдлага'):titles[role]||'',
  navIcon:own.length===1?departments[own[0]][1]:'operations'};
}
function dock(model,section,width,{E,T},icon){
 // Nested destinations keep their parent active without adding a second menu entry.
 const parents=model.names.frontdesk&&!model.names.deskMessages?{supply:'frontdesk',deskShift:'frontdesk'}:{};
 const active=parents[section]||section;
 const keys=Object.keys(model.names).filter(k=>k!=='settings'&&!Object.hasOwn(parents,k));
 const limit=Math.min(model.deskOnly?6:Infinity,Math.max(4,Math.floor((width-44)/113)));
 const priority=model.deskOnly?['frontdesk','appointments','patients','deskPayments','deskMessages','deskShift','supply','deskReports']:
  model.studioId?['overview','patients','specialty','appointments','studios','operations']:
  ['overview','frontdesk','patients','appointments','reporting','finance','hr','studios','equipment','care','supply','operations'];
 const compact=keys.length>limit;
 const primary=compact?Array.from(new Set([...priority.filter(k=>keys.includes(k)),...keys])).slice(0,limit-1):keys;
 const overflow=[...new Set([...(model.deskOnly?priority:[]),...keys])].filter(k=>keys.includes(k)&&!primary.includes(k));
 const item=k=>{
  const label=E(model.names[k]),selected=active===k;
  if(k==='specialty')return '<button type="button" data-do="specialty" data-id="specialty" aria-haspopup="dialog" title="'+label+'">'+
   icon(model.studioIcon)+'<span>'+label+'</span></button>';
  return '<button type="button" data-do="nav" data-id="'+k+'" title="'+label+'"'+
   (selected?' aria-current="page"':'')+'>'+icon(k==='operations'?model.navIcon:k==='finance'?'billing':k==='hr'?'workforce':k)+'<span>'+label+'</span></button>';
 };
 const more=!overflow.length?'':'<button type="button" id="dockToggle" data-do="more" aria-controls="dockExtra" aria-expanded="false"'+
  (overflow.includes(active)?' class="has-current"':'')+'>'+icon('more')+'<span>'+T('More','Бусад')+'</span></button>'+
  '<div id="dockExtra" hidden>'+overflow.map(item).join('')+'</div>';
 return primary.map(item).join('')+more;
}
function home(model,ctx,icon){
 const {T,E,mn,now,role}=ctx;
 const today=now.toLocaleDateString(mn?'mn-MN':'en-GB',{weekday:'long',day:'numeric',month:'long'});
 const action=(key,glyph,label,id='')=>'<button type="button" class="hbtn hero-action" data-do="'+key+'" data-id="'+id+'">'+icon(glyph)+label+'</button>';
 const desk=role==='admin'||role==='reception';
 const quick=model.names.appointments?
  action('new','register',T('Register','Бүртгэх'))+(desk?action('book','book',T('Book visit','Цаг өгөх')):'')+
  action('chairView','chairs',T('3D chairs','3D сандал'),'map')+action('secretary','secretary',T('AI Secretary','AI нарийн бичиг')):'';
 const notice=(key,glyph,id)=>'<button type="button" class="condition" data-do="condition" data-id="'+key+'">'+
  icon(glyph)+'<span id="'+id+'">'+T('Checking…','Шалгаж байна…')+'</span>'+icon('arrow')+'</button>';
 const services=model.names.equipment||model.names.supply?'<section class="lab-strip" id="labStrip" aria-label="'+T('Service status','Үйлчилгээний төлөв')+'">'+
  (model.names.equipment?'<div id="labReading">'+T('Checking machines…','Төхөөрөмж шалгаж байна…')+'</div>':'')+
  (model.names.care?notice('care','care','careCount'):'')+
  (model.names.supply?notice('supply','supply','supplyCount'):'')+'</section>':'';
 return '<div class="home-title hospital-hero"><div><p>'+E(today)+'</p><h1>'+E(model.title)+'</h1></div>'+
  (quick?'<div class="quick-actions">'+quick+'</div>':'')+'</div>'+services;
}
const api={workspace,home,glyphs,dock,specialtyShortcut,specialtyOptions};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.OyudentLauncher=api;
})(globalThis);
