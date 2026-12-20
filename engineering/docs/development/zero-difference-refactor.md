---
title: TradingBot Zero-Difference Refactor
document_role: procedure
lifecycle: maintained
owner: zero-difference-refactor
scope:
  - engine-refactor
  - performance
  - equivalence
  - deterministic-verification
last_modified_at: 2026-12-21T00:43:23+03:30
---

# TradingBot Zero-Difference Refactor

## 1. Purpose

This document is the maintained procedure for **behavior-preserving refactoring and performance optimization** in TradingBot.

It answers:

> How do we optimize or restructure implementation while proving that required observable behavior did not change?

The governing rule is:

`CURRENT STABLE BEHAVIOR == REFACTORED STABLE BEHAVIOR`

Correctness and equivalence come before performance.

Use root [`AGENTS.md`](../../../AGENTS.md) for authority, ownership, safety, and first-difference debugging; [Testing](testing.md) for general test discovery/status/RAW policy; [Algorithm Reference Maintenance](algorithm-reference-maintenance.md) when Source synchronization affects accepted References; and [Technical Architecture](../architecture/technical-architecture.md) for subsystem boundaries.

## 2. What qualifies as zero-difference work

A pure refactor or implementation-only optimization may change structure, data access, decomposition, caching, indexing, allocation, or internal implementation while intentionally changing **no stable observable trading behavior**.

If a task intentionally changes any trading rule, public contract, lifecycle result, identity, chronology, or serialization meaning, it is not pure zero-difference work. Reclassify the task and follow the behavioral-change workflow.

Do not hide a semantic change behind the word “refactor.”

## 3. Dynamic scope discovery

Before refactoring:

1. recursively inspect the current live project area and relevant Engine dependency closure;
2. identify production-owned Source dynamically from runtime loading, imports, package initialization, configuration, and ownership;
3. inspect relevant accepted References;
4. discover current tests/regression/RAW tooling through [Testing](testing.md);
5. identify public/runtime outputs and side effects affected by the changed path;
6. identify current architecture owner and upstream/downstream consumers.

Do not use a permanent module count, filename list, Source version list, hash list, or old benchmark snapshot as authority.

## 4. Baseline before production edits

Establish a reproducible baseline **before** implementation-only Source changes.

Choose baseline evidence appropriate to the affected risk. It may include:

- targeted contract/unit tests;
- direct stage/output snapshots;
- regression comparison artifacts;
- authoritative RAW-derived output;
- repeated deterministic runs;
- end-to-end serialized output;
- runtime/stage performance measurements;
- peak-memory measurements when relevant.

Record enough context to reproduce the comparison:

- input dataset/evidence;
- calculation scope and presentation scope;
- direction;
- timeframe/configuration;
- supported entry point/runner;
- relevant stable outputs;
- runtime mode/environment factors;
- completion status.

Do not define one universal baseline command. Discover current tooling.

A failed or incomplete baseline cannot support a claim of complete zero-difference verification.

## 5. Stable behavior that must be preserved

Preserve every applicable observable invariant, including:

- output values;
- Decimal-sensitive behavior and representations;
- strict/inclusive boundaries;
- chronology and event time;
- first/last/tie selection;
- source identity;
- physical/domain identity;
- provenance and cause relationships;
- ownership and parentage;
- event/object ordering;
- lifecycle and reset state;
- visibility/public state;
- stable serialization shape/content/order;
- deterministic behavior;
- direction-specific behavior;
- public API/CLI/output contracts where relevant.

Returning the same price from a different authoritative source event is not automatically equivalent.

## 6. Calculation history and RAW safety

Never optimize by deleting or clipping historical state that later calculation may need.

- calculation scope and presentation scope remain distinct;
- authoritative RAW is immutable;
- earlier history must remain available when current semantics require it;
- exact event ordering uses the finest authoritative chronology available;
- coarser OHLC cannot replace finer chronology merely for speed.

Use [Testing](testing.md) for dataset selection and RAW evidence rules.

## 7. Numerical and boundary safety

Preserve the current project-required numerical contract.

Do not introduce binary-float shortcuts into Decimal-sensitive trading decisions.

Do not alter equality behavior while simplifying comparisons.

For strict boundaries, equality remains non-triggering when current authority defines it that way.

