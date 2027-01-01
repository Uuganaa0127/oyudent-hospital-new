param(
  [string]$Root = "$PSScriptRoot\..\build\portable-020",
  [string]$Libraries = 'C:\workspace\Oyudent-Ortho-060\stage',
  [string]$Runtime = "$PSScriptRoot\..\..\tooth-ai\runtime",
  [string]$Crt = 'C:\Program Files\Microsoft Visual Studio\18\Community\VC\Redist\MSVC\14.52.37025\x64\Microsoft.VC145.CRT'
)
$ErrorActionPreference = 'Stop'
$clinic = (Resolve-Path "$PSScriptRoot\..").Path
$stage = [IO.Path]::GetFullPath($Root)
$dest=Join-Path $stage 'Oyudent-Hospital-0.2.0'
$package=Join-Path $stage 'Oyudent-Hospital-0.2.0-Windows-x64.zip'
if ((Test-Path $dest) -or (Test-Path $package)) { throw 'Choose a fresh output directory.' }
New-Item -ItemType Directory -Path "$dest\runtime","$dest\server","$dest\docs" | Out-Null
Copy-Item -Recurse -LiteralPath "$clinic\build\windows\x64\runner\Release" -Destination "$dest\app"
& "$PSScriptRoot\build_studio_host.ps1" -Target "$dest\app\studios" -Libraries $Libraries
Copy-Item -Path "$Crt\*.dll" -Destination "$dest\app"
Copy-Item -Path "$Runtime\*.pyd","$Runtime\*.dll","$Runtime\python.exe","$Runtime\python312.zip","$Runtime\LICENSE.txt" -Destination "$dest\runtime"
Set-Content -Encoding ASCII -Path "$dest\runtime\python312._pth" -Value @('python312.zip','.')
foreach ($name in 'desktop.py','hospital.py','doctor_requests.py','passports.py','coordination.py','workforce.py') {
    Copy-Item -LiteralPath "$clinic\server\$name" -Destination "$dest\server"
}
Copy-Item -LiteralPath "$clinic\QUICKSTART.md" -Destination "$dest\START-HERE.md"
foreach ($file in 'TAILAN.md','STAFFING.md','SMILE.md','HANDCUE.md','PROJECT-CHATS.md','project-chats') {
    Copy-Item -Recurse -LiteralPath "$clinic\$file" -Destination "$dest\docs"
}
Copy-Item -LiteralPath "$clinic\..\dental-cad\README.md" -Destination "$dest\docs\CAD.md"
Copy-Item -LiteralPath "$Libraries\README.md" -Destination "$dest\docs\ORTHO.md"
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /reference:System.Windows.Forms.dll "/win32icon:$clinic\windows\runner\resources\app_icon.ico" "/out:$dest\Oyudent-Hospital.exe" "$PSScriptRoot\HospitalLauncher.cs"
if ($LASTEXITCODE) {throw 'Launcher build failed.'}
$check = Start-Process -FilePath "$dest\Oyudent-Hospital.exe" -ArgumentList '--check' -Wait -PassThru -WindowStyle Hidden
if ($check.ExitCode) {throw 'Local API self-test failed.'}
foreach ($file in 'app\oyudent_clinic.exe','app\studios\StudioHost.exe','app\oyudent_scan.dll','app\data\flutter_assets\assets\studios\ortho.html','app\data\flutter_assets\assets\studios\splint.html','app\data\flutter_assets\lib\smile\smile_camera.html','app\data\flutter_assets\project-chats\01-Hospital-home.md') {
    if (!(Test-Path -LiteralPath "$dest\$file" -PathType Leaf)){throw "Missing $file"}
}
if (Get-ChildItem $dest -Recurse -File -Include '*.sqlite*','*.db','*.dcm','*.log','*.safetensors','*.pdb','*.stl') { throw 'Check unintended files before distributing' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($dest,$package,[IO.Compression.CompressionLevel]::Optimal,$true)
Get-Item $package | Select-Object FullName, Length
Get-FileHash -Algorithm SHA256 -LiteralPath $package | Format-List Hash
