// Companion window for the Flutter desktop app. Accept only an ephemeral
// loopback studio URL. Camera access remains subject to the runtime prompt.
using System;
using System.Windows;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Web.WebView2.Core;
class StudioHost {
  [STAThread] public static int Main(string[] a) {
    if (a.Length!=2 || (a[1]!="splint" && a[1]!="ortho") ||
      !Regex.IsMatch(a[0],@"\Ahttp://127\.0\.0\.1:[0-9]{1,5}/[a-zA-Z0-9_-]{32}/(#case)?\z")) return 2;
    var address=new Uri(a[0]);
    var app=new Application();
    var w=new Window { Title=a[1]=="splint"?"Oyudent Hospital  |  Auto Splint":"Oyudent Hospital  |  Oyudent Ortho",
      Width=1360, Height=880, WindowState=WindowState.Maximized };
    var web=new WebView2();
    w.Content=web;
    w.Loaded+=async (s,e)=>{
      try {
        var userData=System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Oyudent","HospitalStudios",a[1]);
        var env=await CoreWebView2Environment.CreateAsync(null,userData,null);
        await web.EnsureCoreWebView2Async(env);
        var core=web.CoreWebView2;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsWebMessageEnabled=false;
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.IsStatusBarEnabled=false;
        core.NewWindowRequested+=(sender,args)=>{args.Handled=true;};
        core.NavigationStarting+=(sender,args)=>{if(!args.Uri.Equals(address.AbsoluteUri))args.Cancel=true;};
        core.NavigationCompleted+=(sender,args)=>{if(!args.IsSuccess && args.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)app.Shutdown(4);};
        core.Navigate(address.AbsoluteUri);
      }catch(Exception){app.Shutdown(3);}
    };
    w.Closed+=(s,e)=>web.Dispose();
    return app.Run(w);
  }
}
