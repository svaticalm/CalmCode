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
    $g.DrawArc($pen,40,56,144,144,60,240)
    $pen.Color = [Drawing.ColorTranslator]::FromHtml('#FFADCB')
    $g.DrawArc($pen,140,91,74,74,48,264)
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
