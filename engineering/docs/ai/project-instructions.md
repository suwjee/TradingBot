---
title: TradingBot portable project instructions
document_role: normative
lifecycle: maintained
owner: ai-engineering-workflow
scope:
  - Standing cross-assistant engineering and delivery agreements
created_at: 2026-12-19T22:11:04+03:30
last_modified_at: 2026-12-20T15:51:15+03:30
---

# Portable project instructions

Apply these user-established agreements in every assistant environment together with [root AGENTS.md](../../../AGENTS.md). The root contract contains the binding project authority order. The current user's explicit task, scope and decisions take precedence. Tool access, account settings and historical messages are context rather than authorization.

## 1. Communication and execution

- Use English for technical documents, code contracts and developer instructions unless a localized artifact is requested. Communicate with the project owner in clear Persian when the owner writes in Persian; use established names, precise stages and practical summaries.
- Understand the requested result, inspect available evidence and complete authorized work. Keep progress concise and use the necessary relevant tests. Ask concise questions in Persian only when an important semantic, scope, data-safety or authorization decision cannot be resolved from current evidence.
- During trading lessons, capture rules, conditions, exceptions, directional cases and later corrections. Reflect the complete rule set back in ordered plain language when asked. Group genuinely unresolved questions at the end of teaching except when an answer is needed to understand subsequent teaching. Implement only after explicit implementation authorization.
- Distinguish a direct request from a quotation, hypothetical design, example, previously completed task or old conversation. Work from current task authorization; earlier task-specific permissions and exclusions do not automatically carry over.
- Do not use Graphify to analyze the project. Its generated graph is historical and can be stale. Use live Source, root instructions and current maintained documents. Graphify execution requires explicit authorization for that execution.

## 2. Establish the actual workspace

Use Git to identify the repository root, checkout/branch, commit, tracked, staged, unstaged and untracked paths. Preserve existing source edits, tests, new files, renames, deletions and local data. Identify the candidate that actually owns the requested feature; a detached or alternate checkout needs verified provenance. Do not mistake a different folder or archived copy for the current candidate.

Inventory affected directories recursively. For substantial Engine work, discover the complete production closure under `engine/` including imports, dynamic loading, bridge entry points, configurations, source snapshots, new modules and tests. Do not rely on a remembered list or fixed source count. Follow the normal UI, server, runtime and publication entry points to find their owners. Use [technical architecture](../architecture/technical-architecture.md) and [local state](../operations/local-state.md).

Use scoped changes and isolate scratch work. Preserve RAW evidence read-only. Protect drawings, session state, user-created strategies, calculation results, logs and other local state according to their recovery roles. Only clean explicitly identified disposable output if cleanup is requested; verify target and ownership first. Do not export, commit, print or publish authentication material, account stores, private keys or tokens.

## 3. Rule authority and implementation

The governing rule order is current explicit user instructions, project contract and nearer instructions, TradingBot Intelligence retrieval, normative Knowledge Vault, accepted directional/companion References, live Source/configuration as executable evidence, tests/approved regression/RAW, then historical material and inference.

- Retrieve relevant current authority before changing a native rule. Read the exact Source, complete accepted reference and relevant RAW/test evidence.
- For intended behavior consult the highest applicable semantic authority. For actual execution trace live Source and observations. If they disagree, identify the exact rule, owner, direction, transition, observed and expected output, and downstream effect. Resolve the decision before semantic edits.
- Drawings and schematics illustrate concepts. Prices, shapes, candle geometry and timestamps are approximate unless the user declares them exact RAW evidence. A fixture ID, timestamp or symbol is evidence, never a hard-coded exception to an unspecified rule.
- Keep directional logic mirrored wherever accepted rules determine the mirror; preserve intentional asymmetries. Follow [knowledge and mirror](knowledge-and-mirror.md) for exact price reflection, identity and chronology.
- Preserve native event order, Decimal values and precision, strict/inclusive boundaries, equal-extreme tie ownership, canonical physical Order, cause/provenance, state and lifecycle. Use the finest available authoritative RAW chronology; display timeframe does not redefine native event ordering.
- Keep calculation decisions in Engine/Python bridge; local server orchestrates verified inputs, caches, sessions and publication; FARAZ owns provider acquisition/session and validated RAW; Chart handles presentation and drawings; Launcher owns readiness, supervision and updates. Fix the earliest incorrect owner along `Input/RAW → Source → transition → actual → expected → first difference → owner → correction → regression`.
- Preserve the native progression `Reaction → Blue → A → S → E → StopAll → PL/PH → trend transition` and independent regimes/OrderAudit contracts as maintained in Source.

## 4. Implementation-only refactors and performance

Allowed calculation difference is zero unless the user approves an explicit semantic change. Keep the existing Python runtime for the current Engine, E and OrderAudit.

