// Optional native verification aid. One Metal thread reads one binary STL
// triangle. The normal and attribute fields are ignored. The caller retains
// the original STL geometry checks and owns the decision to export.
#![allow(clashing_extern_declarations)]

// This tiny launcher is compiled with no_core. The lang items here give
// rustc its normal primitive arithmetic and comparisons for the audit.
use crate::Sized;
#[allow(dead_code)]
#[lang="add"]
pub trait Add<Rhs=Self> { type Output; fn add(self,rhs:Rhs)->Self::Output; }
impl Add for usize { type Output=usize; fn add(self,rhs:Self)->Self { self+rhs } }
impl Add for f64 { type Output=f64; fn add(self,rhs:Self)->Self { self+rhs } }
#[allow(dead_code)]
#[lang="sub"]
pub trait Sub<Rhs=Self> { type Output; fn sub(self,rhs:Rhs)->Self::Output; }
impl Sub for f64 { type Output=f64; fn sub(self,rhs:Self)->Self { self-rhs } }
#[allow(dead_code)]
#[lang="mul"]
pub trait Mul<Rhs=Self> { type Output; fn mul(self,rhs:Rhs)->Self::Output; }
impl Mul for usize { type Output=usize; fn mul(self,rhs:Self)->Self { self*rhs } }
#[allow(dead_code)]
#[lang="shr"]
pub trait Shr<Rhs=Self> { type Output; fn shr(self,rhs:Rhs)->Self::Output; }
impl Shr for usize { type Output=usize; fn shr(self,rhs:Self)->Self { self>>rhs } }
#[lang="legacy_receiver"]
pub trait LegacyReceiver {}
impl<T> LegacyReceiver for &T {}
#[allow(dead_code)]
#[lang="partial_ord"]
pub trait PartialOrd<Rhs=Self>:Sized { fn lt(&self,other:&Rhs)->bool; }
impl PartialOrd for usize { fn lt(&self,other:&usize)->bool { *self < *other } }
impl PartialOrd for f64 { fn lt(&self,other:&f64)->bool { *self < *other } }

type Obj=*mut u8;
type Str=*const u8;
const NIL:Obj=0 as Obj;
#[repr(C)]
struct Size { width:usize, height:usize, depth:usize }

// objc_msgSend must see the exact ABI for each call, especially when
// passing doubles and the two 24-byte MTLSize structs on Apple silicon.
unsafe extern "C" {
    fn dlopen(path:Str,flags:i32)->Obj;
    fn dlsym(handle:Obj,name:Str)->Obj;
    fn dlclose(handle:Obj)->i32;
    fn objc_getClass(name:Str)->Obj;
    fn objc_autoreleasePoolPush()->Obj;
    fn objc_autoreleasePoolPop(pool:Obj);
    fn sel_registerName(name:Str)->Obj;
    #[link_name="objc_msgSend"] fn get(o:Obj,s:Obj)->Obj;
    #[link_name="objc_msgSend"] fn perform(o:Obj,s:Obj);
    #[link_name="objc_msgSend"] fn send(o:Obj,s:Obj,p:Obj)->Obj;
    #[link_name="objc_msgSend"] fn two(o:Obj,s:Obj,a:Obj,b:Obj)->Obj;
    #[link_name="objc_msgSend"] fn three(o:Obj,s:Obj,a:Obj,b:Obj,c:Obj)->Obj;
    #[link_name="objc_msgSend"] fn string(o:Obj,s:Obj,v:Str)->Obj;
    #[link_name="objc_msgSend"] fn integer(o:Obj,s:Obj)->usize;
    #[link_name="objc_msgSend"] fn boxed_float(o:Obj,s:Obj,v:f64)->Obj;
    #[link_name="objc_msgSend"] fn boxed_count(o:Obj,s:Obj,v:usize)->Obj;
    #[link_name="objc_msgSend"] fn set(o:Obj,s:Obj,v:Obj,k:Obj);
    #[link_name="objc_msgSend"] fn serialize(o:Obj,s:Obj,v:Obj,options:usize,error:Obj)->Obj;
    #[link_name="objc_msgSend"] fn from_data(o:Obj,s:Obj,data:Obj,encoding:usize)->Obj;
    #[link_name="objc_msgSend"] fn input(o:Obj,s:Obj,bytes:Obj,n:usize,options:usize)->Obj;
    #[link_name="objc_msgSend"] fn output(o:Obj,s:Obj,n:usize,options:usize)->Obj;
    #[link_name="objc_msgSend"] fn bind(o:Obj,s:Obj,p:Obj,offset:usize,i:usize);
    #[link_name="objc_msgSend"] fn use_pipeline(o:Obj,s:Obj,p:Obj);
    #[link_name="objc_msgSend"] fn launch(o:Obj,s:Obj,n:Size,group:Size);
}
macro_rules! c { ($s:expr)=>{ $s as *const _ as Str } }
macro_rules! sel { ($s:expr)=>{ sel_registerName(c!($s)) } }
macro_rules! class { ($s:expr)=>{ objc_getClass(c!($s)) } }
unsafe fn ns(bytes:Str)->Obj {
    string(class!(b"NSString\0"),sel!(b"stringWithUTF8String:\0"),bytes)
}
unsafe fn owned(o:Obj)->Obj {
    // Sending autorelease to nil returns nil. Every +1 reference is
    // balanced in audit's inner autorelease pool, including early exits.
    get(o,sel!(b"autorelease\0"))
}
fn nil(o:Obj)->bool { (o as usize)<1 }

