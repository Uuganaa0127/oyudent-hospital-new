"use strict";

(() => {
  if (location.hash !== "#case") return;

  // Runs before session.js. Its normal startup click must not create demo
  // anatomy while a case is in transit or after an import failure.
  const gate = document.getElementById("case");
  const message = gate.querySelector("p");
  const demo = document.getElementById("demo");
  gate.className = "pending";
  demo.disabled = demo.hidden = true;
  const blockTools = event => {
    // Mac menu equivalents can programmatically click hidden controls.
    if (!gate.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  document.addEventListener("click", blockTools, true);

  const MiB = 1024 * 1024;
  let finished = false, partial = null, size = 0, files = [];
  let timer;
  const check = (ok, reason = "The file transfer was incomplete.") => {
    if (!ok) throw Error(reason);
  };

  function fail(error) {
    clearTimeout(timer);
    finished = true;
    partial = null;
    files = [];
    gate.className = "pending";
    gate.replaceChildren(message);
    message.textContent = "Cannot open this case. " + error.message + " Return to the record and check its attachments.";
  }

  function waitForData() {
    clearTimeout(timer);
    timer = setTimeout(() => fail(Error("The file transfer timed out.")), 90000);
  }

  function reserve(kind, ext, total) {
    check(kind === "cbct" ? ["dcm","dicom","zip"].includes(ext)
      : ["upper","lower"].includes(kind) && ["stl","obj","ply"].includes(ext),
      "Unsupported scan format.");
    check(Number.isSafeInteger(total) && total > 0 && total <= 128*MiB &&
      size + total <= 256*MiB && files.length < 32770, "Check the number and size of the attachments.");
    size += total;
  }

  async function processBatch() {
    finished = true;
    clearTimeout(timer);
    try {
      check(files.length, "No scans were provided.");
      message.textContent = "Reading attached scans…";
      const cbct = [], surfaces = new Map();
      const hasVolume = files.some(file => file.kind === "cbct");
      let archive = false;
      for (const {kind, ext, bytes} of files) {
        if (kind === "cbct") {
          archive ||= ext === "zip";
          check(!archive || !cbct.length, "Use only one ZIP or one DICOM series.");
          check(ext === "zip" ? bytes[0] === 80 && bytes[1] === 75 :
            String.fromCharCode(...bytes.subarray(128,132)) === "DICM",
            "Expected a ZIP or DICOM Part 10 file.");
          cbct.push(new Blob([bytes]));
        } else {
          check(!surfaces.has(kind), "Only one scan per arch can be opened.");
          const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
            ? bytes.buffer : bytes.slice().buffer;
          surfaces.set(kind, Oral.read(buffer, ext, hasVolume));
        }
      }
      files = [];
      if (!hasVolume) return previewArches(surfaces);

      const selection = await ScanImport.collect(cbct, text => { message.textContent = text; }, () => true);
      check(selection.series.length === 1 && !selection.warning &&
        (archive || selection.series[0].images.length === cbct.length),
        "Choose one complete, readable DICOM series.");
      message.textContent = "Building the 3D study…";
      load(ScanImport.volume(selection.series[0]), false);
      for (const [kind, surface] of surfaces) {
        arches[kind] = {...surface, label:"Awaiting alignment"};
        refreshArch(kind);
      }
      if (surfaces.size) {
        openTab("scans");
        document.getElementById("oralStatus").textContent =
          "Select Align for each attached arch. Review the fit before using the overlay.";
      }
      gate.className = "ready";
      drawSlice();
      drawScene();
      document.removeEventListener("click", blockTools, true);
    } catch (error) {
      fail(error);
    }
  }

  // The native host supplies sequential chunks, with byte offsets measured
  // before Base64 encoding. A terminal result or error seals this instance.
  window.importChunk = (kind, ext, total, offset, data, last) => {
    if (finished || window.parent !== window) return false;
    try {
      check(typeof last === "boolean" && typeof data === "string" && data.length > 0);
      if (!partial) {
        check(offset === 0);
        reserve(kind, ext, total);
        partial = {kind, ext, bytes:new Uint8Array(total), offset:0};
      }
      check(partial.kind === kind && partial.ext === ext && partial.offset === offset &&
        partial.bytes.length === total && data.length <= 4*Math.ceil((total-offset)/3));
      const raw = atob(data);
      check(raw.length && offset + raw.length <= total);
      for (let i = 0; i < raw.length; i++) partial.bytes[offset+i] = raw.charCodeAt(i);
      partial.offset += raw.length;
      if (partial.offset === total) {
        files.push(partial);
        partial = null;
      }
      if (last) {
        check(!partial);
        void processBatch();
      } else waitForData();
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };

  window.addEventListener("message", event => {
    if (finished || window.parent === window || event.source !== window.parent ||
        event.origin === "null" || event.origin !== location.origin ||
        event.data?.type !== "oyudent-case") return;
    try {
      check(Array.isArray(event.data.files));
      for (const {kind, ext, bytes} of event.data.files) {
        check(bytes instanceof Uint8Array && bytes.buffer instanceof ArrayBuffer);
        reserve(kind, ext, bytes.byteLength);
        files.push({kind, ext, bytes});
      }
      void processBatch();
    } catch (error) { fail(error); }
  });
  waitForData();

  // Oral-only cases do not have a reference volume. Render each arch in its
  // own coordinates instead of implying registration between separate scans.
  function previewArches(surfaces) {
    const grid = document.createElement("div");
    grid.className = "oral-previews";
    message.textContent = "Oral scans · Unregistered point preview. Drag to rotate and scroll to zoom. Attach a CBCT to this case for alignment.";
    gate.append(grid);
    for (const [kind, scan] of surfaces) {
      const panel = document.createElement("section");
      panel.className = "viewport";
      panel.innerHTML = '<div class="paneHead"><h2></h2><button>Reset view</button></div><div class="screen"><canvas tabindex="0"></canvas></div>';
      const name = kind === "upper" ? "Upper oral scan" : "Lower oral scan";
      panel.querySelector("h2").textContent = name;
      grid.append(panel);
      const canvas = panel.querySelector("canvas");
      canvas.setAttribute("aria-label", name + " · Arrow keys rotate, plus and minus zoom");
      const ctx = canvas.getContext("2d");
      let yaw = 0, pitch = -1.15, zoom = 1, drag, pending;
      function frame() {
        pending = false;
        const ratio = Math.min(2, devicePixelRatio || 1, 1600 / Math.max(canvas.clientWidth, canvas.clientHeight));
        const w = canvas.width = Math.round(canvas.clientWidth * ratio);
        const h = canvas.height = Math.round(canvas.clientHeight * ratio);
        const scale = Math.min(w,h) * zoom / scan.extent;
        const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
        const [cx,cy,cz] = scan.center;
        ctx.fillStyle = kind === "upper" ? "#d5b2ff" : "#ffac91";
        const dot = Math.max(2, 2*ratio);
        for (const [px,py,pz] of scan.points) {
          const x = px-cx, y = py-cy, z = pz-cz, d = s*x+c*y;
          ctx.globalAlpha = Math.max(.2,Math.min(1,.6-(a*d+b*z)/scan.extent));
          ctx.fillRect(w/2+scale*(c*x-s*y), h/2-scale*(a*z-b*d), dot, dot);
        }
      }
      function render() {
        if (!pending) {
          pending = true;
          requestAnimationFrame(frame);
        }
      }
      function scale(factor) {
        zoom = Math.min(6, Math.max(.4, zoom*factor));
        render();
      }
      panel.querySelector("button").onclick = () => { yaw = 0; pitch = -1.15; zoom = 1; render(); };
      canvas.onpointerdown = e => {
        drag = [e.pointerId,e.clientX,e.clientY,yaw,pitch];
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointermove = e => {
        if (drag?.[0] !== e.pointerId) return;
        yaw = drag[3] + (e.clientX-drag[1])*.01;
        pitch = drag[4] + (e.clientY-drag[2])*.01;
        render();
      };
      canvas.onlostpointercapture = () => { drag = null; };
      canvas.addEventListener("wheel", e => {
        e.preventDefault();
        scale(Math.exp(-e.deltaY*.001));
      }, {passive:false});
      canvas.onkeydown = e => {
        switch (e.key) {
          case "ArrowLeft": yaw -= .1; break;
          case "ArrowRight": yaw += .1; break;
          case "ArrowUp": pitch -= .1; break;
          case "ArrowDown": pitch += .1; break;
          case "+": case "=": scale(1.2); break;
          case "-": scale(1/1.2); break;
          default: return;
        }
        e.preventDefault();
        render();
      };
      new ResizeObserver(render).observe(canvas);
      render();
    }
  }
})();
