using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

static class MonitorHost
{
    internal const string Title = "Oyudent Equipment Monitor";

    [STAThread]
    public static int Main()
    {
        try
        {
            // One service per signed-in Windows desktop. A second launch wakes the
            // original window without reading or passing its session URL.
            string name = @"Local\Oyudent.EquipmentPilot." +
                System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
            bool owner;
            using (var activate = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".Activate"))
            using (var mutex = new Mutex(true, name + ".Running", out owner))
            {
                if (!owner)
                {
                    activate.Set();
                    return 0;
                }
                try
                {
                    var app = new Application();
                    var window = new MonitorWindow();
                    var registration = ThreadPool.RegisterWaitForSingleObject(activate,
                        (state, timeout) => window.Dispatcher.BeginInvoke(new Action(window.Restore)),
                        null, Timeout.Infinite, false);
                    try { return app.Run(window); }
                    finally { registration.Unregister(null); }
                }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception)
        {
            MessageBox.Show("Could not open the monitor. Extract the entire application folder, " +
                "then check the Microsoft Edge WebView2 Runtime and your Windows folder permissions.",
                Title, MessageBoxButton.OK, MessageBoxImage.Warning);
            return 1;
        }
    }
}

sealed class MonitorWindow : Window
{
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly Regex Ready = new Regex(
        @"\AREADY (http://127\.0\.0\.1:([1-9][0-9]{0,4})/)#[A-Za-z0-9_-]{1,256}\z",
        RegexOptions.CultureInvariant);
    readonly WebView2 view = new WebView2();
    Process service;
    bool closed, failed;
    WindowState restoreState = WindowState.Maximized;

    public MonitorWindow()
    {
        Title = MonitorHost.Title;
        Width = 1380;
        Height = 900;
        MinWidth = 800;
        MinHeight = 560;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        WindowState = WindowState.Maximized;
        Content = new TextBlock { Text = "Starting the equipment monitor...", FontSize = 18,
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        StateChanged += (s, e) => {
            if (WindowState != WindowState.Minimized) restoreState = WindowState;
        };
        Loaded += Start;
        Closed += (s, e) => {
            closed = true;
            try { view.Dispose(); }
            finally { StopService(); }
        };
    }

    public void Restore()
    {
        if (closed) return;
        if (WindowState == WindowState.Minimized) WindowState = restoreState;
        Activate();
    }

    void Fail(string message)
    {
        if (closed || failed) return;
        failed = true;
        StopService();
        MessageBox.Show(this, message, Title, MessageBoxButton.OK, MessageBoxImage.Warning);
        Close();
    }

    async void Start(object sender, RoutedEventArgs args)
    {
        Loaded -= Start;
        string failure = "Could not prepare the monitor. Check permissions for your local AppData folder.";
        try
        {
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA") ??
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (String.IsNullOrEmpty(local) || !Path.IsPathRooted(local)) throw new DirectoryNotFoundException();
            string data = Directory.CreateDirectory(Path.Combine(local, "Oyudent", "EquipmentPilot")).FullName;
            string python = Path.Combine(Root, "runtime", "python.exe");
            string script = Path.Combine(Root, "monitor", "monitor.py");
            failure = "The monitor folder is incomplete. Extract the full application before opening it.";
            if (!File.Exists(python) || !File.Exists(script) ||
                !File.Exists(Path.Combine(Root, "monitor", "dashboard.html")))
                throw new FileNotFoundException();

            failure = "The local monitoring service could not start. Check the bundled runtime and your data folder, then reopen the monitor.";
            var start = new ProcessStartInfo(python, "-B \"" + script + "\" --data \"" + data + "\" --parent") {
                WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
            };
            var ready = new TaskCompletionSource<string>();
            service = Process.Start(start);
            // Drain both streams throughout service life. Never log the token.
            service.OutputDataReceived += (s, e) => ready.TrySetResult(e.Data);
            service.ErrorDataReceived += (s, e) => { };
            service.BeginOutputReadLine();
            service.BeginErrorReadLine();
            if (await Task.WhenAny(ready.Task, Task.Delay(20000)) != ready.Task)
                throw new TimeoutException();
            if (closed) return;
            string line = await ready.Task;
            Match result = Ready.Match(line ?? "");
            int port;
            if (!result.Success || !Int32.TryParse(result.Groups[2].Value, out port) || port > 65535)
                throw new InvalidDataException();
            string origin = result.Groups[1].Value;
            string url = line.Substring("READY ".Length);
            service.Exited += (s, e) => Dispatcher.BeginInvoke(new Action(() =>
                Fail("The local monitoring service stopped. Reopen the monitor to reconnect.")));
            service.EnableRaisingEvents = true;

            failure = "Could not open the dashboard. Check the Microsoft Edge WebView2 Runtime and the local profile folder.";
            var options = new CoreWebView2EnvironmentOptions("--disable-background-networking --no-proxy-server");
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "WebView"), options);
            if (closed || failed) return;
            Content = view;
            await view.EnsureCoreWebView2Async(env);
            if (closed || failed) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
            // The literal slash after the validated port terminates the authority.
            Func<string, bool> allowed = uri => uri != null && uri.StartsWith(origin, StringComparison.Ordinal);
            core.NavigationStarting += (s, e) => e.Cancel = !allowed(e.Uri);
            core.FrameNavigationStarting += (s, e) => e.Cancel = !allowed(e.Uri);
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, e) => {
                if (!allowed(e.Request.Uri))
                    e.Response = env.CreateWebResourceResponse(null, 403, "Local only", "Cache-Control: no-store");
            };
            core.NavigationCompleted += (s, e) => {
                if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    Fail("The local dashboard did not load. Check the application folder and reopen the monitor.");
            };
            core.Navigate(url);
        }
        catch (Exception) { Fail(failure); }
    }

    void StopService()
    {
        var child = service;
        service = null;
        if (child == null) return;
        using (child)
        {
            try { child.StandardInput.Close(); } // --parent stops on EOF.
            catch (IOException) { }
            catch (InvalidOperationException) { }
            try
            {
                // Only the specific child started by this window is ever stopped.
                if (!child.WaitForExit(5000))
                {
                    child.Kill();
                    child.WaitForExit(1000);
                }
            }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
    }
}
