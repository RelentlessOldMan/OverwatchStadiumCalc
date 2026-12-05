# Run a sequence of UI steps against Overwatch with a single focus switch, then return focus.
# Reads only screen pixels; never touches game memory.
# Steps file: one step per line, coordinates in 1920x1080 image space.
#   click X Y            left-click
#   rclick X Y           right-click
#   hover X Y            move the cursor
#   wait MS
#   shot NAME            full screenshot (saved at 1920x1080)
#   crop NAME X Y W H    screenshot crop (image-space rect, clipped to screen)
#   key KEYS             SendKeys syntax, e.g. {ESC}
# Before every click/hover/key the script checks the RANGE ARMORY header is on screen. If not, it
# reopens the armory with H then Esc (game keys) and aborts if it still is not showing, so no input
# ever reaches live gameplay.
param(
    [Parameter(Mandatory)] [string]$Steps,
    [Parameter(Mandatory)] [string]$OutDir
)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
}
"@
[W]::SetProcessDPIAware() | Out-Null
$Screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$Scale = $Screen.Width / 1920.0

function Focus([IntPtr]$h) {
    [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [W]::SetForegroundWindow($h) | Out-Null
}
function Grab {
    $full = New-Object System.Drawing.Bitmap $Screen.Width, $Screen.Height
    $g = [System.Drawing.Graphics]::FromImage($full)
    $g.CopyFromScreen(0, 0, 0, 0, $full.Size)
    $g.Dispose()
    $full
}
function SaveScaled($src, [System.Drawing.Rectangle]$srcRect, [int]$w, [int]$h, [string]$path) {
    $b = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $b.Save($path)
    $b.Dispose()
}

$Ref = [System.Drawing.Bitmap]::FromFile((Join-Path $PSScriptRoot "ref_armory_header.png"))
$RefRect = New-Object System.Drawing.Rectangle 170, 40, 350, 52   # image-space rect of the "RANGE ARMORY" title (no hero name, so it works for every hero)

function HeaderDiff {
    $f = Grab
    $b = New-Object System.Drawing.Bitmap $RefRect.Width, $RefRect.Height
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $src = New-Object System.Drawing.Rectangle ([int]($RefRect.X * $Scale)), ([int]($RefRect.Y * $Scale)), ([int]($RefRect.Width * $Scale)), ([int]($RefRect.Height * $Scale))
    $g.DrawImage($f, (New-Object System.Drawing.Rectangle 0, 0, $RefRect.Width, $RefRect.Height), $src, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose(); $f.Dispose()
    $sum = 0; $n = 0
    for ($y = 0; $y -lt $RefRect.Height; $y += 4) {
        for ($x = 0; $x -lt $RefRect.Width; $x += 4) {
            $p1 = $b.GetPixel($x, $y); $p2 = $Ref.GetPixel($x, $y)
            $sum += [math]::Abs($p1.R - $p2.R) + [math]::Abs($p1.G - $p2.G) + [math]::Abs($p1.B - $p2.B)
            $n++
        }
    }
    $b.Dispose()
    $sum / ($n * 3)
}
function GameKey([byte]$vk, [byte]$sc) {
    [W]::keybd_event($vk, $sc, 0x08, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70
    [W]::keybd_event($vk, $sc, 0x0A, [UIntPtr]::Zero)
}
function EnsureArmory {
    $d = HeaderDiff
    if ($d -lt 20) { return }
    Write-Output "armory not showing (diff $([math]::Round($d,1))); pressing H then Esc"
    GameKey 0x48 0x23; Start-Sleep -Milliseconds 1200
    GameKey 0x1B 0x01; Start-Sleep -Milliseconds 1500
    $d = HeaderDiff
    if ($d -ge 20) { throw "Armory still not showing (diff $([math]::Round($d,1))); aborting without input" }
}

New-Item -ItemType Directory -Force $OutDir | Out-Null
$term = [W]::GetForegroundWindow()
$ow = (Get-Process Overwatch -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle
Focus $ow
Start-Sleep -Milliseconds 400

try {
    foreach ($line in Get-Content $Steps) {
        $a = $line.Trim() -split '\s+'
        if (-not $a[0] -or $a[0].StartsWith('#')) { continue }
        # The user may click/type elsewhere mid-run; never act unless Overwatch is in front.
        if ([W]::GetForegroundWindow() -ne $ow) {
            Focus $ow; Start-Sleep -Milliseconds 400
            if ([W]::GetForegroundWindow() -ne $ow) { throw "Overwatch lost focus; aborting at: $line" }
        }
        if ($a[0] -in 'click', 'rclick', 'hover', 'key') { EnsureArmory }
        switch ($a[0]) {
            'click' {
                [W]::SetCursorPos([int]([int]$a[1] * $Scale), [int]([int]$a[2] * $Scale)) | Out-Null
                Start-Sleep -Milliseconds 120
                [W]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
                [W]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 500
            }
            'rclick' {
                [W]::SetCursorPos([int]([int]$a[1] * $Scale), [int]([int]$a[2] * $Scale)) | Out-Null
                Start-Sleep -Milliseconds 120
                [W]::mouse_event(0x08, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
                [W]::mouse_event(0x10, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 500
            }
            'hover' {
                [W]::SetCursorPos([int]([int]$a[1] * $Scale), [int]([int]$a[2] * $Scale)) | Out-Null
                Start-Sleep -Milliseconds 450
            }
            'wait' { Start-Sleep -Milliseconds ([int]$a[1]) }
            'key' { [System.Windows.Forms.SendKeys]::SendWait($a[1]) }
            'shot' {
                $f = Grab
                SaveScaled $f (New-Object System.Drawing.Rectangle 0, 0, $Screen.Width, $Screen.Height) 1920 1080 (Join-Path $OutDir "$($a[1]).png")
                $f.Dispose()
            }
            'crop' {
                $x = [math]::Max(0, [int]$a[2]); $y = [math]::Max(0, [int]$a[3])
                $w = [math]::Min([int]$a[4], 1920 - $x); $h = [math]::Min([int]$a[5], 1080 - $y)
                $f = Grab
                $r = New-Object System.Drawing.Rectangle ([int]($x * $Scale)), ([int]($y * $Scale)), ([int]($w * $Scale)), ([int]($h * $Scale))
                SaveScaled $f $r $w $h (Join-Path $OutDir "$($a[1]).png")
                $f.Dispose()
            }
        }
    }
}
finally {
    $Ref.Dispose()
    Focus $term
}
"done"


