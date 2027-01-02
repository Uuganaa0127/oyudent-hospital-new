// One Hospital host. The welcome page selects the data source.
// Staff modules share the signed-in Hospital API and its branch permissions.
using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

class HospitalWindow : Window {
    static readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    // package_integrated.ps1 compiles the pubspec release and build into the assembly.
    static readonly Version appVersion = typeof(HospitalWindow).Assembly.GetName().Version;
    static readonly string releaseLabel = appVersion.ToString(3) + " (build " + appVersion.Revision + ")";
    static readonly string previewMode = Environment.GetCommandLineArgs().Skip(1).FirstOrDefault();
    static readonly bool financePreview = previewMode=="--finance";
    static readonly bool floorPreview = previewMode=="--chairs";
    static readonly bool deskPreview = previewMode=="--desk";
    static readonly bool doctorPreview = previewMode=="--doctor";
    static readonly bool handoverPreview = previewMode=="--handover";
    static readonly bool tourPreview = handoverPreview || previewMode=="--tour" || financePreview || floorPreview || deskPreview || doctorPreview;
    static readonly bool homePreview = previewMode=="--home-preview";
    static readonly bool sample = homePreview || previewMode=="--passport-preview";
    static readonly string data = sample ? Path.Combine(root,"preview-data") : Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Oyudent","HospitalPreview");
    string origin = "http://127.0.0.1:8791/";
    const string filter = "Oyudent clinic connection (*.oyuhospital)|*.oyuhospital";
    readonly List<string> ips = new List<string>();
    WebView2 web;
    Process api;
    bool starting, running, closed;

