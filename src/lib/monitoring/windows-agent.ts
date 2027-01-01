import "server-only";

// GG Work Monitor for Windows. Runs with a visible tray icon and records the foreground app and tab.
const SCRIPT = String.raw`
param([switch]$Run)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Server = '__SERVER__'
$Key = '__KEY__'
$Home2 = Join-Path $env:LOCALAPPDATA 'GlobalGuidance\WorkMonitor'
$Target = Join-Path $Home2 'GGWorkMonitor.ps1'
$Startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'GG Work Monitor.lnk'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if (-not $Run) {
  try {
    Write-Host 'GG Work Monitor'
    Write-Host 'Opening the install question...'
    $answer = [System.Windows.Forms.MessageBox]::Show(
      ('Install GG Work Monitor on this computer?' + [Environment]::NewLine + 'While you are monitored under your work monitoring agreement, it records the app, window or browser tab title, website name and screen you are using. It shows an icon near the clock and does not record what you type.'),
      'GG Work Monitor', 'YesNo', 'Question')
    if ($answer -ne 'Yes') { exit }

    New-Item -ItemType Directory -Force -Path $Home2 | Out-Null
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*GGWorkMonitor.ps1*-Run*' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($PSCommandPath -and ($PSCommandPath -ne $Target)) { Copy-Item -LiteralPath $PSCommandPath -Destination $Target -Force }
    Unblock-File -LiteralPath $Target -ErrorAction SilentlyContinue

    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($Startup)
    $link.TargetPath = Join-Path $PSHOME 'powershell.exe'
    $link.Arguments = '-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $Target + '" -Run'
    $link.WindowStyle = 7
    $link.Description = 'GG Work Monitor'
    $link.Save()
    Start-Process -FilePath $link.TargetPath -ArgumentList $link.Arguments -WindowStyle Hidden
    [void][System.Windows.Forms.MessageBox]::Show('GG Work Monitor is installed. Look for its icon near the clock.', 'GG Work Monitor')
    exit
  } catch {
    Write-Host $_.Exception.Message
    [void][System.Windows.Forms.MessageBox]::Show(('GG Work Monitor could not be installed.' + [Environment]::NewLine + $_.Exception.Message), 'GG Work Monitor')
    exit 1
  }
}

$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\GGWorkMonitor', [ref]$created)
if (-not $created) { exit }

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class GGWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, sb.Capacity); return sb.ToString(); }
  public static uint IdleSeconds() {
    var info = new LASTINPUTINFO(); info.cbSize = (uint)Marshal.SizeOf(info);
    if (!GetLastInputInfo(ref info)) return 0;
    return ((uint)Environment.TickCount - info.dwTime) / 1000;
  }
}
"@

Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public static class GGScreen {
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window, IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dest, int x, int y, int width, int height, IntPtr src, int srcX, int srcY, int rop);
  public static byte[] CaptureJpeg(int maxWidth, long quality) {
    var screen = SystemInformation.VirtualScreen;
    int width = Math.Max(1, screen.Width);
    int height = Math.Max(1, screen.Height);
    using (var bitmap = new Bitmap(width, height))
    using (var graphics = Graphics.FromImage(bitmap)) {
      IntPtr dest = graphics.GetHdc();
      IntPtr src = GetDC(IntPtr.Zero);
      try { BitBlt(dest, 0, 0, width, height, src, screen.Left, screen.Top, 0x00CC0020 | 0x40000000); }
      finally { ReleaseDC(IntPtr.Zero, src); graphics.ReleaseHdc(dest); }
      double scale = Math.Min(1.0, maxWidth / (double)Math.Max(1, bitmap.Width));
      int smallWidth = Math.Max(1, (int)(bitmap.Width * scale));
      int smallHeight = Math.Max(1, (int)(bitmap.Height * scale));
      using (var small = new Bitmap(smallWidth, smallHeight))
      using (var draw = Graphics.FromImage(small))
      using (var stream = new MemoryStream()) {
        draw.DrawImage(bitmap, 0, 0, smallWidth, smallHeight);
        ImageCodecInfo codec = null;
        foreach (var encoder in ImageCodecInfo.GetImageEncoders()) if (encoder.MimeType == "image/jpeg") codec = encoder;
        var parameters = new EncoderParameters(1);
        parameters.Param[0] = new EncoderParameter(Encoder.Quality, quality);
        small.Save(stream, codec, parameters);
        return stream.ToArray();
      }
    }
  }
}
"@

$names = @{}
$browsers = @('chrome', 'msedge', 'brave', 'firefox', 'opera', 'vivaldi', 'chromium')
$editCondition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)

function Get-AppName($process) {
  $key = $process.ProcessName
  if ($names.ContainsKey($key)) { return $names[$key] }
  $label = $key
  try {
    $info = $process.MainModule.FileVersionInfo
    if ($info.FileDescription) { $label = $info.FileDescription.Trim() }
    elseif ($info.ProductName) { $label = $info.ProductName.Trim() }
  } catch {}
  $known = @{ chrome = 'Google Chrome'; msedge = 'Microsoft Edge'; brave = 'Brave'; firefox = 'Firefox'; opera = 'Opera'; explorer = 'File Explorer'; ApplicationFrameHost = 'Windows app' }
  if ($known.ContainsKey($key)) { $label = $known[$key] }
  if ($label.Length -gt 80) { $label = $label.Substring(0, 80) }
  $names[$key] = $label
  return $label
}

$addressBar = $null
$addressOwner = [IntPtr]::Zero
$lastTitle = ''
$lastSite = ''

function Get-Website($handle, $title) {
  if ($handle -eq $addressOwner -and $title -eq $lastTitle -and $lastSite) { return $lastSite }
  try {
    if ($handle -ne $addressOwner) {
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
      $found = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $editCondition)
      $script:addressBar = $null
      if ($found) {
        $info = $found.Current
        # Only read the browser's own address bar, never a field inside a web page.
        if (-not $info.IsPassword -and ($info.Name -match 'address|search|url' -or $info.AutomationId -eq 'urlbar-input')) { $script:addressBar = $found }
      }
      $script:addressOwner = $handle
    }
    $script:lastTitle = $title
    $script:lastSite = ''
    if (-not $addressBar) { return '' }
    if ($addressBar.Current.HasKeyboardFocus) { $script:lastTitle = ''; return '' }
    $value = $addressBar.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value
    if (-not $value -or $value -match '\s') { return '' }
    if ($value -notmatch '^[a-zA-Z]+://') { $value = 'https://' + $value }
    $uri = $null
    if ([Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$uri) -and ($uri.Scheme -eq 'http' -or $uri.Scheme -eq 'https')) {
      $script:lastSite = $uri.Host
    }
  } catch { $script:addressBar = $null; $script:addressOwner = [IntPtr]::Zero }
  return $lastSite
}

$items = New-Object System.Collections.ArrayList
$state = @{ active = $false; live = $false; next = [DateTime]::MinValue; last = [DateTime]::UtcNow; liveAt = [DateTime]::MinValue; recordAt = [DateTime]::MinValue }

function Add-Sample($seconds) {
  if ([GGWin]::IdleSeconds() -ge 300) { return }
  $handle = [GGWin]::GetForegroundWindow()
  if ($handle -eq [IntPtr]::Zero) { return }
  [uint32]$procId = 0
  [void][GGWin]::GetWindowThreadProcessId($handle, [ref]$procId)
  try { $process = Get-Process -Id $procId } catch { return }
  if ($process.ProcessName -in @('LockApp', 'LogonUI')) { return }
  $title = [GGWin]::Title($handle)
  $app = Get-AppName $process
  if ($process.ProcessName -eq 'ApplicationFrameHost' -and $title) { $app = $title }
  $site = ''
  $private = $title -match 'Incognito|InPrivate|Private Browsing|Private window'
  if (-not $private -and $browsers -contains $process.ProcessName) { $site = Get-Website $handle $title }
  if ($private) { $title = 'Private window' }
  if ($title.Length -gt 200) { $title = $title.Substring(0, 200) }
  $now = [DateTime]::UtcNow
  if ($items.Count -gt 0) {
    $prev = $items[$items.Count - 1]
    if ($prev.app -eq $app -and $prev.title -eq $title -and $prev.website -eq $site -and ($now - $prev.end).TotalSeconds -le ($seconds + 5) -and $prev.seconds -lt 500) {
      $prev.seconds += $seconds; $prev.end = $now; return
    }
  }
  if ($items.Count -ge 50) { return }
  [void]$items.Add(@{ app = $app; title = $title; website = $site; seconds = $seconds; end = $now })
}

function Remove-Monitor {
  Remove-Item -LiteralPath $Startup -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $Target -Force -ErrorAction SilentlyContinue
  $tray.Visible = $false
  [System.Windows.Forms.Application]::Exit()
}

function Test-PrivateScreen {
  $handle = [GGWin]::GetForegroundWindow()
  if ($handle -eq [IntPtr]::Zero) { return $false }
  $title = [GGWin]::Title($handle)
  if ($title -match 'Incognito|InPrivate|Private Browsing|Private window|1Password|KeePass|Bitwarden|LastPass') { return $true }
  if ($title -match 'Email|Salary|Payslip|Pay slip|Password|Personal documents') { return $true }
  return $false
}

function Get-ScreenJpeg([int]$maxWidth, [long]$quality) {
  # The comma keeps the JPEG as one byte array. PowerShell otherwise splits it and the upload is rejected.
  return ,([GGScreen]::CaptureJpeg($maxWidth, $quality))
}

function Send-Jpeg([string]$path, [byte[]]$bytes) {
  if (-not $bytes -or $bytes.Length -lt 100) { return }
  Invoke-RestMethod -UseBasicParsing -Method Post -Uri ($Server + $path) -Headers @{ Authorization = 'Bearer ' + $Key } -ContentType 'image/jpeg' -Body $bytes -TimeoutSec 20 | Out-Null
}

function Send-Screenshot {
  if (Test-PrivateScreen) { return }
  try { Send-Jpeg '/api/monitoring/desktop/screenshot' ([byte[]](Get-ScreenJpeg 1280 55)) } catch {}
}

function Send-LiveFrame {
  try {
    if (Test-PrivateScreen) {
      Invoke-RestMethod -UseBasicParsing -Method Post -Uri ($Server + '/api/monitoring/desktop/history?hidden=1') -Headers @{ Authorization = 'Bearer ' + $Key } -TimeoutSec 10 | Out-Null
      $state.recordAt = [DateTime]::UtcNow
      return
    }
    $bytes = [byte[]](Get-ScreenJpeg 960 45)
    if ($bytes.Length -gt 280000) { $bytes = [byte[]](Get-ScreenJpeg 720 35) }
    Send-Jpeg '/api/monitoring/desktop/history' $bytes
    $state.liveAt = [DateTime]::UtcNow
    $state.recordAt = [DateTime]::UtcNow
  } catch {}
}

function Send-Activity {
  $now = [DateTime]::UtcNow
  $batch = @()
  if ($state.active) {
    foreach ($item in $items) {
      $batch += @{ app = $item.app; title = $item.title; website = $item.website; seconds = $item.seconds; ago = [int][Math]::Floor(($now - $item.end).TotalSeconds) }
    }
  }
  $body = ConvertTo-Json -InputObject @{ computer = $env:COMPUTERNAME; version = 4; items = $batch } -Depth 4 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($body)
  try {
    $reply = Invoke-RestMethod -UseBasicParsing -Method Post -Uri ($Server + '/api/monitoring/desktop') -Headers @{ Authorization = 'Bearer ' + $Key } -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 10
    if ($reply.removed) { Remove-Monitor; return }
    $items.Clear()
    $state.active = [bool]$reply.active
    $label = if ($state.active) { 'GG Work Monitor: recording activity' } else { 'GG Work Monitor: paused' }
    $tray.Text = $label
    $statusItem.Text = if ($state.active) { 'Recording activity' } else { [string]$reply.reason }
    $state.live = [bool]$reply.live
    $state.next = [DateTime]::UtcNow.AddSeconds([Math]::Max(5, [int]$reply.retry))
    if ($state.active -and $reply.screenshotDue) { Send-Screenshot }
    if ($state.active) { Send-LiveFrame }
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    if ($code -eq 400) { $items.Clear() }
    $state.next = [DateTime]::UtcNow.AddSeconds(30)
    $tray.Text = 'GG Work Monitor: reconnecting'
    $statusItem.Text = 'Reconnecting'
    # Stop collecting if the portal has been unreachable for a while.
    if ($items.Count -gt 0 -and ([DateTime]::UtcNow - $items[0].end).TotalSeconds -gt 120) { $items.Clear(); $state.active = $false }
  }
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Information
$tray.Text = 'GG Work Monitor'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$statusItem = $menu.Items.Add('Starting')
$statusItem.Enabled = $false
$open = $menu.Items.Add('Open portal')
$open.add_Click({ Start-Process ($Server + '/login') })
$quit = $menu.Items.Add('Exit GG Work Monitor')
$quit.add_Click({ $tray.Visible = $false; [System.Windows.Forms.Application]::Exit() })
$remove = $menu.Items.Add('Uninstall GG Work Monitor')
$remove.add_Click({
  if ([System.Windows.Forms.MessageBox]::Show('Uninstall GG Work Monitor from this computer?', 'GG Work Monitor', 'YesNo', 'Question') -eq 'Yes') { Remove-Monitor }
})
$tray.ContextMenuStrip = $menu
$tray.Visible = $true

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({
  try {
    $now = [DateTime]::UtcNow
    $elapsed = [int][Math]::Round(($now - $state.last).TotalSeconds)
    $state.last = $now
    if ($state.active -and $elapsed -ge 1 -and $elapsed -le 30) {
      try { Add-Sample $elapsed } catch {}
    }
    if ($now -ge $state.next) { Send-Activity }
    elseif ($state.active -and ($now - $state.recordAt).TotalSeconds -ge 5) { Send-LiveFrame }
  } catch {}
})
$timer.Start()
Send-Activity
try { [System.Windows.Forms.Application]::Run() } finally { $tray.Dispose(); $mutex.ReleaseMutex() }
`;

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; content: Buffer }[]) {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.content.length, 18);
    local.writeUInt32LE(file.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(file.content.length, 20);
    entry.writeUInt32LE(file.content.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, name, file.content);
    central.push(entry, name);
    offset += local.length + name.length + file.content.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const crlf = (text: string) => Buffer.from(text.replace(/\r?\n/g, "\r\n"), "utf8");

export function windowsAgentScript(server: string, key: string) {
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(server) || !/^[A-Za-z0-9_-]{40,}$/.test(key)) throw new Error("Invalid agent settings.");
  return SCRIPT.replace("__SERVER__", server).replace("__KEY__", key);
}

