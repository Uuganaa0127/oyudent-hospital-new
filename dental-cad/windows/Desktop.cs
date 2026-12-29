using System;
using System.ComponentModel;
using System.IO;
using System.Reflection;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

[assembly: AssemblyTitle("Oyudent CAD")]
[assembly: AssemblyProduct("Oyudent CAD")]
[assembly: AssemblyCompany("Oyudent")]
[assembly: AssemblyDescription("Offline dental CAD research studio")]
[assembly: AssemblyVersion("1.5.0.0")]
[assembly: AssemblyFileVersion("1.5.0.0")]
[assembly: AssemblyInformationalVersion("0.4.0")]

namespace Oyudent.Cad
{
    internal sealed class Studio : Window
    {
        // A stable, private origin gives IndexedDB and workers a secure context.
        // The document is fulfilled in memory. There is no listener or web server.
        internal const string Document = "https://oyudent-cad.invalid/app";
        const string Headers =
            "Content-Type: text/html; charset=utf-8\r\n" +
            "Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; " +
            "worker-src blob:; img-src data: blob:; style-src 'unsafe-inline'; connect-src 'none'; " +
            "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'\r\n" +
            "X-DNS-Prefetch-Control: off\r\nX-Content-Type-Options: nosniff\r\n" +
            "Cache-Control: no-store\r\nReferrer-Policy: no-referrer";
        readonly WebView2 pane = new WebView2();
        CoreWebView2Environment env;
        CoreWebView2 web;
        Transfer transfer;
        bool navigating, ready, disposed, closing, allowClose;

        [STAThread]
        static int Main(string[] arguments)
        {
            var app = new Application();
#if SMOKE
            app.DispatcherUnhandledException += (sender, args) => {
                args.Handled = true;
                Smoke.Fail(args.Exception.ToString());
            };
#endif
            return app.Run(new Studio(arguments));
        }

        readonly string initialCase;
        Studio(string[] args)
        {
            if (args.Length == 1 && args[0].EndsWith(".oysplint", StringComparison.OrdinalIgnoreCase))
                initialCase = args[0];
            Title = "Oyudent CAD";
            Width = 1400; Height = 900; MinWidth = 900; MinHeight = 600;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            WindowState = WindowState.Maximized;
            Background = new System.Windows.Media.SolidColorBrush(
                System.Windows.Media.Color.FromRgb(17, 23, 30));
            pane.DefaultBackgroundColor = System.Drawing.Color.FromArgb(17, 23, 30);
            Content = pane;
            Loaded += Start;
            Closing += ConfirmClose;
            Closed += delegate {
                disposed = true;
                if (transfer != null) transfer.Dispose();
                pane.Dispose();
            };
#if SMOKE
            Smoke.Configure(this);
#endif
        }

        static byte[] Resource(string name)
        {
            using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var bytes = new MemoryStream())
            {
                if (source == null) throw new InvalidDataException("Missing " + name);
                source.CopyTo(bytes);
                return bytes.ToArray();
            }
        }

