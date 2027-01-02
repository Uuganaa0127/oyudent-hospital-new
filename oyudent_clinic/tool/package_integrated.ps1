param(
  [string]$Root = "$PSScriptRoot\..\build\integrated-101",
  [string]$Libraries = 'C:\workspace\Oyudent-Ortho-060\stage',
  [string]$Runtime = "$PSScriptRoot\..\..\tooth-ai\runtime",
  [switch]$WithEquipment,
  [switch]$StageOnly
)
$ErrorActionPreference = 'Stop'
$clinic = (Resolve-Path "$PSScriptRoot\..").Path
$stage = [IO.Path]::GetFullPath($Root)
$dest = Join-Path $stage 'Oyudent-Hospital-1.0.1'
$package = Join-Path $stage 'Oyudent-Hospital-1.0.1-Windows-x64.zip'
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
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/out:$dest\Oyudent-Hospital.exe" "/win32icon:$clinic\windows\runner\resources\app_icon.ico" $references "$PSScriptRoot\IntegratedHospital.cs"
if ($LASTEXITCODE) { throw 'Integrated launcher build failed.' }
& "$fx\csc.exe" /nologo /target:exe /platform:x64 /optimize+ "/out:$dest\runtime\HostCertificate.exe" "$PSScriptRoot\HostCertificate.cs"
if ($LASTEXITCODE) { throw 'Certificate helper build failed.' }
Copy-Item -LiteralPath "$PSScriptRoot\workstation.html" -Destination $dest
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
Copy-Item -Path "$clinic\web\hub\*.js","$clinic\web\hub\*.css" -Destination "$dest\web\hub"
Copy-Item -LiteralPath "$clinic\assets\studios\splint.html" -Destination "$dest\web\assets\assets\studios\splint.html"
Copy-Item -LiteralPath "$clinic\web\jaw\precision.js" -Destination "$dest\web\jaw\precision.js"
Copy-Item -Path "$Runtime\*.pyd","$Runtime\*.dll","$Runtime\python.exe","$Runtime\python312.zip","$Runtime\LICENSE.txt" -Destination "$dest\runtime"
Set-Content -Encoding ASCII -Path "$dest\runtime\python312._pth" -Value @('python312.zip','.')
foreach ($name in 'equipment.py','service_alerts.py','care.py','supply.py','finance.py','hr.py','shift_handover.py','floorplans.py','ebarimt.py','tour.py','desktop.py','hospital.py','doctor_requests.py','passports.py','certificate.py','stations.py','chairs.py','desktop_app.py','preview.py','phone.py','phone.html','coordination.py','workforce.py') {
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
foreach ($file in 'Start-Dentist-Test.cmd','web\hub\desk-shift.js','web\hub\desk-shift.css','Start-Operations-Test.cmd','web\hub\handover.js','web\hub\handover.css','Start-Desk-Test.cmd','web\hub\frontdesk.css','web\hub\frontdesk.js','web\hub\reporting.css','web\hub\reporting.js','Start-3D-Test.cmd','server\floorplans.py','web\hub\floors.js','web\hub\floors.css','web\hub\layout-editor.js','web\hub\layout-editor.css','web\hub\intake.js','web\hub\intake.css') {
    if (!(Test-Path -LiteralPath "$dest\$file" -PathType Leaf)){throw "Missing $file"}
}
if ($StageOnly) {Write-Output $dest;return}
if ((Get-Content -Raw -LiteralPath "$dest\web\version.json"|ConvertFrom-Json).version -ne '1.0.1') {throw 'Rebuild Flutter.'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($dest,$package,[IO.Compression.CompressionLevel]::Optimal,$true)
Get-Item $package | Select-Object FullName, Length
Get-FileHash -Algorithm SHA256 -LiteralPath $package | Format-List Hash
