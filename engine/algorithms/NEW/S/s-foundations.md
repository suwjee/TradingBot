---
title: S behavior foundations and shared rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - s-behavior-foundations
  - s-blue
  - s-red
  - bullish
  - bearish
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T17:17:52+03:30
last_modified_at: 2026-11-30T22:46:53+03:30
---

# S behavior foundations and shared rules

This extraction defines the common inputs, price and chronology operations, ownership and output records for S Blue and S Red. Its basis is the live `engine` implementation at the recorded checkout. The [native S detector](../../../pipeline/s_zone_detector.py) and [Bridge orchestration](../../../bridge/trading_pipeline.py) provide the directional formation and lifecycle implementation.

The primary owner is [s_zone_detector.py](../../../pipeline/s_zone_detector.py). The [Reaction](../reaction/reaction-foundations.md), [Blue Line](../blue/blue-foundations.md) and [A](../A/a-foundations.md) extractions define their own upstream contracts.

## 1. Inputs and vocabulary

| Term | Executable meaning for S |
| --- | --- |
| Direction and color | Direction is the trend whose S is being calculated. Family color is a result such as `blue` or `red`. These are separate fields from each other and from market candle color. |
| Main candle | Configured analysis-bucket record with positional index, opening timestamp and Decimal OHLC. A source or decision usually owns a main index even when a lower row proves the exact price or event time. |
| Lower candle | One normalized observation at the supplied RAW resolution. Its position and time can establish a strict crossing, same-row tie or exact candidate formation. |
| Trend Reaction | Same-direction canonical Reaction. S consumes ranked ordinals, First, Break, Box edges and the default Reaction confirmation clock. |
| Opposite Reaction and Reset | Canonical Reaction and Reset evidence in the opposite direction. An opposite Reset links to its owner First index and has main or lower time. Type-3 consumes such an owner without making the Reset into an Order. |
| Blue Line | Same-direction calculation evidence with source, formation, validity and internal metadata. A Blue Line and an S Blue are different records. |
| A parent | Computed candidate with source and Decimal price, linked trend Reaction, trigger and Blue pair provenance. The S layer resolves the parent stop and checks S ownership before opening a handoff. |
| Physical Order | Opposite geometry with First/Break identity, exact confirmation, Box and stop level/source. A valid independent Order_A can have native Reaction ordinal zero. A physical identity does not imply that every A or S can claim its creation cause. |
| S candidate | A directional price and its source index/time with an optional exact formation event. It can be replaced, qualify, lose a race or become part of a decided S record. |
| S decision | The exact event that establishes the result. Its main index/time are recorded in addition to that event clock. The source candle can be earlier than the decision. |
| Own S stop | A later lifecycle lookup of the first strict adverse crossing of the S price using the owner's clock and range. Native S itself stores its decision and supporting provenance. |
| Order stop used to decide Red | A crossing of the physical opposite Order's stop level. This crossing can decide S Red. It remains distinct from the S's own directional stop and the parent A's stop. |

