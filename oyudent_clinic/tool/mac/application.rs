// 64-bit Cocoa/WebKit host, sharing the public Objective-C ABI conventions
// used by dental-cad/mac/application.rs. No private WebKit selectors.
#![feature(no_core,lang_items)]
#![no_core]
#![no_main]
#![allow(internal_features,clashing_extern_declarations)]
#[lang="pointee_sized"] pub trait PointeeSized {}
#[lang="meta_sized"] pub trait MetaSized: PointeeSized {}
#[lang="sized"] pub trait Sized: MetaSized {}
#[lang="drop_glue"] pub unsafe fn drop_in_place<T: ?Sized>(_: *mut T) {}
#[lang="copy"] pub trait Copy {}
#[lang="freeze"] pub unsafe trait Freeze {}
#[lang="sync"] pub unsafe trait Sync {}
impl Copy for bool {} impl Copy for u8 {} impl Copy for u32 {} impl Copy for u64 {}
impl Copy for i8 {} impl Copy for i32 {} impl Copy for i64 {}
impl Copy for usize {} impl Copy for f32 {} impl Copy for f64 {}
impl<T> Copy for *mut T {} impl<T> Copy for *const T {}
type Id=*mut u8;
type Str=*const u8;
const NIL:Id=0 as Id;
#[repr(C)] struct Rect { x:f64,y:f64,w:f64,h:f64 }
#[repr(C)] struct Size { w:f64,h:f64 }
unsafe extern "C" {
    fn dlopen(path:Str, flags:i32)->Id;
    fn objc_getClass(name:Str)->Id;
    fn sel_registerName(name:Str)->Id;
    fn objc_getProtocol(name:Str)->Id;
    fn objc_allocateClassPair(base:Id,name:Str,bytes:usize)->Id;
    fn class_addMethod(class:Id,sel:Id,imp:Id,encoding:Str)->i8;
    fn class_addProtocol(class:Id,proto:Id)->i8;
    fn objc_registerClassPair(class:Id);
    fn objc_autoreleasePoolPush()->Id;
    fn objc_autoreleasePoolPop(pool:Id);
    #[link_name="objc_msgSend"] fn get(obj:Id,sel:Id)->Id;
    #[link_name="objc_msgSend"] fn one(obj:Id,sel:Id,x:Id)->Id;
    #[link_name="objc_msgSend"] fn two(obj:Id,sel:Id,x:Id,y:Id)->Id;
    #[link_name="objc_msgSend"] fn three(obj:Id,sel:Id,x:Id,y:Id,z:Id)->Id;
    #[link_name="objc_msgSend"] fn register(obj:Id,sel:Id,x:Id,y:Id,z:Id);
    #[link_name="objc_msgSend"] fn policy_set(obj:Id,sel:Id,x:i64)->i8;
    #[link_name="objc_msgSend"] fn void(obj:Id,sel:Id);
    #[link_name="objc_msgSend"] fn set(obj:Id,sel:Id,x:Id);
    #[link_name="objc_msgSend"] fn int(obj:Id,sel:Id)->i64;
    #[link_name="objc_msgSend"] fn boolean(obj:Id,sel:Id)->i8;
    #[link_name="objc_msgSend"] fn test(obj:Id,sel:Id,x:Id)->i8;
    #[link_name="objc_msgSend"] fn flag(obj:Id,sel:Id,x:i8);
    #[link_name="objc_msgSend"] fn number(obj:Id,sel:Id,x:i64);
    #[link_name="objc_msgSend"] fn window_init(obj:Id,sel:Id,r:Rect,style:usize,backing:usize,defer:i8)->Id;
    #[link_name="objc_msgSend"] fn size(obj:Id,sel:Id,s:Size);
    #[link_name="objc_msgSend"] fn view_init(obj:Id,sel:Id,r:Rect,configuration:Id)->Id;
    #[link_name="objc_msgSend"] fn string(obj:Id,sel:Id,s:Str)->Id;
    #[link_name="objc_msgSend"] fn decode(obj:Id,sel:Id,s:Id,options:usize)->Id;
    #[link_name="objc_msgSend"] fn user_script(obj:Id,sel:Id,source:Id,time:i64,main:i8)->Id;
    #[link_name="objc_msgSend"] fn data_encoding(obj:Id,sel:Id,encoding:usize)->Id;
    #[link_name="objc_msgSend"] fn pipe_write(obj:Id,sel:Id,data:Id,error:Id)->i8;
    fn exit(code:i32)->!;
}
macro_rules! c {($s:literal)=>{ $s as *const _ as Str }}
macro_rules! sel {($s:literal)=>{sel_registerName(c!($s))}}
macro_rules! cls {($s:literal)=>{objc_getClass(c!($s))}}
macro_rules! ns {($s:literal)=>{string(cls!(b"NSString\0"),sel!(b"stringWithUTF8String:\0"),c!($s))}}
macro_rules! new {($s:literal)=>{get(cls!($s),sel!(b"new\0"))}}
macro_rules! bind {($t:expr,$s:literal,$f:ident,$e:literal)=>{class_addMethod($t,sel!($s),$f as *const () as Id,c!($e))}}
// Objective-C block calls use the block object itself as the first argument.
#[repr(C)] struct OpenBlock { isa:Id,flags:i32,reserved:i32, call: unsafe extern "C" fn(Id,Id) }
#[repr(C)] struct Policy { isa:Id,flags:i32,reserved:i32, call: unsafe extern "C" fn(Id,i64) }
unsafe fn menu(bar:Id,title:Id)->Id{
    let sub=one(get(cls!(b"NSMenu\0"),sel!(b"alloc\0")),sel!(b"initWithTitle:\0"),title);
    let entry=new!(b"NSMenuItem\0");
    set(entry,sel!(b"setSubmenu:\0"),sub);
    set(bar,sel!(b"addItem:\0"),entry);
    sub
}
unsafe fn action(menu:Id,title:Id,call:Id,key:Id){
    three(menu,sel!(b"addItemWithTitle:action:keyEquivalent:\0"),title,call,key);
}
unsafe fn menus(app:Id){
    let bar=new!(b"NSMenu\0");
    let main=menu(bar,ns!(b"Oyudent Hospital\0"));
    action(main,ns!(b"About Oyudent Hospital\0"),sel!(b"orderFrontStandardAboutPanel:\0"),ns!(b"\0"));
    action(main,ns!(b"Hide Oyudent Hospital\0"),sel!(b"hide:\0"),ns!(b"h\0"));
    action(main,ns!(b"Quit Oyudent Hospital\0"),sel!(b"terminate:\0"),ns!(b"q\0"));
    let edit=menu(bar,ns!(b"Edit\0"));
    action(edit,ns!(b"Cut\0"),sel!(b"cut:\0"),ns!(b"x\0"));
    action(edit,ns!(b"Copy\0"),sel!(b"copy:\0"),ns!(b"c\0"));
    action(edit,ns!(b"Paste\0"),sel!(b"paste:\0"),ns!(b"v\0"));
    action(edit,ns!(b"Select All\0"),sel!(b"selectAll:\0"),ns!(b"a\0"));
    let window=menu(bar,ns!(b"Window\0"));
    action(window,ns!(b"Minimize\0"),sel!(b"performMiniaturize:\0"),ns!(b"m\0"));
    action(window,ns!(b"Close Window\0"),sel!(b"performClose:\0"),ns!(b"w\0"));
    set(app,sel!(b"setMainMenu:\0"),bar);
}


