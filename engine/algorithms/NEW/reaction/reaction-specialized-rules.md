---
title: Specialized Bullish and Bearish Reaction rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - reaction-modes
  - reaction-reset-lifecycle
  - bullish
  - bearish
  - reaction-consumer-contracts
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T16:46:15+03:30
last_modified_at: 2026-11-30T22:46:53+03:30
---

# Specialized Bullish and Bearish Reaction rules

This phase-one extraction describes the executable Reaction and Reset behavior of the live TradingBot checkout. The [foundations companion](reaction-foundations.md) defines the data, geometry, prices, directions, chronology and reusable search operations. This document specifies where each primitive is applied, which branches own a decision and what downstream code can receive.

The extraction follows the native detector, its standalone reference and mirrored adapter, the configured batch and live Bridge, and the immediate consumers of Reaction evidence. Consumer sections define the Reaction-facing contract. Their complete downstream algorithms belong to their respective owners. The [project authority order](../../../../AGENTS.md) governs any mismatch between an intended rule and this observed implementation. This document is a dated source extraction for the independent language project.

## 1. Runtime and evidence selection

1. The [Bridge](../../../bridge/trading_pipeline.py#L1977) loads the configured Reaction module. Its ordinary configured path resolves to [the live production detector](../../../pipeline/reaction_engine.py).
2. The Bridge decodes the supplied RAW, creates the main and lower series, and evaluates the complete supplied input with a physical detection range of `0 … len(main) − 1`. The publication bounds are passed separately.
3. The production `UnifiedReactionDetector` creates ordered results in the requested output direction. Both geometry directions may be needed even for a single displayed direction. The full E/S context computes both. The other branch requires both when its configured Blue/A/S behavior path needs cross-direction evidence.
4. When the fresh-regime flags are present, only the matching requested direction uses the special regime bootstrap. Opposite-direction supporting geometry follows its own applicable path.
5. An internal Reaction classification can annotate both results before downstream behavior calculations. Optional Bridge output and native output project finalized facts.
6. [Chapter 4 of the Bullish Reference](../../TradingBot_Bullish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L181) and [chapter 4 of the Bearish Reference](../../TradingBot_Bearish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L181) were compared with the Vault captures and live code. The native Reaction file also matched the captured Git blob and the two locally embedded copies. The [source history findings](#11-source-history-and-reference-findings) identify what changed elsewhere.

## 2. Directional formulas

Define `extreme` as the adverse side of the Reaction and `fixed` as the confirmation side. The names refer to the Reaction direction, while BoxTop and BoxBottom retain their price meanings.

| Formula or source | Bullish | Bearish |
| --- | --- | --- |
| Normal context and First | GREEN context, then RED First | RED context, then GREEN First |
| Context confirmation-side extreme | Highest High, earliest equal source | Lowest Low, earliest equal source |
| Candidate confirmation | `bar.high > candidate.box_top` | `bar.low < candidate.box_bottom` |
| Update a waiting candidate only on strictly better adverse extreme | `bar.low < candidate.box_bottom` | `bar.high > candidate.box_top` |
| Invalidate an externally bounded Mode A draft | `bar.low < effective_floor` | `bar.high > effective_ceiling` |
| Normal Reset of confirmed previous Reaction | `bar.low < previous.box_bottom` | `bar.high > previous.box_top` |
| Mode B running confirmation side | Strictly higher High updates the running source | Strictly lower Low updates the running source |
| Market doji | GREEN and therefore eligible for a GREEN role if all other conditions hold | GREEN and therefore eligible for a GREEN role if all other conditions hold |

The native ordinary Bearish detector uses the reflected Bullish state machine. The unified continuation, post-Reset builder and certain consumers contain explicit directional branches. Both paths are captured below. The equations above do not impose one candidate-selection policy on every branch.

## 3. Mode A opening routes

### 3.1 Ordinary opening and selected-candidate ownership

The initial engine path uses `_first_initial` → the `first_only` ordinary detector unless the matching regime flag is true. Ordinary Bullish behavior follows this sequence, and the ordinary Bearish adapter applies the exact reflected price and color roles.

1. At leg open, remember the opening Low as the leg floor. A RED opening candle can become a `leg_open` anchor. In the standalone ordinary scanner's restart path, a remembered GREEN Reset candle can supply the adjacent context for an opening RED with `First.low >= Reset.low`. The production unified post-Reset path is specified in §3.3.
2. In ordinary search, an eligible First must be RED immediately after GREEN. Remember a RED encountered by the scan as a possible anchor if it does not create the current candidate. The executable fallback for explicitly supplied `DOJI` or `NEUTRAL` tags clears the anchor. The current market classifier emits GREEN or RED.
3. An anchor created by invalidation becomes obsolete when both the preceding and current Lows are strictly below that anchor's Low. Clear it before eligibility evaluation.
4. With an anchor, the First Low must be at or above the anchor Low. Without an anchor, it must be at or above the previous Low **or** at or above the saved leg-opening Low.
5. The fixed BoxTop is the higher of the preceding contiguous GREEN run's peak and First High. A tie selects the run's source. The BoxBottom begins at First Low. The candidate carries the Anchor price/identity when selected and retains the leg-opening boundary.
6. The candidate owns the ordinary waiting slot. Its effective invalidation level is Anchor Low when present, otherwise the leg floor. An adverse break that wins the intrabar race releases it and retains the invalidation candle as an anchor only if its tag is RED. A deeper eligible Low inside the outer boundary can move BoxBottom without releasing the candidate.
7. Apply the mirror in physical prices for Bearish. First is GREEN following RED. Reverse the eligibility comparisons, use the run trough or First Low for BoxBottom and First High for the initial BoxTop. Reflect the ceiling, anchor and competition tests together. Keep the actual market tag invariant.

[Ordinary scan](../../../pipeline/reaction_engine.py#L346) · [Opening candidate rules](../../../pipeline/reaction_engine.py#L504) · [Bearish adapter](../../../pipeline/reaction_engine.py#L728)

### 3.2 First Reaction of a freshly isolated trend regime

The caller supplies the physically independent market segment and enables the matching initial trend flag. The boundary candle is part of the incoming regime.

1. In Bullish, track the greatest High seen from the segment boundary to the first RED candle, inclusive. In Bearish, track the lowest Low until the first GREEN candle, inclusive. An equal candidate does not replace the saved fixed-edge source.
2. That first matching-color candle can be the boundary candle itself. Earlier context is optional. Seed a Mode A candidate using the accumulated fixed edge and the candle's opposite extreme. Store the regime opening Low or High in `leg_boundary_value`.
3. Begin confirmation testing on following main candles. The opening block updates strictly better opposite-edge extremes and checks the strict fixed-edge crossing. It has no prior owner or Reset that can abort the opening search. The stored boundary can still be consumed downstream.
4. A confirmed candidate enters the native exact-refinement, publication and continuation path. An unfinished candidate yields no confirmed Reaction at the horizon, and the live continuation can retain the opening cursor.

[Regime bootstrap](../../../pipeline/reaction_engine.py#L1891) · [Bullish bootstrap tests](../../../tests/unit/test_bullish_trend_start.py) · [Bearish bootstrap tests](../../../tests/unit/test_bearish_trend_start.py)

### 3.3 Bounded unified search after Reset

Let `r` be the Reset main index, `f` a candidate First index and `H` the inclusive current detection horizon.

1. Enumerate `f` from `r + 1` through `H` in ascending order. Require the direction's First color and opposite context color on `f − 1`. Skip any First index at or below the last invalidation index recorded by this scan.
2. Starting at `f − 1`, walk backward through the contiguous context-color group to `context_start`, bounded by inclusive `r`. Then walk backward through the contiguous First-color group immediately before it, still bounded by `r`, to obtain `local_start`.
3. Bullish First requires `first.low >= minLow(local_start … f−1)`. Bearish First requires `first.high <= maxHigh(local_start … f−1)`. An exact equality qualifies.
4. For Bullish, set BoxTop to `maxHigh(context_start … f)` with its source, BoxBottom to First Low, and anchor/leg floor to `minLow(r … f−1)`. For Bearish, set BoxBottom to `minLow(context_start … f)`, BoxTop to First High, and anchor/leg ceiling to `maxHigh(r … f−1)`. These ranges are inclusive.
5. Scan from `f + 1` through `H`. Resolve strict ownership invalidation versus confirmation in the same main candle by RAW order. If invalidation owns the decision, block new First indexes through that main index. If the candidate confirms while still owned, return it. A candidate that remains open at the end marks the search as revisable, then the bounded scan can consider the next First.
6. This route can return a later completed candidate while an older draft is still unresolved. The live continuation keeps the pre-Reset checkpoint in that case and recalculates the suffix on a later append. This differs from the ordinary opening route's single waiting owner.
7. Accepted restart geometry is tagged Mode A and clears cross-direction-origin and chain-owner flags. The native append routine copies it into the same-direction sequence and currently returns True. The caller also contains a defensive branch for an unsuccessful append.

[Bounded search](../../../pipeline/reaction_engine.py#L1947) · [Candidate builder and scanner](../../../pipeline/reaction_engine.py#L2291) · [Unified continuation](../../../pipeline/reaction_engine.py#L2517)

## 4. Mode B, priority and post-confirmation handoff

### 4.1 Forming and awaiting the next candidate

Following confirmation, set the running confirmation-side value from the Break main candle. When no draft is waiting and a new eligible First color appears, build the Box using the better of the saved running value and the new First's confirmation-side price. The earlier running source owns equality. The adverse edge is the minimum Low or maximum High from immediately after the fixed-edge source through First inclusive when the fixed source is earlier. Use First itself as the start when the fixed source is First. Continue recording strict improvements to the running value. A newly constructed draft normally begins waiting from the next main candle.

While waiting, keep the fixed edge, conditionally update the opposite edge and record Break only after a strict confirmation predicate wins. The previous confirmed Reaction can Reset even if no next candidate exists. In Bullish compare the Low with the previous BoxBottom. In Bearish compare the High with the previous BoxTop.

### 4.2 Adverse event versus confirmation

| Input evidence in one main candle | Resolution |
| --- | --- |
| Neither main predicate qualifies | Continue the applicable search or update the waiting edge. |
| Only the adverse main predicate qualifies | Apply Mode A invalidation or previous-Reaction Reset, as applicable. |
| Only confirmation qualifies | Confirm, subject to candidate presence and the branch's valid window. Exact timestamp evidence remains conditional on lower data. |
| Both qualify and exactly one is proven in RAW | The proven predicate wins. |
| Both lower predicates are proven at different positions | Choose the earlier lower position. |
| Both are proven in the same lower row | Choose the adverse event. |
| Both main predicates qualify and neither is proven by the available lower rows | Choose the adverse branch as implemented by the current competing-event resolvers. |

A normal Reset recorded during coarse main-candle scanning can store `second_time=None` even when lower data helped resolve its priority. `MarketChronology.reset_time` then falls back to the main display time for callers that need a clock. This differs from a proven Reset in the already-confirmed Break remainder, which stores its lower display timestamp. One Reset is retained for the same previous First during the pending-restart processing. Illustrative synthetic boundaries help check the rule shape.

| Direction and active levels | Ordered lower observations | Expected branch |
| --- | --- | --- |
| Bullish Mode A, BoxTop 110 and floor 100 | High 110, Low 100 | Neither threshold is crossed. |
| Bullish Mode A, same levels | High 111 and Low 99 in the same row | Invalidation owns the tie. |
| Bullish Mode A, same levels | First row High 111 and Low 100, later row Low 99 | Confirm on the first row. Evaluate the later row against the exact confirmed opposite edge as a separate remainder Reset check. |
| Bearish Mode A, BoxBottom 100 and ceiling 110 | Low 99 and High 111 in the same row | Invalidation owns the mirrored tie. |

[Race helpers](../../../pipeline/reaction_engine.py#L272) · [Unified normal states](../../../pipeline/reaction_engine.py#L2517)

### 4.3 Confirm, check the remainder and possibly reuse Break

The production initial, after-Reset and normal confirmation paths share the following handoff.

1. Detect the first strict confirmation and build or refine the confirmed geometry according to §5.
2. When exact analysis exists, compare rows strictly after the decisive lower row and before Break's exclusive end against the exact-analysis opposite edge. For Bullish the first strict lower Low triggers a Reset. For Bearish the first strict higher High triggers a Reset.
3. A same-Break Reset is emitted with the exact lower time and the previous First identity. Queue the restart from the owning main candle, then look for the next Mode A First after it. The Break candle does not seed the next draft on this branch.
4. Otherwise test Break for the required next First color and exact analysis. If eligible and lower rows exist for the candle, open a Mode B draft with Break as First, both extrema from **all** lower rows in the Break main interval and the new intrabar start at the main open. Both Box-edge sources point to Break. Equal lower extrema keep the earlier physical row. Continue subsequent main-candle processing with the ordinary reset and confirmation race.
5. If these successor conditions do not hold, retain normal search and the running confirmation-side extreme. A skipped exact-reuse opportunity does not prevent ordinary future First selection.

[Shared successor helper](../../../pipeline/reaction_engine.py#L1802) · [Initial and normal continuation](../../../pipeline/reaction_engine.py#L2434)

## 5. Four clocks and geometry views

These windows belong to different decisions and can yield distinct source facts. A replacement should give them explicit names.

| Layer | Window and output |
| --- | --- |
| Detector's `breakout_analysis` or mirrored breakdown | Starts at candidate `intrabar_start` when set. Otherwise use the fixed-edge main source if it is First, or the following main candle when that source is earlier. Ends at Break plus the detector's duration. Locate the first strict lower confirmation and find the adverse extremum through that row inclusive. Map its lower timestamp to the main owner. |
| Native append and structural ownership | Keep the confirmation-side level from candidate discovery, subject to the exact adjacent-anchor override below. Recompute the opposite main extremum from First through Break inclusive. If Break owns it and exact analysis is available, use the confirmation-bounded extremum and owner instead. Append retains native mode, indexes and ordering. |
| Public geometry clone | When Break owns the opposite edge, seed from eligible main candles in `[First, Break)`, then scan lower rows in the full Break main interval from its open through the first strict crossing. Update the opposite edge before checking the decisive lower row. Without a proven lower crossing, return the unchanged clone. The caller's canonical item is preserved. |
| Consumer confirmation clock | `MarketChronology.reaction_confirmation` clamps the eligible start inside the main Break interval or starts at Break open when requested. If no matching strict row is available, return the main open internally. The optional Bridge separately verifies exact proof and can return null. |

The adjacent-anchor override in `_append_reaction` requires a prior same-direction Reset, the Anchor immediately before First and confirmation by the opposite ordinary detector exactly at the Anchor. Under these preconditions Bullish replaces BoxTop provenance with Anchor High when `anchor.low >= first.low`. Bearish replaces BoxBottom provenance with Anchor Low when `anchor.high <= first.high`. These are the executable comparisons. Preserve them if re-expressing the rule.

The exact post-confirmation Reset level can be the analysis extremum even when a later append/publication step stores different geometry. In any replacement, retain enough evidence to resolve that event using the level that actually owned its test.

[Intrabar analysis](../../../pipeline/reaction_engine.py#L246) · [Publication clone](../../../pipeline/reaction_engine.py#L788) · [Native append](../../../pipeline/reaction_engine.py#L1681)

## 6. Internal Reaction ownership

Given canonical inner and opposite-direction outer records with public geometry and exact confirmation metadata, require all applicable conditions:

```text
outer.FirstTime < inner.FirstTime
inner.ConfirmedAt <= outer.ConfirmedAt
outer.BoxBottom <= inner.BoxBottom <= inner.BoxTop <= outer.BoxTop
RAW_supplied[inner.FirstTime … inner.ConfirmedAt] is nonempty
minLow(RAW_supplied) >= outer.BoxBottom
maxHigh(RAW_supplied) <= outer.BoxTop
```

The middle price expression assumes ordinary well-formed Boxes. The implementation directly checks the two outer-edge comparisons independently. The lower time interval is inclusive at both ends. It measures the actual nonempty provided RAW slice. The containment function does not independently prove gap-free market coverage or run a second Reset-ledger check. Any matching outer owner suffices.

The detector keeps the canonical Reaction and original ordinal. It annotates the public geometry, first and confirmation times, and internal flag. It also records blocked physical identities for downstream behavior decisions. Live ownership compares a geometry key including identities, intrabar start, edge strings and source positions. It retains all known successful owner pairs, revisits changed entries and releases a classification only when no valid pair remains. A newly confirmed outer owner can classify an older inner Reaction on a later run.

Blue has two relevant checks. Construction can use the internal owner identity. Later point containment additionally checks that a Blue source lies after the outer First and no later than its confirmation, and that both the meaningful source extreme and the line's display price are strictly inside the same outer Box. Reaction containment admits edge equality while this Blue point check is strict. [Native ownership](../../../pipeline/reaction_engine.py#L1371) · [Incremental ownership](../../../pipeline/reaction_engine.py#L1488) · [Blue point check](../../../pipeline/blue_line_detector.py#L526)

## 7. Geometry for downstream consumers

### 7.1 Canonical Reaction and secondary geometry queries

| Entry point | Selection and eligibility |
| --- | --- |
| Canonical directional scan | Owns same-direction Reaction and Reset membership, sequence, First/Break identities and Mode A/B transitions. |
| `first_geometry_after_reset` | Scans eligible First candidates after a boundary in First-index order and returns the first candidate that completes inside the horizon. It applies the direct candidate builder and strict confirmation but deliberately skips ordinary competing invalidation during that search. The executable call-site search did not find an external production caller of this accessor. A caller must not assume canonical membership from this result. |
| `first_order_reaction_after_gate` | Current full-context bounded query for stopped-A Order geometry. It finds the latest eligible same-direction confirmed owner no later than the gate, including a same-main owner only when its timing qualifies. With an owner, compare the first strict outer-boundary break with the first strict crossing of the gate candle's confirmation-side threshold. The outer event wins a shared lower row. On restart, search after the outer event's main owner. On continue, search after the gate main candle. With no prior owner, begin after the gate. If there is no qualifying lower decision with an owner, return no geometry. |
| `_earliest_confirmed_geometry` | Tracks overlapping Firsts and prunes drafts invalidated before confirmation. Chooses the first main candle with a qualifying confirmation. Within that main candle chooses lowest First index. The choice does not compare different candidates by exact RAW confirmation time within that last tie. |
| `directional_a_stop_order_finder` | Cached reduced-context alternative used when the full E/S path is unavailable. It locates the first eligible First at or after the gate index and scans from the preceding contiguous context. Its run-local lookup keys use gate and end indexes. The callback accepts a gate event argument, while its candidate lookup uses main indexes and the consumer separately tests exact confirmation. |

The full-context gate query records `no-history`, `restart` or `continue` on the result. A continue result keeps its own anchor when present. Only an anchorless result can use a nearest earlier Reset as fallback provenance. Cache entries are execution aids. The native owner decision, query bounds and geometry still define the result. The geometry query itself does not publish a new canonical Reaction.

### 7.2 Order stop and acceptance

For an Order based on a canonical opposite Reaction, Mode A scans from its anchor or a bounded `First − 1` fallback, extends backward across the configured context color, and takes the direction-appropriate strict High/Low extreme through Break inclusive. Equal prices retain the earlier owner. Mode B requires a previous healthy canonical ordinal and inherits its direction-appropriate Box edge and source. For a Bearish Order the stop side is High, and for a Bullish Order it is Low. An Order stop, a parent behavior stop and a Reaction Reset have distinct fields and clocks. [Canonical Order stop](../../../pipeline/reaction_engine.py#L1305)

S and E normally map bounded direct geometry to a canonical opposite physical identity. Order_B uses a canonical opposite Reaction with First at or after the strict crossing's owning main index and confirmation strictly after the exact gate. A First can therefore occupy the same main candle as the lower event if later confirmation qualifies. The special stopped-A Order_A branch can accept independently complete post-stop physical geometry even when it has no matching canonical ordinal. It uses ordinal zero in that case. Both paths must preserve their actual gate, First, confirmation and physical identity. For the initial stopped-A lookup, the canonical candidate is selected in exact confirmation, First and Break order with First at or after the stop's main candle and confirmation strictly after the stop. The bounded result must also be complete and pass those time gates. When both qualify, the bounded result wins only when its (First index, confirmation time) pair sorts earlier. The globally accepted OrderAudit and later parent-cause reconciliation have separate keys. [Order_B](../../../pipeline/order_audit_engine.py#L198) · [Stopped-A Order_A](../../../pipeline/order_audit_engine.py#L2546)

### 7.3 Consumer map

| Owner | Reaction-facing behavior |
| --- | --- |
| Blue | Uses same-direction confirmed Reactions and Resets, their mode/edge identity, exact formation chronology and internal owner information. Blue owns its own scaling and formation rules. [Source](../../../pipeline/blue_line_detector.py#L78) |
| A | Uses same-direction canonical Reaction and finalized Blue input. Its relevant confirmation query explicitly starts at the Break main open. [Source](../../../pipeline/a_zone_detector.py#L497) |
| S | Uses both canonical sequences and applicable opposite Reset history, A-stop geometry and OrderAudit. A Type-3 gate depends on linked opposite Reset/confirmation times and the A-stop window. [Source](../../../pipeline/s_zone_detector.py#L378) |
| E | Uses canonical/order identity, geometry gates and inherited stop provenance when reconciling accepted E and parent stops. It consumes rather than rewrites the public Reaction sequence. [Source](../../../pipeline/e_zone_detector.py#L559) |
| OrderAudit | Owns physical Order admission, independent causes and gates. It distinguishes canonical opposite membership from special A-stop admission and requires genuine lower strict-crossing evidence for the applicable Reset-leg path. [Source](../../../pipeline/order_audit_engine.py#L139) |
| Lifecycle and primary structures | Consume accepted Reaction-derived behavior and Order context. Their StopAll or Primary3 trend transitions can establish new lifecycle or independent calculation bounds. They remain separate from the Reaction Reset stream. [Lifecycle](../../../pipeline/lifecycle_engine.py) · [Primary structures](../../../pipeline/PL_PH_detector.py) |
| Chart and alerts | Render or use the native arrays and the optional exact Bridge evidence. Renderer numbering and overlay options are presentation concerns. Alerts prefer proven optional event times when present and use their existing main-time fallback. [Renderer](../../../../apps/chart/src/chart/indicator-renderer.js) · [Alerts](../../../../apps/chart/src/features/alerts/rules.js) |

## 8. Publication contracts

Native selection is inclusive on Reaction First index or Reset main index, preserving order and existing identities. It is possible for a projected Reaction to have a confirmation in another candle than its visible First. Physical input determines whether later evidence exists. An optional Bridge horizon can prevent exposing an otherwise unavailable exact event.

- Native Reaction properties are `firstIndex`, `firstTime`, `boxTopSourceIndex`, `boxTopSourceTime`, `boxTop`, `boxBottomSourceIndex`, `boxBottomSourceTime`, `boxBottom`, `breakIndex`, `breakTime` and `mode`.
- Native Reset properties are `index`, `time`, nullable `secondTime`, `brokenLevel` and `fromFirstIndex`. Prices are Decimal strings. Native times are epoch seconds.
- Optional Bridge Reaction adds direction and actual First candle market color. It displays separate main and optional exact Break times and Box edge source time/price. An internal clock fallback by itself cannot prove an optional exact crossing.
- Optional Bridge Reset exposes its main time, stored nullable exact event time, previous Reaction First time and broken level.
- With both outputs enabled, the one finalized selection is shared for native and nested output. Optional projection is read-only. It does not generate Reaction or Reset events.
- Independent regimes translate local indexes by the segment offset, including relevant physical key pairs. The incoming segment contains the transition metadata. Per-regime publication remains ordered even when a direction appears again later in the input.

[Native selection and serialization](../../../bridge/trading_pipeline.py#L377) · [Exact event validation](../../../bridge/trading_pipeline.py#L765) · [Nested Reaction and Reset](../../../bridge/trading_pipeline.py#L1071) · [Shared selection call site](../../../bridge/trading_pipeline.py#L3116)

## 9. Batch, live and regime continuation

The current live worker validates append input and stages aggregation. It uses the production pipeline with the current raw/market views. The existing Reaction continuation class is an Engine capability with its own test surface. The current worker's `_run_live_calculation` prepares pipeline state afresh and can reuse closed independent regime payloads through the dedicated cache. Do not treat the existence of an incremental detector class as proof that this worker resumes every Reaction stage.

- The detector continuation retains ordinary or regime opening progress until a first confirmation, and a normal cursor after confirmation. A checkpoint holds the previous candidate, running extreme and its source, pending Reset index and retained Reaction/Reset counts.
- A bounded restart that might still be displaced retains the earliest relevant pre-Reset checkpoint. On append it restores the checkpoint's prefix, copies mutable candidates and reruns the affected suffix. A preview can evaluate a mutable tail while leaving committed state untouched.
- A detector continuation seed needs at least two committed main candles and a nonempty lower series. Live inputs must extend the committed main grid with consecutive positional indexes and time differences aligned to the configured duration. Lower indexes and time must advance in order, inside the new main range. Missing time slots may be legal. Invalid input does not advance the committed result.
- Bridge staging also checks raw-file lineage and rolls back the staged bucket suffix on failure. It rebuilds or refreshes lower and main indexes against the earliest dirty suffix. The release path for calculation-owned indexes follows the execution scope.
- For a confirmed Primary3 reversal, the Bridge constructs the old independent prefix excluding the reversal main candle, revalidates the Primary3 from that prefix, and starts a new direction with the complete boundary candle and matching bootstrap flag.
- The current closed-regime cache is session-local. Reuse requires the same direction, local/absolute bounds, transition boundary timestamp, visible bounds and bootstrap flags. The exclusive end must not extend beyond the dirty main boundary. Commit the used cache entries only after successful processing.

[Detector continuation](../../../pipeline/reaction_engine.py#L2784) · [Live RAW worker](../../../bridge/live_pipeline.py) · [Closed regime cache](../../../bridge/trading_pipeline.py#L1759) · [Regime output](../../../bridge/trading_pipeline.py#L3534) · [Current live calculation](../../../bridge/trading_pipeline.py#L3771)

## 10. Reconstruction checklist

The eventual independent language has to be able to express the following distinctions explicitly.

| Case | Behavior to preserve |
| --- | --- |
| Equal price and role | Equality is insufficient to cross a fixed edge or outer boundary. A market doji is GREEN. Earliest eligible ownership on an equal extremum remains stable. |
| Start via three Mode A routes | Ordinary opening, freshly isolated trend and bounded post-Reset search retain their specific rules. |
| Competing events | Preserve main qualification, lower ordering, same-row adverse precedence and missing-proof fallback. |
| Break used twice | The just-confirmed Box uses its applicable prefix. The successor's Box can use the whole Break candle after the strictly later Reset gate permits it. |
| Live suffix changes | An older unresolved candidate can later displace a bounded result. A changed provisional outer can add or remove internal matches. Preserve stable prefix and provenance. |
| Publication with finite visible scope | Use the current source/confirmation clocks, main ownership, exact evidence rules and segment translation. |
| Geometry admitted downstream | Compare canonical, same-direction restart, geometry-only and stopped-A paths. Preserve relevant acceptance and separate canonical ordinal. |
| Both directions | Compare each mirrored price and color role, tie and boundary while retaining physical time, identity, mode and downstream contract. |

Runtime checks completed for this extraction are listed at the end. They support the reading of the current implementation with existing test inputs. A new-language implementation will require its own exact paired RAW and runtime checks.

## 11. Source history and reference findings

| Evidence | Observation |
| --- | --- |
| Live Engine checkout | Git HEAD `eb43ea730e82f4002ab51b214a7775b8afd4d160`. The native Reaction file reports `REACTION_ENGINE_VERSION = 9.9.1` and `REACTION_ENGINE_IMPLEMENTATION_VERSION = 9.13.4`. |
| Native Reaction SHA-256 | `0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066`. Live Engine code matched the embedded Reaction source in both local directional References and the Vault source identity. The Git blob was unchanged from `41fb682dd72452c5349695c2c44ce88987335ecd`. |
| Local directional References | Both chapter 4 narratives match their corresponding reviewed Vault sections in the checked comparison. The local References also carry newer embedded Bridge material. Fresh-regime bootstrap appears later in the local Reference, so chapter 4 alone cannot supply the full lifecycle. |
| Vault versus local Bridge | The Vault capture refers to Bridge implementation 1.21.0. The live Bridge and recent local References carry implementation 1.22.0 with indexed regime windows, closed-regime caching and current downstream integration after final direction/range selection. That is real drift outside the unchanged native Reaction file. |
| Integration changes | Current post-segment T/F, position and liquidity calculations consume final Reaction-derived outputs. Their presence adds downstream behavior, while the Reaction scan, Reset and ownership formulas still come from the live native owner. |
| Reconstruction details expanded here | The exact ordinary/after-Reset opening conditions, pre-Reset replay checkpoint, ordinary nullable versus exact same-Break Reset time, four clocks and the precise candidate ordering in the stopped-A geometry query are collected from code. One phrase in chapter 4 describes a complete RAW path for internal ownership. The executable predicate tests the nonempty supplied slice and contains no independent gap check at that layer. |

The parallel source checks traced the lifecycle and ownership requirements against the underlying implementation and the applicable reference sections. No semantic correction was applied in this documentation task.

## 12. Source appendix

The excerpts below reproduce the live specialized code with line endings normalized for Markdown. The [foundations companion](reaction-foundations.md) contains the complementary native spans. Together the two appendices cover every line of the live `reaction_engine.py` and the listed immediate interfaces.

### Source identities

| Live source | SHA-256 of the file bytes |
| --- | --- |
| [`engine/bridge/live_pipeline.py`](../../../bridge/live_pipeline.py) | `682ac1ced42c41bdab93c7f18c070b089d0fb414ea3d532a4e4e38028eb6c455` |
| [`engine/bridge/trading_pipeline.py`](../../../bridge/trading_pipeline.py) | `cf2a1570e14181f170155a33dab00dc63725c7dda1d21e7ee068136194a62689` |
| [`engine/pipeline/a_zone_detector.py`](../../../pipeline/a_zone_detector.py) | `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593` |
| [`engine/pipeline/blue_line_detector.py`](../../../pipeline/blue_line_detector.py) | `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5` |
| [`engine/pipeline/lifecycle_engine.py`](../../../pipeline/lifecycle_engine.py) | `304848d425630ac4bce8f8e6e976d36312e1b16dac148a226efec4cf84f4f3f2` |
| [`engine/pipeline/order_audit_engine.py`](../../../pipeline/order_audit_engine.py) | `a7912855fb8ee9bf9447cc5304cf805752bbb1d939015457fea868faaf5d3b8d` |
| [`engine/pipeline/reaction_engine.py`](../../../pipeline/reaction_engine.py) | `0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066` |
| [`engine/pipeline/s_zone_detector.py`](../../../pipeline/s_zone_detector.py) | `3da3424c2a292ee8fb0f08854462bce57f075721bb370c9619d3e795fd134b78` |

### Detector cursors and continuation state

[`engine/pipeline/reaction_engine.py:100-137`](../../../pipeline/reaction_engine.py#L100)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:100-137 -->
```python
class _NormalReactionCursor:
    next_index: int
    previous: Candidate
    candidate: Candidate | None
    running_value: Decimal
    running_source: int
    pending_reset_index: int | None


@dataclass(slots=True)
class _ReactionCheckpoint:
    cursor: _NormalReactionCursor
    reaction_count: int
    reset_count: int


@dataclass(slots=True)
class _InitialLegCursor:
    next_index: int
    state: str
    leg_open_low: Decimal | None
    leg_just_started: bool
    anchor: Candle | None
    anchor_origin: str | None
    candidate: Candidate | None


@dataclass(slots=True)
class _TrendLegCursor:
    next_index: int
    fixed_source: Candle
    candidate: Candidate | None


class LiveReactionUnavailable(RuntimeError):
    """The supplied prefix cannot seed or extend a live Reaction calculation."""


```


### Ordinary Bullish state machine and intrabar races

[`engine/pipeline/reaction_engine.py:235-641`](../../../pipeline/reaction_engine.py#L235)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:235-641 -->
```python
class BullishDetector(DetectorBase):
    def green_run_peak_before(self, first_red_index: int) -> tuple[Decimal, Candle]:
        run_end = first_red_index - 1
        if run_end < self.start_index or self.candles[run_end].tag != "GREEN":
            raise ValueError("Mode-A FirstRed must immediately follow a GREEN candle.")

        run_start = run_end
        while run_start > self.start_index and self.candles[run_start - 1].tag == "GREEN":
            run_start -= 1
        return self.maximum_high(run_start, run_end)

    def breakout_analysis(
        self, candidate: Candidate, breakout_candle: Candle
    ) -> IntrabarAnalysis | None:
        start_index = (
            candidate.box_top_source_idx + 1
            if candidate.box_top_source_idx < candidate.first_idx
            else candidate.box_top_source_idx
        )
        start = candidate.intrabar_start or self.candles[start_index].timestamp
        end = breakout_candle.timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, start)
        right = bisect.bisect_left(self.second_times, end)
        crossing = self.lower_index.first_greater(left, right, candidate.box_top)
        if crossing is None:
            return None
        minimum_low, minimum_position = self.lower_index.range_minimum(
            left, crossing + 1
        )
        minimum_time = self.second_times[minimum_position]
        source = self.main_source_for_time(minimum_time)
        if source is None:
            return None
        return IntrabarAnalysis(
            self.seconds[crossing], minimum_low, source
        )

    def mode_a_invalidation_before_breakout(
        self, candidate: Candidate, candle: Candle
    ) -> bool:
        # A Mode-A candidate belongs to the complete leg that opened at the
        # analysis/Reset boundary.  Later lower RED candles are internal
        # BoxBottom updates; only a strict break of the frozen leg floor can
        # invalidate the candidate before its BoxTop breaks.
        invalidation_level = (
            candidate.anchor_value
            if candidate.anchor_value is not None
            else candidate.leg_boundary_value
        )
        if invalidation_level is None:
            return False
        if candle.low >= invalidation_level:
            return False
        if candle.high <= candidate.box_top:
            return True

        end = candle.timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, candle.timestamp)
        right = bisect.bisect_left(self.second_times, end)
        invalidation = self.lower_index.first_less(
            left, right, invalidation_level
        )
        breakout = self.lower_index.first_greater(
            left, right, candidate.box_top
        )
        if invalidation is None:
            return breakout is None
        if breakout is None:
            return True
        # The legacy loop checks Low first inside one lower-timeframe candle,
        # so invalidation wins a true same-second tie.
        return invalidation <= breakout

    def confirmed_reset_before_breakout(
        self, candidate: Candidate | None, candle: Candle, confirmed_bottom: Decimal
    ) -> bool:
        if candidate is None or candle.high <= candidate.box_top:
            return True

        end = candle.timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, candle.timestamp)
        right = bisect.bisect_left(self.second_times, end)
        reset = self.lower_index.first_less(left, right, confirmed_bottom)
        breakout = self.lower_index.first_greater(
            left, right, candidate.box_top
        )
        if reset is None:
            return breakout is None
        if breakout is None:
            return True
        # Reset is checked before breakout within one lower-timeframe candle.
        return reset <= breakout

    def post_breakout_reset(
        self,
        analysis: IntrabarAnalysis | None,
        box_bottom: Decimal,
        breakout_candle: Candle,
    ) -> Candle | None:
        if analysis is None:
            return None
        start = analysis.event_second.timestamp + timedelta(microseconds=1)
        end = breakout_candle.timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, start)
        right = bisect.bisect_left(self.second_times, end)
        position = self.lower_index.first_less(left, right, box_bottom)
        return None if position is None else self.seconds[position]

    def detect(self, *, first_only: bool = False) -> DetectionResult:
        return self._scan(first_only=first_only)

    def _scan(
        self, *, first_only: bool, initial: _InitialLegCursor | None = None,
        retain_initial: bool = False,
    ) -> DetectionResult:
        reactions: list[Candidate] = []
        resets: list[ResetEvent] = []
        mode = "A"
        state = "SCANNING"
        last_confirmed_bottom: Decimal | None = None
        last_confirmed_first_idx: int | None = None
        running_peak: Decimal | None = None
        running_peak_src: int | None = None
        leg_open_low: Decimal | None = None
        leg_just_started = True
        anchor_red: Candle | None = None
        anchor_red_origin: str | None = None
        reset_context: Candle | None = None
        candidate: Candidate | None = None
        first_index = self.start_index
        self._initial_cursor: _InitialLegCursor | None = None
        if initial is not None:
            first_index = initial.next_index
            state = initial.state
            leg_open_low = initial.leg_open_low
            leg_just_started = initial.leg_just_started
            anchor_red = initial.anchor
            anchor_red_origin = initial.anchor_origin
            candidate = replace(initial.candidate) if initial.candidate is not None else None

        for index in range(first_index, self.end_index + 1):
            candle = self.candles[index]
            reset_detected = (
                last_confirmed_bottom is not None and candle.low < last_confirmed_bottom
            )
            reset_occurs_first = reset_detected
            if reset_detected and state == "WAITING":
                reset_occurs_first = self.confirmed_reset_before_breakout(
                    candidate, candle, last_confirmed_bottom
                )

            if reset_occurs_first:
                resets.append(
                    ResetEvent(
                        index=candle.index,
                        display_time=candle.display_time,
                        second_time=None,
                        broken_level=last_confirmed_bottom,
                        from_first_idx=last_confirmed_first_idx,
                    )
                )
                candidate = None
                last_confirmed_bottom = None
                last_confirmed_first_idx = None
                running_peak = None
                running_peak_src = None
                mode = "A"
                state = "SCANNING"
                leg_open_low = None
                leg_just_started = True
                anchor_red = candle if candle.tag == "RED" else None
                anchor_red_origin = "reset" if candle.tag == "RED" else None
                reset_context = candle
                continue

            if state == "WAITING":
                assert candidate is not None

                if (
                    candidate.mode == "A"
                    and self.mode_a_invalidation_before_breakout(candidate, candle)
                ):
                    candidate = None
                    state = "SCANNING"
                    anchor_red = candle if candle.tag == "RED" else None
                    anchor_red_origin = (
                        "candidate_invalidation" if candle.tag == "RED" else None
                    )
                    continue

                if candle.low < candidate.box_bottom:
                    candidate.box_bottom = candle.low
                    candidate.box_bottom_source_idx = candle.index
                    candidate.box_bottom_source_time = candle.display_time

                if candle.high > candidate.box_top:
                    candidate.break_idx = candle.index
                    candidate.break_time = candle.display_time
                    analysis = self.breakout_analysis(candidate, candle)

                    if (
                        candidate.box_bottom_source_idx == candle.index
                        and analysis is not None
                    ):
                        candidate.box_bottom = analysis.extreme
                        candidate.box_bottom_source_idx = analysis.extreme_source.index
                        candidate.box_bottom_source_time = (
                            analysis.extreme_source.display_time
                        )

                    confirmed = replace(candidate)
                    reactions.append(confirmed)
                    if first_only:
                        return DetectionResult(
                            direction="bullish",
                            reactions=reactions,
                            resets=resets,
                            start_index=self.start_index,
                            end_index=self.end_index,
                        )
                    last_confirmed_bottom = confirmed.box_bottom
                    last_confirmed_first_idx = confirmed.first_idx
                    running_peak = candle.high
                    running_peak_src = candle.index
                    mode = "B"
                    state = "SCANNING"
                    candidate = None

                    reset_second = self.post_breakout_reset(
                        analysis, last_confirmed_bottom, candle
                    )
                    if reset_second is not None:
                        resets.append(
                            ResetEvent(
                                index=candle.index,
                                display_time=candle.display_time,
                                second_time=reset_second.display_time,
                                broken_level=last_confirmed_bottom,
                                from_first_idx=last_confirmed_first_idx,
                            )
                        )
                        last_confirmed_bottom = None
                        last_confirmed_first_idx = None
                        running_peak = None
                        running_peak_src = None
                        mode = "A"
                        state = "SCANNING"
                        leg_open_low = None
                        leg_just_started = True
                        anchor_red = candle if candle.tag == "RED" else None
                        anchor_red_origin = "reset" if candle.tag == "RED" else None
                        reset_context = candle
                        continue

                    if candle.tag == "RED":
                        candidate = Candidate(
                            first_idx=candle.index,
                            first_time=candle.display_time,
                            box_top_source_idx=candle.index,
                            box_top_source_time=candle.display_time,
                            box_top=running_peak,
                            box_bottom_source_idx=candle.index,
                            box_bottom_source_time=candle.display_time,
                            box_bottom=candle.low,
                            mode="B",
                        )
                        state = "WAITING"
                continue

            if mode == "A":
                if leg_just_started:
                    leg_open_low = candle.low
                    leg_just_started = False
                    previous_reset = reset_context
                    reset_context = None
                    if candle.tag == "RED":
                        if (
                            previous_reset is not None
                            and previous_reset.tag == "GREEN"
                            and candle.low >= previous_reset.low
                        ):
                            green_high, green_source = self.green_run_peak_before(
                                candle.index
                            )
                            if green_high >= candle.high:
                                box_top = green_high
                                box_top_source = green_source
                            else:
                                box_top = candle.high
                                box_top_source = candle
                            candidate = Candidate(
                                first_idx=candle.index,
                                first_time=candle.display_time,
                                box_top_source_idx=box_top_source.index,
                                box_top_source_time=box_top_source.display_time,
                                box_top=box_top,
                                box_bottom_source_idx=candle.index,
                                box_bottom_source_time=candle.display_time,
                                box_bottom=candle.low,
                                mode="A",
                                leg_boundary_value=leg_open_low,
                            )
                            state = "WAITING"
                        else:
                            anchor_red = candle
                            anchor_red_origin = "leg_open"
                    continue

                previous = self.candles[index - 1]
                passes = False
                box_top: Decimal | None = None
                box_top_source: Candle | None = None

                if previous.tag == "GREEN" and candle.tag == "RED":
                    if (
                        anchor_red is not None
                        and anchor_red_origin == "candidate_invalidation"
                        and previous.low < anchor_red.low
                        and candle.low < anchor_red.low
                    ):
                        anchor_red = None
                        anchor_red_origin = None

                    if anchor_red is not None:
                        passes = candle.low >= anchor_red.low
                    elif candle.low >= previous.low or candle.low >= leg_open_low:
                        passes = True

                    if passes:
                        green_high, green_source = self.green_run_peak_before(candle.index)
                        if green_high >= candle.high:
                            box_top = green_high
                            box_top_source = green_source
                        else:
                            box_top = candle.high
                            box_top_source = candle

                if passes:
                    assert box_top is not None and box_top_source is not None
                    candidate = Candidate(
                        first_idx=candle.index,
                        first_time=candle.display_time,
                        box_top_source_idx=box_top_source.index,
                        box_top_source_time=box_top_source.display_time,
                        box_top=box_top,
                        box_bottom_source_idx=candle.index,
                        box_bottom_source_time=candle.display_time,
                        box_bottom=candle.low,
                        mode="A",
                        anchor_idx=anchor_red.index if anchor_red else None,
                        anchor_value=anchor_red.low if anchor_red else None,
                        leg_boundary_value=leg_open_low,
                    )
                    state = "WAITING"
                elif candle.tag == "RED":
                    anchor_red = candle
                    anchor_red_origin = "scan"
                elif candle.tag in {"DOJI", "NEUTRAL"}:
                    anchor_red = None
                    anchor_red_origin = None
            else:
                if candle.tag == "RED":
                    box_top = candle.high
                    box_top_source_idx = candle.index
                    if running_peak is not None and running_peak >= box_top:
                        box_top = running_peak
                        box_top_source_idx = running_peak_src

                    bottom_start = (
                        box_top_source_idx + 1
                        if box_top_source_idx < candle.index
                        else candle.index
                    )
                    bottom, bottom_source = self.minimum_low(bottom_start, candle.index)
                    candidate = Candidate(
                        first_idx=candle.index,
                        first_time=candle.display_time,
                        box_top_source_idx=box_top_source_idx,
                        box_top_source_time=self.candles[
                            box_top_source_idx
                        ].display_time,
                        box_top=box_top,
                        box_bottom_source_idx=bottom_source.index,
                        box_bottom_source_time=bottom_source.display_time,
                        box_bottom=bottom,
                        mode="B",
                    )
                    state = "WAITING"

                if running_peak is None or candle.high > running_peak:
                    running_peak = candle.high
                    running_peak_src = candle.index

        if retain_initial:
            self._initial_cursor = _InitialLegCursor(
                self.end_index + 1, state, leg_open_low, leg_just_started,
                anchor_red, anchor_red_origin, candidate,
            )
        return DetectionResult(
            direction="bullish",
            reactions=reactions,
            resets=resets,
            start_index=self.start_index,
            end_index=self.end_index,
        )


```


### Ordinary Bearish adapter and public geometry projection

[`engine/pipeline/reaction_engine.py:728-885`](../../../pipeline/reaction_engine.py#L728)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:728-885 -->
```python
class BearishDetector(DetectorBase):
    """Execute the Bullish reference state machine in reflected coordinates.

    This is a coordinate adapter, not a second rule implementation. Both the
    initial Leg-Start and opposite-anchor queries use the same reference rules.
    Exact Decimal sign copying avoids context rounding during reflection.
    """

    def __init__(self, candles, one_second_candles, start_index, end_index):
        super().__init__(candles, one_second_candles, start_index, end_index)
        self.reference = BullishDetector(
            candles, one_second_candles, start_index, end_index,
        )
        # Time indexes are invariant under price reflection. Construct them
        # from the original rows; lazily transform OHLC only when consumed.
        # _ReflectedCandles caches each mirrored candle so repeated scans do
        # not re-allocate, while construction stays cheap (important because
        # _append_reaction builds a fresh BearishDetector per reaction).
        self.reference.candles = _reflected_view(candles)
        self.reference.seconds = _reflected_view(one_second_candles)
        self.reference.lower_index = ReflectedLowerTimeframeIndex(self.lower_index)

    def red_run_bottom_before(self, first_green_index):
        value, source = self.reference.green_run_peak_before(first_green_index)
        return value.copy_negate(), mirror_candle(source)

    def breakdown_analysis(self, candidate, breakdown_candle):
        return mirror_analysis(self.reference.breakout_analysis(
            mirror_candidate(candidate), mirror_candle(breakdown_candle),
        ))

    def invalidation_high_break_before_breakdown(self, candidate, candle):
        return self.reference.mode_a_invalidation_before_breakout(
            mirror_candidate(candidate), mirror_candle(candle),
        )

    def confirmed_reset_before_breakdown(self, candidate, candle, confirmed_top):
        return self.reference.confirmed_reset_before_breakout(
            mirror_candidate(candidate), mirror_candle(candle),
            confirmed_top.copy_negate(),
        )

    def post_breakdown_reset(self, analysis, box_top, breakdown_candle):
        result = self.reference.post_breakout_reset(
            mirror_analysis(analysis), box_top.copy_negate(),
            mirror_candle(breakdown_candle),
        )
        return mirror_candle(result) if result is not None else None

    def detect(self, *, first_only: bool = False) -> DetectionResult:
        result = self.reference.detect(first_only=first_only)
        return DetectionResult(
            direction="bearish",
            reactions=[mirror_candidate(candidate) for candidate in result.reactions],
            resets=[replace(reset, broken_level=reset.broken_level.copy_negate())
                    for reset in result.resets],
            start_index=result.start_index, end_index=result.end_index,
        )


def published_reaction_candidate(
    direction: str,
    candidate: Candidate,
    chronology: object,
) -> Candidate:
    """Return a presentation clone with Break-candle geometry frozen at confirmation.

    Detection/lifecycle ownership is intentionally not mutated here.  The public
    Reaction box must not include an opposite-edge extreme that happened later
    inside the same main Break candle after the Reaction had already confirmed.

    Main candles strictly before Break are fully eligible.  Only when the
    full-main-candle opposite extreme is owned by Break do we use one-second
    chronology to keep prices up to and including the first strict confirmation:

      Bullish -> published BoxBottom is the minimum eligible Low before the
                 first strict High > BoxTop breakout.
      Bearish -> published BoxTop is the maximum eligible High before the
                 first strict Low < BoxBottom breakdown.

    Equal extremes retain the earliest main-candle owner.  If lower-timeframe
    data cannot resolve the strict confirmation, preserve the detector geometry
    rather than guessing an intrabar order.
    """
    candles = chronology.candles
    one_second_candles = chronology.seconds
    published = replace(candidate)
    if candidate.break_idx is None:
        return published

    first_index = int(candidate.first_idx)
    break_index = int(candidate.break_idx)
    if first_index < 0 or break_index < first_index or break_index >= len(candles):
        return published

    break_candle = candles[break_index]
    timeframe = chronology.timeframe

    if direction == "bullish":
        # No Break-candle ownership -> the published full-range minimum was
        # already made before confirmation and is therefore chronology-safe.
        if int(candidate.box_bottom_source_idx) != break_index:
            return published
        value = candles[first_index].low
        source = candles[first_index]
        for index in range(first_index + 1, break_index):
            candle = candles[index]
            if candle.low < value:
                value, source = candle.low, candle
        threshold = candidate.box_top
    elif direction == "bearish":
        if int(candidate.box_top_source_idx) != break_index:
            return published
        value = candles[first_index].high
        source = candles[first_index]
        for index in range(first_index + 1, break_index):
            candle = candles[index]
            if candle.high > value:
                value, source = candle.high, candle
        threshold = candidate.box_bottom
    else:
        raise ValueError(f"Unsupported reaction direction: {direction}")

    lo, hi = chronology.lower_bounds(
        break_candle.timestamp, break_candle.timestamp + timeframe
    )
    confirmed = False

    for second in one_second_candles[lo:hi]:
        if direction == "bullish":
            if second.low < value:
                value = second.low
                source = break_candle
            if second.high > threshold:
                confirmed = True
                break
        else:
            if second.high > value:
                value = second.high
                source = break_candle
            if second.low < threshold:
                confirmed = True
                break

    if not confirmed:
        return published

    if direction == "bullish":
        published.box_bottom = value
        published.box_bottom_source_idx = source.index
        published.box_bottom_source_time = source.display_time
    else:
        published.box_top = value
        published.box_top_source_idx = source.index
        published.box_top_source_time = source.display_time
    return published


```


### Canonical Order stop, internal ownership, unified detector and live continuation

[`engine/pipeline/reaction_engine.py:1305-2907`](../../../pipeline/reaction_engine.py#L1305)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:1305-2907 -->
```python
    def canonical_order_stop(
        self,
        order_direction: str,
        reaction_number: int,
        reaction: object,
        opposite_reactions: Sequence[object],
        *,
        start_index: int = 0,
    ) -> tuple[Decimal, int, datetime]:
        """Return canonical opposite-Order stop provenance for S and E.

        Mode A owns the true leg head/floor from its anchor/context through
        Break inclusive. Mode B inherits the previous healthy opposite
        Reaction's semantic outer box edge. This is the single authoritative
        implementation used by every downstream behavior family.
        """
        if str(getattr(reaction, "mode")) == "A":
            first_index = int(getattr(reaction, "first_idx"))
            break_index = int(getattr(reaction, "break_idx"))
            anchor_index = getattr(reaction, "anchor_idx", None)
            scan_start = (
                max(start_index, int(anchor_index))
                if anchor_index is not None
                else max(start_index, first_index - 1)
            )
            context_tag = "GREEN" if order_direction == "bearish" else "RED"
            while (
                scan_start > start_index
                and getattr(self.candles[scan_start - 1], "tag") == context_tag
            ):
                scan_start -= 1

            attribute = "high" if order_direction == "bearish" else "low"
            source_index = scan_start
            level = _decimal_value(getattr(self.candles[source_index], attribute))
            for candle in self.candles[scan_start + 1 : break_index + 1]:
                candidate = _decimal_value(getattr(candle, attribute))
                better = (
                    candidate > level
                    if order_direction == "bearish"
                    else candidate < level
                )
                if better:
                    source_index = int(getattr(candle, "index"))
                    level = candidate
            return level, source_index, getattr(self.candles[source_index], "timestamp")

        if reaction_number <= 1:
            raise ValueError("Mode-B order reaction has no previous healthy reaction.")
        previous = opposite_reactions[reaction_number - 2]
        if order_direction == "bearish":
            source_index = int(getattr(previous, "box_top_source_idx"))
            return (
                _decimal_value(getattr(previous, "box_top")),
                source_index,
                getattr(self.candles[source_index], "timestamp"),
            )
        source_index = int(getattr(previous, "box_bottom_source_idx"))
        return (
            _decimal_value(getattr(previous, "box_bottom")),
            source_index,
            getattr(self.candles[source_index], "timestamp"),
        )


@dataclass(frozen=True, slots=True)
class _BehaviorReactionSpan:
    identity: tuple[int, int]
    first_time: datetime
    confirmed_at: datetime
    top: Decimal
    bottom: Decimal

    @classmethod
    def from_reaction(cls, direction, reaction, chronology):
        published = published_reaction_candidate(direction, reaction, chronology)
        first, end = int(reaction.first_idx), int(reaction.break_idx)
        return cls(
            (first, end), chronology.candles[first].timestamp,
            chronology.reaction_confirmation(direction, reaction),
            _decimal_value(published.box_top), _decimal_value(published.box_bottom),
        )

    def may_contain(self, inner: _BehaviorReactionSpan) -> bool:
        return (
            self.first_time < inner.first_time
            and self.confirmed_at >= inner.confirmed_at
            and self.top >= inner.top
            and self.bottom <= inner.bottom
        )

    def path_extremes(self, chronology: MarketChronology) -> tuple[Decimal, Decimal] | None:
        left = bisect.bisect_left(chronology.second_times, self.first_time)
        right = bisect.bisect_right(chronology.second_times, self.confirmed_at)
        if left >= right:
            return None
        minimum_low, _ = chronology.lower_index.range_minimum(left, right)
        maximum_high, _ = chronology.lower_index.range_maximum(left, right)
        return minimum_low, maximum_high

    def contains_path(self, extremes: tuple[Decimal, Decimal] | None) -> bool:
        return extremes is not None and self.bottom <= extremes[0] and self.top >= extremes[1]


def _apply_behavior_reaction_views(full_results, chronology, spans, blocked):

    behavior_results = {}
    number_maps = {}
    blocked_first_times = {"bullish": set(), "bearish": set()}
    for direction in ("bullish", "bearish"):
        full = full_results[direction]
        for number, (item, span) in enumerate(zip(full.reactions, spans[direction]), start=1):
            item.behavior_public_number = number
            item.behavior_public_box_top = span.top
            item.behavior_public_box_bottom = span.bottom
            item.behavior_confirmation_time = span.confirmed_at
            item.behavior_first_time = span.first_time
            item.behavior_internal = span.identity in blocked[direction]
        behavior_results[direction] = full
        number_maps[direction] = {
            number: number for number, _item in enumerate(full.reactions, start=1)
        }
        blocked_first_times[direction] = {
            chronology.candles[first_idx].timestamp for first_idx, _ in blocked[direction]
        }
    return behavior_results, number_maps, blocked, blocked_first_times


def build_behavior_reaction_views(
    full_results: dict[str, object],
    chronology: MarketChronology,
):
    """Mark true cross-direction Reaction interiors for downstream behavior."""
    spans = {
        direction: [
            _BehaviorReactionSpan.from_reaction(direction, reaction, chronology)
            for reaction in full_results[direction].reactions
        ]
        for direction in ("bullish", "bearish")
    }
    can_index = all(
        type(instant) is datetime and instant.tzinfo is None
        for direction_spans in spans.values()
        for span in direction_spans
        for instant in (span.first_time, span.confirmed_at)
    )
    blocked = {}
    for direction, inner_spans in spans.items():
        outer_spans = spans[opposite_direction(direction)]
        containment = (
            ChronologicalContainmentIndex(
                (outer.first_time, outer.confirmed_at, outer) for outer in outer_spans
            )
            if can_index else None
        )
        identities = set()
        for inner in inner_spans:
            extremes = None
            possible_owners = (
                outer_spans if containment is None
                else containment.enclosing(inner.first_time, inner.confirmed_at)
            )
            for outer in possible_owners:
                if not outer.may_contain(inner):
                    continue
                if extremes is None:
                    extremes = inner.path_extremes(chronology)
                    if extremes is None:
                        break
                if outer.contains_path(extremes):
                    identities.add(inner.identity)
                    break
        blocked[direction] = identities
    return _apply_behavior_reaction_views(full_results, chronology, spans, blocked)


@dataclass(frozen=True, slots=True)
class _LiveBehaviorReactionEntry:
    geometry: tuple
    span: _BehaviorReactionSpan
    extremes: tuple[Decimal, Decimal] | None


class LiveBehaviorReactionViews:
    """Keep established containment and re-evaluate pairs affected by an append.

    A new opposite-direction Reaction can enclose an already confirmed
    Reaction. Keep all successful owner pairs so removing a provisional
    outer Reaction cannot release an inner Reaction with another owner.
    """

    def __init__(self, full_results: dict[str, object], chronology: MarketChronology):
        self._entries = {"bullish": [], "bearish": []}
        self._matches = {"bullish": set(), "bearish": set()}
        self.update(full_results, chronology, first_dirty_main=0)

    def update(
        self, full_results: dict[str, object], chronology: MarketChronology,
        *, first_dirty_main: int,
    ):
        if not 0 <= first_dirty_main <= len(chronology.candles):
            raise ValueError("The changed market index is outside the current chronology.")
        entries = {}
        changed = {}
        for direction, old_entries in self._entries.items():
            entries[direction] = current = []
            changed[direction] = changed_positions = set()
            for position, reaction in enumerate(full_results[direction].reactions):
                geometry = (
                    reaction.first_idx, reaction.break_idx, reaction.intrabar_start,
                    str(reaction.box_top), reaction.box_top_source_idx,
                    str(reaction.box_bottom), reaction.box_bottom_source_idx,
                )
                old = old_entries[position] if position < len(old_entries) else None
                if old is not None and old.geometry == geometry and reaction.break_idx < first_dirty_main:
                    current.append(old)
                    continue
                span = _BehaviorReactionSpan.from_reaction(direction, reaction, chronology)
                entry = _LiveBehaviorReactionEntry(geometry, span, span.path_extremes(chronology))
                if entry != old:
                    changed_positions.add(position)
                current.append(entry)

        matches = {}
        blocked = {}
        for direction, inner_entries in entries.items():
            opposite = opposite_direction(direction)
            outer_entries = entries[opposite]
            inner_changed, outer_changed = changed[direction], changed[opposite]
            pairs = {
                (i, j) for i, j in self._matches[direction]
                if i < len(inner_entries) and i not in inner_changed
                and j < len(outer_entries) and j not in outer_changed
            }
            for i, inner in enumerate(inner_entries):
                possible_owners = range(len(outer_entries)) if i in inner_changed else outer_changed
                for j in possible_owners:
                    outer = outer_entries[j].span
                    if outer.may_contain(inner.span) and outer.contains_path(inner.extremes):
                        pairs.add((i, j))
            matches[direction] = pairs
            blocked[direction] = {inner_entries[i].span.identity for i, _ in pairs}

        spans = {direction: [item.span for item in current] for direction, current in entries.items()}
        result = _apply_behavior_reaction_views(full_results, chronology, spans, blocked)
        self._entries, self._matches = entries, matches
        return result


def directional_a_stop_order_finder(
    candles: Sequence[Candle],
    seconds: Sequence[Candle],
    direction: str,
):
    """Build the cached bounded opposite-Reaction resolver used after A stop."""
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    order_direction = opposite_direction(direction)
    first_tag = "GREEN" if order_direction == "bearish" else "RED"
    context_tag = "RED" if order_direction == "bearish" else "GREEN"
    cache: dict[tuple[int, int], Candidate | None] = {}
    detection_cache: dict[tuple[int, int], tuple[Candidate, ...]] = {}

    def find(gate_index: int, gate_event: datetime, end_index: int):
        key = (gate_index, end_index)
        if key in cache:
            return cache[key]
        first = next(
            (
                index
                for index in range(max(1, gate_index), end_index + 1)
                if candles[index].tag == first_tag
                and candles[index - 1].tag == context_tag
            ),
            None,
        )
        if first is None:
            cache[key] = None
            return None
        context = first - 1
        while context > 0 and candles[context - 1].tag == context_tag:
            context -= 1
        detection_key = (context, end_index)
        reactions = detection_cache.get(detection_key, ())
        order = next(
            (
                reaction
                for reaction in reactions
                if int(getattr(reaction, "first_idx")) >= gate_index
            ),
            None,
        )
        if order is None:
            result = UnifiedReactionDetector(
                candles, seconds, context, end_index, order_direction
            ).detect(stop_after_first_at_or_after=gate_index)
            reactions = tuple(result.reactions)
            detection_cache[detection_key] = reactions
            order = next(
                (
                    reaction
                    for reaction in reactions
                    if int(getattr(reaction, "first_idx")) >= gate_index
                ),
                None,
            )
        cache[key] = order
        return order

    return find


class UnifiedReactionDetector(DetectorBase):
    """Unified v9 directional post-Reset engine.

    The proven directional detectors supply only the initial Leg-Start. After
    that first confirmation this class owns Normal search and directional
    post-Reset continuation.  A Reset always searches for the first healthy
    reaction in the same direction as the requested/output leg; patterns in
    the opposite direction never gate or unlock that search.
    """

    def __init__(
        self,
        candles: Sequence[Candle],
        one_second_candles: Sequence[Candle],
        start_index: int,
        end_index: int,
        output_direction: str,
        *,
        initial_bullish_trend: bool = False,
        initial_bearish_trend: bool = False,
    ) -> None:
        super().__init__(candles, one_second_candles, start_index, end_index)
        self.output_direction = output_direction
        self.initial_bullish_trend = initial_bullish_trend
        self.initial_bearish_trend = initial_bearish_trend
        # Directional helpers are created lazily: a bullish-only run must not
        # pay the BearishDetector mirroring cost and vice versa.
        self._bull: BullishDetector | None = None
        self._bear: BearishDetector | None = None
        self.all_reactions: dict[str, list[Candidate]] = {
            "bullish": [],
            "bearish": [],
        }
        self.all_resets: dict[str, list[ResetEvent]] = {
            "bullish": [],
            "bearish": [],
        }
        self._geometry_after_reset_cache: dict[tuple, Candidate | None] = {}
        # Run-scoped performance caches. Order-gate geometry is queried many
        # times by iterative E/OrderAudit reconciliation with identical immutable
        # chronology and gate inputs. Cache raw geometry and clone on return so
        # callers retain the historical fresh-Candidate mutation semantics.
        self._order_gate_geometry_cache: dict[
            tuple[str, int, int, datetime | None], Candidate | None
        ] = {}
        self._live_checkpoint: _ReactionCheckpoint | None = None
        self._initial_cursor: _InitialLegCursor | _TrendLegCursor | None = None

    @property
    def bull(self) -> BullishDetector:
        if self._bull is None:
            self._bull = BullishDetector(
                self.candles, self.seconds, self.start_index, self.end_index
            )
        return self._bull

    @property
    def bear(self) -> BearishDetector:
        if self._bear is None:
            self._bear = BearishDetector(
                self.candles, self.seconds, self.start_index, self.end_index
            )
        return self._bear

    def _append_reaction(self, direction: str, candidate: Candidate) -> bool:
        # A confirmed adjacent opposite-direction Anchor may extend the outer
        # boundary, but it must never shrink the candidate's own box.
        opposite_anchor_is_confirmed = False
        if (
            candidate.break_idx is not None
            and candidate.anchor_idx is not None
            and candidate.anchor_idx + 1 == candidate.first_idx
            and self.all_resets[direction]
        ):
            reset_index = self.all_resets[direction][-1].index
            opposite_detector = (
                BullishDetector if direction == "bearish" else BearishDetector
            )(
                self.candles,
                self.seconds,
                reset_index,
                candidate.first_idx,
            )
            opposite_anchor_is_confirmed = any(
                reaction.break_idx == candidate.anchor_idx
                for reaction in opposite_detector.detect().reactions
            )

        if opposite_anchor_is_confirmed:
            anchor = self.candles[candidate.anchor_idx]
            first = self.candles[candidate.first_idx]
            if direction == "bearish":
                # A RED Leg-Start with a higher ceiling than FirstGreen owns
                # the leg boundary; FirstGreen must keep its own BoxBottom.
                if anchor.high <= first.high:
                    candidate.box_bottom = anchor.low
                    candidate.box_bottom_source_idx = anchor.index
                    candidate.box_bottom_source_time = anchor.display_time
            else:
                # Exact mirror: a GREEN Leg-Start whose floor is below
                # FirstRed owns the leg boundary; FirstRed keeps its BoxTop.
                if anchor.low >= first.low:
                    candidate.box_top = anchor.high
                    candidate.box_top_source_idx = anchor.index
                    candidate.box_top_source_time = anchor.display_time

        # Canonical confirmed-Reaction box ownership.  The directional
        # confirmation edge keeps the structure that discovered the Reaction:
        #   Bullish  -> BoxTop is the breakout edge.
        #   Bearish  -> BoxBottom is the breakdown edge.
        # The opposite edge belongs to First..exact-confirmation chronology.
        # Full main candles strictly before Break are eligible in full.  When
        # the Break candle itself owns the full-range opposite extreme, only
        # lower-timeframe prices up to and including the first strict
        # confirmation event may contribute.  Post-confirmation remainder
        # prices can never retroactively rewrite the Reaction/Order box.
        if candidate.break_idx is not None:
            first_index = int(candidate.first_idx)
            break_index = int(candidate.break_idx)
            break_candle = self.candles[break_index]
            if direction == "bullish":
                bottom, bottom_source = self.minimum_low(first_index, break_index)
                candidate.box_bottom = bottom
                candidate.box_bottom_source_idx = bottom_source.index
                candidate.box_bottom_source_time = bottom_source.display_time
                if bottom_source.index == break_index:
                    analysis = self.bull.breakout_analysis(candidate, break_candle)
                    if analysis is not None:
                        candidate.box_bottom = analysis.extreme
                        candidate.box_bottom_source_idx = analysis.extreme_source.index
                        candidate.box_bottom_source_time = analysis.extreme_source.display_time
            else:
                top, top_source = self.maximum_high(first_index, break_index)
                candidate.box_top = top
                candidate.box_top_source_idx = top_source.index
                candidate.box_top_source_time = top_source.display_time
                if top_source.index == break_index:
                    analysis = self.bear.breakdown_analysis(candidate, break_candle)
                    if analysis is not None:
                        candidate.box_top = analysis.extreme
                        candidate.box_top_source_idx = analysis.extreme_source.index
                        candidate.box_top_source_time = analysis.extreme_source.display_time

        self.all_reactions[direction].append(replace(candidate))
        return True

    def _append_reset(
        self,
        direction: str,
        candle: Candle,
        level: Decimal,
        first_idx: int,
        second_time: str | None = None,
    ) -> None:
        self.all_resets[direction].append(
            ResetEvent(
                index=candle.index,
                display_time=candle.display_time,
                second_time=second_time,
                broken_level=level,
                from_first_idx=first_idx,
            )
        )

    def _refine(
        self, direction: str, candidate: Candidate, candle: Candle
    ) -> IntrabarAnalysis | None:
        helper = self.bull if direction == "bullish" else self.bear
        analysis = (
            helper.breakout_analysis(candidate, candle)
            if direction == "bullish"
            else helper.breakdown_analysis(candidate, candle)
        )
        if analysis is None:
            return None
        if direction == "bullish" and candidate.box_bottom_source_idx == candle.index:
            candidate.box_bottom = analysis.extreme
            candidate.box_bottom_source_idx = analysis.extreme_source.index
            candidate.box_bottom_source_time = analysis.extreme_source.display_time
        if direction == "bearish" and candidate.box_top_source_idx == candle.index:
            candidate.box_top = analysis.extreme
            candidate.box_top_source_idx = analysis.extreme_source.index
            candidate.box_top_source_time = analysis.extreme_source.display_time
        return analysis

    def _candidate_from_confirmation_remainder(
        self,
        direction: str,
        confirmed: Candidate,
        candle: Candle,
        analysis: IntrabarAnalysis | None,
    ) -> Candidate | None:
        """Reuse a correctly colored confirmation candle for the next reaction."""
        required_tag = "RED" if direction == "bullish" else "GREEN"
        if candle.tag != required_tag or analysis is None:
            return None

        # The exact confirmation event splits the Break candle into two
        # ownership phases.  If its remainder strictly breaks the confirmed
        # opposite edge, that main candle belongs to Reset and cannot also be
        # reused as the First of the next Normal reaction.  ``analysis.extreme``
        # is the exact-confirmation opposite edge for both directions.
        remainder_start = analysis.event_second.timestamp + timedelta(microseconds=1)
        remainder_end = candle.timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, remainder_start)
        right = bisect.bisect_left(self.second_times, remainder_end)
        if direction == "bullish":
            if self.lower_index.first_less(left, right, analysis.extreme) is not None:
                return None
        else:
            if self.lower_index.first_greater(left, right, analysis.extreme) is not None:
                return None
        # Normal Search uses the entire confirmation candle as its next First.
        candle_start = candle.timestamp
        seconds = list(self.seconds_between(candle_start, candle_start + self.timeframe))
        if not seconds:
            return None
        if direction == "bullish":
            top_second = max(seconds, key=lambda item: (item.high, -item.timestamp.timestamp()))
            bottom_second = min(seconds, key=lambda item: (item.low, item.timestamp))
        else:
            bottom_second = min(seconds, key=lambda item: (item.low, item.timestamp))
            top_second = max(seconds, key=lambda item: (item.high, -item.timestamp.timestamp()))
        return Candidate(
            first_idx=candle.index,
            first_time=candle.display_time,
            box_top_source_idx=candle.index,
            box_top_source_time=candle.display_time,
            box_top=top_second.high,
            box_bottom_source_idx=candle.index,
            box_bottom_source_time=candle.display_time,
            box_bottom=bottom_second.low,
            mode="B",
            intrabar_start=candle_start,
        )

    def _first_initial(
        self, direction: str, *, initial_cursor: _InitialLegCursor | _TrendLegCursor | None = None,
        retain_initial: bool = False,
    ) -> Candidate | None:
        if retain_initial:
            is_trend_start = (
                self.initial_bullish_trend if direction == "bullish" else self.initial_bearish_trend
            )
            if is_trend_start:
                assert initial_cursor is None or isinstance(initial_cursor, _TrendLegCursor)
                return self._first_trend_reaction(direction, initial=initial_cursor, retain_initial=True)
            assert initial_cursor is None or isinstance(initial_cursor, _InitialLegCursor)
            helper = self.bull if direction == "bullish" else self.bear.reference
            result = helper._scan(first_only=True, initial=initial_cursor, retain_initial=True)
            self._initial_cursor = helper._initial_cursor
            if not result.reactions:
                return None
            candidate = result.reactions[0]
            return replace(candidate) if direction == "bullish" else mirror_candidate(candidate)
        if direction == "bullish" and self.initial_bullish_trend:
            return self._first_bullish_trend_reaction()
        if direction == "bearish" and self.initial_bearish_trend:
            return self._first_trend_reaction("bearish")
        initial_result = (
            self.bull.detect(first_only=True)
            if direction == "bullish"
            else self.bear.detect(first_only=True)
        )
        return (
            replace(initial_result.reactions[0])
            if initial_result.reactions
            else None
        )

    def _first_bullish_trend_reaction(self) -> Candidate | None:
        """Keep the existing bullish bootstrap entry point."""
        return self._first_trend_reaction("bullish")

    def _first_trend_reaction(
        self, direction: str, *, initial: _TrendLegCursor | None = None,
        retain_initial: bool = False,
    ) -> Candidate | None:
        """Bootstrap only the first Reaction of a newly isolated regime.

        The boundary candle is eligible as First without an earlier context.
        No previous leg/Reset boundary can invalidate this initial search.
        Confirmation refinement and all later Reset handling remain native.
        """
        if self.start_index > self.end_index:
            return None
        bullish = direction == "bullish"
        fixed_source = initial.fixed_source if initial is not None else self.candles[self.start_index]
        candidate = replace(initial.candidate) if initial is not None and initial.candidate is not None else None
        first_index = initial.next_index if initial is not None else self.start_index
        for index in range(first_index, self.end_index + 1):
            candle = self.candles[index]
            if candidate is None:
                if ((candle.high > fixed_source.high) if bullish
                        else (candle.low < fixed_source.low)):
                    fixed_source = candle
                if candle.tag == ("RED" if bullish else "GREEN"):
                    top_source = fixed_source if bullish else candle
                    bottom_source = candle if bullish else fixed_source
                    candidate = Candidate(
                        first_idx=index, first_time=candle.display_time,
                        box_top_source_idx=top_source.index,
                        box_top_source_time=top_source.display_time,
                        box_top=top_source.high,
                        box_bottom_source_idx=bottom_source.index,
                        box_bottom_source_time=bottom_source.display_time,
                        box_bottom=bottom_source.low, mode="A",
                        leg_boundary_value=(self.candles[self.start_index].low if bullish
                                            else self.candles[self.start_index].high),
                    )
                continue
            if bullish and candle.low < candidate.box_bottom:
                candidate.box_bottom = candle.low
                candidate.box_bottom_source_idx = index
                candidate.box_bottom_source_time = candle.display_time
            elif not bullish and candle.high > candidate.box_top:
                candidate.box_top = candle.high
                candidate.box_top_source_idx = index
                candidate.box_top_source_time = candle.display_time
            if ((candle.high > candidate.box_top) if bullish
                    else (candle.low < candidate.box_bottom)):
                candidate.break_idx = index
                candidate.break_time = candle.display_time
                self._refine(direction, candidate, candle)
                return candidate
        if retain_initial:
            self._initial_cursor = _TrendLegCursor(self.end_index + 1, fixed_source, candidate)
        return None


    def _first_direct_same_direction_after_reset(
        self, direction: str, reset_index: int
    ) -> Candidate | None:
        """Return the first structurally owned reaction after Reset.

        The earliest eligible candidate owns the evolving leg until it either
        confirms or its outer leg boundary is strictly crossed. A nested local
        pattern cannot confirm while that owner is unresolved. If the boundary
        breaks first, restart strictly after that event. Bearish is the exact
        price/color mirror of Bullish.
        """
        return self._direct_reset_search(direction, reset_index)[0]

    def _direct_reset_search(
        self, direction: str, reset_index: int,
    ) -> tuple[Candidate | None, bool]:
        """Report whether a bounded result can still be displaced by a later row."""
        context_tag = "GREEN" if direction == "bullish" else "RED"
        first_tag = "RED" if direction == "bullish" else "GREEN"
        blocked_through = reset_index
        has_earlier_pending = False

        for first_index in range(reset_index + 1, self.end_index + 1):
            first = self.candles[first_index]
            if first_index <= blocked_through:
                continue
            if first.tag != first_tag or self.candles[first_index - 1].tag != context_tag:
                continue

            candidate = self._build_direct_candidate(
                direction, reset_index, first_index
            )
            if candidate is None:
                continue
            confirmed, invalidation_index = self._scan_direct_candidate(
                direction, candidate, self.end_index
            )
            if confirmed is not None:
                return confirmed, has_earlier_pending
            if invalidation_index is None:
                has_earlier_pending = True
                continue
            blocked_through = invalidation_index

        return None, True

    def _first_geometry_after_reset(
        self, direction: str, reset_index: int, end_index: int | None = None,
    ) -> Candidate | None:
        """Return the first complete raw Reaction geometry after a boundary.

        This bounded search intentionally ignores normal Reset/invalidation
        acceptance.  It is a geometry-only primitive: First/box/Break structure
        may be used as evidence even when normal Reaction lifecycle rules would
        later Reset or suppress that structure.
        """
        _lim = self.end_index if end_index is None else min(end_index, self.end_index)
        _ck = (direction, reset_index, _lim)
        if _ck in self._geometry_after_reset_cache:
            _cached = self._geometry_after_reset_cache[_ck]
            return replace(_cached) if _cached is not None else None
        first_tag = "RED" if direction == "bullish" else "GREEN"
        context_tag = "GREEN" if direction == "bullish" else "RED"
        limit = self.end_index if end_index is None else min(end_index, self.end_index)
        for first_index in range(reset_index + 1, limit + 1):
            if (
                self.candles[first_index].tag != first_tag
                or self.candles[first_index - 1].tag != context_tag
            ):
                continue
            candidate = self._build_direct_candidate(
                direction, reset_index, first_index
            )
            if candidate is None:
                continue
            for scan in range(first_index + 1, limit + 1):
                candle = self.candles[scan]
                if direction == "bullish":
                    if candle.low < candidate.box_bottom:
                        candidate.box_bottom = candle.low
                        candidate.box_bottom_source_idx = candle.index
                        candidate.box_bottom_source_time = candle.display_time
                    if candle.high > candidate.box_top:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        self._refine(direction, candidate, candle)
                        return candidate
                else:
                    if candle.high > candidate.box_top:
                        candidate.box_top = candle.high
                        candidate.box_top_source_idx = candle.index
                        candidate.box_top_source_time = candle.display_time
                    if candle.low < candidate.box_bottom:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        self._refine(direction, candidate, candle)
                        return candidate
        return None

    def first_geometry_after_reset(
        self, direction: str, reset_index: int, end_index: int
    ) -> Candidate | None:
        """Public lifecycle API for post-Reset geometry discovery."""
        return self._first_geometry_after_reset(direction, reset_index, end_index)


    def _reaction_break_indices(self, direction: str) -> list[int]:
        """Cached ascending `break_idx` values mirroring `all_reactions[direction]`.

        `all_reactions[direction]` is append-only and strictly non-decreasing
        in `break_idx`, so this index list can be reused via bisect instead of
        rescanning the full reaction history on every gate lookup.
        """
        reactions = self.all_reactions[direction]
        cached = self._reaction_break_index_cache.get(direction)
        if cached is not None and cached[0] == len(reactions):
            return cached[1]
        indices = [int(reaction.break_idx) for reaction in reactions]
        self._reaction_break_index_cache[direction] = (len(reactions), indices)
        return indices

    def first_order_reaction_after_gate(
        self,
        direction: str,
        gate_index: int,
        end_index: int | None = None,
        gate_event_time: datetime | None = None,
    ) -> Candidate | None:
        """Return direct Order_A geometry from continuous Reaction context."""
        limit = self.end_index if end_index is None else min(end_index, self.end_index)
        if gate_index < self.start_index or gate_index >= limit:
            return None
        cache_key = (direction, gate_index, limit, gate_event_time)
        if cache_key in self._order_gate_geometry_cache:
            cached = self._order_gate_geometry_cache[cache_key]
            return copy(cached) if cached is not None else None

        def cache_result(result: Candidate | None) -> Candidate | None:
            # The cache is run-scoped and bounded. FIFO eviction is sufficient
            # because cache order never participates in trading semantics.
            if len(self._order_gate_geometry_cache) >= _ORDER_GATE_CACHE_MAX_ENTRIES:
                oldest = next(iter(self._order_gate_geometry_cache))
                del self._order_gate_geometry_cache[oldest]
            self._order_gate_geometry_cache[cache_key] = (
                copy(result) if result is not None else None
            )
            return result

        def confirmed_no_later_than_gate(reaction: Candidate) -> bool:
            break_index = int(reaction.break_idx)
            if break_index < gate_index or gate_event_time is None:
                return break_index <= gate_index
            if break_index > gate_index:
                return False
            break_candle = self.candles[break_index]
            start = reaction.intrabar_start or break_candle.timestamp
            end = break_candle.timestamp + self.timeframe
            level = reaction.box_bottom if direction == "bearish" else reaction.box_top
            for lower in self.seconds_between(start, end):
                crossed = (
                    lower.low < level
                    if direction == "bearish"
                    else lower.high > level
                )
                if crossed:
                    return lower.timestamp <= gate_event_time
            return break_candle.timestamp <= gate_event_time

        reactions = self.all_reactions[direction]
        break_indices = self._reaction_break_indices(direction)
        # `break_indices` is non-decreasing and duplicate-free for this
        # engine's reaction stream. Keep only the owning position instead of
        # allocating the complete historical prefix on every gate lookup.
        cut = bisect.bisect_left(break_indices, gate_index)
        owner_position = cut - 1
        if cut < len(reactions) and break_indices[cut] == gate_index:
            if confirmed_no_later_than_gate(reactions[cut]):
                owner_position = cut
        search_start = gate_index + 1
        if owner_position < 0:
            result = self._earliest_confirmed_geometry(
                direction, search_start, limit
            )
            if result is not None:
                result.order_gate_decision = "no-history"
            return cache_result(result)

        owner = reactions[owner_position]
        boundary_end = max(int(owner.first_idx), gate_index - 1)
        gate = self.candles[gate_index]
        if direction == "bearish":
            outer_boundary, _ = self.maximum_high(
                int(owner.first_idx), boundary_end
            )
            gate_boundary = gate.low
        else:
            outer_boundary, _ = self.minimum_low(
                int(owner.first_idx), boundary_end
            )
            gate_boundary = gate.high

        event_start = gate_event_time or gate.timestamp
        event_end = self.candles[limit].timestamp + self.timeframe
        left = bisect.bisect_left(self.second_times, event_start)
        right = bisect.bisect_left(self.second_times, event_end)
        if left >= right:
            return cache_result(None)
        if direction == "bearish":
            outer_position = self.lower_index.first_greater(
                left, right, outer_boundary
            )
            gate_position = self.lower_index.first_less(
                left, right, gate_boundary
            )
        else:
            outer_position = self.lower_index.first_less(
                left, right, outer_boundary
            )
            gate_position = self.lower_index.first_greater(
                left, right, gate_boundary
            )
        if outer_position is None and gate_position is None:
            return cache_result(None)
        # Legacy loop checks the outer/restart predicate first inside each
        # lower-timeframe candle, so restart owns an exact-position tie.
        restart = outer_position is not None and (
            gate_position is None or outer_position <= gate_position
        )
        decision_position = outer_position if restart else gate_position
        assert decision_position is not None
        decision_time = self.second_times[decision_position]
        decision_kind = "restart" if restart else "continue"
        if decision_kind == "restart":
            source = self.main_source_for_time(decision_time)
            if source is None:
                return cache_result(None)
            search_start = int(source.index) + 1
        if search_start > limit:
            return cache_result(None)
        result = self._earliest_confirmed_geometry(
            direction, search_start, limit
        )
        if result is not None:
            result.order_gate_decision = decision_kind
            if decision_kind == "continue" and (
                result.anchor_idx is None or result.anchor_value is None
            ):
                # The gate-bounded geometry already carries the true current
                # forming-leg anchor when one was discovered.  Never overwrite
                # that provenance with an older Reset.  Reconstruction is only
                # a fallback for geometry that genuinely has no anchor.
                prior_resets = [
                    item for item in self.all_resets[direction]
                    if item.index < int(result.first_idx)
                ]
                if prior_resets:
                    reset_index = max(item.index for item in prior_resets)
                    if direction == "bullish":
                        boundary, source = self.minimum_low(
                            reset_index, int(result.first_idx) - 1
                        )
                    else:
                        boundary, source = self.maximum_high(
                            reset_index, int(result.first_idx) - 1
                        )
                    result.anchor_idx = source.index
                    result.anchor_value = boundary
                    result.leg_boundary_value = boundary
        return cache_result(result)

    def _earliest_confirmed_geometry(
        self, direction: str, start_index: int, end_index: int | None = None,
    ) -> Candidate | None:
        """Return the geometry whose strict confirmation occurs first.

        Multiple First candidates may overlap. Order-gender chronology belongs
        to the structure that completes first, not necessarily to the oldest
        still-unconfirmed First candle.
        """
        first_tag = "RED" if direction == "bullish" else "GREEN"
        context_tag = "GREEN" if direction == "bullish" else "RED"
        limit = self.end_index if end_index is None else min(end_index, self.end_index)
        active: list[Candidate] = []
        reset_index = max(self.start_index, start_index - 1)
        for scan in range(start_index, limit + 1):
            candle = self.candles[scan]
            if (
                scan > reset_index
                and candle.tag == first_tag
                and self.candles[scan - 1].tag == context_tag
            ):
                candidate = self._build_direct_candidate(
                    direction, reset_index, scan
                )
                if candidate is not None:
                    active.append(candidate)

            confirmed: list[Candidate] = []
            survivors: list[Candidate] = []
            for candidate in active:
                if scan <= candidate.first_idx:
                    survivors.append(candidate)
                    continue

                # Order geometry is still Reaction geometry.  A candidate that
                # strictly loses the floor/ceiling of the leg that owns it
                # before confirmation is dead; a later breakout/breakdown must
                # never resurrect that invalid structure as an Order Reaction.
                # When invalidation and confirmation compete inside one main
                # candle, the shared lower-timeframe resolver preserves exact
                # chronology (and invalidation-first on a finest-event tie).
                if self._owner_boundary_before_confirmation(
                    direction, candidate, candle
                ):
                    continue

                if direction == "bullish":
                    if candle.low < candidate.box_bottom:
                        candidate.box_bottom = candle.low
                        candidate.box_bottom_source_idx = candle.index
                        candidate.box_bottom_source_time = candle.display_time
                    if candle.high > candidate.box_top:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        self._refine(direction, candidate, candle)
                        confirmed.append(candidate)
                        continue
                else:
                    if candle.high > candidate.box_top:
                        candidate.box_top = candle.high
                        candidate.box_top_source_idx = candle.index
                        candidate.box_top_source_time = candle.display_time
                    if candle.low < candidate.box_bottom:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        self._refine(direction, candidate, candle)
                        confirmed.append(candidate)
                        continue
                survivors.append(candidate)
            active = survivors
            if confirmed:
                return min(confirmed, key=lambda item: item.first_idx)
        return None

    def _build_direct_candidate(
        self, direction: str, reset_index: int, first_index: int
    ) -> Candidate | None:
        context_tag = "GREEN" if direction == "bullish" else "RED"
        first_tag = "RED" if direction == "bullish" else "GREEN"
        first = self.candles[first_index]
        if (
            first_index <= reset_index
            or first.tag != first_tag
            or self.candles[first_index - 1].tag != context_tag
        ):
            return None

        context_start = first_index - 1
        while (
            context_start - 1 >= reset_index
            and self.candles[context_start - 1].tag == context_tag
        ):
            context_start -= 1
        local_start = context_start
        while (
            local_start - 1 >= reset_index
            and self.candles[local_start - 1].tag == first_tag
        ):
            local_start -= 1

        if direction == "bullish":
            local_floor, _ = self.minimum_low(local_start, first_index - 1)
            if first.low < local_floor:
                return None
            box_top, top_source = self.maximum_high(context_start, first_index)
            leg_boundary, leg_source = self.minimum_low(
                reset_index, first_index - 1
            )
            return Candidate(
                first_index, first.display_time,
                top_source.index, top_source.display_time, box_top,
                first_index, first.display_time, first.low,
                mode="A", anchor_idx=leg_source.index,
                anchor_value=leg_boundary, leg_boundary_value=leg_boundary,
            )

        local_ceiling, _ = self.maximum_high(local_start, first_index - 1)
        if first.high > local_ceiling:
            return None
        box_bottom, bottom_source = self.minimum_low(context_start, first_index)
        leg_boundary, leg_source = self.maximum_high(
            reset_index, first_index - 1
        )
        return Candidate(
            first_index, first.display_time,
            first_index, first.display_time, first.high,
            bottom_source.index, bottom_source.display_time, box_bottom,
            mode="A", anchor_idx=leg_source.index,
            anchor_value=leg_boundary, leg_boundary_value=leg_boundary,
        )


    def _scan_direct_candidate(
        self, direction: str, candidate: Candidate, stop_index: int
    ) -> tuple[Candidate | None, int | None]:
        for scan in range(candidate.first_idx + 1, stop_index + 1):
            candle = self.candles[scan]
            confirms = (
                candle.high > candidate.box_top
                if direction == "bullish"
                else candle.low < candidate.box_bottom
            )
            invalidates = self._owner_boundary_before_confirmation(
                direction, candidate, candle
            )
            if invalidates:
                return None, scan
            if direction == "bullish" and candle.low < candidate.box_bottom:
                candidate.box_bottom = candle.low
                candidate.box_bottom_source_idx = candle.index
                candidate.box_bottom_source_time = candle.display_time
            if direction == "bearish" and candle.high > candidate.box_top:
                candidate.box_top = candle.high
                candidate.box_top_source_idx = candle.index
                candidate.box_top_source_time = candle.display_time
            if confirms:
                candidate.break_idx = scan
                candidate.break_time = candle.display_time
                self._refine(direction, candidate, candle)
                return candidate, None
        return None, None

    def _owner_boundary_before_confirmation(
        self, direction: str, candidate: Candidate, candle: Candle
    ) -> bool:
        """Return whether structural alignment is lost before confirmation.

        A Bearish Leg-Start Top must not rise above its outer ceiling.
        A Bullish Leg-Start Bottom must not fall below its outer floor.
        Equality preserves the unresolved candidate. If a strict invalidation
        competes with confirmation in the same main candle, ordered one-second
        data decides which event occurred first.
        """
        boundary = candidate.leg_boundary_value
        if boundary is None:
            return False

        if direction == "bullish":
            reaches_boundary = candle.low < boundary
            confirms = candle.high > candidate.box_top
        else:
            reaches_boundary = candle.high > boundary
            confirms = candle.low < candidate.box_bottom
        if not reaches_boundary:
            return False
        if not confirms:
            return True

        end = candle.timestamp + self.timeframe
        for second in self.seconds_between(candle.timestamp, end):
            if direction == "bullish":
                if second.low < boundary:
                    return True
                if second.high > candidate.box_top:
                    return False
            else:
                if second.high > boundary:
                    return True
                if second.low < candidate.box_bottom:
                    return False
        return True


    def _result(self) -> DetectionResult:
        return DetectionResult(
            direction=self.output_direction,
            reactions=self.all_reactions[self.output_direction],
            resets=self.all_resets[self.output_direction],
            start_index=self.start_index,
            end_index=self.end_index,
        )

    def detect(
        self, *, stop_after_first_at_or_after: int | None = None
    ) -> DetectionResult:
        return self._detect(stop_after_first_at_or_after, retain_cursor=False)

    def _detect(
        self, stop_after_first_at_or_after: int | None, *, retain_cursor: bool,
        initial_cursor: _InitialLegCursor | _TrendLegCursor | None = None,
    ) -> DetectionResult:
        direction = self.output_direction
        initial = (
            self._first_initial(direction, initial_cursor=initial_cursor, retain_initial=True)
            if retain_cursor else self._first_initial(direction)
        )
        if initial is None:
            return DetectionResult(
                direction=direction,
                reactions=[],
                resets=[],
                start_index=self.start_index,
                end_index=self.end_index,
            )
        self._append_reaction(direction, initial)
        if (
            stop_after_first_at_or_after is not None
            and initial.first_idx >= stop_after_first_at_or_after
        ):
            return self._result()
        previous = initial
        index = initial.break_idx + 1
        running_value = (
            self.candles[initial.break_idx].high
            if direction == "bullish"
            else self.candles[initial.break_idx].low
        )
        running_source = initial.break_idx
        candidate: Candidate | None = None
        initial_break_candle = self.candles[initial.break_idx]
        initial_helper = self.bull if direction == "bullish" else self.bear
        initial_analysis = (
            initial_helper.breakout_analysis(initial, initial_break_candle)
            if direction == "bullish"
            else initial_helper.breakdown_analysis(initial, initial_break_candle)
        )
        # Exact-confirmation geometry owns the post-confirmation remainder in
        # both directions. ``_append_reaction`` may later expand the public
        # opposite edge with the complete Break main candle, but that later
        # presentation geometry must never erase a Reset that occurred after
        # exact confirmation inside the same candle.
        initial_reset_level = (
            initial_analysis.extreme
            if initial_analysis is not None
            else (initial.box_bottom if direction == "bullish" else initial.box_top)
        )
        initial_reset_second = (
            initial_helper.post_breakout_reset(
                initial_analysis, initial_reset_level, initial_break_candle
            )
            if direction == "bullish"
            else initial_helper.post_breakdown_reset(
                initial_analysis, initial_reset_level, initial_break_candle
            )
        )
        pending_reset_index = (
            initial.break_idx if initial_reset_second is not None else None
        )
        if initial_reset_second is not None:
            self._append_reset(
                direction,
                initial_break_candle,
                initial_reset_level,
                initial.first_idx,
                initial_reset_second.display_time,
            )
        else:
            # Initial confirmation opens the same Normal-search handoff as
            # every later confirmed Reaction. Reuse the shared confirmation-
            # candle candidate rule so an eligible same-candle First is not
            # lost merely because this was the first Reaction of the run.
            candidate = self._candidate_from_confirmation_remainder(
                direction, initial, initial_break_candle, initial_analysis
            )

        return self._scan_normal(
            _NormalReactionCursor(index, previous, candidate, running_value, running_source, pending_reset_index),
            stop_after_first_at_or_after, retain_cursor=retain_cursor,
        )

    def _scan_normal(
        self, cursor: _NormalReactionCursor, stop_after_first_at_or_after: int | None,
        *, retain_cursor: bool,
    ) -> DetectionResult:
        direction = self.output_direction
        index = cursor.next_index
        previous = cursor.previous
        candidate = cursor.candidate
        running_value = cursor.running_value
        running_source = cursor.running_source
        pending_reset_index = cursor.pending_reset_index
        earliest_open = None
        while index <= self.end_index:
            candle = self.candles[index]
            reset = pending_reset_index is not None or (
                candle.low < previous.box_bottom
                if direction == "bullish"
                else candle.high > previous.box_top
            )
            candidate_break = candidate is not None and (
                candle.high > candidate.box_top
                if direction == "bullish"
                else candle.low < candidate.box_bottom
            )
            if reset and candidate_break:
                if direction == "bullish":
                    reset = self.bull.confirmed_reset_before_breakout(
                        candidate, candle, previous.box_bottom
                    )
                else:
                    reset = self.bear.confirmed_reset_before_breakdown(
                        candidate, candle, previous.box_top
                    )
            if reset:
                reset_index = (
                    pending_reset_index
                    if pending_reset_index is not None
                    else index
                )
                reset_candle = self.candles[reset_index]
                if retain_cursor and earliest_open is None:
                    before_reset = _ReactionCheckpoint(
                        _NormalReactionCursor(
                            index, replace(previous), replace(candidate) if candidate is not None else None,
                            running_value, running_source, pending_reset_index,
                        ),
                        len(self.all_reactions[direction]), len(self.all_resets[direction]),
                    )
                else:
                    before_reset = None
                pending_reset_index = None
                level = previous.box_bottom if direction == "bullish" else previous.box_top
                already_recorded = (
                    self.all_resets[direction]
                    and self.all_resets[direction][-1].from_first_idx
                    == previous.first_idx
                )
                if not already_recorded:
                    self._append_reset(
                        direction, reset_candle, level, previous.first_idx
                    )
                # A Reset reopens the ordinary same-direction ownership gate.
                # The geometric relaxation belongs only to the cross-direction
                # structural/E path and must not relabel every normal Reset.
                if before_reset is not None:
                    direct_candidate, still_open = self._direct_reset_search(direction, reset_index)
                    if still_open:
                        earliest_open = before_reset
                else:
                    direct_candidate = self._first_direct_same_direction_after_reset(direction, reset_index)
                # Both paths are valid interpretations of the same requested-
                # direction restart. The chronologically first confirmation
                # wins; a later Anchor-based candidate must never hide an
                # already complete direct post-Reset color sequence.
                structural = direct_candidate
                if structural is None or structural.break_idx is None:
                    break
                structural.mode = "A"
                structural.cross_direction_origin = False
                structural.cross_direction_chain_owner = False
                if not self._append_reaction(direction, structural):
                    candidate = None
                    index = structural.break_idx + 1
                    pending_reset_index = structural.break_idx
                    continue
                if (
                    stop_after_first_at_or_after is not None
                    and structural.first_idx >= stop_after_first_at_or_after
                ):
                    return self._result()
                previous = structural
                index = structural.break_idx + 1
                running_value = (
                    self.candles[structural.break_idx].high
                    if direction == "bullish"
                    else self.candles[structural.break_idx].low
                )
                running_source = structural.break_idx
                break_candle = self.candles[structural.break_idx]
                helper = self.bull if direction == "bullish" else self.bear
                analysis = (
                    helper.breakout_analysis(structural, break_candle)
                    if direction == "bullish"
                    else helper.breakdown_analysis(structural, break_candle)
                )
                reset_level = (
                    analysis.extreme
                    if analysis is not None
                    else (
                        structural.box_bottom
                        if direction == "bullish"
                        else structural.box_top
                    )
                )
                post_reset_second = (
                    helper.post_breakout_reset(
                        analysis, reset_level, break_candle
                    )
                    if direction == "bullish"
                    else helper.post_breakdown_reset(
                        analysis, reset_level, break_candle
                    )
                )
                if post_reset_second is not None:
                    self._append_reset(
                        direction,
                        break_candle,
                        reset_level,
                        structural.first_idx,
                        post_reset_second.display_time,
                    )
                    # The confirmation candle has already reset the reaction
                    # after its exact intrabar confirmation. Its remainder
                    # cannot seed a Normal successor. Restart from the next
                    # main candle as a fresh Leg-Start search.
                    candidate = None
                    pending_reset_index = structural.break_idx
                else:
                    candidate = self._candidate_from_confirmation_remainder(
                        direction, structural, break_candle, analysis
                    )
                continue

            if candidate is not None:
                if direction == "bullish":
                    if candle.low < candidate.box_bottom:
                        candidate.box_bottom = candle.low
                        candidate.box_bottom_source_idx = candle.index
                        candidate.box_bottom_source_time = candle.display_time
                    if candle.high > candidate.box_top:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        analysis = self._refine(direction, candidate, candle)
                        reset_level = (
                            analysis.extreme if analysis is not None else candidate.box_bottom
                        )
                        post_reset_second = self.bull.post_breakout_reset(
                            analysis, reset_level, candle
                        )
                        self._append_reaction(direction, candidate)
                        if (
                            stop_after_first_at_or_after is not None
                            and candidate.first_idx >= stop_after_first_at_or_after
                        ):
                            return self._result()
                        previous = replace(candidate)
                        running_value = candle.high
                        running_source = candle.index
                        if post_reset_second is not None:
                            self._append_reset(
                                direction,
                                candle,
                                reset_level,
                                previous.first_idx,
                                post_reset_second.display_time,
                            )
                            candidate = None
                            pending_reset_index = candle.index
                        else:
                            candidate = self._candidate_from_confirmation_remainder(
                                direction, previous, candle, analysis
                            )
                else:
                    if candle.high > candidate.box_top:
                        candidate.box_top = candle.high
                        candidate.box_top_source_idx = candle.index
                        candidate.box_top_source_time = candle.display_time
                    if candle.low < candidate.box_bottom:
                        candidate.break_idx = candle.index
                        candidate.break_time = candle.display_time
                        analysis = self._refine(direction, candidate, candle)
                        reset_level = (
                            analysis.extreme if analysis is not None else candidate.box_top
                        )
                        post_reset_second = self.bear.post_breakdown_reset(
                            analysis, reset_level, candle
                        )
                        self._append_reaction(direction, candidate)
                        if (
                            stop_after_first_at_or_after is not None
                            and candidate.first_idx >= stop_after_first_at_or_after
                        ):
                            return self._result()
                        previous = replace(candidate)
                        running_value = candle.low
                        running_source = candle.index
                        if post_reset_second is not None:
                            self._append_reset(
                                direction,
                                candle,
                                reset_level,
                                previous.first_idx,
                                post_reset_second.display_time,
                            )
                            candidate = None
                            pending_reset_index = candle.index
                        else:
                            candidate = self._candidate_from_confirmation_remainder(
                                direction, previous, candle, analysis
                            )
            else:
                if direction == "bullish" and candle.tag == "RED":
                    top = max(running_value, candle.high)
                    top_source = running_source if running_value >= candle.high else candle.index
                    bottom_start = top_source + 1 if top_source < candle.index else candle.index
                    bottom, bottom_source = self.minimum_low(bottom_start, candle.index)
                    candidate = Candidate(
                        candle.index,
                        candle.display_time,
                        top_source,
                        self.candles[top_source].display_time,
                        top,
                        bottom_source.index,
                        bottom_source.display_time,
                        bottom,
                        mode="B",
                    )
                elif direction == "bearish" and candle.tag == "GREEN":
                    bottom = min(running_value, candle.low)
                    bottom_source = running_source if running_value <= candle.low else candle.index
                    top_start = bottom_source + 1 if bottom_source < candle.index else candle.index
                    top, top_source = self.maximum_high(top_start, candle.index)
                    candidate = Candidate(
                        candle.index,
                        candle.display_time,
                        top_source.index,
                        top_source.display_time,
                        top,
                        bottom_source,
                        self.candles[bottom_source].display_time,
                        bottom,
                        mode="B",
                    )
            if direction == "bullish" and (running_value is None or candle.high > running_value):
                running_value, running_source = candle.high, candle.index
            if direction == "bearish" and (running_value is None or candle.low < running_value):
                running_value, running_source = candle.low, candle.index
            index += 1

        if retain_cursor:
            self._live_checkpoint = earliest_open or _ReactionCheckpoint(
                _NormalReactionCursor(index, previous, candidate, running_value, running_source, pending_reset_index),
                len(self.all_reactions[direction]), len(self.all_resets[direction]),
            )
        return self._result()


class LiveReactionContinuation:
    """Extend a confirmed Reaction calculation using committed market candles.

    Normal searches preserve their candidate and next index. An unresolved
    Reset search keeps the checkpoint preceding it, because a later candle
    can displace a bounded restart and its dependent suffix.
    """

    def __init__(
        self, candles: Sequence[Candle], lower: Sequence[Candle], direction: str,
        *, timeframe_seconds: int,
        initial_bullish_trend: bool = False, initial_bearish_trend: bool = False,
    ) -> None:
        policy_for(direction)
        if len(candles) < 2:
            raise LiveReactionUnavailable("A live Reaction seed requires at least two committed main candles.")
        self._direction = direction
        self._options = {
            "initial_bullish_trend": initial_bullish_trend,
            "initial_bearish_trend": initial_bearish_trend,
        }
        self._candles = list(candles)
        self._lower = list(lower)
        self._timeframe = timedelta(seconds=timeframe_seconds)
        self._validate_extension(self._candles, self._lower, None, None)
        detector = self._detector(self._candles, self._lower)
        try:
            result = detector._detect(None, retain_cursor=True)
        finally:
            self._release_indexes(self._candles, self._lower)
        self._result = result
        self._checkpoint = detector._live_checkpoint
        self._initial_cursor = detector._initial_cursor
        # Sum the main-candle spans supplied to the searches after seeding.
        # The span can include an earlier unresolved Reset.
        self.processed_main_candles = 0

    @property
    def result(self) -> DetectionResult:
        return self._snapshot(self._result)

    @staticmethod
    def _snapshot(result: DetectionResult) -> DetectionResult:
        return replace(
            result,
            reactions=[replace(candidate) for candidate in result.reactions],
            resets=list(result.resets),
        )

    def _detector(self, candles: list[Candle], lower: list[Candle]) -> UnifiedReactionDetector:
        return UnifiedReactionDetector(candles, lower, 0, len(candles) - 1, self._direction, **self._options)

    @staticmethod
    def _release_indexes(*sequences: list[Candle]) -> None:
        release_market_indexes(*sequences)

    def _validate_extension(
        self, candles: Sequence[Candle], lower: Sequence[Candle],
        previous_main: Candle | None, previous_lower: Candle | None,
    ) -> None:
        if self._timeframe <= timedelta(0) or not candles or not lower:
            raise LiveReactionUnavailable("A live batch must contain committed main and lower candles.")
        for candle in candles:
            if previous_main is None:
                valid = candle.index == 0
            else:
                gap = candle.timestamp - previous_main.timestamp
                valid = candle.index == previous_main.index + 1 and gap > timedelta(0) and gap % self._timeframe == timedelta(0)
            if not valid:
                raise LiveReactionUnavailable("Main candles must extend the committed timeframe grid.")
            previous_main = candle
        for candle in lower:
            if previous_lower is None:
                valid = candle.index == 0
            else:
                valid = candle.index == previous_lower.index + 1 and candle.timestamp > previous_lower.timestamp
            if not valid:
                raise LiveReactionUnavailable("Lower candles must extend the committed chronology.")
            previous_lower = candle
        if lower[0].timestamp < candles[0].timestamp or lower[-1].timestamp >= candles[-1].timestamp + self._timeframe:
            raise LiveReactionUnavailable("Lower candles must fall inside the newly committed main range.")

    def advance(self, candles: Sequence[Candle], lower: Sequence[Candle]) -> DetectionResult:
        return self._extend(candles, lower, commit=True)

    def preview(self, candles: Sequence[Candle], lower: Sequence[Candle]) -> DetectionResult:
        """Evaluate the current tail without advancing the committed checkpoint."""
        return self._extend(candles, lower, commit=False)

    def _extend(
        self, candles: Sequence[Candle], lower: Sequence[Candle], *, commit: bool,
    ) -> DetectionResult:
        if not candles and not lower:
            return self.result
        self._validate_extension(candles, lower, self._candles[-1], self._lower[-1])
        next_main = [*self._candles, *candles]
        next_lower = [*self._lower, *lower]
        detector = self._detector(next_main, next_lower)
        checkpoint = self._checkpoint
        try:
            if checkpoint is None:
                processed = len(candles)
                result = detector._detect(None, retain_cursor=True, initial_cursor=self._initial_cursor)
            else:
                detector.all_reactions[self._direction] = self._result.reactions[:checkpoint.reaction_count]
                detector.all_resets[self._direction] = self._result.resets[:checkpoint.reset_count]
                cursor = replace(
                    checkpoint.cursor, previous=replace(checkpoint.cursor.previous),
                    candidate=replace(checkpoint.cursor.candidate) if checkpoint.cursor.candidate is not None else None,
                )
                processed = len(next_main) - cursor.next_index
                result = detector._scan_normal(cursor, None, retain_cursor=True)
        finally:
            self._release_indexes(next_main, next_lower)
        if commit:
            self._candles = next_main
            self._lower = next_lower
            self._result = result
            self._checkpoint = detector._live_checkpoint
            self._initial_cursor = detector._initial_cursor
            self.processed_main_candles += processed
        return self._snapshot(result)


```


### Native and optional Reaction and Reset projection

[`engine/bridge/trading_pipeline.py:369-441`](../../../bridge/trading_pipeline.py#L369)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:369-441 -->
```python
def _index_selected(index: object, start_index: int | None, end_index: int | None) -> bool:
    return (
        start_index is None
        or end_index is None
        or start_index <= int(index) <= end_index
    )


def select_reaction_serialization_items(
    result, start_index=None, end_index=None, reaction_transform=None,
):
    """Select the exact legacy Reaction/Reset sequence once for both views.

    This is a presentation selection only.  It retains the legacy filtering
    and ordering verbatim while exposing the same finalized source objects to
    the optional Bridge Output projector.
    """
    resets = [
        item
        for item in result.resets
        if _index_selected(item.index, start_index, end_index)
    ]
    reactions = []
    for item in result.reactions:
        if not _index_selected(item.first_idx, start_index, end_index):
            continue
        public_item = reaction_transform(item) if reaction_transform is not None else item
        reactions.append((item, public_item))
    return reactions, resets


def serialize(
    result,
    start_index=None,
    end_index=None,
    reaction_transform=None,
    selected_items=None,
):
    """Serialize legacy Reaction/Reset output without changing its contract."""
    selected_reactions, selected_resets = (
        selected_items
        if selected_items is not None
        else select_reaction_serialization_items(
            result, start_index, end_index, reaction_transform
        )
    )
    resets = [{
        "index": item.index,
        "time": display_epoch(item.display_time),
        "secondTime": (
            display_epoch(item.second_time)
            if item.second_time is not None
            else None
        ),
        "brokenLevel": str(item.broken_level),
        "fromFirstIndex": item.from_first_idx,
    } for item in selected_resets]
    reactions = []
    for _item, public_item in selected_reactions:
        reactions.append({
            "firstIndex": public_item.first_idx,
            "firstTime": display_epoch(public_item.first_time),
            "boxTopSourceIndex": public_item.box_top_source_idx,
            "boxTopSourceTime": display_epoch(public_item.box_top_source_time),
            "boxTop": str(public_item.box_top),
            "boxBottomSourceIndex": public_item.box_bottom_source_idx,
            "boxBottomSourceTime": display_epoch(public_item.box_bottom_source_time),
            "boxBottom": str(public_item.box_bottom),
            "breakIndex": public_item.break_idx,
            "breakTime": display_epoch(public_item.break_time),
            "mode": public_item.mode,
        })
    return reactions, resets
```

[`engine/bridge/trading_pipeline.py:666-742`](../../../bridge/trading_pipeline.py#L666)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:666-742 -->
```python
def bridge_datetime(value: object | None) -> str | None:
    """Format a native Tehran-local timestamp for the YAML-facing view."""
    if value is None:
        return None
    if isinstance(value, str):
        return value
    if not isinstance(value, datetime):
        return None
    return _DTFMT.format(
        value.year, value.month, value.day,
        value.hour, value.minute, value.second,
    )


def bridge_direction(direction: str) -> str:
    return str(direction).title()


def bridge_mode(mode: object) -> str | None:
    return {"A": "Leg Start", "B": "Normal"}.get(str(mode))


def bridge_color(value: object | None) -> str | None:
    if value in (None, ""):
        return None
    return str(value).title()


def _bridge_horizon(market: MarketContext) -> datetime:
    return (
        getattr(market.candles[market.end_index], "timestamp")
        + market.chronology.timeframe
    )


def _bridge_in_horizon(market: MarketContext, value: datetime | None) -> bool:
    return value is not None and value < _bridge_horizon(market)


def _bridge_proven_strict_event(
    market: MarketContext,
    direction: str,
    level: object | None,
    event_time: datetime | None,
) -> datetime | None:
    """Validate a recorded event without selecting a new trading event.

    A source helper has already selected ``event_time``.  This presentation
    guard only verifies that the exact recorded lower-timeframe candle satisfies
    that helper's existing directional strict-cross condition.  It never scans
    for a substitute event, so a main-candle fallback remains ``null`` here.
    """
    if (
        event_time is None
        or level is None
        or not _bridge_in_horizon(market, event_time)
    ):
        return None
    normalized = as_decimal(level)
    second_times = getattr(market.chronology, "second_times", None)
    if second_times is None:
        second_times = [getattr(item, "timestamp") for item in market.seconds]
    position = bisect_left(second_times, event_time)
    while (
        position < len(market.seconds)
        and getattr(market.seconds[position], "timestamp") == event_time
    ):
        item = market.seconds[position]
        crossed = (
            as_decimal(getattr(item, "high")) > normalized
            if direction == "bearish"
            else as_decimal(getattr(item, "low")) < normalized
        )
        if crossed:
            return event_time
        position += 1
    return None
```

[`engine/bridge/trading_pipeline.py:765-786`](../../../bridge/trading_pipeline.py#L765)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:765-786 -->
```python
def _bridge_reaction_confirmation(
    market: MarketContext,
    direction: str,
    reaction: object,
    *,
    use_intrabar_start: bool = True,
) -> datetime | None:
    """Return only an already-recorded, lower-timeframe-proven confirmation."""
    try:
        event_time = market.chronology.reaction_confirmation(
            direction, reaction, use_intrabar_start=use_intrabar_start
        )
        level = getattr(
            reaction, "box_top" if direction == "bullish" else "box_bottom"
        )
    except (AttributeError, IndexError, TypeError, ValueError):
        return None
    # Reaction confirmation crosses the *opposite* side from the directional
    # Stop predicate validated by this helper. Keep the recorded event immutable.
    return _bridge_proven_strict_event(
        market, market.chronology.opposite_direction(direction), level, event_time
    )
```

[`engine/bridge/trading_pipeline.py:1071-1134`](../../../bridge/trading_pipeline.py#L1071)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1071-1134 -->
```python
def _bridge_project_reaction(
    projection: BridgeProjection,
    direction: str,
    raw: object,
    public: object,
) -> dict[str, object]:
    first_index = int(getattr(raw, "first_idx"))
    break_index = int(getattr(raw, "break_idx"))
    return {
        "type": "Reaction",
        "direction": bridge_direction(direction),
        "mode": bridge_mode(getattr(public, "mode")),
        "firstCandle": {
            "color": bridge_color(
                getattr(projection.market.candles[first_index], "tag")
            ),
            "time": bridge_datetime(
                getattr(projection.market.candles[first_index], "timestamp")
            ),
        },
        "structure": {
            "boxTop": {
                "time": bridge_datetime(getattr(public, "box_top_source_time")),
                "price": str(getattr(public, "box_top")),
            },
            "boxBottom": {
                "time": bridge_datetime(getattr(public, "box_bottom_source_time")),
                "price": str(getattr(public, "box_bottom")),
            },
            "breakoutCandle": {
                "time": bridge_datetime(
                    getattr(projection.market.candles[break_index], "timestamp")
                ),
                "eventTime": bridge_datetime(
                    _bridge_reaction_confirmation(
                        projection.market, direction, raw
                    )
                ),
            },
        },
    }


def _bridge_project_reset(
    projection: BridgeProjection,
    direction: str,
    reset: object,
) -> dict[str, object]:
    first_index = int(getattr(reset, "from_first_idx"))
    previous_time = (
        getattr(projection.market.candles[first_index], "timestamp")
        if 0 <= first_index < len(projection.market.candles)
        else None
    )
    return {
        "type": "Reset",
        "direction": bridge_direction(direction),
        "occurredAt": {
            "time": bridge_datetime(getattr(reset, "display_time", None)),
            "eventTime": bridge_datetime(getattr(reset, "second_time", None)),
        },
        "previousReaction": {"firstCandle": {"time": bridge_datetime(previous_time)}},
        "brokenLevel": str(getattr(reset, "broken_level")),
    }
```

[`engine/bridge/trading_pipeline.py:1509-1611`](../../../bridge/trading_pipeline.py#L1509)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1509-1611 -->
```python
def build_bridge_output(
    direction: str,
    market: MarketContext,
    state: PipelineState,
    visibility: DirectionVisibilityState,
    selected_reactions: list[tuple[object, object]],
    selected_resets: list[object],
    selected_blue_lines: list[object],
    selected_a_zones: list[object],
    selected_s_zones: list[object],
    selected_e_zones: list[object],
    selected_stopalls: list[object],
    selected_order_audit: list[object],
) -> dict[str, list[dict[str, object]]]:
    """Build the opt-in YAML-facing mapping from final legacy selections.

    Callers pass the exact lists used by every legacy serializer. Array
    positions are therefore display alignment only; behavior and Order joins
    use source identities and final audit causes rather than list indexes.
    """
    e_detector = state.full_e_detectors.get(direction)
    s_detector = state.full_s_detectors.get(direction)
    order_direction = (
        str(getattr(e_detector, "order_direction"))
        if e_detector is not None
        else ("bearish" if direction == "bullish" else "bullish")
    )
    projection = BridgeProjection(
        direction=direction,
        market=market,
        prepared_order_audit=selected_order_audit,
        order_direction=order_direction,
    )
    full_lines = state.full_lines_by_direction.get(direction, visibility.blue_lines)
    lines_by_ordinal = _bridge_full_lines_by_ordinal(list(full_lines))
    full_s = getattr(visibility, "projection_s_zones", selected_s_zones)
    full_e = getattr(visibility, "projection_e_zones", selected_e_zones)
    full_stopalls = getattr(visibility, "projection_stopalls", selected_stopalls)
    s_by_source = {
        identity: item
        for item in full_s
        for identity in [_bridge_source_index(item)]
        if identity is not None
    }
    e_by_source = {
        identity: item
        for item in [*full_e, *selected_e_zones]
        for identity in [_bridge_source_index(item)]
        if identity is not None
    }
    stopall_by_source = {
        identity: item
        for item in [*full_stopalls, *selected_stopalls]
        for identity in [_bridge_source_index(item)]
        if identity is not None
    }
    raw_reactions = state.results[direction].reactions
    return {
        "reactions": [
            _bridge_project_reaction(projection, direction, raw, public)
            for raw, public in selected_reactions
        ],
        "resets": [
            _bridge_project_reset(projection, direction, item)
            for item in selected_resets
        ],
        "blueLines": [
            _bridge_project_blue(projection, direction, item, raw_reactions)
            for item in selected_blue_lines
        ],
        "aZones": [
            _bridge_project_a(
                projection,
                direction,
                item,
                lines_by_ordinal,
                raw_reactions,
                s_detector,
            )
            for item in selected_a_zones
        ],
        "sZones": [
            _bridge_project_s(projection, direction, item, e_detector)
            for item in selected_s_zones
        ],
        "eZones": [
            _bridge_project_e(
                projection,
                direction,
                item,
                e_detector,
                s_by_source,
                e_by_source,
                stopall_by_source,
            )
            for item in selected_e_zones
        ],
        "stopAlls": [
            _bridge_project_stopall(projection, direction, item)
            for item in selected_stopalls
        ],
        "orderAudit": [projection.order_audit(item) for item in selected_order_audit],
    }
```


### Production selection, behavior visibility and payload construction

[`engine/bridge/trading_pipeline.py:2651-2805`](../../../bridge/trading_pipeline.py#L2651)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2651-2805 -->
```python
def prepare_pipeline_state(
    args,
    engines: EngineBundle,
    market: MarketContext,
    timings: dict[str, float],
    *,
    live=None,
    report_stage=None,
) -> PipelineState:
    """Run shared calculation stages once and retain reusable detector state."""
    engine = engines.reaction
    e_engine = engines.e_zone
    seconds = market.seconds
    candles = market.candles
    chronology = market.chronology
    directions = ("bullish", "bearish") if args.direction == "both" else (args.direction,)
    behavior_modules_enabled = (
        args.blue_lines == "enabled"
        or args.a_zones == "enabled"
        or args.s_zones == "enabled"
    )
    required_directions = (
        ("bullish", "bearish") if behavior_modules_enabled else directions
    )
    reusable_full_context = e_engine is not None and args.s_zones == "enabled"

    full_e_zones: dict[str, list[object]] = {}
    full_stopalls_by_direction: dict[str, list[object]] = {}
    full_e_detectors: dict[str, object] = {}
    full_s_detectors: dict[str, object] = {}
    full_lines_by_direction: dict[str, list[object]] = {}
    full_a_by_direction: dict[str, list[object]] = {}
    invalid_a_identities_by_direction: dict[str, set[tuple[datetime, int]]] = {}
    invalid_s_identities_by_direction: dict[str, set[tuple[datetime, int]]] = {}
    full_s_by_direction: dict[str, list[object]] = {}
    full_s_candidates_by_direction: dict[str, list[object]] = {}

    if reusable_full_context:
        geometry_detectors = {
            direction: engine.UnifiedReactionDetector(
                candles, seconds, 0, len(candles) - 1, direction,
                initial_bullish_trend=market.initial_bullish_trend and direction == "bullish",
                initial_bearish_trend=market.initial_bearish_trend and direction == "bearish",
            )
            for direction in ("bullish", "bearish")
        }
        if live is None:
            results = {
                direction: timed(
                    timings,
                    f"Reaction geometry • {direction.title()}",
                    detector.detect,
                )
                for direction, detector in geometry_detectors.items()
            }
        else:
            results = timed(timings, "Continue Reaction geometry", lambda: live.reactions(geometry_detectors))
        internal_reaction_identities = timed(
            timings,
            "Internal Reaction ownership",
            lambda: live.ownership(results) if live is not None else engine.build_behavior_reaction_views(results, chronology)[2],
        )
        if report_stage is not None:
            report_stage("Reaction geometry and ownership ready")
        # A-stop Order_A geometry has its own independent post-stop First gate.
        # Reuse the already-detected opposite-direction engine and its cached
        # lower-TF chronology; continuous public Reaction ownership must not
        # suppress a complete nested post-stop Order geometry.
        initial_order_geometry = {
            direction: (
                lambda gate_index, gate_event, end_index,
                order_direction=engine.opposite_direction(direction):
                    live.order_geometry(
                        geometry_detectors[order_direction], order_direction, gate_index, end_index, gate_event
                    ) if live is not None else geometry_detectors[order_direction].first_order_reaction_after_gate(
                        order_direction, gate_index, end_index, gate_event
                    )
            )
            for direction in ("bullish", "bearish")
        }
        calculation_directions = (
            ("bullish", "bearish")
            if engines.primary is not None
            else directions
        )
        for direction in calculation_directions:
            state = calculate_direction_with_order_b_feedback(
                direction,
                engines,
                market,
                results,
                geometry_detectors,
                initial_order_geometry,
                timings,
                stopall_enabled=(args.lifecycle_engine is not None),
                live=live,
            )
            if report_stage is not None:
                report_stage(f"{direction.title()} lifecycle ready")
            full_e_zones[direction] = state.e_zones
            full_stopalls_by_direction[direction] = state.stopalls
            full_e_detectors[direction] = state.e_detector
            full_s_detectors[direction] = state.s_detector
            full_lines_by_direction[direction] = state.blue_lines
            full_a_by_direction[direction] = state.a_zones
            invalid_a_identities_by_direction[direction] = state.invalid_a_identities
            invalid_s_identities_by_direction[direction] = state.invalid_s_identities
            full_s_by_direction[direction] = state.s_zones
            full_s_candidates_by_direction[direction] = state.s_candidates
    else:
        initial_order_geometry = {
            direction: engine.directional_a_stop_order_finder(
                candles, seconds, direction
            )
            for direction in ("bullish", "bearish")
        }
        results = {
            direction: timed(
                timings,
                f"Reaction • {direction.title()}",
                lambda direction=direction: engine.UnifiedReactionDetector(
                    candles, seconds, 0, len(candles) - 1, direction,
                    initial_bullish_trend=market.initial_bullish_trend and direction == "bullish",
                    initial_bearish_trend=market.initial_bearish_trend and direction == "bearish",
                ).detect(),
            )
            for direction in required_directions
        }
        if behavior_modules_enabled:
            _, _, internal_reaction_identities, _ = timed(
                timings,
                "Internal Reaction ownership",
                lambda: engine.build_behavior_reaction_views(results, chronology),
            )
        else:
            internal_reaction_identities = {"bullish": set(), "bearish": set()}

    return PipelineState(
        directions=tuple(directions),
        results=results,
        reusable_full_context=reusable_full_context,
        initial_order_geometry=initial_order_geometry,
        internal_reaction_identities=internal_reaction_identities,
        full_e_zones=full_e_zones,
        full_stopalls_by_direction=full_stopalls_by_direction,
        full_e_detectors=full_e_detectors,
        full_s_detectors=full_s_detectors,
        full_lines_by_direction=full_lines_by_direction,
        full_a_by_direction=full_a_by_direction,
        invalid_a_identities_by_direction=invalid_a_identities_by_direction,
        invalid_s_identities_by_direction=invalid_s_identities_by_direction,
        full_s_by_direction=full_s_by_direction,
        full_s_candidates_by_direction=full_s_candidates_by_direction,
        live_stages=live,
    )
```

[`engine/bridge/trading_pipeline.py:2942-3254`](../../../bridge/trading_pipeline.py#L2942)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2942-3254 -->
```python
def finalize_direction_visibility(
    direction: str,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    direction_state: DirectionRangeState,
    timings: dict[str, float],
) -> DirectionVisibilityState:
    """Apply lifecycle, range and Internal-Reaction rules to detector output."""
    lifecycle_engine = engines.lifecycle
    opposite = engines.reaction.opposite_direction(direction)
    start_index = market.start_index
    end_index = market.end_index

    visible_a_zones = lifecycle_engine.visible_a_zones(
        direction_state.a_zones, direction_state.accepted_s_zones
    )
    visible_a_zones = lifecycle_engine.visible_a_zones_after_s_stops(
        visible_a_zones,
        direction_state.accepted_s_zones,
        market.candles,
    )

    # Feedback already accepted the same E and StopAll causes used by Order_B.
    # Visibility only selects from that lifecycle for the requested range.
    e_zones = list(direction_state.e_zones)
    stopalls = list(state.full_stopalls_by_direction.get(direction, ()))
    detector = state.full_e_detectors.get(direction)
    if detector is not None:
        visibility_stop = lambda item: detector.parent_stop(
            "S" if hasattr(item, "a_source_time") else "E", item
        )
    else:
        visibility_stop = lambda item: state.full_s_detectors[direction].first_a_stop(
            Decimal(str(getattr(item, "price"))), item.decision_event_time
        )

    # Capture accepted objects before presentation range/internal filtering.
    # The Bridge projector may resolve a nested historical parent from these
    # immutable references, but it never republishes them as independent rows.
    projection_s_zones = list(direction_state.accepted_s_zones)
    projection_e_zones = list(e_zones)
    projection_stopalls = list(stopalls)

    e_zones, visible_s_zones, visible_a_zones = timed(
        timings,
        f"Apply visibility filters - {direction.title()}",
        lambda: lifecycle_engine.finalize_behavior_visibility(
            visible_a_zones,
            direction_state.s_candidates,
            e_zones,
            stopalls,
            direction,
            direction_state.invalid_s_identities,
            visibility_stop,
            lambda item: state.full_s_detectors[direction].candidate_event_time(
                item.source_index, item.price, item.source_time
            ),
            market.candles,
            all_a_zones=direction_state.a_zones,
        ),
    )

    primary_groups = {
        "A": [item for item in direction_state.a_zones
              if (item.source_time, int(item.source_index)) not in direction_state.invalid_a_identities],
        "S": list(visible_s_zones), "E": list(e_zones), "StopAll": list(stopalls),
    }
    visible_s_zones = [
        item
        for item in visible_s_zones
        if start_index <= int(getattr(item, "source_index")) <= end_index
    ]
    visible_a_zones = [
        item
        for item in visible_a_zones
        if start_index <= int(getattr(item, "source_index")) <= end_index
    ]
    e_zones = [
        item
        for item in e_zones
        if start_index <= int(getattr(item, "source_index")) <= end_index
    ]
    stopalls = [
        item
        for item in stopalls
        if start_index <= int(getattr(item, "source_index")) <= end_index
    ]

    display_a_zones = [
        item
        for item in visible_a_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in direction_state.invalid_a_identities
    ]
    display_s_zones = [
        item
        for item in visible_s_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in direction_state.invalid_s_identities
    ]
    # OrderAudit provenance is calculated on the full RAW, not clipped by the
    # presentation range.  A public S/E/StopAll inside the requested window may
    # legitimately reference an accepted A-owned Order whose First/A source is
    # before ``start_index``.  Keep all calculation-accepted A sources here;
    # presentation filtering is handled separately by required Order identities.
    order_audit_a_sources = {
        getattr(item, "source_time")
        for item in state.full_s_detectors[direction].eligible_a_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in direction_state.invalid_a_identities
    }

    all_behavior_reactions = [
        reaction
        for result_item in state.results.values()
        for reaction in result_item.reactions
    ]
    engines.blue_line.mark_internal_blue_lines(
        direction_state.blue_lines,
        state.results[direction].reactions,
        all_behavior_reactions,
    )
    display_a_zones, display_s_zones, e_zones, stopalls = (
        lifecycle_engine.filter_internal_behavior_outputs(
            display_a_zones,
            display_s_zones,
            e_zones,
            stopalls,
            state.results[opposite].reactions,
            state.internal_reaction_identities.get(opposite, set()),
            all_behavior_reactions,
        )
    )

    required_order_identities = {
        order_identity(int(first_index), int(break_index))
        for item in [*display_s_zones, *e_zones, *stopalls]
        for first_index, break_index in [(
            getattr(item, "order_first_index", None),
            getattr(item, "order_break_index", None),
        )]
        if first_index is not None and break_index is not None
    }
    prepared_order_audit = (
        lifecycle_engine.prepare_order_audit(
            state.full_e_detectors[direction],
            start_index,
            end_index,
            state.full_s_detectors.get(direction),
            order_audit_a_sources,
            required_order_identities,
        )
        if direction in state.full_e_detectors
        else []
    )
    if direction in state.full_e_detectors:
        validate_order_audit_bridge(
            prepared_order_audit, display_s_zones, e_zones, stopalls
        )
    return DirectionVisibilityState(
        blue_lines=engines.blue_line.public_blue_lines(direction_state.blue_lines),
        a_zones=display_a_zones,
        s_zones=display_s_zones,
        e_zones=e_zones,
        stopalls=stopalls,
        prepared_order_audit=prepared_order_audit,
        projection_s_zones=projection_s_zones,
        projection_e_zones=projection_e_zones,
        projection_stopalls=projection_stopalls,
        primary_groups=primary_groups,
    )


def serialize_direction_payload(
    direction: str,
    args,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    visibility: DirectionVisibilityState,
    timings: dict[str, float],
):
    """Serialize one direction without applying any trading rule."""
    result = state.results[direction]
    if not getattr(args, "bridge_output", False):
        # Preserve the direct legacy path byte-for-byte in structure and
        # ordering when the additive projection is not requested.
        reactions, resets = timed(
            timings,
            f"Serialize Reaction - {direction.title()}",
            lambda: serialize(
                result,
                market.start_index,
                market.end_index,
                reaction_transform=lambda item: engines.reaction.published_reaction_candidate(
                    direction, item, market.chronology
                ),
            ),
        )

        def build_legacy_payload():
            return {
                "reactions": reactions,
                "resets": resets,
                "blueLines": serialize_blue_lines(
                    visibility.blue_lines if args.blue_lines == "enabled" else [],
                    market.start_index,
                    market.end_index,
                ),
                "aZones": serialize_a_zones(
                    visibility.a_zones if args.a_zones == "enabled" else []
                ),
                "sZones": serialize_s_zones(visibility.s_zones),
                "eZones": serialize_e_zones(visibility.e_zones),
                "stopAlls": serialize_stopalls(visibility.stopalls),
                "orderAudit": (
                    serialize_order_audit(
                        visibility.prepared_order_audit,
                        state.full_e_detectors[direction],
                    )
                    if direction in state.full_e_detectors
                    else []
                ),
            }

        return timed(
            timings, f"Serialize output - {direction.title()}", build_legacy_payload
        )

    reaction_transform = lambda item: engines.reaction.published_reaction_candidate(
        direction, item, market.chronology
    )
    def serialize_reactions_from_one_selection():
        selected = select_reaction_serialization_items(
            result,
            market.start_index,
            market.end_index,
            reaction_transform,
        )
        reactions, resets = serialize(result, selected_items=selected)
        return reactions, resets, selected

    reactions, resets, selected_reaction_items = timed(
        timings,
        f"Serialize Reaction - {direction.title()}",
        serialize_reactions_from_one_selection,
    )
    selected_reactions, selected_resets = selected_reaction_items
    selected_blue_lines = [
        item
        for item in (
            visibility.blue_lines if args.blue_lines == "enabled" else []
        )
        if _index_selected(
            getattr(item, "source_index"), market.start_index, market.end_index
        )
    ]
    selected_a_zones = (
        visibility.a_zones if args.a_zones == "enabled" else []
    )
    selected_s_zones = visibility.s_zones
    selected_e_zones = visibility.e_zones
    selected_stopalls = visibility.stopalls
    audit_detector = state.full_e_detectors.get(direction)
    selected_order_audit = (
        sorted(
            visibility.prepared_order_audit,
            key=lambda item: _bridge_audit_order_key(item, audit_detector),
        )
        if audit_detector is not None
        else []
    )

    def build_payload():
        payload = {
            "reactions": reactions,
            "resets": resets,
            "blueLines": serialize_blue_lines(
                selected_blue_lines,
            ),
            "aZones": serialize_a_zones(selected_a_zones),
            "sZones": serialize_s_zones(selected_s_zones),
            "eZones": serialize_e_zones(selected_e_zones),
            "stopAlls": serialize_stopalls(selected_stopalls),
            "orderAudit": (
                serialize_order_audit(
                    selected_order_audit,
                    audit_detector,
                )
                if audit_detector is not None
                else []
            ),
        }
        payload["bridgeOutput"] = build_bridge_output(
            direction,
            market,
            state,
            visibility,
            selected_reactions,
            selected_resets,
            selected_blue_lines,
            selected_a_zones,
            selected_s_zones,
            selected_e_zones,
            selected_stopalls,
            selected_order_audit,
        )
        return payload

    return timed(
        timings, f"Serialize output - {direction.title()}", build_payload
    )
```


### Current independent regime assembly and live execution

[`engine/bridge/trading_pipeline.py:1759-1788`](../../../bridge/trading_pipeline.py#L1759)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1759-1788 -->
```python
class LiveClosedRegimes:
    """Retain independent closed-prefix results within one verified append session."""

    def __init__(self):
        self._published = {}

    @contextmanager
    def stage(self, first_dirty_main):
        previous = self._published
        current = {}

        def resolve(direction, market, boundary, calculate):
            # This prefix excludes the reversal candle. Reuse it only after
            # the current calculation finds the same independent range.
            end = market.index_offset + boundary
            key = (
                direction, market.index_offset, end,
                market.candles[boundary].timestamp, market.start_index,
                min(market.end_index, boundary - 1),
                market.initial_bullish_trend, market.initial_bearish_trend,
            )
            saved = previous.get(key) if end <= first_dirty_main else None
            if saved is None:
                saved = calculate()
            current[key] = saved
            return saved

        yield resolve
        # Retain only prefixes used in the successful current chronology.
        self._published = current
```

[`engine/bridge/trading_pipeline.py:1877-1897`](../../../bridge/trading_pipeline.py#L1877)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1877-1897 -->
```python
def serialize_trend_transition(transition, market):
    """Expose the finalized event and actual fiftieth candle for presentation."""
    source = market.candles[transition.index]
    target_index = transition.index + 49
    target = market.candles[target_index] if target_index < len(market.candles) else None
    direction = getattr(transition, "target_direction", "bullish")
    bullish = direction == "bullish"
    prefix = "ph" if bullish else "pl"
    return {
        "id": f"{direction}:trend:{epoch(source.timestamp)}",
        "direction": direction, "previousDirection": "bearish" if bullish else "bullish",
        "sourceIndex": transition.index + market.index_offset,
        "sourceTime": epoch(source.timestamp), "eventTime": epoch(transition.event_time),
        "level": str(transition.level), f"{prefix}Number": 3,
        f"{prefix}SourceIndex": transition.high.source_index + market.index_offset,
        f"{prefix}SourceTime": epoch(transition.high.source_time),
        "iconCandleIndex": target_index + market.index_offset if target is not None else None,
        "iconCandleTime": epoch(target.timestamp) if target is not None else None,
        "iconCandleHigh" if bullish else "iconCandleLow":
            str(target.high if bullish else target.low) if target is not None else None,
    }
```

[`engine/bridge/trading_pipeline.py:3505-3807`](../../../bridge/trading_pipeline.py#L3505)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3505-3807 -->
```python
def merge_regime_outputs(regimes):
    """Keep aggregate public arrays and independent historical render bounds."""
    output = {}
    grouped = {}
    for direction, segment in regimes:
        grouped.setdefault(direction, []).append(segment)
    for direction, segments in grouped.items():
        if len(segments) == 1:
            output[direction] = segments[0]
            continue
        aggregate = dict(segments[-1])
        # Array fields are finalized objects, never reconstructed by this merge.
        keys = {key for segment in segments for key, value in segment.items()
                if isinstance(value, list)}
        for key in keys:
            aggregate[key] = [row for segment in segments for row in segment.get(key, [])]
        bridge_outputs = [segment.get("bridgeOutput", {}) for segment in segments]
        if any(bridge_outputs):
            bridge_keys = dict.fromkeys(key for item in bridge_outputs for key in item)
            aggregate["bridgeOutput"] = {
                key: [row for item in bridge_outputs for row in item.get(key, [])]
                for key in bridge_keys
            }
        aggregate.pop("calculationEndTime", None)
        aggregate["calculationSegments"] = segments
        output[direction] = aggregate
    return output


def build_reversed_trend_outputs(args, engines, market, transition, timings, *,
                                 live=None, closed_regime=None):
    """Alternate fresh directional regimes without carrying prior input/state."""
    from copy import copy
    regimes = []
    current = market
    incoming = None
    current_direction = "bearish" if getattr(transition, "target_direction", "bullish") == "bullish" else "bullish"
    indexed_reaction = engines.reaction if closed_regime is not None else None
    resolve_closed = live.closed_regime if live is not None else closed_regime

    def calculate(context, direction, continuation=None):
        local_args = copy(args)
        local_args.direction = direction
        if continuation is None:
            local_state = prepare_pipeline_state(local_args, engines, context, timings)
        else:
            local_state = prepare_pipeline_state(local_args, engines, context, timings, live=continuation)
        group = build_direction_output(direction, local_args, engines, context, local_state, timings)
        return group, local_state

    def publish(group, index_offset, first_time, *, stopped=False):
        # Projection copies even zero-offset rows before adding presentation
        # metadata or applying horizon-dependent T/F verdicts.
        group = absolute_payload_indexes(group, index_offset)
        if index_offset != market.index_offset:
            group["calculationStartTime"] = epoch(first_time)
            group["calculationStartIndex"] = index_offset
        if incoming is not None:
            group["trendTransitions"] = [incoming]
        if stopped:
            end = epoch(current.candles[transition.index].timestamp)
            group["calculationEndTime"] = end
            group["primaryStatus"] = f"reversed-to-{transition.target_direction}"
            for cycle in group.get("primaryCycles", []):
                cycle["status"] = "stopped-on-trend-reversal"
            for leg in group.get("matchingBehaviorLegs", []):
                leg["capTime"] = min(leg["capTime"], end)
        return group

    release_indexes = getattr(getattr(engines, "reaction", None), "release_market_indexes", None)
    while True:
        boundary = transition.index
        if not 0 < boundary < len(current.candles):
            raise RuntimeError("A trend reversal must advance beyond its independent regime start.")
        def calculate_closed(current=current, boundary=boundary, current_direction=current_direction):
            prefix = market_segment(current, 0, boundary, indexed_reaction=indexed_reaction)
            has_history = prefix.start_index <= prefix.end_index
            if not has_history:
                prefix = replace(prefix, start_index=0, end_index=len(prefix.candles)-1)
            try:
                history, historical_state = calculate(prefix, current_direction)
                resolve = (engines.primary.resolve_primary_highs if current_direction == "bearish"
                           else engines.primary.resolve_primary_lows)
                confirmed = resolve(historical_state.primary_result, through_index=len(prefix.candles)-1)
                # A closed regime retains only the data needed for publication.
                return prefix.index_offset, prefix.candles[0].timestamp, has_history, history, confirmed
            finally:
                if release_indexes is not None:
                    release_indexes(prefix.candles, prefix.seconds)
                elif live is not None:
                    engines.reaction.LiveReactionContinuation._release_indexes(prefix.candles, prefix.seconds)

        index_offset, first_time, has_history, history, confirmed = (
            resolve_closed(current_direction, current, boundary, calculate_closed)
            if resolve_closed is not None else calculate_closed()
        )
        if not any(point.number == 3 and point.source_time == transition.high.source_time
                   and point.price == transition.level for point in confirmed):
            raise RuntimeError("Primary3 reversal is not supported by its independent historical prefix.")
        if not has_history:
            def empty_lists(item):
                if isinstance(item, list):
                    return []
                if isinstance(item, dict):
                    return {key: empty_lists(value) for key, value in item.items()}
                return item
            history = empty_lists(history)
        regimes.append((current_direction, publish(history, index_offset, first_time, stopped=True)))
        target = transition.target_direction
        incoming = serialize_trend_transition(transition, current)
        current = market_segment(current, boundary, len(current.candles),
            initial_bullish_trend=target == "bullish", initial_bearish_trend=target == "bearish",
            indexed_reaction=indexed_reaction)
        current_direction = target
        try:
            continuation = live.active_regime(current, current_direction) if live is not None else None
            group, state = calculate(current, current_direction, continuation)
        finally:
            if release_indexes is not None:
                release_indexes(current.candles, current.seconds)
            elif live is not None:
                engines.reaction.LiveReactionContinuation._release_indexes(current.candles, current.seconds)
        transition = getattr(state.primary_result, "transition", None)
        if transition is None or transition.index > current.end_index:
            regimes.append((
                current_direction, publish(group, current.index_offset, current.candles[0].timestamp),
            ))
            break
    return merge_regime_outputs(regimes)


def build_response_payload(
    args,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    timings: dict[str, float],
    pipeline_started: float,
    *,
    closed_regime=None,
) -> dict[str, object]:
    """Build the public response envelope around serialized direction outputs."""
    e_enabled = engines.e_zone is not None and args.s_zones == "enabled"
    stop_all_enabled = (
        args.lifecycle_engine is not None
        and engines.e_zone is not None
        and args.s_zones == "enabled"
    )
    payload: dict[str, object] = {
        "engine": "reaction_engine.py",
        "version": engines.reaction.REACTION_ENGINE_VERSION,
        "pipelineVersion": TRADING_PIPELINE_VERSION,
        "primaryVersion": engines.primary.PL_PH_VERSION if engines.primary is not None else None,
        "blueLineVersion": engines.blue_line.BLUE_LINE_VERSION,
        "aVersion": engines.a_zone.A_ZONE_VERSION,
        "sVersion": engines.s_zone.S_ZONE_VERSION,
        "eVersion": engines.e_zone.E_ZONE_VERSION if engines.e_zone else None,
        "stopAllVersion": (
            engines.lifecycle.STOP_ALL_VERSION
            if args.lifecycle_engine is not None
            else None
        ),
        "blueLinesEnabled": args.blue_lines == "enabled",
        "aEnabled": args.a_zones == "enabled",
        "sEnabled": args.s_zones == "enabled",
        "eEnabled": e_enabled,
        "stopAllEnabled": stop_all_enabled,
        "timeframe": args.timeframe,
        "actualFrom": epoch(market.candles[market.start_index].timestamp),
        "actualTo": epoch(market.candles[market.end_index].timestamp),
        "directions": {},
    }
    direction_payloads = payload["directions"]
    assert isinstance(direction_payloads, dict)
    for direction in state.directions:
        direction_payloads[direction] = build_direction_output(
            direction, args, engines, market, state, timings
        )
    transition = getattr(state.primary_result,"transition",None)
    if transition is not None and transition.index <= market.end_index:
        payload["directions"] = build_reversed_trend_outputs(
            args, engines, market, transition, timings,
            live=state.live_stages, closed_regime=closed_regime,
        )
        candidates = [(segment.get("calculationStartIndex", -1), direction)
            for direction, group in payload["directions"].items()
            for segment in group.get("calculationSegments", [group])]
        payload["activeDirection"] = max(candidates, default=(-1,
            getattr(transition, "target_direction", "bullish")))[1]
    through = (market.candles[market.end_index].timestamp
               + market.chronology.timeframe - timedelta(seconds=1))
    find_repair = repair_crossing_lookup(market.lower_index, local_datetime, epoch, through=through)
    raw_timeframe = getattr(args, "raw_timeframe", 1)
    closed_through = min(epoch(through) + 1, epoch(market.seconds[-1].timestamp) + raw_timeframe)

    def stopall_confirmation_closed(row):
        return row["decisionTime"] + args.timeframe <= closed_through

    source_event_at = source_event_lookup(market.lower_index, local_datetime, epoch, args.timeframe)
    closes = {epoch(candle.timestamp): candle.close
              for candle in market.candles[market.start_index:market.end_index + 1]}
    candle_times = tuple(closes)
    for direction, group in payload["directions"].items():
        calculate_positions = (calculate_buy_positions if direction == "bullish"
                               else calculate_sell_positions)
        segments = group.get("calculationSegments", (group,))
        for segment in segments:
            timed(timings, f"Evaluate T/F - {direction.title()}", lambda: apply_true_false(
                direction, segment, find_repair, stopall_confirmation_closed=stopall_confirmation_closed,
            ))
            positions = timed(timings, f"Evaluate positions - {direction.title()}", lambda: calculate_positions(
                segment, closes.get, find_repair,
                timeframe=args.timeframe, closed_through=closed_through,
                source_event_at=source_event_at,
            ))
            if positions:
                segment["positions"] = positions
            else:
                segment.pop("positions", None)
            liquidity = timed(timings, f"Evaluate liquidity - {direction.title()}", lambda: calculate_liquidity(
                segment, find_repair, direction=direction,
                timeframe=args.timeframe, closed_through=closed_through,
                source_event_at=source_event_at, candle_times=candle_times,
            ))
            if liquidity:
                segment["liquidity"] = liquidity
            else:
                segment.pop("liquidity", None)
        if "calculationSegments" in group:
            positions = [position for segment in segments for position in segment.get("positions", ())]
            if positions:
                group["positions"] = positions
            else:
                group.pop("positions", None)
            liquidity = [level for segment in segments for level in segment.get("liquidity", ())]
            if liquidity:
                group["liquidity"] = liquidity
            else:
                group.pop("liquidity", None)
    payload["timings"] = {
        "phasesMs": {
            label: round(duration, 2) for label, duration in timings.items()
        },
        "bridgeTotalMs": round((perf_counter() - pipeline_started) * 1000, 2),
    }
    return payload


@contextmanager
def _market_calculation_scope(reaction):
    """Give each calculation its own timestamp conversions and market indexes."""
    time_caches = (_local_dt_cache, _epoch_cache, _display_epoch_cache)
    for cache in time_caches:
        cache.clear()
    clear_indexes = getattr(reaction, "clear_market_indexes", None)
    if clear_indexes is not None:
        clear_indexes()
    try:
        yield
    finally:
        if clear_indexes is not None:
            clear_indexes()
        for cache in time_caches:
            cache.clear()


def calculate_live_from_raw(
    args, engines: EngineBundle, rows: list[dict], *, report_stage=None,
) -> dict[str, object]:
    """Run a complete calculation in the live worker with a fresh market context."""
    return _run_live_calculation(args, engines, _prepare_market_context_from_rows, (rows,), report_stage)


def calculate_live_from_buckets(
    args, engines: EngineBundle, buckets: LiveMarketBuckets, *,
    live_views: LiveMarketViews | None = None, bucket_delta: BucketAppend | None = None, report_stage=None,
) -> dict[str, object]:
    """Replay every trading stage from freshly validated, normalized RAW input."""
    inputs = buckets.second_buckets, buckets.main_buckets, live_views, bucket_delta
    if live_views is None:
        return _run_live_calculation(
            args, engines, _prepare_market_context_from_buckets, inputs, report_stage,
        )
    assert bucket_delta is not None
    with live_views.closed_regimes.stage(bucket_delta.first_dirty_main) as closed_regime:
        return _run_live_calculation(
            args, engines, _prepare_market_context_from_buckets, inputs, report_stage,
            closed_regime=closed_regime,
        )


def _run_live_calculation(args, engines, prepare_market, market_inputs, report_stage, *,
                          closed_regime=None):
    started = perf_counter()
    timings: dict[str, float] = {}
    with _market_calculation_scope(engines.reaction):
        market = prepare_market(args, engines, timings, *market_inputs)
        if report_stage is not None:
            report_stage("Market chronology ready")
        state = prepare_pipeline_state(args, engines, market, timings, report_stage=report_stage)
        return build_response_payload(
            args, engines, market, state, timings, started, closed_regime=closed_regime,
        )
```


### Current worker calculation entry point

[`engine/bridge/live_pipeline.py:22-70`](../../../bridge/live_pipeline.py#L22)

<!-- source-excerpt: engine/bridge/live_pipeline.py:22-70 -->
```python
class LivePipelineContinuation:
    """Keep normalized RAW input and replay every trading stage on each request."""

    def __init__(self, args, engines):
        if engines.e_zone is None or args.s_zones != "enabled":
            raise ValueError("Live indicator requires the complete behavior pipeline.")
        if type(args.timeframe) is not int or args.timeframe < 1:
            raise ValueError("Live timeframe must be a positive integer number of seconds.")
        self.args = copy(args)
        self.engines = engines
        self._buckets = LiveMarketBuckets(args.timeframe)
        self._market_views = LiveMarketViews()

    def append(self, rows: list[dict]) -> dict[str, object]:
        previous_time = self._buckets.last_raw_time
        for row in rows:
            event_time = int(row["time"])
            if event_time != row["time"] or event_time <= 0:
                raise ValueError("Live RAW requires positive integer times.")
            if previous_time is not None and event_time < previous_time:
                raise ValueError("Live RAW must be appended in chronological order.")
            previous_time = event_time
        if previous_time is None:
            raise ValueError("The selected range contains no timeframe candles.")

        args = copy(self.args)
        args.to_time = previous_time
        direction_count = 2 if self.engines.primary is not None or args.direction == "both" else 1
        completed_stages = 0

        def report_stage(label):
            nonlocal completed_stages
            completed_stages += 1
            emit_progress("completed", label, liveProgress=True, completedStages=completed_stages,
                          totalStages=direction_count + 4)

        emit_progress("started", "Build live market chronology", liveProgress=True)
        try:
            with self._buckets.stage_append(rows) as delta:
                payload = calculate_live_from_buckets(
                    args, self.engines, self._buckets, live_views=self._market_views, bucket_delta=delta,
                    report_stage=report_stage,
                )
                report_stage("Calculated result ready for validation")
        except BaseException:
            # The input transaction rolled back. Rebuild geometry on retry.
            self._market_views = LiveMarketViews()
            raise
        return payload
```


### Reaction-driven Blue scaling and internal classification

[`engine/pipeline/blue_line_detector.py:78-84`](../../../pipeline/blue_line_detector.py#L78)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:78-84 -->
```python
def fibonacci_level(direction: str, reaction: object, reference: Decimal) -> Decimal:
    policy = policy_for(direction)  # validates direction centrally
    if policy.direction == "bullish":
        top = Decimal(getattr(reaction, "box_top"))
        return top - FIBONACCI_RATIO * (top - reference)
    bottom = Decimal(getattr(reaction, "box_bottom"))
    return bottom + FIBONACCI_RATIO * (reference - bottom)
```

[`engine/pipeline/blue_line_detector.py:447-459`](../../../pipeline/blue_line_detector.py#L447)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:447-459 -->
```python
def detect_blue_lines(
    direction: str,
    reactions: Sequence[object],
    chronology: object,
    resets: Sequence[object] = (),
) -> list[BlueLine]:
    """Detect scale and Reset Blue Lines over authoritative engine events."""
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    return _calculate_blue_tail(
        direction, reactions, chronology, resets,
        start=0, checkpoint=_BlueCheckpoint(), output=[],
    )
```

[`engine/pipeline/blue_line_detector.py:526-590`](../../../pipeline/blue_line_detector.py#L526)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:526-590 -->
```python
def mark_internal_blue_lines(
    lines: Sequence[BlueLine],
    owner_reactions: Sequence[object],
    all_behavior_reactions: Sequence[object],
) -> None:
    """Mark Blue Lines that are private to protected Reaction interiors.

    A Blue is internal when its owning Reaction is behavior-internal, or when
    both its calculation-owned ``source_extreme`` and rendered ``line_price``
    fall strictly inside the same healthy Reaction interior.  The drawing
    offset alone never changes ownership.
    """
    interiors: ChronologicalContainmentIndex[object] | None = None
    indexed = False

    def index_interiors() -> ChronologicalContainmentIndex[object] | None:
        windows = []
        for reaction in all_behavior_reactions:
            first = getattr(reaction, "behavior_first_time", None)
            confirmed = getattr(reaction, "behavior_confirmation_time", None)
            if first is None or confirmed is None:
                continue
            if (type(first) is not datetime or first.tzinfo is not None
                    or type(confirmed) is not datetime or confirmed.tzinfo is not None):
                return None
            windows.append((first, confirmed, reaction))
        return ChronologicalContainmentIndex(windows)

    def owner_is_internal(line: BlueLine) -> bool:
        number = int(getattr(line, "reaction_number", 0) or 0)
        if number < 1 or number > len(owner_reactions):
            return False
        return bool(getattr(owner_reactions[number - 1], "behavior_internal", False))

    def geometry_is_internal(line: BlueLine) -> bool:
        nonlocal indexed, interiors
        source_time = getattr(line, "source_time", None)
        line_price = getattr(line, "line_price", None)
        source_extreme = getattr(line, "source_extreme", None)
        if source_time is None or line_price is None or source_extreme is None:
            return False
        rendered = Decimal(str(line_price))
        semantic = Decimal(str(source_extreme))
        if not indexed:
            interiors = index_interiors()
            indexed = True
        reactions: Iterable[object] = all_behavior_reactions
        if interiors is not None and type(source_time) is datetime and source_time.tzinfo is None:
            reactions = interiors.enclosing(source_time, source_time)
        for reaction in reactions:
            first = getattr(reaction, "behavior_first_time", None)
            confirmed = getattr(reaction, "behavior_confirmation_time", None)
            if first is None or confirmed is None:
                continue
            if source_time <= first or source_time > confirmed:
                continue
            bottom = Decimal(str(getattr(reaction, "behavior_public_box_bottom")))
            top = Decimal(str(getattr(reaction, "behavior_public_box_top")))
            if bottom < semantic < top and bottom < rendered < top:
                return True
        return False

    for line in lines:
        if owner_is_internal(line) or geometry_is_internal(line):
            object.__setattr__(line, "behavior_internal", True)
```


### A confirmation clock and subsequent Reaction selection

[`engine/pipeline/a_zone_detector.py:497-531`](../../../pipeline/a_zone_detector.py#L497)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:497-531 -->
```python
    def _reaction_confirmation_time(self, reaction: object) -> datetime:
        return self.chronology.reaction_confirmation(
            self.direction, reaction, use_intrabar_start=False
        )

    def _first_reaction_after(
        self,
        trigger_event_time: datetime,
        *,
        not_before: datetime | None = None,
        start_position: int = 0,
    ) -> tuple[int, object] | None:
        reactions = self.reactions
        first_times = self._reaction_first_times
        confirmations = self._reaction_confirmations
        if (
            start_position >= 0
            and self._ordered_confirmations
            and type(trigger_event_time) is datetime and trigger_event_time.tzinfo is None
            and (not_before is None or (
                self._ordered_firsts and type(not_before) is datetime and not_before.tzinfo is None
            ))
        ):
            position = max(start_position, bisect_left(confirmations, trigger_event_time))
            if not_before is not None:
                position = max(position, bisect_left(first_times, not_before))
            return (position + 1, reactions[position]) if position < len(reactions) else None

        for number in range(start_position, len(reactions)):
            if (
                confirmations[number] >= trigger_event_time
                and (not_before is None or first_times[number] >= not_before)
            ):
                return number + 1, reactions[number]
        return None
```


### S Type-3 Reset leg gate

[`engine/pipeline/s_zone_detector.py:378-392`](../../../pipeline/s_zone_detector.py#L378)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:378-392 -->
```python
    def _type3_reset_leg(
        self, reset: object
    ) -> tuple[int, datetime, Decimal] | None:
        """Return the independent Type-3 inclusive Break-to-Reset geometry."""
        owner_match = self._opposite_by_first_index.get(
            int(getattr(reset, "from_first_idx"))
        )
        if owner_match is None:
            return None
        _, owner = owner_match
        start_index = int(getattr(owner, "break_idx"))
        end_index = self._main_index(self._reset_time(reset))
        if end_index < start_index:
            return None
        return self._candidate_source_last(start_index, end_index)
```


### Strict Reset evidence and canonical Order_B selection

[`engine/pipeline/order_audit_engine.py:139-375`](../../../pipeline/order_audit_engine.py#L139)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:139-375 -->
```python
def order_b_reset_event_time(
    direction: str, chronology: object, reset: object,
) -> datetime | None:
    """Resolve a main-candle Reset to its first strict selected-RAW crossing."""
    precise = getattr(reset, "second_time", None)
    if precise:
        return chronology.reset_time(reset)
    reset_index = int(getattr(reset, "index"))
    start = chronology.times[reset_index]
    left = bisect_left(chronology.second_times, start)
    right = bisect_left(chronology.second_times, start + chronology.timeframe)
    level = as_decimal(getattr(reset, "broken_level"))
    if chronology.lower_index is not None:
        crossing = (
            chronology.lower_index.first_less(left, right, level)
            if direction == "bullish" else
            chronology.lower_index.first_greater(left, right, level)
        )
    else:
        attribute = "low" if direction == "bullish" else "high"
        crossing = next((
            index for index in range(left, right)
            if (
                as_decimal(getattr(chronology.seconds[index], attribute)) < level
                if direction == "bullish" else
                as_decimal(getattr(chronology.seconds[index], attribute)) > level
            )
        ), None)
    return None if crossing is None else chronology.second_times[crossing]


def _order_b_boundary(chronology, first: int, last: int, attribute: str):
    anchor = as_decimal(getattr(chronology.candles[first], attribute))
    source_index, boundary = first, anchor
    for index in range(first + 1, last + 1):
        value = as_decimal(getattr(chronology.candles[index], attribute))
        if (value < boundary if attribute == "low" else value > boundary):
            boundary, source_index = value, index
    return anchor, boundary, source_index


def _order_b_crossing(chronology, attribute: str, left: int, boundary: Decimal):
    right = len(chronology.second_times)
    if left >= right:
        return None
    index = chronology.lower_index
    if index is not None:
        find = index.first_less if attribute == "low" else index.first_greater
        position = find(left, right, boundary)
    else:
        position = None
        for cursor in range(left, right):
            value = as_decimal(getattr(chronology.seconds[cursor], attribute))
            if (value < boundary if attribute == "low" else value > boundary):
                position = cursor
                break
    return chronology.second_times[position] if position is not None else None


def discover_order_b_reset_legs(
    direction: str,
    chronology: object,
    trend_reactions: Sequence[object],
    resets: Sequence[object],
    opposite_reactions: Sequence[object],
    post_stops: Sequence[PostBehaviorStop],
    a_formation_times: Sequence[datetime],
    *,
    behavior_anchors: Sequence[OrderBBehaviorAnchor] = (),
    _boundary=None,
    _crossing=None,
) -> list[OrderBResetLeg]:
    """Find Order_B from post-stop HH/LL reset-leg geometry.

    The stop event opens eligibility, but the geometric anchor is the latest
    accepted behavior that already exists before the Reset Reaction First
    candle, regardless of whether that behavior is dominant.  Bearish uses
    the highest High from the anchor behavior candle through the Reset
    Reaction FirstGreen; Bullish mirrors it with the lowest Low through
    FirstRed.  The boundary must extend strictly beyond the anchor behavior
    candle and the reset Reaction must start strictly after that boundary
    source.  Order_B selection is owned by the calculation timeframe: the
    first main candle containing a strict post-Reset boundary crossing opens
    the opposite-Reaction gate, and a canonical opposite Reaction whose First
    is that same main candle is eligible.  Lower-timeframe chronology is kept
    only to prove that the crossing occurs after the exact Reset and, when
    needed, that confirmation occurs strictly after the crossing.
    """
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    if not post_stops or not behavior_anchors:
        return []

    lower_times = chronology.second_times
    opposite = chronology.opposite_direction(direction)
    attribute = "low" if direction == "bullish" else "high"
    boundary_at = _boundary or (lambda first, last: _order_b_boundary(chronology, first, last, attribute))
    crossing_after = _crossing or (
        lambda time, level: _order_b_crossing(chronology, attribute, bisect_right(lower_times, time), level)
    )

    same_direction = sorted(
        (
            chronology.reaction_confirmation(direction, reaction),
            int(getattr(reaction, "first_idx")),
            int(getattr(reaction, "break_idx")),
            ordinal,
            reaction,
        )
        for ordinal, reaction in enumerate(trend_reactions)
    )
    same_by_first: dict[int, list[tuple[datetime, int, int, int, object]]] = {}
    for item in same_direction:
        same_by_first.setdefault(item[1], []).append(item)

    opposite_direction = sorted(
        (
            chronology.reaction_confirmation(opposite, reaction),
            int(getattr(reaction, "first_idx")),
            int(getattr(reaction, "break_idx")),
            number,
            reaction,
        )
        for number, reaction in enumerate(opposite_reactions, start=1)
    )
    reset_events = sorted(
        (
            event_time,
            int(getattr(reset, "from_first_idx")), ordinal, reset,
        )
        for ordinal, reset in enumerate(resets)
        if (event_time := order_b_reset_event_time(direction, chronology, reset))
        is not None
    )
    stops = sorted(
        post_stops,
        key=lambda item: (
            item.event_time, item.behavior_source_time,
            item.behavior_source_index, item.behavior_type,
        ),
    )
    stop_times = [item.event_time for item in stops]
    anchors = sorted(
        behavior_anchors,
        key=lambda item: (
            item.behavior_source_time, item.behavior_source_index,
            item.priority, item.number, item.behavior_type,
        ),
    )
    anchor_times = [item.behavior_source_time for item in anchors]
    a_times = sorted(a_formation_times)

    found: list[OrderBResetLeg] = []
    for reset_time, reset_first, _ordinal, reset in reset_events:
        current_candidates = [
            item for item in same_by_first.get(reset_first, ())
            if item[0] < reset_time
        ]
        if not current_candidates:
            continue
        current = current_candidates[-1]
        current_first_time = chronology.times[current[1]]

        stop_position = bisect_left(stop_times, current_first_time) - 1
        if stop_position < 0:
            continue
        post_stop = stops[stop_position]

        anchor_position = bisect_left(anchor_times, current_first_time) - 1
        if anchor_position < 0:
            continue
        anchor = anchors[anchor_position]
        if anchor.behavior_source_index > current[1]:
            continue

        anchor_extreme, boundary, source_index = boundary_at(anchor.behavior_source_index, current[1])

        extends_anchor = (
            boundary < anchor_extreme
            if direction == "bullish" else boundary > anchor_extreme
        )
        if not extends_anchor:
            continue
        # The Reset Reaction itself must occur after the LL/HH source.
        if source_index >= current[1]:
            continue

        strict_break_time = crossing_after(reset_time, boundary)
        if strict_break_time is None:
            continue
        strict_break_index = chronology.main_index(strict_break_time, clamp=True)

        # Order_B is a calculation-timeframe rule.  The exact lower-TF crossing
        # proves the break happened after Reset and remains audit provenance,
        # but it must not disqualify a canonical opposite Reaction whose First
        # belongs to the same calculation candle as that strict break.
        #
        # A newly formed accepted A is likewise compared by its owning main
        # candle.  This keeps lifecycle expiry on the configured calculation
        # timeframe while preserving lower-TF chronology only where exact
        # within-candle ordering is genuinely required.
        next_a_position = bisect_right(a_times, current_first_time)
        if (
            next_a_position < len(a_times)
            and chronology.main_index(a_times[next_a_position], clamp=True)
            <= strict_break_index
        ):
            continue

        physical = next((
            item for item in opposite_direction
            if strict_break_index <= item[1]
            and strict_break_time < item[0]
        ), None)
        if physical is None:
            continue

        found.append(OrderBResetLeg(
            post_stop=post_stop,
            anchor_behavior_type=anchor.behavior_type,
            anchor_behavior_source_index=anchor.behavior_source_index,
            anchor_behavior_source_time=anchor.behavior_source_time,
            anchor_behavior_extreme=anchor_extreme,
            reset_reaction=current[4],
            reset_confirmation_time=current[0],
            reset_source_index=int(getattr(reset, "index")),
            reset_broken_level=as_decimal(getattr(reset, "broken_level")),
            reset_time=reset_time,
            leg_boundary=boundary,
            leg_source_index=source_index,
            leg_source_time=chronology.times[source_index],
            strict_break_time=strict_break_time,
            reaction_number=physical[3],
            physical_reaction=physical[4],
            physical_confirmation_time=physical[0],
        ))
    return found
```


### Direct geometry and initial stopped-A acceptance

[`engine/pipeline/order_audit_engine.py:689-761`](../../../pipeline/order_audit_engine.py#L689)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:689-761 -->
```python
    def _first_healthy_direct_geometry(
        self, start: datetime, allow_bounded_continue: bool = False,
    ) -> tuple[int, object, datetime] | None:
        """Return the first healthy geometry after an A/S/E strict stop.

        A candidate completes normally when the active prior reaction is not
        Reset before its confirmation. If that prior reaction is Reset first,
        the search restarts strictly after the Reset candle and the first
        complete geometry owns the new leg.
        """
        if self.direct_geometry_finder is None:
            return None
        # Geometry needs its complete context candle at or after the exact
        # stop event. A First candle that already opened before the lower-time-
        # frame stop cannot be attributed to that stop.
        search_index = self._main_index(start)
        search_event = start
        restarted = False
        while search_index <= self.end_index:
            candidate = self.direct_geometry_finder(
                self.order_direction, search_index, self.end_index, search_event
            )
            if candidate is None:
                return None
            first = self._reaction_first_time(candidate)
            if (
                first in self.blocked_order_first_times
                and first == self.times[self._main_index(start)]
            ):
                search_index = int(getattr(candidate, "first_idx")) + 1
                search_event = first
                continue
            confirmation = self._confirmation_for(
                candidate, self.order_direction
            )
            owner_position = bisect_right(
                self._opposite_confirmations, search_event
            ) - 1
            prior = (
                self.opposite_reactions[owner_position]
                if owner_position >= 0 else None
            )
            reset_before_confirmation = None
            if prior is not None:
                for reset_time in self._opposite_reset_times_by_first.get(
                    int(getattr(prior, "first_idx")), []
                ):
                    if search_event < reset_time <= confirmation:
                        reset_before_confirmation = reset_time
                        break
            if reset_before_confirmation is not None:
                search_index = self._main_index(reset_before_confirmation)
                search_event = reset_before_confirmation
                restarted = True
                continue

            identity = (
                int(getattr(candidate, "first_idx")),
                int(getattr(candidate, "break_idx")),
            )
            canonical_position = self._opposite_identity_position.get(identity)
            if canonical_position is None:
                # Order_A is a physical Order and may only be created from a
                # canonical valid Reaction. Gate-bounded geometry can remain
                # internal continuation evidence, but it must never bypass
                # Reaction/Reset ownership and become Order_A. Canonical
                # fallback is handled by `_direct_parent_stop_order`.
                return None
            candidate = self.opposite_reactions[canonical_position]
            number = canonical_position + 1
            confirmation = self._opposite_confirmations[canonical_position]
            return number, candidate, confirmation
        return None
```

[`engine/pipeline/order_audit_engine.py:794-806`](../../../pipeline/order_audit_engine.py#L794)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:794-806 -->
```python
    def _trend_leg_order_position(self, confirmation: datetime, trend: object) -> int | None:
        if bool(getattr(trend, "behavior_internal", False)):
            return None
        candidate = self.direct_geometry_finder(
            self.order_direction, int(getattr(trend, "break_idx")), self.end_index, confirmation,
        )
        if candidate is None or getattr(candidate, "order_gate_decision", None) != "continue":
            return None
        self._confirmation_for(candidate, self.order_direction)
        if self._reaction_first_time(candidate) <= confirmation:
            return None
        # Only geometry in the canonical opposite stream is eligible here.
        return self._opposite_identity_position.get(reaction_identity(candidate))
```

[`engine/pipeline/order_audit_engine.py:2520-2620`](../../../pipeline/order_audit_engine.py#L2520)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:2520-2620 -->
```python
    def _initialize_stopped_a_order_lookup(self) -> None:
        """Index the native opposite Reaction stream for stopped-A gates."""
        self._opposite_by_first_index = {
            int(getattr(item, "first_idx")): (number, item)
            for number, item in enumerate(self.opposite_reactions, start=1)
        }
        # Performance implementation detail: the authoritative Order chronology
        # is immutable for this detector run. Build its exact sort order once and cache
        # the first qualifying canonical Order for each stopped-A gate.
        self._opposite_order_matches = sorted(
            (
                self._reaction_confirmation_time(item, self.order_direction),
                int(getattr(item, "first_idx")),
                int(getattr(item, "break_idx")),
                number,
                item,
            )
            for number, item in enumerate(self.opposite_reactions, start=1)
        )
        self._opposite_order_confirmation_times = [
            item[0] for item in self._opposite_order_matches
        ]
        self._first_canonical_order_cache: dict[
            datetime, tuple[int, object, datetime] | None
        ] = {}

    def _first_order_after(
        self, a_stop_event_time: datetime
    ) -> tuple[int, object, datetime] | None:
        """Resolve the first physical Order_A independently after each A stop.

        Opposite Order geometry must not inherit the normal same-direction
        Reaction stream's previous-First ownership.  A valid post-stop First
        can be nested inside an earlier, still-open opposite Reaction.  Keep
        the canonical identity/number when the geometry is already present;
        otherwise use reaction number zero (no invented public Reaction).
        The same immutable chosen physical identity is shared by S and E audit.
        """
        native = self._first_canonical_order_after(a_stop_event_time)
        if self.initial_order_geometry is None:
            return native

        gate_index = self._main_index(a_stop_event_time)
        physical = self.initial_order_geometry(
            gate_index, a_stop_event_time, self.end_index
        )
        if physical is None or getattr(physical, "break_idx", None) is None:
            return native
        first_index = int(getattr(physical, "first_idx"))
        if first_index < gate_index:
            return native
        confirmation = self._reaction_confirmation_time(
            physical, self.order_direction
        )
        if confirmation <= a_stop_event_time:
            return native

        identity = reaction_identity(physical)
        mapped = self._opposite_by_first_index.get(first_index)
        if mapped is not None and reaction_identity(mapped[1]) == identity:
            number, physical = mapped
            confirmation = self._reaction_confirmation_time(
                physical, self.order_direction
            )
        else:
            # Order-only physical geometry is not a new canonical Reaction.
            number = 0
        independent = (number, physical, confirmation)
        if native is None:
            return independent
        # A stopped parent owns its first post-stop First, not whichever
        # unrelated continuous-stream Reaction happens to be published.
        if (
            first_index, confirmation
        ) < (
            int(getattr(native[1], "first_idx")), native[2]
        ):
            return independent
        return native


    def _first_canonical_order_after(
        self, a_stop_event_time: datetime
    ) -> tuple[int, object, datetime] | None:
        """Find the first confirmed native Order whose First can follow this gate."""
        cache = self._first_canonical_order_cache
        if a_stop_event_time in cache:
            return cache[a_stop_event_time]

        gate_index = self._main_index(a_stop_event_time)
        position = bisect_right(
            self._opposite_order_confirmation_times, a_stop_event_time
        )
        match = None
        for index in range(position, len(self._opposite_order_matches)):
            confirmation, first_index, _, number, reaction = self._opposite_order_matches[index]
            if first_index >= gate_index:
                match = number, reaction, confirmation
                break
        cache[a_stop_event_time] = match
        return match
```


### Final internal behavior filter boundary

[`engine/pipeline/lifecycle_engine.py:1496-1507`](../../../pipeline/lifecycle_engine.py#L1496)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:1496-1507 -->
```python
def filter_internal_behavior_outputs(
    a_zones,
    s_zones,
    e_zones,
    stopalls,
    opposite_reactions,
    opposite_internal_identities,
    all_behavior_reactions,
):
    """Return calculation-valid outputs without obsolete secondary-Order filtering."""
    del opposite_reactions, opposite_internal_identities, all_behavior_reactions
    return list(a_zones), list(s_zones), list(e_zones), list(stopalls)
```

## Verification evidence

| Check | Result |
| --- | --- |
| Focused Reaction, trend bootstrap, chronology and bucket tests | PASS, 41 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both directional References |
| Full historical RAW parity against a new-language implementation | NOT RUN |
