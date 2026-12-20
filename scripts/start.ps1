[CmdletBinding()]
param(
  [switch]$Console,
  [switch]$SkipUpdateCheck,
  [switch]$Loopback,
  [switch]$AfterUpdate,
  [switch]$WideWindow,
  [switch]$CurrentWindow,
  [string]$TerminalHandoff,
  [switch]$Supervised,
  [ValidateRange(0, 65535)][int]$RecoverPort = 0,
  [switch]$Dashboard = $true
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$script:OnWindows = [Environment]::OSVersion.Platform -eq 'Win32NT'
$script:launcherStarted = [DateTime]::UtcNow
$script:verificationSession = [Guid]::NewGuid().ToString('N')
$script:initialColumns = 132
$script:initialRows = 36
$script:screenActive = $false
$script:styledConsole = $false
$script:escape = [string][char]27
$script:checks = @('Project', 'Node', 'Python', 'Python packages', 'Chart packages', 'Local state')
$script:runner = [ordered]@{
  Version = 'Checking'; Latest = 'Checking'; Internet = 'Checking'; Update = 'Checking'; UpdateNotice = ''
  Project = 'Pending'; Node = 'Pending'; Python = 'Pending'
  'Python packages' = 'Pending'; 'Chart packages' = 'Pending'; 'Local state' = 'Pending'
  Server = 'Starting'; ServerPid = $null; ServerSince = $null
  NodePath = $null; PythonPath = $null; Branch = ''; ChartVersion = ''; LocalUrl = ''
}
$script:pendingUpdate = $null
$script:ignoredProduction = $null
$script:productionCheckInterval = [TimeSpan]::FromMinutes(5)
$script:updateProgress = @{ Stage = ''; Complete = 0; Download = -1 }
$script:setupProgress = $null
$script:preparing = $true
$script:health = @()
$script:healthUpgrades = @()
$script:internetClient = $null
$script:connectionLostAt = $null
$script:connectionLossTonePlayed = $false
$script:activity = [Collections.Generic.List[object]]::new()
if ($AfterUpdate) {
  $previousActivity = Get-Variable -Name TradingBotLauncherRestartActivity -ValueOnly -ErrorAction SilentlyContinue
  if ($previousActivity) { $script:activity.AddRange([object[]]$previousActivity) }
}
$script:activitySnapshot = $null
$script:addresses = @('Waiting for the Chart server')
$script:openedBrowserUrl = ''
$script:stableChartPort = $RecoverPort
$script:lastServerReadyAt = $null
$script:supervisorStatus = $null
$script:launcherResources = $null
$script:controls = 'Ctrl+C  Stop'
$script:processView = $null
$script:stopSignal = $null
$script:screenView = @{
  Mode = 'Activity'; Offset = 0; Size = ''; Previous = @(); RepaintAt = $null
  LastEvents = @(); History = $null; PageRows = 1; MaxOffset = 0; JumpToStart = $false
}

$Root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$ChartRoot = Join-Path $Root 'apps\chart'
$ViteCommand = Join-Path $ChartRoot 'node_modules\vite\bin\vite.js'
$LocalStateRoot = $null
$env:PYTHONDONTWRITEBYTECODE = '1'

# Runtime dependencies used by the maintained Python engine.
$PythonPackages = @('orjson', 'tzdata')

# Required runtime entry points. Python module validation also discovers the
# current bridge and pipeline contents beneath their owning directories.
$EngineEntryPoints = @(
  'engine\bridge\trading_pipeline.py',
  'engine\bridge\live_pipeline.py'
)

$PythonPackageFiles = @(
  'engine\__init__.py',
  'engine\pipeline\__init__.py'
)

$ChartFiles = @(
  'apps\chart\package.json',
  'apps\chart\package-lock.json',
  'apps\chart\vite.config.js',
  'apps\chart\server\local-state-paths.js',
  'apps\chart\scripts\dev-server.mjs'
)

# Run the app's Vite configuration in Node. Emit the actual bound port only
# after the chart page responds, including when Vite moves off its usual port.
$ServerProgram = @'
import { createServer } from 'vite';
import { createInterface } from 'node:readline';
const requestedPort = Number(process.argv.find(arg => arg.startsWith('--port='))?.slice(7));
async function listen(host) {
  const instance = await createServer({ configLoader: 'native', server: {
    host, ...(requestedPort ? { port: requestedPort, strictPort: true } : {}),
  } });
  try {
    await instance.listen();
    return instance;
  } catch (error) {
    await instance.close();
    throw error;
  }
}
const loopback = process.argv.includes('--loopback');
let server;
try {
  server = await listen(loopback ? '127.0.0.1' : '::');
} catch (error) {
  if (loopback || !['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EPROTONOSUPPORT'].includes(error.code)) throw error;
  console.log('IPv6 is unavailable. Listening on all IPv4 interfaces.');
  server = await listen('0.0.0.0');
}
try {
  const { port } = server.httpServer.address();
  const page = await fetch(`http://127.0.0.1:${port}/`, {
    signal: AbortSignal.timeout(15_000),
  });
  await page.text();
  if (!page.ok) throw new Error(`TradingBot returned HTTP ${page.status} during startup.`);
  process.stdin.once('end', () => {
    server.close().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  });
  const launcherMessages = createInterface({ input: process.stdin, terminal: false });
  launcherMessages.on('line', line => {
    try { process.emit('tradingbot:launcher-diagnostic', JSON.parse(line)); }
    catch (error) { console.error('Could not read a launcher diagnostic:', error.message); }
  });
  console.log(`TRADINGBOT_VITE_READY ${port}`);
} catch (error) {
  await server.close();
  throw error;
}
'@

function Get-LauncherAddresses([int]$Port) {
  '{0,-5}  {1}' -f 'Local', "http://localhost:$Port/"
  if ($Loopback) { return }
  foreach ($adapter in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Sort-Object Name) {
    if ($adapter.OperationalStatus -ne 'Up' -or $adapter.NetworkInterfaceType -eq 'Loopback') { continue }
    try { $unicast = $adapter.GetIPProperties().UnicastAddresses }
    catch [Net.NetworkInformation.NetworkInformationException] { continue }
    foreach ($entry in $unicast) {
      $ip = $entry.Address
      if ($ip.AddressFamily -ne 'InterNetwork' -or [Net.IPAddress]::IsLoopback($ip)) { continue }
      '{0,-5}  {1,-30}  {2}' -f 'LAN', "http://${ip}:$Port/", $adapter.Name
    }
  }
}

function Get-LauncherShortcutRows([string]$Controls, [int]$Width) {
  if ($Controls -ne 'Server') { return $Controls }

  if ($script:screenView.Mode -eq 'Health') {
    $keys = @('[U] Update dependencies', '[H] Back')
  } elseif ($script:screenView.Mode -eq 'Details') {
    $keys = @('[D] Back', '[Up/Down] Scroll', '[PgUp/PgDn] Page', '[Home/End] Jump')
  } else {
    $keys = @('[U] Update')
    if ($script:runner.UpdateNotice -eq 'UPDATE AVAILABLE') { $keys += '[Esc] Ignore' }
    $keys += @('[R] Restart', '[D] Details', '[E] Issues', '[H] Health')
  }
  if ($script:OnWindows) { $keys += '[K] Kill All' }
  $separator = '  '
  # Preserve the original single-row footer where all shortcuts fit.
  if (($keys -join $separator).Length -gt $Width -and $keys[-1] -eq '[K] Kill All') {
    $compact = @($keys | ForEach-Object { if ($_ -eq '[K] Kill All') { '[K] Kill' } else { $_ } })
    if (($compact -join ' ').Length -le $Width) { $keys = $compact; $separator = ' ' }
  }
  $line = ''
  foreach ($key in $keys) {
    if ($line -and ($line.Length + $key.Length + $separator.Length -gt $Width)) { $line; $line = '' }
    if ($line) { $line += $separator }
    $line += $key
  }
  $line
}

function Format-LauncherProgress([string]$Label, [int]$Percent, [string]$Description) {
  $filled = [int][Math]::Floor($Percent / 5)
  $bar = ('=' * $filled) + ('.' * (20 - $filled))
  return '  {0,-9}[{1}]  {2}%  {3}' -f $Label, $bar, $Percent, $Description
}

function New-LauncherRow([int]$Width, [string[]]$Cells) {
  $text = [Text.StringBuilder]::new()
  $parts = [Collections.Generic.List[object]]::new()
  for ($index = 0; $index -lt $Cells.Count - 1; $index += 2) {
    $remaining = $Width - $text.Length
    if ($remaining -le 0) { break }
    $value = $Cells[$index + 1]
    if (-not $value) { continue }
    if ($value.Length -gt $remaining) { $value = $value.Substring(0, $remaining) }
    [void]$text.Append($value)
    $parts.Add(@{ Tone = $Cells[$index]; Text = $value })
  }
  return @{ Text = $text.ToString(); Parts = $parts }
}

function New-LauncherPanelRow([int]$Width, [string[]]$Cells) {
  $body = New-LauncherRow ($Width - 4) $Cells
  $padding = ' ' * ($Width - 4 - $body.Text.Length)
  return @{
    Text = "$([char]0x2502) $($body.Text)$padding $([char]0x2502)"
    Parts = @(@{ Tone = 'Border'; Text = "$([char]0x2502) " }) + @($body.Parts.ToArray()) +
      @(@{ Tone = 'Border'; Text = "$padding $([char]0x2502)" })
  }
}

function New-LauncherPanelTop([int]$Width, [string]$Title, [string]$Status, [string]$StatusTone = 'Muted', [switch]$Regular) {
  $rule = [string][char]0x2500
  $left = " $Title "
  $right = if ($Status) { " $Status " } else { '' }
  $available = $Width - $left.Length - 6
  if ($right.Length -gt $available) { $right = '' }
  $fill = $rule * ($Width - 5 - $left.Length - $right.Length)
  $titleTone = if ($Regular) { 'Accent' } else { 'Heading' }
  return New-LauncherRow $Width @('Border', "$([char]0x250C)$rule$rule", $titleTone, $left,
    'Border', $fill, $StatusTone, $right, 'Border', "$rule$([char]0x2510)")
}

function New-LauncherPanelBottom([int]$Width) {
  $rule = ([string][char]0x2500) * ($Width - 2)
  return New-LauncherRow $Width @('Border', "$([char]0x2514)$rule$([char]0x2518)")
}

function Get-LauncherDetailsLines([int]$Width, [string[]]$Addresses) {
  $usage = $script:launcherResources
  $cpu = if ($null -ne $usage.Cpu) { '{0:0.0}% of all logical processors' -f $usage.Cpu } else { 'Waiting for sample' }
  $ram = if ($usage.Total -gt 0) { '{0:0.00} / {1:0.0} GiB ({2:0.0}%)' -f $usage.Ram, $usage.Total, $usage.RamPercent }
    elseif ($usage) { '{0:0.00} GiB resident' -f $usage.Ram } else { 'Waiting for sample' }
  $sections = [ordered]@{
    'Chart service' = [ordered]@{
      'Chart status' = $script:runner.Server
      'Chart PID' = $script:runner.ServerPid
      'Uptime' = Get-LauncherUptime
      'Bound port' = $(if ($script:runner.LocalUrl) { ([uri]$script:runner.LocalUrl).Port })
      'Local URL' = $script:runner.LocalUrl
      'Listen scope' = $(if ($Loopback) { 'Loopback only' } else { 'All active interfaces' })
      'Chart version' = $script:runner.ChartVersion
    }
    'Project and release' = [ordered]@{
      'Project' = $Root
      'Chart path' = $ChartRoot
      'Local state' = $script:LocalStateRoot
      'Checkout' = $script:runner.Branch
      'Installed release' = $script:runner.Version
      'Installed commit' = $script:runner.SourceCommit
      'Installed snapshot prepared' = $script:runner.InstalledPreparedAt
      'GitHub production' = $script:runner.Latest
      'Production commit' = $script:runner.ProductionCommit
      'Production snapshot prepared' = $script:runner.ProductionPreparedAt
      'Production Chart version' = $script:runner.ProductionChartVersion
    }
    'Network' = [ordered]@{ 'Internet' = $script:runner.Internet }
    'Resource usage' = [ordered]@{ 'CPU' = $cpu; 'Resident RAM' = $ram; 'Last sample' = $usage.SampleTime }
    'Runtimes and checks' = [ordered]@{
      'Operating system' = [Environment]::OSVersion.VersionString
      'PowerShell' = "$($PSVersionTable.PSVersion) ($([IntPtr]::Size * 8)-bit)"
      'Terminal viewport' = $script:screenView.Size
      'Node executable' = $script:runner.NodePath
      'npm executable' = $script:runner.NpmPath
      'Python executable' = $script:runner.PythonPath
    }
  }
  foreach ($address in $Addresses) {
    if ($address -match '^(Local|LAN)\s+(\S+)(?:\s+(.+))?$') {
      $name = if ($Matches[1] -eq 'Local') { 'Local endpoint' } else { $Matches[3] }
      if (-not $name) { $name = 'IPv4 endpoint' }
      if ($sections.Network.Contains($name)) { $name = "$name ($($Matches[2]))" }
      $sections.Network[$name] = $Matches[2]
    }
  }
  foreach ($check in $script:checks) { $sections['Runtimes and checks'][$check] = $script:runner[$check] }

  $firstSection = $true
  foreach ($section in $sections.GetEnumerator()) {
    if (-not $firstSection) { @{ Cells = @() } }
    $firstSection = $false
    @{ Cells = @('Accent', $section.Key) }
    foreach ($field in $section.Value.GetEnumerator()) {
      $value = if ($null -ne $field.Value -and [string]$field.Value) { [string]$field.Value } else { '-' }
      $label = [string]$field.Key
      $labelWidth = [Math]::Min(20, $Width - 16)
      if ($label.Length -gt $labelWidth - 2) {
        @{ Cells = @('Muted', $label) }
        foreach ($line in Get-LauncherActivityLines @($value) $Width 'Plain' @()) { $line }
        continue
      }
      $prefix = "$($label.PadRight($labelWidth))  "
      foreach ($line in Get-LauncherActivityLines @($value) ($Width - $prefix.Length) 'Plain' @()) {
        @{ Cells = @('Muted', $prefix) + $line.Cells }
        $prefix = ' ' * $prefix.Length
      }
    }
  }
}

function Get-LauncherActivityLines([object[]]$Events, [int]$Width, [string]$Mode, [string[]]$Addresses) {
  if ($Mode -eq 'Health') {
    $productionState = if ($script:runner.UpdateNotice) { 'Update' }
      elseif ($script:runner.Latest -in @('Checking', 'Skipped')) { 'Pending' }
      elseif ($script:runner.Latest -eq 'Unavailable') { 'Failed' } else { 'Ready' }
    $healthRows = @($script:health) + @(@{ Name = 'GitHub production'; Category = 'Project'; Status = $productionState
      Detail = "$($script:runner.Latest) | $($script:runner.Update)" })
    $category = ''
    foreach ($entry in @($healthRows | Where-Object Category -ne 'Project') + @($healthRows | Where-Object Category -eq 'Project')) {
      $group = if ($entry.Category -eq 'Project') { 'Project checks' } else { 'Dependencies' }
      if ($group -ne $category) {
        @{ Cells = @('Accent', $group) }
        $category = $group
      }
      $tone, $mark = switch ($entry.Status) {
        'Ready' { 'LogOk'; [string][char]0x2713 }
        'Update' { 'Caution'; [string][char]0x2191 }
        'Failed' { 'LogError'; [string][char]0x2717 }
        default { 'Muted'; '-' }
      }
      $name = $entry.Name.PadRight(19)
      if ($name.Length + $entry.Detail.Length + 9 -le $Width) {
        @{ Cells = @($tone, "$mark  $name  ", $tone, $entry.Detail) }
      } else {
        @{ Cells = @($tone, "$mark  $($entry.Name)") }
        foreach ($line in Get-LauncherActivityLines @($entry.Detail) $Width 'Plain' @()) {
          @{ Cells = @($tone, $line.Cells[-1]) }
        }
      }
    }
    return
  }
  if ($Mode -eq 'Details') {
    Get-LauncherDetailsLines $Width $Addresses
    return
  }
  if ($Mode -eq 'Issues') {
    $Events = @($Events | Where-Object { $_ -is [hashtable] -and $_.IsIssue })
  }
  $prefix = if ($Mode -eq 'Plain') { 0 } elseif ($Width -ge 47) { 17 } else { 7 }
  $messageWidth = $Width - 4 - $prefix
  $lastBucket = ''
  foreach ($event in $Events) {
    $message = if ($event -is [string]) { $event } else { [string]$event.Text }
    if (-not $message) { continue }
    $level = if ($event -is [hashtable] -and $event.Level) { $event.Level } else { 'INFO' }
    $tone = switch ($level) { 'OK' { 'LogOk' } 'WARN' { 'LogWarn' } 'ERROR' { 'LogError' } default { 'LogInfo' } }
    $time = if ($event -is [hashtable]) { [string]$event.Time } else { '' }
    if ($prefix -and $time -match '^([0-9]{2}):([0-9]{2}):[0-9]{2}$') {
      $bucket = "$($Matches[1]):$([Math]::Floor([int]$Matches[2] / 5))"
      if ($lastBucket -and $bucket -ne $lastBucket) { @{ Cells = @() } }
      $lastBucket = $bucket
    }
    $first = $true
    while ($message.Length) {
      $length = [Math]::Min($messageWidth, $message.Length)
      if ($length -lt $message.Length) {
        $space = $message.LastIndexOf(' ', $length)
        if ($space -ge ($messageWidth / 2)) { $length = $space }
      }
      $cells = @()
      if ($prefix -eq 17 -and $first) { $cells += @($tone, ('{0,-10}' -f $time)) }
      if ($prefix -and $first) { $cells += @($tone, ('{0,-7}' -f $level)) }
      if ($prefix -and -not $first) { $cells += @($tone, (' ' * $prefix)) }
      $cells += @($tone, $message.Substring(0, $length))
      @{ Cells = $cells }
      $message = $message.Substring($length).TrimStart()
      $first = $false
    }
  }
}

function Get-LauncherUptime([switch]$Launcher) {
  $start = if ($Launcher) { $script:launcherStarted } else { $script:runner.ServerSince }
  if (-not $start) { return }
  $elapsed = [DateTime]::UtcNow - $start
  return '{0:00}:{1:00}:{2:00}' -f [Math]::Floor($elapsed.TotalHours), $elapsed.Minutes, $elapsed.Seconds
}

function Get-LauncherResourceSnapshot {
  param([int]$LauncherId, [int]$ServerId, [bool]$OnWindows, [bool]$IncludeTotal)

  $ErrorActionPreference = 'Stop'
  $children = @{}
  $total = 0L
  if ($OnWindows) {
    foreach ($process in Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId -OperationTimeoutSec 3) {
      $parentId = [int]$process.ParentProcessId
      if (-not $children.ContainsKey($parentId)) { $children[$parentId] = [Collections.Generic.List[int]]::new() }
      $children[$parentId].Add([int]$process.ProcessId)
    }
    if ($IncludeTotal) {
      $total = [long](Get-CimInstance Win32_OperatingSystem -Property TotalVisibleMemorySize -OperationTimeoutSec 3).TotalVisibleMemorySize * 1KB
    }
  } else {
    $processList = (Get-Command ps -CommandType Application).Source
    foreach ($line in & $processList -eo 'pid=,ppid=') {
      if ($line -notmatch '^\s*(\d+)\s+(\d+)\s*$') { continue }
      $parentId = [int]$Matches[2]
      if (-not $children.ContainsKey($parentId)) { $children[$parentId] = [Collections.Generic.List[int]]::new() }
      $children[$parentId].Add([int]$Matches[1])
    }
    if ($IncludeTotal -and (Test-Path -LiteralPath '/proc/meminfo')) {
      $memoryLine = (Select-String -LiteralPath '/proc/meminfo' -Pattern '^MemTotal:\s+(\d+)\s+kB' | Select-Object -First 1)
      if ($memoryLine) { $total = [long]$memoryLine.Matches[0].Groups[1].Value * 1KB }
    }
  }
  $pending = [Collections.Generic.Queue[int]]::new()
  $ids = [Collections.Generic.HashSet[int]]::new()
  [void]$ids.Add($LauncherId)
  $pending.Enqueue($ServerId)
  while ($pending.Count) {
    $currentId = $pending.Dequeue()
    if (-not $ids.Add($currentId)) { continue }
    foreach ($childId in $children[$currentId]) { $pending.Enqueue($childId) }
  }
  $at = [Diagnostics.Stopwatch]::GetTimestamp()
  $utc = [DateTime]::UtcNow
  $cpuTimes = @{}
  $workingSet = 0L
  foreach ($processId in $ids) {
    $process = $null
    try {
      $process = [Diagnostics.Process]::GetProcessById($processId)
      $started = $process.StartTime.ToUniversalTime().Ticks
      $workingSet += $process.WorkingSet64
      $cpuTimes["${processId}:$started"] = $process.TotalProcessorTime.TotalSeconds
    } catch [ArgumentException], [InvalidOperationException], [ComponentModel.Win32Exception] {
      # Short-lived workers may exit between enumeration and measurement.
    } finally {
      if ($process) { $process.Dispose() }
    }
  }
  [pscustomobject]@{ At = $at; Utc = $utc; Cpu = $cpuTimes; Bytes = $workingSet; Total = $total }
}

function Get-LauncherResourceUsage($Previous, $Current, [long]$Total, [int]$ProcessorCount = [Environment]::ProcessorCount) {
  $cpu = $null
  if ($Previous -and $Current.At -gt $Previous.At) {
    $elapsed = ($Current.At - $Previous.At) / [double][Diagnostics.Stopwatch]::Frequency
    $seconds = 0.0
    foreach ($key in $Current.Cpu.Keys) {
      if ($Previous.Cpu.ContainsKey($key)) {
        $seconds += [Math]::Max(0.0, $Current.Cpu[$key] - $Previous.Cpu[$key])
      } elseif ([long]$key.Split(':')[1] -ge $Previous.Utc.Ticks) {
        $seconds += $Current.Cpu[$key]
      }
    }
    $cpu = [Math]::Min(100.0, 100 * $seconds / ($elapsed * $ProcessorCount))
  }
  $ramPercent = if ($Total -gt 0) { 100 * $Current.Bytes / $Total }
  $sampleTime = if ($Current.Utc) { $Current.Utc.ToLocalTime().ToString('HH:mm:ss') }
  return @{ Cpu = $cpu; Ram = $Current.Bytes / 1GB; Total = $Total / 1GB; RamPercent = $ramPercent; SampleTime = $sampleTime }
}

function Get-LauncherResourceRows([int]$Width, [switch]$Compact) {
  $usage = $script:launcherResources
  $cpuText = if ($null -ne $usage.Cpu) { '{0:0.0}%' -f $usage.Cpu } else { '...' }
  $ramText = if ($usage) { '{0:0.00} GiB' -f $usage.Ram } else { '...' }
  $fraction = if ($null -ne $usage.RamPercent) { ' ({0:0.0}%)' -f $usage.RamPercent } else { '' }
  if ($Compact) {
    if ($Width -lt 38 -and $usage) {
      if ($null -ne $usage.Cpu) { $cpuText = '{0:0}%' -f $usage.Cpu }
      $ramText = '{0:0.0}G' -f $usage.Ram
      if ($null -ne $usage.RamPercent) { $fraction = ' ({0:0}%)' -f $usage.RamPercent }
    }
    New-LauncherRow $Width @('AddressLabel','  CPU ', 'Network',$cpuText, 'AddressLabel','  RAM ', 'Network',"$ramText$fraction")
    return
  }
  New-LauncherPanelTop $Width 'RESOURCES'
  New-LauncherPanelRow $Width @()
  New-LauncherPanelRow $Width @('AddressLabel','CPU   ', 'Network',$cpuText)
  if ($usage.Total -gt 0 -and $Width -ge 38) { $ramText = '{0:0.00} / {1:0.0} GiB' -f $usage.Ram, $usage.Total }
  New-LauncherPanelRow $Width @('AddressLabel','RAM   ', 'Network',$ramText, 'Network',$fraction)
  New-LauncherPanelBottom $Width
}

function Get-LauncherNetworkRows([int]$Width, [string[]]$Endpoints, [int]$Shown) {
  $remaining = $Endpoints.Count - $Shown
  $note = if ($remaining -gt 0) { "+$remaining in Details" } else { 'IPv4' }
  New-LauncherPanelTop $Width 'NETWORK' $note $(if ($remaining -gt 0) { 'Muted' } else { 'AddressLabel' })
  foreach ($address in $Endpoints | Select-Object -First $Shown) {
    if ($address -notmatch '^(Local|LAN)\s+(\S+)(?:\s+(.+))?$') { continue }
    $endpoint, $adapter = $Matches[2], $Matches[3]
    $label = if ($Matches[1] -eq 'Local') { 'Local' } else { 'IPv4' }
    $endpointColumn = if ($adapter -and $Width -ge 60) { $endpoint.PadRight(27) } else { $endpoint }
    $adapterColumn = if ($adapter) { "  $adapter" } else { '' }
    New-LauncherPanelRow $Width @('AddressLabel',('{0,-6}' -f $label), 'Address',$endpointColumn, 'Address',$adapterColumn)
  }
  New-LauncherPanelBottom $Width
}

function Get-LauncherClockText {
  $now = [DateTime]::Now
  $invariant = [Globalization.CultureInfo]::InvariantCulture
  $date = $now.ToString('yyyy/MM/dd', $invariant)
  $time = $now.ToString('HH:mm:ss', $invariant)
  return "$date   $time"
}

function Join-LauncherPanels([int]$LeftWidth, [int]$RightWidth, [object[]]$Left, [object[]]$Right) {
  $height = [Math]::Max($Left.Count, $Right.Count)
  for ($i = 0; $i -lt $height; $i++) {
    $leftRow = if ($i -eq $height - 1) { $Left[-1] } elseif ($i -lt $Left.Count - 1) { $Left[$i] }
      else { New-LauncherPanelRow $LeftWidth @() }
    $rightRow = if ($i -eq $height - 1) { $Right[-1] } elseif ($i -lt $Right.Count - 1) { $Right[$i] }
      else { New-LauncherPanelRow $RightWidth @() }
    @{
      Text = "$($leftRow.Text) $($rightRow.Text)"
      Parts = [object[]]$leftRow.Parts + @(@{ Tone = 'Muted'; Text = ' ' }) + [object[]]$rightRow.Parts
    }
  }
}

function New-LauncherFooterRow([int]$Width, [string]$Shortcut, [switch]$ShowClock) {
  $cells = @('Muted', '  ')
  foreach ($part in [regex]::Split($Shortcut, '(\[[^\]]+\])')) {
    $tone = if ($part.StartsWith('[')) { 'Controls' } else { 'Muted' }
    $cells += @($tone, $part)
  }
  if ($ShowClock) {
    $clock = Get-LauncherClockText
    $padding = $Width - $Shortcut.Length - $clock.Length - 4
    if ($padding -ge 2) { $cells += @('Muted', (' ' * $padding), 'Clock', "$clock  ") }
  }
  New-LauncherRow $Width $cells
}

function Get-LauncherProgressRows([int]$Width) {
  $bars = @()
  if ($script:updateProgress.Stage) {
    $bars += @{ Label = 'Update'; Percent = $script:updateProgress.Complete; Stage = $script:updateProgress.Stage
      Failed = $script:updateProgress.Stage -match 'failed|deferred|with \d+ errors' }
    if ($script:updateProgress.Download -ge 0 -and $script:updateProgress.Complete -lt 50) {
      $bars += @{ Label = 'Download'; Percent = $script:updateProgress.Download; Stage = 'ZIP archives' }
    }
  }
  if ($script:setupProgress) { $bars += $script:setupProgress }
  foreach ($bar in $bars) {
    $length = if ($Width -ge 68) { 20 } elseif ($Width -ge 44) { 10 } else { 5 }
    $filled = [int][Math]::Floor($bar.Percent * $length / 100)
    $tone = if ($bar.Failed) { 'LogError' } elseif ($bar.Percent -eq 100) { 'LogOk' } else { 'Accent' }
    New-LauncherPanelRow $Width @('Muted', ('{0,-10}[' -f $bar.Label), $tone, ('=' * $filled),
      'Border', ('-' * ($length - $filled)), 'Muted', ']', $tone, ('{0,4}%  ' -f $bar.Percent), 'Text', $bar.Stage)
  }
}

function Get-LauncherBanner([int]$Width, [string]$Page) {
  $brand = if ($Page) { "  TradingBot > $Page  " } else { '  TradingBot  ' }
  $state = [string]$script:runner.Server
  $tone = switch ($state) { 'Ready' { 'Success' } 'Failed' { 'Danger' } default { 'Warning' } }
  $status = "CHART [$($state.ToUpperInvariant())]"
  $runtime = "PID $PID  |  Uptime $(Get-LauncherUptime -Launcher)"
  $cells = @('Brand', $brand)
  $room = $Width - $brand.Length
  if ($room -ge ($status.Length + $runtime.Length + 6)) {
    $padding = ' ' * ($room - $status.Length - $runtime.Length - 5)
    $cells += @('Bar', $padding, "Bar$tone", $status, 'BarMuted', "   $runtime  ")
  } elseif ($room -ge $runtime.Length + 2) {
    $cells += @('Bar', (' ' * ($room - $runtime.Length - 1)), 'BarMuted', "$runtime ")
  } elseif ($room -gt 0) {
    $cells += @('Bar', (' ' * $room))
  }
  New-LauncherRow $Width $cells
  if ($Width -ge $runtime.Length + 2 -and $room -lt $runtime.Length + 2) {
    $padding = ' ' * ($Width - $runtime.Length - 2)
    New-LauncherRow $Width @('BarMuted', "  $runtime", 'Bar', $padding)
  }
}

function Get-LauncherLayout([int]$Rows, [string[]]$Addresses, [object[]]$Events, [string]$Controls, [int]$Width = 80) {
  $width = $Width - 1
  if ($script:screenView.Mode -eq 'Processes' -and $script:processView) {
    if ($width -ge 28 -and $Rows -ge 8) { Get-LauncherProcessLayout $width $Rows }
    else {
      Get-LauncherBanner $width 'Kill All'
      New-LauncherRow $width @('Text', 'Resize for list')
      New-LauncherRow $width @('Muted', '[Esc] Back')
    }
    return
  }
  $state = [string]$script:runner.Server
  $stateTone = switch ($state) { 'Ready' { 'Success' } 'Failed' { 'Danger' } default { 'Warning' } }
  if ($width -lt 28 -or $Rows -lt 12) {
    Get-LauncherBanner $width
    New-LauncherRow $width @($stateTone, "Chart  $state")
    New-LauncherRow $width @('Muted', "PID $PID")
    New-LauncherRow $width @('Muted', "Uptime $(Get-LauncherUptime -Launcher)")
    New-LauncherRow $width @('Muted', 'Resize for dashboard')
    if ($state -eq 'Monitor') { New-LauncherRow $width @('Text', '[K] Kill All') }
    else { New-LauncherRow $width @('Text', '[U] Update') }
    return
  }

  $header = [Collections.Generic.List[object]]::new()
  $page = if ($script:screenView.Mode -ne 'Activity') { $script:screenView.Mode }
  $header.AddRange([object[]]@(Get-LauncherBanner $width $page))
  if ($Rows -ge 18) { $header.Add((New-LauncherRow $width @())) }
  if (-not $script:preparing) {
  $connectionTone = switch ($script:runner.Internet) {
    'Online' { 'Success' }
    { $_ -in @('Offline', 'Disconnected') } { 'Danger' }
    default { 'Muted' }
  }
  $connection = if ($width -ge 60) { "Connection: $($script:runner.Internet)" } else { $script:runner.Internet }
  $header.Add((New-LauncherPanelTop $width 'RELEASE' $connection $connectionTone))
  $productionLabelTone = if ($script:runner.UpdateNotice) { 'Danger' } else { 'AddressLabel' }
  $productionVersionTone = if ($script:runner.UpdateNotice) { 'Danger' } else { 'ReleaseValue' }
  $production = @(if ($script:runner.UpdateNotice) { 'Danger'; '[!] ' })
  $production += @($productionVersionTone, [string]$script:runner.Latest)
  $readyChecks = @($script:checks | Where-Object { $script:runner[$_] -match '^(Ready|Node |Python )' }).Count
  $checks = "$readyChecks/$($script:checks.Count) ready"
  $checksTone = if ($readyChecks -eq $script:checks.Count) { 'Success' } else { 'Muted' }
  $checkoutLabel = 'production'

  if ($width -ge 68) {
    $leftWidth = [int][Math]::Floor(($width - 5) / 2)
    $installed = [string]$script:runner.Version
    if ($installed.Length -gt ($leftWidth - 12)) { $installed = $installed.Substring(0, ($leftWidth - 12)) }
    $header.Add((New-LauncherPanelRow $width (@('AddressLabel','Installed   ', 'ReleaseValue',$installed.PadRight($leftWidth - 12),
      $productionLabelTone,'GitHub production  ') + $production)))
    $header.Add((New-LauncherPanelRow $width @('AddressLabel','Checkout    ', 'ReleaseValue',$checkoutLabel.PadRight($leftWidth - 12),
      'AddressLabel','Preflight          ', $checksTone,$checks)))
  } else {
    $header.Add((New-LauncherPanelRow $width @('AddressLabel','Installed   ', 'ReleaseValue',$script:runner.Version)))
    $header.Add((New-LauncherPanelRow $width (@($productionLabelTone,'Production  ') + $production)))
    if ($Rows -ge 18) { $header.Add((New-LauncherPanelRow $width @('AddressLabel','Checkout    ', 'ReleaseValue',$checkoutLabel))) }
    if ($Rows -ge 16) {
      $header.Add((New-LauncherPanelRow $width @('AddressLabel','Preflight   ', $checksTone,$checks)))
    }
  }
  $header.Add((New-LauncherPanelBottom $width))
  if ($Rows -ge 25 -or ($Rows -ge 22 -and $width -ge 107)) {
    $header.Add((New-LauncherRow $width @()))
  }
  }

  $mode = $script:screenView.Mode
  $progress = @(if ($mode -eq 'Activity') { Get-LauncherProgressRows $width })
  $footer = [Collections.Generic.List[object]]::new()
  $shortcutBudget = [Math]::Max(1, $Rows - $header.Count - 4 - $progress.Count)
  $viewControls = if ($mode -eq 'Activity') { $Controls } else {
    $update = if ($mode -eq 'Health') { '  [U] Update dependencies' }
    "[Esc] Back  [Up/Down] Scroll$update"
  }
  $shortcutWidth = if ($width -ge 60) { $width - 27 } else { $width - 2 }
  $shortcuts = @(Get-LauncherShortcutRows $viewControls $shortcutWidth | Select-Object -First $shortcutBudget)
  $footerBudget = $Rows - $header.Count - $shortcuts.Count - 3 - $progress.Count
  $sideBySide = $width -ge 107
  if (-not $script:preparing) {
  if (($Rows -ge 25 -or $sideBySide -and $Rows -ge 22) -and $footerBudget -ge 10) {
    $footer.Add((New-LauncherRow $width @()))
    $footerBudget--
  }
  $endpoints = @($Addresses | Where-Object { $_ -match '^(Local|LAN)\s+' })
  $showResources = $state -eq 'Ready'
  $minimumFooter = if ($sideBySide) { 6 } elseif ($Rows -ge 24 -and $endpoints.Count -ge 4) { 11 } else { 10 }
  if ($footerBudget -gt $minimumFooter) {
    $activityReserve = [Math]::Max(0, [int][Math]::Floor($Rows / 3) - 3)
    $footerBudget -= [Math]::Min($activityReserve, $footerBudget - $minimumFooter)
  }
  if ($showResources -and $endpoints.Count -and $sideBySide -and $footerBudget -ge $minimumFooter) {
    $resourceWidth = [Math]::Max(38, [int][Math]::Floor($width / 3))
    $networkWidth = $width - $resourceWidth - 1
    $shown = [Math]::Min($endpoints.Count, $footerBudget - 2)
    $network = @(Get-LauncherNetworkRows $networkWidth $endpoints $shown)
    $resourcePanel = @(Get-LauncherResourceRows $resourceWidth)
    $footer.AddRange([object[]]@(Join-LauncherPanels $networkWidth $resourceWidth $network $resourcePanel))
  } elseif ($showResources -and $endpoints.Count -and $footerBudget -ge 10) {
    $shown = [Math]::Min($endpoints.Count, $footerBudget - 7)
    $footer.AddRange([object[]]@(Get-LauncherNetworkRows $width $endpoints $shown))
    if ($footerBudget -gt $shown + 7) { $footer.Add((New-LauncherRow $width @())) }
    $footer.AddRange([object[]]@(Get-LauncherResourceRows $width))
  } elseif ($footerBudget -ge 1) {
    $endpoint = if ($endpoints.Count) { $endpoints[0] -replace '^Local\s+', '' } else { 'Waiting for Chart' }
    $note = if ($endpoints.Count -gt 1) { "  +$($endpoints.Count - 1) in Details" } else { '' }
    $footer.Add((New-LauncherRow $width @('AddressLabel','  Local  ', 'Address',$endpoint, 'Muted',$note)))
    if ($showResources -and $footerBudget -ge 2) { $footer.Add((Get-LauncherResourceRows $width -Compact)) }
  }
  if ($Rows -ge 25 -and $footer.Count -and $footer.Count -lt ($Rows - $header.Count - $shortcuts.Count - $progress.Count - 4)) {
    $footer.Add((New-LauncherRow $width @()))
  }
  }
  for ($index = 0; $index -lt $shortcuts.Count; $index++) {
    $footer.Add((New-LauncherFooterRow $width $shortcuts[$index] -ShowClock:($index -eq $shortcuts.Count - 1)))
  }

  $activityTitle = switch ($mode) { 'Details' { 'DETAILS' } 'Health' { 'HEALTH' } 'Issues' { 'ISSUES' } default { 'ACTIVITY' } }
  $script:screenView.LastEvents = $Events
  $items = $Events
  if ($null -ne $script:screenView.History) { $items = $script:screenView.History }
  $contentHeight = [Math]::Max(1, $Rows - $header.Count - $footer.Count - 2 - $progress.Count)
  $tableHeader = $contentHeight -ge 5 -and $mode -in @('Activity', 'Issues') -and $width -ge 47
  $visibleCount = if ($tableHeader) { $contentHeight - 2 } else { $contentHeight }
  $cache = $script:screenView.ActivityRows
  if ($mode -notin @('Details', 'Health') -and $cache.Width -eq $width -and $cache.Mode -eq $mode -and
    [object]::ReferenceEquals($items, $cache.Items)) {
    $lines = $cache.Lines
  } else {
    $lines = @(Get-LauncherActivityLines $items $width $mode $Addresses)
    $script:screenView.ActivityRows = @{ Width = $width; Mode = $mode; Items = $items; Lines = $lines }
  }
  $script:screenView.PageRows = $visibleCount
  $script:screenView.MaxOffset = [Math]::Max(0, $lines.Count - $visibleCount)
  if ($null -ne $script:screenView.History -and -not $script:screenView.MaxOffset) {
    $script:screenView.History = $null
    $script:screenView.Offset = 0
    $lines = @(Get-LauncherActivityLines $Events $width $mode $Addresses)
    $script:screenView.ActivityRows = @{ Width = $width; Mode = $mode; Items = $Events; Lines = $lines }
    $script:screenView.MaxOffset = [Math]::Max(0, $lines.Count - $visibleCount)
  }
  if ($script:screenView.JumpToStart) {
    $script:screenView.Offset = $script:screenView.MaxOffset
    $script:screenView.JumpToStart = $false
  } else {
    $script:screenView.Offset = [Math]::Min($script:screenView.Offset, $script:screenView.MaxOffset)
  }
  $end = $lines.Count - $script:screenView.Offset
  $start = [Math]::Max(0, $end - $visibleCount)
  $rowRange = if ($lines.Count) { "$($start + 1)-$end / $($lines.Count)" } else { '0 entries' }
  $indicator = if ($script:screenView.Offset) { 'HISTORY' } else { 'LIVE' }
  $indicatorTone = if ($script:screenView.Offset) { 'Caution' } else { 'LogOk' }
  $header
  if ($mode -in @('Details', 'Health')) { New-LauncherPanelTop $width $activityTitle $rowRange -Regular }
  else { New-LauncherPanelTop $width $activityTitle "$indicator  $rowRange" $indicatorTone -Regular }
  $progress
  if ($tableHeader) {
    New-LauncherPanelRow $width @('AddressLabel','TIME      LEVEL  MESSAGE')
    New-LauncherPanelRow $width @()
  }
  for ($index = $start; $index -lt $end; $index++) { New-LauncherPanelRow $width $lines[$index].Cells }
  if ($end -eq $start) {
    $message = if ($mode -eq 'Issues') { 'No warnings or errors.' } else { 'Waiting for activity.' }
    New-LauncherPanelRow $width @('Muted',$message)
  }
  for ($blank = [Math]::Max(1, $end - $start); $blank -lt $visibleCount; $blank++) {
    New-LauncherPanelRow $width @()
  }
  New-LauncherPanelBottom $width
  $footer
}

function Show-LauncherFrame {
  if (-not $script:screenActive) { return }
  $width = [Console]::WindowWidth
  $height = [Console]::WindowHeight
  $size = "$($width)x$height"
  if ($width -lt 12 -or $height -lt 5) {
    if ($script:screenView.Size -ne $size) { [Console]::Write("$script:escape[H$script:escape[2J") }
    $script:screenView.Size = $size
    $script:screenView.Previous = @()
    $script:screenView.RepaintAt = $null
    return
  }
  if ($null -eq $script:activitySnapshot) { $script:activitySnapshot = $script:activity.ToArray() }
  $rows = @(Get-LauncherLayout $height $script:addresses $script:activitySnapshot $script:controls $width)
  $tones = @{
    Text='38;2;221;231;243'; Muted='38;2;159;177;201'; Border='38;2;80;103;134'
    Heading='1;38;2;84;230;255'; Accent='22;38;2;84;230;255'
    Network='38;2;197;164;255'; Controls='1;38;2;148;202;255'
    Address='22;38;2;151;196;214'; AddressLabel='22;38;2;255;255;255'; ReleaseValue='22;38;2;159;177;201'
    Clock='22;38;2;105;170;252'; LogInfo='22;38;2;168;177;192'
    LogOk='22;38;2;63;255;140'; LogWarn='22;38;2;255;164;77'; LogError='22;38;2;255;67;91'; Caution='22;38;2;255;205;79'
    Success='1;38;2;63;255;140'; Warning='1;38;2;255;205;79'; Danger='1;38;2;255;67;91'
    Brand='1;38;2;249;252;255;48;2;20;31;47'; Bar='48;2;20;31;47'
    BarMuted='38;2;181;198;222;48;2;20;31;47'
    BarSuccess='1;38;2;63;255;140;48;2;20;31;47'; BarWarning='1;38;2;255;205;79;48;2;20;31;47'
    BarDanger='1;38;2;255;67;91;48;2;20;31;47'
  }
  $frame = [Text.StringBuilder]::new()
  $resized = $size -ne $script:screenView.Size
  $now = [DateTime]::UtcNow
  if ($resized -or ($script:screenView.RepaintAt -and $now -ge $script:screenView.RepaintAt)) {
    $script:screenView.Size = $size
    $script:screenView.Previous = @()
    $script:screenView.RepaintAt = if ($resized) { $now.AddMilliseconds(200) }
    [void]$frame.Append("$script:escape[H$script:escape[2J")
  }
  $rendered = [Collections.Generic.List[string]]::new()
  $lineCount = [Math]::Min($height, $rows.Count)
  for ($index = 0; $index -lt $lineCount; $index++) {
    $styled = [Text.StringBuilder]::new()
    foreach ($part in $rows[$index].Parts) {
      $text = $part.Text -replace '[\x00-\x1f\x7f-\x9f]', ' '
      [void]$styled.Append("$script:escape[0;$($tones[$part.Tone])m$text")
    }
    $line = "$styled$script:escape[0m"
    $rendered.Add($line)
    if ($line -cne $script:screenView.Previous[$index]) {
      [void]$frame.Append("$script:escape[$($index + 1);1H$script:escape[2K$line")
    }
  }
  for ($index = $lineCount; $index -lt [Math]::Min($height, $script:screenView.Previous.Count); $index++) {
    [void]$frame.Append("$script:escape[$($index + 1);1H$script:escape[2K")
  }
  if ($width -ne [Console]::WindowWidth -or $height -ne [Console]::WindowHeight) {
    $script:screenView.Size = ''
    return
  }
  if ($frame.Length) { [Console]::Write($frame.ToString()) }
  $script:screenView.Previous = $rendered.ToArray()
}

function Set-LauncherViewKey([string]$Key) {
  if ($Key -eq 'Escape') {
    if ($script:screenView.Mode -eq 'Activity') { Ignore-LauncherUpdate }
    else {
      $script:screenView.Mode = 'Activity'
      $script:screenView.Offset = 0
      $script:screenView.History = $null
      $script:screenView.JumpToStart = $false
    }
    return
  }
  if ($Key -in @('D', 'E', 'H')) {
    $view = switch ($Key) { 'D' { 'Details' } 'H' { 'Health' } default { 'Issues' } }
    $script:screenView.Mode = if ($script:screenView.Mode -eq $view) { 'Activity' } else { $view }
    $script:screenView.Offset = 0
    $script:screenView.History = $null
    $script:screenView.JumpToStart = $script:screenView.Mode -in @('Details', 'Health')
    return
  }
  $page = [Math]::Max(1, $script:screenView.PageRows - 1)
  $offset = $script:screenView.Offset
  switch ($Key) {
    'UpArrow' { $offset++ }
    'DownArrow' { $offset-- }
    'PageUp' { $offset += $page }
    'PageDown' { $offset -= $page }
    'Home' { $offset = $script:screenView.MaxOffset }
    'End' { $offset = 0 }
    default { return }
  }
  $offset = [Math]::Max(0, [Math]::Min($offset, $script:screenView.MaxOffset))
  if ($offset -and -not $script:screenView.Offset -and $script:screenView.Mode -notin @('Details', 'Health')) {
    $script:screenView.History = $script:screenView.LastEvents
  } elseif (-not $offset) {
    $script:screenView.History = $null
  }
  $script:screenView.Offset = $offset
}

function Get-LauncherKeyName([ConsoleKeyInfo]$Key) {
  if ($Key.KeyChar -eq [char]3) { return 'Ctrl+C' }
  if ($Key.KeyChar -eq [char]27) { return 'Escape' }
  if ([char]::IsControl($Key.KeyChar)) { return [string]$Key.Key }
  # Terminal input can carry a printable character with no virtual-key code.
  return [string][char]::ToUpperInvariant($Key.KeyChar)
}

function Read-LauncherKey {
  if (-not [Console]::IsInputRedirected -and [Console]::KeyAvailable) {
    Get-LauncherKeyName ([Console]::ReadKey($true))
  }
}

function Ignore-LauncherUpdate {
  if (-not $script:runner.UpdateNotice) { return }
  $script:ignoredProduction = @{ Commit = $script:runner.ProductionCommit; Version = $script:runner.Latest }
  Write-LauncherEvent 'UpdateNotice' ''
  Write-LauncherEvent 'Update' 'Update ignored'
}

function Copy-LauncherLocalUrl {
  if (-not $script:runner.LocalUrl) {
    Write-Step 'Local URL pending.' Yellow
    return
  }
  try {
    Set-Clipboard -Value $script:runner.LocalUrl -ErrorAction Stop
    Write-Step 'Local URL copied.' Green
  } catch {
    Write-Step "Clipboard unavailable. Local URL: $($script:runner.LocalUrl)" Yellow
  }
}

function Get-LauncherHttpHealth([string]$Path = "") {
  if (-not $script:runner.LocalUrl) { return @{ Status = 'Failed'; Detail = 'Local URL pending' } }
  $url = ($script:runner.LocalUrl -replace '^http://localhost:', 'http://127.0.0.1:') + $Path
  $timer = [Diagnostics.Stopwatch]::StartNew()
  try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 -MaximumRedirection 0 -ErrorAction Stop
    return @{ Status = $(if ($response.StatusCode -eq 200) { 'Ready' } else { 'Failed' })
      Detail = "HTTP $($response.StatusCode) in $($timer.ElapsedMilliseconds) ms" }
  } catch {
    return @{ Status = 'Failed'; Detail = $_.Exception.Message }
  }
}