        // Open a single local project specified at launch. The document never
        // receives a path or a general file-reading capability.
        async Task SendInitialCase()
        {
            try
            {
                string path = Path.GetFullPath(initialCase);
                if (path.StartsWith(@"\\", StringComparison.Ordinal) || path.IndexOf(':', 2) >= 0 ||
                    new DriveInfo(Path.GetPathRoot(path)).DriveType == DriveType.Network)
                    throw new IOException("Choose a local file.");
                using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read,
                                                 65536, FileOptions.Asynchronous | FileOptions.SequentialScan))
                {
                    if (file.Length < 16 || file.Length > 256L * 1024 * 1024) throw new IOException();
                    using (var incoming = env.CreateSharedBuffer((ulong)file.Length))
                    {
                        var bytes = new byte[262144];
                        int offset = 0;
                        while (offset < file.Length)
                        {
                            int n = await file.ReadAsync(bytes, 0, bytes.Length);
                            if (n <= 0 || disposed) throw new IOException();
                            Marshal.Copy(bytes, 0, IntPtr.Add(incoming.Buffer, offset), n);
                            offset += n;
                        }
                        web.PostSharedBufferToScript(incoming, CoreWebView2SharedBufferAccess.ReadOnly,
                            "{\"initialCase\":true}");
                    }
                }
            }
            catch (Exception)
            {
                if (!disposed) web.PostWebMessageAsString("initial-case-unavailable");
            }
        }

        async void Start(object sender, RoutedEventArgs args)
        {
            Loaded -= Start;
            try
            {
#if SMOKE
                string profile = Smoke.Profile;
#else
                string profile = Path.Combine(Environment.GetFolderPath(
                    Environment.SpecialFolder.LocalApplicationData), "Oyudent", "CAD", "Workspace");
#endif
                env = await CoreWebView2Environment.CreateAsync(null, profile);
                if (disposed) return;
                await pane.EnsureCoreWebView2Async(env);
                if (disposed) return;
                pane.AllowExternalDrop = true;
                web = pane.CoreWebView2;
                var settings = web.Settings;
                settings.AreHostObjectsAllowed = false;
                settings.IsWebMessageEnabled = true;
                settings.IsStatusBarEnabled = false;
                settings.AreDevToolsEnabled = false;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.IsPasswordAutosaveEnabled = false;
                settings.IsGeneralAutofillEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.IsBuiltInErrorPageEnabled = false;

                web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All,
                    CoreWebView2WebResourceRequestSourceKinds.All);
                web.WebResourceRequested += Request;
                web.NavigationStarting += (s, e) => {
                    if (navigating || e.Uri != Document) e.Cancel = true;
                    else navigating = true;
                };
                web.FrameNavigationStarting += (s, e) => e.Cancel = true;
                web.NewWindowRequested += (s, e) => e.Handled = true;
                web.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
                web.DownloadStarting += (s, e) => e.Cancel = true;
                web.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
                web.WindowCloseRequested += delegate { QueueClose(); };
                web.ProcessFailed += (s, e) => {
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                        Fail("The CAD renderer stopped. Please reopen the studio and load your last saved case.");
                };
                web.DocumentTitleChanged += delegate {
                    if (!disposed && web.DocumentTitle.StartsWith("Oyudent CAD", StringComparison.Ordinal)) Title = web.DocumentTitle;
                };
                web.NavigationCompleted += async (s, e) => {
                    if (ready) return;
                    if (!e.IsSuccess || web.Source != Document)
                    { Fail("The embedded CAD workspace could not be opened."); return; }
                    ready = true;
                    pane.Focus();
                    if (initialCase != null) await SendInitialCase();
#if SMOKE
                    Smoke.Start(web);
#endif
                };
                transfer = new Transfer(this, web, env);
                await web.AddScriptToExecuteOnDocumentCreatedAsync(
                    (initialCase == null ? "" : "window.cadOpeningCase=true;") + Encoding.UTF8.GetString(Resource("bridge.js")));
                if (!disposed) web.Navigate(Document);
            }
            catch (Exception ex)
            {
                Fail("Oyudent CAD requires a current Microsoft Edge WebView2 Runtime for Windows x64. " +
                     "Install or repair the Evergreen Runtime and reopen the studio.\n\n" + ex.Message);
            }
        }

        void Request(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            string uri = e.Request.Uri;
            if (uri == Document && e.Request.Method == "GET" &&
                e.ResourceContext == CoreWebView2WebResourceContext.Document)
            {
                // WebView2 takes the stream asynchronously after this callback.
                e.Response = env.CreateWebResourceResponse(
                    new MemoryStream(Resource("studio.dat"), false), 200, "OK", Headers);
                return;
            }
            if (uri.StartsWith("data:", StringComparison.Ordinal) ||
                uri.StartsWith("blob:https://oyudent-cad.invalid/", StringComparison.Ordinal)) return;
            e.Response = env.CreateWebResourceResponse(new MemoryStream(), 403, "Forbidden", "Cache-Control: no-store");
        }

        void Fail(string message)
        {
            if (disposed) return;
            Dispatcher.BeginInvoke(new Action(() => {
                if (disposed) return;
#if SMOKE
                Smoke.Fail(message);
#else
                MessageBox.Show(this, message, Title, MessageBoxButton.OK, MessageBoxImage.Error);
                allowClose = true;
                Close();
#endif
            }));
        }

        void QueueClose()
        {
            Dispatcher.BeginInvoke(new Action(() => { if (!disposed) Close(); }));
        }

        async void ConfirmClose(object sender, CancelEventArgs args)
        {
            if (allowClose || !ready) return;
            args.Cancel = true;
            if (closing) return;
            closing = true;
            try
            {
                if (transfer.Busy)
                {
                    MessageBox.Show(this, "Wait for the current save or verification to finish.",
                        Title, MessageBoxButton.OK, MessageBoxImage.Information);
                    return;
                }
                bool clean = false;
                try { clean = await web.ExecuteScriptAsync("!window.oyudentDirty") == "true"; }
                catch (Exception) { } // Ask before closing if the state cannot be read.
                if (disposed || transfer.Busy) return;
                if (!clean)
                {
#if SMOKE
                    await Smoke.CancelClose(web);
                    return;
#else
                    if (MessageBox.Show(this,
                    "Close this case and discard unsaved changes?", Title, MessageBoxButton.YesNo,
                    MessageBoxImage.Warning, MessageBoxResult.No) != MessageBoxResult.Yes) return;
#endif
                }
                allowClose = true;
                QueueClose();
            }
            finally { closing = false; }
        }
    }
}