Optimization may reduce repeated normalization or lookup only when the resulting values, winners, and chronology remain identical.

## 8. Directional safety

If changed code can affect directional behavior:

- identify direction-sensitive primitives;
- preserve direction-invariant semantics;
- verify both Bullish and Bearish paths;
- verify approved directional exceptions independently;
- do not treat mirror parity alone as independent correctness.

A one-direction-only verification is insufficient for shared directional Source unless the unaffected direction is demonstrably not reachable through the changed path.

## 9. Ownership-preserving refactor

Refactor the owner of the implementation concern.

Do not move trading policy into presentation, serialization, generic utilities, caches, or orchestration merely to reduce local complexity.

Before moving logic across modules/subsystems, verify:

- destination ownership is correct;
- dependencies improve or remain valid;
- no duplicate business rule is created;
- no circular/runtime-loading hazard is introduced;
- state scope does not become broader or more mutable;
- public/internal boundaries remain stable.

Architecture redesign is outside a normal zero-difference refactor unless explicitly authorized.

## 10. Optimization priority

Prefer this order:

1. remove unnecessary repeated work;
2. improve algorithmic/data-access patterns;
3. avoid repeated scans/sorts/parsing/conversion;
4. reuse safe immutable derived data;
5. introduce bounded run-scoped indexes/caches when justified;
6. reduce unnecessary allocation/object churn;
7. only then consider micro-optimizations.

Do not encode today's hotspot as permanent project truth. Measure current bottlenecks.

Do not knowingly write an obviously inefficient design with the intention of fixing it later.

## 11. Cache and index safety

Caches and indexes are acceleration structures, never authoritative trading state.

Before adding/changing one, prove:

- the underlying operation is deterministic for the cache context;
- every behavior-affecting input is represented in scope/keying;
- direction is included when relevant;
- dataset/run identity is included when local indexes may repeat;
- lifecycle/reconciliation mutation cannot silently stale the answer;
- invalidation/reset rules are explicit and complete;
- memory is bounded appropriately;
- authoritative state remains available.

Prefer run-scoped caches unless cross-run safety is formally established.

A stale fast result is a regression.

## 12. Memory and lifetime safety

Reduce memory only when state lifetime is proven complete.

Do not release or compact internal evidence that downstream stages, reconciliation, audit, visibility, or serialization may still require.

When adding indexes/caches/collections:

- estimate retained size;
- avoid duplicate full-object collections where references/indexes suffice;
- release large temporary structures after their true last consumer;
- measure peak memory when the change can materially affect it.

Never trade Decimal correctness or provenance for memory savings.

## 13. CPU and I/O hot-path discipline

For high-volume paths:

- avoid repeated full-history scans without necessity;
- avoid repeated sorting of the same logical data;
- avoid repeated parsing/normalization when safe reusable state exists;
- avoid file I/O and serialization inside per-item hot loops;
- avoid unbounded diagnostic logging;
- avoid hidden expensive helpers whose complexity is disproportionate to call frequency.

Use profiling or clear complexity evidence before claiming a bottleneck is performance-critical.

## 14. Concurrency

Do not introduce threading, multiprocessing, async parallel stage execution, or similar complexity merely to mask inefficient sequential logic.

Parallelism is acceptable only when:

- stage dependencies permit it;
- chronology/determinism are preserved;
- shared mutable state is safe or absent;
- output ordering remains stable;
- measured benefit justifies complexity;
- zero-difference verification passes.

Never parallelize algorithm stages whose sequential chronology is part of the trading contract.

For request coordination, distinguish a subscriber's cancellation from cancellation of shared work. Verify that a remaining subscriber sees the same result and that a new request cannot acquire an active slot before abandoned work has exited.

## 15. Determinism gate

Repeat equivalent inputs when determinism matters.

Compare the stable content directly, including identity, chronology, provenance, ordering, lifecycle/public state, and serialized output.

Do not define correctness as hash equality alone. Hashes can prove stored byte identity but cannot explain semantic completeness.

Nondeterministic performance telemetry may be excluded only when clearly outside the stable output contract.

## 16. Exact comparison strategy

Compare at the earliest useful semantic layers, not only final JSON.

Depending on the change, compare:

- upstream unaffected stages;
- directly changed stage state;
- downstream dependent stages;
- Order/OrderAudit state;
- lifecycle/visibility;
- public/bridge projection;
- final serialization.

For each stable difference:

1. identify the earliest divergence;
2. determine whether it is nondeterministic telemetry, environment variance, baseline defect, refactor regression, or an actually intended semantic change;
3. reject unexplained differences.

In pure refactor work, downstream differences are not automatically acceptable because they follow an earlier difference.

## 17. Order, identity, provenance, and lifecycle

Changes touching data structures, indexes, reconciliation, S/E, lifecycle, Order, OrderAudit, or serialization require special attention to:

- canonical physical identity;
- source/confirmation/stop chronology;
- cause/provenance preservation;
- deduplication;
- accepted/live state;
- parent/ownership transitions;
- lifecycle reset boundaries;
- stable ordering.

Use the current canonical semantics for exact expectations. This document does not restate them.

## 18. Serialization boundary

Serialization remains a projection of finalized state.

A refactor must not move business decisions into serialization to make before/after output match.

If serialization changes structurally as part of a pure internal refactor, prove the public stable contract remains exactly equivalent or reclassify the task as a public-contract change.

## 19. Algorithm Reference impact

After an approved Source refactor, inspect the current accepted Reference structure.

If References embed Source, implementation details, manifests, symbol indexes, or reconstruction material, synchronize them through [Algorithm Reference Maintenance](algorithm-reference-maintenance.md) even when trading semantics did not change.

Record semantic behavior change as `NONE` only when that statement is actually true.

## 20. Performance measurement

Measure performance only after correctness/equivalence requirements are satisfied for the compared candidate.

Use comparable conditions:

- same relevant input;
- same calculation scope;
- same direction/timeframe/configuration;
- same runtime mode;
- comparable environment/load;
- repeated measurements when noise matters.

Report representative measurements, not only the best run.

Measure deferred work where it is first required. For a lazy workspace, compare the first visible route, first search and first complete export separately. For local data paths, report cold and warm inventory costs separately and use the same input data and workspace state for both implementations.

Benchmark results are evidence. Do not place one measured number into this maintained procedure as permanent Current truth.

## 21. Performance acceptance

A speed improvement is valid only if required zero-difference checks still pass.

A faster implementation that changes one stable identity, event order, Decimal result, lifecycle state, provenance relation, or public output fails zero-difference.

A slower implementation may still be behaviorally equivalent, but it does not satisfy a performance-improvement objective unless the task accepts the tradeoff.

### 21.1 Live Indicator continuation and performance

This contract applies to changes affecting Indicator Calculation in Realtime Chart, including Engine stages, market indexes, RAW lineage, worker recovery, and publication. Preserve the approved continuation behavior and its measured performance. Follow [Technical Architecture](../architecture/technical-architecture.md) for runtime ownership and [Testing](testing.md) for current test commands.

#### Normal verified appends

1. Use the existing compatible calculation session for the chart, applied start, direction, timeframes, options, Engine source, and verified RAW lineage. A full Apply or authorized recovery can establish the checkpoint. Ordinary arrival of a candle advances that checkpoint.
2. Verify the append from the last committed RAW revision through the target revision. Use the proven delta when available. If delta delivery is unavailable, verify the existing prefix from a complete RAW snapshot and continue from that checkpoint when the prefix still matches. A rename along the verified lineage preserves continuity.
3. Keep the saved normalized RAW, timeframe candles, and market indexes. Extend or refresh them from the earliest dirty candle, including the forming analysis candle and its lower-timeframe events. Process the entire pending suffix in chronological order when several candles arrive during a pause, catch-up, or calculation.
4. Resume each native stage from its last valid state. Reevaluate open orders and every changed dependency that can revise an earlier decision. Keep independently calculated closed trend regimes only while their boundary, display bounds, and input prefix still match. Resume the active regime with the correct local indexes and full applicable historical context.
5. Reuse an E detection only after its upstream state, exact Order confirmations, strict crossings, affected extrema, and bounded Order geometry still agree. Restore an independent ledger for downstream reconciliation. Retain primary decisions only while the governing market, Order ledger, and earlier registrations remain valid. Recompute the affected work when a dependency invalidates a checkpoint.
6. Publish retained and recomputed results as one finalized Engine result for the validated horizon. Preserve Decimal precision, exact lower-timeframe event order, ties and strict boundaries, identities, provenance, lifecycle, trend reversal boundaries, public ordering, Bridge Output, and downstream verdicts, liquidity, positions, and alerts. Retain the last accepted publication until its replacement is complete and verified. Keep per-tab publication and saved calculation identity checks explicit when multiple subscribers share worker computation. The independently pinned Full verification horizon can coexist with a newer committed RAW tail.