function Write-LauncherText([string]$Text, [ConsoleColor]$Color = 'Gray', [switch]$NoNewline, [switch]$Bold) {
  if (Test-Path Env:NO_COLOR) {
    Write-Host $Text -NoNewline:$NoNewline
  } elseif ($Bold -and $script:styledConsole) {
    $style = @{ Gray = '37'; Cyan = '96'; Green = '92'; Yellow = '93'; Red = '91' }[[string]$Color]
    Write-Host "$script:escape[1;${style}m$Text$script:escape[0m" -NoNewline:$NoNewline
  } else {
    Write-Host $Text -NoNewline:$NoNewline -ForegroundColor $Color
  }
}

function Set-LauncherTitle {
  if ($script:OnWindows -and -not [Console]::IsOutputRedirected) {
    try { [Console]::Title = 'TradingBot' } catch { }
  }
}

function Write-LauncherConsoleEvent([string]$Kind, [string]$Value, [ConsoleColor]$Color) {
  switch ($Kind) {
    'Log' {
      if ($Value -match '^(\[\d{2}:\d{2}:\d{2}\]) (.*)$') {
        Write-LauncherText "  $($Matches[1])  " DarkGray -NoNewline
        Write-LauncherText $Matches[2] $Color
      } else {
        Write-LauncherText "  $Value" $Color
      }
    }
    'Version' { Write-LauncherText "  Installed          $Value" }
    'UpdateNotice' {
      if ($Value) {
        $warning = if ($script:styledConsole) { [string][char]0x26A0 } else { '[!]' }
        Write-LauncherText "  $warning GitHub production  $($script:runner.Latest)" Red -Bold
        if ($Value -eq 'UPDATE AVAILABLE') {
          Write-LauncherText '    [U] Update   [Esc] Ignore' Yellow
        } else {
          Write-LauncherText "    $Value" Yellow
        }
      }
    }
    'Update' {
      switch ($Value) {
        'Up to date' { Write-LauncherText "  GitHub production  $($script:runner.Latest)  (up to date)" }
        'Check deferred' { Write-LauncherText "  $($script:runner.Internet). Update deferred." Yellow }
        'Development checkout' {
          if (-not $script:runner.UpdateNotice) { Write-LauncherText "  GitHub production  $($script:runner.Latest)" }
          Write-LauncherText '  Development checkout' DarkGray
        }
        'Update ignored' { Write-LauncherText '  Update dismissed. Press U to check again.' Yellow }
        { $_ -in @('Check skipped', 'Production README required', 'Installation deferred', 'Installation failed') } {
          Write-LauncherText "  $Value" $Color
        }
      }
    }
    'Prompt' { Write-LauncherText "  $Value [Y/N] " Yellow -NoNewline }
    'Ready' {
      $arrow = if ($script:styledConsole) { [string][char]0x279C } else { '>' }
      Write-Host ''
      Write-LauncherText '  Chart ready' Green -Bold
      Write-LauncherText "  PID $PID  |  Uptime $(Get-LauncherUptime -Launcher)" Gray
      foreach ($address in $script:addresses) {
        if ($address -match '^(Local|LAN)\s+(\S+)(.*)$') {
          $label = if ($Matches[1] -eq 'Local') { 'Local:' } else { 'Network:' }
          Write-LauncherText "  $arrow  " Green -NoNewline
          Write-LauncherText ('{0,-10}' -f $label) Gray -Bold -NoNewline
          Write-LauncherText $Matches[2] Cyan -NoNewline
          Write-LauncherText $Matches[3] DarkGray
        } else {
          Write-LauncherText "  $address"
        }
      }
      if (-not [Console]::IsInputRedirected) {
        $shortcuts = '  [U] Update   [R] Restart'
        if ($script:OnWindows) { $shortcuts += '   [K] Kill All' }
        Write-LauncherText $shortcuts Gray
      }
      Write-Host ''
    }
    default {
      if ($Kind -in $script:checks -and $Value -ne 'Checking') {
        $mark = if ($Value -eq 'Failed') { '[!]' } elseif ($script:styledConsole) { [string][char]0x2713 } else { '[OK]' }
        Write-LauncherText ('  {0,-4}' -f $mark) $Color -NoNewline
        Write-LauncherText ('{0,-18}{1}' -f $Kind, $Value)
      }
    }
  }
}

