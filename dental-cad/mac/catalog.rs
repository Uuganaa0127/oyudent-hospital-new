// Public teaching library. All URLs are fixed here. No web-provided URL,
// patient information, form fields or exported bytes enter the request.
// WebKit and NSURLSession callbacks run exclusively on the main queue.
use super::*;
impl crate::metal::Sub for usize {
    type Output = usize;
    fn sub(self,other:Self)->Self {self-other}
}
#[repr(C)] struct Range{start:usize,length:usize}
unsafe extern "C" {
    #[link_name="objc_msgSend"] fn interval(o:Id,s:Id,x:f64);
    #[link_name="objc_msgSend"] fn slice(o:Id,s:Id,range:Range)->Id;
    #[link_name="objc_msgSend"] fn encode(o:Id,s:Id,options:usize)->Id;
}
static mut SESSION:Id=NIL;
static mut TASK:Id=NIL;
static mut DATA:Id=NIL;
static mut OFFSET:usize=0;
static mut STATE:u8=0; // idle, waiting for headers, receiving, ready, failed
const MAX:usize=4194304;
const CHUNK:usize=786432;

unsafe fn url(text:Id)->Id{one(cls!(b"NSURL\0"),sel!(b"URLWithString:\0"),text)}
unsafe fn archive()->Id{
    url(ns!(b"https://codeload.github.com/sameralseedbth-Dental/dental-3d-models/zip/refs/heads/main\0"))
}
pub(super) unsafe fn open(key:Id,h:*mut Reply){
    if let 0=test(key,sel!(b"isKindOfClass:\0"),cls!(b"NSString\0")){
        return reply(h,NIL,ns!(b"Select a library source.\0"));
    }
    let site=if let 1=test(key,sel!(b"isEqualToString:\0"),ns!(b"dundee\0")){
        url(ns!(b"https://sketchfab.com/DundeeDental/collections/permanent-teeth-4c0d0548c40c463c8cdceb6e0d08df7f\0"))
    }else if let 1=test(key,sel!(b"isEqualToString:\0"),ns!(b"teethzip\0")){
        url(ns!(b"https://github.com/sameralseedbth-Dental/dental-3d-models/archive/refs/heads/main.zip\0"))
    }else{return reply(h,NIL,ns!(b"Unknown library source.\0"))};
    let workspace=get(cls!(b"NSWorkspace\0"),sel!(b"sharedWorkspace\0"));
    if let 1=test(workspace,sel!(b"openURL:\0"),site){reply(h,ns!(b"opened\0"),NIL)}
    else{reply(h,NIL,ns!(b"Cannot open the library in your default browser.\0"))}
}
pub(super) unsafe fn clear(){
    STATE=0;
    void(SESSION,sel!(b"invalidateAndCancel\0"));
    void(SESSION,sel!(b"release\0"));SESSION=NIL;
    void(TASK,sel!(b"release\0"));TASK=NIL;
    void(DATA,sel!(b"release\0"));DATA=NIL;
    OFFSET=0;
}
pub(super) unsafe fn begin(h:*mut Reply){
    clear();
    let config=get(cls!(b"NSURLSessionConfiguration\0"),sel!(b"ephemeralSessionConfiguration\0"));
    set(config,sel!(b"setHTTPCookieStorage:\0"),NIL);
    set(config,sel!(b"setURLCredentialStorage:\0"),NIL);
    set(config,sel!(b"setURLCache:\0"),NIL);
    flag(config,sel!(b"setHTTPShouldSetCookies:\0"),0);
    interval(config,sel!(b"setTimeoutIntervalForRequest:\0"),12.0);
    interval(config,sel!(b"setTimeoutIntervalForResource:\0"),40.0);
    let queue=get(cls!(b"NSOperationQueue\0"),sel!(b"mainQueue\0"));
    let session=three(cls!(b"NSURLSession\0"),sel!(b"sessionWithConfiguration:delegate:delegateQueue:\0"),
        config,DELEGATE,queue);
    SESSION=get(session,sel!(b"retain\0"));
    TASK=get(one(SESSION,sel!(b"dataTaskWithURL:\0"),archive()),sel!(b"retain\0"));
    if let 0=TASK as usize{
        clear();return reply(h,NIL,ns!(b"Could not start the library transfer.\0"));
    }
    DATA=new!(b"NSMutableData\0");STATE=1;
    void(TASK,sel!(b"resume\0"));
    reply(h,ns!(b"started\0"),NIL);
}
unsafe fn current(session:Id,task:Id)->bool{
    if let 0=test(session,sel!(b"isEqual:\0"),SESSION){return false;}
    if let 0=test(task,sel!(b"isEqual:\0"),TASK){return false;}
    true
}
// Reject any redirect, including same-host ones. The fallback external link
// is the user's separate explicit choice and runs in the system browser.
unsafe extern "C" fn redirect(_:Id,_:Id,_:Id,_:Id,_:Id,_:Id,handler:*mut OpenBlock){
    ((*handler).call)(handler as Id,NIL);
}
unsafe extern "C" fn headers(_:Id,_:Id,s:Id,t:Id,response:Id,handler:*mut Policy){
    let mut disposition=0i64;
    if current(s,t){
        if let 1=STATE{
            STATE=4;
            if let 1=test(get(response,sel!(b"URL\0")),sel!(b"isEqual:\0"),archive()){
                if let 200=int(response,sel!(b"statusCode\0")){
                    // Negative means unknown. The streaming cap still applies.
                    if let ..=4194304=int(response,sel!(b"expectedContentLength\0")){
                        STATE=2;disposition=1;
                    }
                }
            }
        }
    }
    ((*handler).call)(handler as Id,disposition);
}
unsafe extern "C" fn data(_:Id,_:Id,s:Id,t:Id,part:Id){
    if current(s,t){
        if let 2=STATE{
            let n=int(DATA,sel!(b"length\0")) as usize;
            if MAX-n<int(part,sel!(b"length\0")) as usize{
                STATE=4;void(t,sel!(b"cancel\0"));
            }else{set(DATA,sel!(b"appendData:\0"),part);}
        }
    }
}
unsafe extern "C" fn finished(_:Id,_:Id,s:Id,t:Id,error:Id){
    if current(s,t){
        if let 2=STATE{
            if let 0=error as usize{
                if let 22..=4194304=int(DATA,sel!(b"length\0")){STATE=3;return;}
            }
        }
        STATE=4;
    }
}
pub(super) unsafe fn read(h:*mut Reply){
    match STATE{
        1|2=>reply(h,ns!(b".\0"),NIL),
        3=>{
            let n=int(DATA,sel!(b"length\0")) as usize;
            let left=n-OFFSET;
            if let 0=left{return reply(h,ns!(b"\0"),NIL);}
            let length=if left<CHUNK{left}else{CHUNK};
            let part=slice(DATA,sel!(b"subdataWithRange:\0"),Range{start:OFFSET,length});
            let value=encode(part,sel!(b"base64EncodedStringWithOptions:\0"),0);
            OFFSET=OFFSET+length;
            reply(h,value,NIL);
        },
        _=>reply(h,NIL,ns!(b"Could not download the public tooth library. Check the connection or import a ZIP.\0"))
    }
}
pub(super) unsafe fn install(t:Id){
    class_addProtocol(t,objc_getProtocol(c!(b"NSURLSessionDataDelegate\0")));
    bind!(t,b"URLSession:task:willPerformHTTPRedirection:newRequest:completionHandler:\0",redirect,b"v@:@@@@@?\0");
    bind!(t,b"URLSession:dataTask:didReceiveResponse:completionHandler:\0",headers,b"v@:@@@@?\0");
    bind!(t,b"URLSession:dataTask:didReceiveData:\0",data,b"v@:@@@\0");
    bind!(t,b"URLSession:task:didCompleteWithError:\0",finished,b"v@:@@@\0");
}
