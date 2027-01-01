param(
    [string]$OutputDir = "$PSScriptRoot\build-phase2\Windows-x64",
    [string]$Libraries = "$PSScriptRoot\..\oyudent_clinic\build\super-app\Oyudent-Hospital-1.0.1"
)
$ErrorActionPreference = 'Stop'
$output = [IO.Path]::GetFullPath($OutputDir)
$assets = Join-Path $output 'app'
$exe = Join-Path $output 'Oyudent-Chairs.exe'
$framework = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
[IO.Directory]::CreateDirectory($assets) | Out-Null

foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll') {
    Copy-Item -LiteralPath (Join-Path $Libraries $dll) -Destination $output -Force
}
$references = @(
    'System.Xaml.dll','System.Web.Extensions.dll', "$framework\WPF\WindowsBase.dll",
    "$framework\WPF\PresentationCore.dll", "$framework\WPF\PresentationFramework.dll",
    "$output\Microsoft.Web.WebView2.Core.dll", "$output\Microsoft.Web.WebView2.Wpf.dll"
) | ForEach-Object { "/reference:$_" }
& "$framework\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/win32icon:$PSScriptRoot\..\oyudent_clinic\windows\runner\resources\app_icon.ico" "/out:$exe" $references "$PSScriptRoot\Desktop.cs" "$PSScriptRoot\..\equipment-monitor\MonitorLink.cs"
if ($LASTEXITCODE) { throw 'Could not compile Oyudent-Chairs.exe. Close any open copy before rebuilding.' }

# Never mount the source directory, the browser profile or another app's assets.
$files = @(
    'index.html', 'chair.css', 'ui.js', 'scene.js', 'renderer.js', 'schedule.js', 'secretary.js', 'desk.js', 'desk.css',
    'Inter-400.ttf', 'Inter-500.ttf', 'Inter-600.ttf', 'Inter-700.ttf', 'Inter-OFL.txt'
)
if (Test-Path -LiteralPath "$PSScriptRoot\brand.svg" -PathType Leaf) { $files += 'brand.svg' }
$missing = $files | Where-Object { -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $_) -PathType Leaf) }
if ($missing) { throw "Desktop launcher compiled, but these demo assets are missing: $($missing -join ', ')." }
foreach ($file in $files) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $assets -Force
}
& "$PSScriptRoot\..\equipment-monitor\build-host.ps1" -Output "$output\Equipment" -Libraries $Libraries
Copy-Item -LiteralPath "$PSScriptRoot\README.md","$PSScriptRoot\..\equipment-monitor\machine-example.json" -Destination $output -Force
Write-Output $exe
