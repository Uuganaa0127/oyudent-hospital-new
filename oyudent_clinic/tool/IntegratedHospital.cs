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
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

partial class HospitalWindow : Window {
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
        if(!sample && arguments!="--check") start.EnvironmentVariables["OYUDENT_WINDOWS_UPDATER"]="1";
        else start.EnvironmentVariables.Remove("OYUDENT_WINDOWS_UPDATER");
        return Process.Start(start);
    }

    [STAThread] public static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--check") {
            using(var check = Launch("--check")) {
                if(!check.WaitForExit(20000)) { check.Kill(); return 10; }
                return check.ExitCode;
            }
        }
        var window = new HospitalWindow();
        int exit = new Application().Run(window);
        return window.activateUpdate ? window.RestartUpdated() : exit;
    }

    HospitalWindow() {
        ReadRestart();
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
                if(resume!=null) {await OpenWorkspace(resumeMode,resumeAddress);return;}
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
                if(resume!=null) {Close();return;}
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
            if(!process.WaitForExit(activateUpdate ? 15000 : 2000) && activateUpdate) {
                activateUpdate=false;
                MessageBox.Show("The local service is still closing. Reopen Hospital once it has stopped. The previous version is unchanged.","Oyudent Hospital");
            }
        } catch(InvalidOperationException) {} catch(IOException) {}
        process.Dispose();
    }

    void Status(string status) {
        if(resume!=null && !closed) {Close();return;}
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
                if(resume!=null) {
                    file=address;
                    if(!Path.IsPathRooted(file) || file.IndexOf('"')>=0 ||
                       !String.Equals(Path.GetExtension(file),".oyuhospital",StringComparison.OrdinalIgnoreCase))
                        throw new IOException();
                } else {
                    var pick=new OpenFileDialog { Title="Choose the connection file from your main PC",Filter=filter,CheckFileExists=true };
                    if(pick.ShowDialog(this)!=true) {Status("cancel");return;}
                    file=pick.FileName;
                }
                if(new FileInfo(file).Length>32768) {Status("join");return;}
                using(var sha=SHA256.Create()) {
                    profile="Clinic-"+BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","");
                }
                if(resume!=null && profile!=resumeProfile) throw new IOException();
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
                if(resume!=null) {Close();return;}
                if(sample||tourPreview) {
                    MessageBox.Show("Check the sample database, network address and local ports. Close other Hospital previews.","Oyudent Hospital");
                    Close();
                    return;
                }
                Status(ready=="ERROR SETUP"?"setup":mode=="join"?"join":"error");
                return;
            }
            if(mode=="main" && resume==null) {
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
            if(!sample) {
                activeMode=mode;
                activeAddress=mode=="join"?file:ip;
                activeProfile=profile;
                BindUpdates(web.CoreWebView2);
            }
            if(demoKey!=null)
                await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(window===top&&location.href==='"+origin+"?station=tour'){window.oyudentTour='"+demoKey+"';window.oyudentOpenFinance="+(financePreview?"true":"false")+";window.oyudentOpenChairs="+(floorPreview?"true":"false")+";window.oyudentOpenDesk="+(deskPreview?"true":"false")+";window.oyudentOpenHandover="+(handoverPreview?"true":"false")+";window.oyudentOpenDoctor="+(doctorPreview?"true":"false")+";}");
            api.EnableRaisingEvents=true;
            api.Exited+=(ps,ev)=>Dispatcher.BeginInvoke(new Action(()=>{
                if(!closed) {
                    if(resume==null) MessageBox.Show("The local service stopped. Restart the application to reconnect.","Oyudent Hospital");
                    Close();
                }
            }));
            web.CoreWebView2.Navigate(origin+(mode=="demo"?"":"?station="+(homePreview?"home":mode)));
        } catch(Exception) {
            if(closed) return;
            StopServer();
            if(resume!=null) {Close();return;}
            if(running || sample || tourPreview) {
                MessageBox.Show("Unable to start the built-in workspace. Check WebView2 and your local profile.","Oyudent Hospital");
                Close();
            } else Status("error");
        } finally {starting=false;}
    }
}

// Only the private server pipe supplies the new build and file seal. The web
// page can ask to restart a prepared update, but cannot select a program.
partial class HospitalWindow {
    const string hospitalExe="Oyudent-Hospital.exe";
    const string restartEnv="OYUDENT_WINDOWS_RESTART_";
    string activeMode, activeAddress, activeProfile, resumeMode, resumeAddress, resumeProfile;
    EventWaitHandle resume;
    bool activateUpdate, checkingUpdate;
    Version stagedVersion;
    string stagedSeal, stagedFolder;

