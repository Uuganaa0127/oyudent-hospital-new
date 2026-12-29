// Oyudent CAD Cocoa application. The launcher and export bridge use the
// public 64-bit Objective-C ABI. No SDK, local server or browser is needed.
// Each objc_msgSend declaration matches its selector, including NSRect and
// the platform BOOL. All window and IPC callbacks run on the AppKit thread.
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
mod metal;

type Id=*mut u8;
type Str=*const u8;
const NIL:Id=0 as Id;
static mut WEB:Id=NIL;
static mut HOME:Id=NIL;
static mut BUFFER:Id=NIL;
static mut DIRTY:i8=0;
static mut DELEGATE:Id=NIL;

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
    #[link_name="objc_msgSend"] fn save(obj:Id,sel:Id,url:Id,mode:i8)->i8;
    #[link_name="objc_msgSend"] fn window_init(obj:Id,sel:Id,r:Rect,style:usize,backing:usize,defer:i8)->Id;
    #[link_name="objc_msgSend"] fn size(obj:Id,sel:Id,s:Size);
    #[link_name="objc_msgSend"] fn view_init(obj:Id,sel:Id,r:Rect,configuration:Id)->Id;
    #[link_name="objc_msgSend"] fn string(obj:Id,sel:Id,s:Str)->Id;
    #[link_name="objc_msgSend"] fn decode(obj:Id,sel:Id,s:Id,options:usize)->Id;
    fn exit(code:i32)->!;
}
macro_rules! c {($s:literal)=>{ $s as *const _ as Str }}
macro_rules! sel {($s:literal)=>{sel_registerName(c!($s))}}
macro_rules! cls {($s:literal)=>{objc_getClass(c!($s))}}
macro_rules! ns {($s:literal)=>{string(cls!(b"NSString\0"),sel!(b"stringWithUTF8String:\0"),c!($s))}}
macro_rules! new {($s:literal)=>{get(cls!($s),sel!(b"new\0"))}}
macro_rules! bind {($t:expr,$s:literal,$f:ident,$e:literal)=>{class_addMethod($t,sel!($s),$f as *const () as Id,c!($e))}}
mod catalog;

