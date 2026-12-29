using System;
using System.IO;
using System.Windows.Forms;
using System.Diagnostics;
using System.Reflection;
[assembly: AssemblyTitle("Oyudent Hospital")]
[assembly: AssemblyProduct("Oyudent Hospital")]
[assembly: AssemblyFileVersion("0.2.0.2")]
[assembly: AssemblyVersion("0.2.0.2")]
class HospitalLauncher {
  [STAThread] static int Main(string[] args) {
    var root=AppDomain.CurrentDomain.BaseDirectory;
    bool check=args.Length==1 && args[0]=="--check";
    try {
      var info=new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),
        "-B server\\desktop.py"+(check?" --check":""));
      info.WorkingDirectory=root;
      info.CreateNoWindow=true;
      info.UseShellExecute=false;
      using (var host=Process.Start(info)) {
        host.WaitForExit();
        if(host.ExitCode==0) return 0;
      }
    } catch (Exception) { }
    if(!check) MessageBox.Show(
      "Close any other running Hospital preview and check that the ZIP was fully extracted. The local clinic needs port 8795. For demo mode only, open app\\oyudent_clinic.exe.",
      "Oyudent Hospital",MessageBoxButtons.OK,MessageBoxIcon.Warning);
    return 1;
  }
}
