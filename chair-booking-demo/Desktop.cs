using System;
using System.IO;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

sealed class ChairWindow : Window
{
    const string Host = "chairs.oyudent.invalid";
    const string Origin = "https://" + Host + "/";
    readonly WebView2 view = new WebView2();
    bool closed;

    [STAThread]
    public static int Main()
    {
        return new Application().Run(new ChairWindow());
    }

    ChairWindow()
    {
        Title = "Oyudent Clinic Desk - Booking demo";
        Width = 1380;
        Height = 900;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        WindowState = WindowState.Maximized;
        Content = view;
        Loaded += OpenDemo;
        Closed += (sender, args) => { closed = true; view.Dispose(); };
    }

    async void OpenDemo(object sender, RoutedEventArgs args)
    {
        Loaded -= OpenDemo;
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string assets = Path.Combine(root, "app");
            string profile = Path.Combine(root, "profile");
            if (!File.Exists(Path.Combine(assets, "index.html")))
                throw new FileNotFoundException("The app folder is incomplete. Rebuild the demo or extract its entire folder.");

            // Keep the localStorage profile separate from the mounted static files.
            var options = new CoreWebView2EnvironmentOptions("--disable-background-networking");
            var env = await CoreWebView2Environment.CreateAsync(null, profile, options);
            if (closed) return;
            await view.EnsureCoreWebView2Async(env);
            if (closed) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            MonitorLink.Attach(core, Origin);
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
            core.NavigationStarting += (s, e) => e.Cancel = !e.Uri.StartsWith(Origin, StringComparison.Ordinal);
            core.SetVirtualHostNameToFolderMapping(Host, assets, CoreWebView2HostResourceAccessKind.Deny);
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, e) =>
            {
                if (!e.Request.Uri.StartsWith(Origin, StringComparison.Ordinal))
                    e.Response = env.CreateWebResourceResponse(null, 403, "Offline", "Cache-Control: no-store");
            };
            core.Navigate(Origin + "index.html");
        }
        catch (Exception error)
        {
            if (closed) return;
            MessageBox.Show(this, "Could not open the chair demo. Check the WebView2 Runtime and folder permissions.\n\n" +
                error.Message, Title, MessageBoxButton.OK, MessageBoxImage.Warning);
            Close();
        }
    }
}
