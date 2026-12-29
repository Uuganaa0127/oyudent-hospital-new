"use strict";

(() => {
  const dialog = $("jawTracker");
  const canvas = $("trackedJaw");
  const ctx = canvas.getContext("2d");
  const sideIndicator = $("sideSignal").firstElementChild;
  const preview = $("cameraPreview");
  const originalSlot = preview.nextElementSibling;
  const t = cameraText;
  const camera = {angles:[0, 0], zoom:.96, live:true};
  let worker, ready, busy, calibration, frameRequest, lastFrame, lastCapture;
  let reading, hinge, cache, renderRequest, staleTimer, initTimer;
  let cost, rateStart, frames, resizeSupported = true;
  const nativeFrames = typeof video.requestVideoFrameCallback === "function" &&
    typeof video.cancelVideoFrameCallback === "function";

  // An illustrative transverse axis near the back and top of the selected
  // lower surface. No patient-specific joint locations are inferred.
  function lowerHinge() {
    if (!volume || !mesh?.moving || !mesh.vertices || !anchor) return null;
    let back = -Infinity, front = Infinity, top = -Infinity, bottom = Infinity;
    for (let i = 0; i < mesh.moving.length; i++) {
      if (mesh.moving[i] !== 1) continue;
      const y = mesh.vertices[3*i+1], z = mesh.vertices[3*i+2];
      back = Math.max(back, y);
      front = Math.min(front, y);
      top = Math.max(top, z);
      bottom = Math.min(bottom, z);
    }
    if (back <= front || top <= bottom) return null;
    return [anchor[0], back - .07*(back-front), top - .08*(top-bottom)];
  }

  function render() {
    renderRequest = null;
    if (!dialog.open || !hinge || dialog.classList.contains("cameraLarge")) return;
    const follow = $("followHead").checked && reading?.state === "tracking";
    const sideView = $("trackSide").getAttribute("aria-pressed") === "true";
    // Video and anatomy are both shown from the observer's perspective.
    camera.angles = [(sideView ? Math.PI/2 : 0) - (follow ? reading.yaw : 0),
      follow ? reading.pitch : 0];
    canvas.style.transform = follow ? "rotate(" + reading.roll + "rad)" : "";
    const poses = [null, null, null];
    if (reading?.state === "tracking") {
      const {open, side, forward} = reading;
      // Fixed animation gains. Expression scores have no physical units.
      const rotation = [open*16, 0, 0];
      const shift = [side*6, -forward*6 - open*2, -open*1.5];
      const zero = [0,0,0];
      if (open || side || forward) {
        poses[1] = {transform:motionAt(shift, rotation, hinge), rotate:motionAt(zero, rotation, zero)};
      }
    }
    // Use the same study transform for the jaw, its AI layers and the oral scans.
    // Never substitute atlas geometry, and never export the motion to CAD.
    camera.anatomy = $("clipLayers").checked ? globalThis.AnatomyAI?.model() : null;
    cache = renderPanel(canvas, ctx, cache, poses, -Infinity, 1,
      $("oralOpacity").valueAsNumber/100, null, null, camera);
  }

  function redraw() {
    if (dialog.open && hinge && !dialog.classList.contains("cameraLarge") && renderRequest == null)
      renderRequest = requestAnimationFrame(render);
  }
  // Playback shares the same pose renderer but never feeds the detector or
  // changes the underlying camera stream. It is unavailable during consent.
  window.JawTrackingPlayback = next => {
    if (!dialog.open || !hinge || videoPending || video.srcObject) return false;
    if (next && !["open","side","forward","yaw","pitch","roll"].every(k => Number.isFinite(next[k])))
      return false;
    reading = next ? {...next, state:"tracking"} : null;
    if (dialog.classList.contains("cameraLarge")) enlarge(false);
    redraw();
    return true;
  };
  function enlarge(large) {
    dialog.classList.toggle("cameraLarge", large);
    $("cameraExpand").hidden = !hinge;
    $("cameraExpand").setAttribute("aria-pressed", String(large));
    $("cameraExpand").textContent = large ? t("Show 3D jaw","3D эрүү") : t("Enlarge","Томруулах");
    redraw();
  }
  function message(title, guide) {
    if ($("trackState").textContent !== title) $("trackState").textContent = title;
    if ($("trackGuide").textContent !== guide) $("trackGuide").textContent = guide;
  }
  function lostGuide(reason) {
    switch (reason) {
      case "multiple": return t("Keep just one face in view.","Камерт зөвхөн нэг хүний нүүр харагдахаар байрлана уу.");
      case "angle": return t("Turn your face toward the camera.","Нүүрээ камер руу эгц харуулна уу.");
      case "closer": return t("Move closer to the camera.","Камерт бага зэрэг ойртоно уу.");
      case "back": return t("Move back until your entire face is visible.","Нүүрээ бүтнээр харагдтал бага зэрэг холдоно уу.");
      case "center": return t("Center your face inside the oval.","Нүүрээ зууван хүрээнд голлуулна уу.");
      case "stalled": return t("No new camera frames. Check the camera or restart tracking.","Шинэ дүрс алга. Камераа шалгах эсвэл хяналтыг дахин эхлүүлнэ үү.");
      default: return t("Center your face in the oval and check the lighting.","Нүүрээ хүрээнд голлуулж, гэрэлтүүлгээ шалгана уу.");
    }
  }
  function reportFraming(hint) {
    const el = $("frameQuality");
    const label = hint === "small" ? t("Move closer","Бага зэрэг ойртоно уу") :
      hint === "angle" ? t("Face forward","Эгц харна уу") :
      hint === "edge" ? t("Recenter face","Нүүрээ голлуулна уу") :
        t("Face in frame","Нүүр хүрээнд байна");
    if (el.textContent !== label) el.textContent = label;
    el.classList.toggle("clear", !hint || hint === "clear");
  }
  function reportRate(now) {
    if (rateStart == null) { rateStart = now; frames = 0; return; }
    frames++;
    if (now-rateStart < 800) return;
    const rate = Math.round(1000*frames/(now-rateStart));
    const size = video.videoWidth ? video.videoWidth+"×"+video.videoHeight+" · " : "";
    $("trackingRate").textContent = size+rate+t(" fps"," кадр/с");
    rateStart = now;
    frames = 0;
  }
  function display(next, timestamp) {
    const live = next?.state === "tracking";
    const aligning = !!next && !live;
    $("faceGuide").hidden = !aligning;
    $("faceGuide").classList.toggle("calibrating", next?.state === "calibrating");
    $("cameraZoom").hidden = !live;
    cameraPreview.follow(live ? next.focus : null, next?.zoom, timestamp);
    $("trackQuality").hidden = !live;
    if (!live && (timestamp == null || reading?.state !== next?.state)) window.JawReplay?.stop();
    reading = next;
    $("motionSignals").hidden = !live;
    $("calibration").hidden = next?.state !== "calibrating";
    if (live) {
      window.JawReplay?.sample(next, timestamp);
      reportFraming(next.framingHint);
      message(t("Tracking live","Хөдөлгөөнийг хянаж байна"),
        t("Move your jaw slowly. Select Auto zoom to follow the mouth.","Эрүүгээ аажуухан хөдөлгөнө үү. Амны хэсгийг дагаж томруулахын тулд автоматаар ойртуулахыг сонгоно уу."));
      $("openSignal").value = next.open;
      $("forwardSignal").value = next.forward;
      sideIndicator.style.left = (50 + 48*next.side) + "%";
    } else if (next?.state === "calibrating") {
      message(t("Calibrating","Тохируулж байна"), next.reason === "angle" ? lostGuide("angle")
        : next.reason === "unsteady" ? t("Hold still for a clear resting pose.","Тохируулахын тулд хөдөлгөөнгүй байна уу.")
        : next.reason === "close"
        ? t("Gently close your mouth to begin.","Эхлэхийн тулд амаа зөөлөн хамхина уу.")
        : t("Look straight ahead and hold your mouth gently closed for one second.","Урагшаа эгц харж, амаа зөөлөн хамхиад нэг секунд хөдөлгөөнгүй байна уу."));
      $("calibration").value = next.progress;
    } else if (next?.state === "lost") {
      message(t("Tracking paused","Хяналт түр зогслоо"), lostGuide(next.reason));
    }
    redraw();
  }

  function pause() {
    if (frameRequest != null) {
      if (nativeFrames) video.cancelVideoFrameCallback(frameRequest);
      else cancelAnimationFrame(frameRequest);
      frameRequest = null;
    }
    clearTimeout(staleTimer);
    calibration++;
    worker?.postMessage({type:"reset"});
    display(null);
    window.JawReplay?.live(false);
    $("stopTrackingCamera").hidden = true;
    $("recalibrate").hidden = true;
    $("cameraOff").hidden = false;
    $("endTracking").textContent = t("Close","Хаах");
    $("enableTracking").hidden = false;
    $("enableTracking").disabled = !ready;
  }
  function dispose() {
    clearTimeout(initTimer);
    worker?.terminate();
    worker = null;
    ready = false;
    pause();
    cancelAnimationFrame(renderRequest);
    renderRequest = null;
    cache = null;
    canvas.width = canvas.height = 1;
    $("cameraExpand").hidden = true;
    $("live").insertBefore(preview, originalSlot);
    stopVideo();
  }
  function fail() {
    clearTimeout(initTimer);
    worker?.terminate();
    worker = null;
    ready = false;
    stopVideo();
    pause();
    message(t("Tracking unavailable","Хөдөлгөөн хянах боломжгүй"),
      t("Use HTTPS or localhost. Check browser support and local tracking files, then reopen tracking.","HTTPS эсвэл localhost ашиглана уу. Хөтчийн дэмжлэг болон хяналтын файлуудыг шалгаад дахин нээнэ үү."));
  }
  function calibrate() {
    if (!worker || !video.srcObject || videoPending) return;
    clearTimeout(staleTimer);
    calibration++;
    worker.postMessage({type:"reset"});
    display({state:"calibrating", progress:0});
    staleTimer = setTimeout(() => display({state:"lost",reason:"stalled"}), 2500);
  }

  function scheduleCapture() {
    // Native callbacks skip repeated display frames and pause with the video.
    frameRequest = nativeFrames ? video.requestVideoFrameCallback(capture) :
      requestAnimationFrame(capture);
  }
  async function detectorFrame() {
    // Preserve the full field of view. Only downsample the worker copy,
    // leaving the high-resolution preview untouched for mouth magnification.
    const scale = 1280 / Math.max(video.videoWidth, video.videoHeight);
    if (resizeSupported && scale > 0 && scale < 1) {
      try {
        return await createImageBitmap(video, {
          resizeWidth:Math.round(video.videoWidth*scale),
          resizeHeight:Math.round(video.videoHeight*scale), resizeQuality:"low"
        });
      } catch (error) {
        if (!["TypeError","NotSupportedError"].includes(error.name)) throw error;
        resizeSupported = false;
      }
    }
    return createImageBitmap(video);
  }
  // Hold one frame in flight. Leave some CPU time for the 3D renderer when
  // inference is slow and recover automatically when processing speeds up.
  async function capture(now) {
    if (!worker || !video.srcObject || !dialog.open) return;
    scheduleCapture();
    const interval = Math.min(120, Math.max(14, cost*1.18));
    if (busy || video.readyState < 2 || video.currentTime === lastFrame || now-lastCapture < interval) return;
    lastFrame = video.currentTime;
    lastCapture = now;
    busy = true;
    const active = worker, epoch = calibration;
    try {
      const frame = await detectorFrame();
      if (active !== worker || epoch !== calibration || !dialog.open) {
        frame.close();
        if (active === worker) busy = false;
        return;
      }
      try {
        active.postMessage({type:"frame", timestamp:now, calibration:epoch, frame}, [frame]);
      } catch (error) {
        frame.close();
        throw error;
      }
    } catch {
      if (active === worker) {
        busy = false;
        if (epoch === calibration) fail();
      }
    }
  }
  async function enable() {
    const active = worker;
    if (!active || !ready || !dialog.open || document.hidden || videoPending || video.srcObject) return;
    window.JawReplay?.exitPlayback();
    $("enableTracking").disabled = true;
    $("endTracking").textContent = t("Close","Хаах");
    message(t("Starting camera","Камерыг асааж байна"), t("Allow camera access when prompted.","Камер ашиглах хүсэлтэд зөвшөөрөл өгнө үү."));
    if (!await startVideo()) return;
    if (active !== worker || !dialog.open || !video.srcObject) return;
    $("cameraOff").hidden = true;
    $("enableTracking").hidden = true;
    $("recalibrate").hidden = false;
    $("stopTrackingCamera").textContent = t("Stop camera","Камер унтраах");
    $("stopTrackingCamera").hidden = false;
    $("trackingRate").textContent = "";
    rateStart = null;
    cost = 0;
    lastCapture = lastFrame = -1;
    calibrate();
    window.JawReplay?.live(true);
    scheduleCapture();
  }

  function open() {
    if (dialog.open || worker) return;
    hinge = lowerHinge();
    $("clipLayersToggle").hidden = !hinge || !globalThis.AnatomyAI?.model()?.sections.some(s => s.id === 1 && s.visible);
    $("clipLayers").checked = false;
    $("clipLayersLabel").textContent = t("AI layers","AI давхарга");
    window.JawReplay?.setAvailable(!!hinge);
    if (videoPending || video.srcObject) stopVideo();
    $("videoStatus").textContent = "";
    $("live").hidden = true;
    $("trackingFeed").append(preview);
    $("trackNoModel").hidden = !!hinge;
    $("trackNoModel").textContent = t("Camera only. No lower jaw model is loaded.","Зөвхөн камер. Доод эрүүний 3D загвар ачаалаагүй байна.");
    enlarge(!hinge);
    dialog.showModal();
    ready = busy = false;
    calibration = 0;
    pause();
    // Paint immediately on embedded WebKit views that suspend frame callbacks.
    cancelAnimationFrame(renderRequest);
    render();
    message(t("Loading local model…","Загварыг ачаалж байна…"), t("Preparing face tracking on this device.","Энэ төхөөрөмж дээр нүүрний хөдөлгөөн хянахад бэлдэж байна."));
    if (location.protocol === "file:" || !window.isSecureContext || !window.Worker || !window.createImageBitmap) {
      fail();
      return;
    }
    try {
      const active = new Worker("jaw-tracking-worker.js");
      worker = active;
      initTimer = setTimeout(fail, 30000);
      active.onerror = () => { if (active === worker) fail(); };
      active.onmessage = ({data}) => {
        if (active !== worker || !dialog.open) return;
        if (data.type === "error") return fail();
        if (data.type === "ready") {
          clearTimeout(initTimer);
          ready = true;
          $("enableTracking").disabled = false;
          message(t("Ready to calibrate","Тохируулахад бэлэн"), t("Enable the camera and position one face in the oval.","Камераа асааж, нэг хүний нүүрийг хүрээнд голлуулна уу."));
          return;
        }
        busy = false;
        if (data.calibration !== calibration || !video.srcObject) return;
        clearTimeout(staleTimer);
        const now = window.performance?.now() ?? lastCapture;
        const elapsed = Math.max(0, now-lastCapture);
        cost = cost ? cost*.8 + elapsed*.2 : elapsed;
        reportRate(now);
        if (elapsed > 650) {
          display({state:"lost",reason:"stalled"});
          return;
        }
        display(data.reading, lastCapture);
        staleTimer = setTimeout(() => display({state:"lost",reason:"stalled"}), 750);
      };
    } catch {
      fail();
    }
  }

  $("trackJaw").onclick = open;
  $("cameraExpand").onclick = () => enlarge(!dialog.classList.contains("cameraLarge"));
  $("enableTracking").onclick = enable;
  $("recalibrate").onclick = calibrate;
  $("stopTrackingCamera").onclick = () => stopVideo();
  $("endTracking").onclick = () => dialog.close();
  dialog.addEventListener("close", dispose);
  video.addEventListener("camerastop", () => {
    if (!dialog.open) return;
    pause();
    message(t("Camera stopped","Камер унтарлаа"), $("videoStatus").textContent || t("Enable the camera to start again.","Дахин эхлэхийн тулд камераа асаана уу."));
  });
  // session.js stops capture on tab hide. Keep the camera-off view ready
  // for an explicit restart when the user returns.
  window.addEventListener("pagehide", () => { if (dialog.open) dialog.close(); });
  for (const id of ["trackFront","trackSide"]) {
    $(id).onclick = () => {
      $("trackFront").setAttribute("aria-pressed", id === "trackFront");
      $("trackSide").setAttribute("aria-pressed", id === "trackSide");
      redraw();
    };
  }
  $("followHead").onchange = redraw;
  $("clipLayers").onchange = redraw;
  new ResizeObserver(redraw).observe(canvas.parentElement);
})();
