using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

// This host is compiled directly with csc. Declare its actual target so
// the runtime uses the operating system's HTTPS protocol defaults.
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

namespace Oyudent.Cad
{
    // One bounded transfer at a time. JavaScript cannot open paths, name a
    // destination directory, or write bytes without a native Save As prompt.
    internal sealed class Transfer : IDisposable
    {
        readonly Window owner;
        readonly CoreWebView2 web;
        readonly CoreWebView2Environment env;
        readonly DispatcherTimer timeout = new DispatcherTimer();
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 6 * 1024 * 1024 };
        CoreWebView2SharedBuffer buffer;
        int sequence, length;
        string fileName;
        bool disposed;
        public bool Busy { get { return sequence != 0; } }

        public Transfer(Window window, CoreWebView2 view, CoreWebView2Environment environment)
        {
            owner = window;
            web = view;
            env = environment;
            // Subscribe only to the main document. No handlers on child frames.
            web.WebMessageReceived += Receive;
            timeout.Interval = TimeSpan.FromSeconds(40);
            timeout.Tick += delegate {
                if (buffer != null) Finish(null, "The desktop transfer timed out.");
            };
        }

        static int MaxBytes(string name)
        {
            const int MiB = 1024 * 1024;
            if (String.IsNullOrWhiteSpace(name) || name.Length > 200 ||
                name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                name != name.Trim() || name.StartsWith("."))
                return 0;
            switch (Path.GetExtension(name).ToLowerInvariant())
            {
                case ".stl": return MeshAudit.MaxBytes;
                case ".ply": return 128 * MiB;
                case ".oysplint":
                case ".oycad": return 256 * MiB;
                case ".oylib": return 64 * MiB;
                case ".oylearn": return 128 * 1024;
                case ".json": return 16 * MiB;
                default: return 0;
            }
        }

        void Reply(int id, object result, string error)
        {
            if (disposed) return;
            try
            {
                if (web.Source == Studio.Document)
                    web.PostWebMessageAsJson(json.Serialize(new { id = id, result = result, error = error }));
            }
            catch (InvalidOperationException) { } // Renderer has already stopped.
            catch (COMException) { }
        }

        // Only these source keys and one fixed public GET are exposed. The
        // renderer may not supply a URL, request body, headers or file path.
        const string CatalogArchive =
            "https://codeload.github.com/sameralseedbth-Dental/dental-3d-models/zip/refs/heads/main";
        const int CatalogLimit = 4 * 1024 * 1024;
        internal static string CatalogUrl(string key)
        {
            switch (key)
            {
                case "dundee":
                    return "https://sketchfab.com/DundeeDental/collections/permanent-teeth-4c0d0548c40c463c8cdceb6e0d08df7f";
                case "teethzip":
                    return "https://github.com/sameralseedbth-Dental/dental-3d-models/archive/refs/heads/main.zip";
                default: return null;
            }
        }

        internal static string ReadCatalog(Stream source, long declared)
        {
            if (declared > CatalogLimit)
                throw new InvalidDataException("The public archive exceeds 4 MiB.");
            byte[] data = new byte[CatalogLimit + 1];
            int n = 0;
            while (n <= CatalogLimit)
            {
                int got = source.Read(data, n, data.Length - n);
                if (got == 0) break;
                n += got;
            }
            if (n > CatalogLimit)
                throw new InvalidDataException("The public archive exceeds 4 MiB.");
            if ((declared >= 0 && n != declared) || n < 30 || data[0] != 80 ||
                data[1] != 75 || data[2] != 3 || data[3] != 4)
                throw new InvalidDataException("The source did not return a complete ZIP archive.");
            // The existing bounded ZIP importer checks entries and CRCs.
            return Convert.ToBase64String(data, 0, n);
        }

#if !SMOKE
        static string FetchCatalog()
        {
            var request = WebRequest.CreateHttp(CatalogArchive);
            request.Method = "GET";
            request.UserAgent = "OyudentCAD-ToothLibrary";
            request.AllowAutoRedirect = false;
            request.AutomaticDecompression = DecompressionMethods.None;
            request.CookieContainer = null;
            request.UseDefaultCredentials = false;
            request.Credentials = null;
            request.PreAuthenticate = false;
            request.Proxy = null;
            request.CachePolicy = new System.Net.Cache.RequestCachePolicy(
                System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            request.Timeout = request.ReadWriteTimeout = 12000;
            request.KeepAlive = false;
            // Also enforce a total deadline for a slow chunked response.
            using (var deadline = new CancellationTokenSource(20000))
            using (deadline.Token.Register(request.Abort))
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                if (response.StatusCode != HttpStatusCode.OK ||
                    response.ResponseUri.AbsoluteUri != CatalogArchive ||
                    !String.IsNullOrEmpty(response.ContentEncoding))
                    throw new InvalidDataException("The public archive is unavailable at its expected address.");
                using (var input = response.GetResponseStream())
                    return ReadCatalog(input, response.ContentLength);
            }
        }

        async void Catalog(int id, string url)
        {
            sequence = id;
            try
            {
                await Task.Yield();
                if (disposed) return;
                if (url == null)
                {
                    string archive = await Task.Run((Func<string>)FetchCatalog);
                    Finish(archive, null);
                }
                else
                {
                    using (Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })) { }
                    Finish(true, null);
                }
            }
            catch (InvalidDataException error) { Finish(null, error.Message); }
            catch (WebException error)
            {
                if (error.Response != null) error.Response.Dispose();
                Finish(null, "Library download failed. Check your connection or import a local ZIP.");
            }
            catch (Exception)
            {
                Finish(null, url == null ? "Unable to download the library." : "Unable to open the library source.");
            }
        }
