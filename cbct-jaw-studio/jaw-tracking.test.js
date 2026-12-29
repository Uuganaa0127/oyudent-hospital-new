"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// The real session and tracker run against a camera stub. Neither video
// capture nor access to patient files is required by this suite.
function viewer({model=false, secure=true, lang="en", nativeFrames=false, makeBitmap, replay=false}={}) {
  class Element extends EventTarget {
    constructor() {
      super();
      const names = new Set();
      this.classList = {
        toggle:(key,on) => on ? names.add(key) : names.delete(key),
        add:key=>names.add(key), remove:key=>names.delete(key), contains:key=>names.has(key)
      };
      this.style = {setProperty(){},removeProperty(){}};
      this.firstElementChild = {style:{}};
    }
    getContext(){return {clearRect(){},beginPath(){},lineTo(){},stroke(){}};}
    querySelector(selector){return $(selector.slice(1));}
    before(el){els[el.id]=el;}
    setAttribute(key,value){this[key] = String(value);}
    getAttribute(key){return this[key];}
    showModal(){this.open = true;}
    close(){this.open = false;this.dispatchEvent(new Event("close"));}
    append(el){el.parentElement = this;}
    insertBefore(el){this.append(el);}
    async play(){}
  }
  const els = {}, $ = id => els[id] ??= new Element();
  const document = new EventTarget();
  document.getElementById=$;
  document.createElement=()=>new Element();
  document.body = new Element();
  document.documentElement = {lang};
  document.hidden = false;
  const requests = [], workers = [], callbacks = new Map();
  const mediaDevices = {getUserMedia(options) {
    return new Promise((resolve,reject)=>requests.push({options,resolve,reject}));
  }};
  class Worker {
    constructor(){workers.push(this);}
    postMessage(data){this.last = data;}
    reply(data){this.onmessage({data});}
    terminate(){this.stopped = true;}
  }
  const window = Object.assign(new EventTarget(),{
    Worker, isSecureContext:secure, createImageBitmap:makeBitmap || (async()=>({close(){}}))
  });
  let frameId = 0, clock = 0;
  const videoCallbacks = new Map(), poses = [];
  if (nativeFrames) {
    $("video").requestVideoFrameCallback = fn=>{ videoCallbacks.set(++frameId,fn); return frameId; };
    $("video").cancelVideoFrameCallback = id=>videoCallbacks.delete(id);
  }
  const context = vm.createContext({
    $, document, window, Event, Worker, navigator:{mediaDevices}, location:{protocol:"https:"},
    performance:{now:()=>clock},
    createImageBitmap:window.createImageBitmap, ResizeObserver:class{observe(){}},
    setTimeout(){}, clearTimeout(){},
    requestAnimationFrame:fn=>{callbacks.set(++frameId,fn);return frameId;},
    cancelAnimationFrame:id=>callbacks.delete(id),
    volume:model?{}:null, anchor:[0,0,0],
    motionAt:(translation,rotation)=>({translation,rotation}),
    renderPanel(canvas,ctx,cache,next){poses.push(next);},
    mesh:model?{moving:[1,1],vertices:[0,0,0,0,3,4]}:null
  });
  for (const file of ["session.js","jaw-tracking.js"])
    vm.runInContext(fs.readFileSync(__dirname+"/"+file,"utf8"),context,{filename:file});
  if(replay) vm.runInContext(fs.readFileSync(__dirname+"/jaw-replay.js","utf8"),context,
    {filename:"jaw-replay.js"});
  function open(){
    $("trackJaw").onclick();
    workers.at(-1)?.reply({type:"ready"});
  }
  function grant(){
    const track = {stopped:false, stop(){this.stopped=true;}};
    requests.at(-1).resolve({getVideoTracks:()=>[track],getTracks:()=>[track]});
    return track;
  }
  async function step(now){
    clock=now;
    const video = $("video");
    video.readyState = 3;
    video.currentTime = now/1000;
    for(const [id,fn] of [...videoCallbacks]){
      videoCallbacks.delete(id);
      await fn(now);
    }
    for(const [id,fn] of [...callbacks]){
      callbacks.delete(id);
      await fn(now);
    }
  }
  return {$,requests,workers,grant,open,step,document,window,poses,videoCallbacks};
}

