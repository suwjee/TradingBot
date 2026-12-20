---
title: Historical primary structure and trend-transition teaching
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Dated project-specific assistant notes
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:17:42+03:30
---

# Historical primary structure and trend-transition teaching

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## 20261101T150213-tradingbot-ph3-trend-reversal-pending

> # TradingBot teaching: PH3 bearish-to-bullish reversal (pending approval)
>
> Recorded at: 2026-11-01T15:02:13+03:30
> Workspace: TRADINGBOT_ROOT
> Status: USER-TAUGHT REQUIREMENTS; NOT IMPLEMENTED; material questions pending.
> The user explicitly requested durable memory and implementation only after their confirmation. This note records the teaching, not a silently approved canonical/Vault update.
>
> ## Requested rules
>
> - New teaching applies to bearish trends unless the user explicitly says bullish.
> - PL circle radius must become 4px (8px diameter).
> - An MBL not crossed strictly must extend at least 300 calculation candles.
> - The bearish PH sequence needs three valid PHs and must not count beyond PH3.
> - A strict upward price crossing of the confirmed PH3 high reverses the bearish trend to bullish; equality does not qualify.
> - Start new bullish calculation at the crossing calculation candle itself, including that candle. All earlier candles/state must be excluded from the new calculation, as if they did not exist.
> - Find a bullish Reaction after reversal without applying the Reset rule. The duration/scope of this Reset exception remains to be clarified.
> - Do not infer an unrequested bullish PH/PL mirror or reverse transition.
>
> ## User-supplied example (expected outcomes)
>
> RAW: FXCM/USOIL/RAW FXCM_USOIL 5S FROM 2026-10-01 22-00-00 TO 2026-10-31 00-14-55.json
> Calculation timeframe: 30 seconds; initial direction: bearish.
> All three anchors are declared correct by the user:
> - PH1: 2026-10-07 00:13:30; valid=True.
> - PH2: 2026-10-07 03:55:30; valid=True.
> - PH3: 2026-10-07 04:47:00; valid=True; high=90.573.
> - Crossing candle: 2026-10-07 16:57:30. User typed the date as "2026.7.10"; RAW evidence below supports October 7.
> - Expected bullish FirstRed: 16:57:30; BoxTop source: 16:57:30; BoxBottom source: 16:59:30; Break: 17:00:30, on that date.
>
> ## Fresh read-only evidence
>
> Actual RAW exists under apps/chart/state/data/RAW/FXCM/USOIL/.
> Decimal RAW scan after PH3 main candle found first High>90.573 at 2026-10-07 16:57:30 Asia/Tehran; the 5-second row high is 90.622.
> 30-second aggregation: PH3 high=90.573; crossing candle O=90.534 H=90.622 L=90.492 C=90.492 (red); 16:59:30 low=90.364; 17:00:30 high=90.654.
> This verifies bounded price/color/time evidence only. Engine PH validity, Reaction acceptance, full pipeline and market regression: NOT RUN.
> Live source has circle default 12px; Chart MBL fallback and bridge cap both 100 candles; no PH3 counting cap; primary bridge gate is bearish-only.
> Vault deliberately excludes standalone PH/PL/MBL concepts; Reaction evidence warns of unresolved REF-REACTION-SUCCESSOR. Do not import excluded concepts or resolve that ambiguity without authorization.
> Existing dirty/untracked repository work was inspected and preserved; no repository files were changed.
>
> ## Clarifications needed before implementation
>
> 1. Does the PH3 cap apply separately to each independent cycle or once to the entire active bearish trend?
> 2. Is Reset ignored only while finding the first bullish Reaction after reversal, or throughout subsequent bullish calculation?
> 3. After the initial bullish Reaction, should all existing bullish stages (Blue/A/S/E/Order) continue normally from the new boundary?
> 4. At reversal, do all active bearish cycles stop processing new events, while their historical results remain visible?
> 5. For an unbroken MBL beyond 300 candles, keep extending to the current candle/actual strict crossing, or use a fixed 300-candle display endpoint? Stop at an earlier strict crossing if one exists.
> 6. Is 4px a configurable default or a required radius for all PL circles, including saved settings?
>
> Implementation remains pending the user's clarification and confirmation. Re-discover current source and instructions before implementing.

## 20261101T151057-tradingbot-ph3-reversal-clarifications

