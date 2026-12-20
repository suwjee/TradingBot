$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('tradingbot-launcher-test-' + [guid]::NewGuid().ToString('N') + ' checkout & (space)!')
$Root = $fixture
$ChartRoot = Join-Path $fixture 'apps\chart'
$ViteCommand = Join-Path $ChartRoot 'node_modules\vite\bin\vite.js'
$script:installCalls = [Collections.Generic.List[string]]::new()
$script:connectionTones = [Collections.Generic.List[bool]]::new()
$script:productionCheckInterval = [TimeSpan]::FromMinutes(5)
$script:ignoredProduction = $null

function Assert-Launcher([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}

function Write-Step([string]$Text, [ConsoleColor]$Color = 'Gray') { $script:lastActivityMessage = $Text }
function Play-LauncherConnectionTone([bool]$Online) { $script:connectionTones.Add($Online) }
function Write-SetupProgress([int]$Step, [string]$Description) {}
function Set-Clipboard {
  [CmdletBinding()]
  param([string]$Value)
  $script:copiedLauncherUrl = $Value
}
function Invoke-WebRequest {
  [CmdletBinding()]
  param([string]$Uri, [switch]$UseBasicParsing, [int]$TimeoutSec, [int]$MaximumRedirection)
  if ($Uri -like 'https://raw.githubusercontent.com/suwjee/TradingBot/*') {
    $script:metadataProbeUrl = $Uri
    return [pscustomobject]@{ Content = $script:publishedReadme }
  }
  $script:healthProbeUrl = $Uri
  return [pscustomobject]@{ StatusCode = 200 }
}
function Show-LauncherFrame {}
function Start-LauncherInternetProbe {}
function Write-LauncherEvent([string]$Kind, [string]$Value, [string]$Color = 'Gray') {
  if ($Kind -eq 'Ready') {
    $script:readyPort = $Value
    $script:runner.LocalUrl = "http://localhost:$Value/"
    $script:runner.Server = 'Ready'
  } elseif ($Kind -ne 'Log') {
    $script:runner[$Kind] = $Value
  }
}
function Start-Process {
  [CmdletBinding()]
  param([string]$FilePath)
  $script:browserUrls.Add($FilePath)
  if ($script:browserUnavailable) { throw 'Browser handler unavailable in the fixture.' }
}

function New-InstalledDependencies {
  $manifest = Get-Content -LiteralPath (Join-Path $ChartRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $files = @(
    $ViteCommand
    foreach ($group in @($manifest.dependencies, $manifest.devDependencies)) {
      foreach ($name in $group.PSObject.Properties.Name) {
        Join-Path $ChartRoot "node_modules/$name/package.json"
      }
    }
  )
  foreach ($file in $files) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $file))
    [IO.File]::WriteAllText($file, '{}')
  }
}

function Invoke-FakeNpm {
  $script:installCalls.Add(($args -join ' '))
  New-InstalledDependencies
  $global:LASTEXITCODE = 0
}

function Test-LauncherRuntimeBootstrap {
  $Root = Join-Path $fixture 'bootstrap'
  $installedTools = [Collections.Generic.List[string]]::new()
  function Install-Winget([string]$Id, [string]$Label) { $installedTools.Add($Id) }
  function Find-SupportedNode {
    if ($installedTools.Contains('OpenJS.NodeJS.LTS')) {
      return @{ Node = 'node.exe'; Npm = 'npm.cmd'; NodeVersion = 'v22.12.0'; NpmVersion = '10.9.0' }
    }
  }
  function Find-SupportedPython {
    if ($installedTools.Contains('Python.Python.3.12')) { return @{ Path = 'python.exe'; VersionText = 'Python 3.12.0' } }
  }
  function Ensure-PythonPackages([string]$Python) {
    Assert-Launcher ($Python -eq 'python.exe') 'Python dependencies must use the runtime verified by the launcher.'
    $installedTools.Add('Python packages')
    return 'project-python.exe'
  }
  $tools = Ensure-Runtimes
  Assert-Launcher (($installedTools -join ',') -eq 'OpenJS.NodeJS.LTS,Python.Python.3.12,Python packages' -and
    $tools.Npm -eq 'npm.cmd' -and $tools.Python -eq 'project-python.exe') 'An empty Windows checkout must provision tools in dependency order and use the selected environment.'
  $null = Ensure-Runtimes
  Assert-Launcher (($installedTools -join ',') -eq 'OpenJS.NodeJS.LTS,Python.Python.3.12,Python packages,Python packages') 'A warm startup must reuse healthy Node and Python.'
}

$script:OnWindows = [Environment]::OSVersion.Platform -eq 'Win32NT'
$script:checks = @('Project', 'Node', 'Python', 'Python packages', 'Chart packages', 'Local state')
$script:screenView = @{ Mode = 'Activity'; Offset = 0 }
$script:activity = @('first', 'second', 'third', 'fourth', 'fifth')
$script:updateProgress = @{ Stage = ''; Complete = 0; Download = -1 }
$script:runner = @{
  Version = 'v1.0.0'; Latest = 'v1.1.0'; Internet = 'Online'; Update = 'Press U to install'
  UpdateNotice = 'UPDATE AVAILABLE'; Server = 'Ready'
  Project = 'Ready'; Node = 'Node v22.12.0'; Python = 'Python 3.12'
  'Python packages' = 'Ready'; 'Chart packages' = 'Ready'; 'Local state' = 'Ready'
}

function Invoke-FixtureGit([string]$Directory, [string[]]$Arguments) {
  $git = (Get-Command git -CommandType Application | Select-Object -First 1).Source
  $process = [Diagnostics.Process]::Start((New-LauncherProcessInfo $git $Directory $Arguments))
  try {
    $out = $process.StandardOutput.ReadToEndAsync()
    $err = $process.StandardError.ReadToEndAsync()
    Assert-Launcher ($process.WaitForExit(12000) -and $process.ExitCode -eq 0) "Fixture Git failed: $($Arguments -join ' ') $($err.Result)"
    return $out.Result.Trim()
  } finally { $process.Dispose() }
}

function Test-LauncherUpdateShortcut([string]$Node) {
  $ServerProgram = @'
console.log('TRADINGBOT_VITE_READY 5188');
process.stdin.resume();
'@
  function Read-LauncherKey {
    if ($script:runner.Server -eq 'Ready' -and $fixtureKeys.Count) {
      $key = $fixtureKeys.Dequeue()
      if ($key -eq 'U' -and $scenario.Ignore) {
        Assert-Launcher (!$script:runner.UpdateNotice -and $script:runner.Update -eq 'Update ignored') 'Esc must dismiss the warning and keep the server running.'
      }
      return $key
    }
  }
  function Invoke-LauncherUpdate([switch]$Manual) {
    Assert-Launcher $Manual.IsPresent 'U must perform a fresh production check.'
    $refreshes.Add($true)
    $script:pendingUpdate = $scenario.Fresh
    $script:runner.Internet = $scenario.Internet
  }
  function Prepare-LauncherPendingUpdate {
    $preparations.Add($script:pendingUpdate.Candidate)
    return $scenario.Ready
  }

  $latest = @{ Candidate = 'latest' }
  $stale = @{ Candidate = 'stale' }
  foreach ($scenario in @(
    @{ Previous = $null; Fresh = $latest; Ready = $true; Internet = 'Online'; Action = 'Update' },
    @{ Previous = $stale; Fresh = $latest; Ready = $true; Internet = 'Online'; Action = 'Update'; Ignore = $true },
    @{ Previous = $stale; Fresh = $null; Ready = $false; Internet = 'Offline'; Action = 'Stopped' },
    @{ Previous = $null; Fresh = $null; Ready = $false; Internet = 'GitHub unreachable'; Action = 'Stopped' },
    @{ Previous = $stale; Fresh = $latest; Ready = $false; Internet = 'Online'; Action = 'Stopped' }
  )) {
    $keys = if ($scenario.Ignore) { @('Escape', 'U', 'Q') } else { @('U', 'Q') }
    $fixtureKeys = [Collections.Generic.Queue[string]]::new([string[]]$keys)
    $refreshes = [Collections.Generic.List[bool]]::new()
    $preparations = [Collections.Generic.List[string]]::new()
    $script:pendingUpdate = $scenario.Previous
    $script:runner.UpdateNotice = if ($scenario.Previous) { 'UPDATE AVAILABLE' } else { '' }
    $action = Start-DevServer $Node 'fixture python.exe'
    Assert-Launcher ($refreshes.Count -eq 1 -and $action -eq $scenario.Action) 'One U must install the fresh candidate or keep Chart running when the check or download cannot proceed.'
    if ($scenario.Fresh) {
      Assert-Launcher ($preparations.Count -eq 1 -and $preparations[0] -eq 'latest') 'The launcher must prepare only the freshly checked revision.'
    } else {
      Assert-Launcher (!$preparations.Count) 'A failed check must not download or install a stale candidate.'
    }
  }
}

function Test-UnavailableProduction {
  function Test-LauncherConnection { $true }
  function Get-GitHubProductionApi { throw 'Fixture GitHub unavailable.' }
  $script:pendingUpdate = @{ Candidate = 'stale' }
  $script:runner.UpdateNotice = 'UPDATE AVAILABLE'
  Invoke-LauncherUpdate -Manual
  Assert-Launcher (!$script:pendingUpdate -and !$script:runner.UpdateNotice -and
    $script:runner.Latest -eq 'Unavailable' -and $script:runner.Update -eq 'Check deferred') 'An unavailable origin must clear any prior candidate and defer installation.'
}

