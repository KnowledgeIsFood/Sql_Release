$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class IconPrep {
  public static void FloodLightCorners(Bitmap bmp) {
    var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
    var data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int stride = data.Stride;
    int bytes = Math.Abs(stride) * bmp.Height;
    byte[] px = new byte[bytes];
    Marshal.Copy(data.Scan0, px, 0, bytes);
    int w = bmp.Width, h = bmp.Height;
    Action<int, int> flood = (sx, sy) => {
      var stack = new System.Collections.Generic.Stack<int>();
      stack.Push(sy * w + sx);
      while (stack.Count > 0) {
        int i = stack.Pop();
        int x = i % w;
        int y = i / w;
        if ((uint)x >= (uint)w || (uint)y >= (uint)h) continue;
        int o = y * stride + x * 4;
        byte b = px[o], g = px[o + 1], r = px[o + 2], a = px[o + 3];
        if (a == 0) continue;
        if (!(r > 210 && g > 210 && b > 210 && Math.Abs(r - g) < 18 && Math.Abs(g - b) < 18)) continue;
        px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
        if (x + 1 < w) stack.Push(y * w + x + 1);
        if (x > 0) stack.Push(y * w + x - 1);
        if (y + 1 < h) stack.Push((y + 1) * w + x);
        if (y > 0) stack.Push((y - 1) * w + x);
      }
    };
    flood(0, 0);
    flood(w - 1, 0);
    flood(0, h - 1);
    flood(w - 1, h - 1);
    Marshal.Copy(px, 0, data.Scan0, bytes);
    bmp.UnlockBits(data);
  }

  public static Bitmap Resize(Bitmap src, int size) {
    var next = new Bitmap(size, size, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(next)) {
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.SmoothingMode = SmoothingMode.HighQuality;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.CompositingQuality = CompositingQuality.HighQuality;
      g.Clear(Color.Transparent);
      g.DrawImage(src, 0, 0, size, size);
    }
    return next;
  }
}
"@

$root = Split-Path -Parent $PSScriptRoot
$srcPath = Join-Path $root 'build\icon.png'
$outDir = Join-Path $root 'build'

$raw = [IO.File]::ReadAllBytes($srcPath)
$ms = New-Object IO.MemoryStream(,$raw)
$loaded = [System.Drawing.Bitmap]::FromStream($ms)
$bmp = New-Object System.Drawing.Bitmap $loaded.Width, $loaded.Height, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.DrawImage($loaded, 0, 0, $loaded.Width, $loaded.Height)
$g.Dispose()
$loaded.Dispose()
$ms.Dispose()

[IconPrep]::FloodLightCorners($bmp)
$bmp.Save((Join-Path $outDir 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)

foreach ($size in 256, 48, 32, 16) {
  $resized = [IconPrep]::Resize($bmp, $size)
  $resized.Save((Join-Path $outDir "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $resized.Dispose()
}
$bmp.Dispose()
Write-Output 'icon pngs ready'