> # TradingBot PH3 reversal: user clarifications
>
> Recorded at: 2026-11-01T15:10:57+03:30
> Workspace: TRADINGBOT_ROOT
> Status: USER-CLARIFIED REQUIREMENTS; implementation awaits final confirmation.
> This supplements 20261101T150213-tradingbot-ph3-trend-reversal-pending.md.
> These rules supersede conflicting pending interpretations in that earlier note.
>
> ## Clarified rules
>
> 1. Cycle identity does not limit reversal: the first PH3 whose high is strictly crossed starts the bullish trend, whichever cycle owns that PH3. Preserve the taught PH3 numbering ceiling; do not create PH4 as a substitute for reversal.
> 2. Ignore Reset only when finding the first bullish Reaction after the bearish-to-bullish transition. This exception does not disable Reset for subsequent normal bullish calculation.
> 3. All new bullish calculations start at the crossing calculation candle itself. For the taught case, that is 2026-10-07 16:57:30 Asia/Tehran. Prior candles and prior calculation state cannot influence the new calculation. After the first bullish Reaction, continue the existing bullish Blue/A/S/E/Order pipeline under its normal rules from this new input boundary.
> 4. Once the trend reverses to bullish, stop all bearish cycles and bearish calculations. Preserve their existing elements and objects on the Chart as historical results; do not continue or extend bearish calculation after the transition.
> 5. MBL display extension has a maximum of 400 calculation candles. If a strict break occurs sooner, end at that break; if no strict break occurs within the cap, end at 400 candles. This replaces the earlier 300-candle request and any interpretation requiring extension beyond 400.
> 6. The original requested PL circle radius remains 4px (diameter 8px). The user did not separately answer the previous question about custom/saved settings; do not infer permission to remove appearance controls or overwrite unrelated custom preferences.
>
> ## Retained example and boundaries
>
> The three user-approved bearish PH source times remain 00:13:30, 03:55:30 and 04:47:00 on 2026-10-07; PH3 high=90.573.
> Expected first bullish Reaction: FirstRed=16:57:30, BoxTop source=16:57:30, BoxBottom source=16:59:30, Break=17:00:30.
> Equality is not a strict PH3 or MBL crossing.
> No unrequested bullish PH/PL mirror or future bullish-to-bearish transition rule is authorized by this teaching.
> The earlier RAW read was bounded price/time evidence, not an Engine or market-regression PASS.
>
> ## Work state
>
> Only these memory notes were written. No product code, accepted Reference or Vault content has been changed.
> The initial user instruction explicitly reserved implementation until user confirmation. Their latest message supplies semantic answers; present the consolidated rules for final confirmation before implementation.

## 20261101T152509-tradingbot-bullish-transition-chart-markers

> # TradingBot bullish-transition Chart markers
>
> Recorded at: 2026-11-01T15:25:09+03:30
> Workspace: TRADINGBOT_ROOT
> Status: USER-TAUGHT VISUAL REQUIREMENTS; NOT IMPLEMENTED.
> Supplements 20261101T151057-tradingbot-ph3-reversal-clarifications.md.
> The original user confirmation gate for product implementation remains pending.
>
> ## Explicit user requirements
>
> - Draw a green dashed vertical line at the first candle starting the bullish trend.
> - Locate the 50th candle relative to the bullish-start candle and place a bullish-trend icon 100px above that candle.
> - Icon size is 20px. Follow the supplied green upward zigzag-arrow reference, with a cleaner, more polished execution than the rough example.
> - The screenshot illustrates the vertical start marker and the elevated trend icon.
> - This is a Chart feature request extending the existing trend-reversal teaching. The interrupted prior request to erase a selected screenshot area does not authorize repository edits.
>
> ## Interpretation and proposed presentation
>
> - The vertical marker refers to the Engine-owned bullish transition candle, not a candle-color search. In the taught RAW example, the transition candle is the red FirstRed at 2026-10-07 16:57:30 Asia/Tehran.
> - Match the example with a vertical line across the plot height.
> - Propose a 20x20 CSS-pixel green vector zigzag arrow with clean rounded joins and a transparent background; retain the user's reference shape.
> - Anchor the icon horizontally to the selected target candle, and use that candle's High for the vertical reference.
> - Keep the icon size and 100px separation in screen pixels while positions follow chart pan/zoom.
> - Engine owns the actual reversal event; Chart must render its finalized event rather than independently detecting a trend.
>
> ## Two placement questions still open
>
> 1. Inclusive count (start candle is 1; target offset=49) or 50 subsequent candles (target offset=50)? For an uninterrupted 30-second sequence starting 16:57:30, these are 17:22:00 and 17:22:30 respectively. Count actual calculation candles, not elapsed time across missing rows or session gaps.
> 2. Does 100px measure from target candle High to the icon's bottom edge or to its center? Proposed interpretation: bottom edge, giving 100px of visible clearance.
>
> No product code, image edit, accepted Reference or Vault content was changed in this turn. The image paths are temporary attachment references; no durable asset was installed.

## 20261101T162423-tradingbot-ph3-reversal-implemented

