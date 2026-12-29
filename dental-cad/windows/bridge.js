"use strict";
// Injected by the Windows host, before the CAD bundle executes.
(() => {
  if (window !== top || location.href !== "https://oyudent-cad.invalid/app") return;
  const port = window.chrome.webview;
  let active, next = 1, deliver, initial;
  if (window.cadOpeningCase)initial=new Promise(resolve=>{deliver=resolve});
  function takeCase(){
    const promise=initial;
    initial=null;
    return promise;
  }

  function finish(id, result, error) {
    if (!active || id !== active.id) return;
    const task = active;
    active = null;
    clearTimeout(task.timer);
    if (error) task.reject(new Error(error));
    else task.resolve(result);
  }

  port.addEventListener("sharedbufferreceived", event => {
    const buffer = event.getBuffer(), id = event.additionalData.id;
    try {
      if(event.additionalData.initialCase){
        if(deliver){deliver(buffer.slice(0));deliver=null}
        return;
      }
      if (active?.id !== id || !active.bytes) return;
      clearTimeout(active.timer);
      if (buffer.byteLength !== active.bytes.byteLength) throw Error("Unexpected transfer length.");
      new Uint8Array(buffer).set(active.bytes);
      active.bytes = null;
    } catch (error) {
      port.postMessage("abort|" + id);
      finish(id, null, error.message);
      return;
    } finally {
      port.releaseBuffer(buffer);
    }
    port.postMessage("commit|" + id);
  });
  port.addEventListener("message", event => {
    const reply = event.data;
    if (reply==="initial-case-unavailable"&&deliver){deliver(null);deliver=null;return}
    if (reply && typeof reply === "object") finish(reply.id, reply.result, reply.error);
  });

  async function request(op, args, bytes = null) {
    if (active) throw Error("Finish the current desktop operation first.");
    const id = next++;
    const message = [op, id, ...args].join("|");
    return new Promise((resolve, reject) => {
      active = { id, resolve, reject, bytes, timer: setTimeout(() => {
        port.postMessage("abort|" + id);
        finish(id, null, "The desktop connection timed out.");
      }, 45000) };
      try { port.postMessage(message); }
      catch (error) { finish(id, null, error.message); }
    });
  }

  async function transfer(op, input, name = "") {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (!bytes.byteLength || bytes.byteLength > 256 * 1024 * 1024)
      throw Error("This desktop operation supports 1 byte to 256 MiB.");
    return request(op, [bytes.byteLength, encodeURIComponent(name)], bytes);
  }

  function checkClick() {
    if (!navigator.userActivation?.isActive)
      throw Error("Select a library source to continue.");
  }
  async function openLibrary(key) {
    if (key !== "dundee" && key !== "teethzip") throw Error("Unknown library source.");
    checkClick();
    return request("openLibrary", [key]);
  }
  async function downloadLibrary() {
    checkClick();
    const data = await request("downloadLibrary", []);
    const limit = 4 * 1024 * 1024;
    if (typeof data !== "string" || data.length > Math.ceil(limit / 3) * 4)
      throw Error("Unexpected library response.");
    const raw = atob(data);
    if (raw.length < 30 || raw.length > limit || !raw.startsWith("PK\x03\x04"))
      throw Error("A library ZIP up to 4 MiB is required.");
    return new File([Uint8Array.from(raw, c => c.charCodeAt(0))], "Dundee.zip",
      {type:"application/zip"});
  }

  Object.defineProperty(window, "oyudentDesktop", {value: Object.freeze({
    platform: "windows",takeCase,
    openLibrary, downloadLibrary,
    auditSTL: data => transfer("audit", data),
    save: (data, name) => transfer("save", data, name)
  })});
})();
