# Focus Overwatch and play a list of timed inputs (for range tests), then return focus to the terminal.
# Reads only screen pixels; never touches game memory.
# Usage: ow-act.ps1 -Do "down W; wait 1500; up W; look 200 0; mdown L; wait 1000; mup L; shot shots\x.png"
#   down K / up K / tap K    hold, release or tap a key (letters, digits, SPACE, SHIFT, CTRL, R, E, Q, ESC)
#   mdown L|R / mup L|R      hold or release a mouse button;  click L|R  press and release
#   look DX DY               move the view (raw mouse counts)
#   wait MS                  sleep;  shot PATH  1920x1080 screenshot
param([Parameter(Mandatory)] [string]$Do)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class A {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint c, uint t);
}
"@
[A]::SetProcessDPIAware() | Out-Null
$Screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$VK = @{SPACE = 0x20; SHIFT = 0x10; CTRL = 0x11; ESC = 0x1B; ALT = 0x12}
function Vk([string]$k) { if ($VK.ContainsKey($k)) { $VK[$k] } else { [int][char]$k.ToUpper() } }
function Key([string]$k, [bool]$up) {
    $v = Vk $k; $sc = [A]::MapVirtualKey($v, 0)
    [A]::keybd_event([byte]$v, [byte]$sc, $(if ($up) { 2 } else { 0 }), [UIntPtr]::Zero)
}
function Mouse([string]$b, [bool]$up) {
    $f = if ($b -eq 'R') { if ($up) { 0x10 } else { 0x08 } } else { if ($up) { 0x04 } else { 0x02 } }
    [A]::mouse_event($f, 0, 0, 0, [UIntPtr]::Zero)
}
function Shot([string]$out) {
    $full = New-Object System.Drawing.Bitmap $Screen.Width, $Screen.Height
    $fg = [System.Drawing.Graphics]::FromImage($full); $fg.CopyFromScreen(0, 0, 0, 0, $full.Size)
    $b = New-Object System.Drawing.Bitmap 1920, 1080
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($full, 0, 0, 1920, 1080); $fg.Dispose(); $full.Dispose()
    $dir = Split-Path -Parent $out; if ($dir) { New-Item -ItemType Directory -Force $dir | Out-Null }
    $b.Save($out); $g.Dispose(); $b.Dispose()
}

$term = [A]::GetForegroundWindow()
$ow = (Get-Process Overwatch -ErrorAction Stop | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle
[A]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [A]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
[A]::SetForegroundWindow($ow) | Out-Null
Start-Sleep -Milliseconds 400
try {
    foreach ($cmd in $Do.Split(';')) {
        $a = $cmd.Trim() -split '\s+'
        if (-not $a[0]) { continue }
        if ([A]::GetForegroundWindow() -ne $ow) { throw "Overwatch lost focus before '$cmd'" }
        switch ($a[0]) {
            'down'  { Key $a[1] $false }
            'up'    { Key $a[1] $true }
            'tap'   { Key $a[1] $false; Start-Sleep -Milliseconds 60; Key $a[1] $true }
            'mdown' { Mouse $a[1] $false }
            'mup'   { Mouse $a[1] $true }
            'click' { Mouse $a[1] $false; Start-Sleep -Milliseconds 60; Mouse $a[1] $true }
            'look'  { [A]::mouse_event(0x01, [int]$a[1], [int]$a[2], 0, [UIntPtr]::Zero) }
            'wait'  { Start-Sleep -Milliseconds ([int]$a[1]) }
            'shot'  { Shot $a[1] }
            default { throw "unknown command '$cmd'" }
        }
    }
} finally {
    # never leave a key or button held
    foreach ($k in 'W', 'A', 'S', 'D', 'SPACE', 'SHIFT', 'CTRL') { Key $k $true }
    Mouse 'L' $true; Mouse 'R' $true
}