// Objective-C block calls use the block object itself as the first argument.
#[repr(C)] struct OpenBlock { isa:Id,flags:i32,reserved:i32, call: unsafe extern "C" fn(Id,Id) }
#[repr(C)] struct Reply { isa:Id,flags:i32,reserved:i32, call: unsafe extern "C" fn(Id,Id,Id) }
#[repr(C)] struct Policy { isa:Id,flags:i32,reserved:i32, call: unsafe extern "C" fn(Id,i64) }
unsafe extern "C" fn open_panel(_:Id,_:Id,_:Id,params:Id,frame:Id,block:*mut OpenBlock){
    let mut urls=NIL;
    if allowed(frame){
        let panel=get(cls!(b"NSOpenPanel\0"),sel!(b"openPanel\0"));
        flag(panel,sel!(b"setCanChooseDirectories:\0"),0);
        flag(panel,sel!(b"setCanChooseFiles:\0"),1);
        flag(panel,sel!(b"setAllowsMultipleSelection:\0"),boolean(params,sel!(b"allowsMultipleSelection\0")));
        if let 1=int(panel,sel!(b"runModal\0")){urls=get(panel,sel!(b"URLs\0"));}
    }
    ((*block).call)(block as Id,urls);
}
unsafe fn same_resource(url:Id)->bool{
    match test(get(url,sel!(b"absoluteURL\0")),sel!(b"isEqual:\0"),HOME){0=>false,_=>true}
}
unsafe fn allowed(frame:Id)->bool{
    match boolean(frame,sel!(b"isMainFrame\0")){
        0=>false,_=>same_resource(get(WEB,sel!(b"URL\0")))
    }
}
unsafe extern "C" fn policy(_:Id,_:Id,_:Id,action:Id,block:*mut Policy){
    let url=get(get(action,sel!(b"request\0")),sel!(b"URL\0"));
    ((*block).call)(block as Id,if same_resource(url){1}else{0});
}
unsafe fn reply(handler:*mut Reply,v:Id,err:Id){
    ((*handler).call)(handler as Id,v,err);
}
unsafe fn reset_buffer(){
    void(BUFFER,sel!(b"release\0")); BUFFER=NIL;
}
unsafe fn permitted(file:Id)->bool{
    let ext=get(get(file,sel!(b"pathExtension\0")),sel!(b"lowercaseString\0"));
    macro_rules! valid {($s:literal)=>{if let 1=test(ext,sel!(b"isEqualToString:\0"),ns!($s)){return true;}}}
    valid!(b"oycad\0");valid!(b"oysplint\0");valid!(b"oylib\0");valid!(b"oylearn\0");valid!(b"stl\0");valid!(b"ply\0");valid!(b"json\0");
    false
}
unsafe extern "C" fn receive(_:Id,_:Id,_:Id,msg:Id,h:*mut Reply){
    let pool=objc_autoreleasePoolPush();
    handle(msg,h); objc_autoreleasePoolPop(pool);
}
unsafe fn handle(msg:Id,h:*mut Reply){
    if let false=allowed(get(msg,sel!(b"frameInfo\0"))){return reply(h,NIL,ns!(b"Wrong window.\0"));}
    let dict=get(msg,sel!(b"body\0"));
    if let 0=test(dict,sel!(b"isKindOfClass:\0"),cls!(b"NSDictionary\0")){return reply(h,NIL,ns!(b"Invalid message.\0"));}
    let op=one(dict,sel!(b"objectForKey:\0"),ns!(b"op\0"));
    let v=one(dict,sel!(b"objectForKey:\0"),ns!(b"value\0"));
    if let 0=test(op,sel!(b"isKindOfClass:\0"),cls!(b"NSNumber\0")){return reply(h,NIL,ns!(b"Missing operation.\0"));}
    let ok=ns!(b"ok\0");
    match int(op,sel!(b"integerValue\0")){
        0=>{
            if let 1=test(v,sel!(b"isKindOfClass:\0"),cls!(b"NSNumber\0")){DIRTY=boolean(v,sel!(b"boolValue\0"));}
            reply(h,ok,NIL);
        },
        1=>{reset_buffer(); BUFFER=new!(b"NSMutableData\0");reply(h,ok,NIL);},
        2=>{
            if let 0=test(v,sel!(b"isKindOfClass:\0"),cls!(b"NSString\0")){return reply(h,NIL,ns!(b"Missing bytes.\0"));}
            if let 0..=1048576=int(v,sel!(b"length\0")){
                let chunk=decode(get(cls!(b"NSData\0"),sel!(b"alloc\0")),sel!(b"initWithBase64EncodedString:options:\0"),v,0);
                if let 0=chunk as usize{return reply(h,NIL,ns!(b"Invalid data.\0"));}
                set(BUFFER,sel!(b"appendData:\0"),chunk);void(chunk,sel!(b"release\0"));
                if let 1..=268435456=int(BUFFER,sel!(b"length\0")){return reply(h,ok,NIL);}
            }
            reset_buffer();reply(h,NIL,ns!(b"File too large or data missing.\0"));
        },
        3=>{
            if let 0=test(v,sel!(b"isKindOfClass:\0"),cls!(b"NSString\0")){return reply(h,NIL,ns!(b"Missing file name.\0"));}
            let name=get(v,sel!(b"lastPathComponent\0"));
            if let false=permitted(name){return reply(h,NIL,ns!(b"Unsupported file type.\0"));}
            let panel=get(cls!(b"NSSavePanel\0"),sel!(b"savePanel\0"));
            set(panel,sel!(b"setNameFieldStringValue:\0"),name);
            if let 1=int(panel,sel!(b"runModal\0")){
                let url=get(panel,sel!(b"URL\0"));
                let actual=get(get(url,sel!(b"pathExtension\0")),sel!(b"lowercaseString\0"));
                let expected=get(get(name,sel!(b"pathExtension\0")),sel!(b"lowercaseString\0"));
                if let 1=test(actual,sel!(b"isEqualToString:\0"),expected){
                    if let 1=save(BUFFER,sel!(b"writeToURL:atomically:\0"),url,1){
                        reset_buffer();return reply(h,ns!(b"saved\0"),NIL);
                    }
                }
                reset_buffer();reply(h,NIL,ns!(b"Save failed. Check the extension and destination.\0"));
            }else{reset_buffer();reply(h,ns!(b"cancelled\0"),NIL);}
        },
        4=>{
            let info=metal::audit(BUFFER);reset_buffer();
            match info as usize{0=>reply(h,ns!(b"\0"),NIL),_=>reply(h,info,NIL)}
        },
        5=>catalog::open(v,h),
        6=>catalog::begin(h),
        7=>catalog::read(h),
        8=>{catalog::clear();reply(h,ok,NIL);},
        _=>reply(h,NIL,ns!(b"Unknown operation.\0"))
    }
}