function Test-LauncherOfflineUpdate {
  function Test-LauncherConnection { $false }
  function Get-GitHubProductionApi { $lookups.Add('api') }
  function Write-Step([string]$Text, [ConsoleColor]$Color = 'Gray') { [void]$messages.Add(@{ Text = $Text; Color = $Color }) }
  $messages = [Collections.Generic.List[object]]::new()
  $lookups = [Collections.Generic.List[string]]::new()
  Invoke-LauncherUpdate -Manual
  Assert-Launcher ($script:runner.Internet -eq 'Disconnected' -and !$script:pendingUpdate -and !$lookups.Count -and
    @($messages | Where-Object { $_.Text -match 'disconnected' -and $_.Color -eq 'Red' }).Count -eq 1) 'Offline U must report one red error without making a GitHub request.'
}

function Test-LauncherIndependentVersionLookup {
  function Test-LauncherConnection { $true }
  function Get-GitHubProductionApi { [pscustomobject]@{ Commit = ('a' * 40); Version = 'v9.8.7' } }
  $Root = Join-Path $fixture 'TradingBot-9.8.6'
  $script:pendingUpdate = @{ Candidate = 'stale' }
  Invoke-LauncherUpdate
  Assert-Launcher ($script:runner.Version -eq 'v9.8.6 (folder)' -and $script:runner.Latest -eq 'v9.8.7' -and
    $script:runner.Internet -eq 'Online' -and $script:runner.Update -eq 'Production README required' -and !$script:pendingUpdate) 'Source archive lookup must be independent of Git and must never authorize an update.'
  $Root = Join-Path $fixture 'renamed-source'
  Invoke-LauncherUpdate
  Assert-Launcher ($script:runner.Version -eq 'Unknown' -and $script:runner.Latest -eq 'v9.8.7' -and !$script:pendingUpdate) 'A renamed archive must never pretend the Chart version is the TradingBot release.'
}

function Test-LauncherDevelopmentCheckout {
  $Root = Join-Path $fixture 'development-project'
  [void][IO.Directory]::CreateDirectory((Join-Path $Root '.git'))
  [IO.File]::WriteAllText((Join-Path $Root 'readme.md'), ("# TradingBot production release" + [char]10 + "Release-Tag: v1.0.0" + [char]10))
  function Get-GitHubProductionApi { [pscustomobject]@{ Commit = ('a' * 40); Version = 'v1.1.0' } }
  function Get-PublishedReleaseMetadata {}
  Invoke-LauncherUpdate -Manual -ConnectionVerified
  Assert-Launcher ($script:runner.Latest -eq 'v1.1.0' -and $script:runner.Update -eq 'Development checkout' -and
    !$script:pendingUpdate) 'The launcher must not replace files in a checkout managed by Git.'
  function Get-GitHubProductionApi { [pscustomobject]@{ Commit = ('a' * 40); Version = 'v1.0.0' } }
  Invoke-LauncherUpdate -Manual -ConnectionVerified
  Assert-Launcher ($script:runner.Update -eq 'Up to date' -and !$script:pendingUpdate -and !$script:runner.UpdateNotice) 'A synchronized development checkout must report up to date.'
}

function Test-LauncherDevelopmentReleaseAncestry {
  $project = Join-Path $fixture 'git-release-source'
  [void][IO.Directory]::CreateDirectory($project)
  [void](Invoke-FixtureGit $project @('init', '-b', 'main'))
  [IO.File]::WriteAllText((Join-Path $project 'source.txt'), 'previous source')
  [void](Invoke-FixtureGit $project @('add', '.'))
  [void](Invoke-FixtureGit $project @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'commit', '-m', 'Previous source'))
  $previous = Invoke-FixtureGit $project @('rev-parse', 'HEAD')
  [void](Invoke-FixtureGit $project @('branch', 'previous', $previous))
  [IO.File]::WriteAllText((Join-Path $project 'source.txt'), 'latest source')
  [void](Invoke-FixtureGit $project @('add', '.'))
  [void](Invoke-FixtureGit $project @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'commit', '-m', 'Latest source'))
  $latest = Invoke-FixtureGit $project @('rev-parse', 'HEAD')
  [void](Invoke-FixtureGit $project @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'tag', '-a', 'v1.0.0', '-m', "TradingBot-Main-Source: $previous"))
  [void](Invoke-FixtureGit $project @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'tag', '-a', 'v1.1.0', '-m', "TradingBot-Main-Source: $latest"))
  Assert-Launcher ((Get-LauncherBundleVersion $project) -ceq 'v1.1.0') 'Latest source history identifies its published production version.'
  [void](Invoke-FixtureGit $project @('switch', 'previous'))
  Assert-Launcher ((Get-LauncherBundleVersion $project) -ceq 'v1.0.0') 'A fetched newer production tag must not mislabel an older development checkout.'
}

function Test-LauncherSourceArchiveUpdate {
  $upstream = Join-Path $fixture 'archive-upstream'
  $archive = Join-Path $fixture 'official-source-zip'
  $zip = Join-Path $fixture 'release-source.zip'
  $candidateZip = Join-Path $fixture 'candidate-source.zip'
  $archiveTag = 'v1.0.0'
  $candidateTag = 'v1.1.0'
  $readme = "# TradingBot production release`n`nRelease-Tag: "
  [void][IO.Directory]::CreateDirectory((Join-Path $upstream 'scripts'))
  [void](Invoke-FixtureGit $upstream @('init', '-b', 'production'))
  [IO.File]::WriteAllText((Join-Path $upstream 'scripts/test-source.ps1'), '# installed runtime')
  [IO.File]::WriteAllText((Join-Path $upstream 'scripts/obsolete.ps1'), '# obsolete runtime')
  [IO.File]::WriteAllText((Join-Path $upstream 'readme.md'), "$readme$archiveTag`n")
  [void](Invoke-FixtureGit $upstream @('add', '.'))
  [void](Invoke-FixtureGit $upstream @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'commit', '-m', 'Initial production'))
  [void](Invoke-FixtureGit $upstream @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'tag', '-am', 'Initial release', $archiveTag))
  $installed = Invoke-FixtureGit $upstream @('rev-parse', 'HEAD')
  [void](Invoke-FixtureGit $upstream @('archive', '--format=zip', "--prefix=TradingBot-$installed/", "--output=$zip", $installed))
  Expand-Archive -LiteralPath $zip -DestinationPath $archive
  $archive = Join-Path $archive "TradingBot-$installed"
  $state = Join-Path $archive 'apps/chart/state/data'
  [void][IO.Directory]::CreateDirectory($state)
  $stateFile = Join-Path $state 'workstation.json'
  [IO.File]::WriteAllText($stateFile, 'local workstation state')
  [IO.File]::WriteAllText((Join-Path $upstream 'scripts/test-source.ps1'), '# updated runtime')
  [IO.File]::WriteAllText((Join-Path $upstream 'scripts/new-source.ps1'), '# new runtime')
  [IO.File]::Delete((Join-Path $upstream 'scripts/obsolete.ps1'))
  [IO.File]::WriteAllText((Join-Path $upstream 'readme.md'), "$readme$candidateTag`n")
  [void](Invoke-FixtureGit $upstream @('add', '-A'))
  [void](Invoke-FixtureGit $upstream @('-c', 'user.name=Launcher Test', '-c', 'user.email=test@invalid', 'commit', '-m', 'New production'))
  $candidate = Invoke-FixtureGit $upstream @('rev-parse', 'HEAD')
  [void](Invoke-FixtureGit $upstream @('archive', '--format=zip', "--prefix=TradingBot-$candidate/", "--output=$candidateZip", $candidate))

  function Ensure-LauncherGit { throw 'ZIP updates must not install Git.' }
  function Invoke-LauncherGit { throw 'ZIP updates must not invoke Git.' }
  function Get-GitHubProductionApi { [pscustomobject]@{ Commit = $candidate; Version = $candidateTag } }
  function Resolve-GitHubArchiveBase { $installed }
  function Save-GitHubProductionArchive($Commit, $Destination) {
    [IO.File]::Copy($(if ($Commit -eq $installed) { $zip } else { $candidateZip }), $Destination)
  }
  function Get-PublishedReleaseMetadata { return }
  function Write-UpdateProgress {}
  $Root = $archive
  Invoke-LauncherUpdate -ConnectionVerified
  Assert-Launcher ($script:runner.UpdateNotice -eq 'UPDATE AVAILABLE' -and !$script:pendingUpdate -and
    !(Test-Path -LiteralPath (Join-Path $Root '.git'))) 'The automatic check must report an official source ZIP update without initializing Git metadata.'

  Invoke-LauncherUpdate -Manual -ConnectionVerified
  Assert-Launcher ($script:pendingUpdate.ArchiveTag -eq $archiveTag -and $script:pendingUpdate.Candidate -eq $candidate -and
    (Get-Content -LiteralPath (Join-Path $Root 'scripts/test-source.ps1') -Raw) -eq '# installed runtime') 'U must verify the tagged source ZIP and stage the normal production update.'
  Assert-Launcher ((Prepare-LauncherPendingUpdate) -and $script:pendingUpdate.Paths.Count -eq 4) 'The archive plan downloads and validates the update without Git.'
  $staging = $script:pendingUpdate.Staging
  Install-LauncherPendingUpdate
  Assert-Launcher ((Read-LauncherReleaseMetadata $Root).ReleaseTag -eq $candidateTag -and
    !(Test-Path -LiteralPath (Join-Path $Root '.git')) -and
    (Get-Content -LiteralPath (Join-Path $Root 'scripts/test-source.ps1') -Raw) -eq '# updated runtime' -and
    (Test-Path -LiteralPath (Join-Path $Root 'scripts/new-source.ps1')) -and
    !(Test-Path -LiteralPath (Join-Path $Root 'scripts/obsolete.ps1')) -and !(Test-Path -LiteralPath $staging) -and
    (Get-Content -LiteralPath $stateFile -Raw) -eq 'local workstation state') 'Updating a verified ZIP must advance production and keep workstation state.'

  $Root = Join-Path $fixture 'modified-source-zip'
  Expand-Archive -LiteralPath $zip -DestinationPath $Root
  $Root = Join-Path $Root "TradingBot-$installed"
  $editedFile = Join-Path $Root 'scripts/test-source.ps1'
  [IO.File]::WriteAllText($editedFile, '# local source edit')
  Invoke-LauncherUpdate -Manual -ConnectionVerified
  Assert-Launcher (!(Prepare-LauncherPendingUpdate) -and $script:runner.Update -eq 'Installation deferred' -and
    !(Test-Path -LiteralPath (Join-Path $Root '.git')) -and
    (Get-Content -LiteralPath $editedFile -Raw) -eq '# local source edit') 'U must preserve edited source ZIPs and leave them unlinked.'

  [IO.File]::WriteAllText($editedFile, '# installed runtime')
  Invoke-LauncherUpdate -Manual -ConnectionVerified
  Assert-Launcher (Prepare-LauncherPendingUpdate) 'The ZIP must be ready before simulating an interrupted installation.'
  $staging = $script:pendingUpdate.Staging
  [IO.File]::Delete((Join-Path $staging 'candidate/readme.md'))
  $failure = try { Install-LauncherPendingUpdate } catch { $_ }
  Assert-Launcher ($failure -and (Read-LauncherReleaseMetadata $Root).ReleaseTag -eq $archiveTag -and
    (Get-Content -LiteralPath $editedFile -Raw) -eq '# installed runtime' -and
    (Test-Path -LiteralPath (Join-Path $Root 'scripts/obsolete.ps1')) -and
    !(Test-Path -LiteralPath (Join-Path $Root 'scripts/new-source.ps1')) -and !(Test-Path -LiteralPath $staging)) 'A failed ZIP install rolls back applied files and keeps the installed version.'
}

