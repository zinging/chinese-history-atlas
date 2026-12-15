<#
.SYNOPSIS
  给站内图像批量加淡水印（中式斜向平铺，低透明度），用于溯源与防搬运。

.DESCRIPTION
  默认只读源图、写到独立输出目录，不改动仓库里的原图；确认效果后再用 -InPlace 覆盖。
  只处理 JPG / PNG；WebP 需先转码（GDI+ 不支持），脚本会跳过并计数。

.EXAMPLE
  pwsh -File tools/watermark-images.ps1 -Limit 5
  先试 5 张，输出到 watermark-out/，看一眼效果。

.EXAMPLE
  pwsh -File tools/watermark-images.ps1 -Path data/portraits -OutDir watermark-out/portraits
  只处理画像目录。

.EXAMPLE
  pwsh -File tools/watermark-images.ps1 -InPlace
  确认后覆盖原图（会先写 .bak 备份同名文件）。
#>
[CmdletBinding()]
param(
  [string]$Path = "data",
  [string]$OutDir = "watermark-out",
  [string]$Text = "中华历史图谱",
  [int]$Opacity = 16,
  [double]$Scale = 0.024,
  [int]$Quality = 88,
  [int]$Limit = 0,
  [switch]$InPlace,
  [switch]$NoCorner,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

if (-not (Test-Path -LiteralPath $Path)) { throw "路径不存在：$Path" }
$root = (Resolve-Path -LiteralPath $Path).Path

# 字体：优先系统里的中文黑体，缺失时退到宋体、雅黑或通用无衬线
$family = $null
foreach ($name in @("Microsoft YaHei", "SimHei", "SimSun")) {
  try { $family = New-Object System.Drawing.FontFamily($name); break } catch { }
}
if (-not $family) { $family = [System.Drawing.FontFamily]::GenericSansSerif }

$exts = @(".jpg", ".jpeg", ".png")
$files = Get-ChildItem -LiteralPath $root -Recurse -File |
  Where-Object { $exts -contains $_.Extension.ToLowerInvariant() } |
  Sort-Object FullName
if ($Limit -gt 0) { $files = $files | Select-Object -First $Limit }

$webp = (Get-ChildItem -LiteralPath $root -Recurse -File -Filter *.webp | Measure-Object).Count
if ($files.Count -eq 0) { Write-Host "没有可处理的图片（WebP 跳过 $webp 张）"; return }

# JPEG 质量参数
$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
  Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1
$encParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
  [System.Drawing.Imaging.Encoder]::Quality, [int]$Quality)

$done = 0; $failed = 0
foreach ($file in $files) {
  $rel = [System.IO.Path]::GetRelativePath($root, $file.FullName)
  $dest = if ($InPlace) { $file.FullName } else { Join-Path (Join-Path $OutDir $rel | Split-Path -Parent) (Split-Path $rel -Leaf) }

  if ($DryRun) { Write-Host ("[dry] {0} -> {1}" -f $rel, $dest); $done++; continue }

  $img = $null; $bmp = $null; $g = $null
  try {
    $img = [System.Drawing.Image]::FromFile($file.FullName)
    $w = $img.Width; $h = $img.Height
    $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.DrawImage($img, 0, 0, $w, $h)
    $img.Dispose(); $img = $null

    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $fontSize = [Math]::Max(11.0, [Math]::Min($w, $h) * $Scale)
    $font = New-Object System.Drawing.Font($family, $fontSize, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($Opacity, 110, 88, 66))
    $textSize = $g.MeasureString($Text, $font)
    $diag = [Math]::Sqrt($w * $w + $h * $h)
    # 稀疏排布：横向留出两倍字宽，纵向隔四行多，保证一屏只看到两三处
    $stepX = $textSize.Width * 2.0 + $fontSize
    $stepY = $textSize.Height * 4.5 + $fontSize
    $g.TranslateTransform($w / 2.0, $h / 2.0)
    $g.RotateTransform(-24)
    $row = 0
    for ($y = -$diag; $y -lt $diag; $y += $stepY) {
      $offset = if ($row % 2 -eq 0) { 0 } else { $stepX / 2.0 }
      for ($x = -$diag - $offset; $x -lt $diag; $x += $stepX) { $g.DrawString($Text, $font, $brush, $x, $y) }
      $row++
    }
    $g.ResetTransform()

    # 右下角一枚可读的版权戳：平铺的淡印负责“遍布全图”，这枚负责“一眼能认出是谁的”
    if (-not $NoCorner) {
      $cornerFont = New-Object System.Drawing.Font($family, [Math]::Max(10.0, [Math]::Min($w, $h) * 0.017), [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
      $cornerText = "© 中华历史图谱"
      $cs = $g.MeasureString($cornerText, $cornerFont)
      $pad = [Math]::Max(6.0, [Math]::Min($w, $h) * 0.014)
      $cx = $w - $cs.Width - $pad
      $cy = $h - $cs.Height - $pad
      # 先描一圈浅色底，再压深色字：浅纸与深墨上都读得出来
      $halo = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(120, 245, 240, 230))
      $cornerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(105, 92, 62, 30))
      $g.DrawString($cornerText, $cornerFont, $halo, ($cx - 1), ($cy - 1))
      $g.DrawString($cornerText, $cornerFont, $halo, ($cx + 1), ($cy + 1))
      $g.DrawString($cornerText, $cornerFont, $cornerBrush, $cx, $cy)
      $cornerFont.Dispose(); $cornerBrush.Dispose(); $halo.Dispose()
    }
    $font.Dispose(); $brush.Dispose()

    $destDir = Split-Path -Parent $dest
    if ($destDir -and -not (Test-Path -LiteralPath $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
    if ($InPlace) { Copy-Item -LiteralPath $file.FullName -Destination "$($file.FullName).bak" -Force }

    switch ($file.Extension.ToLowerInvariant()) {
      ".png" { $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png) }
      default { $bmp.Save($dest, $jpegCodec, $encParams) }
    }
    $done++
    if ($done % 100 -eq 0) { Write-Host ("已处理 {0}/{1}" -f $done, $files.Count) }
  }
  catch {
    $failed++
    Write-Warning ("跳过 {0}：{1}" -f $rel, $_.Exception.Message)
  }
  finally {
    if ($g) { $g.Dispose() }
    if ($bmp) { $bmp.Dispose() }
    if ($img) { $img.Dispose() }
  }
}

Write-Host ("完成：{0} 张，失败 {1} 张，WebP 跳过 {2} 张" -f $done, $failed, $webp)
Write-Host ("水印文字「{0}」，透明度 {1}/255，输出目录 {2}" -f $Text, $Opacity, $(if ($InPlace) { "原图（已留 .bak）" } else { $OutDir }))
