# Download only into this runner's scratch space. Pin the embedded runtime and
# the same three WebView2 binaries used by the locally tested Hospital build.
$ErrorActionPreference = 'Stop'
$clinic = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$stage = Join-Path $env:RUNNER_TEMP 'hospital-dependencies'
$libs = Join-Path $stage 'libraries'
$runtime = Join-Path $stage 'runtime'
New-Item -ItemType Directory -Path $libs | Out-Null

function Get-ArchiveForBuild([string]$Uri, [string]$Destination) {
    & curl.exe --fail --silent --show-error --location --proto '=https' --max-time 180 --retry 3 -o $Destination $Uri
    if ($LASTEXITCODE) { throw "Download failed for $Uri" }
}

$pythonZip = Join-Path $stage 'python.zip'
Get-ArchiveForBuild 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' $pythonZip
if ((Get-FileHash -LiteralPath $pythonZip).Hash -ne '4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3') {
    throw 'Embedded Python checksum mismatch'
}
Expand-Archive -LiteralPath $pythonZip -DestinationPath $runtime

$webZip = Join-Path $stage 'WebView2.zip'
Get-ArchiveForBuild 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3967.48/microsoft.web.webview2.1.0.3967.48.nupkg' $webZip
$expected = @{
    'Microsoft.Web.WebView2.Core.dll' = 'FCC07F6B8DDB7C90915DBEAA2D959880BC52266DD49D7FAB082F9DA698F2BF0C'
    'Microsoft.Web.WebView2.Wpf.dll' = '7C3684358CBC877F7FB82C019D70A617224D9125F74BE26C2F84AD71D52F72FD'
    'WebView2Loader.dll' = 'BB5FDA5F2D3AAE5E0977AB28D8A8A00ACFD63D73748AAAC32DAF4FC6645B6677'
}
$web = [IO.Compression.ZipFile]::OpenRead($webZip)
try {
    foreach ($dll in $expected.Keys) {
        $dest = Join-Path $libs $dll
        foreach ($entry in $web.Entries) {
            if ($entry.Name -ne $dll) { continue }
            $stream = $entry.Open()
            try { $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($hash -eq $expected[$dll]) {
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $dest)
                break
            }
        }
        if (!(Test-Path -LiteralPath $dest) -or (Get-FileHash -LiteralPath $dest).Hash -ne $expected[$dll]) {
            throw "Required pinned WebView2 binary missing: $dll"
        }
    }
} finally { $web.Dispose() }
Copy-Item -LiteralPath "$clinic\README.md" -Destination "$libs\README.md"
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$clinic\tool\package_integrated.ps1" -Libraries $libs -Runtime $runtime -Root "$clinic\build\release"
if ($LASTEXITCODE) { throw 'Windows package failed' }
