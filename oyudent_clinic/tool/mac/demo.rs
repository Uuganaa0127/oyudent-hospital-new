// Darwin socket listener compiled into the app. Only the generated route map
// can select files. Network input is never passed to a filesystem function.
use super::*;
static mut LISTENER:i32=0;
static mut ROUTES:Id=NIL;
static mut QUEUE:Id=NIL;

#[repr(C)] struct Timeval{seconds:i64,microseconds:i32,pad:i32}
unsafe extern "C" {
    fn socket(domain:i32,kind:i32,protocol:i32)->i32;
    fn setsockopt(s:i32,level:i32,name:i32,value:*const u8,size:u32)->i32;
    fn bind(s:i32,address:Str,length:u32)->i32;
    fn listen(s:i32,backlog:i32)->i32;
    fn accept(s:i32,adr:Id,len:Id)->i32;
    fn close(s:i32)->i32;
    #[link_name="objc_msgSend"] fn open(o:Id,s:Id,fd:i32,close:i8)->Id;
    #[link_name="objc_msgSend"] fn read(o:Id,s:Id,limit:usize,err:Id)->Id;
    #[link_name="objc_msgSend"] fn write(o:Id,s:Id,data:Id,err:Id)->i8;
    #[link_name="objc_msgSend"] fn compare(o:Id,s:Id,b:Id)->i64;
    #[link_name="objc_msgSend"] fn num(o:Id,s:Id,v:i64)->Id;
}
unsafe fn output(file:Id,s:Id)->i8{
    let bytes=num(s,sel!(b"dataUsingEncoding:\0"),4);
    write(file,sel!(b"writeData:error:\0"),bytes,NIL)
}
unsafe fn reject(file:Id){
    output(file,ns!(b"HTTP/1.0 404 Not Found\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: 0\r\n\r\n\0"));
}
unsafe fn request(file:Id){
    let bytes=get(cls!(b"NSMutableData\0"),sel!(b"data\0"));
    let max=num(cls!(b"NSNumber\0"),sel!(b"numberWithLongLong:\0"),16384);
    loop{
        let packet=read(file,sel!(b"readDataUpToLength:error:\0"),16384,NIL);
        if let 0=int(packet,sel!(b"length\0")){return}
        set(bytes,sel!(b"appendData:\0"),packet);
        let size=num(cls!(b"NSNumber\0"),sel!(b"numberWithLongLong:\0"),int(bytes,sel!(b"length\0")));
        if let 1=compare(size,sel!(b"compare:\0"),max){return reject(file)}
        let text=decode(get(cls!(b"NSString\0"),sel!(b"alloc\0")),sel!(b"initWithData:encoding:\0"),bytes,4);
        if let 0=text as usize{return reject(file)}
        void(text,sel!(b"autorelease\0"));
        if let 0=test(text,sel!(b"containsString:\0"),ns!(b"\r\n\r\n\0")){continue}
        let lines=one(text,sel!(b"componentsSeparatedByString:\0"),ns!(b"\r\n\0"));
        let line=get(lines,sel!(b"firstObject\0"));
        if let 0=test(line,sel!(b"hasPrefix:\0"),ns!(b"GET /\0")){return reject(file)}
        let lower=get(text,sel!(b"lowercaseString\0"));
        let headers=get(one(lower,sel!(b"componentsSeparatedByString:\0"),ns!(b"\r\n\r\n\0")),sel!(b"firstObject\0"));
        let fields=one(headers,sel!(b"componentsSeparatedByString:\0"),ns!(b"\r\n\0"));
        if let 0=test(fields,sel!(b"containsObject:\0"),ns!(b"host: 127.0.0.1:8791\0")){return reject(file)}
        let raw=num(line,sel!(b"substringFromIndex:\0"),4);
        let path=get(one(raw,sel!(b"componentsSeparatedByString:\0"),ns!(b" \0")),sel!(b"firstObject\0"));
        let name=get(one(path,sel!(b"componentsSeparatedByString:\0"),ns!(b"?\0")),sel!(b"firstObject\0"));
        let decoded=get(name,sel!(b"stringByRemovingPercentEncoding\0"));
        if let 0=decoded as usize{return reject(file)}
        let route=one(ROUTES,sel!(b"objectForKey:\0"),decoded);
        if let 0=route as usize{return reject(file)}
        let rel=one(route,sel!(b"objectForKey:\0"),ns!(b"path\0"));
        let data=one(cls!(b"NSData\0"),sel!(b"dataWithContentsOfFile:\0"),resource(rel));
        if let 0=data as usize{return reject(file)}
        let mime=one(route,sel!(b"objectForKey:\0"),ns!(b"mime\0"));
        let length=num(cls!(b"NSNumber\0"),sel!(b"numberWithLongLong:\0"),int(data,sel!(b"length\0")));
        let header=join(ns!(b"HTTP/1.0 200 OK\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: \0"),mime);
        let end=join(join(header,ns!(b"\r\nContent-Length: \0")),get(length,sel!(b"stringValue\0")));
        if let 1=output(file,join(end,ns!(b"\r\n\r\n\0"))){
            write(file,sel!(b"writeData:error:\0"),data,NIL);
        }
        return
    }
}
unsafe extern "C" fn serve(_:Id,_:Id,file:Id){
    let pool=objc_autoreleasePoolPush();
    request(file);
    test(file,sel!(b"closeAndReturnError:\0"),NIL);
    objc_autoreleasePoolPop(pool);
}
unsafe extern "C" fn receive(_:Id,_:Id,_:Id){
    loop{
        let fd=accept(LISTENER,NIL,NIL);
        if let 0xffffffff=fd as u32{continue}
        let pool=objc_autoreleasePoolPush();
        let timeout=Timeval{seconds:10,microseconds:0,pad:0};
        let yes:i32=1;
        setsockopt(fd,65535,0x1022,&yes as *const _ as Str,4);
        setsockopt(fd,65535,0x1005,&timeout as *const _ as Str,16);
        setsockopt(fd,65535,0x1006,&timeout as *const _ as Str,16);
        let file=open(get(cls!(b"NSFileHandle\0"),sel!(b"alloc\0")),sel!(b"initWithFileDescriptor:closeOnDealloc:\0"),fd,1);
        let op=three(get(cls!(b"NSInvocationOperation\0"),sel!(b"alloc\0")),sel!(b"initWithTarget:selector:object:\0"),DELEGATE,sel!(b"readAsset:\0"),file);
        set(QUEUE,sel!(b"addOperation:\0"),op);
        void(op,sel!(b"release\0"));void(file,sel!(b"release\0"));
        objc_autoreleasePoolPop(pool);
    }
}
pub unsafe fn install(t:Id){
    bind!(t,b"listenForAssets:\0",receive,b"v@:@\0");
    bind!(t,b"readAsset:\0",serve,b"v@:@\0");
}
pub unsafe fn start()->bool{
    let map=one(cls!(b"NSDictionary\0"),sel!(b"dictionaryWithContentsOfFile:\0"),resource(ns!(b"routes.plist\0")));
    if let 0=map as usize{return false}
    let fd=socket(2,1,0);
    if let 0xffffffff=fd as u32{return false}
    let yes:i32=1;
    setsockopt(fd,65535,4,&yes as *const _ as Str,4);
    // Darwin sockaddr_in: length, AF_INET, port 8791 network order, loopback.
    if let 0xffffffff=bind(fd,c!(b"\x10\x02\x22\x57\x7f\0\0\x01\0\0\0\0\0\0\0\0"),16) as u32{close(fd);return false}
    if let 0xffffffff=listen(fd,16) as u32{close(fd);return false}
    LISTENER=fd;ROUTES=get(map,sel!(b"retain\0"));
    QUEUE=new!(b"NSOperationQueue\0");
    number(QUEUE,sel!(b"setMaxConcurrentOperationCount:\0"),6);
    register(cls!(b"NSThread\0"),sel!(b"detachNewThreadSelector:toTarget:withObject:\0"),sel!(b"listenForAssets:\0"),DELEGATE,NIL);
    true
}
