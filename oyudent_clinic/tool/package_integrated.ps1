param(
  [string]$Root,
  [string]$Libraries = 'C:\workspace\Oyudent-Ortho-060\stage',
  [string]$Runtime = "$PSScriptRoot\..\..\tooth-ai\runtime",
  [switch]$WithEquipment,
  [switch]$StageOnly
)
$ErrorActionPreference = 'Stop'
$clinic = (Resolve-Path "$PSScriptRoot\..").Path
$versionJson = & node "$PSScriptRoot\version.cjs"
if ($LASTEXITCODE) { throw 'Could not read the Hospital release from pubspec.yaml.' }
$release = ConvertFrom-Json -InputObject ($versionJson -join ' ')
$version = [string]$release.version
$build = [string]$release.build_number
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$' -or $build -notmatch '^[0-9]+$') {
    throw 'Expected a three-part version and a numeric build number.'
}
$fileVersion = "$version.$build"
foreach ($part in $fileVersion.Split('.')) {
    if ([int]$part -gt 65534 -or [string][int]$part -cne $part) {
        throw "Invalid Windows version component in $fileVersion. Use integers from 0 to 65534."
    }
}
$label = "$version (build $build)"
if (!$Root) { $Root = Join-Path $clinic "build\integrated-$version-$build" }
$stage = [IO.Path]::GetFullPath($Root)
$dest = Join-Path $stage "Oyudent-Hospital-$version"
$package = Join-Path $stage "Oyudent-Hospital-$version-Windows-x64.zip"
if ((Test-Path $dest) -or (Test-Path $package)) { throw 'Choose a fresh output directory.' }
New-Item -ItemType Directory -Path "$dest\runtime","$dest\server","$dest\docs" | Out-Null
$fx = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll') {
    Copy-Item -LiteralPath (Join-Path $Libraries $dll) -Destination $dest
}
$references = @('System.Xaml.dll',"$fx\WPF\WindowsBase.dll","$fx\WPF\PresentationCore.dll","$fx\WPF\PresentationFramework.dll",
  "$dest\Microsoft.Web.WebView2.Core.dll","$dest\Microsoft.Web.WebView2.Wpf.dll") | ForEach-Object { "/reference:$_" }
