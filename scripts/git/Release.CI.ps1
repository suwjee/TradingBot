function Get-ReleaseGitHubRepository {
  param([string] $Root)

  $urlPattern = '(?i)^(?:https://github\.com/|ssh://git@github\.com/|git@github\.com:)(?<repo>[\w.-]+/[\w.-]+?)(?:\.git)?/?$'
  $fetch = Invoke-ReleaseGit -Root $Root -Arguments @('remote', 'get-url', 'origin')
  $push = Invoke-ReleaseGit -Root $Root -Arguments @('remote', 'get-url', '--push', '--all', 'origin')
  Assert-ReleaseCondition ($fetch.ExitCode -eq 0 -and $push.ExitCode -eq 0) 'Could not resolve the origin URLs.'
  if ("$($fetch.StdOut) $($push.StdOut)" -notmatch '(?i)github\.com') { return }
  $githubFetch = [regex]::Match($fetch.StdOut, $urlPattern).Groups['repo'].Value
  $githubPush = [regex]::Match($push.StdOut, $urlPattern).Groups['repo'].Value
  Assert-ReleaseCondition ($githubFetch -and $githubFetch -eq $githubPush) 'Origin must have one matching GitHub repository for fetch and push.'
  return $githubPush
}

function Get-CandidateCiStatus {
  param([string] $Root, [string] $Repository, [string] $Branch, [string] $MainSha, [hashtable] $RequiredJobs,
    [scriptblock] $Gh = { param($root, $options) Invoke-ReleaseGh -Root $root -Arguments $options })

  foreach ($workflow in $RequiredJobs.Keys | Sort-Object) {
    $result = & $Gh $Root @('run', 'list', '-R', $Repository, '--workflow', $workflow, '--branch', $Branch,
      '--commit', $MainSha, '--event', 'push', '--json', 'databaseId,headSha,headBranch,event,status,conclusion,url')
    Assert-ReleaseCondition ($result.ExitCode -eq 0) "GitHub Actions lookup failed for ${workflow}: $($result.StdErr)"
    $decodedRuns = ConvertFrom-Json -InputObject $result.StdOut
    $runs = @($decodedRuns | Where-Object { $null -ne $_ })
    if ($runs.Count -eq 0) { continue }
    Assert-ReleaseCondition ($runs.Count -eq 1) "Multiple GitHub Actions runs matched $workflow on $Branch."
    $run = $runs[0]
    Assert-ReleaseCondition ($run.headSha -ceq $MainSha -and $run.headBranch -ceq $Branch -and $run.event -ceq 'push') "GitHub Actions returned a different candidate for $workflow."
    if ($run.status -ne 'completed') { continue }
    Assert-ReleaseCondition ($run.conclusion -eq 'success') "GitHub Actions $workflow concluded '$($run.conclusion)'. $($run.url)"
    $view = & $Gh $Root @('run', 'view', [string] $run.databaseId, '-R', $Repository, '--json', 'jobs')
    Assert-ReleaseCondition ($view.ExitCode -eq 0) "Could not read the jobs for $($run.url). $($view.StdErr)"
    $jobs = ($view.StdOut | ConvertFrom-Json).jobs
    foreach ($requiredJob in $RequiredJobs[$workflow]) {
      $matching = @($jobs | Where-Object name -CEQ $requiredJob)
      Assert-ReleaseCondition ($matching.Count -eq 1 -and $matching[0].conclusion -eq 'success') "Required job '$requiredJob' did not pass. $($run.url)"
    }
    [pscustomobject]@{ Workflow=$workflow; Url=$run.url }
  }
}