    static string TakeSetting(string key) {
        string value=Environment.GetEnvironmentVariable(restartEnv+key)??"";
        Environment.SetEnvironmentVariable(restartEnv+key,null);
        return value;
    }

    void ReadRestart() {
        string key=TakeSetting("EVENT");
        resumeMode=TakeSetting("MODE");
        resumeAddress=TakeSetting("ADDRESS");
        resumeProfile=TakeSetting("PROFILE");
        if(sample || !Regex.IsMatch(key,@"\ALocal\\OyudentRestart-[0-9a-f]{32}\z") ||
            !new[]{"main","local","join","demo","tour"}.Contains(resumeMode)) return;
        try {resume=EventWaitHandle.OpenExisting(key);}
        catch(WaitHandleCannotBeOpenedException) {}
        catch(UnauthorizedAccessException) {}
    }

    void BindUpdates(CoreWebView2 core) {
        string page=origin+(activeMode=="demo"?"":"?station="+activeMode);
        core.Settings.IsWebMessageEnabled=true;
        core.WebMessageReceived+=async (sender,e)=>{
            if(closed || checkingUpdate || !running || resume!=null ||
                    e.Source!=page || core.Source!=page ||
                    e.WebMessageAsJson!="\"oyudent-update-restart\"") return;
            checkingUpdate=true;
            try {
                // A fast browser response can beat the asynchronous stdout reader.
                for(int i=0;i<25 && stagedVersion==null && !closed;i++) await Task.Delay(80);
                if(closed) return;
                if(stagedVersion==null) throw new InvalidOperationException();
                IsEnabled=false;
                await Task.Run(()=>CheckStaged());
                if(closed) return;
                activateUpdate=true;
                Close();
            } catch(Exception) {
                if(!closed) {
                    IsEnabled=true;
                    MessageBox.Show("The update could not be verified. Hospital is still open. Check for updates again.","Oyudent Hospital");
                }
            } finally { checkingUpdate=false; }
        };
        if(resume!=null) {
            IsEnabled=false;
            core.NavigationCompleted+=async (sender,e)=>{
                if(closed || resume==null) return;
                try {
                    if(!e.IsSuccess || core.Source!=page) throw new IOException();
                    for(int n=0;n<90 && !closed;n++) {
                        string ready=await core.ExecuteScriptAsync(
                            "Boolean(document.querySelector('#workspace,#login') && window.OyudentVersion)");
                        if(ready=="true") {
                            IsEnabled=true;
                            resume.Set();
                            resume.Dispose();
                            resume=null;
                            return;
                        }
                        await Task.Delay(200);
                    }
                } catch(Exception) {}
                if(!closed && resume!=null) Close();
            };
        }
        MonitorStage(api);
    }

    async void MonitorStage(Process process) {
        try {
            string line;
            while(!closed && (line=await process.StandardOutput.ReadLineAsync())!=null) {
                var match=Regex.Match(line,@"\ASTAGED ([0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5})\+([1-9][0-9]{0,4}) ([0-9a-f]{64})\z");
                Version version;
                if(closed || process!=api || !match.Success || checkingUpdate && stagedVersion!=null ||
                    !Version.TryParse(match.Groups[1].Value+"."+match.Groups[2].Value,out version) ||
                    version<=appVersion) continue;
                stagedVersion=version;
                stagedSeal=match.Groups[3].Value;
                string folder="Oyudent-Hospital-"+version.ToString(3);
                if(version.ToString(3)==appVersion.ToString(3))folder+="-build-"+version.Revision;
                stagedFolder=Path.Combine(new DirectoryInfo(root).Parent.FullName,folder);
            }
        } catch(IOException) {} catch(InvalidOperationException) {}
    }

    static string Hex(byte[] hash) {return BitConverter.ToString(hash).Replace("-","").ToLowerInvariant();}