# Hospital services share the authenticated Hospital API.
# -WithEquipment remains accepted for older local build commands.
$labSource = Join-Path $clinic '..\equipment-monitor'
$labAssets = Join-Path $dest 'server\equipment-assets'
[IO.Directory]::CreateDirectory($labAssets) | Out-Null
foreach ($name in 'monitor.py','telegram_alerts.py') {
    Copy-Item -LiteralPath "$labSource\$name" -Destination "$dest\server"
}
foreach ($name in 'phone.html','phone.js','monitor.css','brand.svg','Inter-400.ttf','Inter-500.ttf','Inter-600.ttf','Inter-700.ttf','Inter-OFL.txt') {
    Copy-Item -LiteralPath "$labSource\$name" -Destination $labAssets
}
Copy-Item -LiteralPath "$PSScriptRoot\passport_demo.py" -Destination "$dest\server"
Copy-Item -LiteralPath "$labSource\machine-example.json" -Destination "$dest\docs"
$exe = Join-Path $dest 'Oyudent-Hospital.exe'
$assemblyInfo = [IO.Path]::GetTempFileName()
try {
    [IO.File]::WriteAllText($assemblyInfo, @"
using System.Reflection;
[assembly: AssemblyTitle("Oyudent Hospital")]
[assembly: AssemblyProduct("Oyudent Hospital")]
[assembly: AssemblyVersion("$fileVersion")]
[assembly: AssemblyFileVersion("$fileVersion")]
[assembly: AssemblyInformationalVersion("$version+$build")]
"@)
    & "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/out:$exe" "/win32icon:$clinic\windows\runner\resources\app_icon.ico" $references "$PSScriptRoot\IntegratedHospital.cs" $assemblyInfo
    if ($LASTEXITCODE) { throw 'Integrated launcher build failed.' }
} finally {
    Remove-Item -LiteralPath $assemblyInfo
}
$winInfo = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
if ($winInfo.FileVersion -ne $fileVersion -or $winInfo.ProductVersion -ne "$version+$build" -or
    [Reflection.AssemblyName]::GetAssemblyName($exe).Version.ToString() -ne $fileVersion) {
    throw "The executable version does not match $label."
}
& "$fx\csc.exe" /nologo /target:exe /platform:x64 /optimize+ "/out:$dest\runtime\HostCertificate.exe" "$PSScriptRoot\HostCertificate.cs"
if ($LASTEXITCODE) { throw 'Certificate helper build failed.' }
$welcome = [IO.File]::ReadAllText("$PSScriptRoot\workstation.html")
if (!$welcome.Contains('<!--HOSPITAL_RELEASE-->')) { throw 'Missing workstation version placeholder.' }
[IO.File]::WriteAllText("$dest\workstation.html", $welcome.Replace('<!--HOSPITAL_RELEASE-->', $label))
Copy-Item -LiteralPath "$PSScriptRoot\Start-Phone-Test.cmd" -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\Start-Finance-Test.cmd" -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\Start-3D-Test.cmd" -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\Start-Desk-Test.cmd" -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\Start-Operations-Test.cmd" -Destination $dest
Copy-Item -LiteralPath "$PSScriptRoot\Start-Dentist-Test.cmd" -Destination $dest
$webRoot = Join-Path $clinic 'build\web'
foreach ($webAsset in Get-ChildItem -LiteralPath $webRoot -Recurse -File -Force) {
    if ($webAsset.Name -in 'paired-data.js','paired-data.pending') { continue }
    $relative = $webAsset.FullName.Substring($webRoot.Length+1)
    $target = Join-Path "$dest\web" $relative
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    Copy-Item -LiteralPath $webAsset.FullName -Destination $target
}
if (Test-Path -LiteralPath "$dest\web\jaw\paired-data.js") {throw 'Unexpected local case in web build.'}
# The clinic shell is refreshed from source even when the Flutter web cache predates it.
[IO.File]::WriteAllText("$dest\web\version.json", (ConvertTo-Json -InputObject $release -Compress))
if (!(Test-Path -LiteralPath "$clinic\web\hub\version.js" -PathType Leaf)) { throw 'Missing web/hub/version.js in source.' }
Copy-Item -Path "$clinic\web\hub\*.js","$clinic\web\hub\*.css" -Destination "$dest\web\hub"
Copy-Item -LiteralPath "$clinic\assets\studios\splint.html" -Destination "$dest\web\assets\assets\studios\splint.html"
Copy-Item -LiteralPath "$clinic\web\jaw\precision.js" -Destination "$dest\web\jaw\precision.js"
Copy-Item -Path "$Runtime\*.pyd","$Runtime\*.dll","$Runtime\python.exe","$Runtime\python312.zip","$Runtime\LICENSE.txt" -Destination "$dest\runtime"
Set-Content -Encoding ASCII -Path "$dest\runtime\python312._pth" -Value @('python312.zip','.')
foreach ($name in 'equipment.py','service_alerts.py','care.py','supply.py','finance.py','hr.py','shift_handover.py','desk_flow.py','desk_payments.py','desk_public.py','desk_public.html','floorplans.py','ebarimt.py','tour.py','desktop.py','hospital.py','doctor_requests.py','passports.py','certificate.py','stations.py','chairs.py','desktop_app.py','desktop_update.py','update_windows.py','preview.py','phone.py','phone.html','coordination.py','workforce.py') {
    if ($StageOnly -and !(Test-Path "$clinic\server\$name")) {continue}
    Copy-Item -LiteralPath "$clinic\server\$name" -Destination "$dest\server"
}
Copy-Item -LiteralPath "$clinic\QUICKSTART.md" -Destination "$dest\START-HERE.md"
foreach ($file in 'HOSPITAL-1.md','RIM-ALIGNMENT.md','PRECISION.md','OPERATIONS.md','AUTO-SPLINT.md','TAILAN.md','STAFFING.md','SMILE.md','HANDCUE.md','PROJECT-CHATS.md','project-chats','COORDINATION.md','WORKFORCE.md','EXCHANGE.md','MAC-INTEGRATED.md') {
    Copy-Item -Recurse -LiteralPath "$clinic\$file" -Destination "$dest\docs"
}
Copy-Item -LiteralPath "$clinic\..\dental-cad\README.md" -Destination "$dest\docs\CAD.md"
Copy-Item -LiteralPath "$Libraries\README.md" -Destination "$dest\docs\ORTHO.md"
$check = Start-Process -FilePath "$dest\Oyudent-Hospital.exe" -ArgumentList '--check' -Wait -PassThru -WindowStyle Hidden
if ($check.ExitCode) {throw 'Local API self-test failed.'}
foreach ($file in 'web\hub\clinic.png','web\hub\chairs.js','web\hub\chairs.css','web\hub\scene.js','web\hub\renderer.js','web\hub\equipment.js','web\hub\equipment.css','web\hub\care.js','web\hub\care.css','web\hub\supply.js','web\hub\supply.css','server\care.py','server\supply.py','server\service_alerts.py','web\hub\hospital.css','web\hub\lab-qr.js','server\equipment.py','server\tour.py','web\hub\app.js','web\hub\passports.js','web\hub\passports.css','web\hub\directory.js','web\hub\directory.css','web\hub\launcher.js','web\hub\launcher.css','web\hub\studies.js','web\hub\style.css','web\jaw\precision.html','web\jaw\rim.html','web\main.dart.js','web\jaw\index.html','web\assets\assets\studios\ortho.html','web\assets\assets\studios\splint.html','web\assets\lib\smile\smile_camera.html','web\assets\project-chats\01-Hospital-home.md') {
    if (!(Test-Path -LiteralPath "$dest\$file" -PathType Leaf)){throw "Missing $file"}
}
if (Get-ChildItem $dest -Recurse -File -Include '*.sqlite*','*.db','*.dcm','*.log','*.safetensors','*.pdb','*.pem','*.oyuhospital','*.pyc','*.key','*.dpapi') { throw 'Check unintended files before distributing' }
foreach ($mesh in Get-ChildItem $dest -Recurse -File -Filter '*.stl') {
    if ($mesh.DirectoryName -ne "$dest\web\jaw\examples" -or $mesh.Name -notin 'upper.stl','lower.stl','lower-before.stl') {throw 'Unexpected 3D model.'}
}
foreach ($file in 'Start-Dentist-Test.cmd','web\hub\desk-shift.js','web\hub\desk-shift.css','web\hub\reception.js','web\hub\reception.css','web\hub\desk-flow.js','web\hub\desk-flow.css','web\hub\desk-payments.js','web\hub\desk-payments.css','web\hub\desk-public.js','web\hub\desk-public.css','Start-Operations-Test.cmd','web\hub\handover.js','web\hub\handover.css','Start-Desk-Test.cmd','web\hub\frontdesk.css','web\hub\frontdesk.js','web\hub\reporting.css','web\hub\reporting.js','Start-3D-Test.cmd','server\floorplans.py','web\hub\floors.js','web\hub\floors.css','web\hub\layout-editor.js','web\hub\layout-editor.css','web\hub\intake.js','web\hub\intake.css') {
    if (!(Test-Path -LiteralPath "$dest\$file" -PathType Leaf)){throw "Missing $file"}
}
foreach ($file in 'web\hub\version.js','server\desktop_update.py','server\update_windows.py','server\desk_flow.py','server\desk_payments.py','server\desk_public.py','server\desk_public.html') {
    if (!(Test-Path -LiteralPath "$dest\$file" -PathType Leaf)) {throw "Missing $file"}
}
$webVersion = Get-Content -Raw -LiteralPath "$dest\web\version.json" | ConvertFrom-Json
if ($webVersion.version -ne $version -or $webVersion.build_number -ne $build) { throw 'Mismatched web release metadata.' }
if ($StageOnly) {Write-Output $dest;return}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($dest,$package,[IO.Compression.CompressionLevel]::Optimal,$true)
Get-Item $package | Select-Object FullName, Length
Get-FileHash -Algorithm SHA256 -LiteralPath $package | Format-List Hash
