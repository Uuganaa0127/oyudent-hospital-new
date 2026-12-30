"use strict";
// Keep the current study mounted. The overlay receives only the requested UI
// language. No chart, face image or login data is read from a studio.
(() => {
  const base=new URL('.',document.currentScript.src);
  let overlay=null;
  const isJaw=!!document.querySelector('.scanHeader');
  function show(button,mn){
    if(overlay||!button.isConnected)return;
    const studio=button.ownerDocument.defaultView;
    const host=button.ownerDocument.getElementById('rimOpen')||button;
    // Suspend live video while its preview is covered. Do not switch
    // studies, reset landmarks or restart the camera on dismissal.
    for(const fn of ['stopVideo','stopCamera','stopPlay']){
      if(typeof studio[fn]==='function')studio[fn]();
    }
    const dialog=document.createElement('dialog');
    overlay=dialog;
    dialog.id='oyudent-rim-overlay';
    dialog.setAttribute('aria-label',mn?'Хоршилтын хавтгай':'Rim alignment');
    dialog.style.cssText='position:fixed;inset:0;box-sizing:border-box;margin:auto;padding:0;width:100vw;height:100%;max-width:none;max-height:none;background:#eff3f9;overflow:hidden;border:none;border-radius:0;z-index:2147483600';
    const frame=document.createElement('iframe');
    frame.title=dialog.getAttribute('aria-label');
    frame.referrerPolicy='no-referrer';
    frame.allow="camera 'none'; microphone 'none'; geolocation 'none'";
    frame.style.cssText='display:block;border:0;width:100%;height:100%;margin:0';
    const url=new URL('rim.html',base);
    if(mn)url.hash='mn';
    frame.src=url.href;
    dialog.append(frame);document.body.append(dialog);
    const fallback=document.createElement('button');
    fallback.textContent=mn?'Хаах':'Close';
    fallback.style.cssText='position:absolute;right:12px;top:12px;z-index:10;background:#164884;color:white;border:none;padding:12px;border-radius:8px';
    fallback.onclick=()=>dialog.close();
    dialog.append(fallback);
    let ready=false;
    const message=e=>{
      if(e.origin!==location.origin||e.source!==frame.contentWindow)return;
      if(e.data?.type==='oyudent-close-rim')dialog.close();
      if(e.data?.type==='oyudent-rim-ready'){
        ready=true;fallback.remove();
      }
    };
    window.addEventListener('message',message);
    dialog.addEventListener('cancel',e=>{
      if(ready){
        e.preventDefault();frame.contentWindow?.postMessage({type:'oyudent-request-close-rim'},location.origin);
      }
    });
    const watch=setInterval(()=>{
      // If a navigation or sign-out unmounts the studio, discard its temporary view.
      try{if(!host.isConnected||!host.ownerDocument.defaultView?.frameElement&&host.ownerDocument!==document)dialog.close()}
      catch{dialog.close()}
    },400);
    dialog.addEventListener('close',()=>{
      clearInterval(watch);
      window.removeEventListener('message',message);
      dialog.remove();overlay=null;
      const from=button.isConnected?button:host;
      if(from.isConnected)from.focus({preventScroll:true});
    },{once:true});
    dialog.showModal();frame.focus();
  }
  function add(doc,before,mn){
    if(!before||doc.getElementById('rimOpen')||doc.location.hash==='#camera')return;
    const b=doc.createElement('button');b.id='rimOpen';b.type='button';b.className='btn';
    b.setAttribute('aria-haspopup','dialog');b.title=mn?'Хоршилтын хавтгай · Фокс хавтан':'Rim alignment · Fox plane';
    b.textContent=mn?'Хоршилт':'Rim alignment';
    b.style.cssText='font-weight:600;color:#83ead8;background:#153539;border:1px solid #34726f;border-radius:7px;white-space:nowrap;padding:7px 10px;cursor:pointer';
    b.addEventListener('click',()=>show(b,mn));
    before.before(b);
  }
  // Ortho rebuilds its side panel as a case or measurement tab changes.
  // Only add a card to the Ortho controls, never to another tool's panel.
  const panels=new WeakSet();
  function bindOrthoPanel(doc,mn){
    const panel=doc.getElementById('panel');
    if(!panel||panels.has(panel))return;
    panels.add(panel);
    // Keep all seven studio tools and Import/Export reachable on laptop screens.
    if(doc.head){
      const layout=doc.createElement('style');
      layout.textContent=`
        header nav{min-width:0;overflow-x:auto}
        header .actions{flex-shrink:0}
        @media(min-width:841px) and (max-width:1430px){
          body{grid-template-rows:98px minmax(0,1fr) 28px}
          header{height:98px;flex-wrap:wrap;padding:6px 15px 0;gap:2px}
          header nav{height:46px;order:3;width:100%;justify-content:space-between}
          header nav button{flex:1;flex-direction:row;font-size:13px;gap:6px;padding-inline:6px}
        }
        @media(max-width:840px){header{overflow-x:auto}}
      `;
      doc.head.append(layout);
    }
    function update(){
      const tabs=panel.querySelector('#orthomeasures')?.closest('.tabs');
      if(!tabs||panel.querySelector('#rimOrtho'))return;
      const action=doc.createElement('button');
      action.type='button';
      action.id='rimOrtho';
      action.setAttribute('aria-haspopup','dialog');
      action.style.cssText='display:flex;flex-direction:column;align-items:flex-start;position:relative;width:100%;gap:4px;background:#123632;border:1px solid #30665e;color:#b1f1e5;text-align:left;padding:12px 28px 12px 13px;border-radius:10px;margin-top:12px;white-space:normal';
      const label=doc.createElement('strong');
      label.textContent=mn?'Хоршилтын хавтгай':'Rim alignment';
      label.style.cssText='font-size:14px;font-weight:650';
      const note=doc.createElement('span');
      note.textContent=mn?'Фокс · Кампер · Хүүхэн харааны шугам':'Fox plane · Camper’s line · Pupil line';
      note.style.cssText='font-size:12px;line-height:1.4;color:#adccc7';
      const arrow=doc.createElement('span');
      arrow.setAttribute('aria-hidden','true');
      arrow.textContent='›';
      arrow.style.cssText='position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:24px';
      action.append(label);action.append(note);action.append(arrow);
      action.addEventListener('click',()=>show(action,mn));
      tabs.after(action);
    }
    new MutationObserver(update).observe(panel,{childList:true});
    update();
  }
  if(isJaw){
    // In the Flutter package the parent owns the overlay. The native
    // standalone Jaw viewer uses its own same-origin asset server.
    try{
      if(parent!==window&&typeof parent.OyudentRimHost==='function'){
        parent.OyudentRimHost(window.frameElement);
        return;
      }
    }catch{}
    if(!document.querySelector('meta[name="anatomy-ai"]'))add(document,document.querySelector('.scanHeader #demo'),document.documentElement.lang==='mn'||new URLSearchParams(location.search).get('lang')==='mn');
    return;
  }
  window.OyudentRimHost=frame=>{
    if(frame?.tagName==='IFRAME'&&frame.ownerDocument===document)attach(frame);
  };
  function attach(frame){
    try{
      const doc=frame.contentDocument;
      if(!doc||doc.location.origin!==location.origin)return;
      const url=new URL(doc.location.href);
      if(url.hash==='#camera')return;
      const mn=url.searchParams.get('lang')==='mn'||doc.documentElement.lang==='mn'||document.documentElement.lang==='mn';
      if(url.pathname.endsWith('/jaw/index.html')||url.pathname.endsWith('/jaw/'))add(doc,doc.querySelector('.scanHeader #demo'),mn);
      if(url.pathname.endsWith('/assets/assets/studios/ortho.html')){
        add(doc,doc.querySelector('header > .actions #localAIOpen'),mn);
        bindOrthoPanel(doc,mn);
      }
    }catch{/* Unrelated or cross-origin frames are never modified. */}
  }
  // Flutter mounts platform views lazily, sometimes inside a shadow root.
  const watched=new WeakSet();
  function track(node){
    if(watched.has(node))return;
    watched.add(node);
    if(node.tagName==='IFRAME'){
      node.addEventListener('load',()=>attach(node));
      attach(node);
    }else if(node.shadowRoot)observe(node.shadowRoot);
  }
  function scan(parent){
    if(parent.nodeType===1&&(parent.tagName==='IFRAME'||parent.shadowRoot))track(parent);
    parent.querySelectorAll?.('iframe,flt-glass-pane,flutter-view').forEach(track);
  }
  function observe(parent){
    const observer=new MutationObserver(records=>{
      for(const record of records)for(const element of record.addedNodes)if(element.nodeType===1)scan(element);
    });
    observer.observe(parent,{childList:true,subtree:true});scan(parent);
  }
  observe(document.body);
  // Platform views in a later-created shadow tree need their own load hook.
  // Only discover direct children, never descendants inside another studio.
  setInterval(()=>{
    if(document.hidden||overlay)return;
    for(let i=0;i<window.length;i++){
      try{
        const frame=window[i].frameElement;
        if(frame&&!watched.has(frame))track(frame);
      }catch{}
    }
  },1000);
})();
