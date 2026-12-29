// Host-only opt-in helper. Uses Windows CNG ephemeral keys and never installs
// or trusts a certificate. Compile with the .NET Framework 4.8 csc.exe.
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Principal;
using System.Text;

internal static class HostCertificate
{
    private static bool PrivateAddress(string input, out IPAddress ip)
    {
        if (!IPAddress.TryParse(input, out ip) ||
            ip.AddressFamily != AddressFamily.InterNetwork || ip.ToString() != input)
            return false;
        byte[] b = ip.GetAddressBytes();
        return b[0] == 127 || b[0] == 10 ||
               (b[0] == 172 && b[1] >= 16 && b[1] <= 31) ||
               (b[0] == 192 && b[1] == 168);
    }

    private static void WritePem(string file, string label, byte[] bytes)
    {
        using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        using (var writer = new StreamWriter(stream, Encoding.ASCII))
        {
            writer.WriteLine("-----BEGIN " + label + "-----");
            // 48 bytes produce a 64-character PEM line.
            for (int i = 0; i < bytes.Length; i += 48)
                writer.WriteLine(Convert.ToBase64String(bytes, i, Math.Min(48, bytes.Length - i)));
            writer.WriteLine("-----END " + label + "-----");
        }
    }

    private static void Issue(IPAddress ip, string staging)
    {
        var options = new CngKeyCreationParameters {
            Provider = CngProvider.MicrosoftSoftwareKeyStorageProvider,
            ExportPolicy = CngExportPolicies.AllowExport | CngExportPolicies.AllowPlaintextExport,
            KeyUsage = CngKeyUsages.Signing
        };
        using (var key = CngKey.Create(CngAlgorithm.ECDsaP256, null, options))
        using (var signing = new ECDsaCng(key))
        {
            var request = new CertificateRequest(
                new X500DistinguishedName("CN=" + ip), signing, HashAlgorithmName.SHA256);
            var names = new SubjectAlternativeNameBuilder();
            names.AddIpAddress(ip);
            request.CertificateExtensions.Add(names.Build());
            request.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            request.CertificateExtensions.Add(new X509KeyUsageExtension(
                X509KeyUsageFlags.DigitalSignature, true));
            request.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
                new OidCollection { new Oid("1.3.6.1.5.5.7.3.1") }, false));
            var now = DateTimeOffset.UtcNow;
            using (var cert = request.CreateSelfSigned(now.AddMinutes(-5), now.AddDays(365)))
            {
                WritePem(Path.Combine(staging, "cert.pem"), "CERTIFICATE", cert.RawData);
                byte[] raw = key.Export(CngKeyBlobFormat.Pkcs8PrivateBlob);
                try { WritePem(Path.Combine(staging, "key.pem"), "PRIVATE KEY", raw); }
                finally { Array.Clear(raw, 0, raw.Length); }
            }
        }
    }

    private static void CreatePair(IPAddress ip, string folder)
    {
        if (String.IsNullOrWhiteSpace(folder) || folder.StartsWith(@"\\"))
            throw new ArgumentException("Choose a new folder on a local drive.");
        string target = Path.GetFullPath(folder).TrimEnd('\\', '/');
        DirectoryInfo parent = Directory.GetParent(target);
        if (parent == null || Directory.Exists(target) || File.Exists(target))
            throw new IOException("Choose a new folder. Existing paths are never replaced.");
        if (new DriveInfo(Path.GetPathRoot(target)).DriveType != DriveType.Fixed)
            throw new IOException("Use a fixed local drive on the host.");
        parent.Create();
        string staging = Path.Combine(parent.FullName, ".host-tls-" + Guid.NewGuid().ToString("N"));
        var security = new DirectorySecurity();
        security.SetAccessRuleProtection(true, false);
        using (var identity = WindowsIdentity.GetCurrent())
            security.AddAccessRule(new FileSystemAccessRule(identity.User, FileSystemRights.FullControl,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Allow));
        Directory.CreateDirectory(staging, security);
        try
        {
            Issue(ip, staging);
            // Same-parent rename publishes both complete files or fails if another
            // process created the destination in the meantime.
            Directory.Move(staging, target);
        }
        catch
        {
            File.Delete(Path.Combine(staging, "key.pem"));
            File.Delete(Path.Combine(staging, "cert.pem"));
            Directory.Delete(staging);
            throw;
        }
    }

    private static int Main(string[] args)
    {
        IPAddress ip;
        if (args.Length != 2 || !PrivateAddress(args[0], out ip))
        {
            Console.Error.WriteLine("Usage: HostCertificate.exe <private or loopback IPv4> <new local folder>");
            return 2;
        }
        try
        {
            CreatePair(ip, args[1]);
            Console.WriteLine("Created cert.pem and key.pem for {0}. Keep key.pem on this host only.", ip);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine("Could not create the host certificate: " + error.Message);
            return 1;
        }
    }
}
