# Build locally without downloading, installing or registering anything.
[CmdletBinding()]
param(
    [string]$Sdk = 'C:\workspace\Oyudent-Ortho-060\stage',
    [string]$Work = 'C:\workspace\cad-desktop-win',
    [string]$Payload = '',
    [string]$OutputPath = 'C:\workspace\oyudent-cad-release\Oyudent-CAD-0.4.0-Windows-x64.msi',
    [switch]$Smoke,
    [switch]$Bundle
)
$ErrorActionPreference = 'Stop'
$framework = "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319"
$Work = [IO.Directory]::CreateDirectory($Work).FullName
$stage = [IO.Directory]::CreateDirectory((Join-Path $Work 'stage')).FullName
$icon = Join-Path $Work 'cad.ico'
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$env:TEMP = $env:TMP = [IO.Directory]::CreateDirectory((Join-Path $Work 'tmp')).FullName
try {
    $source = Split-Path $PSScriptRoot -Parent
    if ($Bundle) {
        if ($Payload) { throw 'Specify a staged payload or -Bundle, not both.' }
        $Payload = Join-Path $Work 'scratch.dat'
        & node -e "const [dir,file]=process.argv.slice(1);require('fs').writeFileSync(file,require(dir+'/cad-build.cjs').bundle(dir))" $source $Payload
        if ($LASTEXITCODE) { throw 'Could not bundle CAD.' }
    }
    if (!$Payload) { $Payload = Join-Path $Work 'payload\studio.dat' }
    $Payload = (Get-Item -LiteralPath $Payload).FullName
    if (!(Get-Item -LiteralPath $Payload).Length) { throw 'Missing CAD studio payload.' }
    & node -e "const [dir,file]=process.argv.slice(1);require('fs').writeFileSync(file,require(dir+'/cad-build.cjs').icon([16,24,32,48,64,128]))" $source $icon
    if ($LASTEXITCODE) { throw 'Failed to prepare application icon.' }

    # Microsoft.Web.WebView2 1.0.3967.48, net462 + win-x64 native loader.
    $expected = [ordered]@{
        'Microsoft.Web.WebView2.Core.dll' = 'FCC07F6B8DDB7C90915DBEAA2D959880BC52266DD49D7FAB082F9DA698F2BF0C'
        'Microsoft.Web.WebView2.Wpf.dll' = '7C3684358CBC877F7FB82C019D70A617224D9125F74BE26C2F84AD71D52F72FD'
        'WebView2Loader.dll' = 'BB5FDA5F2D3AAE5E0977AB28D8A8A00ACFD63D73748AAAC32DAF4FC6645B6677'
    }
    foreach ($pair in $expected.GetEnumerator()) {
        $file = Join-Path $stage $pair.Key
        Copy-Item -LiteralPath (Join-Path $Sdk $pair.Key) -Destination $file -Force
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $pair.Value) {
            throw "Unexpected WebView2 dependency $($pair.Key)."
        }
    }

    $options = @(
        '/nologo','/target:winexe','/platform:x64','/optimize+','/debug-','/codepage:65001','/warn:4',
        '/reference:System.dll','/reference:System.Core.dll','/reference:System.Drawing.dll',
        '/reference:System.Web.Extensions.dll','/reference:System.Xaml.dll',
        "/reference:$framework\WPF\WindowsBase.dll","/reference:$framework\WPF\PresentationCore.dll",
        "/reference:$framework\WPF\PresentationFramework.dll",
        "/reference:$stage\Microsoft.Web.WebView2.Core.dll","/reference:$stage\Microsoft.Web.WebView2.Wpf.dll",
        "/win32icon:$icon","/win32manifest:$PSScriptRoot\app.manifest",
        "/resource:$Payload,studio.dat","/resource:$PSScriptRoot\bridge.js,bridge.js"
    )
    $files = @("$PSScriptRoot\Desktop.cs","$PSScriptRoot\Transfer.cs","$PSScriptRoot\Audit.cs")
    $exe = Join-Path $stage 'Oyudent-CAD.exe'
    & "$framework\csc.exe" @options "/out:$exe" @files
    if ($LASTEXITCODE) { throw 'Native CAD build failed.' }
    # Check embedded resources directly so a stale payload cannot be packaged.
    $assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($exe))
    foreach ($item in @(@('studio.dat',$Payload),@('bridge.js',"$PSScriptRoot\bridge.js"))) {
        $stream = $assembly.GetManifestResourceStream($item[0])
        try {
            if ((Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash -ne
                (Get-FileHash -Algorithm SHA256 -LiteralPath $item[1]).Hash) { throw "Embedded resource mismatch $($item[0])" }
        } finally { $stream.Dispose() }
    }
    Write-Output "Verified compiled resources. Studio SHA-256 $((Get-FileHash -LiteralPath $Payload).Hash)"
    if ($Smoke) {
        $test = Join-Path $stage 'Oyudent-CAD-smoke.exe'
        & "$framework\csc.exe" @options "/out:$test" /define:SMOKE "/resource:$PSScriptRoot\smoke.js,smoke.js" @files "$PSScriptRoot\Smoke.cs"
        if ($LASTEXITCODE) { throw 'Native CAD smoke build failed.' }
        $log = Join-Path $stage 'smoke.log'
        Set-Content -LiteralPath $log -Value 'Starting Windows host' -Encoding UTF8
        $process = Start-Process -FilePath $test -WorkingDirectory $stage -WindowStyle Hidden -PassThru
        if (!$process.WaitForExit(150000)) { $process.Kill(); throw 'CAD smoke test timed out.' }
        Get-Content -LiteralPath $log
        if ($process.ExitCode -ne 0 -or !(Select-String -LiteralPath $log -Pattern '^PASS ')) {
            throw "Windows CAD smoke test failed ($($process.ExitCode))."
        }
    }
    & "$PSScriptRoot\package.ps1" -Stage $stage -OutputPath $OutputPath
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
}