export function windowsAgentPackage(server: string, key: string) {
  return zip([
    {
      name: "Install GG Work Monitor.cmd",
      content: crlf(`@echo off
title GG Work Monitor
echo Starting GG Work Monitor...
echo.
if not exist "%~dp0GGWorkMonitor.ps1" (
  echo Extract this zip file first, then run Install GG Work Monitor again.
  echo.
  pause
  exit /b 1
)
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0GGWorkMonitor.ps1"
if errorlevel 1 (
  echo.
  echo GG Work Monitor did not start.
  echo If Windows Security blocked the file, download it again from the staff portal after this update.
  echo.
  pause
  exit /b 1
)
`),
    },
    { name: "GGWorkMonitor.ps1", content: crlf(windowsAgentScript(server, key)) },
    {
      name: "README.txt",
      content: crlf(`GG Work Monitor

1. Extract all files from this zip.
2. Double-click "Install GG Work Monitor.cmd".
3. If Windows shows a warning, choose More info and then Run anyway.
4. A setup window opens. Choose Yes to install.
If the black window closes or shows an error, extract the zip again and run the installer from the extracted folder.

After installation, monitoring continues while you work, including when the browser is closed, until you check out.
An icon near the clock shows whether activity is being recorded. Right-click it to exit or uninstall.
This download is linked to your account. Do not share it with anyone else. Install it once.
`),
    },
  ]);
}