    static Process Launch(string arguments) {
        var start = new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),
            "-B \"" + Path.Combine(root,"server","desktop_app.py") + "\" " + arguments);
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardInput = true;
        start.RedirectStandardOutput = true;
        start.WorkingDirectory = root;
        return Process.Start(start);
    }

    [STAThread] public static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--check") {
            using(var check = Launch("--check")) {
                if(!check.WaitForExit(20000)) { check.Kill(); return 10; }
                return check.ExitCode;
            }
        }
        return new Application().Run(new HospitalWindow());
    }

    HospitalWindow() {
        Title = "Oyudent Hospital   /   " + releaseLabel;
        Width=1380; Height=900; MinWidth=800; MinHeight=560;
        WindowStartupLocation=WindowStartupLocation.CenterScreen;
        WindowState=WindowState.Maximized;
        Loaded += async (s,e) => {
            try {
                Directory.CreateDirectory(data);
                foreach(var nic in NetworkInterface.GetAllNetworkInterfaces()) {
                    if(nic.OperationalStatus!=OperationalStatus.Up || nic.NetworkInterfaceType==NetworkInterfaceType.Loopback) continue;
                    foreach(var item in nic.GetIPProperties().UnicastAddresses) {
                        var address=item.Address;
                        if(address.AddressFamily!=AddressFamily.InterNetwork) continue;
                        var a=address.GetAddressBytes();
                        if(a[0]==10 || a[0]==172 && a[1]>=16 && a[1]<=31 || a[0]==192 && a[1]==168)
                            ips.Add(address.ToString());
                    }
                }
                if(tourPreview){await OpenWorkspace("tour","");return;}
                if(sample) {
                    var args = Environment.GetCommandLineArgs();
                    if(args.Length>3 || (args.Length==3 && !ips.Contains(args[2]))) {
                        MessageBox.Show("Choose a private IP address on this computer.","Oyudent Hospital");
                        Close();
                        return;
                    }
                    await OpenWorkspace("passports",args.Length==3?args[2]:"");
                    return;
                }
                await Browser("Welcome");
                var content=File.ReadAllText(Path.Combine(root,"workstation.html"));
                var options=String.Join("",ips.Select(ip=>"<option>"+ip+"</option>"));
                web.CoreWebView2.WebMessageReceived+=Message;
                web.CoreWebView2.NavigateToString(content.Replace("<!--IPS-->",options).Replace("<!--CLINIC-->",Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root,"web","hub","clinic.png")))));
            } catch(Exception) {
                MessageBox.Show("Check that this folder is fully extracted and Microsoft Edge WebView2 Runtime is installed.","Oyudent Hospital");
                Close();
            }
        };
        Closed += (s,e)=>{closed=true; if(web!=null) web.Dispose(); StopServer();};
    }

    async Task Browser(string profile) {
        var old=web;
        web=new WebView2();
        Content=web;
        if(old!=null) old.Dispose();
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView",profile),null);
        await web.EnsureCoreWebView2Async(env);
        var core=web.CoreWebView2;
        core.Settings.AreHostObjectsAllowed=false;
        core.Settings.IsWebMessageEnabled=profile=="Welcome";
        core.Settings.AreDevToolsEnabled=false;
        core.Settings.IsStatusBarEnabled=false;
        core.Settings.IsPasswordAutosaveEnabled=false;
        core.Settings.IsGeneralAutofillEnabled=false;
        core.Settings.AreDefaultContextMenusEnabled=false;
        core.NewWindowRequested+=(sender,e)=>e.Handled=true;
        core.NavigationStarting+=(sender,e)=>{
            if(profile=="Welcome" ? e.Uri!="about:blank" : !e.Uri.StartsWith(origin,StringComparison.Ordinal)) e.Cancel=true;
        };
    }

    void StopServer() {
        var process=api;
        api=null;
        if(process==null) return;
        try {
            process.StandardInput.Close();
            process.WaitForExit(2000);
        } catch(InvalidOperationException) {} catch(IOException) {}
        process.Dispose();
    }

    void Status(string status) {
        if(!closed && !running) web.CoreWebView2.PostWebMessageAsString(status);
    }
    async void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(starting || running || closed || sender!=web.CoreWebView2 || web.CoreWebView2.Source!="about:blank") return;
        string request=e.TryGetWebMessageAsString();
        var fields=request.Split(' ');
        if(fields.Length>2 || fields[0]=="passports") return;
        await OpenWorkspace(fields[0],fields.Length==2 ? fields[1]:"");
    }
    async Task OpenWorkspace(string mode,string address) {
        string profile="Hospital", args=mode, ip="", file="";
        starting=true;
        try {
            if(sample && mode=="passports") {
                profile="PassportPreview";
                if(address!="") args+=" "+address;
            } else if(mode=="main" && ips.Contains(address)) {
                ip=address; args+=" "+ip;
            } else if(mode=="join") {
                var pick=new OpenFileDialog { Title="Choose the connection file from your main PC",Filter=filter,CheckFileExists=true };
                if(pick.ShowDialog(this)!=true) {Status("cancel");return;}
                file=pick.FileName;
                if(new FileInfo(file).Length>32768) {Status("join");return;}
                using(var sha=SHA256.Create()) {
                    profile="Clinic-"+BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","");
                }
                args+=" \""+file+"\"";
            } else if(mode=="tour") profile="UnifiedSample";
            else if(mode=="demo") profile="Demo";
            else if(mode!="local") {Status("ip");return;}
            api=Launch(args);
            string ready=await api.StandardOutput.ReadLineAsync();
            if(closed) return;
            string demoKey=null;
            if(mode=="tour" && ready!=null && System.Text.RegularExpressions.Regex.IsMatch(ready,@"\AREADY TOUR [0-9]{4,5} [a-zA-Z0-9_-]{43}\z")){
                string[] hello=ready.Split(' ');
                origin="http://127.0.0.1:"+hello[2]+"/";
                demoKey=hello[3];
                ready="READY";
            }
            if(ready!="READY" || (mode=="tour" && demoKey==null)) {
                StopServer();
                if(sample||tourPreview) {
                    MessageBox.Show("Check the sample database, network address and local ports. Close other Hospital previews.","Oyudent Hospital");
                    Close();
                    return;
                }
                Status(ready=="ERROR SETUP"?"setup":mode=="join"?"join":"error");
                return;
            }
            if(mode=="main") {
                var save=new SaveFileDialog {Title="Copy this public connection file to the four workstations",Filter=filter,FileName="Oyudent-"+ip+".oyuhospital", AddExtension=true};
                if(save.ShowDialog(this)==true) {
                    try {
                        if(!String.Equals(Path.GetExtension(save.FileName),".oyuhospital",StringComparison.OrdinalIgnoreCase))
                            throw new IOException();
                        File.Copy(Path.Combine(data,"network",ip,"clinic.oyuhospital"),save.FileName,true);
                    } catch(Exception) {
                        MessageBox.Show("Connection file was not copied. Restart Main server to export it again.","Oyudent Hospital");
                    }
                }
            }
            running=true;
            Title="Oyudent Hospital   /   "+(handoverPreview?"Lab + Finance + HR sample":doctorPreview?"Dentist + Dental studios sample":deskPreview?"Reception sample":floorPreview?"Clinic + Lab 3D sample":financePreview?"Finance + HR sample":mode=="tour"?"Sample clinic":homePreview?"Sample clinic":sample?"Restoration Passport - Fictional demo":mode=="main"?"Main server    "+ip+" : 8843":mode=="join"?"Workstation":mode=="local"?"This computer":"Demo")+"    /    "+releaseLabel;
            await Browser(profile);
            if(closed) return;
            if(demoKey!=null)
                await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(window===top&&location.href==='"+origin+"?station=tour'){window.oyudentTour='"+demoKey+"';window.oyudentOpenFinance="+(financePreview?"true":"false")+";window.oyudentOpenChairs="+(floorPreview?"true":"false")+";window.oyudentOpenDesk="+(deskPreview?"true":"false")+";window.oyudentOpenHandover="+(handoverPreview?"true":"false")+";window.oyudentOpenDoctor="+(doctorPreview?"true":"false")+";}");
            api.EnableRaisingEvents=true;
            api.Exited+=(ps,ev)=>Dispatcher.BeginInvoke(new Action(()=>{
                if(!closed) {MessageBox.Show("The local service stopped. Restart the application to reconnect.","Oyudent Hospital"); Close();}
            }));
            web.CoreWebView2.Navigate(origin+(mode=="demo"?"":"?station="+(homePreview?"home":mode)));
        } catch(Exception) {
            if(closed) return;
            StopServer();
            if(running || sample || tourPreview) {
                MessageBox.Show("Unable to start the built-in workspace. Check WebView2 and your local profile.","Oyudent Hospital");
                Close();
            } else Status("error");
        } finally {starting=false;}
    }
}
