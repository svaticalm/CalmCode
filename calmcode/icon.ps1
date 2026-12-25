Add-Type -AssemblyName System.Drawing
$icons = foreach ($size in 16,24,32,48,64,128,256) {
    $bmp = [Drawing.Bitmap]::new($size,$size)
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.ScaleTransform(($size/256),($size/256))
    $base = [Drawing.Drawing2D.GraphicsPath]::new()
    foreach ($arc in @(@(4,4,180),@(148,4,270),@(148,148,0),@(4,148,90))) { $base.AddArc($arc[0],$arc[1],104,104,$arc[2],90) }
    $base.CloseFigure()
    $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#242227'))
    $g.FillPath($brush,$base)
    $pen = [Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#FFADCB'),20)
    $pen.StartCap = 'Round'
    $pen.EndCap = 'Round'
    # Match the 24-unit CALM_MARK path, with a two-unit inset in the Windows tile.
    $g.TranslateTransform(20,20)
    $g.ScaleTransform(9,9)
    $pen.Width = 2.1
    $pen.LineJoin = 'Round'
    $cx = 17 - [Math]::Sqrt(32)
    $angle = [Math]::Asin(7/9) * 180 / [Math]::PI
    $g.DrawArc($pen, [single]($cx-9), [single]3, [single]18, [single]18, [single]$angle, [single](360-2*$angle))
    $g.DrawLines($pen,[Drawing.PointF[]]@([Drawing.PointF]::new(13,9),[Drawing.PointF]::new(10,12),[Drawing.PointF]::new(13,15)))
    $g.DrawLines($pen,[Drawing.PointF[]]@([Drawing.PointF]::new(18,9),[Drawing.PointF]::new(21,12),[Drawing.PointF]::new(18,15)))
    $stream=[IO.MemoryStream]::new()
    $bmp.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    [pscustomobject]@{Size=$size;Bytes=$stream.ToArray()}
    $stream.Dispose()
    $g.Dispose()
    $pen.Dispose()
    $brush.Dispose()
    $base.Dispose()
    $bmp.Dispose()
}
$writer=[IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot\..\packages\desktop\apps\desktop\assets\calmcode.ico"))
$writer.Write([int16]0)
$writer.Write([int16]1)
$writer.Write([int16]$icons.Count)
$offset=6+16*$icons.Count
foreach($icon in $icons){
    $writer.Write([byte]($icon.Size%256))
    $writer.Write([byte]($icon.Size%256))
    $writer.Write([int16]0)
    $writer.Write([int16]1)
    $writer.Write([int16]32)
    $writer.Write([int]$icon.Bytes.Length)
    $writer.Write([int]$offset)
    $offset+=$icon.Bytes.Length
}
foreach($icon in $icons){$writer.Write([byte[]]$icon.Bytes)}
$writer.Dispose()

[IO.File]::WriteAllBytes("$PSScriptRoot/assets/calmcode.png", $icons[-1].Bytes)