function Invoke-ReleaseCandidateCi {
  param([Parameter(Mandatory)] [string] $Root, [Parameter(Mandatory)] [string] $MainSha, [string] $ProductionSha)

  $repository = Get-ReleaseGitHubRepository -Root $Root
  # Local bare remotes used by the Git Manager can perform Git operations without Actions.
  if (-not $repository) { return }
  Assert-ReleaseCondition ($MainSha -cmatch '^[0-9a-f]{40}$') 'The release CI source must be a full GitHub commit SHA.'
  Assert-ReleaseCondition (-not $ProductionSha -or $ProductionSha -cmatch '^[0-9a-f]{40}$') 'The production candidate must be a full GitHub commit SHA.'
  $main = Invoke-ReleaseGit -Root $Root -Arguments @('cat-file', '-e', "${MainSha}:.github/workflows/anti-drift.yml")
  Assert-ReleaseCondition ($main.ExitCode -eq 0) 'The source candidate must include the TradingBot CI workflow.'

  $prefix = 'codex/release-candidates/' + [guid]::NewGuid().ToString('N')
  $branch = if ($ProductionSha) { "$prefix/$ProductionSha/main" } else { "$prefix/main-only" }
  $mainRef = "refs/heads/$branch"
  $candidates = [ordered]@{ $mainRef = $MainSha }
  $requiredJobs = @{
    'anti-drift.yml' = @('anti-drift', 'release-inventory', 'runtime-tests', 'ci-required')
    'codeql.yml' = @('Analyze (actions)', 'Analyze (javascript-typescript)', 'Analyze (python)')
  }
  if ($ProductionSha) {
    $candidates["refs/heads/$prefix/$ProductionSha/production"] = $ProductionSha
    $requiredJobs['anti-drift.yml'] += 'production-candidate'
  }

  try {
    $leases = @($candidates.Keys | ForEach-Object { "--force-with-lease=${_}:" })
    $refspecs = @($candidates.Keys | ForEach-Object { "$($candidates[$_]):$_" })
    $push = Invoke-ReleaseGit -Root $Root -Arguments (@('push', '--atomic') + $leases + @('origin') + $refspecs)
    Assert-ReleaseCondition ($push.ExitCode -eq 0) "Could not publish isolated CI candidate refs: $($push.StdErr)"
    Write-Host "Waiting for GitHub Actions on $branch (deadline 45 minutes)."
    $elapsed = [Diagnostics.Stopwatch]::StartNew()
    do {
      $completed = @(Get-CandidateCiStatus -Root $Root -Repository $repository -Branch $branch -MainSha $MainSha -RequiredJobs $requiredJobs)
      if ($completed.Count -eq $requiredJobs.Count) { break }
      Start-Sleep -Seconds 15
    } while ($elapsed.Elapsed.TotalMinutes -lt 45)
    Assert-ReleaseCondition ($completed.Count -eq $requiredJobs.Count) "GitHub Actions did not pass by the deadline for $branch."
    foreach ($ref in $candidates.Keys) {
      Assert-ReleaseCondition ((Get-RemoteReleaseRefOid -Root $Root -Ref $ref) -ceq $candidates[$ref]) "CI candidate ref changed: $ref."
    }
    foreach ($run in $completed) { Write-Host "[PASS] $($run.Workflow) $($run.Url)" }
    return $completed
  } finally {
    foreach ($ref in $candidates.Keys) {
      # A lease prevents deletion if anyone replaced the ref during the run.
      try {
        if ((Get-RemoteReleaseRefOid -Root $Root -Ref $ref) -ceq $candidates[$ref]) {
          $delete = Invoke-ReleaseGit -Root $Root -Arguments @('push', "--force-with-lease=${ref}:$($candidates[$ref])", 'origin', ":${ref}")
          if ($delete.ExitCode -ne 0) { Write-Warning "Could not clean up CI candidate ref $ref." }
        }
      } catch {
        Write-Warning "Could not verify cleanup of CI candidate ref $ref."
      }
    }
  }
}

