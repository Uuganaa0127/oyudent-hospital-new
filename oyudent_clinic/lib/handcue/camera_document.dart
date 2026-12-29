/// Shared source for the desktop loopback page and the inline web camera.
/// The parent never receives a frame, audio, file, identifier or camera label.
String cameraDocument({required bool mn, required bool embedded}) {
  String t(String en, String mongolian) => mn ? mongolian : en;
  return '''
<!doctype html><html lang="${mn ? 'mn' : 'en'}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta charset="utf-8"><title>HandCue · Oyudent</title>
<style>
*{box-sizing:border-box}body{background:#132b42;color:white;font:14px system-ui;margin:0;text-align:center}
main{width:min(100%, 720px);margin:auto}
#frame{position:relative;aspect-ratio:16/9;overflow:hidden}
video{width:100%;height:100%;transform:scaleX(-1);object-fit:fill}
#zones{position:absolute;inset:20% 0;display:flex;justify-content:space-around}
.zone{font-weight:600;font-size:clamp(11px,3.7vw,18px);width:25%;display:grid;align-items:end;padding-bottom:.5rem;
background:linear-gradient(transparent 30%,#0b1b37cb);border:1px dashed #d4e2f2;border-radius:12px}
.active{border:2px solid #61f0cf;background:#10877575}
footer{padding:8px;display:flex;gap:8px;align-items:center;justify-content:center}
button{border:1px solid #a9bccd;color:white;background:#16354c;border-radius:8px;padding:8px;cursor:pointer}
button:disabled{opacity:.45}#status{font-size:13px;padding:8px 8px 0}
</style>
<main>
${embedded ? '' : '<h2>HandCue</h2><p>${t('Keep this tab visible beside the clinic window.', 'Энэ цонхыг эмнэлгийн програмын хажууд нээлттэй байлгана уу.')}</p>'}
<div id="frame"><video muted playsinline autoplay></video>
<div id="zones">
<div class="zone">${t('Previous', 'Өмнөх')}</div>
<div class="zone">${t('Flag', 'Тэмдэглэх')}</div>
<div class="zone">${t('Next', 'Дараах')}</div>
</div></div>
<div role="status" id="status">${t('Waiting for camera permission…', 'Камерын зөвшөөрөл хүлээж байна…')}</div>
<footer>
<button id="calibrate" disabled>${t('Reset background', 'Дэвсгэр шинэчлэх')}</button>
<button id="stop">${t('Stop', 'Зогсоох')}</button>
</footer>
</main>
<script>
const video = document.querySelector('video'), zones = document.querySelectorAll('.zone'),
  statusLine = document.getElementById('status'), reset = document.getElementById('calibrate'),
  stop = document.getElementById('stop'), canvas = document.createElement('canvas');
canvas.width = 96; canvas.height = 54;
const ctx = canvas.getContext('2d',{willReadFrequently:true});
let stream, timer, baseline, readyAt, stopped = false;
async function send(value) {
  ${embedded ? "parent.postMessage('handcue:'+value, location.ancestorOrigins?.[0] || window.origin);" : """
  const response = await fetch(location.href, {
    method:'POST',headers:{'Content-Type':'text/plain'},body:value,
    cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(2500)
  });
  if (!response.ok) throw Error('Stopped');
  """}
}
function finish(reason) {
  if (stopped) return;
  stopped = true;
  clearTimeout(timer);
  stream?.getTracks().forEach(track => track.stop());
  baseline = null;
  canvas.width = 0;
  video.srcObject = null;
  reset.disabled = stop.disabled = true;
  statusLine.textContent = reason === 'error' ? '${t('Camera unavailable. Check permissions.', 'Камерын зөвшөөрлийг шалгана уу.')}' : '${t('Camera off', 'Камер унтарсан')}';
  send(reason).catch(()=>{});
}
function calibrate() {
  baseline = null;
  readyAt = performance.now() + 1800;
  zones.forEach(zone => zone.classList.remove('active'));
  statusLine.textContent = '${t('Clear all three zones…', 'Гурван хэсгээс гараа холдуулна уу…')}';
}
reset.onclick = calibrate;
stop.onclick = () => finish('stop');
window.addEventListener('pagehide', () => finish('stop'));
document.addEventListener('visibilitychange', () => {if(document.hidden) finish('stop')});
setTimeout(()=>finish('stop'), 15*60*1000);
function foreground(rgba, reference) {
  // Each 24 x 32 region matches one overlay. Mirror like the video.
  const amounts = [];
  for (let z=0;z<3;z++){
    let count=0;
    const start=(2-z)*32+4;
    for(let y=11;y<43;y++){
      for(let x=start;x<start+24;x++){
        const i=(y*96+x)*4;
        const delta = Math.abs(rgba[i]-reference[i])+
          Math.abs(rgba[i+1]-reference[i+1])+Math.abs(rgba[i+2]-reference[i+2]);
        if(delta>111) count++;
      }
    }
    amounts.push(Math.round(count*100/768));
  }
  return amounts;
}
async function sample(){
  if(stopped) return;
  try{
    if(video.readyState < 2 || performance.now()<readyAt) {
      await send('wait');
    }else{
      ctx.drawImage(video,0,0,96,54);
      const rgba=ctx.getImageData(0,0,96,54).data;
      if(!baseline) {
        baseline=rgba;
        statusLine.textContent='${t('Hold one zone, then withdraw your hand.', 'Нэг хэсэгт гараа бариад буцааж авна уу.')}';
      }
      const areas = foreground(rgba,baseline);
      zones.forEach((zone,i)=>zone.classList.toggle('active',areas[i]>=22));
      await send(areas.join(','));
    }
  }catch(_){finish('error');return}
  if(!stopped) timer = setTimeout(sample,95);
}
async function start(){
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:640,height:360},audio:false});
    if(stopped){ stream.getTracks().forEach(track=>track.stop()); return }
    stream.getVideoTracks()[0].onended=()=>finish('stop');
    video.srcObject=stream;
    await video.play();
    if(stopped)return;
    reset.disabled=false;
    calibrate();
    sample();
  }catch(_){finish('error')}
}
start();
</script></html>
''';
}
