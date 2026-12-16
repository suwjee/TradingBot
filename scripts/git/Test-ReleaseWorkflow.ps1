[CmdletBinding()]
param(
  [ValidateSet('All', 'RootResolution', 'MainPolicy', 'ProductionClosure', 'RepositoryCoverage', 'Snapshot', 'Publication', 'CandidateCi', 'MenuSafety', 'Documentation')]
  [string] $Case = 'All'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:Passed = 0
$script:Failed = 0
$script:ModulePath = Join-Path $PSScriptRoot 'Release.Workflow.psm1'

function Assert-True {
  param([bool] $Condition, [string] $Message)
  if (-not $Condition) { throw "Assertion failed: $Message" }
}

function Assert-Throws {
  param([scriptblock] $Action, [string] $Message)
  try {
    & $Action
  } catch {
    return
  }
  throw "Assertion failed: expected failure for $Message"
}

function Remove-TestFixturePath {
  param([string] $Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { return }
  $target = [IO.Path]::GetFullPath($Path)
  $temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  $leaf = Split-Path -Leaf $target
  Assert-True ($target.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase) -and $leaf -match '^tradingbot-release-(?:test-[0-9a-f]{32}|remote-[0-9a-f]{32}\.git)$') 'fixture cleanup stays inside the named temporary directory'
  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
}

function New-RootFixture {
  $path = Join-Path ([IO.Path]::GetTempPath()) ("tradingbot-release-test-" + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path (Join-Path $path 'apps\chart') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $path 'engine\bridge') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $path 'scripts\git') | Out-Null
  [IO.File]::WriteAllText((Join-Path $path 'AGENTS.md'), '# fixture')
  [IO.File]::WriteAllText((Join-Path $path 'apps\chart\package.json'), '{}')
  [IO.File]::WriteAllText((Join-Path $path 'engine\bridge\trading_pipeline.py'), '# fixture')
  [IO.File]::WriteAllText((Join-Path $path 'scripts\git\Invoke-TradingBotRelease.ps1'), '# fixture')
  & git -C $path init --quiet
  if ($LASTEXITCODE -ne 0) { throw 'Could not initialize Git fixture.' }
  & git -C $path checkout --quiet -b main 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not initialize fixture main branch.' }
  return $path
}

function Write-FixtureFile {
  param([string] $Root, [string] $RelativePath, [string] $Content = 'fixture')
  $path = Join-Path $Root $RelativePath
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $path) | Out-Null
  [IO.File]::WriteAllText($path, $Content)
}

function New-MainPolicyFixture {
  $fixture = New-RootFixture
  Write-FixtureFile $fixture '.gitignore' "engineering/docs/hidden.md`n"
  Write-FixtureFile $fixture 'apps/chart/tests/unit/chart.test.mjs'
  Write-FixtureFile $fixture 'engine/tests/unit/engine_test.py'
  Write-FixtureFile $fixture 'engine/engine.zip' 'workstation Engine backup'
  Write-FixtureFile $fixture 'engineering/docs/architecture.md'
  Write-FixtureFile $fixture 'engineering/docs/hidden.md'
  Write-FixtureFile $fixture 'engineering/archive/repository-graphify/graph.json' '{}'
  Write-FixtureFile $fixture 'engineering/archive/repository-graphify/graph.html' '<html>historical visualization</html>'
  Write-FixtureFile $fixture 'engineering/archive/repository-graphify/cache/ast/cache.json' '{}'
  Write-FixtureFile $fixture 'graphify-out/cache/stat-index.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/.vite/deps/package.json' '{}'
  Write-FixtureFile $fixture 'engineering/archive/repository-graphify/rebuild/raw-run/.graphify_extract.json' '{}'
  Write-FixtureFile $fixture 'engineering/archive/repository-graphify/rebuild/raw-run/GRAPH_REPORT.md' 'meaningful report'
  Write-FixtureFile $fixture 'apps/chart/state/data/raw/BaseLine/reference.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/state/data/raw/acquired.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/state/cache/runtime.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/state/secret/session.dpapi.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/dist/index.html' '<html></html>'
  Write-FixtureFile $fixture 'engineering/verification/regenerated-artifacts/dist/index.html' '<html></html>'
  Write-FixtureFile $fixture 'engineering/verification/performance/REPORT.md' 'published report'
  Write-FixtureFile $fixture 'engineering/verification/performance/compare.py' '# reproducible comparison'
  Write-FixtureFile $fixture 'engineering/verification/performance/local-runs/inputs.json' '{"workspace":"local"}'
  Write-FixtureFile $fixture 'engineering/verification/performance/local-runs/capture/candidate.stable.json.gz' 'generated comparison output'
  Write-FixtureFile $fixture 'apps/chart/state/data/raw/BaseLine/temp/partial.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/state/data/raw/BaseLine/session.HAR' '{}'
  Write-FixtureFile $fixture 'market.har' '{}'
  Write-FixtureFile $fixture 'apps/chart/server/session.har.gz' 'compressed local capture'
  Write-FixtureFile $fixture 'engineering/verification/market/session.har.zip' 'archived local capture'
  Write-FixtureFile $fixture 'engineering/verification/market/sample.faraz-responses.ndjson' '{}'
  Write-FixtureFile $fixture 'engineering/verification/regenerated-artifacts/node_modules/package/index.js' 'rebuildable dependency'
  Write-FixtureFile $fixture 'node_modules/package/index.js' 'root dependency installation'
  Write-FixtureFile $fixture 'working.tmp' 'disposable temporary file'
  Write-FixtureFile $fixture '.editorconfig' 'root = true'
  Write-FixtureFile $fixture '.env' 'TOKEN=fixture'
  Write-FixtureFile $fixture 'candidate/private.pem' (('-----BEGIN ' + 'PRIVATE KEY-----') + "`nprivate-material")
  Write-FixtureFile $fixture 'candidate/large.txt' (('x' * 1048576) + '-----BEGIN ' + 'PRIVATE KEY-----')
  return $fixture
}

function Commit-Fixture {
  param([string] $Root)
  & git -C $Root add --all
  & git -C $Root -c user.name=Fixture -c user.email=fixture@example.invalid commit --quiet -m fixture
  if ($LASTEXITCODE -ne 0) { throw 'Could not commit Git fixture.' }
  return (& git -C $Root rev-parse HEAD).Trim()
}

function New-FixtureRemote {
  param([string] $Root)
  $remote = Join-Path ([IO.Path]::GetTempPath()) ("tradingbot-release-remote-" + [guid]::NewGuid().ToString('N') + '.git')
  & git init --bare --quiet $remote 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not initialize bare Git remote fixture.' }
  & git -C $Root remote add origin $remote 2>$null | Out-Null
  & git -C $Root push --quiet origin HEAD:refs/heads/main 2>$null | Out-Null
  & git -C $Root push --quiet origin HEAD:refs/heads/production 2>$null | Out-Null
  & git -C $Root fetch --quiet origin 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not populate remote Git fixture.' }
  return $remote
}

