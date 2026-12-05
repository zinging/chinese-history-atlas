# 生成小尺寸画像缩略图（data/portraits/**/thumb）与侧栏 Logo。
# 新增画像后运行：pwsh -NoProfile -File scripts/build-thumb-assets.ps1
param(
  [int]$Size = 192,
  [int]$Quality = 82,
  [int]$LogoSize = 176
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$scriptDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$root = Split-Path -Parent $scriptDir
if (-not $root -or -not (Test-Path -LiteralPath (Join-Path $root 'web'))) { throw "找不到项目根目录: $root" }
$logoIn = Join-Path $root 'web/assets/logo-zhls.png'
$logoOut = Join-Path $root 'web/assets/logo-zhls-176.png'
$sets = @(
  @{ Src = (Join-Path $root 'data/portraits');        Dst = (Join-Path $root 'data/portraits/thumb') },
  @{ Src = (Join-Path $root 'data/portraits/people'); Dst = (Join-Path $root 'data/portraits/people/thumb') }
)

$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
  Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $Quality

$total = 0
foreach ($set in $sets) {
  if (-not (Test-Path -LiteralPath $set.Src)) { continue }
  New-Item -ItemType Directory -Force -Path $set.Dst | Out-Null
  $files = Get-ChildItem -LiteralPath $set.Src -File -Filter '*.jpg'
  foreach ($file in $files) {
    $out = Join-Path $set.Dst $file.Name
    $img = [System.Drawing.Image]::FromFile($file.FullName)
    try {
      $side = [Math]::Min($img.Width, $img.Height)
      $sx = [int](($img.Width - $side) / 2)
      $sy = [int](($img.Height - $side) / 2)
      $bmp = New-Object System.Drawing.Bitmap $Size, $Size
      try {
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
          $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
          $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
          $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
          $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
          $dest = New-Object System.Drawing.Rectangle 0, 0, $Size, $Size
          $g.DrawImage($img, $dest, $sx, $sy, $side, $side, [System.Drawing.GraphicsUnit]::Pixel)
        } finally { $g.Dispose() }
        $bmp.Save($out, $jpeg, $params)
      } finally { $bmp.Dispose() }
    } finally { $img.Dispose() }
    $total++
  }
}

# 侧栏 Logo 实际显示 88px；176px 正好覆盖 2x 屏，保留原 256px 给 3x 屏的 srcset 用。
if (Test-Path -LiteralPath $logoIn) {
  $img = [System.Drawing.Image]::FromFile($logoIn)
  $bmp = New-Object System.Drawing.Bitmap $LogoSize, $LogoSize
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($img, 0, 0, $LogoSize, $LogoSize)
  $g.Dispose()
  $bmp.Save($logoOut, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $img.Dispose()
}

$params.Dispose()
Write-Output "portrait thumbs: $total; logo: $LogoSize px"