Direction is validated when constructing the detector. S consumes authoritative main and lower chronology and keeps the input Reaction order for native ordered queries. It separately builds indexes for sorted trend confirmations, opposite owner/Reset relations, first valid aligned Reset Blue formation per Reaction, and valid noninternal Blue formation times. [Constructor](../../../pipeline/s_zone_detector.py#L66)

## 2. Directional price and equality primitives

| Rule | Bullish S | Bearish S |
| --- | --- | --- |
| S price or candidate extreme | Lowest eligible Low | Highest eligible High |
| Strict A stop / S candidate crossing / own S stop | `Low < level` | `High > level` |
| Opposite Order direction | Bearish | Bullish |
| Strict opposite Order stop | `High > order_stop_level` | `Low < order_stop_level` |
| Advanced source candle's relevant Box edge source | Order BoxBottom source index | Order BoxTop source index |
| Early-owner extreme scan | Update on a strictly lower Low | Update on a strictly higher High |
| Late-owner extreme scan | Update on a lower **or equal** Low | Update on a higher **or equal** High |

An equal price never crosses a strict threshold. Early and late ownership deliberately disagree for equal extrema. Each specialized route specifies which one is used. Matching already chosen source geometry to a lower row by `extreme == price` is a source-identification test. It does not stop a behavior.

S uses Decimal conversion through `as_decimal`. Candidate prices, A, Box and Order stop values remain Decimal until public serialization. Where a replacement must preserve public output, retain the representation used by the current serializer in addition to numeric equivalence. [Shared policy](../../../pipeline/direction_policy.py) · [Candidate extrema](../../../pipeline/s_zone_detector.py#L279)

## 3. Clocks, windows and parent facts

| Clock or bound | Contract |
| --- | --- |
| Main analysis range | Inclusive configured main indices. Its lower time horizon is `[range_start, range_end)`, where the end is the last allowed main opening plus the analysis timeframe. |
| Reaction clock used by S | The default `MarketChronology.reaction_confirmation` call. It can honor an in-range intrabar start. This is distinct from A detector's explicit Break-open lookup. |
| Opposite Reset clock | Read via `MarketChronology.reset_time`, using recorded exact lower time if present and the main display time as fallback. |
| Parent A stop | From `max(A confirmation event, S range start)` inclusive to the exclusive horizon. Earliest strict lower observation wins. Main fallback applies only when the eligible lower slice is empty. |
| Candidate formation event | First equal directional source price in `[max(source open, not_before), source end)`, or `max(source open, not_before)` when exact equality is not present in the supplied data. |
| S source and decision | Source index and opening time identify the owner of the frozen price. Decision index, main time and event time identify the event deciding it. Separate queries can need the source-event clock. |
| S own strict stop carried to E | E reads the first strict lower crossing of the S price from the decision clock and applicable range. Public formatting checks evidence instead of mutating calculation. |

For lower data use the first eligible RAW row when a route asks for chronology. A main OHLC bar can touch two levels without establishing which occurred first. The native Order-backed race vetoes a true shared lower-row opportunity and has a separate main-only fallback when the lower decision slice is empty. Type-3 and Type-4 use strict lower crossing searches directly.

The two major public times are intentional. Chart draws S at source time. An alert can publish at exact decision time. A downstream donor may use a strict-stop, decision, or source event according to its lifecycle branch. [S parent stop](../../../pipeline/s_zone_detector.py#L217) · [Candidate event](../../../pipeline/s_zone_detector.py#L785) · [E parent stop](../../../pipeline/e_zone_detector.py#L507)

## 4. A handoff and Order identity

A candidates are ordered by `(reaction_break_time, source_index)`. Their position supplies a 1-based `a_ordinal`. The detector independently audits stopped-A Order creation before resolving all S candidates. Ownership and lifecycle still determine whether that A is an accepted cause. An S-eligible A, an A label, and an accepted A cause are distinct records.

A's first strict stop and its confirmed Reaction are required for S formation. The stop must precede the next supplied A's confirmation when there is one. Accepted S uses only the stopped A's first eligible physical Order, subject to the exact stopped-A Order_A gate and later parent-neutral accepted-Order reconciliation. Native Order creation identity is `(FirstIndex, BreakIndex)`. A creation cause carries parent identity and precise stop event separately.

The native detector uses `formation_type` names `simple`, `advanced`, `type3` and `type4`. The optional Bridge renders those as Type-1 through Type-4 for **Blue**. Native Red retains route metadata even though optional Red formation is null. Type-3 and Type-4 are initially Order-free Blue. Accepted shared Order reconciliation can later attach Red and a physical Order while retaining the original native route. [Native handoff](../../../pipeline/s_zone_detector.py#L1251) · [Shared reconciliation](../../../pipeline/s_zone_detector.py#L1307) · [Bridge S projection](../../../bridge/trading_pipeline.py#L1275)

## 5. Native result and ownership layers

| Record group | Fields and meaning |
| --- | --- |
| Family and route | `direction`, `color`, `formation_type`. Family and route can be updated or retained by the specialized reconciliation contract. |
| A parent and its stop | `a_ordinal`, `a_source_index`, `a_source_time`, `a_price`, `a_stop_index`, `a_stop_time`, `a_stop_event_time`. |
| Order membership and clocks | Nullable `order_direction`, `order_reaction_number`, `order_mode`, `order_first_index/time`, `order_break_index/time`, `order_confirmation_time`. |
| Order Box and stop geometry | Nullable top and bottom each with source index/time. An Order stop has a separate level and source index/time. |
| Reset evidence | Nullable `reset_reaction_number` and `reset_time`, used by Type-3 before any later Red conversion. |
| S geometry | `source_index`, `source_time`, `price`. Owns a semantic price and label source. |
| Decision evidence | `decision_index`, `decision_time`, `decision_event_time`. Native records are immutable and reconciliation produces replacement records. |

The implementation carries several relevant layers of authority:

1. **Decided detector S.** Native A handoff and formation have resolved a candidate and recorded its initial decision.
2. **Calculation-eligible/accepted S.** The E, OrderAudit and lifecycle stages reconcile the native result with accepted parent causes and other behaviors. Same-source historical evidence can survive without public or creator ownership.
3. **Visible S.** Final lineage, occupancy, invalid identity and presentation ranges choose output. The projection uses recorded evidence.
4. **Post-publication annotation.** The Bridge calls the native T/F and position/liquidity owners per final directional segment. They consume serialized fields and source priorities.

The [S detector](../../../pipeline/s_zone_detector.py) and [Bridge orchestration](../../../bridge/trading_pipeline.py) show the transitions between these layers.

## 6. Source appendix

The code below captures excerpts from the Engine source and its shared interfaces. The [S detector](../../../pipeline/s_zone_detector.py) provides the complete implementation.