function Test-ReleaseCandidateSnapshot {
  param([string] $Root, [string] $MainSha, [string] $ProductionSha, [switch] $RunRuntimeValidation,
    [hashtable] $Policy = (Import-ReleasePolicy -Root $Root))

  $fileSet = Get-ProductionFileSet -Root $Root -MainSha $MainSha -Policy $policy
  $fileSetCheck = Test-ProductionFileSet -FileSet $fileSet -Policy $policy
  Assert-ReleaseCondition (($fileSet.Errors.Count + $fileSetCheck.Errors.Count) -eq 0) (($fileSet.Errors + $fileSetCheck.Errors) -join '; ')

  $path = $policy.Production.GeneratedMetadataPath
  $metadata = Get-GitBlobText -Root $Root -Commitish $ProductionSha -RelativePath $path
  $manifest = [regex]::Match($metadata, '(?s)```json\r?\n(?<body>.+?)\r?\n```')
  Assert-ReleaseCondition ($manifest.Success) 'Production release metadata is missing its JSON manifest.'
  $record = $manifest.Groups['body'].Value | ConvertFrom-Json
  $mainTree = Get-ReleaseObjectOid -Root $Root -Ref "$MainSha^{tree}"
  Assert-ReleaseCondition ($record.schemaVersion -eq 1 -and $record.sourceMainTree -ceq $mainTree -and $record.runtimeFileCount -eq $fileSet.Paths.Count) 'Production metadata does not identify the tested main tree and inventory.'

  $source = Invoke-ReleaseGit -Root $Root -Arguments @('ls-tree', '-r', '--full-tree', $MainSha)
  $production = Invoke-ReleaseGit -Root $Root -Arguments @('ls-tree', '-r', '--full-tree', $ProductionSha)
  Assert-ReleaseCondition ($source.ExitCode -eq 0 -and $production.ExitCode -eq 0) 'Could not read candidate trees for blob and mode comparison.'
  $sourceEntries = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach ($entry in ($source.StdOut -split '\r?\n')) { $null = $sourceEntries.Add($entry) }
  foreach ($entry in ($production.StdOut -split '\r?\n')) {
    if (($entry -split "`t", 2)[1] -ceq $path) { continue }
    Assert-ReleaseCondition ($sourceEntries.Contains($entry)) "Production entry differs from tested main: $entry"
  }

  $context = New-TemporaryReleaseContext -Root $Root
  try {
    $snapshot = [pscustomobject]@{
      Root=$Root; SourceMainSha=$MainSha; ProductionSha=$ProductionSha; FileSet=$fileSet
      GeneratedPaths=@($path); WorktreePath=$context.WorktreePath
    }
    $archive = Get-ProductionArchiveChecksums $context $fileSet $ProductionSha
    Assert-ReleaseCondition (@($record.sha256.PSObject.Properties).Count -eq $archive.Count) 'The production checksum inventory is incomplete.'
    foreach ($entry in $archive.GetEnumerator()) {
      $checksum = $record.sha256.PSObject.Properties[$entry.Key]
      Assert-ReleaseCondition ($null -ne $checksum -and $checksum.Value -ceq $entry.Value) "Production archive checksum mismatch: $($entry.Key)"
    }
    if ($RunRuntimeValidation) {
      $checkout = Invoke-ReleaseGit -Root $Root -Arguments @('worktree', 'add', '--detach', $context.WorktreePath, $ProductionSha)
      Assert-ReleaseCondition ($checkout.ExitCode -eq 0) "Could not check out the exact production commit: $($checkout.StdErr)"
    }
    $validation = Test-ProductionSnapshot -Snapshot $snapshot -RunRuntimeValidation:$RunRuntimeValidation -ProgressCallback { param($message) Write-Host $message }
    if ($RunRuntimeValidation) { Assert-ReleaseValidationComplete -Validation $validation }
    else { Assert-ReleaseCondition ($validation.Errors.Count -eq 0) ($validation.Errors -join '; ') }
    return $validation.Checks
  } finally {
    Remove-TemporaryReleaseContext -Context $context
  }
}
