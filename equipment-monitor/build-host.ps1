[CmdletBinding()]
param(
    [string]$Output = (Join-Path $PSScriptRoot 'build-desktop'),
    [string]$Libraries = "$PSScriptRoot\..\oyudent_clinic\build\super-app\Oyudent-Hospital-1.0.1",
    [string]$PythonRuntime = "$Libraries\runtime",
    [switch]$CompileOnly
)

$ErrorActionPreference = 'Stop'
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output).TrimEnd('\')
$source = (Resolve-Path -LiteralPath $Libraries).ProviderPath
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
$exe = Join-Path $target 'Oyudent-Monitor.exe'
if ($target -eq $PSScriptRoot -or $target -eq $source -or $target -like "$source\*" -or $target.Length -lt 4) {
    throw 'Choose a dedicated output folder separate from the application sources and Hospital installation.'
}
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The 64-bit .NET Framework compiler is required to build the monitor.'
}

$webView = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll')
# Copy the embedded interpreter and standard-library dependencies only. Never
# bring across the Hospital launcher, database, network settings or profiles.
$runtime = @(
    'python.exe', 'python3.dll', 'python312.dll', 'python312.zip', 'LICENSE.txt',
    'vcruntime140.dll', 'vcruntime140_1.dll', 'libcrypto-3.dll', 'libssl-3.dll', 'libffi-8.dll',
    'sqlite3.dll', '_sqlite3.pyd', '_hashlib.pyd', '_socket.pyd', '_ssl.pyd', 'select.pyd',
    '_bz2.pyd', '_lzma.pyd', '_queue.pyd', '_uuid.pyd', '_decimal.pyd', '_zoneinfo.pyd',
    '_ctypes.pyd', 'unicodedata.pyd', 'pyexpat.pyd', '_elementtree.pyd', 'winsound.pyd'
)
$assets = @(
    'monitor.py', 'telegram_alerts.py', 'dashboard.html', 'dashboard.js', 'monitor.css', 'phone.html', 'phone.js',
    'qr.js', 'brand.svg', 'Inter-400.ttf', 'Inter-500.ttf', 'Inter-600.ttf', 'Inter-700.ttf', 'Inter-OFL.txt'
)

function Copy-MonitorFiles([string]$From, [string]$To, [string[]]$Names) {
    $missing = $Names | Where-Object { -not (Test-Path -LiteralPath (Join-Path $From $_) -PathType Leaf) }
    if ($missing) { throw "Missing monitor build inputs in $From - $($missing -join ', ')" }
    [IO.Directory]::CreateDirectory($To) | Out-Null
    if ((Get-Item -LiteralPath $To -Force).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw "The destination must be a real directory: $To"
    }
    foreach ($name in $Names) {
        $inputPath = Join-Path $From $name
        $outputPath = Join-Path $To $name
        if ((Get-Item -LiteralPath $inputPath -Force).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing to package a linked file: $name"
        }
        if (Test-Path -LiteralPath $outputPath) {
            $item = Get-Item -LiteralPath $outputPath -Force
            if ($item.PSIsContainer -or $item.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
                throw "Expected a regular file at $outputPath"
            }
        }
        Copy-Item -LiteralPath $inputPath -Destination $outputPath -Force
    }
}

Copy-MonitorFiles $source $target $webView
if (-not $CompileOnly) {
    Copy-MonitorFiles $PSScriptRoot (Join-Path $target 'monitor') $assets
    Copy-MonitorFiles $PythonRuntime (Join-Path $target 'runtime') $runtime
    $pathFile = Join-Path $target 'runtime\python312._pth'
    if ((Test-Path -LiteralPath $pathFile) -and (Get-Item -LiteralPath $pathFile -Force).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw 'The packaged runtime configuration must be a regular file.'
    }
    Set-Content -LiteralPath $pathFile -Encoding ASCII -Value @('python312.zip','.')
}
$references = @(
    'System.Xaml.dll', "$framework\WPF\WindowsBase.dll", "$framework\WPF\PresentationCore.dll",
    "$framework\WPF\PresentationFramework.dll", "$target\Microsoft.Web.WebView2.Core.dll",
    "$target\Microsoft.Web.WebView2.Wpf.dll"
) | ForEach-Object { "/reference:$_" }
if ((Test-Path -LiteralPath $exe) -and (Get-Item -LiteralPath $exe -Force).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'The monitor executable must not be a link.'
}
& $compiler /nologo /target:winexe /platform:x64 /optimize+ "/win32icon:$PSScriptRoot\..\oyudent_clinic\windows\runner\resources\app_icon.ico" "/out:$exe" $references "$PSScriptRoot\MonitorHost.cs"
if ($LASTEXITCODE -ne 0) { throw 'Monitor compilation failed. Close any open monitor before rebuilding.' }
Write-Output $exe