function Test-LauncherBackgroundUpdate([string]$Node) {
  $ServerProgram = "console.log('TRADINGBOT_VITE_READY 5188'); process.stdin.resume();"
  function Ensure-LauncherGit { throw 'Startup must never install Git.' }
  function Ensure-ProjectFiles {}
  function Ensure-Runtimes { @{ Node = $Node; Npm = 'local npm'; Python = 'local python' } }
  function Ensure-NpmDependencies {}
  function Set-LauncherTitle {}
  function Resolve-LocalState {}
  function Ensure-Directories {}
  function Test-LauncherConnection { throw 'Startup must not wait on a synchronous probe.' }
  function Read-LauncherReleaseMetadata { [pscustomobject]@{ ReleaseTag = 'v1.0.0' } }
  function Get-GitHubProductionApi {
    Start-Sleep -Milliseconds 500
    [pscustomobject]@{ Commit = ('b' * 40); Version = 'v1.1.0' }
  }
  function Get-PublishedReleaseMetadata {}
  function Start-LauncherInternetProbe {
    Assert-Launcher $ready 'Only start a connectivity probe once the server reports readiness.'
    Assert-Launcher ($script:runner.Version -eq 'v1.0.0') 'Show the installed version before checking connectivity.'
    $probeCalls.Add($true)
    if ($scenario -eq 'Offline' -or ($scenario -eq 'Reconnect' -and $probeCalls.Count -eq 1)) { return }
    [Threading.Tasks.Task]::FromResult($true)
  }
  function Complete-LauncherInternetProbe([object[]]$Tasks) { $Tasks[0].Result }
  function Read-LauncherKey {
    if ($ready) {
      if ($productionCheck -and -not $productionCheck.Task.IsCompleted) { $pendingTicks.Add($true) }
      if ($scenario -eq 'Offline' -and $script:runner.Update -eq 'Check deferred') { return 'Q' }
      if ($scenario -eq 'Skip' -and $script:runner.Internet -eq 'Online') { return 'Q' }
      if ($script:runner.Update -eq 'Ready to install') { return 'Q' }
    }
    Assert-Launcher ([DateTime]::UtcNow -lt $testDeadline) "Launcher startup did not finish in the $scenario scenario. $script:lastActivityMessage"
  }

  foreach ($scenario in @('Offline', 'Online', 'Reconnect', 'Skip')) {
    $SkipUpdateCheck = $scenario -eq 'Skip'
    $script:runner.Internet = 'Checking'
    $script:runner.Latest = 'Checking'
    $script:runner.Update = 'Checking'
    $script:runner.UpdateNotice = ''
    $script:pendingUpdate = $null
    $probeCalls = [Collections.Generic.List[bool]]::new()
    $pendingTicks = [Collections.Generic.List[bool]]::new()
    $testDeadline = [DateTime]::UtcNow.AddSeconds(12)
    Assert-Launcher ((Invoke-LauncherStartup) -eq 0) "The $scenario launcher must start the local server. $script:lastActivityMessage"
    Assert-Launcher ($script:readyPort -eq '5188' -and $probeCalls.Count -ge 1) 'Only check connectivity after Chart becomes ready.'
    if ($scenario -in @('Online', 'Reconnect')) {
      Assert-Launcher ($pendingTicks.Count -ge 1 -and $script:runner.Latest -eq 'v1.1.0' -and
        $script:runner.ProductionCommit -eq ('b' * 40) -and !$script:pendingUpdate) 'An online GitHub check must publish the verified candidate while keeping Chart responsive.'
    } else {
      Assert-Launcher (!$pendingTicks.Count -and !$script:pendingUpdate) 'Offline and skipped startup must not start a production lookup.'
    }
  }
}

function Test-LauncherRecurringProductionCheck([string]$Node) {
  $Root = Join-Path $fixture 'recurring production'
  [void][IO.Directory]::CreateDirectory($Root)
  $ServerProgram = "console.log('TRADINGBOT_VITE_READY 5188'); process.stdin.resume();"
  $script:productionCheckInterval = [TimeSpan]::FromMilliseconds(250)
  $script:runner.Internet = 'Checking'
  $script:runner.Update = 'Checking'
  $script:runner.UpdateNotice = ''
  $script:pendingUpdate = $null
  $script:ignoredProduction = $null
  $messages = [Collections.Generic.List[string]]::new()
  $flow = @{ Stage = 0; ServerPid = $null }
  $deadline = [DateTime]::UtcNow.AddSeconds(12)
  $pollPath = Join-Path $Root 'polls.txt'
  $candidatePath = Join-Path $Root 'candidate.json'

  function Publish-FixtureCandidate([string]$Version, [string]$Commit) {
    [IO.File]::WriteAllText($candidatePath, (@{ Version = $Version; Commit = $Commit } | ConvertTo-Json -Compress))
  }
  function Start-LauncherInternetProbe { [Threading.Tasks.Task]::FromResult($true) }
  function Complete-LauncherInternetProbe([object[]]$Tasks) { $Tasks[0].Result }
  function Read-LauncherReleaseMetadata { [pscustomobject]@{ ReleaseTag = 'v1.0.0' } }
  function Get-GitHubProductionApi {
    $Directory = $Root
    $candidate = [IO.File]::ReadAllText((Join-Path $Directory 'candidate.json')) | ConvertFrom-Json
    [IO.File]::AppendAllText((Join-Path $Directory 'polls.txt'), $candidate.Version + [Environment]::NewLine)
    if ($candidate.Version -eq 'Unavailable') { throw 'Fixture GitHub unavailable.' }
    return $candidate
  }
  function Get-PublishedReleaseMetadata {}
  function Write-Step([string]$Text, [ConsoleColor]$Color = 'Gray') { $messages.Add($Text) }
  function Read-LauncherKey {
    Assert-Launcher ([DateTime]::UtcNow -lt $deadline) "The recurring production check stopped at stage $($flow.Stage)."
    if (!$ready -or $productionCheck -or !(Test-Path -LiteralPath $pollPath)) { return }
    $attempts = [IO.File]::ReadAllLines($pollPath).Count
    switch ($flow.Stage) {
      0 {
        Assert-Launcher ($attempts -eq 1 -and $script:runner.Update -eq 'Up to date') 'The first lookup should find the installed release.'
        $flow.ServerPid = $script:runner.ServerPid
        Publish-FixtureCandidate 'v1.1.0' ('b' * 40)
        $flow.Stage = 1
      }
      1 {
        if ($attempts -lt 3) { return }
        Assert-Launcher ($script:runner.Latest -eq 'v1.1.0' -and $script:runner.UpdateNotice -eq 'UPDATE AVAILABLE' -and
          $script:runner.ProductionCommit -eq ('b' * 40) -and !$script:pendingUpdate) 'A release published after startup should enable the existing update action.'
        Assert-Launcher (@($messages | Where-Object { $_ -match 'available.*v1\.1\.0' }).Count -eq 1) 'The same available release should be logged once.'
        $flow.Stage = 2
        return 'Escape'
      }
      2 {
        if ($attempts -lt 4) { return }
        Assert-Launcher (!$script:runner.UpdateNotice -and $script:runner.Update -eq 'Update ignored') 'Polling should respect an Escape dismissal for the same release.'
        Publish-FixtureCandidate 'Unavailable' ('b' * 40)
        $flow.Stage = 3
      }
      3 {
        if ($attempts -lt 5) { return }
        Assert-Launcher ($script:runner.Update -eq 'Check deferred' -and !$script:pendingUpdate) 'A failed check should defer the pending update.'
        Publish-FixtureCandidate 'v1.2.0' ('c' * 40)
        $flow.Stage = 4
      }
      4 {
        if ($attempts -lt 6) { return }
        Assert-Launcher ($script:runner.ServerPid -eq $flow.ServerPid -and $script:runner.Latest -eq 'v1.2.0' -and
          $script:runner.UpdateNotice -eq 'UPDATE AVAILABLE' -and $script:runner.ProductionCommit -eq ('c' * 40) -and !$script:pendingUpdate) 'Polling must recover online and announce a new revision without restarting Chart.'
        Assert-Launcher (@($messages | Where-Object { $_ -match 'available.*v1\.2\.0' }).Count -eq 1) 'The newer release should appear in Activity.'
        return 'Q'
      }
    }
  }

  Publish-FixtureCandidate 'v1.0.0' ('a' * 40)
  try { Assert-Launcher ((Start-DevServer $Node 'fixture python.exe') -eq 'Stopped') 'The periodic fixture should stop only after detecting the new release.' }
  finally {
    $script:productionCheckInterval = [TimeSpan]::FromMinutes(5)
    $script:ignoredProduction = $null
  }
}