function Write-LauncherEvent([string]$Kind, [string]$Value, [string]$Color = 'Gray') {
  # External command output may contain terminal control characters.
  $Value = $Value -replace '\x1b\[[0-?]*[ -/]*[@-~]', '' -replace '[\x00-\x1f\x7f-\x9f]', ' '
  if ($Kind -eq 'Log') {
    $level = switch ($Color) { 'Green' { 'OK' } 'Yellow' { 'WARN' } 'Red' { 'ERROR' } default { 'INFO' } }
    $time = ''
    $message = $Value
    if ($Value -match '^\[(\d{2}:\d{2}:\d{2})\]\s+(.*)$') {
      $time = $Matches[1]
      $message = $Matches[2] -replace '^(?:(?:ERROR|WARN)\s{2,}|\[OK\]\s+)', ''
    }
    if ($script:activity.Count -ge 350) { $script:activity.RemoveAt(0) }
    $script:activity.Add(@{ Time = $time; Text = $message; Level = $level; IsIssue = ($level -in @('WARN', 'ERROR')) })
    $script:activitySnapshot = $null
  } elseif ($Kind -eq 'Ready') {
    $script:runner.Server = 'Ready'
    $script:runner.LocalUrl = "http://localhost:$Value/"
    $script:addresses = @(Get-LauncherAddresses ([int]$Value))
  } elseif ($Kind -eq 'Prompt') {
    $script:controls = "$Value [Y/N]"
  } else {
    $script:runner[$Kind] = $Value
  }

  if ($script:screenActive) { Show-LauncherFrame; return }
  Write-LauncherConsoleEvent $Kind $Value $Color
}

function Send-LauncherReleaseStatus {
  if (!$script:launcherDiagnosticInput) { return }
  try {
    $script:launcherDiagnosticInput.WriteLine((@{
      event = 'PRODUCTION_RELEASE_STATUS'
      update = $script:availableProductionRelease
    } | ConvertTo-Json -Compress))
  } catch [IO.IOException] { }
}

function Restore-LauncherReleaseStatus {
  if (!$LocalStateRoot -or $SkipUpdateCheck) { return }
  $path = Join-Path $LocalStateRoot 'cache/launcher-release-status.json'
  try {
    $saved = Get-Content -LiteralPath $path -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
    if ($saved.currentVersion -ceq $script:runner.Version -and (Test-LauncherNewerVersion $saved.currentVersion $saved.latestVersion) -and
        $saved.revision -cmatch '^[a-f0-9]{40,64}$') {
      $script:availableProductionRelease = @{ currentVersion = $saved.currentVersion; latestVersion = $saved.latestVersion; revision = $saved.revision }
      if (!$script:ignoredProduction -and !$script:runner.UpdateNotice) {
        $script:runner.ProductionCommit = $saved.revision
        Write-LauncherEvent 'Latest' $saved.latestVersion
        Write-LauncherEvent 'UpdateNotice' 'UPDATE AVAILABLE' Yellow
      }
    }
  } catch { }
}

function Test-LauncherNewerVersion([string]$Installed, [string]$Latest) {
  if ($Installed -notmatch '^v?(\d+\.\d+\.\d+)(?:[-+][\w.-]+)?$') { return $false }
  $current = [version]$Matches[1]
  if ($Latest -notmatch '^v?(\d+\.\d+\.\d+)(?:[-+][\w.-]+)?$') { return $false }
  $candidate = [version]$Matches[1]
  return ($candidate -gt $current -or ($candidate -eq $current -and $Installed.Contains('-') -and !$Latest.Contains('-')))
}

function Set-LauncherReleaseStatus([string]$Installed, [string]$Latest, [string]$Commit) {
  if ($Latest -notmatch '^v?\d+\.\d+\.\d+(?:[-+][\w.-]+)?$' -or
      $Commit -notmatch '^[a-f0-9]{40,64}$') { return }
  $previous = $script:availableProductionRelease
  $script:availableProductionRelease = if (Test-LauncherNewerVersion $Installed $Latest) {
    @{ currentVersion = $Installed; latestVersion = $Latest; revision = $Commit }
  } else { $null }
  if ($LocalStateRoot -and ($previous.revision -ne $script:availableProductionRelease.revision)) {
    $path = Join-Path $LocalStateRoot 'cache/launcher-release-status.json'
    $staging = "$path.$PID.tmp"
    $backup = "$path.$PID.bak"
    try {
      if ($script:availableProductionRelease) {
        [IO.File]::WriteAllText($staging, ($script:availableProductionRelease | ConvertTo-Json -Compress))
        if ([IO.File]::Exists($path)) { [IO.File]::Replace($staging, $path, $backup) }
        else { [IO.File]::Move($staging, $path) }
      } elseif ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    } catch { }
    finally {
      try { [IO.File]::Delete($staging) } catch { }
      try { [IO.File]::Delete($backup) } catch { }
    }
  }
  Send-LauncherReleaseStatus
}

function Write-Step([string]$Text, [ConsoleColor]$Color = 'Gray', [switch]$ChildOutput) {
  $prefix = switch ($Color) {
    'Red' { 'ERROR  ' }
    'Yellow' { 'WARN   ' }
    default { '' }
  }
  Write-LauncherEvent 'Log' ("[{0}] {1}{2}" -f (Get-Date -Format 'HH:mm:ss'), $prefix, $Text) $Color
  if (-not $ChildOutput -and $script:launcherDiagnosticInput -and $Color -in @('Red', 'Yellow')) {
    try {
      $level = if ($Color -eq 'Red') { 'ERROR' } else { 'WARN' }
      $diagnosticEvent = if ($Text -eq 'Internet connection lost.') { 'INTERNET_CONNECTION_LOST' } else { "LAUNCHER_$level" }
      $message = if ($diagnosticEvent -eq 'INTERNET_CONNECTION_LOST') { 'The launcher received no response from its Internet checks. Local Chart access is checked separately.' } else { $Text }
      $script:launcherDiagnosticInput.WriteLine((@{ event = $diagnosticEvent; level = $level; message = $message } | ConvertTo-Json -Compress))
    } catch [IO.IOException] { }
  }
}

