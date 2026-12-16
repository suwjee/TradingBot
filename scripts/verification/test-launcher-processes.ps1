# Windows process-discovery and batch integration, using only disposable fixtures.
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne 'Win32NT') { throw 'Windows required.' }
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\start.ps1')).Path
function Assert-Launcher([bool]$Condition, [string]$Message) { if (-not $Condition) { throw $Message } }
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($source, [ref]$tokens, [ref]$errors)
Assert-Launcher ($errors.Count -eq 0) (($errors | Out-String).Trim())
foreach ($name in @('ConvertTo-LauncherProcessArguments', 'Get-LauncherInstances', 'Resolve-LauncherProcessSelection',
    'Set-LauncherProcessEntries', 'Stop-LauncherProcess', 'Request-LauncherStop')) {
  $definition = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $true)
  Assert-Launcher ($null -ne $definition) "Missing function: $name"
  . ([scriptblock]::Create($definition.Extent.Text))
}
$base = Join-Path ([IO.Path]::GetTempPath()) ('tradingbot-process-test-' + [guid]::NewGuid().ToString('N') + ' & (space)!')
$children = [Collections.Generic.List[Diagnostics.Process]]::new()
function Start-TestPeer([string]$Path) {
  $info = [Diagnostics.ProcessStartInfo]::new()
  $info.FileName = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $info.WorkingDirectory = $base
  $info.Arguments = ConvertTo-LauncherProcessArguments @('-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $Path)
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $process = [Diagnostics.Process]::Start($info)
  $children.Add($process)
  return $process
}
function Read-TestSnapshot {
  $scanner = [PowerShell]::Create()
  try {
    $body = (Get-Command Get-LauncherInstances -CommandType Function).ScriptBlock.ToString()
    [void]$scanner.AddScript($body).AddArgument($source).AddArgument($PID)
    $snapshot = @($scanner.Invoke())
    Assert-Launcher (-not $scanner.HadErrors) (($scanner.Streams.Error | Out-String).Trim())
    return $snapshot
  } finally { $scanner.Dispose() }
}
function Invoke-TestBatch([string]$Batch, [string]$Arguments = '') {
  $info = [Diagnostics.ProcessStartInfo]::new()
  $info.FileName = $env:ComSpec
  $info.WorkingDirectory = [IO.Path]::GetTempPath()
  $info.Arguments = '/d /s /c ""' + $Batch + '" ' + $Arguments + '"'
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.RedirectStandardInput = $true
  $info.RedirectStandardOutput = $true
  $info.RedirectStandardError = $true
  $info.EnvironmentVariables['TRADINGBOT_LAUNCH_NO_PAUSE'] = '1'
  $process = [Diagnostics.Process]::Start($info)
  try {
    $process.StandardInput.Close()
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    Assert-Launcher ($process.WaitForExit(15000)) 'Batch regression fixture timed out.'
    return @{ Code = $process.ExitCode; Output = $stdout.Result + $stderr.Result }
  } finally { if (-not $process.HasExited) { Stop-LauncherProcess $process }; $process.Dispose() }
}
try {
  $peerDir = Join-Path $base 'peer\scripts'
  $otherDir = Join-Path $base 'unrelated\scripts'
  [void][IO.Directory]::CreateDirectory($peerDir)
  [void][IO.Directory]::CreateDirectory($otherDir)
  $peer = Join-Path $peerDir 'start.ps1'
  $other = Join-Path $otherDir 'start.ps1'
  [IO.File]::WriteAllText($peer, @'
# TradingBotLauncher_ TRADINGBOT_VITE_READY (fixture markers only)
$ErrorActionPreference = 'Stop'
$self = Get-Process -Id $PID
try { $started = $self.StartTime.ToUniversalTime().Ticks } finally { $self.Dispose() }
$signal = [Threading.EventWaitHandle]::new($false, 'ManualReset', "TradingBot-stop-$PID-$started")
try {
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot "ready-$PID"), 'ready')
  [void]$signal.WaitOne(120000)
} finally { $signal.Dispose() }
'@)
  [IO.File]::WriteAllText($other, 'Start-Sleep -Seconds 120')
  $peers = @(for ($n = 0; $n -lt 9; $n++) { Start-TestPeer $peer })
  $unrelated = Start-TestPeer $other
  $deadline = [DateTime]::UtcNow.AddSeconds(35)
  do {
    $ready = @($peers | Where-Object { Test-Path -LiteralPath (Join-Path $peerDir "ready-$($_.Id)") })
    if ($ready.Count -eq 9) { break }
    Start-Sleep -Milliseconds 100
  } while ([DateTime]::UtcNow -lt $deadline)
  Assert-Launcher ($ready.Count -eq 9) 'All nine peer fixtures must start.'
  $ids = @($peers | ForEach-Object { $_.Id }) + @($PID)
  $snapshot = @(Read-TestSnapshot)
  $ours = @($snapshot | Where-Object { $_.Id -in $ids })
  Assert-Launcher ($ours.Count -eq 10) "Expected ten launcher roots, found $($ours.Count)."
  Assert-Launcher (@($ours | Where-Object { $_.Current -and $_.Id -eq $PID }).Count -eq 1) 'Exactly one current root must be marked.'
  Assert-Launcher (@($snapshot | Where-Object { $_.Id -eq $unrelated.Id }).Count -eq 0) 'Unrelated process must not be selectable.'
  $view = @{ Entries = @{}; Numbers = @{}; Next = 0 }
  Set-LauncherProcessEntries $view $ours
  $one = @($view.Entries.Values | Where-Object { $_.Id -eq $peers[0].Id })[0]
  $two = @($view.Entries.Values | Where-Object { $_.Id -eq $peers[1].Id })[0]
  $three = @($view.Entries.Values | Where-Object { $_.Id -eq $peers[2].Id })[0]
  $current = @($view.Entries.Values | Where-Object { $_.Current })[0]
  $selection = @(Resolve-LauncherProcessSelection ([string]$one.Number) $view.Entries)
  Assert-Launcher ($selection.Count -eq 1 -and $selection[0].Id -eq $one.Id) 'Single selection must resolve exactly one process.'
  $null = Request-LauncherStop $selection[0]
  Assert-Launcher ($peers[0].WaitForExit(5000) -and -not $peers[1].HasExited) 'Only the selected peer should stop.'
  $snapshot = @(Read-TestSnapshot | Where-Object { $_.Id -in $ids })
  Set-LauncherProcessEntries $view $snapshot
  Assert-Launcher ($snapshot.Count -eq 9 -and -not $view.Entries.ContainsKey([string]$one.Number)) 'Exited peer must disappear on refresh.'
  Assert-Launcher ($view.Entries[[string]$current.Number].Current) 'Current number must remain stable.'
  $selection = @(Resolve-LauncherProcessSelection "$($two.Number),$($three.Number),$($two.Number)" $view.Entries)
  Assert-Launcher ($selection.Count -eq 2) 'Duplicate selections must be removed.'
  foreach ($entry in $selection) { $null = Request-LauncherStop $entry }
  Assert-Launcher ($peers[1].WaitForExit(5000) -and $peers[2].WaitForExit(5000) -and -not $unrelated.HasExited -and -not $peers[3].HasExited) 'Multi selection must affect only selected peers.'
  $fake = @{ Id = $peers[3].Id; Started = 1 }
  Assert-Launcher ((Request-LauncherStop $fake) -match 'PID reused' -and -not $peers[3].HasExited) 'Reused PID must not be terminated.'
  $batchDir = Join-Path $base 'batch & (space)!\scripts'
  [void][IO.Directory]::CreateDirectory($batchDir)
  $batch = Join-Path $batchDir 'launcher.bat'
  $stub = Join-Path $batchDir 'start.ps1'
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\launcher.bat') -Destination $batch
  $missing = Invoke-TestBatch $batch
  Assert-Launcher ($missing.Code -eq 2 -and $missing.Output -match 'Missing') 'Missing script must report failure.'
  [IO.File]::WriteAllText($stub, 'if (')
  $parseFailure = Invoke-TestBatch $batch
  Assert-Launcher ($parseFailure.Code -ne 0 -and $parseFailure.Output -match 'TradingBot launcher exited with code') 'Parser failure must be reported.'
  Write-Host 'PASS: ten roots, current, single/multi stop, unrelated process protection, stable numbers, PID reuse and batch diagnostics.'
} finally {
  foreach ($child in $children) {
    try { if (-not $child.HasExited) { Stop-LauncherProcess $child } } finally { $child.Dispose() }
  }
  if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
}