function Test-LauncherProductionApiTag {
  $commit = 'a' * 40
  $tagObject = 'b' * 40
  $tagTarget = $commit
  $comparisonStatus = 'diverged'
  function Invoke-RestMethod {
    param($Uri, $Headers, [switch]$UseBasicParsing, $TimeoutSec)
    switch -Wildcard ($Uri) {
      '*/git/ref/heads/production' { return @{ ref = 'refs/heads/production'; object = @{ sha = $commit; type = 'commit' } } }
      '*/releases/latest' { return @{ tag_name = 'v9.8.7'; target_commitish = 'production' } }
      '*/git/ref/tags/v9.8.7' { return @{ ref = 'refs/tags/v9.8.7'; object = @{ sha = $tagObject; type = 'tag' } } }
      "*/git/tags/$tagObject" { return @{ object = @{ sha = $tagTarget; type = 'commit' } } }
      '*/compare/*' { return @{ status = $comparisonStatus; merge_base_commit = @{ sha = $tagTarget } } }
      default { throw 'Unexpected API request.' }
    }
  }
  $candidate = Get-GitHubProductionApi
  Assert-Launcher ($candidate.Commit -eq $commit -and $candidate.Version -eq 'v9.8.7') 'The API must dereference an annotated tag to the exact production commit.'
  $tagTarget = 'c' * 40
  $candidate = Get-GitHubProductionApi
  Assert-Launcher ($candidate.Version -eq 'Revision aaaaaaaa') 'A release tag on another commit must never label the production tip.'
  $comparisonStatus = 'ahead'
  $candidate = Get-GitHubProductionApi
  Assert-Launcher ($candidate.Version -eq 'v9.8.7' -and $candidate.Commit -ceq $tagTarget) 'An untagged production tip must not hide the latest published production release.'
  Assert-Launcher ((Resolve-GitHubArchiveBase 'v9.8.7' $commit) -ceq $tagTarget) 'The installed release resolves through the same HTTPS tag and ancestry checks.'
}

function Test-LauncherHealthUpdateShortcut([string]$Node) {
  $ServerProgram = "console.log('TRADINGBOT_VITE_READY 5188'); process.stdin.resume();"
  function Read-LauncherKey { if ($script:runner.Server -eq 'Ready' -and $fixtureKeys.Count) { $fixtureKeys.Dequeue() } }
  function Write-LauncherText {}
  function Test-LauncherConnection { $online }
  function Set-LauncherHealth([switch]$Online) {
    [void]$checksSeen.Add($Online.IsPresent)
    if ($Online) { $script:healthUpgrades = @(@{ Kind = 'pip'; Name = 'orjson' }) }
  }
  function Start-LauncherHealthCheck { Set-LauncherHealth -Online:(Test-LauncherConnection) }
  function Invoke-LauncherUpdate { throw 'Health U must not initiate a source update.' }
  foreach ($online in @($true, $false)) {
    $checksSeen = [Collections.Generic.List[bool]]::new()
    $fixtureKeys = [Collections.Generic.Queue[string]]::new([string[]]@('H', 'U', 'Q'))
    $script:screenView.Mode = 'Activity'
    $action = Start-DevServer $Node 'fixture python.exe'
    if ($online) {
      Assert-Launcher ($action -eq 'HealthUpdate' -and $checksSeen.Count -eq 2 -and $checksSeen[1]) 'Health U must refresh and apply dependency updates when connected.'
    } else {
      Assert-Launcher ($action -eq 'Stopped' -and $checksSeen.Count -eq 1 -and -not $checksSeen[0] -and
        !$script:healthUpgrades) 'Offline Health must check local functions only and refuse dependency upgrades.'
    }
    Assert-Launcher ($script:screenView.Mode -eq 'Activity') 'Health U must return to Activity for progress and errors.'
  }
}

function Test-LauncherHealthPackages {
  function Find-Command {}
  function Find-SupportedNode { @{ Node = 'node.exe'; NodeVersion = 'v24.13.0'; NpmVersion = '11.0.0' } }
  function Invoke-LauncherToolProbe([string]$Executable, [string[]]$Arguments) {
    if ($Arguments[0] -eq '--input-type=module' -and $Arguments[2] -match 'package-lock') {
      return @{ Ok = $true; Text = '[{"name":"fflate","version":"0.8.3","expected":"0.8.3"},{"name":"vite","version":"8.2.6","expected":"8.2.6"}]' }
    }
    return @{ Ok = $true; Text = 'v1.0.0' }
  }
  Set-LauncherHealth
  $detected = @($script:health | Where-Object { $_.Name -in @('fflate','vite') -and $_.Status -eq 'Ready' })
  Assert-Launcher ($detected.Count -eq 2 -and !$script:healthUpgrades) 'Health must list each locked npm dependency as a separate healthy item.'
}

function Test-LauncherHealthWorker {
  function Write-LauncherText {}
  function Find-Command { 'winget.exe' }
  function Find-SupportedNode {}
  function Test-NodeVersion {}
  function Test-LauncherConnection { $false }
  function Get-LauncherHttpHealth { @{ Status = 'Ready'; Detail = 'HTTP 200' } }
  function Invoke-LauncherToolProbe([string]$Executable, [string[]]$Arguments) {
    if ($Executable -eq 'winget.exe') { return @{ Ok = $true; Text = 'v1.13.0' } }
    return @{ Ok = $false; Text = '' }
  }
  $previous = $script:OnWindows
  $script:OnWindows = $true
  $worker = $null
  try {
    $worker = Start-LauncherHealthCheck
    Assert-Launcher ($worker.Task.AsyncWaitHandle.WaitOne(8000)) 'Isolated Health worker must complete without blocking Chart.'
    $result = @($worker.Worker.EndInvoke($worker.Task))
    Assert-Launcher (!$worker.Worker.HadErrors -and $result.Count -eq 1) "Health worker errors: $($worker.Worker.Streams.Error -join '; ')"
    $entries = [ordered]@{}
    Assert-Launcher (Receive-LauncherHealthProgress $worker $entries) 'Health worker must emit progress.'
    Assert-Launcher ($entries[0].Name -eq 'WinGet' -and $entries['WinGet'].Status -eq 'Ready') 'WinGet must be the first completed Health row.'
    Assert-Launcher ($entries['Runtime API'].Category -eq 'Project' -and $entries['Internet'].Status -eq 'Failed') 'Health must publish grouped local checks and the offline result.'
  } finally {
    if ($worker) { $worker.Worker.Dispose() }
    $script:OnWindows = $previous
  }
}

function Test-LauncherSavedReleaseStatus {
  $LocalStateRoot = Join-Path $fixture 'update-notice'
  [void][IO.Directory]::CreateDirectory((Join-Path $LocalStateRoot 'cache'))
  Set-LauncherReleaseStatus 'v1.0.0' 'v1.1.0' ('b' * 40)
  Set-LauncherReleaseStatus 'v1.0.0' 'v1.2.0' ('c' * 40)
  $script:availableProductionRelease = $null
  $script:runner.Version = 'v1.0.0'
  Restore-LauncherReleaseStatus
  Assert-Launcher ($script:availableProductionRelease.latestVersion -eq 'v1.2.0') 'Restart must restore the latest known available release.'
  Set-LauncherReleaseStatus 'v1.2.0' 'v1.2.0' ('c' * 40)
  Assert-Launcher (!(Test-Path -LiteralPath (Join-Path $LocalStateRoot 'cache/launcher-release-status.json'))) 'Installing the available release must clear its stored notice.'
}

function Test-LauncherWindowPolicy {
  $previous = $script:OnWindows
  $script:OnWindows = $true
  $script:initialColumns = 132
  $script:initialRows = 36
  $Dashboard = $true
  try {
    Assert-Launcher (Test-LauncherWindowStartup $true $false 80 25 '' '') 'A small desktop console must open the larger dashboard by default.'
    Assert-Launcher (Test-LauncherWindowStartup $true $false 140 24 'xterm-256color' 'windows-terminal') 'A short Windows Terminal window must open the larger dashboard.'
    Assert-Launcher (!(Test-LauncherWindowStartup $true $false 132 36 '' 'windows-terminal')) 'A window that already fits the dashboard must be reused.'
    Assert-Launcher (!(Test-LauncherWindowStartup $true $false 80 25 'xterm-256color' '')) 'An attached custom VT host must keep its own window.'
    Assert-Launcher (!(Test-LauncherWindowStartup $false $true 80 25 '' '')) 'Redirected launches must never open a terminal window.'
    $AfterUpdate = $true
    Assert-Launcher (!(Test-LauncherWindowStartup $true $true 80 25 '' 'windows-terminal')) 'An update must restart in the same terminal.'
    $AfterUpdate = $false
    $CurrentWindow = $true
    Assert-Launcher (!(Test-LauncherWindowStartup $true $true 80 25 '' 'windows-terminal')) 'A terminal child must not start another window.'
  } finally { $script:OnWindows = $previous }
}