function New-ProductionFixture {
  $fixture = New-RootFixture
  Write-FixtureFile $fixture '.gitattributes' "engine/** -text`n*.bat text eol=crlf`n"
  Write-FixtureFile $fixture 'scripts/launcher.bat'
  Write-FixtureFile $fixture 'scripts/start.ps1'
  Write-FixtureFile $fixture 'apps/chart/package-lock.json' '{}'
  Write-FixtureFile $fixture 'apps/chart/vite.config.js' "import './server/api.js';"
  Write-FixtureFile $fixture 'apps/chart/index.html' '<script type="module" src="/src/main.js"></script>'
  Write-FixtureFile $fixture 'apps/chart/review.html' '<link rel="stylesheet" href="/src/review.css"><script type="module" src="/src/review.js"></script>'
  Write-FixtureFile $fixture 'apps/chart/src/main.js' "import {`n  component`n} from './component.js';`nimport './styles.css';`nimport 'lightweight-charts';"
  Write-FixtureFile $fixture 'apps/chart/src/component.js' "import './shared.js'; export const component = true;"
  Write-FixtureFile $fixture 'apps/chart/src/shared.js'
  Write-FixtureFile $fixture 'apps/chart/src/styles.css' "@import './theme.css';"
  Write-FixtureFile $fixture 'apps/chart/src/theme.css'
  Write-FixtureFile $fixture 'apps/chart/src/review.css'
  Write-FixtureFile $fixture 'apps/chart/src/review.js'
  Write-FixtureFile $fixture 'apps/chart/src/unused.js'
  Write-FixtureFile $fixture 'apps/chart/server/api.js' "import '../src/shared.js';"
  Write-FixtureFile $fixture 'apps/chart/server/unused.js'
  Write-FixtureFile $fixture 'engine/bridge/trading_pipeline.py' "from core_utils import helper\n"
  Write-FixtureFile $fixture 'engine/bridge/live_pipeline.py' '# live worker entry point'
  Write-FixtureFile $fixture 'engine/bridge/cooking_conditions.py' '# Cooking conditions entry point'
  Write-FixtureFile $fixture 'engine/bridge/cooking_catalog.json' '{}'
  Write-FixtureFile $fixture 'engine/pipeline/detector.py' "from helper_module import helper\n"
  Write-FixtureFile $fixture 'engine/pipeline/core_utils.py' "def helper(): pass\n"
  Write-FixtureFile $fixture 'engine/pipeline/helper_module.py' "def helper(): pass\n"
  Write-FixtureFile $fixture 'engine/pipeline/unused.py'
  Write-FixtureFile $fixture 'engine/__init__.py' '# package marker'
  Write-FixtureFile $fixture 'engine/bridge/__init__.py' '# bridge package marker'
  Write-FixtureFile $fixture 'apps/chart/server/raw-integrity.js' 'export const helper = true;'
  Write-FixtureFile $fixture 'apps/chart/scripts/dev-server.mjs' '// development server entry point'
  Write-FixtureFile $fixture 'apps/chart/src/nested/runtime.test.js' '// colocated unit test'
  Write-FixtureFile $fixture 'engine/pipeline/nested/tests/support.py' '# colocated test support'
  Write-FixtureFile $fixture 'engine/pipeline/docs/design.md' '# development documentation'
  $sha = Commit-Fixture $fixture
  return [pscustomobject]@{ Root = $fixture; Sha = $sha }
}

function Invoke-RootResolutionTests {
  Import-Module $script:ModulePath -Force
  $fixture = New-RootFixture
  try {
    $scriptPath = Join-Path $fixture 'scripts\git\Invoke-TradingBotRelease.ps1'
    $resolved = Resolve-TradingBotProjectRoot -ScriptPath $scriptPath
    Assert-True ($resolved -eq [IO.Path]::GetFullPath($fixture)) 'valid fixture root resolves from script location'

    Remove-Item -LiteralPath (Join-Path $fixture 'AGENTS.md') -Force
    Assert-True ((Resolve-TradingBotProjectRoot -ScriptPath $scriptPath) -eq $resolved) 'AGENTS.md is optional in a valid checkout'
    Remove-Item -LiteralPath (Join-Path $fixture 'apps/chart') -Recurse -Force
    Assert-Throws { Resolve-TradingBotProjectRoot -ScriptPath $scriptPath } 'missing runtime project marker'

    Assert-Throws { Resolve-TradingBotProjectRoot -ScriptPath (Join-Path $fixture 'scripts\git\missing.ps1') } 'missing release script is rejected'
  } finally {
    Remove-TestFixturePath $fixture
  }
}

function Invoke-MainPolicyTests {
  Import-Module $script:ModulePath -Force
  $fixture = New-MainPolicyFixture
  $deletionFixture = $null
  $trackedFixture = $null
  try {
    $report = Get-MainPolicyReport -Root $fixture -IndexPath ''
    Assert-True (@($report.Drift | Where-Object { $_ -match 'engineering/docs/hidden.md' }).Count -eq 1) 'ignored meaningful engineering file is reported as policy drift'
    foreach ($path in @(
      'apps/chart/tests/unit/chart.test.mjs',
      'engine/tests/unit/engine_test.py',
      'engineering/docs/architecture.md',
      'engineering/archive/repository-graphify/graph.json',
      'engineering/archive/repository-graphify/graph.html',
      'engineering/archive/repository-graphify/rebuild/raw-run/GRAPH_REPORT.md',
      'engineering/verification/performance/REPORT.md',
      'engineering/verification/performance/compare.py',
      'apps/chart/state/data/raw/BaseLine/reference.json',
      '.editorconfig'
    )) {
      Assert-True ($report.Eligible -contains $path) "main policy keeps $path eligible"
    }
    foreach ($path in @(
      'engineering/archive/repository-graphify/cache/ast/cache.json',
      'graphify-out/cache/stat-index.json',
      'apps/chart/.vite/deps/package.json',
      'engineering/archive/repository-graphify/rebuild/raw-run/.graphify_extract.json',
      'apps/chart/state/data/raw/acquired.json',
      'apps/chart/state/cache/runtime.json',
      'apps/chart/state/secret/session.dpapi.json',
      'engine/engine.zip',
      'apps/chart/dist/index.html'
      'engineering/verification/regenerated-artifacts/dist/index.html'
      'engineering/verification/performance/local-runs/inputs.json'
      'engineering/verification/performance/local-runs/capture/candidate.stable.json.gz'
      'apps/chart/state/data/raw/BaseLine/temp/partial.json'
      'apps/chart/state/data/raw/BaseLine/session.HAR'
      'market.har'
      'apps/chart/server/session.har.gz'
      'engineering/verification/market/session.har.zip'
      'engineering/verification/market/sample.faraz-responses.ndjson'
      'engineering/verification/regenerated-artifacts/node_modules/package/index.js'
      'node_modules/package/index.js'
      'working.tmp'
      '.env'
    )) {
      Assert-True ($report.Excluded -contains $path) "main policy excludes $path"
    }
    $secret = Test-SensitiveCandidate -Root $fixture -Paths @('candidate/private.pem') -Commitish ''
    Assert-True ($secret.Errors.Count -eq 1) 'private-key marker is rejected'
    Assert-True ($secret.Errors[0] -notmatch 'private-material') 'secret value is redacted'
    $largeSecret = Test-SensitiveCandidate -Root $fixture -Paths @('candidate/large.txt') -Commitish ''
    Assert-True ($largeSecret.Errors.Count -eq 1) 'large eligible file is scanned for secret markers'
    $rootSecret = Test-SensitiveCandidate -Root $fixture -Paths @('root.pem', '.env') -Commitish ''
    Assert-True ($rootSecret.Errors.Count -eq 2) 'sensitive root-level filenames are rejected'

    $deletionFixture = New-RootFixture
    Write-FixtureFile $deletionFixture 'engineering/docs/retired.md' 'retired document'
    $null = Commit-Fixture $deletionFixture
    & git -C $deletionFixture rm --quiet -- engineering/docs/retired.md
    $deletionReport = Get-MainPolicyReport -Root $deletionFixture
    Assert-True ($deletionReport.Eligible -contains 'engineering/docs/retired.md') 'staged deletion remains policy eligible'
    $indexBefore = (& git -C $deletionFixture write-tree).Trim()
    $candidate = New-MainReleaseSource -Root $deletionFixture -CommitMessage 'fixture deletion' -DryRun
    Assert-True ($candidate.Changed) 'staged deletion enters dry-run main candidate'
    Assert-True (-not ((Get-GitTreePaths -Root $deletionFixture -Commitish $candidate.MainSha) -contains 'engineering/docs/retired.md')) 'candidate main tree removes staged deletion'
    Assert-True ((& git -C $deletionFixture write-tree).Trim() -eq $indexBefore) 'staged deletion remains untouched in active index'

    $trackedFixture = New-RootFixture
    Write-FixtureFile $trackedFixture 'engineering/verification/generated/dist/index.html' 'rebuildable output'
    $null = Commit-Fixture $trackedFixture
    $trackedReport = Get-MainPolicyReport -Root $trackedFixture
    Assert-True (@($trackedReport.Errors | Where-Object { $_ -match 'Excluded artifact is tracked: engineering/verification/generated/dist/index.html' }).Count -eq 1) 'already tracked build output blocks publication'
    & git -C $trackedFixture rm --cached --quiet -- engineering/verification/generated/dist/index.html
    Assert-True ($LASTEXITCODE -eq 0) 'tracked build output can be removed from Git without deleting the local file'
    $cleanedReport = Get-MainPolicyReport -Root $trackedFixture
    Assert-True ($cleanedReport.Errors.Count -eq 0) 'staged artifact removal clears main policy drift'
    $cleanedCandidate = New-MainReleaseSource -Root $trackedFixture -CommitMessage 'remove generated output' -DryRun
    Assert-True (-not ((Get-GitTreePaths -Root $trackedFixture -Commitish $cleanedCandidate.MainSha) -contains 'engineering/verification/generated/dist/index.html')) 'release candidate removes formerly tracked build output'

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $badArchivePath = Join-Path $fixture 'engineering/archive/embedded-cache.zip'
    $badArchive = [IO.Compression.ZipFile]::Open($badArchivePath, [IO.Compression.ZipArchiveMode]::Create)
    try { $null = $badArchive.CreateEntry('snapshot/cache/rebuildable.json') }
    finally { $badArchive.Dispose() }
    $archiveReport = Get-MainPolicyReport -Root $fixture
    Assert-True (@($archiveReport.Errors | Where-Object { $_ -match 'Archive contains excluded artifact: engineering/archive/embedded-cache.zip' }).Count -eq 1) 'cache inside an eligible ZIP blocks publication'
  } finally {
    Remove-TestFixturePath $fixture
    Remove-TestFixturePath $deletionFixture
    Remove-TestFixturePath $trackedFixture
  }
}