static mut DELEGATE:Id=NIL;
static mut CONTROL:Id=NIL;
static mut PROCESS:Id=NIL;
static mut HOME:Id=NIL;
static mut SAMPLE_SCRIPT:Id=NIL;
static mut SAMPLE_ORIGIN:Id=NIL;
unsafe fn origin()->Id{
    if let 0=SAMPLE_ORIGIN as usize{return ns!(b"http://127.0.0.1:8791/\0")}
    SAMPLE_ORIGIN
}
unsafe fn join(left:Id,right:Id)->Id {one(left,sel!(b"stringByAppendingString:\0"),right)}
unsafe fn resource(relative:Id)->Id{
    let bundle=get(cls!(b"NSBundle\0"),sel!(b"mainBundle\0"));
    one(get(bundle,sel!(b"resourcePath\0")),sel!(b"stringByAppendingPathComponent:\0"),relative)
}
mod demo;

unsafe fn dialogue(title:Id,body:Id)->Id{
    let a=new!(b"NSAlert\0");
    set(a,sel!(b"setMessageText:\0"),title);
    set(a,sel!(b"setInformativeText:\0"),body);
    a
}
unsafe fn warn(text:Id){
    let a=dialogue(ns!(b"Oyudent Hospital\0"),text);
    one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"OK\0"));
    int(a,sel!(b"runModal\0"));
    void(a,sel!(b"release\0"));
}