#### Invalidation and recovery

- Rewind or rebuild from verified input when a historical correction, removal, or incompatible calculation context invalidates the checkpoint. Recover the previous applied range and options after a restart. Missing append proof requires verification, and failure to establish the unchanged prefix requires a rebuild.
- Roll back a failed append and discard affected derived state before a retry. Preserve the last accepted result and retry from a verified checkpoint. Validate publication against the requesting calculation and the current RAW lineage so late work cannot overwrite a newer accepted result.
- Pausing Indicator Calculation preserves its usable session checkpoint for its normal lifetime. Resuming catches up across all pending candles. Candle acquisition stays independent of Live calculation and can commit additional candles while the Engine is busy.

#### Required regression evidence

| Scenario | Required result |
| --- | --- |
| Single RAW append inside an analysis candle and at the next analysis candle | The compatible worker continues, refreshes the affected candle tail, and publishes exactly the fresh Apply result at each horizon. |
| Quiet append and append that triggers a strict stop or changes order eligibility | A valid checkpoint avoids redundant E work. The affected decision is recalculated when the new event changes its dependencies. Check equality at the stop boundary as well. |
| Multiple appends, pause and resume, and new commits during calculation | The complete pending sequence is consumed in order and the latest accepted result matches its exact RAW horizon. |
| Trend reversal, historical correction, or incompatible calculation context | Eligible closed regimes retain their exact output. Affected state is recalculated and the result matches fresh Apply. |
| RAW rename, unavailable delta, failed append, restart, or superseded request | A valid append continues after verification. Invalid or lost state recovers safely and publication accepts only a complete result for verified input. |
| Chart in a background tab | Confirm that RAW acquisition continues and the normal application path publishes a matching indicator result despite background timer throttling. |
| Full verification while new candles commit | Assert that the historical scan retains its admitted endpoint. Check the independent Live publication against fresh Apply at its own committed horizon. |

Exercise both directions with the affected timeframes and settings. Compare the candidate Live result byte for byte with the known-good Live result at every tested horizon after excluding documented timing telemetry. Run fresh Apply on the same frozen RAW prefix and settings at representative horizons, including a changed decision and a recovery. Investigate the earliest difference in the Engine or publication path before accepting a change.

#### Resuming an interrupted comparison

Keep a completion record per build, direction, mode and input horizon. Bind it to the source inventory, exact RAW digest and row count, final native timestamp, range, timeframes, options and successful process exit. Store the stable serialized output, its length and SHA-256, and the result of a direct byte comparison. A partial response, a digest alone or an output filename cannot establish parity.

Reuse a completed result only when its input and execution path still match. If a change affects only Live, preserve the original source identity for retained Apply results and document the reason for reuse. After an interrupted Live sequence, restore a verified checkpoint or replay its prerequisites before measuring a warm update. Report paired controls separately from concurrent runs and disclose reused measurements.

#### Warm-append performance gate

1. Freeze the known-good source before editing. Record its revision and any uncommitted source identity needed to reproduce it. Preserve an immutable RAW snapshot or its reproducible identity, the initial prefix, the exact append sequence, the configuration, and the runtime environment.
2. Benchmark the same sequence on the known-good and candidate builds with independent workers. Measure initial Apply or seed separately. Include consecutive single-candle updates, a batch catch-up, a long real history, and both quiet and state-changing updates. Use the normal continuation path for warm measurements and alternate the run order across repetitions.
3. Record per-update wall time, median, slowest updates, peak working set, and the reason for every full rebuild. Report the 95th percentile when the sample supports it. Measure from accepted RAW to finalized Chart publication when the change affects the end-to-end path. Record Engine and transport time separately where available. Evaluate sustained progress at the tested RAW cadence alongside individual timings.
4. Require the exact-output checks and the verified-append path to pass before accepting the performance result. Investigate repeatable slowdowns and tail-latency regressions on equivalent workloads. Preserve the known-good performance for quiet updates and for updates that reopen state. An accepted tradeoff requires explicit approval with the measured impact stated. Compare against the last verified known-good checkpoint if the starting build is already slower.
5. Record what passed, the range of measured results, and any unverified conditions. Use the [2026-12-09 validation](../../verification/history/live-indicator-2026-12-09.json) as the recorded performance and equality evidence for the approved implementation. Measure future changes on matched workloads because latency depends on the history, the dependencies reopened by the append, and the environment.