function Play-LauncherConnectionTone([bool]$Online) {
  $frequency = if ($Online) { 660 } else { 420 }
  try {
    if ($script:connectionTone) {
      $script:connectionTone.Stream.Dispose()
      $script:connectionTone.Dispose()
      $script:connectionTone = $null
    }
    $stream = [IO.MemoryStream]::new()
    $writer = [IO.BinaryWriter]::new($stream, [Text.Encoding]::ASCII, $true)
    try {
      $rate = 8000
      $samples = [int]($rate * 0.48)
      $writer.Write([Text.Encoding]::ASCII.GetBytes('RIFF'))
      $writer.Write([int](36 + $samples * 2))
      $writer.Write([Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
      $writer.Write([int]16)
      $writer.Write([int16]1)
      $writer.Write([int16]1)
      $writer.Write([int]$rate)
      $writer.Write([int]($rate * 2))
      $writer.Write([int16]2)
      $writer.Write([int16]16)
      $writer.Write([Text.Encoding]::ASCII.GetBytes('data'))
      $writer.Write([int]($samples * 2))
      for ($sample = 0; $sample -lt $samples; $sample++) {
        $envelope = [Math]::Min(1.0, [Math]::Min($sample, $samples - 1 - $sample) / 120.0)
        $writer.Write([int16](2300 * $envelope * [Math]::Sin(2 * [Math]::PI * $frequency * $sample / $rate)))
      }
      $writer.Flush()
      $stream.Position = 0
      $script:connectionTone = [Media.SoundPlayer]::new($stream)
      $script:connectionTone.Load()
      $script:connectionTone.Play()
    } finally { $writer.Dispose() }
  } catch {
    if ($script:connectionTone) { $script:connectionTone.Dispose(); $script:connectionTone = $null }
    if ($stream) { $stream.Dispose() }
    Write-Step "The Internet transition tone could not be played. $($_.Exception.Message)" Yellow
  }
}

function Set-LauncherConnectionState([string]$Status, [long]$At = [Diagnostics.Stopwatch]::GetTimestamp()) {
  $previous = $script:runner.Internet
  if ($Status -eq 'Disconnected' -and $null -eq $script:connectionLostAt) { $script:connectionLostAt = $At }
  $longOutage = $null -ne $script:connectionLostAt -and ($At - $script:connectionLostAt) -ge (120 * [Diagnostics.Stopwatch]::Frequency)
  if ($previous -ne $Status) {
    Write-LauncherEvent 'Internet' $Status
    if ($Status -eq 'Disconnected' -and $previous -eq 'Online') {
      Write-Step 'Internet connection lost.' Yellow
    } elseif ($Status -eq 'Online' -and $previous -eq 'Disconnected') {
      Write-Step 'Internet connection restored.' Green
      if ($script:connectionLossTonePlayed) { Play-LauncherConnectionTone $true }
    }
  }
  if ($Status -eq 'Online') {
    $script:connectionLostAt = $null
    $script:connectionLossTonePlayed = $false
  } elseif ($Status -eq 'Disconnected' -and $longOutage -and -not $script:connectionLossTonePlayed) {
    $script:connectionLossTonePlayed = $true
    Play-LauncherConnectionTone $false
  }
}

function Write-UpdateProgress([string]$Stage, [int]$Completed, [int]$Download = -1) {
  if ($Completed -lt 0) { $Completed = $script:updateProgress.Complete }
  if ($Stage -eq $script:updateProgress.Stage -and $Completed -eq $script:updateProgress.Complete -and $Download -eq $script:updateProgress.Download) { return }
  $previous = $script:updateProgress
  $script:updateProgress = @{ Stage = $Stage; Complete = $Completed; Download = $Download }
  if ($script:screenActive) { Show-LauncherFrame }
  else {
    if ($Stage -ne $previous.Stage -or $Completed -ne $previous.Complete) {
      Write-LauncherText (Format-LauncherProgress 'Update' $Completed $Stage) Cyan
    }
    if ($Download -ge 0 -and $Download -ne $previous.Download) {
      Write-LauncherText (Format-LauncherProgress 'Download' $Download 'of ZIP archives') Cyan
    }
  }
}

function Write-SetupProgress([int]$Step, [string]$Description) {
  $percent = [int][Math]::Floor(100 * ($Step - 1) / 7)
  $stage = if ($Step -le 7) { "$Step/7 $Description" } else { $Description }
  $script:setupProgress = @{ Label = 'Setup'; Stage = $stage; Percent = $percent }
  if ($script:screenActive) { Show-LauncherFrame }
  else { Write-LauncherText (Format-LauncherProgress 'Setup' $percent $stage) Cyan }
}

function Start-LauncherInternetProbe {
  if (-not [Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable()) { return }
  if (-not $script:internetClient) {
    Add-Type -AssemblyName System.Net.Http
    $script:internetClient = [Net.Http.HttpClient]::new()
    $script:internetClient.Timeout = [TimeSpan]::FromSeconds(3)
  }
  foreach ($endpoint in @('https://github.com/', 'https://registry.npmjs.org/')) {
    $script:internetClient.GetAsync($endpoint, [Net.Http.HttpCompletionOption]::ResponseHeadersRead)
  }
}

function Complete-LauncherInternetProbe([object[]]$Tasks) {
  $online = $false
  foreach ($task in $Tasks) {
    if ($task.Status -ne 'RanToCompletion') { continue }
    $response = $task.Result
    try { if ($null -ne $response.StatusCode) { $online = $true } }
    finally { $response.Dispose() }
  }
  return $online
}

function Update-LauncherProbeState([bool]$Online, [ref]$Misses, [long]$At = [Diagnostics.Stopwatch]::GetTimestamp()) {
  if ($Online) { $Misses.Value = 0 }
  else { $Misses.Value++ }
  $previous = $script:runner.Internet
  if (-not $Online -and $previous -eq 'Online' -and $Misses.Value -lt 2) {
    # Measure from the first missed probe while keeping the two-miss disconnect confirmation.
    $script:connectionLostAt = $At
    return $false
  }
  $status = if ($Online) { 'Online' } else { 'Disconnected' }
  Set-LauncherConnectionState $status $At
  return ($previous -ne $status)
}

function Test-LauncherConnection {
  $tasks = @(Start-LauncherInternetProbe)
  if (-not $tasks.Count) { return $false }
  try { [void][Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]$tasks, 3500) }
  catch [AggregateException] {}
  Complete-LauncherInternetProbe $tasks
}

function Test-LauncherHealthRestart([bool]$Healthy, [ref]$OutageSince, [long]$Started, [long]$At = [Diagnostics.Stopwatch]::GetTimestamp()) {
  if ($Healthy) {
    $OutageSince.Value = $null
    return $false
  }
  if ($null -eq $OutageSince.Value) { $OutageSince.Value = $Started }
  return ($At - $OutageSince.Value) -ge (30 * [Diagnostics.Stopwatch]::Frequency)
}

function Write-NativeLog {
  process {
    $line = [string]$_
    if ($line.Trim()) {
      $color = if ($_ -is [Management.Automation.ErrorRecord]) { 'Yellow' } else { 'Gray' }
      if ($script:preparing -and $script:setupProgress -and $line -match '(?:^|\s)(\d{1,3})\s*%(?:\s|$)' -and
          $script:setupProgress.Stage -match '^(\d)/7 ') {
        $stepIndex = [int]$Matches[1] - 1
        $reported = [regex]::Match($line, '(?:^|\s)(\d{1,3})\s*%(?:\s|$)')
        $fraction = [Math]::Min(100, [int]$reported.Groups[1].Value) / 100
        $script:setupProgress.Percent = [Math]::Max($script:setupProgress.Percent, [int][Math]::Floor(100 * ($stepIndex + $fraction) / 7))
      }
      Write-Step $line $color
    }
  }
}

function Find-Command([string[]]$Names) {
  foreach ($name in $Names) {
    $cmd = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
  }
  return $null
}

function Find-SupportedPython {
  $candidates = Get-Command -Name @('python.exe', 'python3', 'python', 'py.exe', 'py') -CommandType Application -All -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty Source -Unique
  foreach ($candidate in $candidates) {
    try { $versionText = (& $candidate --version 2>$null | Out-String).Trim() }
    catch { continue }
    if ($LASTEXITCODE -eq 0 -and $versionText -match '^Python\s+(\d+\.\d+)' -and [version]$Matches[1] -ge [version]'3.12') {
      return [pscustomobject]@{ Path = $candidate; VersionText = $versionText }
    }
  }
  return $null
}

function Refresh-Path {
  $pathEntries = @(
    [Environment]::GetEnvironmentVariable('Path', 'Machine') -split ';'
    [Environment]::GetEnvironmentVariable('Path', 'User') -split ';'
    $env:Path -split ';'
  )
  $env:Path = ($pathEntries | Where-Object { $_ } | Select-Object -Unique) -join ';'
}

function Find-WinGet {
  $winget = Find-Command @('winget.exe')
  if ($winget) { return $winget }
  try {
    # App Installer can already be provisioned without a command alias on first sign-in.
    Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop | Out-Null
  } catch {
    Write-Step "Could not register Windows App Installer: $($_.Exception.Message)" Yellow
  }
  Refresh-Path
  Find-Command @('winget.exe')
}

function Install-Winget([string]$Id, [string]$Label, [switch]$Upgrade) {
  if (-not $script:OnWindows) { throw "Install a supported $Label on this host and run the launcher again." }
  if (-not [Net.NetworkInformation.NetworkInterface]::GetIsNetworkAvailable()) {
    throw "$Label is required. Connect to the network to install it and launch TradingBot again."
  }
  $winget = Find-WinGet
  if (-not $winget) {
    throw "winget is required to install $Label automatically. Install App Installer and retry."
  }

  Write-Step "Installing/updating $Label..." Cyan
  $verb = if ($Upgrade) { 'upgrade' } else { 'install' }
  & {
    $ErrorActionPreference = 'Continue'
    & $winget $verb --id $Id --exact --source winget --silent --disable-interactivity --accept-package-agreements --accept-source-agreements 2>&1 | Write-NativeLog
  }
  if ($LASTEXITCODE -ne 0) { throw "Unable to install/update $Label (winget exit code $LASTEXITCODE)." }
  Refresh-Path
}

function Ensure-Path([string]$Path, [string]$Label) {
  if (-not (Test-Path -LiteralPath $Path)) {
    throw "Required $Label was not found: $Path"
  }
}

function Ensure-ProjectFiles {
  Write-LauncherEvent 'Project' 'Checking'
  $required = @($ChartFiles + $PythonPackageFiles + $EngineEntryPoints)
  foreach ($relative in $required) {
    Ensure-Path (Join-Path $Root $relative) $relative
  }

  $manifestPath = Join-Path $ChartRoot 'package.json'
  try {
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  } catch {
    throw "Invalid apps\\chart\\package.json: $($_.Exception.Message)"
  }

  if (-not $manifest.scripts -or -not $manifest.scripts.dev) {
    throw 'apps\\chart\\package.json must define scripts.dev.'
  }

  Write-LauncherEvent 'Project' 'Ready' Green
}

function Ensure-Directories {
  $directories = @(
    'data\raw',
    'cache\drawings',
    'cache\indicator-calculations',
    'cache\indicator-templates',
    'secret',
    'tmp\faraz-candle-exports'
  )

  foreach ($relative in $directories) {
    New-Item -ItemType Directory -Force -Path (Join-Path $LocalStateRoot $relative) | Out-Null
  }
}

function Resolve-LocalState([string]$Node) {
  # Use the application's resolver so launcher and server enforce one path policy.
  $resolver = Join-Path $ChartRoot 'server\local-state-paths.js'
  $program = 'import { pathToFileURL } from ''node:url''; const { resolveLocalStatePaths } = await import(pathToFileURL(process.argv[1])); process.stdout.write(resolveLocalStatePaths(process.argv[2]).root);'
  $resolved = & $Node --input-type=module -e $program $resolver $Root
  if ($LASTEXITCODE -ne 0) { throw 'Unable to resolve the dedicated chart state directory.' }
  $script:LocalStateRoot = $resolved
  $env:TRADINGBOT_LOCAL_STATE_ROOT = $script:LocalStateRoot
}

function Test-NodeVersion([version]$Version) {
  # The app's locked Vite package requires ^20.19.0 || >=22.12.0.
  return ($Version.Major -eq 20 -and $Version -ge [version]'20.19.0') -or $Version -ge [version]'22.12.0'
}

function Find-SupportedNode {
  $candidates = Get-Command -Name @('node.exe', 'node') -CommandType Application -All -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty Source -Unique
  $npmName = if ($script:OnWindows) { 'npm.cmd' } else { 'npm' }
  foreach ($node in $candidates) {
    try { $nodeVersion = (& $node --version 2>$null | Out-String).Trim() }
    catch { continue }
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+\.\d+\.\d+)$' -or
      -not (Test-NodeVersion ([version]$Matches[1]))) { continue }
    $npm = Join-Path (Split-Path -Parent $node) $npmName
    if (-not (Test-Path -LiteralPath $npm -PathType Leaf)) { $npm = Find-Command @($npmName) }
    if (-not $npm) { continue }
    try { $npmVersion = (& $npm --version 2>$null | Out-String).Trim() }
    catch { continue }
    if ($LASTEXITCODE -eq 0 -and $npmVersion -match '^\d+\.\d+\.\d+') {
      return [pscustomobject]@{ Node = $node; Npm = $npm; NodeVersion = $nodeVersion; NpmVersion = $npmVersion }
    }
  }
}

function Ensure-Runtimes {
  Write-SetupProgress 3 'Node.js and npm'
  Write-LauncherEvent 'Node' 'Checking'
  $nodeRuntime = Find-SupportedNode
  if (-not $nodeRuntime) {
    Install-Winget 'OpenJS.NodeJS.LTS' 'Node.js LTS'
    $nodeRuntime = Find-SupportedNode
  }
  if (-not $nodeRuntime) { throw 'Node.js 20.19+ in the 20.x line or 22.12+ with a working npm is required.' }
  $script:runner.NodePath = $nodeRuntime.Node
  Write-LauncherEvent 'Node' "Node $($nodeRuntime.NodeVersion) / npm $($nodeRuntime.NpmVersion)" Green

  Write-SetupProgress 4 'Python runtime'
  Write-LauncherEvent 'Python' 'Checking'
  $pythonRuntime = Find-SupportedPython
  if (-not $pythonRuntime) {
    Install-Winget 'Python.Python.3.12' 'Python 3.12'
    $pythonRuntime = Find-SupportedPython
  }
  if (-not $pythonRuntime) { throw 'A working Python 3.12 or newer was not found after installation.' }
  Write-LauncherEvent 'Python' $pythonRuntime.VersionText Green
  Write-SetupProgress 5 'Python packages'
  $python = Ensure-PythonPackages $pythonRuntime.Path
  $script:runner.PythonPath = $python
  $script:runner.NpmPath = $nodeRuntime.Npm

  return [pscustomobject]@{ Node = $nodeRuntime.Node; Npm = $nodeRuntime.Npm; Python = $python }
}

function Get-UnusablePythonPackages([string]$Python) {
  $checkImports = @'
import importlib
import sys
for name in sys.argv[1:]:
    try:
        importlib.import_module(name)
    except Exception:
        print(name)
'@
  $result = & $Python -B -c $checkImports @PythonPackages
  if ($LASTEXITCODE -ne 0) { throw 'Unable to verify Python package imports.' }
  $result | Where-Object { $_ -cin $PythonPackages }
}

function Ensure-PythonPackages([string]$Python, [switch]$UseEnvironment) {
  Write-LauncherEvent 'Python packages' 'Checking'
  $venv = Join-Path $Root '.venv/tradingbot-launcher'
  $venvPython = Join-Path $venv $(if ($script:OnWindows) { 'Scripts/python.exe' } else { 'bin/python' })
  if (Test-Path -LiteralPath $venvPython -PathType Leaf) {
    try { $unusable = @(Get-UnusablePythonPackages $venvPython) }
    catch {
      Write-Step 'Repairing the project Python environment...' Cyan
      & { $ErrorActionPreference = 'Continue'; & $Python -m venv --upgrade $venv 2>&1 | Write-NativeLog }
      if ($LASTEXITCODE -ne 0) { throw 'Unable to repair the project Python environment.' }
      $unusable = @(Get-UnusablePythonPackages $venvPython)
    }
    $python = $venvPython
  } else {
    $unusable = @(Get-UnusablePythonPackages $Python)
    if ($unusable.Count -or $UseEnvironment) {
      Write-Step 'Creating the project Python environment...' Cyan
      & { $ErrorActionPreference = 'Continue'; & $Python -m venv $venv 2>&1 | Write-NativeLog }
      if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $venvPython -PathType Leaf)) {
        throw 'Could not create the Python environment. Check that Python venv and ensurepip are available.'
      }
      $python = $venvPython
      $unusable = @(Get-UnusablePythonPackages $python)
    }
  }
  if ($unusable.Count) {
    & { $ErrorActionPreference = 'Continue'; & $python -m pip --version 2>&1 | Out-Null }
    if ($LASTEXITCODE -ne 0) {
      Write-Step 'Restoring pip in the project Python environment...' Cyan
      & { $ErrorActionPreference = 'Continue'; & $python -m ensurepip --upgrade 2>&1 | Write-NativeLog }
      if ($LASTEXITCODE -ne 0) { throw 'Unable to restore pip in the project Python environment.' }
    }
    Write-Step ('Installing Python packages: ' + ($unusable -join ', ')) Cyan
    & {
      $ErrorActionPreference = 'Continue'
      & $python -m pip install --no-input --disable-pip-version-check --force-reinstall @unusable 2>&1 | Write-NativeLog
    }
    if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed.' }
    $unusable = @(Get-UnusablePythonPackages $python)
    if ($unusable.Count) { throw ('Python Engine packages could not be imported: ' + ($unusable -join ', ')) }
  }

  $checkSyntax = "import ast,pathlib,sys; engine=pathlib.Path(sys.argv[1])/'engine'; paths=[*engine.glob('*.py'), *(engine/'bridge').rglob('*.py'), *(engine/'pipeline').rglob('*.py')]; [ast.parse(path.read_bytes(), filename=str(path)) for path in paths if '__pycache__' not in path.parts]"
  & { $ErrorActionPreference = 'Continue'; & $python -B -c $checkSyntax $Root 2>&1 | Write-NativeLog }
  if ($LASTEXITCODE -ne 0) { throw 'Python Engine syntax validation failed.' }

  Write-LauncherEvent 'Python packages' ('Ready - ' + ($PythonPackages -join ', ')) Green
  return $python
}

function Ensure-NpmDependencies([string]$Npm, [switch]$Repair) {
  Write-LauncherEvent 'Chart packages' 'Checking'
  Push-Location $ChartRoot
  try {
    $lockPath = Join-Path $ChartRoot 'package-lock.json'
    $lockStampPath = Join-Path $ChartRoot 'node_modules\.tradingbot-lock-sha256'
    if (-not (Test-Path -LiteralPath $lockPath -PathType Leaf)) {
      throw 'apps/chart/package-lock.json is required for a reproducible npm installation.'
    }
    $manifest = Get-Content -LiteralPath (Join-Path $ChartRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $requiredFiles = @(
      $ViteCommand
      foreach ($dependencyGroup in @($manifest.dependencies, $manifest.devDependencies)) {
        foreach ($name in $dependencyGroup.PSObject.Properties.Name) {
          Join-Path $ChartRoot "node_modules/$name/package.json"
        }
      }
    )
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
      $stream = [IO.File]::OpenRead($lockPath)
      try {
        $lockHash = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '')
      } finally { $stream.Dispose() }
    } finally { $sha256.Dispose() }
    $installedLockHash = if (Test-Path -LiteralPath $lockStampPath -PathType Leaf) {
      [IO.File]::ReadAllText($lockStampPath).Trim()
    }

    $missing = @($requiredFiles | Where-Object { -not (Test-Path -LiteralPath $_ -PathType Leaf) })
    if ($Repair -or $missing.Count -gt 0 -or $lockHash -ne $installedLockHash) {
      Write-Step 'Installing npm dependencies for this checkout...' Cyan
      & { $ErrorActionPreference = 'Continue'; & $Npm ci --include=dev --prefer-offline --no-audit --no-fund 2>&1 | Write-NativeLog }
      if ($LASTEXITCODE -ne 0) {
        throw "npm dependency installation failed (exit code $LASTEXITCODE)."
      }
      foreach ($file in $requiredFiles) {
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
          throw "npm dependency file is still missing after installation: $file"
        }
      }
      Set-Content -LiteralPath $lockStampPath -Value $lockHash -Encoding ASCII
    }
  } finally {
    Pop-Location
  }

  Write-LauncherEvent 'Chart packages' 'Ready - lockfile verified' Green
}

function Invoke-LauncherToolProbe([string]$Executable, [string[]]$Arguments, [int]$TimeoutSeconds = 12) {
  if (-not $Executable) { return @{ Ok = $false; Text = ''; Error = 'Executable not found' } }
  try { $process = [Diagnostics.Process]::Start((New-LauncherProcessInfo $Executable $Root $Arguments)) }
  catch { return @{ Ok = $false; Text = ''; Error = $_.Exception.Message } }
  try {
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) { return @{ Ok = $false; Text = ''; Error = 'Check timed out' } }
    return @{ Ok = ($process.ExitCode -eq 0); Text = $stdout.Result.Trim(); Error = $stderr.Result.Trim() }
  } finally {
    try { Stop-LauncherProcess $process }
    finally { $process.Dispose() }
  }
}

function Get-LauncherWingetCandidates([string]$Output) {
  $ids = 'OpenJS\.NodeJS(?:\.LTS)?|Python\.Python\.\d+\.\d+|Google\.Chrome|Microsoft\.Edge|Brave\.Brave|Vivaldi\.Vivaldi'
  foreach ($line in ($Output -split '[\r\n]+')) {
    $clean = $line -replace '\x1b\[[0-?]*[ -/]*[@-~]', ''
    if ($clean -match "\s($ids)\s+(\S+)\s+(\d\S*)\s+winget\s*$") {
      @{ Id = $Matches[1]; Current = $Matches[2]; Version = $Matches[3] }
    }
  }
}