unsafe fn can_quit()->i8{
    if let 0=DIRTY{return 1;}
    let alert=new!(b"NSAlert\0");
    set(alert,sel!(b"setMessageText:\0"),ns!(b"Close this design without saving?\0"));
    set(alert,sel!(b"setInformativeText:\0"),ns!(b"Return to the case to save your changes before quitting.\0"));
    one(alert,sel!(b"addButtonWithTitle:\0"),ns!(b"Keep Editing\0"));
    one(alert,sel!(b"addButtonWithTitle:\0"),ns!(b"Discard and Quit\0"));
    let response=int(alert,sel!(b"runModal\0"));
    void(alert,sel!(b"release\0"));
    match response{1001=>{DIRTY=0;1},_=>0}
}
unsafe extern "C" fn should_close(_:Id,_:Id,_:Id)->i8{can_quit()}
unsafe extern "C" fn last_window(_:Id,_:Id,_:Id)->i8{1}
unsafe extern "C" fn should_quit(_:Id,_:Id,_:Id)->i64{can_quit() as i64}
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
    let main=menu(bar,ns!(b"Oyudent CAD\0"));
    action(main,ns!(b"About Oyudent CAD\0"),sel!(b"orderFrontStandardAboutPanel:\0"),ns!(b"\0"));
    action(main,ns!(b"Hide Oyudent CAD\0"),sel!(b"hide:\0"),ns!(b"h\0"));
    action(main,ns!(b"Quit Oyudent CAD\0"),sel!(b"terminate:\0"),ns!(b"q\0"));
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
unsafe fn frame()->Rect{Rect{x:0.0,y:0.0,w:1180.0,h:750.0}}
#[no_mangle]
pub unsafe extern "C" fn main(_argc:i32,_argv:*const Str)->i32{
    let cocoa=dlopen(c!(b"/System/Library/Frameworks/Cocoa.framework/Cocoa\0"),2);
    let kit=dlopen(c!(b"/System/Library/Frameworks/WebKit.framework/WebKit\0"),2);
    if let 0=cocoa as usize{exit(2)}
    if let 0=kit as usize{exit(3)}
    let pool=objc_autoreleasePoolPush();
    let app=get(cls!(b"NSApplication\0"),sel!(b"sharedApplication\0"));
    policy_set(app,sel!(b"setActivationPolicy:\0"),0);
    let t=objc_allocateClassPair(cls!(b"NSObject\0"),c!(b"OyudentCADDelegate\0"),0);
    if let 0=t as usize{exit(4)}
    class_addProtocol(t,objc_getProtocol(c!(b"WKUIDelegate\0")));
    class_addProtocol(t,objc_getProtocol(c!(b"WKNavigationDelegate\0")));
    class_addProtocol(t,objc_getProtocol(c!(b"WKScriptMessageHandlerWithReply\0")));
    catalog::install(t);
    bind!(t,b"webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:\0",open_panel,b"v@:@@@@?\0");
    bind!(t,b"webView:decidePolicyForNavigationAction:decisionHandler:\0",policy,b"v@:@@@?\0");
    bind!(t,b"userContentController:didReceiveScriptMessage:replyHandler:\0",receive,b"v@:@@@?\0");
    #[cfg(target_arch="x86_64")]
    bind!(t,b"windowShouldClose:\0",should_close,b"c@:@\0");
    #[cfg(target_arch="aarch64")]
    bind!(t,b"windowShouldClose:\0",should_close,b"B@:@\0");
    bind!(t,b"applicationShouldTerminate:\0",should_quit,b"Q@:@\0");
    #[cfg(target_arch="x86_64")]
    bind!(t,b"applicationShouldTerminateAfterLastWindowClosed:\0",last_window,b"c@:@\0");
    #[cfg(target_arch="aarch64")]
    bind!(t,b"applicationShouldTerminateAfterLastWindowClosed:\0",last_window,b"B@:@\0");
    objc_registerClassPair(t); DELEGATE=get(t,sel!(b"new\0"));
    set(app,sel!(b"setDelegate:\0"),DELEGATE);
    menus(app);
    let bundle=get(cls!(b"NSBundle\0"),sel!(b"mainBundle\0"));
    let home=two(bundle,sel!(b"URLForResource:withExtension:\0"),ns!(b"studio\0"),ns!(b"html\0"));
    if let 0=home as usize{exit(5)}
    HOME=get(get(home,sel!(b"absoluteURL\0")),sel!(b"retain\0"));
    let config=new!(b"WKWebViewConfiguration\0");
    let controller=get(config,sel!(b"userContentController\0"));
    let world=get(cls!(b"WKContentWorld\0"),sel!(b"pageWorld\0"));
    register(controller,sel!(b"addScriptMessageHandlerWithReply:contentWorld:name:\0"),DELEGATE,world,ns!(b"oyudentCAD\0"));
    WEB=view_init(get(cls!(b"WKWebView\0"),sel!(b"alloc\0")),sel!(b"initWithFrame:configuration:\0"),frame(),config);
    set(WEB,sel!(b"setUIDelegate:\0"),DELEGATE);
    set(WEB,sel!(b"setNavigationDelegate:\0"),DELEGATE);
    number(WEB,sel!(b"setAutoresizingMask:\0"),18);
    let win=window_init(get(cls!(b"NSWindow\0"),sel!(b"alloc\0")),sel!(b"initWithContentRect:styleMask:backing:defer:\0"),frame(),15,2,0);
    set(win,sel!(b"setTitle:\0"),ns!(b"Oyudent CAD 1.2  -  Local design studio\0"));
    flag(win,sel!(b"setReleasedWhenClosed:\0"),0);
    size(win,sel!(b"setContentMinSize:\0"),Size{w:900.0,h:560.0});
    set(win,sel!(b"setDelegate:\0"),DELEGATE);
    set(win,sel!(b"setContentView:\0"),WEB);
    void(win,sel!(b"center\0"));
    set(win,sel!(b"makeKeyAndOrderFront:\0"),NIL);
    two(WEB,sel!(b"loadFileURL:allowingReadAccessToURL:\0"),HOME,HOME);
    flag(app,sel!(b"activateIgnoringOtherApps:\0"),1);
    void(app,sel!(b"run\0"));
    objc_autoreleasePoolPop(pool);
    0
}
