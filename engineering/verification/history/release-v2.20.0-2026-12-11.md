---
title: TradingBot v2.20.0 engineering record
document_role: evidence
lifecycle: historical
owner: release-engineering
created_at: 2026-12-11T23:03:58+03:30
last_modified_at: 2026-12-11T23:13:22+03:30
---

# TradingBot v2.20.0 engineering record

This record covers the changes since the v2.19.0 main commit `866e5a4247e42dd6e86459bdaa7e657fd7a1116f`. The project references own the trading rules. The architecture and UI/UX documents describe the continuing runtime contracts.

## Engine behavior

- Directional PL/PH points 2 and 3 use the first eligible exact stop of a canonical native Order_A or Order_B. An eligible Order begins in the preceding primary point's strict-stop main candle or later and satisfies the native confirmation gate. The race uses the existing tie order and no additional Order_B box extension filter. The final physical primary source determines continuation across local cycles, including when a local counter resets.
- A confirmed directional point owns its physical source. When a StopAll continuation uses the exact stop of point 1 or 2 in its own donor candle, that gate is withdrawn. Independent StopAll gates can survive. If every gate is lost on the trigger candle, its donor has no public S/E fallback there. Reconciliation preserves historical boundary evidence and updates native and Bridge visibility for the current horizon.
- Confirmation of point 3 occurs at the eligible Order stop. A later strict break of the confirmed point initiates reversal. The gate and follow-on behavior apply to both the bullish PL path and bearish PH path.
- The December 9 XAUUSD example in the companion illustrates the correction. With 5-second RAW and 30-second analysis, the `04:37:30` Tehran candle stops PL-1 at `04:37:55` and has no final public behavior. The eligible Order_B stop at `06:31:15` confirms PL-2 at the `06:14:30` source and price `3736.62`.

See the [Bullish Reference](../../../engine/algorithms/TradingBot_Bullish_Algorithm_Reference_V5.4.33_Source_Synchronized.md), [Bearish Reference](../../../engine/algorithms/TradingBot_Bearish_Algorithm_Reference_V5.4.33_Source_Synchronized.md), and [primary-structure and T/F companion](../../../engine/algorithms/TradingBot_Primary_Structures_and_True_False_Algorithm_Reference.md#5-native-order-selection-and-point-confirmation).

## Calculation work

- Apply and Live reuse immutable market data across E and Order_B feedback within one calculation horizon. The shared data includes Reaction and Reset indexes, strict crossing results, range extrema, and scoped direct Order geometry and stop lookups. Each pass retains its own mutable accepted Order ledger. The E candidate merge consumes only the candidates needed and keeps existing tie priority.
- Live checks Internal Reaction containment from the retained checkpoint. It keeps one proven enclosing Reaction per blocked source and searches for other eligible owners if that owner or the inner path changes.
- A visibility ranks stopped owners once and queries eligible candidates in dominance order. Suppressed S evidence uses the ordered stop window bounded by the latest E decision and candidate A formation. Primary reconciliation revisits StopAll references when a relevant stop set changes or an earlier promotion can change donor eligibility.

See [Technical Architecture](../../docs/architecture/technical-architecture.md) and the [Live continuation and performance contract](../../docs/development/zero-difference-refactor.md#211-live-indicator-continuation-and-performance).

## Chart and saved calculations

- Enabling Indicator Calculation or choosing Continue Live after load catches up the displayed calculation through committed RAW, including during market Standby. The To handle follows the latest chart candle on activation, and publication advances it with the result while respecting a concurrent manual edit. Market acquisition continues on its own schedule.
- The Project cache dialog displays the calculation's analysis timeframe, direction, From/To range, save time in Tehran, and size on disk. A Loaded label tracks the displayed calculation. The list adapts to narrow viewports and preserves the detailed hover and keyboard-focus preview.

See the [UI/UX Reference](../../docs/architecture/ui-ux-reference.md).

## Regression coverage

The candidate adds or extends coverage for mirrored Order eligibility and physical point numbering, StopAll donor ownership, earlier primary promotion, E candidate priority and extrema ties, Order_B callback compatibility, and Live catch-up and saved cache behavior.

| Check | Result | Scope |
| --- | --- | --- |
| Engine tests | PASS | 767 tests. |
| Chart tests and build | PASS | 541 unit tests and 20 browser/integration tests. The production build completed. |
| Algorithm References | PASS | Both directional references matched the executable Engine source byte for byte. The standalone companion reconstructed 27 files, all byte-identical to the checkout. |
| Market replay | PASS | 397,000 FXCM USOIL 5-second candles analyzed at 30 seconds in both directions. The maintained Order regression checked 181 bullish and 300 bearish cause records. Frozen XAUUSD inputs reproduced the bullish PL-2 and independent bearish PH-3, including the later bullish reversal. Both examples verified native and Bridge visibility at the relevant source. |
| Live and fresh Apply | PASS | The stable serialized result matched byte for byte at two bullish XAUUSD horizons. The first includes the PL-2 confirmation and the second is 15 seconds later. Timing telemetry was excluded. |
| Release and integrity | PASS | Eight release-tooling cases, Anti-Drift, Windows launcher checks, and the `git.bat` dry run, including production closure and local-state exclusions. |

## Bounded performance sample

The operator reported satisfactory calculation speed. The initial paired run used the same frozen FOREXCOM XAUUSD 5-second RAW, 30-second analysis, initial bullish direction, a 402,637-row seed prefix, six single-candle updates and one five-candle catch-up. The published v2.19.0 source and the candidate ran in independent Engine workers on the same workstation. The retained RAW snapshot SHA-256 is `32280f23cbd79038b654915d9161b58d36a55b21454a40370d8858018174b5ba`.

| Engine wall time | v2.19.0 | v2.20.0 candidate |
| --- | ---: | ---: |
| Initial seed | 51.398 s | 39.858 s |
| Median of seven warm updates | 15.052 s | 13.460 s |
| Slowest warm update | 23.181 s | 20.970 s |

Six warm updates finished faster in this pair. One took 13.952 seconds, compared with 10.583 seconds in v2.19.0. These timings describe this workload across two releases with different primary-structure behavior. The full performance gate remains `INCOMPLETE`. Peak memory, independent bearish warm updates, and RAW-to-browser latency remain unmeasured.
