# Build a clean portable archive. Never include the booking or monitor data folders.
[CmdletBinding()]
param(
    [string]$Libraries = "$PSScriptRoot\..\oyudent_clinic\build\super-app\Oyudent-Hospital-1.0.1"
)
$ErrorActionPreference = 'Stop'
$folder = Join-Path $PSScriptRoot 'build-phase2'
$output = Join-Path $folder 'Windows-x64'
$package = Join-Path $folder 'Oyudent-Clinic-Desk-Windows-x64.zip'
if (Test-Path -LiteralPath $output) {
    throw 'The output folder already exists. Build the package in a fresh checkout or move your existing Windows-x64 folder first.'
}
& "$PSScriptRoot\build.ps1" -OutputDir $output -Libraries $Libraries
Add-Type -AssemblyName System.IO.Compression.FileSystem
$expected = @(
    'Oyudent-Chairs.exe', 'app/index.html','app/desk.js','app/secretary.js','app/scene.js',
    'Equipment/Oyudent-Monitor.exe','Equipment/runtime/python.exe','Equipment/monitor/monitor.py',
    'Equipment/monitor/telegram_alerts.py','Equipment/monitor/dashboard.html','Equipment/monitor/phone.js',
    'README.md','machine-example.json'
)
# No profile exists yet and the two build scripts copy allowlisted files only.
[IO.Compression.ZipFile]::CreateFromDirectory($output, $package)
$archive = [IO.Compression.ZipFile]::OpenRead($package)
try {
    $names = $archive.Entries.FullName.Replace('\','/')
    if ($names -match '(?i)profile|ready\.(txt|tmp)|\.sqlite|\.db$|\.log$|local-preview|\.dpapi|\.pyc|__pycache__|preview-data') {
        throw 'Unexpected application data in the package.'
    }
    foreach ($file in $expected) {
        if ($file -notin $names) { throw "Required file missing from the archive: $file" }
    }
    Write-Output "Checked $($names.Count) packaged files."
} finally {
    $archive.Dispose()
}
Get-Item -LiteralPath $package | Select-Object FullName,Length