function Invoke-ProductionClosureTests {
  Import-Module $script:ModulePath -Force
  $fixture = New-ProductionFixture
  try {
    $policy = @{
      Production = @{
        MandatoryPaths = @(
          'scripts/launcher.bat', 'scripts/start.ps1', 'apps/chart/package.json', 'apps/chart/package-lock.json',
          'apps/chart/vite.config.js', 'apps/chart/index.html', 'apps/chart/review.html', 'engine/bridge/trading_pipeline.py', 'engine/pipeline/detector.py'
        )
        RuntimeRoots = @('apps/chart/src/', 'apps/chart/server/', 'engine/bridge/', 'engine/pipeline/')
        ExcludedPathPatterns = @('apps/chart/state/**', 'apps/chart/tests/**', 'engine/tests/**', 'scripts/git/**')
      }
      Sensitive = @{ PathPatterns = @(); ContentPatterns = @(); MaximumScanBytes = 1048576 }
    }
    $fileSet = Get-ProductionFileSet -Root $fixture.Root -MainSha $fixture.Sha -Policy $policy
    foreach ($path in @('apps/chart/src/main.js', 'apps/chart/src/component.js', 'apps/chart/src/shared.js', 'apps/chart/src/styles.css', 'apps/chart/src/theme.css', 'apps/chart/src/review.css', 'apps/chart/src/review.js', 'apps/chart/server/api.js', 'engine/pipeline/core_utils.py', 'engine/pipeline/helper_module.py')) {
      Assert-True ($fileSet.Paths -contains $path) "closure includes $path"
    }
    foreach ($path in @('apps/chart/src/unused.js', 'apps/chart/server/unused.js', 'engine/pipeline/unused.py')) {
      Assert-True ($fileSet.Paths -contains $path) "runtime inventory includes unreferenced $path"
      Assert-True (-not ($fileSet.Drift -contains $path)) "runtime inventory has no omitted runtime path: $path"
    }
    Assert-True ($fileSet.Errors.Count -eq 0) 'fixture closure has no unresolved imports'
    Assert-True ((Test-ProductionFileSet -FileSet $fileSet -Policy $policy).Errors.Count -eq 0) 'fixture file set passes integrity checks'
    $currentPolicy = Import-PowerShellDataFile (Join-Path $PSScriptRoot 'production-policy.psd1')
    $currentSet = Get-ProductionFileSet -Root $fixture.Root -MainSha $fixture.Sha -Policy $currentPolicy
    foreach ($path in @('.gitattributes', 'engine/bridge/__init__.py', 'engine/bridge/live_pipeline.py', 'apps/chart/server/raw-integrity.js',
        'engine/bridge/cooking_conditions.py', 'engine/bridge/cooking_catalog.json', 'scripts/launcher.bat', 'scripts/start.ps1')) {
      Assert-True ($currentSet.Paths -contains $path) "maintained policy includes runtime-owned package markers and helpers: $path"
    }
    Assert-True ($currentSet.Errors.Count -eq 0) 'maintained policy fixture has no missing runtime dependencies'
    Assert-True ((Test-ProductionFileSet -FileSet $currentSet -Policy $currentPolicy).Errors.Count -eq 0) 'maintained runtime inventory passes category exclusions'
    foreach ($path in @('apps/chart/src/nested/runtime.test.js', 'engine/pipeline/nested/tests/support.py', 'engine/pipeline/docs/design.md')) {
      Assert-True ($currentSet.Paths -notcontains $path) "nested non-runtime file stays in main: $path"
    }

    $newRuntime = [ordered]@{
      'apps/chart/src/features/new-runtime.js' = "import '../styles/feature.css'; export const current = true;"
      'apps/chart/src/styles/feature.css' = 'body { color: inherit; }'
      'apps/chart/server/new-service.js' = 'export const service = true;'
      'engine/new_entry.py' = 'from pipeline.new_rules import enabled'
      'engine/pipeline/new_rules.py' = 'enabled = True'
    }
    $newEngineering = @('apps/chart/tests/unit/new-runtime.test.mjs',
      'engine/tests/unit/test_new_entry.py', 'engine/algorithms/New_Algorithm_Reference.md')
    $localPreview = @('launcher.bat', 'scripts/start-preview.ps1')
    foreach ($path in $newRuntime.Keys) { Write-FixtureFile $fixture.Root $path $newRuntime[$path] }
    foreach ($path in $newEngineering) { Write-FixtureFile $fixture.Root $path '# Engineering fixture' }
    foreach ($path in $localPreview) { Write-FixtureFile $fixture.Root $path '# Local launcher fixture' }
    $fixturePolicy = Join-Path $fixture.Root 'scripts/git/production-policy.psd1'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'production-policy.psd1') -Destination $fixturePolicy
    $draft = New-MainReleaseSource -Root $fixture.Root -CommitMessage 'new runtime files' -DryRun
    $draftPaths = Get-GitTreePaths -Root $fixture.Root -Commitish $draft.MainSha
    $draftRuntime = Get-ProductionFileSet -Root $fixture.Root -MainSha $draft.MainSha -Policy $currentPolicy
    foreach ($path in $newRuntime.Keys) {
      Assert-True ($draftPaths -contains $path -and $draftRuntime.Paths -contains $path) "new runtime path enters main and production: $path"
    }
    foreach ($path in $newEngineering) {
      Assert-True ($draftPaths -contains $path -and $draftRuntime.Paths -notcontains $path) "new test or reference enters main: $path"
    }
    foreach ($path in $localPreview) {
      Assert-True ($draftPaths -notcontains $path) "local launcher preview stays outside main: $path"
    }
    Assert-True ($draftRuntime.Errors.Count -eq 0) 'new runtime paths keep the production closure valid'

    $legacyFixture = Commit-Fixture $fixture.Root
    $legacyPaths = Get-GitTreePaths -Root $fixture.Root -Commitish $legacyFixture
    $legacyRuntime = Get-ProductionFileSet -Root $fixture.Root -MainSha $legacyFixture -Policy $currentPolicy
    foreach ($path in $localPreview) {
      Assert-True ($legacyPaths -contains $path -and $legacyRuntime.Paths -notcontains $path) "production excludes a tracked local launcher preview: $path"
    }

    & git -C $fixture.Root rm --quiet -- engine/bridge/live_pipeline.py engine/bridge/cooking_catalog.json
    $withoutWorker = Commit-Fixture $fixture.Root
    $invalid = Get-ProductionFileSet -Root $fixture.Root -MainSha $withoutWorker -Policy $currentPolicy
    Assert-True ($invalid.Errors -contains 'Required production seed is missing: engine/bridge/live_pipeline.py') 'a missing Vite-spawned Engine worker blocks production'
    Assert-True ($invalid.Errors -contains 'Required production seed is missing: engine/bridge/cooking_catalog.json') 'a missing Cooking field catalog blocks production'
  } finally {
    Remove-TestFixturePath $fixture.Root
  }
}