function Set-LauncherHealth([switch]$Online, [switch]$ProbeConnection) {
  $entries = [ordered]@{}
  $upgrades = [Collections.Generic.List[object]]::new()
  $show = {
    param([string]$Name)
    if ($null -ne $script:healthProgress) {
      $entry = $entries[$Name]
      $script:healthProgress.Enqueue(@{ Name = $Name; Status = $entry.Status; Detail = [string]$entry.Detail; Category = $entry.Category })
    }
  }
  $winget = if ($script:OnWindows) { Find-Command @('winget.exe') }
  $wingetVersion = Invoke-LauncherToolProbe $winget @('--version') 4
  if ($script:OnWindows) {
    $entries['WinGet'] = @{ Status = $(if ($wingetVersion.Ok) { 'Ready' } else { 'Failed' }); Detail = $(if ($wingetVersion.Text) { $wingetVersion.Text } else { 'App Installer unavailable' }) }
    & $show 'WinGet'
  }
  if ($ProbeConnection) {
    try { $Online = Test-LauncherConnection }
    catch { $Online = $false }
  }
  $node = Find-SupportedNode
  $entries['Node.js'] = @{ Status = $(if ($node) { 'Ready' } else { 'Failed' }); Detail = $(if ($node) { $node.NodeVersion } else { 'Compatible Node.js required' }) }
  & $show 'Node.js'
  $entries['npm'] = @{ Status = $(if ($node) { 'Ready' } else { 'Failed' }); Detail = $(if ($node) { $node.NpmVersion } else { 'npm unavailable' }) }
  & $show 'npm'
  $python = $script:runner.PythonPath
  $pythonVersion = Invoke-LauncherToolProbe $python @('--version') 4
  $entries['Python'] = @{ Status = $(if ($pythonVersion.Ok) { 'Ready' } else { 'Failed' }); Detail = $(if ($pythonVersion.Text) { $pythonVersion.Text } else { 'Python unavailable' }) }
  & $show 'Python'
  $pipVersion = Invoke-LauncherToolProbe $python @('-m', 'pip', '--version') 4
  $entries['pip'] = @{ Status = $(if ($pipVersion.Ok) { 'Ready' } else { 'Failed' }); Detail = $(if ($pipVersion.Text -match '^pip (\S+)') { $Matches[1] } else { 'pip unavailable' }) }
  & $show 'pip'
  foreach ($package in $PythonPackages) {
    $check = Invoke-LauncherToolProbe $python @('-B', '-c', 'import importlib, importlib.metadata, sys; importlib.import_module(sys.argv[1]); print(importlib.metadata.version(sys.argv[1]))', $package) 4
    $entries[$package] = @{ Status = $(if ($check.Ok) { 'Ready' } else { 'Failed' }); Detail = $(if ($check.Ok) { $check.Text } else { 'Missing or could not be imported' }) }
    & $show $package
  }
  if ($node) {
    $packageProbe = @'
import fs from 'node:fs';
import path from 'node:path';
const chart = process.argv[1];
const read = file => JSON.parse(fs.readFileSync(path.join(chart, file), 'utf8'));
const manifest = read('package.json'), lock = read('package-lock.json');
const result = Object.keys({...manifest.dependencies, ...manifest.devDependencies}).map(name => {
  let version = '';
  try { version = read(`node_modules/${name}/package.json`).version; } catch {}
  return { name, version, expected: lock.packages?.[`node_modules/${name}`]?.version ?? '' };
});
console.log(JSON.stringify(result));
'@
    $npmCheck = Invoke-LauncherToolProbe $node.Node @('--input-type=module', '-e', $packageProbe, $ChartRoot)
    if ($npmCheck.Ok) {
      $chartPackages = $npmCheck.Text | ConvertFrom-Json
      foreach ($package in $chartPackages) {
        $status = if ($package.version -and $package.version -eq $package.expected) { 'Ready' }
          elseif ($Online -and $package.version -and $package.expected) { 'Update' } else { 'Failed' }
        $detail = if ($status -eq 'Ready') { $package.version } elseif ($package.expected) { "Required by lockfile: $($package.expected)" } else { 'Missing from lockfile' }
        $entries[$package.name] = @{ Status = $status; Detail = $detail }
        & $show $package.name
        if ($Online -and $status -ne 'Ready' -and $package.expected -and -not ($upgrades | Where-Object Kind -eq 'npm')) {
          $upgrades.Add(@{ Kind = 'npm'; Name = 'Chart packages' })
        }
      }
    } else {
      $entries['Chart packages'] = @{ Status = 'Failed'; Detail = 'Unable to verify the npm lockfile' }
      & $show 'Chart packages'
    }
  } else {
    $entries['Chart packages'] = @{ Status = 'Failed'; Detail = 'Node.js is required to verify the npm lockfile' }
    & $show 'Chart packages'
  }
  if ($node) {
    $browserCode = "import { pathToFileURL } from 'node:url'; const { browserExecutable } = await import(pathToFileURL(process.argv[1])); process.stdout.write(browserExecutable());"
    $browser = Invoke-LauncherToolProbe $node.Node @('--input-type=module', '-e', $browserCode, (Join-Path $ChartRoot 'server/faraz-candle-api.js'))
    $browserPath = if ($browser.Ok -and (Test-Path -LiteralPath $browser.Text -PathType Leaf)) { $browser.Text }
    $entries['FARAZ browser'] = if ($browserPath) { @{ Status = 'Ready'; Detail = Split-Path -Leaf $browserPath } }
      elseif ($browser.Error -match 'browserExecutable is not a function') { @{ Status = 'Pending'; Detail = 'Browser check requires the current Chart release' } }
      else { @{ Status = 'Failed'; Detail = 'Compatible Chromium browser required for FARAZ' } }
  }
  if (!$entries['FARAZ browser']) {
    $entries['FARAZ browser'] = @{ Status = 'Pending'; Detail = 'Node.js is required to discover the browser' }
  }
  & $show 'FARAZ browser'
  $missing = @($ChartFiles + $EngineEntryPoints + $PythonPackageFiles | Where-Object {
    -not (Test-Path -LiteralPath (Join-Path $Root $_) -PathType Leaf)
  })
  $projectDetail = if ($missing.Count) { "Missing: $($missing -join ', ')" } else { 'Chart and Engine entry points found' }
  $entries['Project files'] = @{ Category = 'Project'; Status = $(if ($missing.Count) { 'Failed' } else { 'Ready' }); Detail = $projectDetail }
  & $show 'Project files'
  $entries['Local state'] = @{ Category = 'Project'; Status = $(if ($script:runner['Local state'] -like 'Ready*') { 'Ready' } else { 'Failed' }); Detail = $script:runner['Local state'] }
  & $show 'Local state'
  $entries['Chart HTTP'] = Get-LauncherHttpHealth
  $entries['Chart HTTP'].Category = 'Project'
  & $show 'Chart HTTP'
  $localChecks = [ordered]@{ 'Runtime API' = 'api/health'; 'Candle inventory' = 'api/symbols'
    'Workspace settings' = 'api/workspace-preferences'; 'Calculation report' = 'review.html' }
  foreach ($name in $localChecks.Keys) {
    $probe = Get-LauncherHttpHealth $localChecks[$name]
    $probe.Category = 'Project'
    $entries[$name] = $probe
    & $show $name
  }
  $engine = Invoke-LauncherToolProbe $python @('-B', '-c', 'import orjson, tzdata; from engine.bridge import trading_pipeline, live_pipeline; print("Apply and Live entry points import successfully")') 6
  $entries['Indicator Engine'] = @{ Category = 'Project'; Status = $(if ($engine.Ok) { 'Ready' } else { 'Failed' })
    Detail = $(if ($engine.Ok) { $engine.Text } else { 'Could not load the indicator entry points' }) }
  & $show 'Indicator Engine'
  $entries['Internet'] = @{ Category = 'Project'; Status = $(if ($Online) { 'Ready' } else { 'Failed' })
    Detail = $(if ($Online) { 'Connected' } else { 'Offline. Local checks completed.' }) }
  & $show 'Internet'
  if ($Online) {
    if ($wingetVersion.Ok) {
      $available = Invoke-LauncherToolProbe $winget @('list', '--upgrade-available', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity') 20
      $browserIds = @{
        'chrome.exe' = 'Google.Chrome'; 'msedge.exe' = 'Microsoft.Edge'; 'brave.exe' = 'Brave.Brave'; 'vivaldi.exe' = 'Vivaldi.Vivaldi'
      }
      foreach ($candidate in Get-LauncherWingetCandidates $available.Text) {
        $name = switch -Regex ($candidate.Id) {
          '^OpenJS\.' { if ($node.NodeVersion -eq "v$($candidate.Current)") { 'Node.js' }; break }
          '^Python\.' { if ($pythonVersion.Text -eq "Python $($candidate.Current)") { 'Python' }; break }
          default { if ($browserPath -and $browserIds[(Split-Path -Leaf $browserPath)] -eq $candidate.Id) { 'FARAZ browser' } }
        }
        if ($name) {
          $entries[$name].Status = 'Update'
          $entries[$name].Detail = "$($entries[$name].Detail) -> $($candidate.Version)"
          $upgrades.Add(@{ Kind = 'WinGet'; Name = $name; Id = $candidate.Id })
          & $show $name
        }
      }
      $verified = $available.Ok -or $available.Text -match '(?i)no (available upgrade|installed package)'
      $entries['WinGet updates'] = @{ Status = $(if ($verified) { 'Ready' } else { 'Failed' })
        Detail = $(if ($verified) { 'Checked' } else { 'Catalog unavailable' }) }
      & $show 'WinGet updates'
      if (!$verified) {
        Write-Step "WinGet update check unavailable. $($available.Error)" Yellow
      }
    }
    if ($pipVersion.Ok) {
      $available = Invoke-LauncherToolProbe $python (@('-m', 'pip', 'install', '--dry-run', '--upgrade', '--report', '-', '--quiet',
          '--disable-pip-version-check', '--no-input', '--timeout', '4', '--retries', '0', 'pip') + $PythonPackages) 20
      if ($available.Ok) {
        foreach ($candidate in ($available.Text | ConvertFrom-Json).install) {
          $name = $candidate.metadata.name
          if ($name -notin (@('pip') + $PythonPackages) -or $entries[$name].Status -ne 'Ready') { continue }
          $entries[$name].Status = 'Update'
          $entries[$name].Detail = "$($entries[$name].Detail) -> $($candidate.metadata.version)"
          $upgrades.Add(@{ Kind = 'pip'; Name = $name })
          & $show $name
        }
      } else { Write-Step "Python package update check unavailable. $($available.Error)" Yellow }
      $entries['Python updates'] = @{ Status = $(if ($available.Ok) { 'Ready' } else { 'Failed' })
        Detail = $(if ($available.Ok) { 'Checked' } else { 'Package index unavailable' }) }
      & $show 'Python updates'

    }
  }
  $script:health = @(foreach ($name in $entries.Keys) {
    @{ Name = $name; Status = $entries[$name].Status; Detail = [string]$entries[$name].Detail; Category = $entries[$name].Category }
  })
  $script:healthUpgrades = $upgrades.ToArray()
}

function Install-LauncherHealthUpdates {
  $updates = @($script:healthUpgrades | Sort-Object { switch ($_.Kind) { 'WinGet' { 0 } 'pip' { 1 } default { 2 } } })
  $script:healthUpgrades = @()
  $failures = 0
  $python = $null
  for ($i = 0; $i -lt $updates.Count; $i++) {
    $update = $updates[$i]
    Write-UpdateProgress "$($i + 1)/$($updates.Count) $($update.Name)" ([int][Math]::Floor(95 * $i / $updates.Count))
    Write-Step "Updating $($update.Name)..." Cyan
    try {
      switch ($update.Kind) {
        'WinGet' { Install-Winget $update.Id $update.Name -Upgrade }
        'pip' {
          if (-not $python) {
            $pythonRuntime = Find-SupportedPython
            if (-not $pythonRuntime) { throw 'A compatible Python runtime is required.' }
            $python = Ensure-PythonPackages $pythonRuntime.Path -UseEnvironment
          }
          & { $ErrorActionPreference = 'Continue'; & $python -m pip install --upgrade --no-input --disable-pip-version-check $update.Name 2>&1 | Write-NativeLog }
          if ($LASTEXITCODE -ne 0) { throw "pip returned $LASTEXITCODE." }
        }
        'npm' {
          $node = Find-SupportedNode
          if (-not $node) { throw 'A compatible Node.js and npm are required.' }
          Ensure-NpmDependencies $node.Npm -Repair
        }
      }
      Write-Step "$($update.Name) updated." Green
    } catch {
      $failures++
      Write-Step "$($update.Name): $($_.Exception.Message)" Red
    }
  }
  Write-UpdateProgress $(if ($failures) { "Dependency updates finished with $failures errors" } else { 'Dependency updates complete' }) 100
}

function Start-LauncherHealthCheck {
  $worker = [PowerShell]::Create()
  $progress = [Collections.Concurrent.ConcurrentQueue[object]]::new()
  try {
    $runtime = @{}
    foreach ($entry in $script:runner.GetEnumerator()) { $runtime[$entry.Key] = $entry.Value }
    $functions = @('Set-LauncherHealth', 'Get-LauncherHttpHealth', 'Find-Command', 'Find-SupportedNode',
      'Test-NodeVersion', 'Invoke-LauncherToolProbe', 'Get-LauncherWingetCandidates',
      'New-LauncherProcessInfo', 'ConvertTo-LauncherProcessArguments', 'Stop-LauncherProcess',
      'Test-LauncherConnection', 'Start-LauncherInternetProbe', 'Complete-LauncherInternetProbe') |
      ForEach-Object { "function $_ {`n$((Get-Command $_ -CommandType Function).ScriptBlock)`n}" }
    [void]$worker.AddScript(($functions -join "`n"))
    [void]$worker.AddScript({
      param($Root, $ChartRoot, $PythonPackages, $ChartFiles, $EngineEntryPoints, $PythonPackageFiles, $runner, $OnWindows, $Progress)
      $script:runner = $runner
      $script:OnWindows = $OnWindows
      $script:healthProgress = $Progress
      function Write-Step {}
      try {
        Set-LauncherHealth -ProbeConnection
        @{ Entries = @($script:health); Upgrades = @($script:healthUpgrades) }
      } finally {
        if ($script:internetClient) { $script:internetClient.Dispose() }
      }
    }.ToString()).AddArgument($Root).AddArgument($ChartRoot).AddArgument($PythonPackages).AddArgument($ChartFiles).
      AddArgument($EngineEntryPoints).AddArgument($PythonPackageFiles).AddArgument($runtime).
      AddArgument($script:OnWindows).AddArgument($progress)
    return @{ Worker = $worker; Task = $worker.BeginInvoke(); Progress = $progress }
  } catch {
    $worker.Dispose()
    throw
  }
}

function Receive-LauncherHealthProgress($Check, [Collections.Specialized.OrderedDictionary]$Entries) {
  $updated = $false
  $entry = $null
  while ($Check.Progress.TryDequeue([ref]$entry)) {
    $Entries[$entry.Name] = $entry
    $updated = $true
    if (!$script:screenActive) {
      $color = switch ($entry.Status) { 'Ready' { 'Green' } 'Failed' { 'Red' } 'Update' { 'Yellow' } default { 'Gray' } }
      Write-LauncherText "$($entry.Name)  $($entry.Status)  $($entry.Detail)" $color
    }
  }
  if ($updated) { $script:health = @($Entries.Values) }
  return $updated
}

function Start-DevServer([string]$Node, [string]$Python) {
  $env:TRADINGBOT_PYTHON = $Python
  $env:TRADINGBOT_PROJECT_ROOT = $Root

  $serverArgs = @('--input-type=module', '--eval', $ServerProgram, '--')
  if ($Loopback) { $serverArgs += '--loopback' }
  if ($script:stableChartPort) { $serverArgs += "--port=$script:stableChartPort" }
  $processInfo = New-LauncherProcessInfo $Node $ChartRoot $serverArgs
  $processInfo.EnvironmentVariables['TRADINGBOT_LAUNCHER_PID'] = [string]$PID
  $processInfo.EnvironmentVariables['TRADINGBOT_LAUNCHER_SESSION'] = $script:verificationSession
  $processInfo.RedirectStandardInput = $true
  $process = [Diagnostics.Process]::Start($processInfo)
  $script:launcherDiagnosticInput = $process.StandardInput
  $interactiveInput = -not [Console]::IsInputRedirected
  $oldControlMode = $false
  $resourceMonitor = $null
  $resourceTask = $null
  $lastResourceSample = $null
  $totalMemory = 0L
  $nextResourceSample = 0L
  $resourcePeriod = 3 * [Diagnostics.Stopwatch]::Frequency
  $connectionTasks = @()
  $connectionMisses = 0
  $nextConnectionProbe = [DateTime]::UtcNow
  $productionClock = [Diagnostics.Stopwatch]::StartNew()
  $nextProductionCheck = [TimeSpan]::Zero
  $productionCheck = $null
  $diagnosticCheck = $null
  $diagnosticEntries = [ordered]@{}
  $discardProductionResult = $false
  $healthClient = $null
  $healthTask = $null
  $healthOutageSince = $null
  $healthProbeStarted = 0L
  $script:launcherResources = $null

  try {
    $script:addresses = @('Waiting for the Chart server')
    $script:runner.LocalUrl = ''
    $script:controls = 'Server'
    $script:runner.ServerPid = $process.Id
    $script:runner.ServerSince = [DateTime]::UtcNow
    Write-LauncherEvent 'Server' 'Starting' Cyan
    if ($interactiveInput) {
      $oldControlMode = [Console]::TreatControlCAsInput
      [Console]::TreatControlCAsInput = $true
    }
    $readers = @{ Log = $process.StandardOutput; Error = $process.StandardError }
    $reads = @{ Log = $readers.Log.ReadLineAsync(); Error = $readers.Error.ReadLineAsync() }
    $deadline = [DateTime]::UtcNow.AddSeconds(75)
    $ready = $false
    $port = 0
    $nextAddressRefresh = [DateTime]::UtcNow
    $previousTick = ''
    while (-not $process.HasExited -or $reads.Log -or $reads.Error) {
      foreach ($stream in @('Log', 'Error')) {
        for ($n = 0; $n -lt 40 -and $reads[$stream] -and $reads[$stream].IsCompleted; $n++) {
          $line = $reads[$stream].GetAwaiter().GetResult()
          if ($null -eq $line) { $reads[$stream] = $null; break }
          $reads[$stream] = $readers[$stream].ReadLineAsync()
          if ($stream -eq 'Log' -and $line -match '^TRADINGBOT_VITE_READY ([0-9]{1,5})$') {
            $ready = $true
            $port = [int]$Matches[1]
            $script:stableChartPort = $port
            $script:lastServerReadyAt = [DateTime]::UtcNow
            if ($script:supervisorStatus) {
              try { [IO.File]::WriteAllText($script:supervisorStatus, [string]$port) } catch [IO.IOException] {}
            }
            $nextHealthProbe = $script:lastServerReadyAt.AddSeconds(5)
            $nextAddressRefresh = [DateTime]::UtcNow.AddSeconds(5)
            Write-LauncherEvent 'Ready' ([string]$port) Green
            Restore-LauncherReleaseStatus
            Send-LauncherReleaseStatus
            Write-Step 'TradingBot responded over HTTP.' Green
            if ($script:OnWindows -and $script:openedBrowserUrl -ne $script:runner.LocalUrl) {
              try {
                Start-Process -FilePath $script:runner.LocalUrl -ErrorAction Stop
                $script:openedBrowserUrl = $script:runner.LocalUrl
              } catch {
                Write-Step "Could not open the default browser: $($_.Exception.Message)" Yellow
              }
            }
            if ($AfterUpdate -and $script:updateProgress.Complete -lt 100) {
              Write-UpdateProgress 'Update complete' 100
              Write-Step "[OK] Production $($script:runner.Version) installed." Green
              Write-Step '[OK] Project and dependency checks passed.' Green
              Write-Step '[OK] Chart restarted and responded over HTTP.' Green
            }
          } elseif ($line.Trim()) {
            $level = if ($stream -eq 'Error') { 'Red' } else { 'Gray' }
            Write-Step $line $level -ChildOutput
          }
        }
      }
      if (-not $ready -and [DateTime]::UtcNow -ge $deadline) { throw 'The server did not become ready within 75 seconds.' }
      if ($script:stopSignal -and $script:stopSignal.WaitOne(0)) { return 'Stopped' }
      $key = Read-LauncherKey
      if ($key -eq 'K' -and $script:OnWindows -and -not $script:processView) {
        Open-LauncherProcessView
        $key = $null
      }
      if ($script:processView) {
        if (Update-LauncherProcessView $key) { return 'Stopped' }
        $key = $null
      }
      if ($key -eq 'R') {
        $script:verificationSession = [Guid]::NewGuid().ToString('N')
        return 'Restart'
      }
      if ($key -eq 'H') {
        Set-LauncherViewKey $key
        if ($script:screenView.Mode -eq 'Health') {
          if (!$diagnosticCheck) {
            $diagnosticEntries.Clear()
            $dependencyNames = @(if ($script:OnWindows) { 'WinGet' }) + @('Node.js', 'npm', 'Python', 'pip') + @($PythonPackages) + @('FARAZ browser')
            foreach ($name in $dependencyNames) {
              if (!$name) { continue }
              $diagnosticEntries[$name] = @{ Name = $name; Status = 'Pending'; Detail = 'Waiting' }
            }
            foreach ($name in @('Project files', 'Local state', 'Chart HTTP', 'Runtime API', 'Candle inventory', 'Workspace settings', 'Calculation report', 'Indicator Engine', 'Internet')) {
              $diagnosticEntries[$name] = @{ Name = $name; Status = 'Pending'; Detail = 'Waiting'; Category = 'Project' }
            }
            $script:health = @($diagnosticEntries.Values)
            $script:healthUpgrades = @()
            if (!$productionCheck) { $nextProductionCheck = [TimeSpan]::Zero }
            try { $diagnosticCheck = Start-LauncherHealthCheck }
            catch { Write-Step "Health check failed: $($_.Exception.Message)" Red }
          }
        }
        if ($script:screenActive) { Show-LauncherFrame }
        $key = $null
      }
      if ($key -eq 'U') {
        $healthUpdate = $script:screenView.Mode -eq 'Health'
        if ($healthUpdate) {
          try {
            $connected = Test-LauncherConnection
            Set-LauncherConnectionState $(if ($connected) { 'Online' } else { 'Disconnected' })
            if ($connected) { Set-LauncherHealth -Online }
            else { $script:healthUpgrades = @() }
          } catch {
            $script:healthUpgrades = @()
            Write-Step "Dependency checks failed: $($_.Exception.Message)" Red
          }
        }
        $script:screenView.Mode = 'Activity'
        $script:screenView.Offset = 0
        $script:screenView.History = $null
        $script:screenView.JumpToStart = $false
        $script:updateProgress = @{ Stage = ''; Complete = 0; Download = -1 }
        if ($healthUpdate) {
          if ($script:runner.Internet -eq 'Disconnected') { Write-Step 'Internet is disconnected. Dependency updates were not started.' Red }
          elseif ($script:healthUpgrades.Count) { return 'HealthUpdate' }
          else { Write-Step 'No dependency updates are available from the checked sources.' Cyan }
        } else {
          $discardProductionResult = [bool]$productionCheck
          $script:ignoredProduction = $null
          Write-Step 'Checking GitHub production...' Cyan
          Invoke-LauncherUpdate -Manual
          Set-LauncherReleaseStatus $script:runner.Version $script:runner.Latest $script:runner.ProductionCommit
          $nextProductionCheck = $productionClock.Elapsed + $script:productionCheckInterval
        }
        if (-not $healthUpdate -and $script:pendingUpdate) {
          if (Prepare-LauncherPendingUpdate) {
            Write-Step 'Stopping Chart to apply the source update.' Cyan
            return 'Update'
          }
        }
      }
      if ($key -eq 'Escape' -and -not $script:screenActive) { Set-LauncherViewKey $key }
      if ($key -eq 'C') { Copy-LauncherLocalUrl }
      if ($key -in @('Q', 'Ctrl+C')) { return 'Stopped' }
      $now = [DateTime]::UtcNow
      $connectionChanged = $false
      $diagnosticsUpdated = $false
      if ($diagnosticCheck) {
        $diagnosticsUpdated = Receive-LauncherHealthProgress $diagnosticCheck $diagnosticEntries
        if ($diagnosticCheck.Task.IsCompleted) {
          try {
            $result = $diagnosticCheck.Worker.EndInvoke($diagnosticCheck.Task) | Select-Object -Last 1
            if (!$result) { throw 'No health results returned.' }
            $script:health = @($result.Entries)
            $script:healthUpgrades = @($result.Upgrades)
            $diagnosticsUpdated = $true
          } catch { Write-Step "Health check failed: $($_.Exception.Message)" Red }
          finally { $diagnosticCheck.Worker.Dispose(); $diagnosticCheck = $null }
        }
      }
      if ($ready) {
        if ($healthTask -and $healthTask.IsCompleted) {
          $healthy = $false
          try {
            $response = $healthTask.GetAwaiter().GetResult()
            try { $healthy = $response.IsSuccessStatusCode }
            finally { $response.Dispose() }
          } catch { }
          $healthTask = $null
          if (Test-LauncherHealthRestart $healthy ([ref]$healthOutageSince) $healthProbeStarted) {
            throw 'The local Chart API stopped responding to health checks for at least 30 seconds.'
          }
        }
        if (!$healthTask -and $now -ge $nextHealthProbe) {
          if (!$healthClient) {
            Add-Type -AssemblyName System.Net.Http
            $handler = [Net.Http.HttpClientHandler]::new()
            $handler.UseProxy = $false
            $healthClient = [Net.Http.HttpClient]::new($handler)
            $healthClient.Timeout = [TimeSpan]::FromSeconds(3)
          }
          $healthProbeStarted = [Diagnostics.Stopwatch]::GetTimestamp()
          $healthTask = $healthClient.GetAsync("http://127.0.0.1:$port/api/health")
          $nextHealthProbe = $now.AddSeconds(5)
        }
        if ($connectionTasks.Count -and -not ($connectionTasks | Where-Object { -not $_.IsCompleted })) {
          $online = Complete-LauncherInternetProbe $connectionTasks
          $connectionTasks = @()
          $connectionChanged = Update-LauncherProbeState $online ([ref]$connectionMisses)
        }
        if (-not $connectionTasks.Count -and $now -ge $nextConnectionProbe) {
          try { $connectionTasks = @(Start-LauncherInternetProbe) }
          catch { $connectionTasks = @() }
          $nextConnectionProbe = $now.AddSeconds(3)
          if (-not $connectionTasks.Count) {
            $changed = Update-LauncherProbeState $false ([ref]$connectionMisses)
            $connectionChanged = $connectionChanged -or $changed
          }
        }
        if ($connectionChanged -and $script:runner.Internet -eq 'Disconnected') {
          $nextProductionCheck = [TimeSpan]::Zero
          $discardProductionResult = [bool]$productionCheck
          if (-not $SkipUpdateCheck -and $script:runner.Latest -eq 'Checking') {
            Write-LauncherEvent 'Latest' 'Unavailable'
            Write-LauncherEvent 'Update' 'Check deferred' Yellow
          }
        }
        if ($productionCheck -and $productionCheck.Task.IsCompleted) {
          try {
            if (-not $discardProductionResult) { Complete-LauncherProductionCheck $productionCheck }
          } catch {
            $script:pendingUpdate = $null
            if ($script:runner.UpdateNotice) { Write-LauncherEvent 'UpdateNotice' '' }
            Write-LauncherEvent 'Latest' 'Unavailable'
            Write-LauncherEvent 'Update' 'Check deferred' Yellow
            Write-Step "GitHub production lookup failed. $($_.Exception.Message)" Yellow
          } finally {
            $productionCheck.Worker.Dispose()
            $productionCheck = $null
            if (-not $discardProductionResult) { $nextProductionCheck = $productionClock.Elapsed + $script:productionCheckInterval }
          }
        }
        if (-not $SkipUpdateCheck -and -not $productionCheck -and $script:runner.Internet -eq 'Online' -and
            $productionClock.Elapsed -ge $nextProductionCheck) {
          $nextProductionCheck = $productionClock.Elapsed + $script:productionCheckInterval
          $discardProductionResult = $false
          try { $productionCheck = Start-LauncherProductionCheck }
          catch { Write-Step "Could not start the GitHub version check. $($_.Exception.Message)" Yellow }
        }
      }
      if ($script:screenActive) {
        $resourceUpdated = $false
        if ($ready) {
          if ($resourceTask -and $resourceTask.IsCompleted) {
            try {
              $sample = $resourceMonitor.EndInvoke($resourceTask) | Select-Object -First 1
              if ($sample) {
                if ($sample.Total) { $totalMemory = $sample.Total }
                if (-not $lastResourceSample) { $nextResourceSample = $sample.At + $resourcePeriod }
                $script:launcherResources = Get-LauncherResourceUsage $lastResourceSample $sample $totalMemory
                $lastResourceSample = $sample
              }
            } catch {
              $script:launcherResources = $null
              $lastResourceSample = $null
            }
            $resourceTask = $null
            $resourceUpdated = $true
          }
          $resourceClock = [Diagnostics.Stopwatch]::GetTimestamp()
          if (-not $resourceTask -and $resourceClock -ge $nextResourceSample) {
            if (-not $resourceMonitor) {
              $resourceMonitor = [PowerShell]::Create()
              $sampler = (Get-Command Get-LauncherResourceSnapshot -CommandType Function).ScriptBlock.ToString()
            }
            $resourceMonitor.Commands.Clear()
            [void]$resourceMonitor.AddScript($sampler).AddArgument($PID).AddArgument($process.Id).AddArgument($script:OnWindows).AddArgument($totalMemory -eq 0)
            $resourceTask = $resourceMonitor.BeginInvoke()
            if ($resourceClock - $nextResourceSample -ge $resourcePeriod) { $nextResourceSample = $resourceClock }
            $nextResourceSample += $resourcePeriod
          }
        }
        $tick = $now.ToString('HH:mm:ss')
        $size = "$([Console]::WindowWidth)x$([Console]::WindowHeight)"
        if ($key) { Set-LauncherViewKey $key }
        $repaintDue = $script:screenView.RepaintAt -and $now -ge $script:screenView.RepaintAt
        if ($key -or $connectionChanged -or $resourceUpdated -or $diagnosticsUpdated -or $repaintDue -or $size -ne $script:screenView.Size -or $tick -ne $previousTick) {
          $previousTick = $tick
          if ($ready -and -not $Loopback -and $now -ge $nextAddressRefresh) {
            $script:addresses = @(Get-LauncherAddresses $port)
            $nextAddressRefresh = $now.AddSeconds(5)
          }
          Show-LauncherFrame
        }
      }
      Start-Sleep -Milliseconds 65
    }
    if ($process.ExitCode -ne 0) { throw "Vite exited with code $($process.ExitCode)." }
    if (-not $ready) { throw 'The server stopped before reporting readiness.' }
    return 'Exited'
  } finally {
    $script:launcherDiagnosticInput = $null
    if ($diagnosticCheck) {
      try { [void]$diagnosticCheck.Worker.BeginStop($null, $null) } catch {}
      $diagnosticCheck.Worker.Dispose()
    }
    if ($script:connectionTone) {
      $script:connectionTone.Stream.Dispose()
      $script:connectionTone.Dispose()
      $script:connectionTone = $null
    }
    if ($script:processView) { Close-LauncherProcessView -Quiet }
    if ($productionCheck) {
      try { [void]$productionCheck.Worker.BeginStop($null, $null) } catch {}
    }
    if ($resourceMonitor) { $resourceMonitor.Dispose() }
    if ($healthClient) { $healthClient.Dispose() }
    $script:runner.ServerPid = $null
    $script:runner.ServerSince = $null
    try {
      if ($interactiveInput) { [Console]::TreatControlCAsInput = $oldControlMode }
      if ($ready -and -not $process.HasExited) {
        # Closing stdin lets Vite run its shutdown handlers before an owned
        # process-tree stop is needed.
        $process.StandardInput.Close()
        [void]$process.WaitForExit(3000)
      }
    } finally {
      try { Stop-LauncherProcess $process }
      finally {
        $process.Dispose()
        if ($productionCheck) { $productionCheck.Worker.Dispose() }
      }
    }
  }
}

function ConvertTo-LauncherProcessArguments([string[]]$Arguments) {
  # ProcessStartInfo on .NET Framework takes a Windows command line.
  return ($Arguments | ForEach-Object {
    '"' + (($_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"'
  }) -join ' '
}

function New-LauncherProcessInfo([string]$Executable, [string]$Directory, [string[]]$Arguments) {
  $info = [Diagnostics.ProcessStartInfo]::new()
  $info.FileName = $Executable
  if ($info.PSObject.Properties['ArgumentList']) {
    foreach ($argument in $Arguments) { $info.ArgumentList.Add($argument) }
  } else {
    $info.Arguments = ConvertTo-LauncherProcessArguments $Arguments
  }
  $info.WorkingDirectory = $Directory
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $info.StandardOutputEncoding = [Text.Encoding]::UTF8
  $info.StandardErrorEncoding = [Text.Encoding]::UTF8
  return $info
}

function Stop-LauncherProcess([Diagnostics.Process]$Process) {
  if ($Process.HasExited) { return }
  if ($PSVersionTable.PSEdition -eq 'Core') {
    try { $Process.Kill($true) }
    catch [InvalidOperationException] { if (-not $Process.HasExited) { throw } }
  } else {
    & { $ErrorActionPreference = 'Continue'; & "$env:SystemRoot\System32\taskkill.exe" /PID $Process.Id /T /F 2>&1 | Out-Null }
    if (-not $Process.HasExited) { $Process.Kill() }
  }
  [void]$Process.WaitForExit(5000)
  if (-not $Process.HasExited) { throw "Process $($Process.Id) did not exit." }
}

function Get-LauncherInstances {
  param([string]$LauncherPath, [int]$LauncherId)
  $ErrorActionPreference = 'Stop'
  $self = Get-Process -Id $LauncherId
  try {
    $sessionId = $self.SessionId
    $started = $self.StartTime.ToUniversalTime().Ticks
    @{ Id = $LauncherId; Started = $started; Key = "$LauncherId/$started"; Current = $true
      Path = Split-Path -Parent (Split-Path -Parent $LauncherPath) }
  } finally { $self.Dispose() }
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $scriptFiles = @{}
  foreach ($candidate in Get-CimInstance Win32_Process -Filter "SessionId=$sessionId AND (Name='powershell.exe' OR Name='pwsh.exe')" -OperationTimeoutSec 2) {
    $id = [int]$candidate.ProcessId
    if ($id -eq $LauncherId) { continue }
    if ($candidate.CommandLine -notmatch '^(?:"[^"]+"|\S+)(?:(?!\s+"?-(?:file|f|command|c|encodedcommand|enc)"?(?:\s|$)).)*\s+"?-(?:file|f)"?\s+(?:"([^"]+)"|(\S+))') { continue }
    $file = if ($Matches[1]) { $Matches[1] } else { $Matches[2] }
    if ($file -notmatch '^(?:[A-Za-z]:[\\/]|\\\\).*[\\/]scripts[\\/]start(?:-preview)?\.ps1$') { continue }
    if (-not $scriptFiles.ContainsKey($file)) {
      try {
        $source = Get-Content -LiteralPath $file -Raw -ErrorAction Stop
        $scriptFiles[$file] = $source -and $source.Contains('TradingBotLauncher_') -and $source.Contains('TRADINGBOT_VITE_READY')
      } catch { $scriptFiles[$file] = $false }
    }
    try {
      $owner = Invoke-CimMethod -InputObject $candidate -MethodName GetOwnerSid -OperationTimeoutSec 2
      if ($owner.ReturnValue -ne 0 -or $owner.Sid -ne $sid) { continue }
      $process = Get-Process -Id $id -ErrorAction SilentlyContinue
      if (-not $process) { continue }
      try {
        $started = $process.StartTime.ToUniversalTime().Ticks
        if (-not $candidate.CreationDate -or [Math]::Abs($started - $candidate.CreationDate.ToUniversalTime().Ticks) -gt [TimeSpan]::TicksPerSecond) { continue }
        try {
          $supervisor = [Threading.EventWaitHandle]::OpenExisting("TradingBot-supervisor-$id-$started")
          $supervisor.Dispose()
          continue
        } catch [Threading.WaitHandleCannotBeOpenedException] {}
        if (-not $scriptFiles[$file]) {
          try { $identity = [Threading.EventWaitHandle]::OpenExisting("TradingBot-stop-$id-$started"); $identity.Dispose() }
          catch { continue }
        }
        @{ Id = $id; Started = $started; Key = "$id/$started"; Current = $false
          Path = Split-Path -Parent (Split-Path -Parent $file) }
      } finally { $process.Dispose() }
    } catch { continue }
  }
}

function Resolve-LauncherProcessSelection([string]$Line, [hashtable]$Numbers) {
  if ($Line -notmatch '^\s*[1-9][0-9]*(?:\s*,\s*[1-9][0-9]*)*\s*$') { throw 'Enter process numbers separated by commas.' }
  $selected = [Collections.Generic.List[object]]::new()
  foreach ($number in ($Line.Trim() -split '\s*,\s*' | Select-Object -Unique)) {
    if (-not $Numbers.ContainsKey($number)) { throw "Process number $number is no longer available." }
    $selected.Add($Numbers[$number])
  }
  return $selected.ToArray()
}

function Set-LauncherProcessEntries($View, [object[]]$Entries) {
  $live = @{}
  foreach ($entry in ($Entries | Sort-Object { $_.Started }, { $_.Id })) {
    if (-not $View.Numbers.ContainsKey($entry.Key)) {
      $View.Next = [int]$View.Next + 1
      $View.Numbers[$entry.Key] = $View.Next
    }
    $entry.Number = $View.Numbers[$entry.Key]
    $live[[string]$entry.Number] = $entry
  }
  $View.Entries = $live
}

function Get-LauncherProcessLayout([int]$Width, [int]$Rows) {
  $view = $script:processView
  $entries = @($view.Entries.Values | Sort-Object { $_.Number })
  $banner = @(Get-LauncherBanner $Width 'Kill All')
  $pageSize = [Math]::Max(1, $Rows - $banner.Count - 7)
  $view.Skip = [Math]::Min($view.Skip, [Math]::Max(0, $entries.Count - $pageSize))
  $status = if ($view.ScanFailed) { 'scan unavailable' } elseif ($view.Task) { "$($entries.Count) live / scanning" } else { "$($entries.Count) live" }
  $banner
  New-LauncherRow $Width @()
  New-LauncherPanelTop $Width 'KILL ALL' $status $(if ($view.ScanFailed) { 'Caution' } else { 'LogOk' }) -Regular
  New-LauncherPanelRow $Width @('AddressLabel', 'NO.  PID      CHECKOUT')
  $shown = @($entries | Select-Object -Skip $view.Skip -First $pageSize)
  foreach ($entry in $shown) {
    $tone = if ($entry.Current) { 'Accent' } else { 'Text' }
    $label = if ($entry.Current) { '(current) ' } else { '' }
    New-LauncherPanelRow $Width @($tone, ('{0,-5}{1,-9}{2}{3}' -f $entry.Number, $entry.Id, $label, $entry.Path))
  }
  if (-not $entries.Count) { New-LauncherPanelRow $Width @('Muted', 'Discovering launchers...') }
  for ($blank = [Math]::Max(1, $shown.Count); $blank -lt $pageSize; $blank++) { New-LauncherPanelRow $Width @() }
  New-LauncherPanelBottom $Width
  New-LauncherRow $Width @('Heading', '  Number: ', 'Text', $view.Input)
  New-LauncherRow $Width @('Text', $view.Note)
  New-LauncherFooterRow $Width '[Enter] Stop selected  [Esc] Back  [Up/Down] Scroll' -ShowClock
}

function Open-LauncherProcessView {
  $script:processView = @{ Entries = @{}; Numbers = @{}; Next = 0; Skip = 0; Input = ''; Note = '  Enter numbers such as 1 or 1,2,3.'
    Scanner = [PowerShell]::Create(); Task = $null; NextRefresh = [DateTime]::MinValue; ScanFailed = $false; Signature = '' }
  $self = Get-Process -Id $PID
  try {
    $started = $self.StartTime.ToUniversalTime().Ticks
    Set-LauncherProcessEntries $script:processView @(@{ Id = $PID; Started = $started; Key = "$PID/$started"; Current = $true; Path = $Root })
  } finally { $self.Dispose() }
  $script:screenView.Mode = 'Processes'
  if ($script:screenActive) { Show-LauncherFrame }
  else { Write-LauncherText '  KILL ALL - [Esc] Back' Cyan }
}

function Close-LauncherProcessView([switch]$Quiet) {
  $view = $script:processView
  $script:processView = $null
  $script:screenView.Mode = 'Activity'
  $script:screenView.Offset = 0
  $script:screenView.History = $null
  $script:screenView.JumpToStart = $false
  if ($view -and $view.Scanner) { try { $view.Scanner.Dispose() } catch {} }
  if (-not $Quiet) {
    if ($script:screenActive) { Show-LauncherFrame }
    else { Write-LauncherText '  Back to launcher. [K] Kill All' Cyan }
  }
}

function Request-LauncherStop($Entry, [switch]$SignalOnly) {
  $process = Get-Process -Id $Entry.Id -ErrorAction SilentlyContinue
  if (-not $process) { return 'Already exited' }
  try {
    [void]$process.Handle
    if ($process.StartTime.ToUniversalTime().Ticks -ne $Entry.Started) { return 'Already exited (PID reused)' }
    $signal = $null
    try { $signal = [Threading.EventWaitHandle]::OpenExisting("TradingBot-stop-$($Entry.Id)-$($Entry.Started)") }
    catch [Threading.WaitHandleCannotBeOpenedException] {}
    if ($signal) {
      try { [void]$signal.Set() } finally { $signal.Dispose() }
      if ($SignalOnly) { return 'Stop requested' }
      if ($process.WaitForExit(4000)) { return 'Stopped' }
      if ($process.StartTime.ToUniversalTime().Ticks -ne $Entry.Started) { return 'Already exited (PID reused)' }
      Stop-LauncherProcess $process
      return 'Stopped (forced)'
    }
    if ($SignalOnly) { return 'Force required' }
    Stop-LauncherProcess $process
    return 'Stopped'
  } finally { $process.Dispose() }
}

function Update-LauncherProcessView([string]$Key) {
  $view = $script:processView
  if ($Key -eq 'Escape') { Close-LauncherProcessView; return $false }
  if ($Key -eq 'Ctrl+C') { return $true }
  $changed = $false
  if ($view.Task -and $view.Task.IsCompleted) {
    try {
      $entries = @($view.Scanner.EndInvoke($view.Task))
      if ($view.Scanner.HadErrors) { throw 'Process discovery returned errors.' }
      Set-LauncherProcessEntries $view $entries
      if ($view.ScanFailed) { $view.Note = '  Enter numbers such as 1 or 1,2,3.' }
      $view.ScanFailed = $false
    } catch {
      $view.ScanFailed = $true
      $view.Note = "  Could not refresh processes: $($_.Exception.Message)"
    }
    $view.Task = $null
    $view.NextRefresh = [DateTime]::UtcNow.AddSeconds(1)
    $changed = $true
  }
  if (-not $view.Task -and [DateTime]::UtcNow -ge $view.NextRefresh) {
    $view.Scanner.Commands.Clear()
    $view.Scanner.Streams.Error.Clear()
    $body = (Get-Command Get-LauncherInstances -CommandType Function).ScriptBlock.ToString()
    [void]$view.Scanner.AddScript($body).AddArgument((Join-Path $Root 'scripts/start.ps1')).AddArgument($PID)
    $view.Task = $view.Scanner.BeginInvoke()
  }
  switch -Regex ($Key) {
    '^(Up|Down)Arrow$' {
      if ($Key -eq 'UpArrow') { $view.Skip = [Math]::Max(0, $view.Skip - 1) } else { $view.Skip++ }
      $changed = $true
    }
    '^Backspace$' { if ($view.Input.Length) { $view.Input = $view.Input.Substring(0, $view.Input.Length - 1); $changed = $true } }
    '^[0-9, ]$' { if ($view.Input.Length -lt 100) { $view.Input += $Key; $changed = $true } }
    '^Enter$' {
      $changed = $true
      try {
        if ($view.ScanFailed) { throw 'Wait for a successful process refresh before stopping any launcher.' }
        $selected = @(Resolve-LauncherProcessSelection $view.Input $view.Entries)
        $currentSelected = $false
        $results = @()
        foreach ($entry in $selected) {
          if (-not $entry.Current) { try { $null = Request-LauncherStop $entry -SignalOnly } catch {} }
        }
        foreach ($entry in $selected) {
          if ($entry.Current) { $currentSelected = $true; continue }
          try { $results += "PID $($entry.Id): $(Request-LauncherStop $entry)" }
          catch { $results += "PID $($entry.Id): $($_.Exception.Message)" }
        }
        foreach ($result in $results) { Write-Step $result Gray }
        if ($currentSelected) { return $true }
        $view.Input = ''
        $view.Note = '  ' + ($results -join '; ')
        $view.NextRefresh = [DateTime]::MinValue
      } catch { $view.Note = "  $($_.Exception.Message)" }
    }
  }
  if ($script:screenActive) { if ($changed) { Show-LauncherFrame } }
  else {
    $signature = (($view.Entries.Values | Sort-Object { $_.Number } | ForEach-Object { "$($_.Number)/$($_.Key)" }) -join ',') + "|$($view.Note)"
    if ($signature -ne $view.Signature) {
      foreach ($entry in $view.Entries.Values | Sort-Object { $_.Number }) {
        $label = if ($entry.Current) { ' (current)' } else { '' }
        Write-LauncherText "  $($entry.Number)  PID $($entry.Id)$label  $($entry.Path)"
      }
      Write-LauncherText $view.Note
      $view.Signature = $signature
      $changed = $true
    }
    if ($changed) { Write-LauncherText "  Number: $($view.Input)  [Enter] Stop selected  [Esc] Back" }
  }
  return $false
}

function Confirm-LauncherReplacement([string]$CheckoutId) {
  $script:preparing = $false
  $script:runner.Server = 'Waiting'
  $ours = @(Get-LauncherInstances (Join-Path $Root 'scripts/start.ps1') $PID)
  $started = ($ours | Where-Object Current).Started
  $others = @($ours | Where-Object { -not $_.Current -and $_.Path -eq $Root })
  $owners = @(foreach ($entry in $others) {
    try {
      $signal = [Threading.EventWaitHandle]::OpenExisting("TradingBot-owner-$CheckoutId-$($entry.Id)-$($entry.Started)")
      $signal.Dispose()
      $entry
    } catch [Threading.WaitHandleCannotBeOpenedException] {}
  })
  if ($owners.Count -eq 1) { $owner = $owners[0] }
  else {
    $older = @($others | Where-Object { $_.Started -lt $started })
    if ($older.Count -ne 1) { throw 'Another launcher owns this checkout, but its process could not be identified unambiguously.' }
    $owner = $older[0]
  }
  $script:controls = '[Y] Replace launcher  [Enter] Exit'
  Write-Step "TradingBot is already running here (launcher PID $($owner.Id)). Press Y to replace it or Enter to exit." Yellow
  if ([Console]::IsInputRedirected) { return $false }
  $oldControl = [Console]::TreatControlCAsInput
  try {
    [Console]::TreatControlCAsInput = $true
    while (-not $script:stopSignal -or -not $script:stopSignal.WaitOne(0)) {
      $key = Read-LauncherKey
      if ($key -eq 'Y') {
        $result = Request-LauncherStop $owner
        Write-Step "Launcher PID $($owner.Id): $result." Green
        return $true
      }
      if ($key -in @('Enter', 'Escape', 'Ctrl+C')) { break }
      Start-Sleep -Milliseconds 80
    }
    return $false
  } finally {
    [Console]::TreatControlCAsInput = $oldControl
  }
}

function Get-LauncherBundleVersion([string]$Directory) {
  $version = (Read-LauncherReleaseMetadata $Directory).ReleaseTag
  if ($version) { return $version }
  if ((Test-Path -LiteralPath (Join-Path $Directory '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    $tags = & git -C $Directory tag --list 'v[0-9]*' --sort=-version:refname 2>$null |
      Where-Object { $_ -match '^v\d+\.\d+\.\d+$' }
    foreach ($tag in $tags) {
      # Production tags point to runtime-only snapshots. Their annotation identifies the source commit.
      $annotation = (& git -C $Directory for-each-ref '--format=%(contents)' "refs/tags/$tag" 2>$null) -join "`n"
      $source = [regex]::Match($annotation, '(?m)^TradingBot-Main-Source: ([0-9a-f]{40,64})[ \t]*\r?$').Groups[1].Value
      if (!$source) { $source = "$tag^{commit}" }
      try {
        & git -C $Directory merge-base --is-ancestor $source HEAD 2>$null
        if ($LASTEXITCODE -eq 0) { return [string]$tag }
      } catch { continue }
    }
    return 'Development'
  }
  # Older GitHub source archives did not carry release metadata.
  $leaf = Split-Path -Leaf $Directory
  if ($leaf -match '^TradingBot-(v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?)$') {
    $label = $Matches[1]
    if (-not $label.StartsWith('v')) { $label = 'v' + $label }
    return "$label (folder)"
  }
  return 'Unknown'
}

function ConvertFrom-LauncherReleaseReadme([string]$Content) {
  if ($Content -cnotmatch '^# TradingBot production release\r?\n') { return }
  $blocks = [regex]::Matches($Content, '(?ms)^```json[ \t]*\r?\n(.*?)^```[ \t]*\r?$')
  if ($blocks.Count) {
    if ($blocks.Count -ne 1) { return }
    try { $metadata = ConvertFrom-Json -InputObject $blocks[0].Groups[1].Value -ErrorAction Stop }
    catch { return }
    if ($metadata.schemaVersion -ne 1 -or $metadata.branch -cne 'production' -or
        $metadata.releaseTag -notmatch '^v?[0-9][A-Za-z0-9.+-]*$') { return }
    return $metadata
  }
  $tags = [regex]::Matches($Content, '(?m)^Release-Tag: (v?[0-9][A-Za-z0-9.+-]*)[ \t]*\r?$')
  if ($tags.Count -eq 1) { return [pscustomobject]@{ releaseTag = $tags[0].Groups[1].Value } }
}

function Read-LauncherReleaseMetadata([string]$Directory) {
  $file = Join-Path $Directory 'readme.md'
  if (Test-Path -LiteralPath $file -PathType Leaf) {
    ConvertFrom-LauncherReleaseReadme (Get-Content -LiteralPath $file -Raw -Encoding UTF8)
  }
}

function Get-PublishedReleaseMetadata([string]$Commit) {
  if ($Commit -cnotmatch '^[0-9a-f]{40,64}$') { return }
  try {
    $readme = Invoke-WebRequest -Uri "https://raw.githubusercontent.com/suwjee/TradingBot/$Commit/readme.md" -UseBasicParsing -TimeoutSec 5
    ConvertFrom-LauncherReleaseReadme $readme.Content
  } catch {
    # Git still provides the verified revision when README cannot be reached.
    return
  }
}
function Invoke-LauncherGitHubApi([string]$Path) {
  $headers = @{ Accept = 'application/vnd.github+json'; 'User-Agent' = 'TradingBot-Launcher'; 'X-GitHub-Api-Version' = '2022-11-28' }
  Invoke-RestMethod -Uri "https://api.github.com/repos/suwjee/TradingBot/$Path" -Headers $headers -UseBasicParsing -TimeoutSec 15
}

function Get-GitHubProductionTagCommit([string]$Tag) {
  if ($Tag -cnotmatch '^v?[0-9][A-Za-z0-9.+-]*$') { return }
  $encoded = [uri]::EscapeDataString($Tag)
  $ref = Invoke-LauncherGitHubApi "git/ref/tags/$encoded"
  if ($ref.ref -cne "refs/tags/$Tag") { return }
  $object = $ref.object
  # GitHub Release titles and target_commitish do not identify a tagged commit.
  for ($depth = 0; $object.type -eq 'tag' -and $depth -lt 4; $depth++) {
    if ($object.sha -cnotmatch '^[0-9a-f]{40,64}$') { return }
    $object = (Invoke-LauncherGitHubApi "git/tags/$($object.sha)").object
  }
  if ($object.type -eq 'commit' -and $object.sha -cmatch '^[0-9a-f]{40,64}$') { return [string]$object.sha }
}

function Get-GitHubProductionApi {
  $tip = Invoke-LauncherGitHubApi 'git/ref/heads/production'
  $commit = [string]$tip.object.sha
  if ($tip.ref -cne 'refs/heads/production' -or $tip.object.type -ne 'commit' -or $commit -notmatch '^[0-9a-f]{40,64}$') {
    throw 'GitHub API did not return a valid production commit.'
  }
  $version = 'Revision ' + $commit.Substring(0, 8)
  try {
    $release = Invoke-LauncherGitHubApi 'releases/latest'
    $tag = [string]$release.tag_name
    $tagCommit = Get-GitHubProductionTagCommit $tag
    if ($tagCommit -and ($tagCommit -ceq $commit -or (Test-GitHubProductionAncestor $tagCommit $commit))) {
      $version = $tag
      $commit = $tagCommit
    }
  } catch {
    Write-Step 'Production commit was verified, but its release tag could not be verified.' Yellow
  }
  return [pscustomobject]@{ Commit = $commit; Version = $version }
}

function Test-GitHubProductionAncestor([string]$Ancestor, [string]$Descendant) {
  if ($Ancestor -cnotmatch '^[0-9a-f]{40,64}$' -or $Descendant -cnotmatch '^[0-9a-f]{40,64}$') { return $false }
  $comparison = Invoke-LauncherGitHubApi "compare/$($Ancestor)...$($Descendant)?per_page=1"
  return ($comparison.status -ceq 'ahead' -and $comparison.merge_base_commit.sha -ceq $Ancestor)
}

function Resolve-GitHubArchiveBase([string]$Tag, [string]$Candidate) {
  $installed = Get-GitHubProductionTagCommit $Tag
  if (!$installed -or $Candidate -cnotmatch '^[0-9a-f]{40,64}$') {
    throw 'The installed release tag or production commit could not be verified.'
  }
  if (!(Test-GitHubProductionAncestor $installed $Candidate)) {
    throw 'The installed release is ahead of or outside the published production history.'
  }
  return $installed
}

function Save-GitHubProductionArchive([string]$Commit, [string]$Destination) {
  if ($Commit -cnotmatch '^[0-9a-f]{40,64}$') { throw 'Invalid production archive commit.' }
  Invoke-WebRequest -Uri "https://codeload.github.com/suwjee/TradingBot/zip/$Commit" -UseBasicParsing -TimeoutSec 60 -OutFile $Destination
}

function Read-ProductionArchive([string]$ArchivePath, [string]$Commit, [string]$Destination) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $prefix = "TradingBot-$Commit/"
  $files = @{}
  $archive = [IO.Compression.ZipFile]::OpenRead($ArchivePath)
  try {
    foreach ($entry in $archive.Entries) {
      if ($entry.FullName.EndsWith('/')) { continue }
      if (!$entry.FullName.StartsWith($prefix, [StringComparison]::Ordinal) -or
          (($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000 -or
          ($entry.ExternalAttributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Production archive contains an unsupported file.'
      }
      $relative = $entry.FullName.Substring($prefix.Length)
      $parts = $relative.Split('/')
      if (($relative -cnotin @('.gitattributes', 'readme.md') -and $relative -cnotmatch '^(apps/chart|engine|scripts)/') -or
          $relative -match '^(apps/chart/state|scripts/git|scripts/verification)/' -or
          $relative -match '(?:^|/)(?:\.git|\.env(?:\..*)?|node_modules|\.venv|venv|__pycache__|dist|build|\.vite|\.?cache|caches|tmp|temp|temporary|logs?|secrets?|sessions?)(?:/|$)|\.(?:log|pem|key|har|pid|bak|tmp)$' -or
          $parts -match '[\x00-\x1f<>:"\\|?*]|[ .]$|^$|^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)' -or
          $files.ContainsKey($relative)) {
        throw "Production archive contains a protected or duplicate path: $relative"
      }
      $file = Join-Path $Destination $relative
      [void][IO.Directory]::CreateDirectory((Split-Path -Parent $file))
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file, $false)
      $files[$relative] = (Get-FileHash -LiteralPath $file).Hash
    }
    return $files
  } finally { $archive.Dispose() }
}

function Assert-LauncherArchiveFile([string]$Directory, [string]$Relative, [string]$ExpectedHash) {
  $parts = $Relative.Split('/')
  $path = $Directory
  for ($index = 0; $index -lt $parts.Count; $index++) {
    $path = Join-Path $path $parts[$index]
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    if (!$item) {
      if ($ExpectedHash) { throw "Installed file is missing: $Relative" }
      return
    }
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ($index -lt $parts.Count - 1 -and !$item.PSIsContainer)) {
      throw "A local path blocks the update: $Relative"
    }
  }
  if (!$ExpectedHash -or $item.PSIsContainer -or (Get-FileHash -LiteralPath $path).Hash -cne $ExpectedHash) {
    throw "A local file differs from the official installed release: $Relative"
  }
}

function Clear-LauncherArchiveStaging([string]$Directory, [string]$Staging) {
  if (!$Staging) { return }
  $item = Get-Item -LiteralPath $Staging -Force -ErrorAction SilentlyContinue
  if ($item.PSIsContainer -and $item.Name -cmatch '^\.tradingbot-update-[0-9a-f]{32}$' -and
      $item.Parent.FullName -ceq [IO.Path]::GetFullPath($Directory) -and
      !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Get-ProductionArchiveUpdatePlan([string]$Directory, [hashtable]$Pending) {
  $rootItem = Get-Item -LiteralPath $Directory -Force
  if ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Use an extracted release in a regular local directory.'
  }
  $installed = Resolve-GitHubArchiveBase $Pending.ArchiveTag $Pending.Candidate
  $Pending.Staging = Join-Path $Directory ('.tradingbot-update-' + [guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($Pending.Staging)
  $oldZip = Join-Path $Pending.Staging 'installed.zip'
  $newZip = Join-Path $Pending.Staging 'candidate.zip'
  Save-GitHubProductionArchive $installed $oldZip
  Save-GitHubProductionArchive $Pending.Candidate $newZip
  Write-UpdateProgress 'Checking the downloaded files' 33 100
  $oldDirectory = Join-Path $Pending.Staging 'installed'
  $newDirectory = Join-Path $Pending.Staging 'candidate'
  $oldFiles = Read-ProductionArchive $oldZip $installed $oldDirectory
  $newFiles = Read-ProductionArchive $newZip $Pending.Candidate $newDirectory
  if ((Read-LauncherReleaseMetadata $oldDirectory).releaseTag -cne $Pending.ArchiveTag -or
      (Read-LauncherReleaseMetadata $newDirectory).releaseTag -cne $Pending.Version) {
    throw 'The downloaded release README does not match the verified GitHub tag.'
  }
  $paths = @($oldFiles.Keys) + @($newFiles.Keys) | Sort-Object -Unique
  # Apply the version marker last so it reflects the installed source files.
  $paths = @($paths | Where-Object { $_ -cne 'readme.md' }) + @('readme.md')
  foreach ($relative in $paths) {
    $oldHash = $oldFiles[$relative]
    $newHash = $newFiles[$relative]
    Assert-LauncherArchiveFile $Directory $relative $oldHash
    if ($oldHash -cne $newHash) {
      [pscustomobject]@{ Relative = $relative; OldHash = $oldHash; NewHash = $newHash }
    }
  }
}

function Install-ProductionArchiveUpdate([string]$Directory, [hashtable]$Pending) {
  $applied = [Collections.Generic.List[object]]::new()
  foreach ($entry in $Pending.Paths) { Assert-LauncherArchiveFile $Directory $entry.Relative $entry.OldHash }
  try {
    foreach ($entry in $Pending.Paths) {
      $relative = $entry.Relative
      $target = Join-Path $Directory $relative
      $source = Join-Path (Join-Path $Pending.Staging 'candidate') $relative
      $backup = Join-Path (Join-Path $Pending.Staging 'backup') $relative
      if ($entry.OldHash) {
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $backup))
        if ($entry.NewHash) { [IO.File]::Replace($source, $target, $backup) }
        else { [IO.File]::Move($target, $backup) }
      } else {
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $target))
        [IO.File]::Move($source, $target)
      }
      $applied.Add(@{ Target = $target; Backup = $backup; Entry = $entry })
    }
  } catch {
    $installError = $_
    try {
      for ($index = $applied.Count - 1; $index -ge 0; $index--) {
        $file = $applied[$index]
        if (!$file.Entry.OldHash) { [IO.File]::Delete($file.Target) }
        elseif (!$file.Entry.NewHash) { [IO.File]::Move($file.Backup, $file.Target) }
        else {
          $discarded = Join-Path $Pending.Staging ([guid]::NewGuid().ToString('N'))
          [IO.File]::Replace($file.Backup, $file.Target, $discarded)
        }
      }
    } catch {
      $Pending.KeepStaging = $true
      throw "The update failed and could not be fully rolled back. Recovery files are in $($Pending.Staging). $($_.Exception.Message)"
    }
    throw $installError
  }
}

function Set-LauncherInstalledRelease($Metadata) {
  $script:runner.SourceCommit = ''
  $script:runner.ProductionCommit = ''
  $script:runner.InstalledPreparedAt = $Metadata.preparedAt
  $script:runner.ProductionPreparedAt = ''
  $script:runner.ProductionChartVersion = ''
  try { $chartVersion = (Get-Content -LiteralPath (Join-Path $ChartRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version }
  catch { $chartVersion = 'Unknown' }
  $script:runner.ChartVersion = $chartVersion
  $script:runner.Branch = if ($Metadata) { 'production' }
    elseif (Test-Path -LiteralPath (Join-Path $Root '.git')) { 'development checkout' }
    else { 'source bundle' }
  if ((Test-Path -LiteralPath (Join-Path $Root '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    try {
      $sourceCommit = & git -C $Root rev-parse HEAD 2>$null
      if ($LASTEXITCODE -eq 0 -and $sourceCommit -cmatch '^[0-9a-f]{40,64}$') {
        $script:runner.SourceCommit = [string]$sourceCommit
      }
    } catch { }
  }
  $version = if ($Metadata.releaseTag) { $Metadata.releaseTag } else { Get-LauncherBundleVersion $Root }
  Write-LauncherEvent 'Version' $version
}

function Invoke-LauncherUpdate([switch]$Manual, [switch]$ConnectionVerified) {
  $script:pendingUpdate = $null
  if ($script:runner.UpdateNotice) { Write-LauncherEvent 'UpdateNotice' '' }
  $connected = $ConnectionVerified.IsPresent
  if (!$connected) {
    try { $connected = Test-LauncherConnection }
    catch { Write-Step 'Internet probe failed.' Yellow }
  }
  Set-LauncherConnectionState $(if ($connected) { 'Online' } else { 'Disconnected' })
  $installed = Read-LauncherReleaseMetadata $Root
  Set-LauncherInstalledRelease $installed
  if (!$connected) {
    Write-LauncherEvent 'Latest' 'Unavailable'
    Write-LauncherEvent 'Update' 'Check deferred'
    if ($Manual) { Write-Step 'Internet is disconnected. The production update was not started.' Red }
    return
  }
  try { $candidate = Get-GitHubProductionApi }
  catch {
    Write-LauncherEvent 'Latest' 'Unavailable'
    Write-LauncherEvent 'Update' 'Check deferred' Yellow
    Write-Step "GitHub production lookup failed. $($_.Exception.Message)" $(if ($Manual) { 'Red' } else { 'Yellow' })
    return
  }
  Set-LauncherConnectionState 'Online'
  $script:runner.ProductionCommit = $candidate.Commit
  $publishedMetadata = Get-PublishedReleaseMetadata $candidate.Commit
  if ($publishedMetadata.releaseTag -ceq $candidate.Version) {
    $script:runner.ProductionPreparedAt = $publishedMetadata.preparedAt
    $script:runner.ProductionChartVersion = $publishedMetadata.chartVersion
  } elseif ($publishedMetadata -and $candidate.Version -notlike 'Revision *') {
    Write-Step 'Production README release tag differs from the verified GitHub tag.' Yellow
  }
  Write-LauncherEvent 'Latest' $candidate.Version
  if (Test-Path -LiteralPath (Join-Path $Root '.git')) {
    if ($script:runner.Version -ceq $candidate.Version -and $candidate.Version -notlike 'Revision *') {
      Write-LauncherEvent 'Update' 'Up to date'
      if ($Manual) { Write-Step "Development checkout is synchronized with production $($candidate.Version)." Green }
      return
    }
    if (Test-LauncherNewerVersion $script:runner.Version $candidate.Version) {
      Write-LauncherEvent 'UpdateNotice' 'UPDATE AVAILABLE' Yellow
    }
    Write-LauncherEvent 'Update' 'Development checkout'
    if ($Manual) { Write-Step 'Synchronize this development checkout with published main through Git.' Yellow }
    return
  }
  if (!$installed) {
    Write-LauncherEvent 'Update' 'Production README required'
    if ($Manual) { Write-Step 'Use an official production release ZIP containing its original readme.md.' Yellow }
    return
  }
  if ($candidate.Version -like 'Revision *') {
    Write-LauncherEvent 'Update' 'Check deferred'
    return
  }
  if (!(Test-LauncherNewerVersion $installed.releaseTag $candidate.Version)) {
    Write-LauncherEvent 'Update' 'Up to date'
    if ($Manual) { Write-Step "Installed production $($installed.releaseTag) is up to date." Green }
    return
  }
  if ($Manual) {
    $script:pendingUpdate = @{ ArchiveTag = $installed.releaseTag; Candidate = $candidate.Commit; Version = $candidate.Version }
  }
  Write-LauncherEvent 'UpdateNotice' 'UPDATE AVAILABLE' Yellow
  Write-LauncherEvent 'Update' 'Ready to install'
}

function Start-LauncherProductionCheck {
  $worker = [PowerShell]::Create()
  try {
    $functions = @(
      'ConvertFrom-LauncherReleaseReadme', 'Read-LauncherReleaseMetadata', 'Get-LauncherBundleVersion',
      'Get-PublishedReleaseMetadata', 'Invoke-LauncherGitHubApi', 'Get-GitHubProductionTagCommit',
      'Get-GitHubProductionApi', 'Test-GitHubProductionAncestor', 'Set-LauncherInstalledRelease',
      'Invoke-LauncherUpdate', 'Test-LauncherNewerVersion'
    ) | ForEach-Object { "function $_ {`n$((Get-Command $_ -CommandType Function).ScriptBlock)`n}" }
    [void]$worker.AddScript(($functions -join "`n"))
    [void]$worker.AddScript({
      param($Root, $ChartRoot, $OnWindows)
      $ErrorActionPreference = 'Stop'
      $script:OnWindows = $OnWindows
      $script:runner = @{}
      $events = [Collections.Generic.List[object]]::new()
      function Set-LauncherConnectionState {}
      function Write-LauncherEvent([string]$Kind, [string]$Value, [ConsoleColor]$Color = 'Gray') {
        $script:runner[$Kind] = $Value
        [void]$events.Add(@{ Kind = $Kind; Value = $Value; Color = $Color })
      }
      function Write-Step([string]$Text, [ConsoleColor]$Color = 'Gray') {
        [void]$events.Add(@{ Kind = 'Step'; Value = $Text; Color = $Color })
      }
      Invoke-LauncherUpdate -ConnectionVerified
      [pscustomobject]@{ Status = $script:runner; Events = $events.ToArray(); Pending = $script:pendingUpdate }
    }.ToString()).AddArgument($Root).AddArgument($ChartRoot).AddArgument($script:OnWindows)
    return @{ Worker = $worker; Task = $worker.BeginInvoke() }
  } catch {
    $worker.Dispose()
    throw
  }
}

function Complete-LauncherProductionCheck($Check) {
  $result = $Check.Worker.EndInvoke($Check.Task) | Select-Object -Last 1
  if (-not $result) { throw 'The background version check returned no result.' }
  $productionChanged = $script:runner.ProductionCommit -ne $result.Status.ProductionCommit -or
    $script:runner.Latest -ne $result.Status.Latest
  foreach ($name in @('SourceCommit', 'ProductionCommit', 'InstalledPreparedAt', 'ProductionPreparedAt', 'ProductionChartVersion', 'ChartVersion', 'Branch')) {
    $script:runner[$name] = $result.Status[$name]
  }
  $script:pendingUpdate = $result.Pending
  foreach ($event in $result.Events) {
    if ($event.Kind -eq 'Step') { Write-Step $event.Value $event.Color }
  }
  foreach ($name in @('Version', 'Latest')) {
    if ($result.Status[$name] -ne $script:runner[$name]) { Write-LauncherEvent $name $result.Status[$name] }
  }
  $notice = [string]$result.Status.UpdateNotice
  $status = [string]$result.Status.Update
  if ($notice -and $script:ignoredProduction -and $script:ignoredProduction.Commit -eq $result.Status.ProductionCommit -and
      $script:ignoredProduction.Version -eq $result.Status.Latest) {
    $notice = ''
    $status = 'Update ignored'
  }
  if ($notice -ne $script:runner.UpdateNotice -or ($notice -and $productionChanged)) {
    Write-LauncherEvent 'UpdateNotice' $notice Yellow
    if ($notice -eq 'UPDATE AVAILABLE') { Write-Step "Production update available: $($script:runner.Latest)." Yellow }
    elseif ($notice) { Write-Step "Published production version differs: $($script:runner.Latest)." Yellow }
  }
  if ($status -ne $script:runner.Update) { Write-LauncherEvent 'Update' $status }
  Set-LauncherReleaseStatus $result.Status.Version $result.Status.Latest $result.Status.ProductionCommit
}

function Prepare-LauncherPendingUpdate {
  $pending = $script:pendingUpdate
  Write-LauncherEvent 'UpdateNotice' ''
  Write-LauncherEvent 'Update' 'Preparing update' Cyan
  Write-UpdateProgress 'Downloading production' 0
  Write-Step "Downloading production $($pending.Version)..." Cyan
  try { $pending.Paths = @(Get-ProductionArchiveUpdatePlan $Root $pending) }
  catch {
    Clear-LauncherArchiveStaging $Root $pending.Staging
    $script:pendingUpdate = $null
    Write-LauncherEvent 'Update' 'Installation deferred'
    Write-UpdateProgress 'Update deferred' 0
    Write-LauncherEvent 'UpdateNotice' 'UPDATE AVAILABLE' Yellow
    Write-Step $_.Exception.Message Red
    return $false
  }
  return $true
}

function Install-LauncherPendingUpdate {
  $pending = $script:pendingUpdate
  $script:controls = ''
  $script:runner.Server = 'Starting'
  $script:addresses = @()
  Write-LauncherEvent 'Update' 'Installing' Cyan
  Write-UpdateProgress "Installing $($pending.Paths.Count) source changes" 50 100
  Write-Step "Applying $($pending.Paths.Count) tracked source changes..." Cyan
  try { Install-ProductionArchiveUpdate $Root $pending }
  catch { Write-LauncherEvent 'Update' 'Installation failed'; throw }
  finally {
    if (!$pending.KeepStaging) { Clear-LauncherArchiveStaging $Root $pending.Staging }
    $script:pendingUpdate = $null
  }
  Write-LauncherEvent 'Update' 'Restarting'
  Write-UpdateProgress 'Restarting TradingBot' 66 100
  Write-Step "Production $($pending.Version) installed. Restarting TradingBot..." Green
}

function Initialize-LauncherDependencies {
    $script:preparing = $true
    Write-Step "Checking project at $Root" Cyan
    Write-SetupProgress 1 'Project files'
    Ensure-ProjectFiles
    Write-SetupProgress 2 'Installed release'
    Set-LauncherInstalledRelease (Read-LauncherReleaseMetadata $Root)
    $tools = Ensure-Runtimes
    Write-SetupProgress 6 'Chart packages'
    try { Ensure-NpmDependencies $tools.Npm }
    finally { Set-LauncherTitle }
    Write-SetupProgress 7 'Local state'
    Write-LauncherEvent 'Local state' 'Checking'
    Resolve-LocalState $tools.Node
    Ensure-Directories
    Write-LauncherEvent 'Local state' 'Ready - directory verified' Green
    Write-SetupProgress 8 'Dependency checks complete'
    $script:setupProgress = $null
    $script:preparing = $false
    return $tools
}

function Write-PersistentLauncherFailure([string]$Event, [string]$Message) {
  if (!$LocalStateRoot) { return }
  try {
    $file = Join-Path $LocalStateRoot 'cache/error-journal.jsonl'
    $entry = @{
      id = [guid]::NewGuid().ToString()
      recordedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      scope = 'SERVER'; level = 'ERROR'; event = $Event; component = 'Launcher'; error = $Message
    } | ConvertTo-Json -Compress
    $encoded = [Text.Encoding]::UTF8.GetBytes("`n$entry`n")
    $output = [IO.FileStream]::new($file, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    try { $output.Write($encoded, 0, $encoded.Length); $output.Flush($true) }
    finally { $output.Dispose() }
  } catch { Write-LauncherText "Could not save the launcher recovery event. $($_.Exception.Message)" Yellow }
}

function Wait-LauncherRecovery([int]$Seconds) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $interactiveInput = -not [Console]::IsInputRedirected
  if ($interactiveInput) {
    $previous = [Console]::TreatControlCAsInput
    [Console]::TreatControlCAsInput = $true
  }
  try {
    while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
      if (($script:stopSignal -and $script:stopSignal.WaitOne(0)) -or (Read-LauncherKey) -in @('Q', 'Ctrl+C')) { return $false }
      if ($script:screenActive) { Show-LauncherFrame }
      Start-Sleep -Milliseconds 100
    }
    return $true
  } finally { if ($interactiveInput) { [Console]::TreatControlCAsInput = $previous } }
}

function Invoke-LauncherStartup {
  try {
    if ($AfterUpdate) { Write-UpdateProgress 'Checking project and dependencies' 66 100 }
    $tools = Initialize-LauncherDependencies
    if ($RecoverPort -and -not $AfterUpdate) {
      Write-PersistentLauncherFailure 'LAUNCHER_PROCESS_RESTART' 'The launcher process stopped unexpectedly. The supervisor restarted it.'
      $script:openedBrowserUrl = "http://localhost:$RecoverPort/"
    }
    if ($SkipUpdateCheck) {
      Write-LauncherEvent 'Latest' 'Not checked'
      Write-LauncherEvent 'Update' 'Check skipped'
    }
    if ($AfterUpdate) { Write-UpdateProgress 'Starting the updated Chart' 85 100 }
    $recoveryDelay = 1
    do {
      try {
        $action = Start-DevServer $tools.Node $tools.Python
        if ($action -eq 'Exited' -and $script:lastServerReadyAt) { throw 'Vite stopped without a launcher shutdown request.' }
      } catch {
        if (!$script:stableChartPort) { throw }
        if ($script:lastServerReadyAt -and [DateTime]::UtcNow - $script:lastServerReadyAt -gt [TimeSpan]::FromMinutes(1)) { $recoveryDelay = 1 }
        $reason = $_.Exception.Message
        Write-PersistentLauncherFailure 'LAUNCHER_SERVER_RESTART' $reason
        Write-Step $reason Red
        Write-LauncherEvent 'Server' 'Recovering' Yellow
        Write-Step "Restarting TradingBot on the same address in $recoveryDelay second(s)." Yellow
        $script:controls = '[Q] Stop recovery'
        if (!(Wait-LauncherRecovery $recoveryDelay)) { return 0 }
        $recoveryDelay = [Math]::Min(30, 2 * $recoveryDelay)
        try { $tools = Initialize-LauncherDependencies }
        catch {
          Write-Step "Recovery dependency check failed. $($_.Exception.Message)" Yellow
        }
        $action = 'Restart'
      }
      if ($action -eq 'Update') {
        try {
          Install-LauncherPendingUpdate
          return 75
        } catch {
          Write-UpdateProgress 'Update failed' $script:updateProgress.Complete
          Write-Step $_.Exception.Message Red
          $action = 'Restart'
        }
      }
      if ($action -eq 'HealthUpdate') {
        Install-LauncherHealthUpdates
        $tools = Initialize-LauncherDependencies
        $action = 'Restart'
      }
      if ($action -eq 'Restart') { Write-Step 'Restarting the Chart server...' Cyan }
    } while ($action -eq 'Restart')
    return 0
  } catch {
    if ($script:setupProgress) { $script:setupProgress.Failed = $true }
    foreach ($line in (($_ | Out-String).Trim() -split '\r?\n')) {
      if ($line.Trim()) { Write-Step $line Red }
    }
    foreach ($check in $script:checks) {
      if ($script:runner[$check] -eq 'Checking') { Write-LauncherEvent $check 'Failed' Red }
    }
    Write-LauncherEvent 'Server' 'Failed' Red
    return 1
  }
}

function Test-LauncherWindowStartup([bool]$Interactive, [bool]$ExplicitWide, [int]$Columns, [int]$Rows, [string]$Terminal, [string]$TerminalSession) {
  if ($CurrentWindow -or $AfterUpdate -or -not $script:OnWindows -or -not $Interactive) { return $false }
  if ($ExplicitWide) { return $true }
  return ($Dashboard -and -not $Console -and ($TerminalSession -or -not $Terminal) -and
    ($Columns -lt $script:initialColumns -or $Rows -lt $script:initialRows))
}

function Open-LauncherWindow([string]$Terminal, [string[]]$Arguments, [int]$TimeoutMilliseconds = 3500) {
  $name = 'TradingBot-terminal-' + [guid]::NewGuid().ToString('N')
  $ready = [Threading.EventWaitHandle]::new($false, 'ManualReset', "$name-ready")
  try {
    $accepted = [Threading.EventWaitHandle]::new($false, 'ManualReset', "$name-accepted")
    try {
      $commandLine = ConvertTo-LauncherProcessArguments ($Arguments + @('-TerminalHandoff', $name))
      Start-Process -FilePath $Terminal -ArgumentList $commandLine
      if (-not $ready.WaitOne($TimeoutMilliseconds)) { return $false }
      return $accepted.Set()
    } finally { $accepted.Dispose() }
  } finally { $ready.Dispose() }
}

function Confirm-LauncherWindow([string]$Name) {
  if ($Name -cnotmatch '^TradingBot-terminal-[0-9a-f]{32}$') { return $false }
  $ready = $null
  $accepted = $null
  try {
    $ready = [Threading.EventWaitHandle]::OpenExisting("$Name-ready")
    $accepted = [Threading.EventWaitHandle]::OpenExisting("$Name-accepted")
    [void]$ready.Set()
    return $accepted.WaitOne(5000)
  } catch [Threading.WaitHandleCannotBeOpenedException] { return $false }
  finally {
    if ($accepted) { $accepted.Dispose() }
    if ($ready) { $ready.Dispose() }
  }
}

function Invoke-LauncherSupervisor {
  $self = Get-Process -Id $PID
  try {
    $executable = $self.Path
    $identity = if ($script:OnWindows) {
      [Threading.EventWaitHandle]::new($false, 'ManualReset', "TradingBot-supervisor-$PID-$($self.StartTime.ToUniversalTime().Ticks)")
    }
  } finally { $self.Dispose() }
  $childArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-CurrentWindow', '-Supervised')
  if ($Console -or -not $Dashboard) { $childArgs += '-Console' }
  if ($Loopback) { $childArgs += '-Loopback' }
  if ($SkipUpdateCheck) { $childArgs += '-SkipUpdateCheck' }
  $status = [IO.Path]::GetTempFileName()
  $priorStatus = $env:TRADINGBOT_SUPERVISED_STATUS_FILE
  $env:TRADINGBOT_SUPERVISED_STATUS_FILE = $status
  $port = 0
  $delay = 1
  try {
    while ($true) {
      [IO.File]::WriteAllText($status, '')
      $arguments = if ($port) { $childArgs + @('-RecoverPort', [string]$port) } else { $childArgs }
      $started = [DateTime]::UtcNow
      $info = New-LauncherProcessInfo $executable $Root $arguments
      $info.CreateNoWindow = $false
      $info.RedirectStandardOutput = $false
      $info.RedirectStandardError = $false
      $info.StandardOutputEncoding = $null
      $info.StandardErrorEncoding = $null
      $child = [Diagnostics.Process]::Start($info)
      $stop = $null
      try {
        if ($script:OnWindows -and !$child.HasExited) {
          try { $stop = [Threading.EventWaitHandle]::new($false, 'ManualReset', "TradingBot-stop-$($child.Id)-$($child.StartTime.ToUniversalTime().Ticks)") }
          catch [InvalidOperationException] {}
        }
        $child.WaitForExit()
        $code = $child.ExitCode
        if ($code -eq 0 -or ($stop -and $stop.WaitOne(0))) { return 0 }
      } finally {
        if ($stop) { $stop.Dispose() }
        $child.Dispose()
      }
      $reported = 0
      if ([int]::TryParse([IO.File]::ReadAllText($status), [ref]$reported) -and $reported -ge 1 -and $reported -le 65535) { $port = $reported }
      if (!$port) { return $code }
      if ([DateTime]::UtcNow - $started -gt [TimeSpan]::FromMinutes(1)) { $delay = 1 }
      Write-Host "TradingBot launcher exited with code $code. Restarting on port $port in $delay second(s)." -ForegroundColor Yellow
      if (!(Wait-LauncherRecovery $delay)) { return 0 }
      $delay = [Math]::Min(30, 2 * $delay)
    }
  } finally {
    if ($identity) { $identity.Dispose() }
    $env:TRADINGBOT_SUPERVISED_STATUS_FILE = $priorStatus
    [IO.File]::Delete($status)
  }
}

$interactive = $false
$mutex = $null
$ownsMutex = $false
$ownerSignal = $null
$originalOutputEncoding = $null
$exitCode = 1
try {
  $interactive = -not [Console]::IsOutputRedirected -and -not [Console]::IsInputRedirected
  if ($TerminalHandoff -and (-not $CurrentWindow -or -not (Confirm-LauncherWindow $TerminalHandoff))) { exit 0 }
  if ($interactive) {
    try {
      if (Test-LauncherWindowStartup $interactive $WideWindow.IsPresent ([Console]::WindowWidth) ([Console]::WindowHeight) $env:TERM $env:WT_SESSION) {
        $terminal = Find-Command @('wt.exe')
        if ($terminal) {
          $columns = [Math]::Max($script:initialColumns, [Console]::WindowWidth)
          $rows = [Math]::Max($script:initialRows, [Console]::WindowHeight)
          $size = "$columns,$rows"
          $argsForWindow = @('-w', 'new', '--size', $size, (Get-Process -Id $PID).Path, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-CurrentWindow')
          if ($Console -or -not $Dashboard) { $argsForWindow += '-Console' }
          if ($SkipUpdateCheck) { $argsForWindow += '-SkipUpdateCheck' }
          if ($Loopback) { $argsForWindow += '-Loopback' }
          if (Open-LauncherWindow $terminal $argsForWindow) { exit 0 }
          Write-Step 'Windows Terminal did not start the dashboard. Continuing in this window.' Yellow
        }
      }
    } catch { Write-Step "Could not open a larger terminal: $($_.Exception.Message)" Yellow }
  }
  if (!$Supervised -and !$AfterUpdate) { exit (Invoke-LauncherSupervisor) }
  if ($Supervised) { $script:supervisorStatus = $env:TRADINGBOT_SUPERVISED_STATUS_FILE }
  $sha = [Security.Cryptography.SHA256]::Create()
  $lockPath = if ($script:OnWindows) { $Root.ToUpperInvariant() } else { $Root }
  try { $checkoutId = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($lockPath))).Replace('-', '') }
  finally { $sha.Dispose() }
  $mutex = [Threading.Mutex]::new($false, "TradingBotLauncher_$checkoutId")
  try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
  if ($script:OnWindows) {
    $self = Get-Process -Id $PID
    try { $started = $self.StartTime.ToUniversalTime().Ticks } finally { $self.Dispose() }
    $script:stopSignal = [Threading.EventWaitHandle]::new($false, 'ManualReset', "TradingBot-stop-$PID-$started")
  }
  if ($env:TRADINGBOT_LAUNCH_STATUS_FILE -and -not $TerminalHandoff -and -not $AfterUpdate) {
    try {
      $statusFile = [IO.Path]::GetFullPath($env:TRADINGBOT_LAUNCH_STATUS_FILE)
      $tempPath = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/')
      if ((Split-Path -Parent $statusFile).TrimEnd('\', '/') -eq $tempPath -and
          (Split-Path -Leaf $statusFile) -match '^TradingBot-launch-[0-9]+-[0-9]+-[0-9]+\.flag$') {
        [IO.File]::WriteAllText($statusFile, 'managed')
      }
    } catch {}
  }
  $script:styledConsole = -not $Console -and $Host.UI.SupportsVirtualTerminal -and -not [Console]::IsOutputRedirected -and
    -not (Test-Path Env:NO_COLOR) -and $env:TERM -notin @('dumb', 'xterm-mono')
  if ($script:styledConsole) {
    try {
      $originalOutputEncoding = [Console]::OutputEncoding
      [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    } catch {
      $originalOutputEncoding = $null
      $script:styledConsole = $false
    }
  }
  $script:screenActive = $Dashboard -and $script:styledConsole -and -not [Console]::IsInputRedirected
  Set-LauncherTitle
  if ($script:screenActive) {
    if ($script:OnWindows -and -not $CurrentWindow -and -not $AfterUpdate -and -not $env:WT_SESSION -and -not $env:TERM) {
      try {
        $width = [Math]::Max([Console]::WindowWidth, [Math]::Min($script:initialColumns, [Console]::LargestWindowWidth))
        $height = [Math]::Max([Console]::WindowHeight, [Math]::Min($script:initialRows, [Console]::LargestWindowHeight))
        [Console]::SetWindowSize($width, $height)
      } catch {
        # Some terminal hosts let only the user resize the window.
      }
    }
    [Console]::Write("$script:escape[?1049h$script:escape[?7l$script:escape[?25l")
    Show-LauncherFrame
  } else {
    Write-Host ''
    Write-LauncherText '  TradingBot' Cyan -Bold
    Write-Host ''
  }
  if (-not $ownsMutex) {
    if (-not $script:OnWindows) { throw 'TradingBot is already running from this checkout.' }
    if (-not (Confirm-LauncherReplacement $checkoutId)) { exit 0 }
    try { $ownsMutex = $mutex.WaitOne(5000) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (-not $ownsMutex) { throw 'Another launcher took ownership of this checkout. Reopen the launcher to try again.' }
    $script:runner.Server = 'Starting'
  }
  if ($script:OnWindows) {
    $ownerSignal = [Threading.EventWaitHandle]::new($false, 'ManualReset', "TradingBot-owner-$checkoutId-$PID-$started")
  }
  $exitCode = Invoke-LauncherStartup
  if ($exitCode -eq 1 -and -not [Console]::IsInputRedirected) {
    if ($script:screenActive) {
      $script:controls = '[Q] Exit  [Up/Down] Review errors'
      if ($script:OnWindows) { $script:controls += '  [K] Kill All' }
      while ($true) {
        if ($script:stopSignal -and $script:stopSignal.WaitOne(0)) { $exitCode = 0; break }
        $key = Read-LauncherKey
        if ($script:processView) {
          if (Update-LauncherProcessView $key) { $exitCode = 0; break }
        } elseif ($key -eq 'K' -and $script:OnWindows) { Open-LauncherProcessView }
        elseif ($key -in @('Q', 'Escape', 'Ctrl+C', 'Enter')) { break }
        elseif ($key -notin @('D', 'E', 'H')) { Set-LauncherViewKey $key }
        Show-LauncherFrame
        Start-Sleep -Milliseconds 80
      }
    } else {
      Write-LauncherText '  Press any key to exit.' Yellow
      [void][Console]::ReadKey($true)
    }
  }
 } catch {
  $exitCode = 1
  if ($script:screenActive) {
    [Console]::Write("$script:escape[0m$script:escape[?7h$script:escape[?25h$script:escape[?1049l")
    $script:screenActive = $false
  }
  Write-Host (($_ | Out-String).Trim()) -ForegroundColor Red
  if ($interactive) {
    Write-Host '  Press any key to exit.' -ForegroundColor Yellow
    [void][Console]::ReadKey($true)
  }
} finally {
  if ($script:processView) { Close-LauncherProcessView -Quiet }
  if ($ownerSignal) { $ownerSignal.Dispose() }
  if ($script:stopSignal) { $script:stopSignal.Dispose(); $script:stopSignal = $null }
  if ($script:internetClient) { $script:internetClient.Dispose() }
  if ($script:screenActive) {
    [Console]::Write("$script:escape[0m$script:escape[?7h$script:escape[?25h$script:escape[?1049l")
    $script:screenActive = $false
  }
  if ($originalOutputEncoding) { [Console]::OutputEncoding = $originalOutputEncoding }
  if ($ownsMutex) { $mutex.ReleaseMutex() }
  if ($mutex) { $mutex.Dispose() }
}
if ($exitCode -eq 75) {
  # Re-read the installed launcher script before starting the updated server.
  $restart = @{}
  $restart['AfterUpdate'] = $true
  $restart['CurrentWindow'] = $true
  $restart['Supervised'] = $Supervised
  $restart['RecoverPort'] = $script:stableChartPort
  if ($SkipUpdateCheck) { $restart['SkipUpdateCheck'] = $true }
  if ($Console -or -not $Dashboard) { $restart['Console'] = $true }
  if ($Loopback) { $restart['Loopback'] = $true }
  $TradingBotLauncherRestartActivity = $script:activity.ToArray()
  & (Join-Path $Root 'scripts/start.ps1') @restart
  exit $LASTEXITCODE
}
exit $exitCode