test("camera-only tracking is opt-in, resizes and recovers after a lost face",async()=>{
  const {$,requests,workers,grant,open,step} = viewer();
  open();
  assert.equal(requests.length,0);
  assert.equal($("trackNoModel").hidden,false);
  assert.equal($("jawTracker").classList.contains("cameraLarge"),true);
  const started = $("enableTracking").onclick();
  assert.equal(requests[0].options.audio,false);
  const track = grant();
  await started;
  assert.equal($("faceGuide").hidden,false);
  await step(100);
  const worker = workers[0], frame = worker.last;
  assert.equal(frame.type,"frame");
  await step(200);
  assert.equal(worker.last,frame,"keep at most one frame in flight");
  const reply = reading => worker.reply({type:"motion",calibration:frame.calibration,reading});
  const valid = {state:"tracking",focus:[.4,.65],open:.1,forward:0,side:0};
  reply(valid);
  assert.equal($("cameraZoom").hidden,false);
  assert.equal($("faceGuide").hidden,true);
  for(let i=0;i<9;i++) $("cameraMore").onclick();
  assert.equal($("cameraScale").textContent,"4×");
  assert.match($("video").style.transform,/scale\(4\)/);
  reply({state:"lost",reason:"multiple"});
  assert.equal($("video").style.transform,"");
  assert.equal($("motionSignals").hidden,true);
  assert.match($("trackGuide").textContent,/one face/);
  reply(valid);
  assert.match($("video").style.transform,/scale\(4\)/);
  $("cameraLess").onclick();
  assert.equal($("cameraScale").textContent,"3.5×");
  $("cameraReset").onclick();
  assert.equal($("video").style.transform,"");
  $("recalibrate").onclick();
  reply(valid);
  assert.equal($("motionSignals").hidden,true,"discard pre-reset frames");
  $("endTracking").onclick();
  assert.equal(worker.stopped,true);
  assert.equal(track.stopped,true);
  assert.equal($("video").srcObject,null);
  assert.equal($("cameraPreview").parentElement,$("live"));
});

test("a camera grant after closing the dialog is discarded",async()=>{
  const {$,open,grant} = viewer();
  open();
  const started = $("enableTracking").onclick();
  $("endTracking").onclick();
  const track = grant();
  await started;
  assert.equal(track.stopped,true);
  assert.equal($("video").srcObject,null);
});

test("a loaded jaw supports enlarged video and hiding the tab stops capture",async()=>{
  const {$,open,grant,requests,document} = viewer({model:true,lang:"mn"});
  open();
  assert.equal($("trackNoModel").hidden,true);
  assert.equal($("jawTracker").classList.contains("cameraLarge"),false);
  const started = $("enableTracking").onclick();
  const track = grant();
  await started;
  $("cameraExpand").onclick();
  assert.equal($("jawTracker").classList.contains("cameraLarge"),true);
  $("cameraExpand").onclick();
  assert.equal($("jawTracker").classList.contains("cameraLarge"),false);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(track.stopped,true);
  assert.equal($("trackState").textContent,"Камер унтарлаа");
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(requests.length,1,"do not restart on return");
  $("endTracking").onclick();
});

test("insecure contexts and declined permissions do not start tracking",async()=>{
  const blocked = viewer({secure:false});
  blocked.open();
  assert.equal(blocked.workers.length,0);
  assert.equal(blocked.$("enableTracking").disabled,true);
  const {$,open,requests} = viewer();
  open();
  const started = $("enableTracking").onclick();
  requests[0].reject({name:"NotAllowedError"});
  await started;
  assert.equal($("video").srcObject,null);
  assert.match($("trackGuide").textContent,/declined/);
  assert.equal($("enableTracking").disabled,false);
});