function Invoke-RepositoryCoverageTests {
  Import-Module $script:ModulePath -Force
  $root = Resolve-TradingBotProjectRoot -ScriptPath (Join-Path $PSScriptRoot 'Invoke-TradingBotRelease.ps1')
  $policy = Import-ReleasePolicy -Root $root
  $draft = New-MainReleaseSource -Root $root -CommitMessage 'Verify repository coverage' -DryRun
  $runtime = Get-ProductionFileSet -Root $root -MainSha $draft.MainSha -Policy $policy
  Assert-True (($runtime.Errors.Count + $runtime.Drift.Count) -eq 0) (($runtime.Errors + $runtime.Drift) -join "`n")
  $validation = Test-ProductionFileSet -FileSet $runtime -Policy $policy
  Assert-True ($validation.Errors.Count -eq 0) ($validation.Errors -join "`n")
  $mainPaths = Get-GitTreePaths -Root $root -Commitish $draft.MainSha
  foreach ($path in @('scripts/start.ps1','scripts/launcher.bat')) {
    Assert-True ($mainPaths -contains $path -and $runtime.Paths -contains $path) "supported launcher entry point enters main and production: $path"
  }
  foreach ($path in @('.github/README.md', 'scripts/git/production-policy.psd1', 'scripts/git/Test-ReleaseWorkflow.ps1',
      'scripts/git/README.md', '.gitignore', 'scripts/verification/test-launcher.ps1')) {
    Assert-True ($mainPaths -contains $path -and $runtime.Paths -notcontains $path) "launcher documentation, policy or verification enters main only: $path"
  }
  foreach ($path in @('launcher.bat', 'scripts/start-preview.ps1', 'apps/chart/state/secret/session.json', 'apps/chart/state/qa/secret/session.json', 'apps/chart/state/qa/data/raw/example.csv', 'apps/chart/state/data/raw/BaseLine/probe.HAR', 'apps/chart/state/data/raw/BaseLine/temp/partial.json', 'apps/chart/server/run.faraz-responses.ndjson', 'engine/engine.zip')) {
    $ignore = Invoke-ReleaseGit -Root $root -Arguments @('check-ignore', '-q', '--no-index', '--', $path)
    Assert-True ($ignore.ExitCode -eq 0) "the working tree ignores local material: $path"
  }
  $reference = Invoke-ReleaseGit -Root $root -Arguments @('check-ignore', '-q', '--no-index', '--', 'apps/chart/state/data/raw/BaseLine/reference.json')
  Assert-True ($reference.ExitCode -eq 1) 'the working tree keeps curated BaseLine data eligible'
}

