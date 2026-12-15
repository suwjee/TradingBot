$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

Import-Module (Join-Path $PSScriptRoot 'Release.Workflow.psm1') -Force -DisableNameChecking
$root = Resolve-TradingBotProjectRoot -ScriptPath $PSCommandPath
$branch = [regex]::Match($env:GITHUB_REF, '^refs/heads/codex/release-candidates/[0-9a-f]{32}/(?<sha>[0-9a-f]{40})/main$')
Assert-ReleaseCondition ($branch.Success -and $env:GITHUB_SHA -cmatch '^[0-9a-f]{40}$') 'The candidate run must identify two immutable commits.'
$productionSha = $branch.Groups['sha'].Value
$productionRef = $env:GITHUB_REF -creplace '/main$', '/production'
$source = Invoke-ReleaseGit -Root $root -Arguments @('rev-parse', 'HEAD')
Assert-ReleaseCondition ($source.ExitCode -eq 0 -and $source.StdOut -ceq $env:GITHUB_SHA) 'Checkout differs from the main commit that triggered CI.'
$fetch = Invoke-ReleaseGit -Root $root -Arguments @('fetch', '--no-tags', 'origin', $productionRef)
Assert-ReleaseCondition ($fetch.ExitCode -eq 0) "Could not fetch the production candidate: $($fetch.StdErr)"
$production = Invoke-ReleaseGit -Root $root -Arguments @('rev-parse', 'FETCH_HEAD^{commit}')
Assert-ReleaseCondition ($production.ExitCode -eq 0 -and $production.StdOut -ceq $productionSha) 'The fetched production commit differs from the requested candidate.'

Test-ReleaseCandidateSnapshot -Root $root -MainSha $env:GITHUB_SHA -ProductionSha $productionSha -RunRuntimeValidation | Format-Table -AutoSize