function Test-LauncherReleaseMetadata {
  $commit = 'a' * 40
  $releaseReadme = @'
# TradingBot production release

<!--
Release-Tag: v1.1.0
-->

```json
{"schemaVersion":1,"branch":"production","releaseTag":"v1.1.0","chartVersion":"3.4.1","preparedAt":"2026-12-01T05:30:00+03:30"}
```
'@
  $script:publishedReadme = $releaseReadme
  $remoteMetadata = Get-PublishedReleaseMetadata $commit
  Assert-Launcher ($remoteMetadata.chartVersion -eq '3.4.1' -and
    $script:metadataProbeUrl -ceq "https://raw.githubusercontent.com/suwjee/TradingBot/$commit/readme.md") 'The published README is fetched from the verified commit.'
  Assert-Launcher (-not (ConvertFrom-LauncherReleaseReadme ($releaseReadme.Replace('"schemaVersion":1','"schemaVersion":2')))) 'Unsupported JSON cannot silently fall back to the legacy marker.'
  Assert-Launcher ((ConvertFrom-LauncherReleaseReadme "# TradingBot production release`nRelease-Tag: v1.0.0`n").releaseTag -eq 'v1.0.0') 'Older production READMEs remain readable.'
}

$tokens = $null
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repoRoot 'scripts\start.ps1'), [ref]$tokens, [ref]$errors)
Assert-Launcher ($errors.Count -eq 0) 'The launcher must parse in Windows PowerShell.'
foreach ($name in @('Get-LauncherLayout', 'Get-LauncherShortcutRows', 'Format-LauncherProgress', 'New-LauncherRow',
    'Get-LauncherBanner', 'Get-LauncherClockText', 'New-LauncherFooterRow', 'Set-LauncherConnectionState', 'Update-LauncherProbeState', 'Complete-LauncherInternetProbe',
    'Test-LauncherHealthRestart',
    'ConvertFrom-LauncherReleaseReadme', 'Read-LauncherReleaseMetadata', 'Get-PublishedReleaseMetadata',
    'New-LauncherPanelRow', 'New-LauncherPanelTop', 'New-LauncherPanelBottom', 'Get-LauncherActivityLines', 'Get-LauncherDetailsLines', 'Get-LauncherUptime',
    'Get-LauncherResourceUsage', 'Get-LauncherResourceRows', 'Get-LauncherNetworkRows', 'Join-LauncherPanels',
    'Get-LauncherProgressRows', 'Get-LauncherWingetCandidates', 'Set-LauncherHealth', 'Test-LauncherWindowStartup',
    'Get-LauncherAddresses', 'Copy-LauncherLocalUrl', 'Get-LauncherHttpHealth', 'Get-LauncherKeyName', 'Read-LauncherKey', 'Set-LauncherViewKey', 'Ignore-LauncherUpdate', 'Write-NativeLog',
    'New-LauncherProcessInfo', 'Stop-LauncherProcess', 'Ensure-NpmDependencies', 'Ensure-Runtimes', 'Start-DevServer',
    'Find-SupportedPython', 'ConvertTo-LauncherProcessArguments', 'Get-LauncherBundleVersion', 'Get-GitHubProductionApi',
    'Invoke-LauncherGitHubApi', 'Get-GitHubProductionTagCommit', 'Test-GitHubProductionAncestor', 'Resolve-GitHubArchiveBase', 'Save-GitHubProductionArchive',
    'Read-ProductionArchive', 'Assert-LauncherArchiveFile', 'Clear-LauncherArchiveStaging', 'Get-ProductionArchiveUpdatePlan',
    'Install-ProductionArchiveUpdate', 'Prepare-LauncherPendingUpdate', 'Install-LauncherPendingUpdate',
    'Set-LauncherInstalledRelease', 'Invoke-LauncherUpdate',
    'Start-LauncherProductionCheck', 'Complete-LauncherProductionCheck', 'Test-LauncherNewerVersion',
    'Send-LauncherReleaseStatus', 'Set-LauncherReleaseStatus', 'Restore-LauncherReleaseStatus',
    'Start-LauncherHealthCheck', 'Receive-LauncherHealthProgress', 'Initialize-LauncherDependencies', 'Invoke-LauncherStartup')) {
  $functionDefinition = $ast.Find({
    param($node)
    $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name
  }, $true)
  Assert-Launcher ($null -ne $functionDefinition) "The launcher must define $name."
  . ([scriptblock]::Create($functionDefinition.Extent.Text))
}