#endif

        void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (disposed || e.Source != Studio.Document || web.Source != Studio.Document) return;
            string raw;
            try { raw = e.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }
            catch (COMException) { return; }
            if (raw == null || raw.Length > 2048) return;
            string[] parts = raw.Split('|');
            int id;
            if (parts.Length < 2 || !int.TryParse(parts[1], NumberStyles.None,
                CultureInfo.InvariantCulture, out id) || id <= 0) return;

            if (parts.Length == 2 && parts[0] == "abort")
            {
                if (id == sequence && buffer != null) Clear();
                return;
            }
            if (parts.Length == 2 && parts[0] == "commit")
            {
                if (id == sequence && buffer != null) Complete();
                return;
            }
            if (Busy) { Reply(id, null, "Another desktop operation is running."); return; }
            if ((parts.Length == 2 && parts[0] == "downloadLibrary") ||
                (parts.Length == 3 && parts[0] == "openLibrary" && CatalogUrl(parts[2]) != null))
            {
#if SMOKE
                Reply(id, null, "External library actions are disabled during testing.");
#else
                Catalog(id, parts.Length == 3 ? CatalogUrl(parts[2]) : null);
#endif
                return;
            }
            int bytes;
            if (parts.Length != 4 || !int.TryParse(parts[2], NumberStyles.None,
                CultureInfo.InvariantCulture, out bytes) || bytes < 1 ||
                (parts[0] != "audit" && parts[0] != "save"))
            { Reply(id, null, "Invalid desktop request."); return; }

            sequence = id;
            try
            {
                fileName = parts[0] == "save" ? Uri.UnescapeDataString(parts[3]) : null;
                if (bytes > (fileName == null ? MeshAudit.MaxBytes : MaxBytes(fileName)))
                { Finish(null, "Unsupported filename or file size for this export."); return; }
                length = bytes;
                buffer = env.CreateSharedBuffer((ulong)bytes);
                timeout.Start();
                web.PostSharedBufferToScript(buffer, CoreWebView2SharedBufferAccess.ReadWrite,
                    json.Serialize(new { id = id }));
            }
            catch (Exception) { Finish(null, "Could not allocate the desktop transfer. Check memory and WebView2."); }
        }

        async void Complete()
        {
            try
            {
                timeout.Stop();
                // Copy before returning the shared mapping. Verification always
                // sees an immutable snapshot, independent of further JS edits.
                byte[] data = new byte[length];
                Marshal.Copy(buffer.Buffer, data, 0, length);
                Release();
                // Leave the WebView2 event before opening a modal native dialog.
                await Task.Yield();
                if (disposed) return;
                if (fileName == null)
                {
                    var result = await Task.Run(() => MeshAudit.Check(data));
                    Finish(result, null);
                }
                else
                {
#if SMOKE
                    string target = Smoke.Target(fileName);
#else
                    string target = ChooseTarget(fileName);
#endif
                    if (target != null) await Task.Run(() => Write(target, data));
                    Finish(target != null, null);
                }
            }
            catch (InvalidDataException error) { Finish(null, error.Message); }
            catch (Exception) { Finish(null, "Desktop operation failed. Check free space, permissions and memory."); }
        }

        string ChooseTarget(string name)
        {
            string ext = Path.GetExtension(name).ToLowerInvariant();
            var dialog = new SaveFileDialog {
                FileName = name, DefaultExt = ext, AddExtension = true, OverwritePrompt = true,
                CheckPathExists = true, ValidateNames = true, DereferenceLinks = false,
                Filter = "Oyudent CAD (*" + ext + ")|*" + ext,
                Title = "Save from Oyudent CAD"
            };
            if (dialog.ShowDialog(owner) != true) return null;
            string path = Path.GetFullPath(dialog.FileName);
            if (!String.Equals(Path.GetExtension(path), ext, StringComparison.OrdinalIgnoreCase) ||
                path.IndexOf(':', 2) >= 0)
                throw new InvalidDataException("Save this export with the " + ext + " extension.");
            return path;
        }

        internal static void Write(string target, byte[] data)
        {
            // Write the full result next to the selected file, then commit it in
            // one filesystem operation. A failed export leaves an old case intact.
            string temp = Path.Combine(Path.GetDirectoryName(target),
                ".oyudent-" + Guid.NewGuid().ToString("N") + ".tmp");
            bool created = false;
            try
            {
                using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    created = true;
                    file.Write(data, 0, data.Length);
                    file.Flush(true);
                }
                if (File.Exists(target)) File.Replace(temp, target, null);
                else File.Move(temp, target);
                created = false;
            }
            finally { if (created) File.Delete(temp); }
        }

        void Release()
        {
            timeout.Stop();
            if (buffer != null) { buffer.Dispose(); buffer = null; }
        }
        void Clear() { Release(); fileName = null; sequence = length = 0; }
        void Finish(object result, string error)
        {
            int id = sequence;
            Clear();
            Reply(id, result, error);
        }
        public void Dispose()
        {
            disposed = true;
            web.WebMessageReceived -= Receive;
            Clear();
        }
    }
}