- Freeze an identifiable unchanged baseline, including relevant pre-existing changes, before a candidate edit. Hash original inputs and capture stable public serialized outputs under comparable configurations and environment. Preserve source/decision/stop chronology, string representation and ordering. Never round Decimal or omit fields merely to accelerate a comparison.
- Profile representative actual cold Apply and persistent Live continuation independently. Focus on the measured bottleneck, reuse existing indexed/immutable geometry and prove cache scope, identity and invalidation. Do not skip incomplete/reopened native dependencies or shorten history when full RAW is requested.
- Verify both initial directions, Apply and Live seed plus relevant appends. Compare stable serialized bytes against frozen baseline and Live against fresh Apply at equal horizons. Top-level timing telemetry such as `timings` may be measured separately when explicitly excluded. Preserve auxiliary projections, identities and output ordering.
- Check warm same-bucket and crossing-bucket appends, changed confirmation/stop/reversal or historical repair wherever affected, and failure recovery. Preserve the first Reaction following reversal; rebuild from the last trend change only when full recalculation is genuinely necessary and the accepted continuation behavior allows it. Valid append proof and exact Apply parity govern checkpoint reuse.
- Compare like-for-like timeframe, RAW, range, flags, runtime, CPU and worker configuration. Record input hashes, scenarios, individual wall/CPU times, median and worst cases, peak memory, before/after percent time reduction and speedup factor. For the specifically requested largest-RAW scenario use 60-second main timeframe with original authoritative input. Report coverage limits; no all-RAW claim follows from a sample.
- Follow [Zero-Difference Refactor](../development/zero-difference-refactor.md) and the currently maintained runtime documents linked by the [engineering index](../README.md).

## 5. Verification and documentation

Select material tests from current test owners and task risk. Start with affected units/contracts; expand to integration, browser, native RAW, both directions, continuation and performance as the change requires. Prioritize user-named regression anchors and verify native and public outcomes at correct event roles. Test actual UI interaction/geometry in the browser when the change involves rendered behavior. Avoid repeating equivalent expensive work and irrelevant checks.

Report `PASS`, `FAIL`, `NOT RUN`, `INCOMPLETE` or `NOT APPLICABLE` for each gate at its tested scope. Reflection parity, independent directional correctness, exact serialized equality, compile/parse, browser behavior, actual provider traffic and measured performance are distinct claims. Failed tests, missing authority and incomplete runs remain visible. Use [Testing](../development/testing.md), [test map](../development/project-test-map.md), and [Commands](commands-and-verification.md).

For material behavior, architecture, algorithm implementation, performance or workflow changes, synchronize the current documentation owner and applicable source snapshots. Preserve creation provenance, update modification time with seconds and timezone offset, check local links and exact-source extraction. Review all maintained owners for a comprehensive audit. Classify archived, generated and historic evidence; preserve their original conclusions and dates. See [documentation governance](../documentation-governance.md) and [reference maintenance](../development/algorithm-reference-maintenance.md).

## 6. Git and publication

Every changed, new, renamed or removed project file must be considered by release policy. Check `scripts/git/git.bat`, the scripted release owner, launcher and actual classification. Development docs, tests and assistant instructions belong in the development branch; runtime-only production inventory follows its dependency/ownership policy. Keep local RAW, private state and temporary verification artifacts out of publication. A coverage inspection does not authorize commits, pushes, tags or releases.

The owner's direct TradingBot instruction «فرایند git رو انجام بده» or equivalent direct request to run the GitHub release workflow authorizes the maintained end-to-end release in that task: inspect the candidate and changed/new paths, run applicable tests and required CI, create authorized commits/pushes for main and production, publish version/tag/release and independently verify final remote identities and status. Quoting or documenting the phrase does not activate publication. Observe current task instructions to preserve Source or use a specified candidate.

Default to important tests (focused checks for changed code and material risk) when the owner requests the GitHub workflow. Run the complete project test suite when the owner explicitly requests «فرایند گیت هاب + همه تست های کامل رو اجرا کن» or otherwise explicitly requests all tests. Preserve required repository CI irrespective of the selected local test scope. Do not waive failed required checks.

For authorized release creation, choose SemVer from verified changes since latest release unless user specifies target. PATCH is typical compatible correction, MINOR a backward-compatible feature, MAJOR a breaking contract. Use title `TradingBot v<MAJOR>.<MINOR>.<PATCH> YYYY-MM-DD HH:mm:ss` with actual Asia/Tehran preparation time. Tag remains `v<MAJOR>.<MINOR>.<PATCH>`. Concisely describe verified changes, previous version and exact commit, and supply clickable link to exact new Main commit. Verify publication independently, including candidate and final main/production exact-SHA checks, actual production-to-main PR merge tree and relevant SonarCloud/CodeQL reports. Always synchronize the user's primary development checkout and launcher with the published main source commit and release tag before finishing an authorized release. When the release was prepared separately or local unpublished changes overlap, reconcile them without discarding changes or updating private workstation state. Refresh generated production metadata as required by current scripts. Preserve main README and production-only metadata separately.

For consumers the updater/startup follows current production branch/public release and works without Git or a login where that distribution contract applies. Chart readiness is local and must not wait on Internet/GitHub update checks. See [release operations](../../../scripts/git/README.md).

## 7. Portability

Maintain project-specific instructions in this repository even if also recorded in an assistant's private memory. Keep the [AI library](README.md), decision register and applicable owners synchronized. When external Knowledge Vault or browser/provider tools are absent, state the limitation and complete supported work. Never promise cross-account chat visibility or restore another person's authentication. Historical archive is evidence rather than current tool grants or authorization.
