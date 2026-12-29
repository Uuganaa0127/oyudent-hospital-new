# Windows x64, portable runtime inside the extracted viewer folder.
param([switch]$VerifyOnly)
$ErrorActionPreference="Stop"
# Prefer this host's built-ins even if a launcher inherited PowerShell 7 modules.
$env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
function Confirm-ArchiveHash($Path,$Expected) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Expected) {
        throw "Checksum failed for $Path"
    }
}
$isTransfer=Test-Path -LiteralPath "RELEASE.json" -PathType Leaf
if (-not $isTransfer -and ($VerifyOnly -or (Test-Path -LiteralPath "READ-ME-FIRST.txt"))) {
    throw "Extract the complete transfer ZIP including RELEASE.json."
}
if ($isTransfer) {
    $release = Get-Content -LiteralPath "RELEASE.json" -Raw | ConvertFrom-Json
    Write-Host "Checking Jaw Studio research release $($release.version)"
    if (-not $release.sha256) {throw "Missing release checksums"}
    $required = @("Start Offline AI.cmd", "Setup Offline AI.cmd", "tooth-ai/server.py",
                  "READ-ME-FIRST.txt", "tooth-ai/NOTICE.md", "tooth-ai/LICENSE",
                  "tooth-ai/toothseg-semantic.npz", "tooth-ai/toothseg-instance.npz",
                  "tooth-ai/checkpoint_final.safetensors", "tooth-ai/fdi_pair_distrs.json",
                  "tooth-ai/engine.py", "tooth-ai/correction.py", "tooth-ai/setup.ps1", "tooth-ai/transfer.py",
                  "cbct-jaw-studio/pubspec.yaml", "cbct-jaw-studio/index.html")
    foreach ($line in (Get-Content -LiteralPath "cbct-jaw-studio/pubspec.yaml" -Encoding UTF8)) {
        if ($line.StartsWith("    - ")) {$required += "cbct-jaw-studio/" + $line.Substring(6).Trim()}
    }
    $menu = "cbct-jaw-studio/flutter-ui/"
    if ($release.flutter -or (Test-Path -LiteralPath ($menu + "index.html")) -or
        ($release.sha256.PSObject.Properties.Name -like "$menu*")) {
        $menuVersion = Get-Content -LiteralPath ($menu + "version.json") -Raw | ConvertFrom-Json
        foreach ($version in @($release.flutter, $menuVersion)) {
            if ($version.package_name -cne "oyudent_jaw_shell" -or $version.version -ne "0.3.0" -or
                [string]$version.build_number -ne "1") {throw "Unsupported Flutter menu version"}
        }
        $menuFiles = @("index.html", "flutter_bootstrap.js", "main.dart.js", "version.json",
                       "canvaskit/canvaskit.js", "canvaskit/canvaskit.wasm",
                       "assets/FontManifest.json", "assets/AssetManifest.bin.json",
                       "assets/assets/fonts/Inter-400.ttf", "assets/assets/fonts/Inter-500.ttf",
                       "assets/assets/fonts/Inter-600.ttf", "assets/assets/fonts/Inter-700.ttf",
                       "assets/assets/fonts/Inter-OFL.txt", "assets/fonts/MaterialIcons-Regular.otf")
        $chromium = @("canvaskit/chromium/canvaskit.js", "canvaskit/chromium/canvaskit.wasm")
        if ((Test-Path -LiteralPath ($menu + $chromium[0])) -or (Test-Path -LiteralPath ($menu + $chromium[1]))) {
            $menuFiles += $chromium
        }
        foreach ($name in $menuFiles) {$required += $menu + $name}
    }
    foreach ($name in $required) {
        if (-not $release.sha256.PSObject.Properties[$name]) {throw "Missing release checksum for $name"}
    }
    foreach ($item in $release.sha256.PSObject.Properties) {
        if ($item.Name -notmatch '^[a-zA-Z0-9][a-zA-Z0-9 _./-]*$' -or $item.Name.Contains("..")) {
            throw "Invalid release file name"
        }
        Confirm-ArchiveHash $item.Name $item.Value
    }
}
if ($isTransfer -or (Test-Path -LiteralPath "tooth-ai/checkpoint_final.safetensors")) {
    Confirm-ArchiveHash "tooth-ai/checkpoint_final.safetensors" "46a91fe66bfc955e17d1bf3d595c6a17b8c8bc4f667dad2e50fdd82938d19bd0"
}
Confirm-ArchiveHash "tooth-ai/toothseg-semantic.npz" "72aba7efd63ed0e09bfac2df8b20c5bf75e786f83b8808684673ed41f004a248"
Confirm-ArchiveHash "tooth-ai/toothseg-instance.npz" "be7e35effaee8fd0d0e2d5152b2507ffe9eee4e57c454f1705b99102998da92b"
Confirm-ArchiveHash "tooth-ai/fdi_pair_distrs.json" "82ab04892277d36013be5ba9763ac334ea073fca7ebe8679086f1e33ed64ff29"
if ($VerifyOnly) {
    Write-Host "Release files verified. No download or installation requested."
    return
}
if (-not (Test-Path -LiteralPath "tooth-ai/runtime/Lib/site-packages/pip/__init__.py")) {
    Write-Host "Installing portable Python in this folder..."
    curl.exe -fLsS --max-time 180 --retry 2 "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip" -o "tooth-ai/python.zip"
    if($LASTEXITCODE) {throw "Cannot fetch Python"}
    Confirm-ArchiveHash "tooth-ai/python.zip" "4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3"
    Expand-Archive -LiteralPath "tooth-ai/python.zip" -DestinationPath "tooth-ai/runtime" -Force
    if((Get-AuthenticodeSignature -FilePath "tooth-ai/runtime/python.exe").Status -ne "Valid") {throw "Verify Python signature"}
    $pkg=(Invoke-RestMethod "https://pypi.org/pypi/pip/25.2/json").urls | Where-Object packagetype -EQ "bdist_wheel" | Select-Object -First 1
    if($pkg.url -notlike "https://files.pythonhosted.org/*"){throw "Wrong pip source"}
    curl.exe -fLsS --max-time 90 --retry 2 $pkg.url -o "tooth-ai/pip.zip"
    if($LASTEXITCODE) {throw "Cannot fetch pip"}
    Confirm-ArchiveHash "tooth-ai/pip.zip" "6D67A2B4E7F14D8B31B8B52648866FA717F45A1EB70E83002F4331D07E953717"
    Expand-Archive -LiteralPath "tooth-ai/pip.zip" -DestinationPath "tooth-ai/runtime/Lib/site-packages" -Force
}
# A previous setup might have stopped between wheel extraction and path setup.
$pth = "tooth-ai/runtime/python312._pth"
if ((Get-Content -LiteralPath $pth) -notcontains "Lib/site-packages") {
    Add-Content -LiteralPath $pth -Encoding ASCII -Value "`r`nLib/site-packages"
}
$python="tooth-ai/runtime/python.exe"
$opts=@("--only-binary=:all:","--disable-pip-version-check","--no-cache-dir","--no-warn-script-location","--timeout","120")
& $python -m pip install @opts numpy==2.2.6 scipy==1.15.3
if($LASTEXITCODE) {throw "Could not install numerical libraries"}
Write-Host "Installing PyTorch. This can take several GB. Keep this window open."
& $python -m pip install @opts torch==2.8.0+cu126 --index-url https://download.pytorch.org/whl/cu126
if($LASTEXITCODE) {throw "Could not install PyTorch"}
& $python -B -c "import torch, scipy, numpy; print('GPU' if torch.cuda.is_available() else 'CPU mode')"
if($LASTEXITCODE) {throw "Runtime check failed"}
