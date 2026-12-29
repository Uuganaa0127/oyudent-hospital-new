"""3D Slicer CBCTDentalSurgery, PreDentalSurgery.gipl.gz only. Research smoke test."""
import sys, subprocess, json, gzip, hashlib, struct
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
import server,threading

viewer = Path(__file__).resolve().parents[1] / "cbct-jaw-studio"
digest = "7bfa16945629c319a439f414cfb7edddd2a97ba97753e12eede3b56a0eb09968"

def dicom():
    raw=(Path.home()/"Downloads"/digest).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==digest
    data=gzip.decompress(raw)
    assert struct.unpack(">5H3f",data[:22])==(360,360,330,1,15,.5,.5,.5)
    pixels=np.frombuffer(data[256:],">i2").astype("<i2").tobytes()
    def tag(key,vr,value):
        if isinstance(value,int):
            value=struct.pack("<H",value)
        if isinstance(value,str):
            value=value.encode()
            if len(value)%2:
                value+=b"\0" if vr=="UI" else b" "
        length=struct.pack("<HI",0,len(value)) if vr=="OW" else struct.pack("<H",len(value))
        return struct.pack("<HH",key>>16,key&65535)+vr.encode()+length+value
    syntax=tag(0x20010,"UI","1.2.840.10008.1.2.1")
    # Generated test identifiers and assumed LPS axes. No verified laterality.
    return b"".join([bytes(128),b"DICM",tag(0x20000,"UL",struct.pack("<I",len(syntax))),syntax,
        tag(0x80060,"CS","CT"),tag(0x180088,"DS","0.5"),tag(0x20000d,"UI","2.25.255"),
        tag(0x20000e,"UI","2.25.256"),tag(0x200032,"DS",r"0\0\0"),tag(0x200037,"DS",r"1\0\0\0\1\0"),
        tag(0x200052,"UI","2.25.257"),tag(0x280002,"US",1),tag(0x280004,"CS","MONOCHROME2"),
        tag(0x280008,"IS","330"),tag(0x280010,"US",360),tag(0x280011,"US",360),tag(0x280030,"DS",r"0.5\0.5"),
        tag(0x280100,"US",16),tag(0x280101,"US",16),tag(0x280102,"US",15),tag(0x280103,"US",1),
        tag(0x281052,"DS","0"),tag(0x281053,"DS","1"),tag(0x7fe00010,"OW",pixels)])

def sample(url):
    script = """
const assert=require('node:assert/strict'),I=require('./import'),D=require('./dental');
(async()=>{
const origin=process.argv[1],request=global.fetch;
global.fetch=(url,opts={})=>request(origin+url,{...opts,headers:{...opts.headers,Origin:origin}});
const html=await (await fetch('/')).text();
function element(){
  return {children:[],append(x){this.children.push(x)},replaceChildren(){this.children=[]},
    setAttribute(){},querySelector(k){return this[k]??=element()},
    querySelectorAll(){return this.inputs??=[element(),element(),element()]}};
}
const nodes={},$=id=>nodes[id]??=element();
Object.assign(global,{$,location:{hostname:"127.0.0.1"},document:{
  querySelector:k=>html.includes('name="anatomy-ai"')?{content:html.match(/name="local-ai" content="([^"]+)"/)[1]}:null,
  addEventListener(){},createElement:element},CBCT:require('./core'),Surface:require('./surface'),drawScene(){}});
global.ToothAI=require('./tooth-ai');
const file=new File([require('fs').readFileSync(0)],"public.dcm");
const parsed=await I.collect([file],()=>{},()=>true);
const v=I.volume(parsed.series[0]),g=D.dentalGeometry(v,[0,1,2],[1,1,1]);
require('assert').deepEqual(v.dims,[360,360,330]);
const sample=[];for(let i=0;i<v.data.length;i+=Math.floor(v.data.length/100000))sample.push(v.data[i]);
sample.sort((x,y)=>x-y);
const low=sample[Math.floor(sample.length*.01)],high=sample[Math.floor(sample.length*.998)];
const arch=g.detect(low+(high-low)*.75),path=D.dentalPath(arch.points,.3);
Object.assign(global,{volume:v,dental:g,panorama:{path:()=>path}});
$('bite').valueAsNumber=arch.bite;
$('autoPrediction').checked=true;
const A=require('./anatomy-ai');
await A.imported(false);
console.log($('predictionStatus').textContent);
const model=A.surface();
assert(model && model.sections.length>0);
assert.equal($('predictionList').children.length,model.sections.length);
console.log("Surfaces",model.sections.map(s=>s.title),model.triangles.length/3);
assert(model.vertices.every(Number.isFinite));
let frame={width:480,height:480,data:new Uint8ClampedArray(480*480*4)};
function render(){
frame.data.fill(0);A.raster(model,frame,new Float32Array(480*480).fill(Infinity),([x,y,z])=>[x*2.5,450-z*2.5,y],[],()=>1,-Infinity,0);
return frame.data.filter((v,i)=>i%4===3&&v>0).length}
const total=render();console.log("All pixels",total);assert(total>0);
$('canalPredictions').onclick();
console.log("Canal pixels",render());
$('teethPredictions').onclick();
console.log("Teeth pixels",render());
for(const s of model.sections)s.visible=false;
assert.equal(render(),0);
$('showPredictions').onclick();
const row=$('predictionList').children[0];
row.button.onclick();
assert.equal(model.sections.filter(s=>s.visible).length,1);
row.inputs[1].value='#ff0000';row.inputs[1].oninput();
row.inputs[2].valueAsNumber=40;row.inputs[2].oninput();
assert.equal(model.sections[0].alpha,.4);
assert.deepEqual(model.sections[0].rgb,[1,0,0]);
A.reset();assert.equal(A.surface(),null);
console.log('Automatic import, API, layers, controls and reset passed with simulated DOM.');
})().catch(e=>{console.error(e);process.exitCode=1})
"""
    subprocess.run(["node","-e",script,url],input=dicom(),cwd=viewer,check=True)

if __name__=="__main__":
    with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as srv:
        srv.address = "127.0.0.1:" + str(srv.server_port)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            sample("http://" + srv.address)
        finally:
            srv.shutdown()