function Invoke-SnapshotTests {
  Import-Module $script:ModulePath -Force
  $fixture = New-ProductionFixture
  $remote = $null
  $linkedWorktree = $null
  $snapshot = $null
  $normalSnapshot = $null
  $divergentSnapshot = $null
  try {
    $remote = New-FixtureRemote -Root $fixture.Root
    & git -C $fixture.Root -c user.name=Fixture -c user.email=fixture@example.invalid tag -a fixture-remote-only $fixture.Sha -m remote-only
    & git -C $fixture.Root push --quiet origin refs/tags/fixture-remote-only
    & git -C $fixture.Root tag -d fixture-remote-only | Out-Null
    Write-FixtureFile $fixture.Root 'engineering/docs/intentional-dirty.md' 'valid user-owned dirty work'
    Write-FixtureFile $fixture.Root 'scripts/start.ps1' 'changed source main'
    & git -C $fixture.Root config core.autocrlf true
    Assert-True ($LASTEXITCODE -eq 0) 'configure CRLF checkout for the release checksum fixture'
    Write-FixtureFile $fixture.Root 'apps/chart/package.json' "{}`n"
    Write-FixtureFile $fixture.Root 'scripts/launcher.bat' "@echo off`n"
    $sourceSha = Commit-Fixture $fixture.Root
    $tag = 'snapshot-fixture-tag'
    $preflight = Test-ReleasePreflight -Root $fixture.Root -Tag $tag
    Assert-True ($preflight.Errors.Count -eq 0) ("preflight permits dirty active main and missing local production: " + ($preflight.Errors -join '; '))
    & git -C $fixture.Root show-ref --verify --quiet refs/heads/production
    $localProductionExists = ($LASTEXITCODE -eq 0)
    Assert-True (-not $localProductionExists) 'fixture has no local production branch'

    $policy = @{
      Production = @{
        GeneratedMetadataPath = 'readme.md'
    MandatoryPaths = @('.gitattributes', 'scripts/launcher.bat', 'scripts/start.ps1', 'apps/chart/package.json', 'apps/chart/package-lock.json', 'apps/chart/vite.config.js', 'apps/chart/index.html', 'apps/chart/review.html', 'engine/bridge/trading_pipeline.py', 'engine/pipeline/detector.py')
        RuntimeRoots = @('apps/chart/src/', 'apps/chart/server/', 'engine/bridge/', 'engine/pipeline/')
        ExcludedPathPatterns = @('apps/chart/state/**', 'apps/chart/tests/**', 'engine/tests/**', 'engineering/**', 'scripts/git/**')
      }
      Sensitive = @{ PathPatterns = @(); ContentPatterns = @(); MaximumScanBytes = 1048576 }
    }
    Write-FixtureFile $fixture.Root 'apps/chart/state/cache/local.json' '{}'
    $sourceSha = Commit-Fixture $fixture.Root
    $fileSet = Get-ProductionFileSet -Root $fixture.Root -MainSha $sourceSha -Policy $policy
    Assert-True (-not ($fileSet.Paths -contains 'apps/chart/state/cache/local.json')) 'closure excludes fixture local state'
    $activeIndexBefore = (& git -C $fixture.Root write-tree).Trim()
    $refsBefore = @(& git -C $fixture.Root show-ref)
    $remoteBefore = @(& git -C $fixture.Root ls-remote origin)
    $snapshot = New-ProductionSnapshot -Root $fixture.Root -SourceMainSha $sourceSha -ProductionBaseSha $preflight.ProductionBaseSha -FileSet $fileSet -CommitMessage 'fixture release' -ReleaseTag 'v1.2.3' -DryRun
    Assert-True $snapshot.ProductionChanged 'dry run creates a candidate production commit when source differs'
    $releaseMetadata = Get-GitBlobText -Root $fixture.Root -Commitish $snapshot.ProductionSha -RelativePath 'readme.md'
    $json = [regex]::Match($releaseMetadata, '(?ms)^```json\r?\n(.*?)^```\r?$').Groups[1].Value | ConvertFrom-Json
    Assert-True ($releaseMetadata -match '(?m)^Release-Tag: v1\.2\.3\r?$' -and $json.schemaVersion -eq 1 -and
      $json.releaseTag -eq 'v1.2.3' -and $json.branch -eq 'production' -and
      $json.sha256.'engine/bridge/trading_pipeline.py' -match '^[a-f0-9]{64}$') 'production metadata exposes a stable JSON schema, release tag and Engine SHA-256'
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
      foreach ($expected in @(@('apps/chart/package.json', "{}`n"), @('scripts/launcher.bat', "@echo off`r`n"))) {
        $digest = [BitConverter]::ToString($sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($expected[1]))).Replace('-', '').ToLowerInvariant()
        $actual = $json.sha256.PSObject.Properties[$expected[0]].Value
        Assert-True ($actual -ceq $digest) "checksum uses archive line endings for $($expected[0])"
      }
    } finally { $sha256.Dispose() }
    Assert-True (-not (@(Get-GitTreePaths -Root $fixture.Root -Commitish $sourceSha) -ccontains 'readme.md')) 'generated release metadata is absent from main'
    $snapshotStatePaths = @(Get-GitTreePaths -Root $fixture.Root -Commitish $snapshot.ProductionSha | Where-Object { $_ -like 'apps/chart/state/**' })
    Assert-True ($snapshotStatePaths.Count -eq 0) ("snapshot excludes local state: " + ($snapshotStatePaths -join ', '))
    $validation = Test-ProductionSnapshot -Snapshot $snapshot
    Assert-True ($validation.Errors.Count -eq 0) 'candidate snapshot passes structural validation'
    $candidateChecks = @(Test-ReleaseCandidateSnapshot -Root $fixture.Root -MainSha $sourceSha -ProductionSha $snapshot.ProductionSha -Policy $policy)
    Assert-True (@($candidateChecks | Where-Object { $_.Status -eq 'PASS' }).Count -eq 4) 'remote candidate validator verifies blobs, checksums and structure'
    Assert-Throws { Test-ReleaseCandidateSnapshot -Root $fixture.Root -MainSha $fixture.Sha -ProductionSha $snapshot.ProductionSha -Policy $policy } 'a different source commit is rejected'
    Assert-True ($null -ne (Get-Command Assert-ReleaseValidationComplete -ErrorAction SilentlyContinue)) 'publication validation gate is exported'
    Assert-Throws { Assert-ReleaseValidationComplete -Validation $validation } 'structural-only validation cannot authorize publication'
    $incompleteValidation = [pscustomobject]@{ Errors=@(); Checks=@([pscustomobject]@{ Name='node-check'; Status='NOT_TESTED_DEPENDENCY_UNAVAILABLE' }) }
    Assert-Throws { Assert-ReleaseValidationComplete -Validation $incompleteValidation } 'missing required runtime validator cannot authorize publication'
    Remove-TemporaryReleaseContext -Context $snapshot.Context
    Assert-True (-not (Test-Path -LiteralPath $snapshot.Context.WorktreePath)) 'dry-run worktree is cleaned'
    & git -C $fixture.Root show-ref --verify --quiet refs/tags/fixture-remote-only
    Assert-True ($LASTEXITCODE -ne 0) 'dry-run does not import remote-only tags'
    Assert-True ((& git -C $fixture.Root write-tree).Trim() -eq $activeIndexBefore) 'dry-run preserves the active index'
    Assert-True ((@(& git -C $fixture.Root show-ref) -join "`n") -eq ($refsBefore -join "`n")) 'dry-run preserves permanent refs and tags'
    Assert-True ((@(& git -C $fixture.Root ls-remote origin) -join "`n") -eq ($remoteBefore -join "`n")) 'dry-run leaves the remote unchanged'

    Write-FixtureFile $fixture.Root 'README.md' '# Old project README'
    $caseCollisionMain = Commit-Fixture $fixture.Root
    $prCheck = Test-ProductionPullRequestTree $fixture.Root $caseCollisionMain $snapshot.ProductionSha
    Assert-True ($prCheck.Status -eq 'FAIL' -and $prCheck.Detail -match 'PATH004.*README\.md.*readme\.md') 'GitHub merge candidate detects the cross-branch case collision before publication'

    $normalSnapshot = New-ProductionSnapshot -Root $fixture.Root -SourceMainSha $sourceSha -ProductionBaseSha $preflight.ProductionBaseSha -FileSet $fileSet -CommitMessage 'fixture release' -DryRun:$false
    & git -C $fixture.Root show-ref --verify --quiet refs/heads/production
    Assert-True ($LASTEXITCODE -ne 0) 'normal preparation keeps local production absent until validation completes'
    Assert-True ((Test-ProductionSnapshot -Snapshot $normalSnapshot).Errors.Count -eq 0) 'normal candidate passes validation before production promotion'
    $promotion = Finalize-ProductionBranch -Root $fixture.Root -Snapshot $normalSnapshot
    Assert-True ((& git -C $fixture.Root rev-parse refs/heads/production).Trim() -eq $normalSnapshot.ProductionSha) 'validated candidate advances local production with guarded ref update'
    Assert-True ($promotion.Upstream -eq 'origin/production') 'promoted production branch tracks origin/production'
    Remove-TemporaryReleaseContext -Context $normalSnapshot.Context

    $linkedWorktree = Join-Path ([IO.Path]::GetTempPath()) ("tradingbot-release-checkedout-" + [guid]::NewGuid().ToString('N'))
    & git -C $fixture.Root worktree add --quiet $linkedWorktree production
    Assert-True ($LASTEXITCODE -eq 0) 'fixture can check out production in a linked worktree'
    $checkedOutPreflight = Test-ReleasePreflight -Root $fixture.Root -Tag 'snapshot-checkedout'
    Assert-True (@($checkedOutPreflight.Errors | Where-Object { $_ -match 'checked out in another worktree' }).Count -gt 0) 'preflight rejects a checked-out production branch'
    & git -C $fixture.Root worktree remove --force $linkedWorktree
    Assert-True ($LASTEXITCODE -eq 0) 'linked production fixture worktree is removed'
    $linkedWorktree = $null

    $divergent = (& git -C $fixture.Root -c user.name=Fixture -c user.email=fixture@example.invalid commit-tree "${sourceSha}^{tree}" -m divergent).Trim()
    & git -C $fixture.Root update-ref refs/heads/production $divergent
    $divergentPreflight = Test-ReleasePreflight -Root $fixture.Root -Tag 'snapshot-divergent'
    Assert-True ($divergentPreflight.Errors.Count -eq 0) 'preflight accepts preservation of divergent local production history'
    Assert-True (@($divergentPreflight.Warnings | Where-Object { $_ -match 'history will be preserved' }).Count -eq 1) 'preflight reports local production history integration'
    $divergentSnapshot = New-ProductionSnapshot -Root $fixture.Root -SourceMainSha $sourceSha -ProductionBaseSha $preflight.ProductionBaseSha -FileSet $fileSet -CommitMessage 'fixture integrated production' -DryRun
    & git -C $fixture.Root merge-base --is-ancestor $divergent $divergentSnapshot.ProductionSha
    Assert-True ($LASTEXITCODE -eq 0) 'integrated snapshot retains the local production commit'
    & git -C $fixture.Root merge-base --is-ancestor $preflight.ProductionBaseSha $divergentSnapshot.ProductionSha
    Assert-True ($LASTEXITCODE -eq 0) 'integrated snapshot retains the remote production commit'
    Assert-True ((Test-ProductionSnapshot -Snapshot $divergentSnapshot).Errors.Count -eq 0) 'integrated snapshot keeps the exact runtime tree'
    $integratedPromotion = Finalize-ProductionBranch -Root $fixture.Root -Snapshot $divergentSnapshot
    Assert-True ($integratedPromotion.PreviousSha -eq $divergent) 'integrated promotion advances the expected local production ref'
    Remove-TemporaryReleaseContext -Context $divergentSnapshot.Context
  } finally {
    if ($snapshot -and -not $snapshot.Context.Cleaned) { Remove-TemporaryReleaseContext -Context $snapshot.Context }
    if ($normalSnapshot -and -not $normalSnapshot.Context.Cleaned) { Remove-TemporaryReleaseContext -Context $normalSnapshot.Context }
    if ($divergentSnapshot -and -not $divergentSnapshot.Context.Cleaned) { Remove-TemporaryReleaseContext -Context $divergentSnapshot.Context }
    if ($linkedWorktree -and (Test-Path -LiteralPath $linkedWorktree)) { & git -C $fixture.Root worktree remove --force $linkedWorktree 2>$null | Out-Null }
    if ($fixture) { Remove-TestFixturePath $fixture.Root }
    Remove-TestFixturePath $remote
  }
}

