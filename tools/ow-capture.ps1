# Focus Overwatch, optionally click/press keys, screenshot, then return focus to the terminal.
# Reads only screen pixels; never touches game memory.
# Usage: ow-capture.ps1 -Out shots\x.png [-Click "x,y"] [-Clicks "x,y;x,y"] [-Scroll -3 -At "x,y"] [-Key "{ESC}"] [-Wait 600]
param(
    [Parameter(Mandatory)] [string]$Out,
    [string]$Clicks = "",
    [string]$Key = "",
    [int]$Scroll = 0,
    [string]$At = "",
    [int]$Wait = 700,
    [switch]$Hover
)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
}
"@

[W]::SetProcessDPIAware() | Out-Null
$Screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$Scale = $Screen.Width / 1920.0   # coordinates are given in 1920x1080 image space

function Focus([IntPtr]$h) {
    # ALT tap lets SetForegroundWindow succeed from a background process
    [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [W]::SetForegroundWindow($h) | Out-Null
}
function MoveTo([string]$xy) {
    $p = $xy.Split(',') | ForEach-Object { [int]$_ }
    [W]::SetCursorPos([int]($p[0] * $Scale), [int]($p[1] * $Scale)) | Out-Null
}

$term = [W]::GetForegroundWindow()
$ow = (Get-Process Overwatch -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle
Focus $ow
Start-Sleep -Milliseconds 400

if ($Clicks) {
    foreach ($c in $Clicks.Split(';')) {
        MoveTo $c
        Start-Sleep -Milliseconds 120
        if (-not $Hover) {
            [W]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 60
            [W]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero)
        }
        Start-Sleep -Milliseconds 350
    }
}
if ($Scroll -ne 0) {
    if ($At) { MoveTo $At; Start-Sleep -Milliseconds 120 }
    for ($i = 0; $i -lt [math]::Abs($Scroll); $i++) {
        [W]::mouse_event(0x0800, 0, 0, [math]::Sign($Scroll) * 120, [UIntPtr]::Zero)
        Start-Sleep -Milliseconds 80
    }
}
if ($Key) { [System.Windows.Forms.SendKeys]::SendWait($Key) }

Start-Sleep -Milliseconds $Wait
$full = New-Object System.Drawing.Bitmap $Screen.Width, $Screen.Height
$fg = [System.Drawing.Graphics]::FromImage($full)
$fg.CopyFromScreen(0, 0, 0, 0, $full.Size)
$b = New-Object System.Drawing.Bitmap 1920, 1080
$g = [System.Drawing.Graphics]::FromImage($b)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($full, 0, 0, 1920, 1080)
$fg.Dispose(); $full.Dispose()
$dir = Split-Path -Parent $Out
if ($dir) { New-Item -ItemType Directory -Force $dir | Out-Null }
$b.Save($Out)
$g.Dispose(); $b.Dispose()

Focus $term
"saved $Out"

