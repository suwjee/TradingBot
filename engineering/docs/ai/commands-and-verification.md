---
title: TradingBot portable command and verification guide
document_role: procedure
lifecycle: maintained
owner: ai-engineering-workflow
scope:
  - Current command discovery, targeted tests and authorized release workflows
created_at: 2026-12-19T22:12:17+03:30
last_modified_at: 2026-12-19T22:12:17+03:30
---

# Portable commands and verification

Run commands from the actual checkout. These examples use installed Git, Node.js/npm and supported Python. On Windows choose `py` or the verified Python executable; on other systems use that environment's `python` or `python3`. Review [test map](../development/project-test-map.md), [testing guide](../development/testing.md), [local-state guide](../operations/local-state.md) and [release operations](../../../scripts/git/README.md) before execution.

## 1. Read-only checkout discovery

```text
git rev-parse --show-toplevel
git status --short --branch
git worktree list
git diff --stat
git diff --cached --stat
git ls-files
git ls-files --others --exclude-standard
git diff --check
```

Inspect `AGENTS.md`, engineering index, component manifests, readiness/launcher scripts, current tests and affected imports/entry points. Prefer `rg` and `rg --files` for repository search. Use actual current files; do not reproduce absolute paths from an old assistant environment.

## 2. Focused Python Engine and documentation

From repository root (Windows launcher example):

```powershell
py -B -m pytest -q engine/tests/unit/test_pl_ph_detector.py
py -B -m pytest -q engine/tests/unit/test_live_pipeline_continuation.py
py -B engine/tests/verification/verify_order_references.py
py -B scripts/verification/anti_drift.py --mode full --format human
py -B -m unittest discover -s scripts/verification -p 'test_*.py'
```

Use only relevant tests; discover additional actual files from current path. A full authorized Engine run can use `py -B -m pytest -q engine/tests` when this runner and its dependencies are available. For byte-exact embedded reference change, use directional verifier and the companion's embedded standalone extractor, confirm manifest paths, exact bytes and SHA-256, compile extracted Python and parse embedded JavaScript as applicable.

For performance, create an isolated frozen baseline/candidate and pin RAW hash, native/main timeframe, direction, options and horizon. Use existing regression/benchmark helpers under `engine/tests/` or a minimal reproducible harness adapted to actual normal entry points. Run both Apply and persistent Live; compare stable serialized bytes (exclude explicitly identified variable timing fields only), and continuation to fresh Apply at same horizon. Keep RAW read-only and profiling scratch files outside publication paths.

## 3. Chart, local server and browser

From `apps/chart` (choose compatible dependencies and browser executable first):

```powershell
$env:TRADINGBOT_PYTHON = (& py -c 'import sys; print(sys.executable)').Trim()
node --test tests/unit/faraz-symbol.test.mjs
node --test tests/unit/realtime-chart.test.mjs
node --test --test-concurrency=1 tests/integration/live-indicator-recovery.test.mjs
npm.cmd test
npm.cmd run build
```

Named focused tests illustrate normal runners. Select tests by owner being changed. For requested complete integration run use `node --test --test-concurrency=1 tests/integration/*.test.mjs` where supported. Use isolated test state root, test provider and browser context; prove actual user gesture, rendering and persisted/transport state wherever relevant. On non-Windows use `npm` and appropriate shell environment syntax. For real provider investigation use verified session flow and known upstream packet chronology; controlled replay does not prove real upstream request succeeded.

Windows workstation entry point is maintained `scripts/launcher.bat` (check current checkout and README). Start only owned test processes, use appropriate isolated paths and wait for actual Chart readiness. Verify offline startup and recovery independently where relevant. If real provider/market access is unavailable, state that explicitly.

## 4. Release policy and publication

Read-only focused release fixtures:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/git/Test-ReleaseWorkflow.ps1 -Case RepositoryCoverage
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/git/Test-ReleaseWorkflow.ps1 -Case ProductionClosure
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/git/Test-ReleaseWorkflow.ps1 -Case Documentation
.\scripts\git\git.bat -Help
```

The maintained Git Manager provides a local `-DryRun` candidate validation. Read its help and [release operations](../../../scripts/git/README.md) for actual tag, message, title and release notes arguments. For example, with a specific unused version selected for an authorized candidate:

```powershell
.\scripts\git\git.bat -ReleaseTag vX.Y.Z -CommitMessage "Describe the approved candidate" -DryRun
```

`vX.Y.Z` is a placeholder for a real SemVer tag. A dry run is not publication. Actual release commands use authorized version, validated UTF-8 release notes, appropriate title and maintained release gates. Check current policy and candidate inventory first.

Run locally necessary focused tests by default; run complete suites when explicitly requested. Required CI remains required. Check exact main and production candidate SHAs and required jobs, final remote branch heads, tag/release identity, generated production metadata, production-to-main PR merge tree and exact-SHA check status. Distinguish a failed quality/security check from a successful publication and report both. Do not push/tag/commit unrelated edits or alter histories outside authorization.

## 5. Evidence and portability

Commands can evolve. Resolve paths from Git, use current manifests and installed tool versions, state missing commands and do not invent results. Historical local command allowlists and old runtime paths only identify earlier environments; they do not prove present authorization. Avoid exporting AI account/auth/network state or command grants. Provide reproducible commands, checked identity, input hashes, scope and exact status. Use [AI engineering workflow](engineering-workflow.md) for full task sequencing.