function New-PublicationFixture {
  $fixture = New-ProductionFixture
  $remote = New-FixtureRemote -Root $fixture.Root
  $base = (& git -C $fixture.Root rev-parse refs/remotes/origin/production).Trim()
  Write-FixtureFile $fixture.Root 'scripts/start.ps1' ('release source ' + [guid]::NewGuid().ToString('N'))
  $main = Commit-Fixture $fixture.Root
  & git -C $fixture.Root branch production $base
  if ($LASTEXITCODE -ne 0) { throw 'Could not create local production fixture branch.' }
  return [pscustomobject]@{ Root = $fixture.Root; Remote = $remote; MainSha = $main; ProductionSha = $base }
}

function Invoke-PublicationTests {
  Import-Module $script:ModulePath -Force
  $fixtures = @()
  try {
    $fixture = New-PublicationFixture
    $fixtures += $fixture
    $inputs = Read-ReleaseInputs -CommitMessage 'fixture release' -ReleaseTag 'fixture-release'
    Assert-True ($inputs.CommitMessage -eq 'fixture release' -and $inputs.ReleaseTag -eq 'fixture-release') 'provided release inputs are accepted unchanged'
    Assert-True ($inputs.ReleaseTitle -eq 'fixture-release') 'omitting the release title preserves the tag as the title'
    $namedInputs = Read-ReleaseInputs -CommitMessage 'fixture commit' -ReleaseTag 'fixture-release' -ReleaseTitle '  Fixture release title  '
    Assert-True ($namedInputs.ReleaseTitle -eq 'Fixture release title') 'a custom release title is independent of the commit message and tag'
    $notes = "## Live update`n`n- Use the verified candle delta.`n- UTF-8 $([char]0x2192) verified."
    Write-FixtureFile $fixture.Root 'release notes.md' ($notes + "`n")
    Push-Location -LiteralPath $fixture.Root
    try {
      $withNotes = Read-ReleaseInputs -CommitMessage 'fixture commit' -ReleaseTag 'fixture-release' -ReleaseNotesFile 'release notes.md'
      Assert-True ($withNotes.ReleaseNotes -ceq $notes) 'relative UTF-8 notes retain their multiline Markdown'
      Assert-Throws { Read-ReleaseInputs -CommitMessage 'fixture commit' -ReleaseTag 'fixture-release' -ReleaseNotesFile 'missing.md' } 'missing notes stop validation'
      Write-FixtureFile $fixture.Root 'empty notes.md' ' '
      Assert-Throws { Read-ReleaseInputs -CommitMessage 'fixture commit' -ReleaseTag 'fixture-release' -ReleaseNotesFile 'empty notes.md' } 'empty notes stop validation'
    } finally { Pop-Location }
    Assert-Throws { Read-ReleaseInputs -CommitMessage '' -ReleaseTag 'fixture-release' -NonInteractive } 'empty noninteractive commit message'
    Assert-Throws { New-ReleaseTag -Root $fixture.Root -Tag 'bad tag' -ProductionSha $fixture.ProductionSha -MainSha $fixture.MainSha } 'invalid tag syntax'
    $tag = New-ReleaseTag -Root $fixture.Root -Tag 'fixture-release' -ProductionSha $fixture.ProductionSha -MainSha $fixture.MainSha
    $tagText = & git -C $fixture.Root cat-file -p refs/tags/fixture-release
    Assert-True ((($tagText -join "`n") -match [regex]::Escape("TradingBot-Main-Source: $($fixture.MainSha)"))) 'annotated tag records source main SHA'
    Assert-True ((& git -C $fixture.Root rev-parse 'fixture-release^{}').Trim() -eq $fixture.ProductionSha) 'annotated tag points to exact production commit'
    Assert-Throws { New-ReleaseTag -Root $fixture.Root -Tag 'fixture-release' -ProductionSha $fixture.ProductionSha -MainSha $fixture.MainSha } 'existing tag is never overwritten'
    $prepared = [pscustomobject]@{ MainSha=$fixture.MainSha; ProductionSha=$fixture.ProductionSha; Tag='fixture-release'; TagObjectSha=$tag.TagObjectSha; RemoteMainSha=$fixture.ProductionSha; RemoteProductionSha=$fixture.ProductionSha; RemoteTagSha=$null }
    $published = Publish-ReleaseRefs -Root $fixture.Root -PreparedRelease $prepared
    Assert-True ($published.Status -eq 'ATOMIC_PASS') 'atomic publication succeeds to fixture remote'
    Assert-True ($published.RemoteMain -eq $fixture.MainSha -and $published.RemoteProduction -eq $fixture.ProductionSha -and $published.RemoteTag -eq $tag.TagObjectSha) 'atomic publication verifies all refs'

    $github = [pscustomobject]@{ Views=0; TempPath=$null; Body=$null; CreateArgs=$null }
    $releaseUrl = 'https://github.com/example/TradingBot/releases/tag/fixture-release'
    $release = [pscustomobject]@{ Tag=$prepared.Tag; MainSha=$prepared.MainSha; ProductionSha=$prepared.ProductionSha; ProductionChanged=$true }
    $adapter = {
      param($root, $ghArguments)
      if ($ghArguments[1] -eq 'view') {
        $github.Views++
        if ($github.Views -eq 1) { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='release not found' } }
        $json = @{ tagName=$release.Tag; name='Fixture title'; isDraft=$false; isPrerelease=$false; url=$releaseUrl } | ConvertTo-Json -Compress
        return [pscustomobject]@{ ExitCode=0; StdOut=$json; StdErr='' }
      }
      $github.CreateArgs = $ghArguments
      $github.TempPath = $ghArguments[-1]
      $github.Body = [IO.File]::ReadAllText($github.TempPath)
      return [pscustomobject]@{ ExitCode=0; StdOut="`r`n"; StdErr='' }
    }.GetNewClosure()
    $created = New-GitHubRelease -Root $fixture.Root -PreparedRelease $release -Title 'Fixture title' -ReleaseNotes $withNotes.ReleaseNotes -CommandAdapter $adapter
    Assert-True ($created.Url -eq $releaseUrl -and $github.Views -eq 2) 'actual GitHub metadata provides the release URL when the create output is blank'
    Assert-True (($github.CreateArgs -contains '--notes-file') -and $github.Body.StartsWith($notes + "`n`n") -and $github.Body.Contains("TradingBot-Main-Source: $($fixture.MainSha)")) 'GitHub receives the Markdown and source provenance from the same notes file'
    Assert-True (-not (Test-Path -LiteralPath $github.TempPath)) 'temporary publication notes are removed after GitHub returns'

    $fallbackFixture = New-PublicationFixture
    $fixtures += $fallbackFixture
    $fallbackTag = New-ReleaseTag -Root $fallbackFixture.Root -Tag 'fixture-fallback' -ProductionSha $fallbackFixture.ProductionSha -MainSha $fallbackFixture.MainSha
    $fallbackPrepared = [pscustomobject]@{ MainSha=$fallbackFixture.MainSha; ProductionSha=$fallbackFixture.ProductionSha; Tag='fixture-fallback'; TagObjectSha=$fallbackTag.TagObjectSha; RemoteMainSha=$fallbackFixture.ProductionSha; RemoteProductionSha=$fallbackFixture.ProductionSha; RemoteTagSha=$null }
    $unsupportedAtomic = { param($root, $gitArgs) if ($gitArgs -contains '--atomic') { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='fatal: the receiving end does not support --atomic push'; Arguments=$gitArgs } }; Invoke-ReleaseGit -Root $root -Arguments $gitArgs }
    $fallback = Publish-ReleaseRefs -Root $fallbackFixture.Root -PreparedRelease $fallbackPrepared -CommandAdapter $unsupportedAtomic
    Assert-True ($fallback.Status -eq 'FALLBACK_PASS') 'unsupported atomic remote uses verified fallback'

    $partialFixture = New-PublicationFixture
    $fixtures += $partialFixture
    $partialTag = New-ReleaseTag -Root $partialFixture.Root -Tag 'fixture-partial' -ProductionSha $partialFixture.ProductionSha -MainSha $partialFixture.MainSha
    $partialPrepared = [pscustomobject]@{ MainSha=$partialFixture.MainSha; ProductionSha=$partialFixture.ProductionSha; Tag='fixture-partial'; TagObjectSha=$partialTag.TagObjectSha; RemoteMainSha=$partialFixture.ProductionSha; RemoteProductionSha=$partialFixture.ProductionSha; RemoteTagSha=$null }
    $partialAdapter = { param($root, $gitArgs) if ($gitArgs -contains '--atomic') { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='fatal: the receiving end does not support --atomic push'; Arguments=$gitArgs } }; if ($gitArgs -contains "$($partialPrepared.ProductionSha):refs/heads/production") { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='simulated production rejection'; Arguments=$gitArgs } }; Invoke-ReleaseGit -Root $root -Arguments $gitArgs }
    $partial = Publish-ReleaseRefs -Root $partialFixture.Root -PreparedRelease $partialPrepared -CommandAdapter $partialAdapter
    Assert-True ($partial.Status -eq 'PARTIAL_FAILURE') 'fallback stops and reports a partial publication'
    $remotePartialTag = & git -C $partialFixture.Root ls-remote --exit-code origin refs/tags/fixture-partial
    Assert-True ($LASTEXITCODE -ne 0) 'fallback does not publish tag after a partial branch failure'

    $indeterminateFixture = New-PublicationFixture
    $fixtures += $indeterminateFixture
    $indeterminateTag = New-ReleaseTag -Root $indeterminateFixture.Root -Tag 'fixture-indeterminate' -ProductionSha $indeterminateFixture.ProductionSha -MainSha $indeterminateFixture.MainSha
    $indeterminatePrepared = [pscustomobject]@{ MainSha=$indeterminateFixture.MainSha; ProductionSha=$indeterminateFixture.ProductionSha; Tag='fixture-indeterminate'; TagObjectSha=$indeterminateTag.TagObjectSha; RemoteMainSha=$indeterminateFixture.ProductionSha; RemoteProductionSha=$indeterminateFixture.ProductionSha; RemoteTagSha=$null }
    $indeterminateAdapter = { param($root, $gitArgs) if ($gitArgs -contains '--atomic') { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='fatal: the receiving end does not support --atomic push'; Arguments=$gitArgs } }; if ($gitArgs -contains 'refs/tags/fixture-indeterminate') { return [pscustomobject]@{ ExitCode=128; StdOut=''; StdErr='simulated remote read failure'; Arguments=$gitArgs } }; Invoke-ReleaseGit -Root $root -Arguments $gitArgs }
    $indeterminate = Publish-ReleaseRefs -Root $indeterminateFixture.Root -PreparedRelease $indeterminatePrepared -CommandAdapter $indeterminateAdapter
    Assert-True ($indeterminate.Status -eq 'INDETERMINATE_REMOTE') 'indeterminate remote ref verification stops publication'
    Assert-True ((& git -C $indeterminateFixture.Root ls-remote origin refs/heads/main | ForEach-Object { ($_ -split '\s+')[0] }) -eq $indeterminateFixture.ProductionSha) 'indeterminate probe leaves remote main unchanged'

    $changedFixture = New-PublicationFixture
    $fixtures += $changedFixture
    $changedTag = New-ReleaseTag -Root $changedFixture.Root -Tag 'fixture-ref-changed' -ProductionSha $changedFixture.ProductionSha -MainSha $changedFixture.MainSha
    $changedPrepared = [pscustomobject]@{ MainSha=$changedFixture.MainSha; ProductionSha=$changedFixture.ProductionSha; Tag='fixture-ref-changed'; TagObjectSha=$changedTag.TagObjectSha; RemoteMainSha=$changedFixture.ProductionSha; RemoteProductionSha=$changedFixture.ProductionSha; RemoteTagSha=$null }
    $readState = [pscustomobject]@{ MainReads=0; OriginalMain=$changedFixture.ProductionSha }
    $changedAdapter = { param($root, $gitArgs) if ($gitArgs -contains '--atomic') { return [pscustomobject]@{ ExitCode=1; StdOut=''; StdErr='fatal: the receiving end does not support --atomic push'; Arguments=$gitArgs } }; if ($gitArgs[0] -eq 'ls-remote' -and $gitArgs[-1] -eq 'refs/heads/main') { $readState.MainReads++; if ($readState.MainReads -ge 3) { return [pscustomobject]@{ ExitCode=0; StdOut="$($readState.OriginalMain)`trefs/heads/main"; StdErr=''; Arguments=$gitArgs } } }; Invoke-ReleaseGit -Root $root -Arguments $gitArgs }
    $changed = Publish-ReleaseRefs -Root $changedFixture.Root -PreparedRelease $changedPrepared -CommandAdapter $changedAdapter
    Assert-True ($changed.Status -eq 'PARTIAL_FAILURE') 'fallback stops if a previously verified ref changes'
  } finally {
    foreach ($fixture in $fixtures) {
      if ($fixture) { Remove-TestFixturePath $fixture.Root; Remove-TestFixturePath $fixture.Remote }
    }
  }
}