> # TradingBot PH3 reversal and Chart markers: approved and implemented
>
> Recorded at: 2026-11-01T16:24:23+03:30
> Workspace: TRADINGBOT_ROOT
> Status: IMPLEMENTED AND VERIFIED for the stated scopes.
> This supersedes the pending-approval status of the three earlier 2026-11-01 PH3/visual teaching notes. The user explicitly authorized implementation after clarifying that the start candle counts as 1 and the 100px distance ends at the icon's bottom edge.
>
> ## Approved rules
>
> - Bearish PH counting stops at PH3. The first strict upward stop of any confirmed physical PH3, from any cycle, starts the bullish regime; equality never reverses.
> - Stop all bearish cycles and calculation continuation. Keep their finalized historical Chart objects.
> - Include the complete crossing main candle in a physically independent bullish input; exclude all earlier candles and calculation state.
> - Only the first new bullish Reaction bypasses the previous-leg/Reset context. Subsequent Reset/Blue/A/S/E/Order behavior remains normal. No bullish primary mirror or later reverse-transition mirror was authorized.
> - PL circle default radius is 4px; explicit appearance customization remains supported.
> - MBL ends at an earlier strict crossing or a maximum of 400 actual analysis candles, including the latest leg. This supersedes the initial 300-candle teaching and old 100-candle behavior.
> - Green dashed full-height line at the bullish-start candle. Green upward zigzag icon20x20 CSS px centered on actual candle50, counting start1 (offset49). Icon bottom is 100px above that candle's High. Pixel size/clearance stay fixed under zoom.
>
> ## Fresh verification and implementation evidence
>
> Implementation was transferred from a managed worktree to the original live checkout with original-byte guards; 13 pre-existing dirty/untracked files and authoritative RAW remained byte-unchanged.
> Engine unit suite210, Chart suite255, documentation suite31, production build, exact Reference reconstruction and full anti-drift: PASS.
> Full supplied October USOIL 5s RAW at 30s: PH1 00:13:30, PH2 03:55:30, PH3 04:47:00 on 2026-10-07; PH3 High90.573. Reversal16:57:30; bullish FirstRed/BoxTop16:57:30, BoxBottom16:59:30, Break17:00:30. Target candle50 is17:22:00.
> Independent old-engine prefix matched all eleven calculation/primary arrays except approved MBL cap and stopped-cycle status. Physically isolated fresh suffix matched all bullish output fields after index translation.
> Actual complete-RAW HTTP calculation and bounded live-checkout HTTP acceptance: PASS. Playwright Chrome checked desktop/laptop rendering with no page errors and exact20px/100px geometry.
> Fresh reviewer found horizon gating, explicit PH-radius override and historical hit/selection clipping regressions; all reproduced with failing tests and fixed.
> Full-month comparable CLI time: baseline90.04s, changed107.90s. This is a semantic change with independent prefix/suffix recomputation, not an optimization.
> Main Chart server5173 was restarted through the maintained dev-server entry point after verifying no active child work; current renderer and Engine fingerprint were verified. User can refresh and Apply the indicator for the desired range.
> No commit, push, release or Graphify execution occurred.
>
> ## Durable locations and limitations
>
> Report: engineering/verification/bullish-transition-2026-11-01/README.md (includes screenshots and small evidence).
> Changed existing owners: engine/pipeline/PL_PH_detector.py, engine/pipeline/reaction_engine.py, engine/bridge/trading_pipeline.py, Chart primary-structure renderer and main integration.
> Both accepted Algorithm References contain the approved delta, regenerated changed-owner AST indexes and exact current Source.
> Knowledge Vault capture remains pending: its maintained maintenance/sync_sources.py skips dirty/uncommitted source and requires a later authorized commit/capture review. Do not bypass this policy or add the explicitly excluded standalone PH/PL/MBL concepts.
> Broader independent market correctness beyond the stated full USOIL case and bounded compatibility input: NOT RUN.

## 20261101T171037-bullish-icon-28px

> # TradingBot bullish icon appearance follow-up
>
> Recorded at: 2026-11-01T17:10:37+03:30
> User request: make the bullish icon slightly larger, clearer and more attractive.
> Implementation choice: 28x28 CSS pixels, replacing the earlier 20x20 default; stronger scaled stroke and a filled arrowhead. The user did not specify an exact new pixel size.
> Preserved: actual candle50 counting start1 (offset49), icon bottom 100px above candle High, green dashed start line, all Engine calculations.
> Updated the existing Chart renderer, geometry expectations and presentation prose in both accepted References. Guarded transfer to TRADINGBOT_ROOT completed; pre-existing user work and Engine Source hashes remained unchanged.
> Verification this follow-up: Chart255 tests PASS; production build PASS; exact Source reconstruction PASS; anti-drift PASS; Chrome/Playwright desktop and laptop geometry28x28/100px and no page errors PASS. A new Engine market replay was NOT RUN for this appearance-only edit. Browser rendering reused the preceding transition task's verified full-RAW payload.
> Report: engineering/verification/bullish-icon-2026-11-01/README.md in the worktree and original checkout. Live port5173 serves the updated renderer after a maintained hidden restart. No commit/push/release/Graphify execution.
> This note supersedes only the 20px icon size in the earlier completed PH3 note; all approved trading rules there remain unchanged.