    static void Inventory(string dir,string prefix,SortedDictionary<string,string> files) {
        if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0) throw new IOException();
        foreach(string item in Directory.EnumerateFileSystemEntries(dir)) {
            var attrs=File.GetAttributes(item);
            if((attrs&FileAttributes.ReparsePoint)!=0) throw new IOException();
            string relative=prefix+Path.GetFileName(item);
            if((attrs&FileAttributes.Directory)!=0) Inventory(item,relative+"/",files);
            else {
                if(relative.Any(c=>c<32 || c>126)) throw new IOException();
                using(var stream=File.OpenRead(item))
                using(var sha=SHA256.Create())files.Add(relative,Hex(sha.ComputeHash(stream)));
            }
        }
    }

    void CheckStaged() {
        var files=new SortedDictionary<string,string>(StringComparer.Ordinal);
        Inventory(stagedFolder,"",files);
        var manifest=new StringBuilder();
        foreach(var file in files)manifest.Append(file.Key).Append('\t').Append(file.Value).Append('\n');
        using(var sha=SHA256.Create())
            if(stagedSeal!=Hex(sha.ComputeHash(Encoding.ASCII.GetBytes(manifest.ToString())))) throw new IOException();
        if(System.Reflection.AssemblyName.GetAssemblyName(Path.Combine(stagedFolder,hospitalExe)).Version!=stagedVersion)
            throw new IOException();
    }

    Process Reopen(string folder,string signal) {
        var next=new ProcessStartInfo(Path.Combine(folder,hospitalExe),tourPreview?previewMode:"");
        next.UseShellExecute=false;
        next.WorkingDirectory=folder;
        next.EnvironmentVariables[restartEnv+"EVENT"]=signal;
        next.EnvironmentVariables[restartEnv+"MODE"]=activeMode;
        next.EnvironmentVariables[restartEnv+"ADDRESS"]=activeAddress;
        next.EnvironmentVariables[restartEnv+"PROFILE"]=activeProfile;
        return Process.Start(next);
    }

    int RestartUpdated() {
        // Wait until the replacement has actually rendered a workspace or login.
        // A failed launch leaves the old folder and shortcuts intact.
        string name=@"Local\OyudentRestart-"+Guid.NewGuid().ToString("N");
        try {
            using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,name)) {
                CheckStaged();
                using(var child=Reopen(stagedFolder,name)) {
                    for(int i=0;i<240 && !child.HasExited;i++) {
                        if(ready.WaitOne(250)) {
                            RefreshShortcuts(stagedFolder);
                            return 0;
                        }
                    }
                    if(!child.HasExited) {
                        MessageBox.Show("The updated app is still starting. Your original shortcuts remain in place. Do not open another copy until this one has closed.","Oyudent Hospital");
                        return 2;
                    }
                }
            }
        } catch(Exception) {}
        try {
            using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,name))
            using(var old=Reopen(root,name)) {
                MessageBox.Show("The new version did not start. Reopening the previous version. Your original installation was kept.","Oyudent Hospital");
                ready.WaitOne(30000);
            }
        } catch(Exception) {
            MessageBox.Show("Unable to restart Hospital. Reopen your previous version using its original shortcut.","Oyudent Hospital");
        }
        return 1;
    }

    static void RefreshShortcuts(string folder) {
        // Change only Hospital links pointing to this exact old installation.
        try {
            string desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string programs=Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            var dirs=new[]{desktop,Path.Combine(desktop,"Oyudent-Hospital"),
                           programs,Path.Combine(programs,"Oyudent Hospital")};
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach(string dir in dirs.Where(Directory.Exists)) {
                foreach(string linkPath in Directory.EnumerateFiles(dir,"Oyudent*Hospital*.lnk")) {
                    try { RefreshShortcut(shell,linkPath,folder); }
                    catch(Exception) {
                        MessageBox.Show("The update started, but this shortcut could not be updated:\n"+linkPath+"\nOpen Hospital from "+folder,"Oyudent Hospital");
                    }
                }
            }
        } catch(Exception) {
            MessageBox.Show("The update started. Windows could not check the shortcuts. Open Hospital from "+folder,"Oyudent Hospital");
        }
    }

    static void RefreshShortcut(dynamic shell,string linkPath,string folder) {
        if((File.GetAttributes(linkPath)&FileAttributes.ReparsePoint)!=0)return;
        dynamic shortcut=shell.CreateShortcut(linkPath);
        string target=shortcut.TargetPath;
        string name=Path.GetFileName(target);
        if(!Regex.IsMatch(name,@"\A(?:Oyudent-Hospital\.exe|Start-(?:Desk|Dentist|Operations|Finance|Phone|3D)-Test\.cmd)\z",RegexOptions.IgnoreCase) ||
            !String.Equals(target,Path.Combine(root,name),StringComparison.OrdinalIgnoreCase))return;
        string newTarget=Path.Combine(folder,name);
        if(!File.Exists(newTarget))return;
        shortcut.TargetPath=newTarget;
        shortcut.WorkingDirectory=folder;
        shortcut.IconLocation=Path.Combine(folder,hospitalExe)+",0";
        shortcut.Description="Oyudent Hospital "+Path.GetFileName(folder).Substring("Oyudent-Hospital-".Length);
        shortcut.Save();
    }
}
