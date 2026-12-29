#if SMOKE
using System;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;

namespace Oyudent.Cad
{
    // Built into a separate diagnostic executable only. No user profile access,
    // installation, screen capture, mouse automation or interactive file dialogs.
    internal static class Smoke
    {
        static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
        static readonly string Log = Path.Combine(Root, "smoke.log");
        internal static readonly string Profile = Path.Combine(Root, "test-profile");
        static readonly string Output = Path.Combine(Root, "test-result.json");
        static readonly DispatcherTimer Deadline = new DispatcherTimer();
        static bool canceled;

        public static void Configure(Window window)
        {
            window.WindowState = WindowState.Normal;
            window.WindowStartupLocation = WindowStartupLocation.Manual;
            window.Left = -16000;
            window.Top = -16000;
            window.ShowInTaskbar = false;
            window.ShowActivated = false;
            window.Closed += delegate {
                if (canceled) File.AppendAllText(Log, "PASS Dirty close canceled, clean shutdown completed." + Environment.NewLine);
                else Fail("Dirty close was not canceled.");
            };
            Deadline.Interval = TimeSpan.FromSeconds(140);
            Deadline.Tick += delegate { Fail("Timeout while loading the studio."); };
            Deadline.Start();
        }

        public static string Target(string name)
        {
            if (name == "cancel.oycad") return null;
            if (name == "Oyudent-Splint-Upper.oysplint") return Path.Combine(Root, "test-upper.oysplint");
            if (name == "Oyudent-Splint-Upper-research.stl") return Path.Combine(Root, "test-upper.stl");
            if (name == "Oyudent-Splint-Upper-review.json") return Path.Combine(Root, "test-upper.json");
            if (name == "Oyudent-working-repaired.ply") return Path.Combine(Root, "test-scan.ply");
            if (name == "Oyudent-bridge-45.oycad") return Path.Combine(Root, "test-bridge.oycad");
            if (name == "Oyudent-bridge-45-research.stl") return Path.Combine(Root, "test-bridge.stl");
            if (name == "Oyudent-proposal-review.json") return Path.Combine(Root, "test-review.json");
            if (name == "Oyudent-crown-36-case2-design1.oycad")
                return Path.Combine(Root, "test-draft.oycad");
            if (name != "test-result.json") throw new InvalidDataException("Unexpected test filename.");
            return Output;
        }

        public static void Fail(string message)
        {
            File.AppendAllText(Log, "FAIL " + message + Environment.NewLine);
            Environment.Exit(1);
        }

        public static async Task CancelClose(CoreWebView2 web)
        {
            if (canceled) { Fail("Repeated dirty close."); return; }
            canceled = true;
            await web.ExecuteScriptAsync("window.oyudentDirty=false");
            RequestClose();
        }

        static void RequestClose()
        {
            Application.Current.Dispatcher.BeginInvoke(new Action(Application.Current.MainWindow.Close));
        }

        public static async void Start(CoreWebView2 web)
        {
            try
            {
                File.AppendAllText(Log, "Runtime " + web.Environment.BrowserVersionString + Environment.NewLine);
                using (var reader = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("smoke.js")))
                    await web.ExecuteScriptAsync(reader.ReadToEnd());
                string state;
                do
                {
                    await Task.Delay(250);
                    // Only the hidden smoke build can capture its own bundled study.
                    string snap = await web.ExecuteScriptAsync("window.testSnap || null");
                    foreach (var name in new [] {"axes","relief","locks","zones","motion","rescan","splint", "border", "bite", "guardreview", "section", "newguard", "u01-01", "u01-working", "u01-opposing", "u01-02", "u01-03", "u01-preview", "u01-fit", "u01-trim", "u01-cut", "u01-04", "u01-05", "u01-before", "u01-06", "u01-07", "u01-final", "sculpt", "insertion", "setup", "bridge", "morph", "repair"})
                        if (snap == "\"" + name + "\"")
                        {
                            using (var file = File.Create(Path.Combine(Root, "test-" + name + ".png")))
                                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                            await web.ExecuteScriptAsync("window.testSnap=null");
                        }
                    state = await web.ExecuteScriptAsync("window.testState || null");
                } while (state == "null");

                if (!state.StartsWith("\"PASS ")) { Fail(state); return; }
                if (File.ReadAllText(Output) != "{\"ok\":true}") { Fail("Native save byte mismatch."); return; }
                File.AppendAllText(Log, state.Trim('"') + Environment.NewLine);
                RequestClose();
            }
            catch (Exception error) { Fail(error.ToString()); }
        }
    }
}
#endif