// Binary STL records have a 50-byte stride, so casting a face to float*
// would be unaligned on half the triangles. Read exact little-endian bits.
// Subtracting the first vertex gives a local tetrahedron origin, reducing
// cancellation for closed designs translated away from scanner origin.
unsafe fn source()->Obj {
    ns(c!(b"#include <metal_stdlib>
using namespace metal;
inline uint readLE(device const uchar *p) {
    return uint(p[0]) | (uint(p[1]) << 8) |
           (uint(p[2]) << 16) | (uint(p[3]) << 24);
}
inline float3 point3(device const uchar *p) {
    return float3(as_type<float>(readLE(p)), as_type<float>(readLE(p+4)),
                  as_type<float>(readLE(p+8)));
}
kernel void stlAudit(device const uchar *bytes [[buffer(0)]],
                     device float2 *metrics [[buffer(1)]],
                     uint i [[thread_position_in_grid]]) {
    if (i >= readLE(bytes+80)) return;
    device const uchar *p = bytes+96+50*i;
    float3 a = point3(p), b = point3(p+12), c = point3(p+24);
    float3 normal = cross(b-a,c-a);
    float3 origin = point3(bytes+96);
    metrics[i] = float2(0.5f*length(normal),dot(a-origin,normal)/6.0f);
}
\0"))
}

unsafe fn json(n:usize,area:f64,volume:f64,device:Obj)->Obj {
    let fields=get(class!(b"NSMutableDictionary\0"),sel!(b"dictionary\0"));
    let number=class!(b"NSNumber\0");
    let faces=boxed_count(number,sel!(b"numberWithUnsignedLongLong:\0"),n);
    let value=sel!(b"numberWithDouble:\0");
    let surface=boxed_float(number,value,area);
    let solid=boxed_float(number,value,volume);
    let name=get(device,sel!(b"name\0"));
    if nil(name)||nil(faces)||nil(surface)||nil(solid)||nil(fields) { return NIL; }
    let setter=sel!(b"setObject:forKey:\0");
    set(fields,setter,faces,ns(c!(b"faces\0")));
    set(fields,setter,surface,ns(c!(b"area\0")));
    set(fields,setter,solid,ns(c!(b"volume\0")));
    set(fields,setter,name,ns(c!(b"device\0")));
    let bytes=serialize(class!(b"NSJSONSerialization\0"),sel!(b"dataWithJSONObject:options:error:\0"),fields,0,NIL);
    if nil(bytes) { return NIL; }
    owned(from_data(get(class!(b"NSString\0"),sel!(b"alloc\0")),sel!(b"initWithData:encoding:\0"),bytes,4))
}

// No reductions or atomics in device float precision. Each thread writes
// one float2, then the host reduces in f64 after command completion.
unsafe fn compute(device:Obj,bytes:Obj,length:usize,n:usize)->Obj {
    let src=source();
    if nil(device)||nil(src){return NIL;}
    let library=owned(three(device,sel!(b"newLibraryWithSource:options:error:\0"),src,NIL,NIL));
    if nil(library){return NIL;}
    let kernel=owned(send(library,sel!(b"newFunctionWithName:\0"),ns(c!(b"stlAudit\0"))));
    if nil(kernel){return NIL;}
    let pipeline=owned(two(device,sel!(b"newComputePipelineStateWithFunction:error:\0"),kernel,NIL));
    if nil(pipeline)||integer(pipeline,sel!(b"maxTotalThreadsPerThreadgroup\0"))<64{return NIL;}
    let queue=owned(get(device,sel!(b"newCommandQueue\0")));
    if nil(queue){return NIL;}
    // Zero options means shared storage and the default CPU cache mode.
    let src_buf=owned(input(device,sel!(b"newBufferWithBytes:length:options:\0"),bytes,length,0));
    let dst_buf=owned(output(device,sel!(b"newBufferWithLength:options:\0"),8*n,0));
    if nil(src_buf)||nil(dst_buf){return NIL;}
    let cmd=get(queue,sel!(b"commandBuffer\0"));
    let encoder=get(cmd,sel!(b"computeCommandEncoder\0"));
    if nil(encoder){return NIL;}
    use_pipeline(encoder,sel!(b"setComputePipelineState:\0"),pipeline);
    let slot=sel!(b"setBuffer:offset:atIndex:\0");
    bind(encoder,slot,src_buf,0,0);
    bind(encoder,slot,dst_buf,0,1);
    launch(encoder,sel!(b"dispatchThreadgroups:threadsPerThreadgroup:\0"),
        Size{width:(n+63)>>6usize,height:1,depth:1},Size{width:64,height:1,depth:1});
    perform(encoder,sel!(b"endEncoding\0"));
    perform(cmd,sel!(b"commit\0"));
    perform(cmd,sel!(b"waitUntilCompleted\0"));
    match integer(cmd,sel!(b"status\0")) { 4=>{}, _=>return NIL }
    let values=get(dst_buf,sel!(b"contents\0"));
    if nil(values){return NIL;}
    let mut area=0.0f64;
    let mut volume=0.0f64;
    let mut i=0usize;
    while i<n {
        let ptr=(values as usize)+8*i;
        let face_area=*(ptr as *const f32) as f64;
        if 0.0<face_area&&face_area<1.0e15 {area=area+face_area;} else {return NIL;}
        volume=volume+(*((ptr+4) as *const f32) as f64);
        i=i+1;
    }
    if volume<0.0 {volume=0.0-volume;}
    if 0.0<volume&&volume<1.0e25 {json(n,area,volume,device)} else {NIL}
}

type CreateDevice=unsafe extern "C" fn()->Obj;

/// data must contain the checked binary STL and stay unchanged and alive
/// for the entire call. Returns an autoreleased NSString or nil. Call from
/// a thread with an outer autorelease pool. No filename or patient fields
/// are included in the local audit.
pub unsafe fn audit(data:Obj)->Obj {
    if nil(data){return NIL;}
    let length=integer(data,sel!(b"length\0"));
    if length<134||100000084usize<length{return NIL;}
    let bytes=get(data,sel!(b"bytes\0"));
    if nil(bytes){return NIL;}
    let p=(bytes as usize)+80;
    // NSData bytes need not be 32-bit aligned.
    let n=*(p as *const u8) as usize+256*(*((p+1) as *const u8) as usize)
        +65536*(*((p+2) as *const u8) as usize)+16777216*(*((p+3) as *const u8) as usize);
    let expected=84+50*n;
    if expected<length||length<expected{return NIL;}
    let handle=dlopen(c!(b"/System/Library/Frameworks/Metal.framework/Metal\0"),1);
    if nil(handle){return NIL;}
    let address=dlsym(handle,c!(b"MTLCreateSystemDefaultDevice\0"));
    if nil(address){dlclose(handle);return NIL;}
    let pool=objc_autoreleasePoolPush();
    // POSIX dlsym produced a non-null C function address for this handle.
    // Both supported macOS ABIs store it in one pointer-sized slot.
    let device=owned((*(&address as *const Obj as *const CreateDevice))());
    let result=get(compute(device,bytes,length,n),sel!(b"retain\0"));
    objc_autoreleasePoolPop(pool);
    dlclose(handle);
    owned(result)
}
