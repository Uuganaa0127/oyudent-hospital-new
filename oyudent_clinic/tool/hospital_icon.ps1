$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationCore,WindowsBase
[xml]$svg=Get-Content -Raw -LiteralPath "$PSScriptRoot\..\web\brand.svg"
$icons = foreach ($size in 16,24,32,48,64,128,256) {
  $visual = New-Object Windows.Media.DrawingVisual
  $ctx = $visual.RenderOpen()
  $ctx.PushTransform([Windows.Media.ScaleTransform]::new($size/40.0,$size/40.0))
  foreach ($shape in $svg.svg.path) {
    $brush = [Windows.Media.BrushConverter]::new().ConvertFromString([string]$shape.fill)
    $ctx.DrawGeometry($brush,$null,[Windows.Media.Geometry]::Parse([string]$shape.d))
  }
  $ctx.Pop()
  $ctx.Close()
  $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new($size,$size,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($visual)
  $png = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $memory = New-Object IO.MemoryStream
  $png.Save($memory)
  [PSCustomObject]@{Size=$size;Bytes=$memory.ToArray()}
  $memory.Dispose()
}
$buffer = New-Object IO.MemoryStream
$writer = [IO.BinaryWriter]::new($buffer)
$writer.Write([uint16]0)
$writer.Write([uint16]1)
$writer.Write([uint16]$icons.Count)
$offset=6+16*$icons.Count
foreach ($icon in $icons) {
  $writer.Write([byte]($icon.Size % 256))
  $writer.Write([byte]($icon.Size % 256))
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]32)
  $writer.Write([uint32]$icon.Bytes.Length)
  $writer.Write([uint32]$offset)
  $offset+=$icon.Bytes.Length
}
foreach ($icon in $icons) { $writer.Write($icon.Bytes) }
[IO.File]::WriteAllBytes("$PSScriptRoot\..\windows\runner\resources\app_icon.ico",$buffer.ToArray())
$writer.Dispose()
$buffer.Dispose()
