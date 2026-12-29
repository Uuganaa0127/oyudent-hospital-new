# Chair PCs on a private test network

Use fictional records and synthetic scans only. The preview stores the database and attachments unencrypted on one Windows PC. HTTPS protects the connection to that PC. Doctors can read shared clinical charts across branches, even though their schedules are personal.

## On the clinic PC

1. Use the current Flutter web build. From `oyudent_clinic`, build with `flutter build web --no-web-resources-cdn --no-web-content-hash` if needed.
2. Run **Start Hospital.cmd**. In **Hospital**, use shared sign-in to create the first administrator locally. Invite each doctor and have them approve their invitation. While signed in to the shared workspace, open the test patient's **Digital dental twin** and attach one DICOM series or ZIP to a named case. Each file can be up to 128 MiB and the case up to 256 MiB. Local demo data and scanner folders stay on their own PC.
3. Have IT provide a private IPv4 address, a matching internal DNS name and a TLS certificate trusted by every chair browser. Keep the PEM certificate chain and private key outside the web build, with key access restricted to the server account. Allow inbound TCP 8843 only from the designated chair PCs. Keep the service off the public internet.
4. In PowerShell from `oyudent_clinic`, run the following with your actual address, hostname and PEM paths. Use the same Windows account that created the workspace.

```powershell
& ..\tooth-ai\runtime\python.exe -B server\chairs.py `
  --bind 192.168.10.20 --host clinic.example.test `
  --cert C:\OyudentTLS\chain.pem --key C:\OyudentTLS\key.pem
```

If the bundled runtime is absent, use `python` with Python 3.10 or newer. The default database is `%LOCALAPPDATA%\Oyudent\HospitalPreview\test.sqlite`. For a custom workspace pass `--database` with the same local path used by the preview. The chair service refuses first-time setup. Keep its console open and press Ctrl+C to stop it. The loopback preview and its optional anatomy inference endpoints stay local.

## At each chair

Open the printed HTTPS link, for example [https://clinic.example.test:8843/?chair=1](https://clinic.example.test:8843/?chair=1), in the chair browser. Resolve any certificate warnings with IT before signing in. Each doctor signs in with their own approved account. Open the visit and confirm the chart number and case. The chart checks for newly attached files each time you select **CBCT**, **Photos** or **Camera**.

Choose **Camera only** or select a CBCT case for an illustrated jaw view. When no scan is attached, the camera view opens directly. Select **Enable camera** to start. Set the patient photo magnification with the mouse wheel, then drag to pan. Close the viewer and sign out before leaving the chair.

For a quick check, open the same synthetic case from two signed-in PCs and verify the saved series appears on both. Reception accounts should have no access to the attachments.
