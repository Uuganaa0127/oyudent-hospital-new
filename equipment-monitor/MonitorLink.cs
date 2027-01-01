// Read-only dashboard bridge. The monitor session URL never enters the host page.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

public static class MonitorLink
{
    const string Chairs = "https://chairs.oyudent.invalid/";
    const string Hospital = "http://127.0.0.1:8791/";
    const string Program = "Oyudent-Monitor.exe";
    const int MaxBytes = 65536;
    const int Deadline = 2000;
    static readonly Regex Ready = new Regex(
        @"\Ahttp://127\.0\.0\.1:([1-9][0-9]{0,4})/#([A-Za-z0-9_-]{43})\z",
        RegexOptions.CultureInvariant);

    static string FindProgram()
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        foreach (string directory in new[] { root, Path.Combine(root, "Equipment") })
        {
            string path = Path.Combine(directory, Program);
            if (File.Exists(path) &&
                (File.GetAttributes(directory) & FileAttributes.ReparsePoint) == 0 &&
                (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0)
                return path;
        }
        return null;
    }

    static bool Allowed(string origin, string source)
    {
        if (String.IsNullOrEmpty(source)) return false;
        if (origin == Chairs) return source == Chairs || source == Chairs + "index.html";
        return origin == Hospital &&
            (source == Hospital || source.StartsWith(Hospital + "?", StringComparison.Ordinal));
    }

    public static void Attach(CoreWebView2 core, string origin)
    {
        core.Settings.IsWebMessageEnabled = false;
        if (origin != Chairs && origin != Hospital) return;
        string executable;
        try { executable = FindProgram(); }
        catch (Exception) { return; }
        if (executable == null) return;

        // WebView callbacks and continuations run on the owning UI thread.
        bool pending = false;
        var opened = new Stopwatch();
        core.Settings.IsWebMessageEnabled = true;
        core.WebMessageReceived += async (sender, args) =>
        {
            string source, command;
            try
            {
                source = args.Source;
                if (!Allowed(origin, source) || core.Source != source) return;
                command = args.TryGetWebMessageAsString();
            }
            catch (Exception) { return; } // A non-string message or disposed WebView.

            if (command == "equipment:open")
            {
                if (opened.IsRunning && opened.ElapsedMilliseconds < 1000) return;
                opened.Restart();
                try
                {
                    if (FindProgram() != executable) throw new FileNotFoundException();
                    var start = new ProcessStartInfo(executable) {
                        WorkingDirectory = Path.GetDirectoryName(executable), UseShellExecute = false
                    };
                    using (var process = Process.Start(start))
                        if (process == null) throw new InvalidOperationException();
                }
                catch (Exception) { Post(core, source, Summary("error")); }
                return;
            }
            if (command != "equipment:status" || pending) return;
            pending = true;
            string summary;
            try { summary = await Task.Run((Func<string>)ReadStatus); }
            catch (Exception) { summary = Summary("error"); }
            finally { pending = false; }
            Post(core, source, summary);
        };
    }

    static void Post(CoreWebView2 core, string source, string json)
    {
        try
        {
            if (core.Source == source) core.PostWebMessageAsJson(json);
        }
        catch (Exception) { } // The original document may have closed during the read.
    }