function Invoke-CandidateCiTests {
  $module = Import-Module $script:ModulePath -Force -DisableNameChecking -PassThru
  $cases = & $module {
    $mainSha = 'a' * 40
    $branch = 'codex/release-candidates/fixture/main'
    $run = @{
      databaseId=123; headSha=$mainSha; headBranch=$branch; event='push'; status='completed'
      conclusion='success'; url='https://github.com/example/project/actions/runs/123'
    }
    $jobs = @(@{ name='ci-required'; conclusion='success' }, @{ name='production-candidate'; conclusion='success' })
    $lookup = @{ Registered=$false }
    $gh = {
      param($root, $options)
      $response = if ($options[1] -eq 'list') {
        if ($lookup.Registered) { ConvertTo-Json -InputObject @($run) } else { '[]' }
      }
      else { ConvertTo-Json -InputObject @{ jobs=$jobs } -Depth 4 }
      [pscustomobject]@{ ExitCode=0; StdOut=$response; StdErr='' }
    }.GetNewClosure()
    $args = @{
      Root='fixture'; Repository='example/project'; Branch=$branch; MainSha=$mainSha
      RequiredJobs=@{ 'anti-drift.yml'=@('ci-required', 'production-candidate') }; Gh=$gh
    }
    @(
      @(Get-CandidateCiStatus @args).Count -eq 0
      $lookup.Registered = $true
      @(Get-CandidateCiStatus @args).Count -eq 1
      $run.status = 'in_progress'
      @(Get-CandidateCiStatus @args).Count -eq 0
      $run.status = 'completed'
      $jobs[1].conclusion = 'skipped'
      try { $null = Get-CandidateCiStatus @args; $false } catch { $_.Exception.Message -like "*'production-candidate' did not pass*" }
      $run.conclusion = 'cancelled'
      try { $null = Get-CandidateCiStatus @args; $false } catch { $_.Exception.Message -like "*concluded 'cancelled'*" }
      $run.conclusion = 'success'
      $run.headSha = 'b' * 40
      try { $null = Get-CandidateCiStatus @args; $false } catch { $_.Exception.Message -like '*a different candidate*' }
    )
  }
  Assert-True ($cases.Count -eq 6 -and $false -notin $cases) 'CI requires the expected commit and every mandatory job to succeed'
}

