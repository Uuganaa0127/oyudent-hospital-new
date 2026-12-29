"use strict";
// A short-lived, time-indexed motion clip. No camera pixels, landmarks,
// identifiers, audio, study geometry or calibration data are retained here.
const JawReplay = (() => {
  const channels = ["open","side","forward","yaw","pitch","roll"];
  const seconds = 30;
  function timeline() {
    const samples = [];
    let first, recording = false;
    const end = () => samples.at(-1)?.ms ?? 0;
    function stop() {
      recording = false;
      if (samples.length < 2) samples.length = 0;
    }
    function clear() {
      samples.length = 0;
      first = undefined;
      recording = false;
    }
    function append(reading, stamp) {
      if (!recording) return;
      if (reading?.state !== "tracking" || !Number.isFinite(stamp) ||
          !channels.every(key => Number.isFinite(reading[key]))) return stop();
      if (!samples.length) first = stamp;
      const ms = stamp - first;
      // Never bridge a tracking gap, clock reset or an identity change.
      if (ms < end() || ms - end() > 500 || ms > seconds * 1000) return stop();
      if (samples.length && ms - end() < 10) return;
      const point = {ms};
      for (const key of channels) point[key] = reading[key];
      samples.push(point);
      if (ms >= seconds * 1000 || samples.length >= 3001) stop();
    }
    function at(ms) {
      if (!samples.length || !Number.isFinite(ms)) return null;
      ms = Math.max(0,Math.min(end(),ms));
      let lo = 0, hi = samples.length-1;
      while (hi-lo>1) {
        const mid = (hi+lo)>>1;
        if (samples[mid].ms <= ms) lo = mid; else hi = mid;
      }
      const a=samples[lo], b=samples[hi], fraction=(ms-a.ms)/(b.ms-a.ms||1);
      const point = {state:"tracking"};
      for (const key of channels) point[key] = a[key] + fraction*(b[key]-a[key]);
      return point;
    }
    return { start(){ clear(); recording = true; }, append, stop, clear, at, end,
      get recording(){return recording;}, get count(){return samples.length;} };
  }
  if (typeof document === "undefined") return {timeline};

  const dialog = document.getElementById("jawTracker");
  const layout = dialog.querySelector(".trackingLayout");
  const bar = document.createElement("section");
  const t = (en,mn) => document.documentElement.lang === "mn" ? mn : en;
  bar.id = "motionClip";
  bar.hidden = true;
  bar.innerHTML = '<div class="clipTools"><button type="button" id="clipRecord"></button>'+
    '<button type="button" id="clipPlay"></button><select id="clipSpeed">'+
    '<option value="0.25">0.25×</option><option value="0.5">0.5×</option>'+
    '<option value="1" selected>1×</option><option value="2">2×</option></select>'+
    '<div class="clipTrack"><canvas id="clipGraph" width="720" height="28" aria-hidden="true"></canvas>'+
    '<input id="clipTime" type="range" value="0" min="0" max="0" step="1"></div>'+
    '<output id="clipClock" aria-live="off"></output><button type="button" id="clipClear"></button></div>'+
    '<p class="hint" id="clipNote"></p>';
  layout.before(bar);
  const el=id=>bar.querySelector("#clip"+id);
  const record=el("Record"), play=el("Play"), speed=el("Speed"), clear=el("Clear");
  const graph=el("Graph"), seek=el("Time"), clock=el("Clock"), note=el("Note");
  const data=timeline();
  let available=false, live=false, valid=false, playing=false, showing=false;
  let position=0, lastTime=0, request=null, graphedAt=-Infinity;
  const duration = ms=>(ms/1000).toFixed(1)+" s";
  function plot() {
    const ctx=graph.getContext("2d");
    ctx.clearRect(0,0,graph.width,graph.height);
    graphedAt=data.end();
    if (!data.count) return;
    const points=Array.from({length:181},(_,i)=>data.at(i*data.end()/180));
    for (const [key,baseline,scale,color] of [
      ["open",26,24,"#86eac1"], ["side",14,12,"#86b9ff"], ["forward",26,24,"#f6ba72"]]) {
      ctx.beginPath();
      points.forEach((p,i)=>ctx.lineTo(i*4, baseline-scale*p[key]));
      ctx.lineWidth=1.8;ctx.strokeStyle=color;ctx.stroke();
    }
  }
  function progress() {
    const time = data.recording ? data.end() : position;
    seek.max = String(data.end());
    seek.value = String(time);
    seek.setAttribute("aria-valuetext",duration(time));
    clock.textContent=duration(time)+" / "+duration(data.recording ? seconds*1000 : data.end());
    if (data.recording && data.end()-graphedAt>=160) plot();
  }
  function controls() {
    bar.hidden=!available;
    bar.classList.toggle("capturing",data.recording);
    record.textContent=data.recording?t("Stop recording","Бичлэг зогсоох"):t("Record motion","Хөдөлгөөн бичих");
    record.disabled=!data.recording && (!live || !valid || data.count>0);
    record.setAttribute("aria-pressed",String(data.recording));
    play.textContent=playing?t("Pause","Түр зогсоох"):t("Replay","Дахин үзэх");
    play.disabled=seek.disabled=speed.disabled=live || !data.end();
    clear.disabled=data.recording || !data.count;
    clear.textContent=t("Clear","Арилгах");
    speed.setAttribute("aria-label",t("Playback speed","Дахин үзэх хурд"));
    seek.setAttribute("aria-label",t("Motion timeline","Хөдөлгөөний хугацаа"));
    note.textContent=data.recording
      ?t("Recording motion only · Stops at 30 s or if tracking is lost.","Зөвхөн хөдөлгөөн бичиж байна · 30 сек болоход эсвэл хяналт тасрахад зогсоно.")
      :data.count ? live
        ?t("Stop the camera to replay in 3D. Clear to record again.","3D-ээр дахин үзэхийн тулд камерыг унтраана уу. Дахин бичих бол арилгана уу.")
        :t("Illustration · Green opening, blue side shift, amber forward · Cleared on close.",
           "Дүрслэл · Ногоон нь ангайлт, цэнхэр нь хажуу, шар нь урагш · Хаахад арилна.")
      :t("Record up to 30 s after calibration. Motion only, cleared on close.",
         "Тохируулсны дараа 30 сек хүртэл зөвхөн хөдөлгөөн бичнэ. Хаахад арилна.");
    progress();
    plot();
  }
  function pause() {
    cancelAnimationFrame(request);
    request=null; playing=false;
  }
  function exitPlayback() {
    pause();
    if (showing) window.JawTrackingPlayback(null);
    showing=false; position=0;
    controls();
  }
  function show(ms) {
    if (!dialog.open || !available || live || !data.count || document.hidden) return false;
    position=Math.max(0,Math.min(ms,data.end()));
    if (!window.JawTrackingPlayback(data.at(position))) return false;
    showing=true;
    progress();
    return true;
  }
  function step(now) {
    if (!playing) return;
    const ms=position+Math.max(0,now-lastTime)*Number(speed.value);
    lastTime=now;
    if (!show(ms) || ms>=data.end()) {
      pause();controls();
    } else request=requestAnimationFrame(step);
  }
  function stop() {
    if (!valid && !data.recording) return;
    valid=false;
    data.stop();controls();
  }
  function discard() {
    data.clear();graphedAt=-Infinity;exitPlayback();
  }
  function reset() {
    available=valid=live=false;
    discard();
  }
  record.onclick=()=>{
    if (data.recording) data.stop();
    else if (available && live && valid && !data.count) data.start();
    controls();
  };
  play.onclick=()=>{
    if (playing) pause();
    else if (show(position>=data.end()?0:position)) {
      playing=true; lastTime=performance.now(); request=requestAnimationFrame(step);
    }
    controls();
  };
  seek.oninput=()=>{
    pause(); show(Number(seek.value));controls();
  };
  clear.onclick=discard;
  dialog.addEventListener("close",reset);
  document.addEventListener("studyreset",reset);
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){pause();stop();controls();}
  });
  window.addEventListener("pagehide",reset);
  return {
    setAvailable(value){reset();available=value;controls();},
    live(value){live=value;if (!value) stop();controls();},
    stop,exitPlayback,
    sample(next,stamp) {
      if (!available || !live || !dialog.open || document.hidden) return;
      if (!valid){valid=true; controls();}
      if (!data.recording) return;
      data.append(next,stamp);
      if (data.recording) progress(); else controls();
    }
  };
})();
if (typeof module!=="undefined") module.exports=JawReplay;
else window.JawReplay=JawReplay;
