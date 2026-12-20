---
title: TradingBot project decisions and user preferences
document_role: reference
lifecycle: maintained
owner: ai-engineering-workflow
scope:
  - Durable domain, Chart, acquisition, cache, launcher and release decisions
created_at: 2026-12-19T22:12:17+03:30
last_modified_at: 2026-12-20T15:51:15+03:30
---

# Project decisions and user preferences

Use these user-established decisions to orient new tasks. Current governing authority, Source and maintained owners determine the actual contract. Check prior decisions against any later explicit request; the [historical archive](../../archive/ai/README.md) retains teaching, superseded designs and prior scoped instructions.

## Engineering, trading and research

| Topic | Durable requirement |
| --- | --- |
| Exact-output refactor | Preserve full native Decimal behavior and stable bytes, both directions, Apply and Live; compare equivalent horizons, measure performance, evidence limits and memory. Python is the present runtime. |
| Engine work | Current full production closure, exact chronology, physical Order and cause provenance; no hard-coded examples. Preserve first Reaction after transition, independent regimes, earlier verified Live decisions while valid. |
| Primary | Keep accepted A→S→E→StopAll→PL/PH→trend-change sequence. Explicitly protect existing PL-1/PH-1 where requested; point confirmation may precede reversal. Verify named candles in native and public outputs with their actual roles. |
| S/E semantics | Honor specified source interval, activation gate and independent S acceptance; accepted stopped S Red seeds eligible Red E descendants with original physical Order and lifecycle. Mirror direction correctly. |
| E +n | Auxiliary +1, +2, … chains follow their own native stopped Order/strict-stop sequence after PL3/PH3; never alter normal trend or native primary calculation. No T/F on extensions. Show/hide labels, arrows, associated Orders and stop geometry together, mirrored by primary style. |
| Rule teaching | Record explicit conditions and exceptions, group unresolved questions, get implementation authorization, and verify both directions against current authority. Schematics are illustrative. |
| RAW research | Keep immutable input, confirm actual events and confirmation chronology causally. Distinguish initial direction and eventual reversal, identify asset and sample, compare win rate/R multiples, costs, net/gross R, uncertainty and coverage. For requested 1R–10R research use reproducible per-position outcomes. |

See the [directional and companion References](../README.md), [knowledge and mirror procedure](knowledge-and-mirror.md), and [zero-difference engineering](../development/zero-difference-refactor.md). Historical lessons about T/F, Buy/Sell or other strategies must use current references and source. An old request to remove all assessment/positions was scoped to that revision; later accepted features need their own current evidence.

## Chart, indicator and drawings

- Only Live calculation switch controls Live. Selection/range labels copy their correct date/time or range. Manual Apply pauses shared RAW acquisition for that identity across tabs and resumes eligible Live afterward. On Live activation align To range through current accepted behavior.
- Each chart, applied direction/range/timeframe and cache ID retain independent result ownership. Live replaces the same selected cache's finalized result. Project cache distinguishes latest and loaded calculations; Undo/Redo restores previous/next successful Apply calculation from disk, including range, on same chart without rerunning Apply. Failed restores do not advance history.
- Project cache Saved shows relative age (e.g. `12d  10h  23m  32s ago`) with two spaces between numeric components; old Continue Live after load option was removed. Use current Live switch and compatible stored continuation proof.
- Indicator-object Duplicate captures exact chart coordinates and painted attachments (T/F when present, X, stars, N/A, other attached marks/icons and appropriate geometry), creates locked independent drawing, starts directly atop source, persists after disabling/removing indicator, and remains anchored to the same candle/time/price while chart moves or zooms.
- Drawing gestures preserve crosshair labels; Measure uses chart precision and correct selected range. Locked drawings can be selected, but independent movement requires unlocking. Changes in appearance or zoom must retain existing object alignment and responsive panning. Verify actual gesture and persisted coordinates, including sibling objects.
- Hide/Show drawings controls alert lines, markers and controls as well as manual drawings. Screenshots omit price-alert graphics. Keep latest-price priority on price scale; blue price-alert dots reveal label for two seconds on hover. Anchor dotted alert lines to most recent selected-timeframe candle touching alert price; alert triggering remains its own native observation contract.
- Display stable chart identity, original RAW provenance, source/main timeframe, direction and calculation range. Keep existing color, font, spacing, layout and toolbar conventions. On reports, copy events with direction, family and verdict, keep verdict and behavior in one chip when shown, support explicit export format and independent Bridge inclusion, preserve orderly indented JSON.
- Advanced Alert uses arbitrary chronological steps with required left-to-right AND/OR connectors. Enabled rules monitor their selected chart and cache in the local server. Every new or reapplied enabled rule and every reactivation starts a fresh interval at its activation timestamp. Match only event candles strictly after activation, display exact event-candle time for every matched step in Chart and desktop notifications and Rule log, and retain prior trigger history. Legacy saved alternatives remain supported. Desktop and Alarm are the currently available optional delivery channels.
- Screenshot, Manual Review, liquidity visibility, navigation, templates, calendar, drawing style and exact UI defaults are maintained in [UI/UX Reference](../architecture/ui-ux-reference.md). Earlier visual sizes and schematic-specific experiments remain historical.