unsafe fn python()->Id{
    let files=get(cls!(b"NSFileManager\0"),sel!(b"defaultManager\0"));
    macro_rules! candidate{($path:literal)=>{
        let file=ns!($path);
        if let 1=test(files,sel!(b"isExecutableFileAtPath:\0"),file){return file}
    }}
    candidate!(b"/Library/Frameworks/Python.framework/Versions/Current/bin/python3\0");
    candidate!(b"/opt/homebrew/bin/python3\0");
    candidate!(b"/usr/local/bin/python3\0");
    NIL
}
unsafe fn pick()->Id{
    let panel=get(cls!(b"NSOpenPanel\0"),sel!(b"openPanel\0"));
    set(panel,sel!(b"setTitle:\0"),ns!(b"Select the trusted connection file from the main PC\0"));
    flag(panel,sel!(b"setAllowsMultipleSelection:\0"),0);
    flag(panel,sel!(b"setCanChooseDirectories:\0"),0);
    flag(panel,sel!(b"setCanChooseFiles:\0"),1);
    if let 1=int(panel,sel!(b"runModal\0")){
        let path=get(get(panel,sel!(b"URL\0")),sel!(b"path\0"));
        let ext=get(get(path,sel!(b"pathExtension\0")),sel!(b"lowercaseString\0"));
        if let 1=test(ext,sel!(b"isEqualToString:\0"),ns!(b"oyuhospital\0")){return path}
        warn(ns!(b"Choose the .oyuhospital file exported by your clinic's main computer.\0"));
    }
    NIL
}
// Read one complete response even when the helper writes its newline separately.
unsafe fn greeting(file:Id)->Id{
    let response=new!(b"NSMutableString\0");
    loop{
        let bytes=one(file,sel!(b"readDataOfLength:\0"),1 as Id);
        if let 0=int(bytes,sel!(b"length\0")){return NIL}
        let ch=decode(get(cls!(b"NSString\0"),sel!(b"alloc\0")),sel!(b"initWithData:encoding:\0"),bytes,4);
        if let 0=ch as usize{return NIL}
        if let 1=test(ch,sel!(b"isEqualToString:\0"),ns!(b"\n\0")){return response}
        if let 0=test(ch,sel!(b"isEqualToString:\0"),ns!(b"\r\0")){set(response,sel!(b"appendString:\0"),ch)}
        if let 128=int(response,sel!(b"length\0")){return NIL}
        void(ch,sel!(b"release\0"));
    }
}
unsafe fn prepare_sample(line:Id)->bool{
    if let 0=line as usize{return false}
    let valid=two(cls!(b"NSPredicate\0"),sel!(b"predicateWithFormat:argumentArray:\0"),
        ns!(b"SELF MATCHES 'READY TOUR [0-9]{4,5} [A-Za-z0-9_-]{43}'\0"),new!(b"NSArray\0"));
    if let 0=test(valid,sel!(b"evaluateWithObject:\0"),line){return false}
    let fields=one(line,sel!(b"componentsSeparatedByString:\0"),ns!(b" \0"));
    let port=one(fields,sel!(b"objectAtIndex:\0"),2 as Id);
    let key=get(fields,sel!(b"lastObject\0"));
    SAMPLE_ORIGIN=join(join(ns!(b"http://127.0.0.1:\0"),port),ns!(b"/\0"));
    HOME=join(SAMPLE_ORIGIN,ns!(b"?station=tour\0"));
    // Keep the temporary login out of the URL, the bundle and child process arguments.
    let guard=join(join(ns!(b"if(window===top&&location.href==='\0"),HOME),ns!(b"'){window.oyudentOpenDoctor=true;window.oyudentTour='\0"));
    SAMPLE_SCRIPT=join(join(guard,key),ns!(b"';}\0"));
    true
}
unsafe fn helper(joining:bool,sample:bool)->bool{
    let runtime=python();
    if let 0=runtime as usize{
        warn(ns!(b"The dentist sample and clinic modes need Python 3.11 or later from python.org or Homebrew. The offline admin demo runs without Python.\0"));
        return false
    }
    let args=get(cls!(b"NSMutableArray\0"),sel!(b"array\0"));
    macro_rules! arg{($value:expr)=>{set(args,sel!(b"addObject:\0"),$value)}}
    arg!(ns!(b"-I\0"));arg!(ns!(b"-B\0"));arg!(ns!(b"-u\0"));
    arg!(resource(ns!(b"server/desktop_app.py\0")));
    if joining{
        let file=pick();
        if let 0=file as usize{return false}
        arg!(ns!(b"join\0"));arg!(file);
    }else if sample{arg!(ns!(b"tour\0"))}else{arg!(ns!(b"local\0"))}
    let task=new!(b"NSTask\0");
    set(task,sel!(b"setExecutableURL:\0"),one(cls!(b"NSURL\0"),sel!(b"fileURLWithPath:\0"),runtime));
    set(task,sel!(b"setArguments:\0"),args);
    let env=get(get(get(cls!(b"NSProcessInfo\0"),sel!(b"processInfo\0")),sel!(b"environment\0")),sel!(b"mutableCopy\0"));
    let data=get(ns!(b"~/Library/Application Support\0"),sel!(b"stringByExpandingTildeInPath\0"));
    two(env,sel!(b"setObject:forKey:\0"),data,ns!(b"LOCALAPPDATA\0"));
    set(task,sel!(b"setEnvironment:\0"),env);void(env,sel!(b"release\0"));
    let stdin=new!(b"NSPipe\0");
    let stdout=new!(b"NSPipe\0");
    set(task,sel!(b"setStandardInput:\0"),stdin);
    set(task,sel!(b"setStandardOutput:\0"),stdout);
    if let 1=test(task,sel!(b"launchAndReturnError:\0"),NIL){
        let file=get(stdout,sel!(b"fileHandleForReading\0"));
        let line=greeting(file);
        let ready=if sample{prepare_sample(line)}else{match test(line,sel!(b"isEqualToString:\0"),ns!(b"READY\0")){1=>true,_=>false}};
        if ready{
            CONTROL=get(stdin,sel!(b"fileHandleForWriting\0"));PROCESS=task;
            return true
        }
        test(get(stdin,sel!(b"fileHandleForWriting\0")),sel!(b"closeAndReturnError:\0"),NIL);
        if let 1=boolean(task,sel!(b"isRunning\0")){void(task,sel!(b"terminate\0"))}
    }
    warn(ns!(b"Could not start the clinic. Check Python 3.11+, ports 8791 and 8795, and the selected main computer and connection file.\0"));
    false
}
unsafe fn select()->Id{
    loop{
        let a=dialogue(ns!(b"Oyudent Hospital\0"),
            ns!(b"Dentist sample opens Dental studios with fresh fictional records. It needs Python 3.11+. The offline admin demo runs without Python. Use This Mac or Join clinic for saved work.\0"));
        one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"Dentist sample\0"));
        one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"Offline admin demo\0"));
        one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"This Mac\0"));
        one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"Join clinic\0"));
        one(a,sel!(b"addButtonWithTitle:\0"),ns!(b"Quit\0"));
        let choice=int(a,sel!(b"runModal\0"));
        void(a,sel!(b"release\0"));
        match choice{
            1000=>if helper(false,true){return ns!(b"Oyudent Hospital  /  Dentist sample  /  Temporary data\0")},
            1001=>{
                if demo::start(){HOME=ns!(b"http://127.0.0.1:8791/\0");return ns!(b"Oyudent Hospital  /  Demo\0")}
                warn(ns!(b"Close any other copy of the hospital using port 8791, then retry.\0"));
            }
            1002=>if helper(false,false){HOME=ns!(b"http://127.0.0.1:8791/?station=local\0");return ns!(b"Oyudent Hospital  /  This Mac\0")},
            1003=>if helper(true,false){HOME=ns!(b"http://127.0.0.1:8791/?station=join\0");return ns!(b"Oyudent Hospital  /  Workstation\0")},
            _=>return NIL
        }
    }
}
unsafe fn local(url:Id)->bool{
    match test(get(url,sel!(b"absoluteString\0")),sel!(b"hasPrefix:\0"),origin()){
        1=>true,_=>false
    }
}
unsafe extern "C" fn panel(_:Id,_:Id,web:Id,params:Id,_:Id,block:*mut OpenBlock){
    let mut urls=NIL;
    if local(get(web,sel!(b"URL\0"))){
        let p=get(cls!(b"NSOpenPanel\0"),sel!(b"openPanel\0"));
        flag(p,sel!(b"setCanChooseDirectories:\0"),0);
        flag(p,sel!(b"setCanChooseFiles:\0"),1);
        flag(p,sel!(b"setAllowsMultipleSelection:\0"),boolean(params,sel!(b"allowsMultipleSelection\0")));
        if let 1=int(p,sel!(b"runModal\0")){urls=get(p,sel!(b"URLs\0"))}
    }
    ((*block).call)(block as Id,urls);
}
unsafe extern "C" fn policy(_:Id,_:Id,_:Id,action:Id,block:*mut Policy){
    let url=get(get(action,sel!(b"request\0")),sel!(b"URL\0"));
    let path=get(url,sel!(b"absoluteString\0"));
    let embedded=match boolean(get(action,sel!(b"targetFrame\0")),sel!(b"isMainFrame\0")){1=>false,_=>true};
    let mut decision=if local(url){1}else{0};
    if embedded{
        if let 1=test(path,sel!(b"hasPrefix:\0"),ns!(b"about:\0")){decision=1}
        if let 1=test(path,sel!(b"hasPrefix:\0"),join(ns!(b"blob:\0"),origin())){decision=1}
    }
    if let 1=boolean(action,sel!(b"shouldPerformDownload\0")){
        if let 1=test(path,sel!(b"hasPrefix:\0"),join(ns!(b"blob:\0"),origin())){decision=2}
        if local(url){decision=2}
    }
    ((*block).call)(block as Id,decision);
}
unsafe extern "C" fn started(_:Id,_:Id,_:Id,_:Id,download:Id){
    set(download,sel!(b"setDelegate:\0"),DELEGATE);
}
unsafe extern "C" fn destination(_:Id,_:Id,_:Id,_:Id,name:Id,block:*mut OpenBlock){
    let panel=get(cls!(b"NSSavePanel\0"),sel!(b"savePanel\0"));
    set(panel,sel!(b"setNameFieldStringValue:\0"),get(name,sel!(b"lastPathComponent\0")));
    let mut url=NIL;
    if let 1=int(panel,sel!(b"runModal\0")){url=get(panel,sel!(b"URL\0"))}
    ((*block).call)(block as Id,url);
}
unsafe extern "C" fn last_window(_:Id,_:Id,_:Id)->i8{1}
// The authenticated desktop updater owns downloads and the atomic replacement.
// The only native operation exposed here is a normal Quit from the local main frame.
unsafe extern "C" fn update_quit(_:Id,_:Id,_:Id,message:Id){
    if let 0=PROCESS as usize{return}
    let frame=get(message,sel!(b"frameInfo\0"));
    if let 0=boolean(frame,sel!(b"isMainFrame\0")){return}
    if let false=local(get(get(frame,sel!(b"request\0")),sel!(b"URL\0"))){return}
    if let false=local(get(get(message,sel!(b"webView\0")),sel!(b"URL\0"))){return}
    let body=get(message,sel!(b"body\0"));
    if let 0=test(body,sel!(b"isKindOfClass:\0"),cls!(b"NSString\0")){return}
    if let 1=test(body,sel!(b"isEqualToString:\0"),ns!(b"restart\0")){
        let bytes=data_encoding(ns!(b"UPDATE\n\0"),sel!(b"dataUsingEncoding:\0"),4);
        if let 1=pipe_write(CONTROL,sel!(b"writeData:error:\0"),bytes,NIL){
            set(get(cls!(b"NSApplication\0"),sel!(b"sharedApplication\0")),sel!(b"terminate:\0"),NIL);
        }else{
            warn(ns!(b"Could not request an update. Restart Hospital and check for updates again.\0"));
        }
    }
}
unsafe extern "C" fn terminate(_:Id,_:Id,_:Id){
    test(CONTROL,sel!(b"closeAndReturnError:\0"),NIL);
    if let 1=boolean(PROCESS,sel!(b"isRunning\0")){void(PROCESS,sel!(b"waitUntilExit\0"))}
}
unsafe fn frame()->Rect{Rect{x:0.0,y:0.0,w:1180.0,h:750.0}}
#[no_mangle]
pub unsafe extern "C" fn main(_argc:i32,_argv:*const Str)->i32{
    let cocoa=dlopen(c!(b"/System/Library/Frameworks/Cocoa.framework/Cocoa\0"),2);
    let kit=dlopen(c!(b"/System/Library/Frameworks/WebKit.framework/WebKit\0"),2);
    if let 0=cocoa as usize{exit(2)}
    if let 0=kit as usize{exit(3)}
    let pool=objc_autoreleasePoolPush();
    // Launch probe used before swapping versions. No UI, login or clinic data.
    let args=get(get(cls!(b"NSProcessInfo\0"),sel!(b"processInfo\0")),sel!(b"arguments\0"));
    if let 1=test(get(args,sel!(b"lastObject\0")),sel!(b"isEqualToString:\0"),ns!(b"--oyudent-update-check\0")){
        if let 0=cls!(b"NSApplication\0") as usize{exit(5)}
        if let 0=cls!(b"WKWebView\0") as usize{exit(6)}
        let bundle=get(cls!(b"NSBundle\0"),sel!(b"mainBundle\0"));
        if let 0=test(get(bundle,sel!(b"bundleIdentifier\0")),sel!(b"isEqualToString:\0"),ns!(b"com.oyudent.hospital.integrated\0")){exit(7)}
        objc_autoreleasePoolPop(pool);
        return 0
    }
    let app=get(cls!(b"NSApplication\0"),sel!(b"sharedApplication\0"));
    policy_set(app,sel!(b"setActivationPolicy:\0"),0);
    let t=objc_allocateClassPair(cls!(b"NSObject\0"),c!(b"OyudentHospitalDelegate\0"),0);
    if let 0=t as usize{exit(4)}
    class_addProtocol(t,objc_getProtocol(c!(b"WKUIDelegate\0")));
    class_addProtocol(t,objc_getProtocol(c!(b"WKNavigationDelegate\0")));
    class_addProtocol(t,objc_getProtocol(c!(b"WKDownloadDelegate\0")));
    class_addProtocol(t,objc_getProtocol(c!(b"WKScriptMessageHandler\0")));
    bind!(t,b"userContentController:didReceiveScriptMessage:\0",update_quit,b"v@:@@\0");
    demo::install(t);
    bind!(t,b"webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:\0",panel,b"v@:@@@@?\0");
    bind!(t,b"webView:decidePolicyForNavigationAction:decisionHandler:\0",policy,b"v@:@@@?\0");
    bind!(t,b"webView:navigationAction:didBecomeDownload:\0",started,b"v@:@@@\0");
    bind!(t,b"download:decideDestinationUsingResponse:suggestedFilename:completionHandler:\0",destination,b"v@:@@@@?\0");
    bind!(t,b"applicationWillTerminate:\0",terminate,b"v@:@\0");
    #[cfg(target_arch="x86_64")]
    bind!(t,b"applicationShouldTerminateAfterLastWindowClosed:\0",last_window,b"c@:@\0");
    #[cfg(target_arch="aarch64")]
    bind!(t,b"applicationShouldTerminateAfterLastWindowClosed:\0",last_window,b"B@:@\0");
    objc_registerClassPair(t); DELEGATE=get(t,sel!(b"new\0"));
    set(app,sel!(b"setDelegate:\0"),DELEGATE);
    menus(app);
    flag(app,sel!(b"activateIgnoringOtherApps:\0"),1);
    let title=select();
    if let 0=title as usize{return 0}
    let config=new!(b"WKWebViewConfiguration\0");
    if let 0=PROCESS as usize{}else{
        two(get(config,sel!(b"userContentController\0")),sel!(b"addScriptMessageHandler:name:\0"),DELEGATE,ns!(b"oyudentUpdate\0"));
    }
    if let 0=SAMPLE_SCRIPT as usize{}else{
        set(config,sel!(b"setWebsiteDataStore:\0"),get(cls!(b"WKWebsiteDataStore\0"),sel!(b"nonPersistentDataStore\0")));
        let script=user_script(get(cls!(b"WKUserScript\0"),sel!(b"alloc\0")),sel!(b"initWithSource:injectionTime:forMainFrameOnly:\0"),SAMPLE_SCRIPT,0,1);
        set(get(config,sel!(b"userContentController\0")),sel!(b"addUserScript:\0"),script);
        void(script,sel!(b"release\0"));
    }
    let web=view_init(get(cls!(b"WKWebView\0"),sel!(b"alloc\0")),sel!(b"initWithFrame:configuration:\0"),frame(),config);
    set(web,sel!(b"setUIDelegate:\0"),DELEGATE);
    set(web,sel!(b"setNavigationDelegate:\0"),DELEGATE);
    number(web,sel!(b"setAutoresizingMask:\0"),18);
    let win=window_init(get(cls!(b"NSWindow\0"),sel!(b"alloc\0")),sel!(b"initWithContentRect:styleMask:backing:defer:\0"),frame(),15,2,0);
    set(win,sel!(b"setTitle:\0"),title);
    flag(win,sel!(b"setReleasedWhenClosed:\0"),0);
    size(win,sel!(b"setContentMinSize:\0"),Size{w:900.0,h:560.0});
    set(win,sel!(b"setDelegate:\0"),DELEGATE);
    set(win,sel!(b"setContentView:\0"),web);
    void(win,sel!(b"center\0"));
    set(win,sel!(b"makeKeyAndOrderFront:\0"),NIL);
    let url=one(cls!(b"NSURL\0"),sel!(b"URLWithString:\0"),HOME);
    let request=one(cls!(b"NSURLRequest\0"),sel!(b"requestWithURL:\0"),url);
    one(web,sel!(b"loadRequest:\0"),request);
    flag(app,sel!(b"activateIgnoringOtherApps:\0"),1);
    void(app,sel!(b"run\0"));
    objc_autoreleasePoolPop(pool);
    0
}