    static string ReadStatus()
    {
        string local = Environment.GetEnvironmentVariable("LOCALAPPDATA") ??
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (String.IsNullOrEmpty(local) || !Path.IsPathRooted(local)) return Summary("closed");
        string path = Path.Combine(local, "Oyudent", "EquipmentPilot", "ready.txt");
        if (!File.Exists(path)) return Summary("closed");
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) return Summary("error");
        Match ready;
        try
        {
            using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete))
            {
                if (file.Length > 128) return Summary("error");
                using (var reader = new StreamReader(file, Encoding.ASCII, false))
                    ready = Ready.Match(reader.ReadToEnd());
            }
        }
        catch (IOException) { return Summary("closed"); }
        if (!ready.Success || Int32.Parse(ready.Groups[1].Value, CultureInfo.InvariantCulture) > 65535)
            return Summary("error");

        // Construct the endpoint locally. Do not follow redirects, proxy credentials,
        // forward a token in the query, or consult an address supplied by JavaScript.
        var request = (HttpWebRequest)WebRequest.Create(
            "http://127.0.0.1:" + ready.Groups[1].Value + "/api/state");
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.KeepAlive = false;
        request.Method = "GET";
        request.Timeout = request.ReadWriteTimeout = Deadline;
        request.Headers[HttpRequestHeader.Authorization] = "Bearer " + ready.Groups[2].Value;
        try
        {
            using (var deadline = new CancellationTokenSource(Deadline))
            using (deadline.Token.Register(request.Abort))
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                if (response.StatusCode != HttpStatusCode.OK || response.ContentLength < 1 ||
                    response.ContentLength > MaxBytes || !String.Equals(response.ContentType.Split(';')[0],
                    "application/json", StringComparison.OrdinalIgnoreCase)) return Summary("error");
                using (var reader = new BinaryReader(response.GetResponseStream()))
                {
                    byte[] bytes = reader.ReadBytes((int)response.ContentLength);
                    if (bytes.Length != response.ContentLength) return Summary("closed");
                    return Project(Encoding.UTF8.GetString(bytes));
                }
            }
        }
        catch (WebException error)
        {
            if (error.Response != null) error.Response.Dispose();
            return Summary(error.Status == WebExceptionStatus.ProtocolError ? "error" : "closed");
        }
        catch (IOException) { return Summary("closed"); }
    }

    static readonly string[] Devices = { "mill", "printer", "furnace" };
    static readonly string[] Priority = { "idle", "complete", "paused", "running", "offline", "fault" };

    static bool ReadDevice(object entry, string expectedId, out string status, out double progress, out string mode)
    {
        status = mode = null;
        progress = 0;
        var data = entry as IDictionary<string, object>;
        object value, machine, pct;
        if (data == null || (expectedId != null &&
            (!data.TryGetValue("id", out value) || value as string != expectedId))) return false;
        if (!data.TryGetValue("status", out value) || !data.TryGetValue("machine", out machine) ||
            !data.TryGetValue("progress", out pct)) return false;
        status = value as string;
        if (Array.IndexOf(Priority, status) < 0) return false;
        var settings = machine as IDictionary<string, object>;
        if (settings == null || !settings.TryGetValue("mode", out value)) return false;
        mode = value as string;
        if (mode != "simulation" && mode != "file") return false;
        if (expectedId != null && settings.TryGetValue("type", out value) && value as string != expectedId)
            return false;
        if (!(pct is int || pct is decimal || pct is double || pct is long)) return false;
        progress = Convert.ToDouble(pct, CultureInfo.InvariantCulture);
        return progress >= 0 && progress <= 100;
    }

    static string Project(string body)
    {
        var parser = new JavaScriptSerializer { MaxJsonLength = MaxBytes, RecursionLimit = 12 };
        IDictionary<string, object> data;
        try { data = parser.DeserializeObject(body) as IDictionary<string, object>; }
        catch (ArgumentException) { return Summary("error"); }
        catch (InvalidOperationException) { return Summary("error"); }
        if (data == null) return Summary("error");

        object value;
        string status, mode;
        double progress;
        // Only a missing devices key denotes the legacy single-machine format.
        if (!data.TryGetValue("devices", out value))
            return ReadDevice(data, null, out status, out progress, out mode)
                ? Summary(status, progress, mode) : Summary("error");

        var entries = value as object[];
        if (entries == null || entries.Length != Devices.Length) return Summary("error");
        int best = -1, runningCount = 0, faultCount = 0, offlineCount = 0;
        string device = null;
        status = mode = null;
        progress = 0;
        for (int i = 0; i < entries.Length; i++)
        {
            string current, source;
            double pct;
            if (!ReadDevice(entries[i], Devices[i], out current, out pct, out source))
                return Summary("error");
            if (current == "running") runningCount++;
            if (current == "fault") faultCount++;
            if (current == "offline") offlineCount++;
            int rank = Array.IndexOf(Priority, current);
            if (rank > best || (rank == best && current == "running" && pct > progress))
            {
                best = rank;
                device = Devices[i];
                status = current;
                mode = source;
                progress = pct;
            }
        }
        // Keep machine paths, labels, run IDs, logs and phone pairing data out of the page.
        return parser.Serialize(new { kind = "equipment", status, progress, mode, device,
            runningCount, faultCount, offlineCount });
    }

    static string Summary(string status, double progress = 0, string mode = "")
    {
        return new JavaScriptSerializer().Serialize(new { kind = "equipment", status, progress, mode });
    }
}
