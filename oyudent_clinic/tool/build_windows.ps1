# Run on a Windows x64 development machine with Flutter, Rust (MSVC) and Visual Studio.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    $rust = & rustc -vV
    if ($LASTEXITCODE -ne 0 -or $rust -notcontains 'host: x86_64-pc-windows-msvc') {
        throw 'Select the stable x86_64-pc-windows-msvc Rust toolchain.'
    }
    & flutter pub get
    if ($LASTEXITCODE -ne 0) { throw 'Package resolution failed.' }
    & flutter analyze --no-pub
    if ($LASTEXITCODE -ne 0) { throw 'Analysis failed.' }
    & flutter test --no-pub
    if ($LASTEXITCODE -ne 0) { throw 'Flutter or native engine tests failed.' }
    & flutter build windows --no-pub --release
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed.' }
    $release = Join-Path $PWD 'build/windows/x64/runner/Release'
    foreach ($file in @('oyudent_clinic.exe','oyudent_scan.dll','data/flutter_assets/assets/scan/demo.zip')) {
        if (-not (Test-Path -LiteralPath (Join-Path $release $file))) { throw "Missing $file" }
    }
    $name = 'Oyudent-Clinic-x64-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.zip'
    $destination = Join-Path $PWD "build/$name"
    Compress-Archive -Path (Join-Path $release '*') -DestinationPath $destination
    Write-Output "Windows package ready at $destination"
} finally {
    Pop-Location
}
