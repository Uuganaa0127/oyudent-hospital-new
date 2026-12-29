param(
  [string]$Libraries = 'C:\workspace\Oyudent-Ortho-060\stage',
  [string]$Target = "$PSScriptRoot\..\build\windows\x64\runner\Release\studios"
)
$ErrorActionPreference = 'Stop'
$fx = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
New-Item -ItemType Directory -Path $Target -Force | Out-Null
foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll') {
    Copy-Item -LiteralPath (Join-Path $Libraries $dll) -Destination $Target -Force
}
$references = @('System.Xaml.dll',"$fx\WPF\WindowsBase.dll","$fx\WPF\PresentationCore.dll","$fx\WPF\PresentationFramework.dll",
  "$Target\Microsoft.Web.WebView2.Core.dll","$Target\Microsoft.Web.WebView2.Wpf.dll") | ForEach-Object { "/reference:$_" }
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ "/out:$Target\StudioHost.exe" $references "$PSScriptRoot\StudioHost.cs"
if ($LASTEXITCODE) { throw "Studio window build failed" }