test("the worker releases each incoming frame even on a detection failure",async()=>{
  const sent = [], released = [];
  const self = {location:{href:"https://localhost/jaw/jaw-tracking-worker.js"},
    postMessage:msg=>sent.push(msg)};
  const detector = {detectForVideo(frame) {
    if(frame.failed) throw new Error("simulated detection failure");
    return {faceLandmarks:[]};
  }};
  const Vision = {
    FilesetResolver:{forVisionTasks:async()=>({})},
    FaceLandmarker:{createFromOptions:async()=>detector}
  };
  vm.runInNewContext(fs.readFileSync(__dirname+"/jaw-tracking-worker.js","utf8"),{
    self, Vision, URL, JawMotion:require("./jaw-motion.js"), importScripts(){},console:{error(){}}
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sent[0].type,"ready");
  for(const failed of [false,true]) {
    const frame = {failed,close:()=>released.push(failed)};
    self.onmessage({data:{type:"frame",frame,calibration:3,timestamp:100}});
  }
  assert.deepEqual(released,[false,true]);
  assert.deepEqual(Object.keys(sent[1]).sort(),["calibration","reading","type"]);
  assert.equal(sent[1].reading.state,"lost");
  assert.equal(sent[2].type,"error");
});

test("smooth auto zoom keeps a full-frame detector, yields to manual zoom and backs off on face loss",async()=>{
  const bitmaps = [];
  const {$,open,workers,step,grant,requests,videoCallbacks} = viewer({
    nativeFrames:true, makeBitmap:async(video,opts)=>{bitmaps.push(opts);return {close(){}};}
  });
  open();
  const video=$("video");
  video.videoWidth=1920;
  video.videoHeight=1080;
  const started=$("enableTracking").onclick();
  assert.equal(requests[0].options.video.width.ideal,1920);
  assert.equal(requests[0].options.video.frameRate.ideal,60);
  grant();
  await started;
  assert.equal(videoCallbacks.size,1);
  const worker=workers[0];
  async function reply(now, reading={state:"tracking",focus:[.47,.63],zoom:3,framingHint:"clear"}) {
    await step(now);
    worker.reply({type:"motion",calibration:worker.last.calibration,reading});
  }
  await reply(100);
  assert.equal($("cameraAuto").getAttribute("aria-pressed"),"false");
  assert.equal(video.style.transform,"");
  $("cameraAuto").onclick();
  await reply(133);
  const first = parseFloat($("cameraScale").textContent);
  assert.ok(first>1 && first<2);
  for(let i=2;i<=40;i++) await reply(100+i*33);
  assert.match($("cameraScale").textContent,/^3×$/);
  assert.match($("trackingRate").textContent,/1920×1080 · 30 fps/);
  assert.equal($("frameQuality").textContent,"Face in frame");
  assert.ok(bitmaps.length>=40);
  assert.ok(bitmaps.every(o=>o.resizeWidth===1280 && o.resizeHeight===720));
  await reply(1455,{state:"lost",reason:"multiple"});
  assert.equal(video.style.transform,"");
  assert.equal($("cameraScale").textContent,"1×");
  assert.equal($("trackQuality").hidden,true);
  await reply(1490);
  $("cameraMore").onclick();
  assert.equal($("cameraAuto").getAttribute("aria-pressed"),"false");
  const fixed=$("cameraScale").textContent;
  await reply(1590);
  assert.equal($("cameraScale").textContent,fixed);
  $("stopTrackingCamera").onclick();
  assert.equal(videoCallbacks.size,0);
  assert.equal($("jawTracker").open,true);
  assert.equal($("enableTracking").hidden,false);
});

test("older camera constraints and bitmap resizing fall back without retrying a declined permission",async()=>{
  const bitmaps=[];
  const {$,open,requests,grant,step,workers}=viewer({
    makeBitmap:async(video,opts)=>{
      bitmaps.push(opts);
      if(opts)throw new TypeError("Unsupported resize");
      return {close(){}};
    }
  });
  open();
  $("video").videoWidth=1920;
  $("video").videoHeight=1080;
  const started=$("enableTracking").onclick();
  requests[0].reject({name:"OverconstrainedError"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,2);
  assert.equal(requests[1].options.video,true);
  assert.equal(requests[1].options.audio,false);
  grant();
  await started;
  await step(100);
  assert.equal(bitmaps.length,2);
  assert.equal(bitmaps[1],undefined);
  assert.equal(workers[0].last.type,"frame");
  $("endTracking").onclick();
});

test("motion capture hands off to replay only after stopping the camera and excludes stale frames",async()=>{
  const {$,open,grant,step,window,workers,poses}=viewer({model:true,nativeFrames:true});
  const log=[];
  for(const k of ["sample","setAvailable","exitPlayback","live","stop"]){
    window.JawReplay??={};
    window.JawReplay[k]=(...args)=>log.push([k,...args]);
  }
  const pose={state:"tracking",open:.5,side:.2,forward:.1,yaw:0,pitch:0,roll:0,focus:[.5,.6]};
  assert.equal(window.JawTrackingPlayback(pose),false);
  open();
  assert.ok(log.some(([k,x])=>k==="setAvailable" && x));
  const started=$("enableTracking").onclick();
  assert.equal(log.at(-1)[0],"exitPlayback");
  assert.equal(window.JawTrackingPlayback(pose),false);
  const track=grant();
  await started;
  assert.deepEqual(log.at(-1),["live",true]);
  const worker=workers[0];
  await step(125);
  const epoch=worker.last.calibration;
  const reply=reading=>worker.reply({type:"motion",calibration:epoch,reading});
  reply(pose);
  assert.deepEqual(log.at(-1),["sample",pose,125]);
  assert.equal(window.JawTrackingPlayback(pose),false);
  await step(170);
  reply({state:"lost",reason:"multiple"});
  assert.deepEqual(log.at(-1),["stop"]);
  await step(210);
  window.performance={now:()=>910};
  reply(pose);
  assert.deepEqual(log.at(-1),["stop"]);
  assert.equal($("motionSignals").hidden,true);
  $("cameraExpand").onclick();
  $("stopTrackingCamera").onclick();
  assert.deepEqual(log.at(-1),["live",false]);
  assert.ok(track.stopped);
  assert.equal(window.JawTrackingPlayback({...pose,yaw:NaN}),false);
  assert.equal(window.JawTrackingPlayback(pose),true);
  await step(960);
  assert.equal(poses.at(-1)[1].transform.rotation[0],8);
  assert.equal($("jawTracker").classList.contains("cameraLarge"),false);
  assert.equal(log.filter(([k])=>k==="sample").length,1);
  assert.equal(window.JawTrackingPlayback(null),true);
  await step(1000);
  assert.equal(poses.at(-1)[1],null);
  $("endTracking").onclick();
  assert.equal(window.JawTrackingPlayback(pose),false);
});

test("integrated recording and 3D replay preserve timing, stop on face loss and clear the clip on close",async()=>{
  const {$,open,grant,step,workers,poses,requests}=viewer({model:true,replay:true});
  open();
  assert.equal($("motionClip").hidden,false);
  assert.equal($("clipRecord").disabled,true);
  const started=$("enableTracking").onclick();
  const track=grant();
  await started;
  const worker=workers[0];
  async function sample(now,open){
    await step(now);
    assert.equal(worker.last.timestamp,now);
    const reading=open===null ? {state:"lost",reason:"multiple"} :
      {state:"tracking",open,side:0,forward:0,yaw:0,pitch:0,roll:0,focus:[.5,.65]};
    worker.reply({type:"motion",calibration:worker.last.calibration,reading});
  }
  await sample(100,.25);
  assert.equal($("clipRecord").disabled,false);
  $("clipRecord").onclick();
  await sample(160,0);
  await sample(360,.5);
  assert.equal($("clipRecord").getAttribute("aria-pressed"),"true");
  await sample(400,null);
  assert.equal($("clipRecord").getAttribute("aria-pressed"),"false");
  assert.equal($("clipPlay").disabled,true);
  $("stopTrackingCamera").onclick();
  assert.equal(track.stopped,true);
  assert.equal($("clipPlay").disabled,false);
  assert.equal($("clipTime").max,"200");
  $("clipTime").value="100";
  $("clipTime").oninput();
  await step(410);
  // Halfway from rest to a 0.5 expression score is a 4-degree illustration.
  assert.equal(poses.at(-1)[1].transform.rotation[0],4);
  $("clipSpeed").value="0.5";
  $("clipPlay").onclick();
  await step(510);
  assert.equal($("clipTime").value,"150");
  await step(540);
  assert.equal(poses.at(-1)[1].transform.rotation[0],6);
  await step(640);
  await step(660);
  assert.equal(poses.at(-1)[1].transform.rotation[0],8);
  assert.equal(requests.length,1,"replay must never request more camera access");
  $("endTracking").onclick();
  assert.equal($("motionClip").hidden,true);
  open();
  assert.equal($("clipTime").max,"0");
  assert.equal($("clipPlay").disabled,true);
  $("endTracking").onclick();
  const cameraOnly=viewer({replay:true});
  cameraOnly.open();
  assert.equal(cameraOnly.$("motionClip").hidden,true);
  cameraOnly.$("endTracking").onclick();
});