## FARAZ, RAW, realtime and verification

- Add symbols using FARAZ dashboard links with Paste, OK and Cancel. Recognize broker-qualified symbols (e.g. FOREXCOM:XAUUSD) and bare Binance tickers (BTCUSDT, ETHUSDT_FUTURES, CAKEUSDT_FUTURES), including BTCUSDT among defaults. Parse symbol parameter, preserve provider underscore/bare packet form and broker identity. Compare actual provider packets and timestamps on export changes.
- RAW acquisition and verification use native RAW timeframe even if display differs. Routine realtime verification proceeds silently, manual Verify All displays checked, corrected and restored counts/completion. Verify All repairs gaps using confirmed provider data. Keep its original historical target pinned while latest acquisition and automatic indicator updates continue where compatible.
- Realtime Chart runs only with applicable per-symbol session policy. Pause acquisition between close +5 minutes and open −5 minutes with enabled state preserved; perform Verify All on activation and at requested market boundaries. Verify real polling intervals and committed RAW and Live publication even under background-tab timer throttling.
- Apply pauses same shared RAW across tabs and resumes at completion. Historical correction, restored gaps and revisions invalidate affected RAW lineage/checkpoints and recover from applied start or proven safe checkpoint. Live continuation remains equivalent to fresh Apply at equal target.
- Keep provider authentication and expired/rejected-session recovery distinct from local launcher availability. Use supported user session flow; real provider request or challenge may need user action. Do not expose session material. Keep RAW and saved user data protected.

See [Technical Architecture](../architecture/technical-architecture.md) and [Local State](../operations/local-state.md).

## Launcher and distribution

- Local Chart readiness must function offline. Optional Internet status/GitHub update checks must not delay startup. Recheck when connectivity returns. A responsive local API and Internet availability are separate states.
- Maintain local web application/launcher recovery: retry transient transport errors, retain loaded data, reconnect and catch up on recovery; actual unavailable services must be observable. Avoid unnecessary polling, bandwidth collection or other resource work that degrades Verify or candle acquisition.
- Resources displays CPU/RAM; remove per-project NETWORK bandwidth sampling. Restarting launcher starts Candles verified at zero in new launcher session; supervised Chart restarts within same session preserve count.
- Public consumer update path uses authorized production branch/GitHub release and installed metadata. Consumer installations should not require Git, a GitHub login or a .git folder. Preserve runtime and user state during updates. Inspect actual launcher-owned running process/API when troubleshooting.
- The primary development checkout and its running launcher must remain synchronized with the latest published release. After an isolated release, fast-forward the original source base and fetch release tags while retaining all unpublished local work; the ordinary production ZIP updater remains available for extracted consumer installs.
- Verify important tests and required candidate CI before an authorized release. Verify remote artifacts/refs after publication and record genuine partial states. Use [portable project instructions](project-instructions.md) for direct release trigger, versioning and title conventions.

## Cooking and independent Engine language

Cooking is a historical strategy workflow on active RAW chart with bounded range, timeframe and direction. Later text-authoring design replaced graphical builder. Its stages specify selection (from/to, tf, direction), ordered behavior conditions and EP/SL/TP. AND denotes sequential behavior confirmation in Cooking; use source-aware selectors defined in current catalog. Requested wildcard target sweep starts at 1R and proceeds in 1R increments. A date wildcard uses active RAW boundary. Verify actual supported behavior against live catalog, authoring UI, backend evaluator and outcomes.

The user separately considered a new indicator/Engine rule language, aimed at precision, expressiveness, readability and speed. This separate project was paused when Cooking resumed. No previously proposed syntax or runtime was selected. A source-first extraction into English documents in `engine/algorithms/NEW` was separately authorized; those extracts are historical Source snapshots. Removing older Algorithm workspace does not authorize deleting shared Engine or accepted References. Keep current Python optimization within its authorized scope.

## Applying prior decisions

For a new task, read its owning maintained reference, then current implementation and direct user request. If recent changes supersede one of these high-level decisions, update this register and owning contract with actual evidence. Keep historical training and implementation statements tied to source date; do not run old commands or begin old projects just because their records exist.