try {
  $script:runner.Internet = 'Checking'
  $misses = 0
  $second = [Diagnostics.Stopwatch]::Frequency
  $outage = $null
  Assert-Launcher (-not (Test-LauncherHealthRestart $false ([ref]$outage) $second (4 * $second))) 'A timed-out local probe must begin the outage.'
  Assert-Launcher (-not (Test-LauncherHealthRestart $false ([ref]$outage) (26 * $second) (30 * $second))) 'A short blocked local API must not restart Chart.'
  Assert-Launcher (-not (Test-LauncherHealthRestart $true ([ref]$outage) (30 * $second) (32 * $second)) -and $null -eq $outage) 'A good response resets the watchdog before restarting.'
  Assert-Launcher (-not (Test-LauncherHealthRestart $false ([ref]$outage) (33 * $second) (36 * $second))) 'A subsequent outage starts a new window.'
  Assert-Launcher (Test-LauncherHealthRestart $false ([ref]$outage) (61 * $second) (63 * $second)) 'Thirty seconds of continuous local failure must restart Chart.'
  [void](Update-LauncherProbeState $true ([ref]$misses) 0)
  foreach ($outage in @(
      @{ LastMiss = 28; Recovery = 29; Tones = '' }
      @{ LastMiss = 119; Recovery = 120; Tones = '' }
      @{ LastMiss = 120; Recovery = 121; Tones = 'False,True' }
      @{ LastMiss = 150; Recovery = 151; Tones = 'False,True' }
    )) {
    $script:connectionTones.Clear()
    $lostAt = 100 * $outage.Recovery * $second
    Assert-Launcher (-not (Update-LauncherProbeState $false ([ref]$misses) $lostAt)) 'A single probe miss must not disconnect a working Internet connection.'
    Assert-Launcher (Update-LauncherProbeState $false ([ref]$misses) ($lostAt + 2 * $second)) 'Two consecutive misses must disconnect.'
    Assert-Launcher ($script:lastActivityMessage -eq 'Internet connection lost.') 'Confirming the loss must write the launcher activity log immediately.'
    Assert-Launcher ($script:connectionTones.Count -eq 0) 'Confirming the loss must not play an immediate tone.'
    foreach ($elapsed in @(5, 17, 28, 30, 119, 120, 121, 145, 150) | Where-Object { $_ -le $outage.LastMiss }) {
      Assert-Launcher (-not (Update-LauncherProbeState $false ([ref]$misses) ($lostAt + $elapsed * $second))) 'Repeated misses must leave an offline connection offline.'
      $expectedTones = if ($elapsed -ge 120) { 'False' } else { '' }
      Assert-Launcher (($script:connectionTones -join ',') -ceq $expectedTones) "Expected one loss tone at or after 120 seconds while still offline ($elapsed seconds)."
    }
    $restoredAt = $lostAt + $outage.Recovery * $second
    Assert-Launcher (Update-LauncherProbeState $true ([ref]$misses) $restoredAt) 'A successful probe must restore connectivity.'
    Assert-Launcher ($script:lastActivityMessage -eq 'Internet connection restored.') 'Restoring the connection must write the launcher activity log immediately.'
    [void](Update-LauncherProbeState $true ([ref]$misses) ($restoredAt + $second))
    Assert-Launcher (($script:connectionTones -join ',') -ceq $outage.Tones) "Recovery must play a separate tone only if the loss tone was already played ($($outage.Recovery) seconds)."
  }
  $script:connectionTones.Clear()
  $script:runner.Internet = 'Checking'
  $lostAt = 4000 * $second
  Assert-Launcher (Update-LauncherProbeState $false ([ref]$misses) $lostAt) 'An offline startup must show the disconnected state after its first failed probe.'
  Assert-Launcher ($script:connectionTones.Count -eq 0) 'An offline startup must be silent during the first two minutes.'
  [void](Update-LauncherProbeState $false ([ref]$misses) ($lostAt + 120 * $second))
  [void](Update-LauncherProbeState $true ([ref]$misses) ($lostAt + 121 * $second))
  Assert-Launcher (($script:connectionTones -join ',') -ceq 'False,True') 'A prolonged outage must trigger both tones even if the launcher started offline.'
  Add-Type -AssemblyName System.Net.Http
  $reachable = [Net.Http.HttpResponseMessage]::new([Net.HttpStatusCode]::Forbidden)
  Assert-Launcher (Complete-LauncherInternetProbe @([Threading.Tasks.Task]::FromResult($reachable))) 'An HTTP refusal still proves the Internet probe reached its destination.'
  $addresses = @(
    'Local  http://localhost:5188/'
    'LAN    http://10.0.0.1:5188/           Ethernet'
    'LAN    http://192.168.1.3:5188/        Wi-Fi'
    'LAN    http://172.0.0.1:5188/          VMware Network Adapter VMnet8'
  )
  $script:runner.ServerPid = 1924
  $script:runner.ServerSince = [DateTime]::UtcNow.AddSeconds(-74)
  $script:launcherStarted = [DateTime]::UtcNow.AddSeconds(-74)
  $script:runner.Branch = 'main'
  $rows = @(Get-LauncherLayout 23 $addresses @('test activity') 'Server')
  Assert-Launcher ($rows.Count -le 23 -and ($rows.Text -match 'RELEASE') -and ($rows.Text -match 'ACTIVITY') -and
    ($rows.Text -match 'NETWORK') -and ($rows.Text -match '\[R\] Restart') -and
    ($rows.Text -match '\[D\] Details') -and (-not $script:OnWindows -or ($rows.Text -match '\[K\] Kill'))) 'The dashboard must fit release, activity and network above the shortcuts.'
  Assert-Launcher (($rows.Text -match 'Local\s+http://localhost:5188/') -and
    ($rows.Text -match 'IPv4\s+http://10\.0\.0\.1:5188/\s+Ethernet') -and
    ($rows.Text -match 'IPv4\s+http://192\.168\.1\.3:5188/\s+Wi-Fi')) 'The overview must list the IPv4 addresses of the active adapters.'
  Assert-Launcher (!((Get-LauncherAddresses 5188) -match 'fe80:|^IPv6\s+|http://\[')) 'The address list must omit IPv6 endpoints across console modes.'
  $top = $rows | Where-Object { $_.Text -match 'RELEASE' } | Select-Object -First 1
  $bottom = $rows | Where-Object { $_.Text.EndsWith([string][char]0x2518) } | Select-Object -Last 1
  Assert-Launcher ($top.Text.StartsWith([string][char]0x250C) -and $top.Text.EndsWith([string][char]0x2510) -and
    $bottom.Text.StartsWith([string][char]0x2514) -and $bottom.Text.EndsWith([string][char]0x2518)) 'Panel corners must use the standard box-drawing characters.'
  foreach ($dimensions in @(@(32,16), @(48,18), @(80,24), @(120,32), @(155,42))) {
    $width, $height = $dimensions
    $layout = @(Get-LauncherLayout $height $addresses @('test activity') 'Server' $width)
    $panelWidth = $width - 1
    Assert-Launcher ($layout.Count -le $height -and !$($layout | Where-Object { $_.Text.Length -gt $panelWidth })) 'Every row must fit the viewport without wrapping the frame.'
    Assert-Launcher (!$($layout | Where-Object { $_.Text.StartsWith([string][char]0x2502) -and
      ($_.Text.Length -ne $panelWidth -or -not $_.Text.EndsWith([string][char]0x2502)) })) 'Panel edges must stay aligned at every width.'
  }
  $largeRows = @(Get-LauncherLayout 32 $addresses @('test activity') 'Server' 155)
  $releaseIndex = [array]::IndexOf($largeRows.Text, ($largeRows.Text -match 'RELEASE' | Select-Object -First 1))
  $activityIndex = [array]::IndexOf($largeRows.Text, ($largeRows.Text -match 'ACTIVITY' | Select-Object -First 1))
  $networkIndex = [array]::IndexOf($largeRows.Text, ($largeRows.Text -match 'NETWORK' | Select-Object -First 1))
  Assert-Launcher ($releaseIndex -eq 2 -and !$largeRows[1].Text -and $largeRows[$releaseIndex].Text.Length -eq 154 -and
    !$largeRows[$activityIndex - 1].Text -and !$largeRows[$networkIndex - 1].Text -and
    ($networkIndex - $activityIndex) -gt ($activityIndex - $releaseIndex) -and
    ($networkIndex - $activityIndex) -gt ($largeRows.Count - $networkIndex) -and !$largeRows[-2].Text -and
    $largeRows[$networkIndex].Text -match "$([char]0x2510) $([char]0x250C)") 'Activity must be the largest panel, with a single gutter and no centered side margins.'
  $narrowRows = @(Get-LauncherLayout 18 $addresses @('test activity') 'Server' 48)
  $shortRows = @(Get-LauncherLayout 17 $addresses @('test activity') 'Server' 80)
  Assert-Launcher (($shortRows.Text -match '\+\d+ in Details') -and ($shortRows.Text -match 'ACTIVITY') -and
     ($shortRows.Text -match 'test activity')) 'A short dashboard must indicate hidden addresses and preserve live activity.'
  foreach ($rendered in @(@{ Rows = $rows }, @{ Rows = $narrowRows })) {
    Assert-Launcher ([bool]($rendered.Rows.Text -match "PID $PID.*Uptime 00:01:\d\d")) 'The launcher PID and uptime must be visible in both wide and compact dashboards.'
  }
  $started = [DateTime]::UtcNow
  $frequency = [Diagnostics.Stopwatch]::Frequency
  $beforeCpu = @{ At = $frequency; Utc = $started; Cpu = @{ '100:1' = 0.25; '200:1' = 1.0 } }
  $newWorker = "200:$($started.AddMilliseconds(10).Ticks)"
  $afterCpu = @{ At = 3 * $frequency; Utc = $started.AddSeconds(2); Bytes = 512MB; Cpu = @{ '100:1' = 2.25; $newWorker = 0.5 } }
  $script:launcherResources = Get-LauncherResourceUsage $beforeCpu $afterCpu 8GB 4
  Assert-Launcher ($script:launcherResources.Cpu -eq 31.25 -and $script:launcherResources.Ram -eq 0.5 -and
    $script:launcherResources.RamPercent -eq 6.25) 'Resource usage must include new workers, handle PID reuse, and normalize to system capacity.'
  $firstUsage = Get-LauncherResourceUsage $null $afterCpu 8GB 4
  Assert-Launcher ($null -eq $firstUsage.Cpu -and $firstUsage.Ram -eq 0.5) 'The first sample must report memory before CPU has a baseline.'
  foreach ($dimensions in @(@(32,16), @(48,18), @(80,24), @(120,32))) {
    $width, $height = $dimensions
    $resourceRows = @(Get-LauncherLayout $height $addresses @('test activity') 'Server' $width)
    $view = $resourceRows.Text -join "`n"
    Assert-Launcher ($view -notmatch 'Mb/s|\bS:\s+.*\bR:\s+') 'Resources must contain only CPU and RAM readings.'
    Assert-Launcher ($resourceRows.Count -le $height -and
      $view -match '(?s)ACTIVITY.*CPU\s+31[.,\d]*%.*RAM\s+0[.,]\d+.*6[.,\d]*%') 'Resource usage belongs below activity and must remain usable in a compact terminal.'
    $panelTitle = $resourceRows.Text -match '\bRESOURCES\b' | Select-Object -First 1
    if ($panelTitle) {
      $panelRow = [Array]::IndexOf($resourceRows.Text, $panelTitle)
      Assert-Launcher ($resourceRows[$panelRow + 1].Text -notmatch '\b(?:CPU|RAM)\b' -and
        $resourceRows[$panelRow + 2].Text -match '\bCPU\s+31' -and
        $resourceRows[$panelRow + 3].Text -match '\bRAM\s+0') 'Boxed resources reserve one empty row above CPU and RAM.'
    }
    if ($width -ge 120) {
      Assert-Launcher ([bool]($resourceRows.Text -match 'NETWORK.*RESOURCES') -and
        ($resourceRows[-1].Text -match '\[H\] Health.*\d{4}/\d{2}/\d{2} {3}\d{2}:\d{2}:\d{2}  $')) 'Wide terminals must align both panel titles and put the compact clock at the far right of the shortcut row.'
      $percentParts = @($resourceRows | ForEach-Object { $_.Parts } | Where-Object { $_.Text -match '^(31[.,\d]*%| \(6[.,\d]*%\))$' })
      Assert-Launcher ($percentParts.Count -eq 2 -and !($percentParts | Where-Object { $_.Tone -ne 'Network' })) 'CPU and RAM percentages must share the violet tone.'
    } elseif ($width -eq 80) {
      Assert-Launcher ($view -match '(?s)NETWORK.*RESOURCES' -and !($resourceRows.Text -match 'NETWORK.*RESOURCES') -and
        $view -match '172\.0\.0\.1:5188/\s+VMware Network Adapter VMnet8') 'Mid-size terminals must stack the footer cards and fit the active adapter address rows.'
    }
  }
  $addressParts = @($rows | ForEach-Object { $_.Parts } | Where-Object { $_.Text -match 'http://(10\.0\.0\.1|localhost):5188/' })
  Assert-Launcher ($addressParts.Count -ge 2 -and !($addressParts | Where-Object { $_.Tone -ne 'Address' })) 'Network addresses must use the dedicated normal-weight tone.'
  $script:launcherResources = $null
  $shortcuts = @(Get-LauncherShortcutRows 'Server' 48)
  Assert-Launcher ($narrowRows.Count -le 18 -and ($shortcuts | Measure-Object Length -Maximum).Maximum -lt 48) 'The narrow footer must fit without scrolling.'
  $expectedKeys = @('U', 'Esc', 'R', 'D', 'E', 'H')
  if ($script:OnWindows) { $expectedKeys += 'K' }
  foreach ($key in $expectedKeys) {
    Assert-Launcher (($shortcuts -join ' ') -match ('\[' + [regex]::Escape($key) + '\]')) "The key legend must show $key even when it wraps."
  }
  Assert-Launcher (($shortcuts -join ' ') -notmatch '\[C\]|\[Q\]|Up/Down|PgUp/PgDn|\[End\]') 'Optional keys must not crowd the visible controls.'
  $script:runner.LocalUrl = 'http://localhost:5188/'
  Copy-LauncherLocalUrl
  Assert-Launcher ($script:copiedLauncherUrl -eq $script:runner.LocalUrl -and $script:lastActivityMessage -eq 'Local URL copied.') 'Copy URL must use the actual bound URL and log its result in Activity.'
  $httpHealth = Get-LauncherHttpHealth
  Assert-Launcher ($script:healthProbeUrl -eq 'http://127.0.0.1:5188/' -and $httpHealth.Status -eq 'Ready' -and
    $httpHealth.Detail -match '^HTTP 200 in \d+ ms$') 'Health must probe the actual Chart port and report the response.'
  $parts = @($rows | ForEach-Object { $_.Parts })
  $warningParts = @($parts | Where-Object { $_.Tone -eq 'Danger' })
  Assert-Launcher (($rows.Text -match 'Installed\s+v1\.0\.0') -and
    ($warningParts.Text -contains 'GitHub production  ') -and
    ($warningParts.Text -contains '[!] ') -and ($warningParts.Text -contains 'v1.1.0') -and
    ($rows.Text -match 'GitHub production\s+\[!\] v1\.1\.0') -and
    (($narrowRows.Text -join ' ') -match '\[U\] Update\s+\[Esc\] Ignore')) 'The warning must distinguish the available production version and show both shortcuts.'
  $narrowWarningParts = @($narrowRows | ForEach-Object { $_.Parts } | Where-Object { $_.Tone -eq 'Danger' })
  Assert-Launcher (($narrowWarningParts.Text -contains 'Production  ') -and
    ($narrowWarningParts.Text -contains 'v1.1.0')) 'Compact warnings must color the production label and version red.'
  $previousNotice = $script:runner.UpdateNotice
  $script:runner.UpdateNotice = ''
  $quietParts = @(Get-LauncherLayout 23 $addresses @() 'Server' | ForEach-Object { $_.Parts })
  $script:runner.UpdateNotice = $previousNotice
  Assert-Launcher (($quietParts | Where-Object { $_.Text -ceq 'GitHub production  ' }).Tone -eq 'AddressLabel' -and
    ($quietParts | Where-Object { $_.Text -ceq 'v1.1.0' }).Tone -eq 'ReleaseValue') 'The production version uses the release-value color without an update warning.'
  foreach ($value in @('v1.0.0', 'production')) {
    Assert-Launcher ([bool]($parts | Where-Object { $_.Text.Trim() -ceq $value -and $_.Tone -eq 'ReleaseValue' })) "The release value uses the release-value color: $value"
  }
  Assert-Launcher ([bool]($parts | Where-Object { $_.Text.Trim() -ceq 'ACTIVITY' -and $_.Tone -eq 'Accent' })) 'Activity retains its accent color.'
  $tableIndex = [Array]::FindIndex([string[]]$largeRows.Text, [Predicate[string]]{ param($line) $line.Contains('TIME      LEVEL  MESSAGE') })
  Assert-Launcher ($tableIndex -ge 0 -and !$largeRows[$tableIndex + 1].Text.Trim().Trim([char]0x2502).Trim() -and
    $largeRows[$tableIndex + 2].Text.Contains('test activity')) 'Activity has one blank line between the headings and the first log.'
  Assert-Launcher (($rows.Text -match 'Checkout\s+production') -and !($rows.Text -match 'Checkout\s+main')) 'Checkout must show the production update source independently of the local branch.'
  Assert-Launcher (!($parts | Where-Object { $_.Text.Trim() -ceq 'IPv4' -and $_.Tone -ne 'AddressLabel' })) 'All visible IPv4 labels must use the white foreground.'
  $script:updateProgress = @{ Stage = 'Downloading production'; Complete = 0; Download = 45 }
  $transferRows = @(Get-LauncherLayout 23 @('Local http://localhost:5188/') @() 'U  Update')
  Assert-Launcher (($transferRows.Text -match 'Download\s+\[={9}-{11}\]\s+45%.*ZIP archives') -and
    (($transferRows.Text -join "`n") -match '(?s)ACTIVITY.*Update\s+\[-{20}\]\s+0%.*Downloading production')) 'Both progress bars must render inside Activity.'
  $script:preparing = $true
  $script:setupProgress = @{ Label = 'Setup'; Stage = '3/7 Node.js and npm'; Percent = 28 }
  $setupRows = @(Get-LauncherLayout 23 @() @() 'Preparing dependencies')
  Assert-Launcher (!($setupRows.Text -match 'RELEASE|NETWORK') -and
    (($setupRows.Text -join "`n") -match '(?s)ACTIVITY.*28%\s+3/7 Node.js and npm')) 'Preflight must show Activity and its numbered progress before the main dashboard.'
  $script:setupProgress = $null
  $script:preparing = $false
  $script:updateProgress = @{ Stage = 'Update complete'; Complete = 100; Download = -1 }
  $completedRows = @(Get-LauncherLayout 23 $addresses @() 'Server')
  Assert-Launcher ([bool]($completedRows.Text -match '\[={20}\]\s+100%\s+Update complete')) 'The completed bar must display 100% without missing glyphs.'
  $script:updateProgress = @{ Stage = ''; Complete = 0; Download = -1 }
  $script:health = @(
    @{ Name = 'Node.js'; Status = 'Ready'; Detail = 'v24.13.0' }
    @{ Name = 'Python'; Status = 'Update'; Detail = '3.12.8 -> 3.12.10' }
    @{ Name = 'orjson'; Status = 'Failed'; Detail = 'Missing or could not be imported' }
    @{ Name = 'lightweight-charts'; Status = 'Ready'; Detail = '5.2.1' }
  )
  Set-LauncherViewKey 'H'
  $healthRows = @(Get-LauncherLayout 32 $addresses @() 'Server')
  $healthParts = @($healthRows | ForEach-Object { $_.Parts })
  foreach ($test in @(@('Node.js', 'LogOk'), @('Python', 'Caution'), @('orjson', 'LogError'))) {
    Assert-Launcher ([bool]($healthParts | Where-Object { $_.Text -match [regex]::Escape($test[0]) -and $_.Tone -eq $test[1] })) "Health must color the $($test[0]) row by its status."
  }
  Assert-Launcher (($healthRows.Text -match 'HEALTH') -and ($healthRows.Text -match '\[U\] Update dependencies')) 'H must show the health view with its own update action.'
  Assert-Launcher (($healthRows.Text -match 'Dependencies') -and ($healthRows.Text -match 'Project checks')) 'Health must show both categories.'
  Assert-Launcher ([bool]($healthRows.Text -match 'lightweight-charts\s{2,}5\.2\.1')) 'Long dependency names must leave a gutter before their versions.'
  Set-LauncherViewKey 'Escape'
  Assert-Launcher ($script:screenView.Mode -eq 'Activity') 'Escape takes a Health visitor back to Activity.'
  $candidates = @(Get-LauncherWingetCandidates "Node  OpenJS.NodeJS.LTS  22.12.0  22.13.0  winget`nGit  Git.Git  2.53.0  2.54.0  winget")
  Assert-Launcher ($candidates.Count -eq 1 -and $candidates[0].Id -eq 'OpenJS.NodeJS.LTS') 'Health must exclude Git from the runtime upgrade plan.'
  $events = @(
    @{ Text = 'regular message'; Time = '10:10:00'; Level = 'INFO'; IsIssue = $false }
    @{ Text = 'fixture warning'; Time = '10:10:01'; Level = 'WARN'; IsIssue = $true }
  )
  Set-LauncherViewKey 'E'
  $issueRows = @(Get-LauncherLayout 23 @('Local http://localhost:5188/') $events 'R  Restart')
  Assert-Launcher (($issueRows.Text -match 'fixture warning') -and -not ($issueRows.Text -match 'regular message')) 'Issue view must include warnings and omit regular activity.'
  Set-LauncherViewKey 'D'
  $detailRows = @(Get-LauncherLayout 18 $addresses $events 'Server')
  Assert-Launcher (($detailRows.Text -match 'DETAILS') -and ($detailRows.Text -match 'Chart service') -and
    ($detailRows.Text -match '\[Esc\] Back')) 'Details must open at the service section and show its return shortcut.'
  $allDetails = @(Get-LauncherDetailsLines 80 $addresses | ForEach-Object { $_.Cells -join ' ' })
  foreach ($value in @('Project and release', 'Production commit', 'VMware Network Adapter VMnet8', 'Resource usage', 'Operating system', 'Python executable')) {
    Assert-Launcher ([bool]($allDetails -match [regex]::Escape($value))) "Details must include $value."
  }
  $firstPageOffset = $script:screenView.Offset
  Set-LauncherViewKey 'PageDown'
  Assert-Launcher ($script:screenView.Offset -lt $firstPageOffset) 'PageDown must advance through Details.'
  Set-LauncherViewKey 'End'
  $lastDetails = @(Get-LauncherLayout 18 $addresses $events 'Server')
  Assert-Launcher (($lastDetails.Text -match 'Local state') -and !($lastDetails.Text -match 'Chart service')) 'End must reveal the last environment checks.'
  Set-LauncherViewKey 'Home'
  $firstDetails = @(Get-LauncherLayout 18 $addresses $events 'Server')
  Assert-Launcher ([bool]($firstDetails.Text -match 'Chart service')) 'Home must return to the top of Details.'
  Set-LauncherViewKey 'Escape'
  Assert-Launcher ($script:screenView.Mode -eq 'Activity') 'Escape takes a Details visitor back to Activity.'
  $logLayout = @(Get-LauncherActivityLines @(
    @{ Text = 'activity'; Time = '10:14:59'; Level = 'INFO' }
    @{ Text = 'Internet disconnected'; Time = '10:15:00'; Level = 'WARN' }
  ) 100 'Activity' @())
  Assert-Launcher ($logLayout.Count -eq 3 -and $logLayout[1].Cells.Count -eq 0 -and
    @($logLayout[0].Cells[0,2,4] | Where-Object { $_ -eq 'LogInfo' }).Count -eq 3 -and
    @($logLayout[2].Cells[0,2,4] | Where-Object { $_ -eq 'LogWarn' }).Count -eq 3) 'Activity must separate five-minute blocks and color each whole row by severity.'
  $history = @(1..30 | ForEach-Object { @{ Text = "event $_"; Time = '10:10:00'; Level = 'INFO'; IsIssue = $false } })
  $null = @(Get-LauncherLayout 18 $addresses $history 'Server' 80)
  Set-LauncherViewKey 'PageUp'
  Assert-Launcher ($script:screenView.Offset -gt 0) 'PageUp must scroll the log pane upward.'
  $newHistory = $history + @{ Text = 'new event while browsing'; Time = '10:10:01'; Level = 'OK'; IsIssue = $false }
  $historyRows = @(Get-LauncherLayout 18 $addresses $newHistory 'Server' 80)
  Assert-Launcher (($historyRows.Text -match 'HISTORY') -and -not ($historyRows.Text -match 'new event while browsing')) 'Incoming logs must leave the visible history in place.'
  Set-LauncherViewKey 'End'
  $liveRows = @(Get-LauncherLayout 18 $addresses $newHistory 'Server' 80)
  Assert-Launcher (($liveRows.Text -match 'LIVE') -and ($liveRows.Text -match 'new event while browsing')) 'End must return the log pane to live activity.'
  $longMessage = ('path' * 40)
  $wrapped = @(Get-LauncherActivityLines @($longMessage) 48 'Activity' $addresses)
  Assert-Launcher ($wrapped.Count -gt 1 -and (($wrapped | ForEach-Object { $_.Cells[-1] }) -join '') -eq $longMessage) 'Long messages must wrap without losing text.'
  foreach ($letter in @('u', 'r', 'c', 'h', 'q', 'd', 'e', 'k')) {
    $inputKey = [ConsoleKeyInfo]::new([char]$letter, [Enum]::ToObject([ConsoleKey], 0), $false, $false, $false)
    Assert-Launcher ((Get-LauncherKeyName $inputKey) -ceq $letter.ToUpperInvariant()) 'Printable terminal input must work without a virtual-key code.'
  }
  Test-LauncherReleaseMetadata
  $fixtureBin = Join-Path $fixture 'runtime-bin'
  [void][IO.Directory]::CreateDirectory($fixtureBin)
  [IO.File]::WriteAllLines((Join-Path $fixtureBin 'python.cmd'), @('@echo off', 'echo Python was not found 1>&2', 'exit /b 9'))
  [IO.File]::WriteAllLines((Join-Path $fixtureBin 'py.cmd'), @('@echo off', 'echo Python 3.12.4', 'exit /b 0'))
  $previousPath = $env:Path
  try {
    $env:Path = $fixtureBin
    $runtime = Find-SupportedPython
    Assert-Launcher ($runtime.Path -eq (Join-Path $fixtureBin 'py.cmd')) 'Python discovery must continue after a broken executable.'
  } finally { $env:Path = $previousPath }
  if ($script:OnWindows) { Test-LauncherRuntimeBootstrap }

  [void][IO.Directory]::CreateDirectory($ChartRoot)
  Copy-Item -LiteralPath (Join-Path $repoRoot 'apps/chart/package.json') -Destination $ChartRoot
  New-InstalledDependencies
  $lockfile = Join-Path $ChartRoot 'package-lock.json'
  $stamp = Join-Path $ChartRoot 'node_modules\.tradingbot-lock-sha256'
  [IO.File]::WriteAllText($lockfile, '{"lockfileVersion":3}')
  [IO.File]::WriteAllText($stamp, (Get-FileHash -LiteralPath $lockfile).Hash)

  $providerManifest = Join-Path $ChartRoot 'node_modules/undici/package.json'
  Remove-Item -LiteralPath @($ViteCommand, $providerManifest)
  Ensure-NpmDependencies 'Invoke-FakeNpm'
  Assert-Launcher ($script:installCalls.Count -eq 1 -and $script:installCalls[0] -eq 'ci --include=dev --prefer-offline --no-audit --no-fund') 'A missing dependency must trigger a locked install that includes development dependencies.'
  Assert-Launcher ((Test-Path -LiteralPath $ViteCommand -PathType Leaf) -and
    (Test-Path -LiteralPath $providerManifest)) 'The Vite CLI and the missing provider dependency must be repaired.'
  Ensure-NpmDependencies 'Invoke-FakeNpm'
  Assert-Launcher ($script:installCalls.Count -eq 1) 'A complete warm install must not rerun npm.'
  [IO.File]::AppendAllText($lockfile, ' ')
  Ensure-NpmDependencies 'Invoke-FakeNpm'
  Assert-Launcher ($script:installCalls.Count -eq 2) 'A changed lockfile must refresh installed Chart dependencies.'

  $originalLocation = (Get-Location).Path
  $originalPython = $env:TRADINGBOT_PYTHON
  $originalProjectRoot = $env:TRADINGBOT_PROJECT_ROOT
  $nodePath = (Get-Command node -CommandType Application | Select-Object -First 1).Source
  $script:screenActive = $false
  $script:browserUrls = [Collections.Generic.List[string]]::new()
  $script:browserUnavailable = $false
  $ServerProgram = @'
import { basename } from 'node:path';
if (basename(process.cwd()) !== 'chart' || process.env.TRADINGBOT_PYTHON !== 'fixture python.exe') process.exit(15);
console.log('TRADINGBOT_VITE_READY 5188');
'@
  try {
    Assert-Launcher ((Start-DevServer $nodePath 'fixture python.exe') -eq 'Exited' -and (Get-Location).Path -eq $originalLocation) 'Vite must run from the chart directory and preserve the caller location.'
    Assert-Launcher ($script:readyPort -eq '5188') 'The launcher must forward the actual bound port to the dashboard.'
    if ($script:OnWindows) {
      Assert-Launcher ($script:browserUrls.Count -eq 1 -and $script:browserUrls[0] -eq 'http://localhost:5188/') 'The launcher must open the actual ready address in the default browser.'
      Assert-Launcher ((Start-DevServer $nodePath 'fixture python.exe') -eq 'Exited' -and $script:browserUrls.Count -eq 1) 'Restarting on the same address must not open a duplicate browser tab.'
      $script:browserUnavailable = $true
      $ServerProgram = $ServerProgram.Replace('5188', '5189')
      Assert-Launcher ((Start-DevServer $nodePath 'fixture python.exe') -eq 'Exited' -and $script:browserUrls[-1] -eq 'http://localhost:5189/') 'The launcher must attempt the new address and tolerate an unavailable browser.'
    }
    Assert-Launcher ($env:TRADINGBOT_PYTHON -eq 'fixture python.exe' -and $env:TRADINGBOT_PROJECT_ROOT -eq $root) 'The launcher must pass its runtime and checkout context to Vite.'
    Test-LauncherUpdateShortcut $nodePath
    Test-UnavailableProduction
    Test-LauncherOfflineUpdate
    Test-LauncherBackgroundUpdate $nodePath
    Test-LauncherRecurringProductionCheck $nodePath
    Test-LauncherIndependentVersionLookup
    Test-LauncherDevelopmentCheckout
    Test-LauncherDevelopmentReleaseAncestry
    Test-LauncherSourceArchiveUpdate
    Test-LauncherProductionApiTag
    Test-LauncherHealthUpdateShortcut $nodePath
    Test-LauncherHealthPackages
    Test-LauncherHealthWorker
    Test-LauncherSavedReleaseStatus
    Test-LauncherWindowPolicy
  } finally {
    $env:TRADINGBOT_PYTHON = $originalPython
    $env:TRADINGBOT_PROJECT_ROOT = $originalProjectRoot
  }

  Remove-Item -LiteralPath $lockfile
  $failure = $null
  try { Ensure-NpmDependencies 'Invoke-FakeNpm' } catch { $failure = $_ }
  Assert-Launcher ($null -ne $failure -and $failure.Exception.Message -match 'package-lock\.json') 'A missing lockfile must fail explicitly.'
  Assert-Launcher ($script:installCalls.Count -eq 2) 'The launcher must not fall back to npm install.'

  if ($script:OnWindows) {
    $fixtureScripts = Join-Path $fixture 'scripts'
    [void][IO.Directory]::CreateDirectory($fixtureScripts)
    Copy-Item -LiteralPath (Join-Path $repoRoot 'scripts/launcher.bat') -Destination $fixtureScripts
    [IO.File]::WriteAllText((Join-Path $fixtureScripts 'start.ps1'), @'
param([switch]$Console, [switch]$Loopback)
if (-not ($Console -and $Loopback)) { exit 15 }
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'launcher.bat'), "@echo off`r`nexit /b 99`r`n")
exit 13
'@)
    $launchScript = Join-Path $fixtureScripts 'launcher.bat'
    $processInfo = New-LauncherProcessInfo $env:ComSpec ([IO.Path]::GetTempPath()) @()
    $processInfo.Arguments = '/d /s /c ""' + $launchScript + '" -Console -Loopback"'
    $processInfo.EnvironmentVariables['TRADINGBOT_LAUNCH_NO_PAUSE'] = '1'
    $process = [Diagnostics.Process]::Start($processInfo)
    try {
      $stdout = $process.StandardOutput.ReadToEndAsync()
      $stderr = $process.StandardError.ReadToEndAsync()
      if (-not $process.WaitForExit(10000)) { throw 'The batch launcher fixture did not exit.' }
      Assert-Launcher ($process.ExitCode -eq 13) "The batch launcher must resolve its script from another directory and forward its arguments and exit code even when an update replaces it. $($stdout.Result) $($stderr.Result)"
      Assert-Launcher ([IO.File]::ReadAllText($launchScript).Contains('exit /b 99')) 'The batch launcher fixture must replace the running batch file.'
    } finally {
      Stop-LauncherProcess $process
      $process.Dispose()
    }
  }
  if ($script:OnWindows) { & (Join-Path $PSScriptRoot 'test-launcher-processes.ps1') }
  Write-Host 'PASS: terminal layout, production update and state protection, dependencies, actual Vite port, default browser handoff, and Windows batch entry.'
} finally {
  $tempPrefix = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  $absoluteFixture = [IO.Path]::GetFullPath($fixture)
  Assert-Launcher ($absoluteFixture.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase) -and
    (Split-Path -Leaf $absoluteFixture) -cmatch '^tradingbot-launcher-test-[0-9a-f]{32} checkout & \(space\)!$') 'Fixture cleanup is restricted to the test temporary directory.'
  if (Test-Path -LiteralPath $absoluteFixture) { Remove-Item -LiteralPath $absoluteFixture -Recurse -Force }
}