## 20261101T192733-bullish-primary-mirror-500px

> # Approved bullish primary mirror and final icon clearance
>
> Recorded at: 2026-11-01T19:27:33+03:30
> User approved full bullish primary mirror, final PL precedence and red bearish-start icon, then explicitly said continue.
> Bullish main PL1/resetPL1 accepts native conceptual bullish A/B; PL2/3 A. Secondary PH1..3 accepts conceptual bearish A/B, postPH3 Orders retained with noPH4. MBL is fixed maximum High second matching behavior through strict StopAll-Low break; formed after owning firstPL. Matching starts at StopAll3+ with same dominant family/number rules. Primary PL minima and secondary PH maxima include whole trigger/Order-stop main candles, earliest equal source.
> Mirror preserves strict boundaries, Decimal, event chronology, independent cycles, native Order identity/causes, Reset geometry and local reset counts. Lower next final physical PL continues numbering despite localPL1 reset. First strict stop of any confirmed finalPL3 ends bullish globally and starts fresh bearish input at the complete crossing main candle; only first Reaction bypasses prior Reset context. Repeated regimes alternate with independent state.
> Bullish PL: pink upward double-chevron below Low, label below. Bullish PH: green circle radius4 above High, label above. Arrow12,label12,gaps12/10; preserve explicit settings. Circle opacity remains shape-based.
> LATEST explicit user clarification: trend icon size stays28x28 CSS pixels; clearance for BOTH directions is500px (supersedes old100px). Bullish icon bottom500above targetHigh; bearish red downward icon top500below targetLow. Actual target candle50 counting start1 (offset49), vertical dashed direction-color line at start.
> Implemented in existing primary/audit/reaction/bridge and Chart owners; accepted References and owner docs synchronized. No standalone primary Vault nodes; clean-source Vault capture remains pending.
> PASS: Engine242, Chart260, doc31, builds, exactReferences14owners, fullanti-drift. FullUSOIL309266RAW at30s produced57840main; original bearish prefix all16fields equal; independent fresh bullish207697rows and later bearish47375rows matched all compared fields; realHTTP200/cachemiss matchedCLI. RAW checks23point extrema/Order stops,7MBLs,2primary3stops/candle50. Chrome desktop/laptop28px/500px and hide/restore PASS. Independent review found report-container and opacity regressions, both red/green fixed.
> New actual bearish start2026-10-27 20:01:00 main, exact strictPL3 stop20:01:20, PL3price99.822; candle50 20:25:30 Low99.978 (Tehran). Evidence anchors only, no hardcoding.
> Guarded transfer32files to TRADINGBOT_ROOT;30 other initial dirty/untracked files byte-unchanged. Two prior user-edited docs three-way merged. Live tests/build/source checks and bounded bullishHTTP pass; served renderer28/500. No commit/stage/push/release/Graphify.
> Report: engineering/verification/bullish-primary-mirror-2026-11-01/README.md. Broader independent all-market correctness NOT RUN.

## 20261101T203048-trend-icon-clearance-100-only

> # Latest trend icon clearance and deferred modes
>
> Recorded at: 2026-11-01T20:30:48+03:30
> User explicitly cancelled adding Auto/Manual for now and required preserving the existing automatic calculations; do not implement the pending manual continuation design without a new request.
> Latest icon rule supersedes the earlier500px note: both icons remain28x28CSS pixels, centered on actual candle50 counting start1. Bullish icon bottom100px above that candle High; bearish icon top100px below that candle Low.
> Only renderer clearance constant, its existing geometry expectations and active presentation prose in both References changed. Engine Source and30 other previous-task files were verified byte-unchanged. Historical500px evidence is preserved as historical.
> PASS:27geometry tests, fullChart260, build, exactReference reconstruction14owners, fullanti-drift, Chrome desktop/laptop100px/28px and actual live served renderer. Four guarded files transferred to TRADINGBOT_ROOT and live5173 restarted with no active calculations; Engine source fingerprint unchanged. No new market replay was run for this display-only edit.
> Ignored evidence: apps/chart/state/tmp/icon-clearance-100/final.json and browser-qa.json in worktree. No commit/push/release/Graphify.