function Invoke-DocumentationTests {
  Assert-True (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'Invoke-TradingBotRelease.ps1') -PathType Leaf) 'documented scripted release entry point exists'
  $readmePath = Join-Path $PSScriptRoot 'README.md'
  Assert-True (Test-Path -LiteralPath $readmePath -PathType Leaf) 'release operations README exists'
  $text = Get-Content -LiteralPath $readmePath -Raw
  Assert-True ($text -match '(?m)^powershell\.exe .*Invoke-TradingBotRelease\.ps1\s*$') 'README shows the one-command normal release invocation'
  foreach ($phrase in @(
    'derive the project root from their own locations', 'inclusion-first', 'dependency-derived', 'BaseLine', 'Graphify', 'apps/chart/state',
    'origin/production', 'GitHub CLI', '-DryRun', '-ReleaseNotesFile', 'temporary worktree', '--atomic', 'fallback',
    'TradingBot-Main-Source', 'GitHub Release', 'Recovery', 'No publication occurs during implementation validation'
  )) {
    Assert-True ($text.Contains($phrase)) "README covers $phrase"
  }
}

function Invoke-MenuSafetyTests {
  . (Join-Path $PSScriptRoot 'Git.Menu.ps1') -LoadFunctionsOnly
  $fixture = New-RootFixture
  $remote = $null
  try {
    $null = Commit-Fixture $fixture
    $remote = New-FixtureRemote $fixture
    $script:Root = $fixture
    $beforeHead = (& git -C $fixture rev-parse HEAD).Trim()
    $beforeStash = @(& git -C $fixture stash list)
    Assert-Throws { Sync-MainFastForwardIfNeeded -State ([pscustomobject]@{ MainBehind=1 }) } 'behind main is rejected without stashing or merging'
    Assert-True ((& git -C $fixture rev-parse HEAD).Trim() -eq $beforeHead) 'rejected sync preserves main HEAD'
    Assert-True ((@(& git -C $fixture stash list) -join "`n") -eq ($beforeStash -join "`n")) 'rejected sync preserves stash list'
    Assert-Throws { Get-AheadBehind -RemoteSha 'missing-remote-oid' -LocalSha $beforeHead } 'invalid branch comparison is not reported as equal'
    & git -C $fixture remote set-url origin (Join-Path $fixture 'missing-origin.git')
    Assert-Throws { Test-OptionalTag -Tag 'candidate-tag' } 'unreadable remote tag state blocks a menu release'
    $preflight = Test-ReleasePreflight -Root $fixture -Tag 'candidate-tag'
    Assert-True (@($preflight.Errors | Where-Object { $_ -match 'Remote release tag state is indeterminate' }).Count -eq 1) 'unreadable remote tag state blocks module release'
    Assert-Throws { New-ReleaseTag -Root $fixture -Tag 'candidate-tag' -ProductionSha $beforeHead -MainSha $beforeHead } 'unreadable remote tag state blocks tag creation'
    Assert-True (-not ((& git -C $fixture tag --list 'candidate-tag') -join '')) 'no tag created after remote read failure'
  } finally {
    Remove-TestFixturePath $fixture
    Remove-TestFixturePath $remote
  }
}

try {
  switch ($Case) {
    'All' {
      Invoke-RootResolutionTests
      Invoke-MainPolicyTests
      Invoke-ProductionClosureTests
      Invoke-RepositoryCoverageTests
      Invoke-SnapshotTests
      Invoke-PublicationTests
      Invoke-CandidateCiTests
      Invoke-MenuSafetyTests
      Invoke-DocumentationTests
      $script:Passed += 9
    }
    'RootResolution' { Invoke-RootResolutionTests; $script:Passed++ }
    'MainPolicy' { Invoke-MainPolicyTests; $script:Passed++ }
    'ProductionClosure' { Invoke-ProductionClosureTests; $script:Passed++ }
    'RepositoryCoverage' { Invoke-RepositoryCoverageTests; $script:Passed++ }
    'Snapshot' { Invoke-SnapshotTests; $script:Passed++ }
    'Publication' { Invoke-PublicationTests; $script:Passed++ }
    'CandidateCi' { Invoke-CandidateCiTests; $script:Passed++ }
    'MenuSafety' { Invoke-MenuSafetyTests; $script:Passed++ }
    'Documentation' { Invoke-DocumentationTests; $script:Passed++ }
  }
  Write-Output "PASS: $Case ($script:Passed passed, $script:Failed failed)"
} catch {
  $script:Failed++
  Write-Error "FAIL: $Case - $($_.Exception.Message) at $($_.InvocationInfo.PositionMessage)"
  exit 1
}
