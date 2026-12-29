# Windows desktop build

Use a 64-bit Windows workstation with .NET Framework 4.8, Windows PowerShell
5.1, Node.js and the Microsoft Edge WebView2 Evergreen Runtime. The installed
studio needs .NET Framework and the WebView2 Runtime. It does not use Node.js,
a local HTTP server, a browser shortcut or an external document.

## Build and test

Run from the repository root. Close any earlier copy running directly from
the build stage first. The default source is the publisher's UTF-8 CAD bundle
at C:\workspace\cad-desktop-win\payload\studio.dat. The build embeds that
resource, the native bridge and the application icon in the executable.

    powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File dental-cad\windows\build.ps1 -Smoke

To test current source independently of the publisher, use the following
command. It needs the pinned teaching assets referenced in cad-build.cjs.
It writes a separate scratch bundle and test MSI.

    powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File dental-cad\windows\build.ps1 -Bundle -Smoke -OutputPath C:\workspace\cad-desktop-win\testing.msi

The SDK input defaults to C:\workspace\Oyudent-Ortho-060\stage. Override it
with -Sdk pointing to a directory holding the .NET Framework Core and WPF
assemblies plus the x64 WebView2Loader.dll from Microsoft.Web.WebView2
1.0.3967.48. The build checks all three hashes. -Payload and -Work select
a different bundle and temporary build tree. Use a fresh -OutputPath for
a new published artifact.

The release default is
C:\workspace\oyudent-cad-release\Oyudent-CAD-0.4.0-Windows-x64.msi.
To recheck the existing installer against the last compiled staging files
without installing it, run the command below. Pass matching -Stage and
-OutputPath values for nondefault builds.

    powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File dental-cad\windows\package.ps1 -VerifyOnly

## What the tests cover

The build reads both embedded resources back and compares their SHA-256
digests. The optional smoke executable runs the real CAD bundle with a
separate WebView2 test profile in the staging directory. It uses practice
geometry and test save destinations. It checks rendering, a blob worker,
IndexedDB, native mesh verification, export restrictions, save and cancel,
Auto design proposals, wall preview, report output, apply, undo, local
learning, cast mode and unsaved-close handling. It does not interact with a
user's files or open a Save As window. The test binary and profile are
excluded from the MSI.

Packaging verifies per-user installer metadata and the Start menu shortcut,
opens the embedded cabinet and compares each of the four payload files
against its build input. The process does not run installation, repair or
uninstallation. Code signing requires a publisher certificate and is separate
from this build.

## Runtime

The Start menu entry launches Oyudent CAD under the user's local Programs
directory. The WebView2 profile is separate under
%LOCALAPPDATA%\Oyudent\CAD\Workspace. This profile stores local learning and
library state independently of the installation directory.

The host returns one embedded document at a private origin. It blocks other
network resources, pop-ups, frame navigation and external launches. The
native bridge accepts messages only from the main document. Exports require
a native Save As destination. The CPU verifier re-reads binary STL records
and checks exact vertex coordinates, opposite edge pairs, connectivity,
triangle orientation and positive volume. Its output complements the CAD
kernel's geometric checks. These are engineering tests for a research
application and provide no clinical or fabrication validation.