## 22. Failure handling

If optimized output differs from the baseline:

1. stop performance acceptance;
2. find the earliest meaningful difference;
3. classify the difference as:
   - intended semantic change;
   - refactor regression;
   - baseline defect;
   - nondeterminism;
   - environment/input mismatch;
4. correct or reclassify the work;
5. rebuild the baseline if and only if the baseline itself is proven invalid;
6. rerun required verification.

Never weaken equality criteria merely to accept a faster implementation.

## 23. Change sequencing

Prefer small, auditable refactor steps.

For each step:

1. identify the bottleneck/code smell;
2. state the behavior contract;
3. make the smallest ownership-correct structural change;
4. run targeted equality checks;
5. expand regression according to risk;
6. measure performance if the step is performance-motivated;
7. review the diff;
8. continue only from a verified state.

Do not combine unrelated cleanup, semantic fixes, and performance changes into one opaque refactor.

## 24. Testing and evidence

Use [Testing](testing.md) for:

- dynamic test discovery;
- standard result statuses;
- RAW immutability/chronology selection;
- browser/runtime classification;
- directional verification;
- evidence reporting.

For zero-difference work, strengthen that general procedure with the baseline and exact-equivalence requirements in this document.

Historical benchmark/regression artifacts may help choose scenarios but do not establish a current PASS.

## 25. Final verification gate

A pure refactor is verified only when every mandatory applicable category is `PASS`.

Typical categories include:

- Current Source/Reference understanding;
- ownership/dependency review;
- baseline capture;
- structural/runtime integrity;
- targeted exact comparison;
- upstream/downstream exact comparison;
- Order/OrderAudit integrity where relevant;
- serialization/public output;
- determinism;
- Bullish verification;
- Bearish verification;
- mirror/invariant checks;
- relevant historical regressions;
- representative/full RAW regression when risk requires;
- performance comparison for performance work;
- peak-memory comparison when material;
- maintainability review;
- final diff review.

Use `NOT APPLICABLE` only when irrelevance is demonstrated.

If a mandatory applicable category is `FAIL`, `NOT RUN`, or `INCOMPLETE`, report:

`ZERO-DIFFERENCE REFACTOR NOT VERIFIED`

Only after all mandatory applicable checks pass may report:

`ZERO-DIFFERENCE REFACTOR VERIFIED`

## 26. Reporting

For substantial zero-difference work report:

### Objective
The bottleneck or structural problem.

### Behavior contract
What must remain identical.

### Scope inspected
Current Source/References/tests/RAW/configuration actually inspected.

### Changed files
Owner and purpose of each change; semantic change must be explicitly stated.

### Equivalence result
Baseline versus candidate stable-output comparison.

### Performance result
Comparable runtime/stage measurements, number of runs, and representative result.

### Memory result
Comparable peak-memory result when applicable.

### Verification result
Each required category using the standard status model.

### Remaining limitations
Any unexecuted or incomplete evidence.

## 27. Acceptance scenarios

This procedure remains valid when:

- a faster implementation changes one Order identity — zero-difference fails;
- runtime improves and stable outputs remain identical — potential PASS after required verification;
- benchmark inputs differ — performance claim is invalid;
- a cache returns stale trading state — zero-difference fails;
- internal file organization changes with identical behavior — procedure still applies;
- Engine modules are reorganized — dynamic discovery finds the live scope;
- a benchmark helper is replaced — current tooling is rediscovered.

## 28. Review triggers

Review this document when the behavior-equivalence contract, baseline methodology, performance-comparison rules, cache/index safety model, deterministic verification requirements, or refactor-specific release gate changes materially.

Do not rewrite it merely because Source files, tests, versions, hashes, module counts, benchmark values, or internal layout change.
