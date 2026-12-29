"use strict";
// The reference lives in a separate coordinate system. Never attach these
// positions or labels to a CBCT, oral mesh, patient chart or export.
const HeadAtlas = (() => {
  function unpack(data, tooth = null) {
    const bytes=fflate.inflateSync(Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0)));
    const words=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
    const signed=new Int16Array(bytes.buffer,bytes.byteOffset,words.length);
    const selected=name=>tooth===null || name.endsWith("-"+tooth);
    let n=0,t=0;
    for(const [name,v,f] of data.parts)if(selected(name)){ n+=v;t+=f; }
    if(!n || !t)throw Error("Requested structure is unavailable.");
    const pos=new Float32Array(n*3),idx=new Uint32Array(t),sections=[];
    let p=0,vertex=0,start=0;
    for(const [name,v,f,source] of data.parts){
      if(!selected(name)){p+=v*3+f;continue;}
      sections.push({name,source,vertex,start});
      for(let i=0;i<v*3;i++)pos[3*vertex+i]=signed[p++]/100;
      for(let i=0;i<f;i++){
        const local=words[p++];
        if(local>=v)throw Error("Invalid atlas geometry.");
        idx[start+i]=vertex+local;
      }
      vertex+=v;start+=f;
    }
    if(p!==words.length)throw Error("Incomplete atlas.");
    return {...Surface.fromTriangles(pos,idx,[255,255,255]),sections};
  }

  const labels={
    nerves:["Dental nerves","Шүдний мэдрэл"], cranial:["Cranial nerves","Гавлын мэдрэл"],
    vessels:["Arteries","Артери"], veins:["Veins","Вен"], canals:["Mandibular canals","Эрүүний суваг"],
    jaws:["Jawbones","Эрүүний яс"], skull:["Skull & face","Гавал, нүүрний яс"],
    upper:["Upper teeth","Дээд шүд"], lower:["Lower teeth","Доод шүд"],
    tissue:["Gingiva","Буйл"], muscles:["Muscles","Булчин"], joints:["Jaw joints","Эрүүний үе"],
    sinus:["Sinuses & airway","Дайвар хөндий, амьсгалын зам"],
    oral:["Registered scans","Тааруулсан загвар"], cbct:["CBCT surface","CBCT гадаргуу"],
    restorations:["Restorations","Сэргээх хийц"], outer:["Hard tissues","Хатуу эд"],
    pulp:["Pulp & canals","Зөөлц, суваг"], ligament:["Periodontium","Тулгуур эд"],
  };
  const anatomyNames={
    "inferior-alveolar-nerve":["Inferior alveolar nerve","Доод цулцангийн мэдрэл"],
    "maxillary-nerve":["Maxillary nerve · V2","Дээд эрүүний мэдрэл · V2"],
    "mandibular-nerve":["Mandibular nerve · V3","Доод эрүүний мэдрэл · V3"],
    "ophthalmic-nerve":["Ophthalmic nerve · V1","Нүдний мэдрэл · V1"],
    "trigeminal-nerve":["Trigeminal nerve · V","Гурвалсан мэдрэл · V"],
    "facial-nerve":["Facial nerve · VII","Нүүрний мэдрэл · VII"],
    "mental-nerve":["Mental nerve","Оочийн мэдрэл"],
    "lingual-nerve":["Lingual nerve","Хэлний мэдрэл"],
    "buccal-nerve":["Buccal nerve","Хацрын мэдрэл"],
    "infraorbital-nerve":["Infraorbital nerve","Ухархайн доорх мэдрэл"],
    "incisive-nerve":["Incisive nerve","Үүдэн шүдний мэдрэл"],
    "mandibular-canal":["Mandibular canal","Эрүүний суваг"],
    "mandible-body":["Mandible","Доод эрүү"], maxilla:["Maxilla","Дээд эрүү"],
    "maxillary-sinus":["Maxillary sinus","Гайморын хөндий"],
    "frontal-sinus":["Frontal sinus","Духны хөндий"],
    "sphenoidal-sinus":["Sphenoidal sinus","Шаантаг ясны хөндий"],
    "mandibular-condyle":["Mandibular condyle","Эрүүний үений толгой"],
    "articular-disc":["Articular disc","Үений жийргэвч"],
    "articular-fossa":["Mandibular fossa","Үений хонхор"],
    "gingiva-upper":["Upper gingiva","Дээд буйл"],"gingiva-lower":["Lower gingiva","Доод буйл"],
    "masseter-superficial":["Superficial masseter","Зажлуурын булчин, өнгөц"],
    "masseter-deep":["Deep masseter","Зажлуурын булчин, гүн"],
    temporalis:["Temporalis","Чамархайн булчин"],
    "facial-artery":["Facial artery","Нүүрний артери"],"facial-vein":["Facial vein","Нүүрний вен"],
    "maxillary-artery":["Maxillary artery","Эрүүний артери"],
    "external-carotid-artery":["External carotid artery","Гүрээний гадна артери"],
    "internal-jugular-vein":["Internal jugular vein","Гүрээний дотор вен"],
    enamel:["Enamel","Паалан"],"dentin-coronal":["Coronal dentin","Сурвалж бус тугалмай"],
    "dentin-radicular":["Root dentin","Сурвалжийн тугалмай"],cementum:["Cementum","Цемент"],
    pdl:["Periodontal ligament","Шүдний холбоос"],"pulp-chamber":["Pulp chamber","Зөөлцийн хөндий"],
    "frontal-bone":["Frontal bone","Духны яс"],"zygomatic-bone":["Zygomatic bone","Шанаа яс"],
    "temporal-bone":["Temporal bone","Чамархайн яс"],"nasal-bone":["Nasal bone","Хамрын яс"],
    "parietal-bone":["Parietal bone","Зулайн яс"],"occipital-bone":["Occipital bone","Дагзны яс"],
  };
  function classify(key) {
    if(key.startsWith("tooth-"))return Number(key.slice(6))<30?"upper":"lower";
    if(/(artery)$/.test(key))return "vessels";
    if(/(vein|plexus)$/.test(key))return "veins";
    if(/^(facial-|vagus|glossopharyngeal|hypoglossal|ophthalmic)/.test(key))return "cranial";
    if(key.endsWith("nerve"))return "nerves";
    if(key==="mandibular-canal")return "canals";
    if(key.endsWith("sinus"))return "sinus";
    if(/^(articular|mandibular-condyle)/.test(key))return "joints";
    if(key.startsWith("gingiva"))return "tissue";
    if(/^(maxill|mandib)/.test(key))return "jaws";
    if(/bone|vomer|concha/.test(key))return "skull";
    if(/^(enamel|dentin|cementum)/.test(key))return "outer";
    if(/^(pulp|canal-)/.test(key))return "pulp";
    if(key==="pdl")return "ligament";
    return "muscles";
  }
  const colors={nerves:"#ffd348",cranial:"#ffa936",canals:"#45dbc9",vessels:"#ff5655",veins:"#549aff",
    jaws:"#ead2b0",skull:"#d2c6b8",upper:"#fff9e9",lower:"#fff9e9",tissue:"#eb847d",muscles:"#cb6259",
    joints:"#80decf",sinus:"#62c4ff",oral:"#51ded3",cbct:"#e8d8c6",restorations:"#b7afff",
    outer:"#ffdf9f",pulp:"#ff5455",ligament:"#6df0d8"};
  const highlights={"inferior-alveolar-nerve":"#ffbf19","mental-nerve":"#fff080","lingual-nerve":"#ff993c",
    "mandibular-nerve":"#ffc13d","infraorbital-nerve":"#ffe777", "mandibular-condyle":"#e9c59b",
    "articular-fossa":"#dfceb1",temporalis:"#db7563",enamel:"#fffbee",cementum:"#eeb673",
    "pulp-chamber":"#fe6866","oral-lower":"#ab9bff","cbct-1":"#ffcda3","cbct-2":"#fbedd7"};
  const priority={nerves:10,cranial:10,vessels:9,veins:9,pulp:10,canals:8,sinus:7,joints:6,upper:6,lower:6,
    jaws:4,skull:3,muscles:2,oral:2,tissue:1,ligament:1,outer:3};
  function describe(s,mode,mn=false){
    const lang=mn?1:0;
    let key=s.name.replace(/-(left|right)$/,"");
    if(mode==="tooth")key=key.replace(/-\d\d$/,"");
    let group=classify(key),title,color;
    if(mode==="case"){
      if(key==="condyle-region"){
        group="joints";
        title=mn?"Үений толгойн бүс":"Condyle region";
        color=s.name.endsWith("-left")?"#58dbc8":"#ffb658";
      }else if(key.startsWith("ai-")){
        const id=Number(key.slice(3)),m=AnatomyAI.material(id);
        group=id<=2?"jaws":id<=4?"canals":id<=7?"sinus":id<=10?"restorations":id<=26?"upper":"lower";
        title=m.title;color=m.color;
        if(id===3||id===4)color=id===3?"#ffd144":"#ff932a";
        if(id>=11)key="tooth-"+ToothAI.fdi(id-10);
      }else if(key.startsWith("oral-")){
        group="oral";title=key==="oral-upper"?(mn?"Дээд амны скан":"Upper oral scan"):(mn?"Доод амны скан":"Lower oral scan");
      }else{
        group="cbct";title=[["Other surface","Бусад гадаргуу"],["Lower region","Доод хэсэг"],["Upper region","Дээд хэсэг"]][+key.slice(-1)][lang];
      }
    }
    const fdi=key.startsWith("tooth-")?Number(key.slice(6)):null;
    if(!title && fdi)title=(mn?"Шүд ":"Tooth ")+fdi;
    if(!title)title=anatomyNames[key]?.[lang] || key.replace(/^canal-(.*)$/,"$1 canal").replaceAll("-"," ").replace(/^./,c=>c.toUpperCase());
    const side=/-left$/.test(s.name)?"L":/-right$/.test(s.name)?"R":"";
    if(side)title+=" · "+(mn?(side==="L"?"Зүүн":"Баруун"):side);
    color ||= highlights[key] || colors[group];
    Object.assign(s,{key,group,title,fdi,side,id:priority[group]||3,defaultColor:color});
    paint(s,color);
  }
  function paint(s,color){
    s.color=color;s.rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
  }
  const views={
    head:{skull:.78,jaws:.42,upper:1,lower:1,nerves:1,cranial:1,joints:.7,sinus:.24},
    dental:{skull:.12,jaws:.28,upper:.74,lower:.74,nerves:1,joints:.35},
    blood:{skull:.16,jaws:.26,upper:.65,lower:.65,vessels:1,veins:1},
    muscle:{skull:.68,jaws:.8,upper:1,lower:1,joints:1,muscles:.87},
    airway:{skull:.21,jaws:.3,upper:.7,lower:.45,sinus:1},
    teeth:{upper:1,lower:1,tissue:.25,jaws:.09},
    study:{cbct:1,jaws:.32,upper:1,lower:1,canals:1,sinus:.32,restorations:1,oral:.55},
    channel:{cbct:.22,jaws:.22,upper:.18,lower:.48,canals:1,oral:.15},
    tmj:{cbct:.56,jaws:.56,joints:1},
    scans:{cbct:.27,jaws:.16,upper:.45,lower:.45,oral:1},
    through:{outer:.24,ligament:.10,pulp:1},whole:{outer:1,pulp:1},
    roots:{pulp:1,outer:.07},all:Object.fromEntries(Object.keys(labels).map(k=>[k,1])),
  };
  function preset(model,name){
    for(const s of model.sections){
      const a=views[name][s.group]||0;
      s.visible=a>0;s.alpha=a||1;
    }
  }
  return {unpack,labels,describe,paint,preset,views};
})();
if(typeof module!=="undefined")module.exports=HeadAtlas;
