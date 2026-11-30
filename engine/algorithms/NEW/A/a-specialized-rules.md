---
title: Specialized Bullish and Bearish A rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - ordinary-a
  - double-stop-a
  - bullish
  - bearish
  - a-downstream-ownership
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T17:09:46+03:30
last_modified_at: 2026-11-30T17:11:18+03:30
---

# Specialized Bullish and Bearish A rules

This is the source-aligned A extraction for the independent indicator and Engine language project. The current [A detector](../../../pipeline/a_zone_detector.py), S handoff, lifecycle reconciliation and Bridge govern the observed behavior. The [foundations companion](a-foundations.md) defines prices, clocks, input records and the shared crossing and extrema primitives.

The rules below cover the two native A routes and the immediate A-facing contracts of other owners. Existing directional references were used for comparison. The executable distinctions are stated here even when the reference prose summarizes several branches as one rule.

## 1. Entry, direction and eligibility

The native entry point is `detect_a_zones(direction, reactions, blue_lines, chronology)`. Invalid direction raises `ValueError`. Consume the supplied same-direction native Reactions and calculation Blue ledger. The constructor sorts the full Blue lines by `(reaction_number, source_time, kind)`. The full ordinal is retained through ordinary validity filtering. The detector caches the Reaction First, Break and Break-open confirmation clocks for use during the scan.

| Predicate or quantity | Bullish | Bearish |
| --- | --- | --- |
| Strict stop of Blue, A or a continuation level `L` | `Low < L` | `High > L` |
| Confirmation edge of a same-direction Reaction | `High > BoxTop` | `Low < BoxBottom` |
| Continuation and A source extrema | Minimum eligible Low | Maximum eligible High |
| Tie on equal directionally eligible price | Earliest eligible source | Earliest eligible source |
| Tie when selecting two Blue stops at the same event time | Higher stop level first | Lower stop level first |

A does not derive new candle colors or recalculate Reaction or Blue. Its runtime dependency is their authoritative calculation stream with exact Decimal and positional identities. [Native entry](../../../pipeline/a_zone_detector.py#L839) · [Constructor](../../../pipeline/a_zone_detector.py#L68)

## 2. Blue formation, strict stops and ledger initialization

1. Enumerate all Blue lines with their full sorted ordinals. The ordinary `BlueState` list includes only rows with `calculation_valid` true. An internal but calculation-valid Blue is still included.
2. Resolve the line's 1-based owning Reaction ordinal. A missing or out-of-range owner raises `ValueError` during formation.
3. For a Scale line, use the linked Reaction Break index. Formation is its confirmation time with `use_intrabar_start=False`. Start checking the Scale line's own stop at that event time, inclusive.
4. For a Reset line, use its source index. Formation is the first strict directional crossing of the old `broken_level` inside `[source open, source open + timeframe)`, with the source open as fallback. The new line's own stop search starts at the **end** of that interval.
5. Use the Blue `source_extreme` as its stop level. Find the first strict crossing from the specified start to the available end. Keep the owner index, main time, event time and observed directional extreme. All four are absent if the Blue never stops.

These internal formation clocks are independent of the Blue drawing. The optional Blue Bridge projection can expose a different level of event evidence. [Blue ledger implementation](../../../pipeline/a_zone_detector.py#L216)

## 3. Ordinary A pair triggers

Use adjacent entries in the **valid-state list**. Invalid Blue records are absent from that list, so the full-ledger ordinals can have gaps. Let `previous` and `current` be the two states. If there is a third valid state, `expires_at` is its formation event. Crossing queries use expiry as an exclusive upper bound. Prechecks reject stored stop events strictly later than expiry. Equality is therefore treated by the specific branch rather than by a universal expiry rejection.

`_pair_trigger` first requires a recorded previous Blue stop time and event. It evaluates the following decision order. Failure of a selected route to provide a crossing does not automatically retry the other routes.

### 3.1 Inherited continuation geometry

Attempt `_inherited_stop(previous, current)` when the previous formation is strictly earlier than the current formation.

- The pair is chained when the previous Blue has a stop main time and event strictly before the current formation and neither line has the owner-internal flag.
- A previous Scale Blue can inherit only on this chained route. A previous Reset Blue also supports the nonchained structural route.
- Start the geometry window at the previous stop **main time** if chained, otherwise at the previous formation **event time**.
- Select the first same-direction Reaction in native input order whose First main time is strictly after that window start and whose Break main time is strictly before the current formation event.
- For a chained pair search the directional extreme through the end of the selected Reaction's complete Break main candle, inclusive through `Break open + timeframe - 1 microsecond`. For the nonchained Reset alternative the end is the Break **opening time**, inclusive.
- Return that price, main source index/time and the matching Break main time. The pair then needs the first strict cross of that inherited level from current formation through expiry-exclusive. There is no separate requirement in this branch for the current Blue's native own-stop record.
- The effective Blue-1 stop main time becomes the inherited extreme's source main time. The effective Blue-2 stop main time becomes the trigger owner main time.

### 3.2 Previous stop strictly before current formation with no inherited geometry

1. Freeze the continuation extreme from the previous stop **event time** through one microsecond before the current formation candle's main open. The range helper rejects an end before the start rather than substituting another window.
2. First look for a strict cross of that level from current formation through the earlier of current main candle end and expiry, exclusive. This trigger can use the formation candle after formation.
3. If found, the effective Blue-1 stop main time stays at the recorded previous stop. Effective Blue-2 stop main time is the trigger owner.
4. If no formation-window trigger exists, require the current Blue's native stop main time and event, subject to the expiry precheck. Scan the frozen continuation level from that current stop event, inclusive, to expiry-exclusive. If found, use both native stop main times.

### 3.3 Paired own stops when the previous stop does not precede current formation

Require both Blue stop records. Sort the two by `(stop_event_time, directional_stop_level_tiebreak)`. The tiebreak is `-stop_level` in Bullish and `stop_level` in Bearish. If both keys are equal, input pair order remains stable.

The continuation level is the **observed directional extreme on the first chosen stop event**, with that first stop's main source and time. When both event times are equal, the second sorted stop time is the trigger directly. This simultaneous-stop shortcut does not require a second strict crossing of the continuation level. Otherwise scan for the first strict crossing of that continuation level starting at the second stop event, inclusive, and ending at expiry-exclusive. The effective Blue stop main times remain those of the original previous/current states.

[Pair trigger](../../../pipeline/a_zone_detector.py#L337) · [Inherited stop](../../../pipeline/a_zone_detector.py#L533)

## 4. Ordinary confirmation, source freeze and reuse

### 4.1 Confirmation and source

For a valid trigger, select the first same-direction Reaction in supplied order satisfying both conditions:

```text
reaction.confirmation_event >= trigger_event
reaction.first_main_time >= max(effective_blue_1_stop_main,
                                effective_blue_2_stop_main)
```

The comparison with the trigger is inclusive. A Reaction is eligible if its confirming lower row is exactly the trigger row. The First guard also admits equality. When the First and confirmation arrays are ordered native datetimes, the implementation uses bisect to reach the same first matching index. It otherwise performs an ordered scan.

Once matched, derive the A price and owner from the strict directional extreme in **trigger main open through A's Break-open confirmation clock, inclusive**. Use minimum Low in Bullish and maximum High in Bearish. A lower tie retains the earliest source and maps to its main candle. The start can include a lower observation before the exact trigger within its owning main candle. When the interval contains lower evidence, later rows after confirmation cannot change the A. If the entire eligible lower slice is empty, the existing extrema helper uses the full containing main candles. This coarse fallback can include the Break main OHLC even when the confirmation fallback is the Break open.

Retain the two original Blue semantic stop levels, their effective main stop times, continuation provenance, trigger clocks, and Reaction/source identities. For an ordinary A, copy a Blue's exact stop-event field only when its native main stop time equals that route's effective main stop time. Store the projection label `ordinary`.

### 4.2 Cycle guard and adjacent reuse

The ordinary scan begins with `cycle_after_index = -1`. For a pair, current formation index must exceed the last successful A Break index. Previous formation must also exceed it unless the recorded reuse ordinal matches that previous state.

- A pair without a trigger advances one state and tries the next adjacent pair.
- A valid trigger without a confirming Reaction **ends the ordinary scan** at the current input horizon.
- If a Reaction is found but source selection has reversed bounds, skip the pair.
- For a successful A, set the cycle boundary to the confirming Break index. Search the new A's first strict own-price crossing starting at its A-detector confirmation clock, inclusive.
- The current Blue may become the previous side of the next adjacent pair only if a third valid state exists and its formation is **at or after** that first A stop event. Set the reuse ordinal and advance one state on this branch.
- Otherwise clear reuse and advance past entries whose formation index is at or before the last A Break. Reuse does not bypass the current-side formation check.

[Reaction selection](../../../pipeline/a_zone_detector.py#L497) · [Source freeze](../../../pipeline/a_zone_detector.py#L592) · [Ordinary cycle](../../../pipeline/a_zone_detector.py#L613)

## 5. Double-stop A and route arbitration

### 5.1 Build a special candidate

Walk the **full sorted** Blue ledger. A calculation-valid line becomes the current previous valid choice. An invalid row can create a special candidate only when a previous valid Blue is available. The ordinary producer emits invalid lines through its Reset Blue same-main stop rule. The A builder itself tests the validity flag and does not recheck `kind`.

1. For an invalid row, examine the window from its source time through its source main candle end, exclusive. Search a strict crossing of the previous valid Blue's source extreme. The crossing must map to this invalid row's source index.
2. This is the first crossing **within that window**. The A builder does not rerun a global Blue own-stop search from the previous Blue's formation. The invalid flag supplied by Blue has its own earlier main-candle rule against the last emitted Blue.
3. Find the first same-direction Reaction with confirmation at or after the crossing and First main time at or after the invalid Blue source time.
4. Select A geometry by the same `_a_source` rule as ordinary A. Record both effective Blue stops at the invalid source main candle. Keep both Blue semantic stop levels and set the continuation to the previous valid Blue source and level. Mark the route `double-stop`. The two per-Blue exact stop-event fields remain absent on this construction.
5. Clear the previous valid Blue only after successful append. An unsuccessful invalid row leaves that earlier choice available for subsequent rows.

### 5.2 Resolve ordinary versus special

1. Compute ordinary A and special candidates separately from their respective scans.
2. Remove a special when its Reaction ordinal is used by any ordinary A already computed.
3. For each remaining special, examine the nearest ordinary A with strictly earlier source time. Search that prior A's first strict crossing from the main candle **after its source** through special Reaction First-exclusive. Suppress the special only if such a first hit exists and its event is at or after the special Blue-1 source time. An earlier hit completes the preceding cycle and does not allow a later recross to suppress this special. The special Blue-1 source is a post-filter on the first hit rather than the start of a new crossing scan.
4. A surviving special consumes its pair of Blue ordinals against later ordinary triggers. Remove an ordinary when its trigger is **strictly later** and either Blue ordinal overlaps the special pair. Equal trigger times are preserved by this filter.
5. Merge the remaining candidates and sort by `(source_time, trigger_event_time)`. The lists are detector output before S/lifecycle acceptance.

[Blue invalidity producer](../../../pipeline/blue_line_detector.py#L271) · [Special candidate](../../../pipeline/a_zone_detector.py#L274) · [Arbitration](../../../pipeline/a_zone_detector.py#L734) · [Prior-A stop check](../../../pipeline/a_zone_detector.py#L813)

## 6. Distinct A stop windows and S handoff

| Use | Start and end |
| --- | --- |
| Ordinary detector reuse | A-detector Break-open confirmation through the available end, inclusive at the start. |
| Prior ordinary A suppressing a special | Start of the main candle after prior A source to special Reaction First-exclusive, then apply the Blue-1 source guard to the first hit. |
| S handoff and stopped-A audit | S's confirmation clock for the linked same-direction Reaction. Scan from `max(confirmation, S range start)` through S's exclusive range end using lower proof or the empty-lower main fallback. |
| Invalid-leg-head blocking in the current full Bridge | Calls the S stop helper starting from the invalid A's own source main time. |

For S, sort A candidates by `(reaction_break_time, source_index)`. The detector first audits stopped A candidates for Order creation and then applies S ownership and handoff checks. An A source before the S cycle boundary, or at it after an S has already been emitted, cannot open that cycle. Test the first strict A stop against the next supplied A's confirmation. A stop **at or after** that next confirmation cannot open S from the older A.

An admitted A stop opens an S ownership window at its precise event. It stays open-ended while no S decision has resolved. A decided S closes the window at `max(A stop event, S decision event + 1 microsecond)`. The first S ownership window in stored order that contains the candidate source event controls this check:

- Find the first lower row in the A's full source main candle whose directional extreme equals the A price. If no such observed price exists, use the source main time.
- Check whether that source event lies within `[owner_start, owner_end)`, or at/after the start if the end is unset.
- An A whose own trigger is strictly after that window start is independently eligible at this stage.
- In a decided window, an entire fresh Reset/Reset Blue pair can escape when Blue-1 source is strictly after the window start, Blue-1 stop precedes Blue-2 source, and the A source main time equals Blue-2 stop main time. The current S helper identifies the Reset kinds from the supplied line list by the recorded Blue ordinals.
- `eligible_a_zones` is the list outside those S ownership windows under the same predicate. It is a calculation-facing result and remains distinct from presentation labels.

[S stop helper](../../../pipeline/s_zone_detector.py#L201) · [S ownership](../../../pipeline/s_zone_detector.py#L630) · [A handoff sequence](../../../pipeline/s_zone_detector.py#L1251)

## 7. Stopped-A Order provenance and downstream acceptance

### 7.1 First physical Order_A

S's initial stopped-A audit queries the opposite-direction Order geometry after the actual first A stop. The canonical path uses confirmation ordering with First at or after the stop's owning main index and exact confirmation **strictly after** the exact stop. First may be the same main candle as the stop. The current full-context path can also query an independent bounded opposite candidate. It applies the same gates and requires a complete candidate.

Matching physical geometry keeps its canonical `(FirstIndex, BreakIndex)` identity and ordinal. Complete independent geometry without canonical membership is recorded with ordinal zero. When both the canonical and bounded choices exist, the bounded choice wins only when `(First index, confirmation)` is lexicographically earlier. Record the chosen identity and attach the distinct `(A source time, A exact stop time)` cause. An existing identity can retain several valid causes. Canonical and order-only stop geometry continues to use its owning engine contract.

### 7.2 Acceptance and dominance

The Bridge's full E/S path first derives accepted audit causes using the S-eligible A source set. After S/E reconciliation, it validates **every S-eligible A** at the lifecycle layer, even an A temporarily hidden by a provisional S. In this invocation the inputs are original S candidates and current E with an empty StopAll list, plus A owners with proven stops. The reusable lifecycle helper also supports StopAll owners for callers that provide them.

- Eligible stopped owners must have earlier source time and stop main index at or before the A source index. A candidate with trigger strictly after a prior A owner's stop belongs to a new leg relative to that owner.
- Choose the newest stop-owning main candle first. Ties sort by module priority, then number, source time/index and original order. Module priority for this comparison is StopAll over E Red, S Red, E Blue, S Blue, then A.
- A price that does not cross strictly farther in the adverse direction, including equality, remains valid without consuming the owner. A strictly farther A is normally masked as an invalid head. A non-A dominant owner can permit the interior-leg exception. Use its first recorded stop as the start of the main interval through the A's Reaction First. The directional head in that interval must be strictly farther than the A price and physically earlier than the A source. Require at least one trend Reaction with First from the head through the A's Reaction First, Break index strictly before the A source index and confirmation strictly before the A source time. These conditions preserve the A as interior to the new leg.
- The interior branch consumes eligible stopped owner identities through the dominant priority. A non-interior crossing rejected by an S owner records the A as stage-invalid and leaves the S owner available. Other rejected crossing branches consume eligible stopped owners up to the dominant priority.
- Keep A invalidity by `(source_time, source_index)`. All invalid parent identities constrain final presentation and accepted A Order causes. Only S descendants of the stage-invalid subset are removed from later-stage S input in the full calculation path.

For pending S associated with an invalid A, `resolve_order_context` can block opposite Reactions whose First is within the still-live head window. It reads the invalid head's stop from its source clock, removes accepted physical Order Firsts from that blocked set, and can register a scoped exception for an E parent whose exact stop also ends the invalid A. The E exception is keyed by the exact stop and physical First, with applicable First and confirmation timing conditions. Invalidating one A cause does not erase a physical Order that still has a valid independent cause.

[Stopped-A geometry and audit](../../../pipeline/order_audit_engine.py#L2546) · [Accepted causes](../../../pipeline/order_audit_engine.py#L2462) · [Dominance](../../../pipeline/lifecycle_engine.py#L766) · [Order context](../../../pipeline/lifecycle_engine.py#L606) · [Bridge lifecycle inputs](../../../bridge/trading_pipeline.py#L2287)

## 8. Public selection and projection

The A detector's full result is provisional. In the current Bridge, enabling S replaces the range-stage A selection with S-eligible A in both full and reduced paths. This A list can contain sources outside the later presentation bounds. Downstream acceptance and calculation use the S and lifecycle rules above.

For presentation, the Bridge initially suppresses A at S source indexes and main indexes owning the relevant S decision event. Final visibility applies stopped-module provenance gates and can restore historical A parents referenced by retained S. It suppresses final E/StopAll occupied sources, enforces the inclusive visible source-index range and omits invalid identities. The legacy internal-output helper at that stage is a pass-through for the supplied A/S/E/StopAll results. Calculation and public visibility therefore carry distinct consequences.

| Projection | Observable behavior |
| --- | --- |
| Native `aZones` | Direction, two Blue ordinals/source times/effective stop mains and semantic stop levels, continuation source/level, trigger main and event, Reaction ordinal/First/Break mains, A source and price. Serialized prices are strings, times are epoch seconds, and `calculationValid` is true for the emitted rows. |
| Optional `bridgeOutput.aZones` | Projects ordinary as Type-1 and double-stop as Type-2. The source time/price stay distinct from the confirming Reaction. Resolves Blue ordinals from the sorted full direction ledger when available, otherwise from the current visibility fallback. |
| Exact optional evidence | The confirming Reaction is re-read with the A Break-open clock and validated against the recorded RAW strict event and visible horizon. Component stop main times are the recorded effective values. A's own stop is requested from S with its own confirming clock. Exact stop output depends on matching RAW proof in the horizon. |
| Current Order and parent | `parent` is null. The optional `currentOrder` uses final accepted identity/cause evidence for the exact supported stop. It emits a single matching physical identity only when the final audit proves the association. |
| Chart and alerts | Chart draws the A marker at the published source and price and applies display occupancy/style rules. Alerts use the optional proven Reaction confirmation when present and otherwise the native Reaction Break main time. |

If no full context exists and S is disabled, the present Bridge can fail before serialization. A four-row in-memory probe with A enabled, no E, PL/PH disabled and optional output enabled ran both directions. With S enabled, both returned native and optional A arrays. With S disabled, the same inputs raised `KeyError(direction)` at the unconditional S-detector lookup during final A audit-source selection. The standalone A detector has an independent entry point. This is a bounded finding about those Bridge options.

[Range path](../../../bridge/trading_pipeline.py#L2840) · [Final visibility](../../../pipeline/lifecycle_engine.py#L1509) · [Bridge audit-source lookup](../../../bridge/trading_pipeline.py#L3046) · [Native payload](../../../bridge/trading_pipeline.py#L464) · [Optional payload](../../../bridge/trading_pipeline.py#L1185) · [Chart rendering](../../../../apps/chart/src/chart/indicator-renderer.js#L225) · [Alerts](../../../../apps/chart/src/features/alerts/rules.js#L73)

## 9. Live continuation and regime handling

`LiveAZoneContinuation` is the native continuation capability. It requires the original analysis timeframe and a dirty main index within the old/new common extent. Compute the dirty time as the earliest timestamp of that index in either series, or the new end boundary when neither has it.

An update builds a new detector and reuses previous decisions only under their native cache rules:

- Confirmation and Reset formation use price/time inputs and reuse settled decisions.
- Crossing keys include the Decimal string and exact bounded window. Reuse settled hits or scan a changed suffix. Retained lower evidence continues to suppress a coarse fallback where the whole query had lower evidence.
- Extrema reuse only on settled endpoints. Paired Blue computations include stop state, kind, internal status and expiry. Inherited/pair cache reuse also honors changed Reaction inputs.
- Match reuse uses the common prefix of `(First main, Break main, confirmation event)`. A previously open result is revisited if Reaction input changed.
- Source ownership is keyed by trigger index and resolved confirming endpoint. Zone reuse uses all fields and exact Decimal representations. Publish the new state only after detection succeeds.

The supported current Bridge live worker uses validated append/bucket views and prepares the production calculation state again. It can reuse closed independent regimes. The direct `LiveAZoneContinuation` owner is exercised by tests. The current worker does not instantiate it directly and the full-stage `live.a_zones` hook remains a separate injection point. A trend reversal rebuilds the incoming A computation from its independent regime's Reaction and Blue streams and translates indexes for projection.

[Continuation implementation](../../../pipeline/a_zone_detector.py#L853) · [Current live Bridge](../../../bridge/trading_pipeline.py#L3778) · [Regime assembly](../../../bridge/trading_pipeline.py#L3534)

## 10. Source comparison and corrections in this extraction

| Reference summary | Exact executable form adopted in this document |
| --- | --- |
| First qualifying Reaction after the trigger | Confirmation at **or after** trigger and a separate inclusive First-main guard. A's clock starts at the Break open. |
| The source is frozen through exact confirmation | Exact lower data stops at that endpoint. An entirely empty lower window falls back to complete containing main candles. The crossing helper has a different opening-time fallback. |
| Inherited geometry uses the complete stop-to-Break interval | That complete Break interval is the chained route. The nonchained Reset alternative ends at the Break opening time. A previous Scale requires actual chained eligibility. |
| Previous Blue first stop on invalid Reset's source | Blue supplies the prior-output validity result. The A builder rechecks a crossing in the invalid line's source interval against the previous valid sorted Blue and verifies the main owner, without a fresh global first-stop search. |
| A stops after the confirming Reaction | Reuse, prior-A suppression, S handoff and invalid-head blocking each use their separately specified first-stop window. |
| Ordinary wins a shared Reaction | Ordinary wins initial matching-ordinal arbitration. A surviving special can still remove a strictly later ordinary trigger that reuses either Blue ordinal. |

The native A owner SHA-256 is `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593`. The working-tree source matches its verified Vault capture and the Git blob from `41fb682dd72452c5349695c2c44ce88987335ecd`. Both local directional chapter 6 narratives match the corresponding checked Vault reference text. The existing local embedded-source verifier passed. Surrounding Bridge and live worker code has changed since the Vault source capture, so current integration was read from the present runtime files.

[Bullish reference comparison](../../TradingBot_Bullish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L239) · [Bearish reference comparison](../../TradingBot_Bearish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L239)

## 11. Reconstruction boundaries to preserve

- For Bullish, equality with a Blue or A stop level cannot satisfy `Low < level`. The mirrored Bearish requirement is `High > level`.
- A prior-stop test or a trigger search has its own exact start, end and fallback. Tests should include lower windows that are empty, nonempty with no crossing and nonempty with events exactly at both boundaries.
- Pair tests need chained Scale, nonchained Reset, formation-window crossing, crossing after the current own stop and the equal-event shortcut.
- Every reconstructed A should retain the original Blue ordinals even when validity filtering causes gaps.
- A replay should preserve detector output, S-eligible ownership, lifecycle invalidation, accepted Order causes, and the final public A as distinct assertions.
- Verify both directions on identical relevant inputs and chronology. An exact independent-language implementation and paired RAW behavior require future verification.

## 12. Source appendix

The code below is reproduced from the live Engine with line endings normalized for Markdown. Together with the [foundations appendix](a-foundations.md#6-source-appendix), it covers every native A detector line and the immediate downstream A-facing implementation.

### Source identities

| Live source | SHA-256 of file bytes |
| --- | --- |
| [`engine/bridge/trading_pipeline.py`](../../../bridge/trading_pipeline.py) | `cf2a1570e14181f170155a33dab00dc63725c7dda1d21e7ee068136194a62689` |
| [`engine/pipeline/a_zone_detector.py`](../../../pipeline/a_zone_detector.py) | `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593` |
| [`engine/pipeline/blue_line_detector.py`](../../../pipeline/blue_line_detector.py) | `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5` |
| [`engine/pipeline/lifecycle_engine.py`](../../../pipeline/lifecycle_engine.py) | `304848d425630ac4bce8f8e6e976d36312e1b16dac148a226efec4cf84f4f3f2` |
| [`engine/pipeline/order_audit_engine.py`](../../../pipeline/order_audit_engine.py) | `a7912855fb8ee9bf9447cc5304cf805752bbb1d939015457fea868faaf5d3b8d` |
| [`engine/pipeline/s_zone_detector.py`](../../../pipeline/s_zone_detector.py) | `3da3424c2a292ee8fb0f08854462bce57f075721bb370c9619d3e795fd134b78` |

### Blue-state formation and special candidate building

[`engine/pipeline/a_zone_detector.py:216-336`](../../../pipeline/a_zone_detector.py#L216)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:216-336 -->
```python
    def _formation(self, line: object) -> tuple[int, datetime, datetime]:
        reaction_number = int(getattr(line, "reaction_number"))
        if reaction_number < 1 or reaction_number > len(self.reactions):
            raise ValueError("Blue Line refers to a missing reaction.")
        if str(getattr(line, "kind")) == "scale":
            reaction = self.reactions[reaction_number - 1]
            index = int(getattr(reaction, "break_idx"))
            event_time = self._reaction_confirmation_time(reaction)
            stop_scan_time = event_time
        else:
            index = int(getattr(line, "source_index"))
            source_time = getattr(self.candles[index], "timestamp")
            event_time = self._reset_formation_time(line, index)
            stop_scan_time = source_time + self.timeframe
        candle = self.candles[index]
        return index, event_time, stop_scan_time

    def _reset_formation_time(self, line: object, source_index: int) -> datetime:
        """Return the exact strict Reset event that makes a Reset Blue exist."""
        source = self.candles[source_index]
        start = getattr(source, "timestamp")
        end = start + self.timeframe
        broken_level = as_decimal(getattr(line, "broken_level"))
        for item in self._lower_window(start, end):
            value = as_decimal(getattr(item, self.extreme_name))
            if self._strict_cross(value, broken_level):
                return getattr(item, "timestamp")
        return start

    def _build_blue_states(self) -> list[BlueState]:
        states: list[BlueState] = []
        for ordinal, line in enumerate(self.blue_lines, start=1):
            if not bool(getattr(line, "calculation_valid", True)):
                continue
            formation_index, formation_time, stop_scan_time = self._formation(line)
            stop_level = as_decimal(getattr(line, "source_extreme"))
            stop = self._first_crossing(
                stop_level,
                stop_scan_time,
                None,
            )
            states.append(
                BlueState(
                    ordinal=ordinal,
                    line=line,
                    formation_index=formation_index,
                    formation_time=formation_time,
                    stop_index=stop[0] if stop else None,
                    stop_time=(
                        getattr(self.candles[stop[0]], "timestamp") if stop else None
                    ),
                    stop_event_time=stop[1] if stop else None,
                    stop_level=stop_level,
                    stop_event_extreme=stop[2] if stop else None,
                )
            )
        return states

    def _double_stop_a_candidates(self) -> list[AZone]:
        result: list[AZone] = []
        previous: tuple[int, object] | None = None
        for ordinal, line in enumerate(self.blue_lines, start=1):
            if bool(getattr(line, "calculation_valid", True)):
                previous = (ordinal, line)
                continue
            if previous is None:
                continue
            previous_ordinal, previous_line = previous
            formation_index = int(getattr(line, "source_index"))
            formation_time = getattr(line, "source_time")
            source_time = getattr(self.candles[formation_index], "timestamp")
            crossing = self._first_crossing(
                as_decimal(getattr(previous_line, "source_extreme")),
                formation_time,
                source_time + self.timeframe,
            )
            if crossing is None or crossing[0] != formation_index:
                continue
            trigger_index, trigger_event_time, _ = crossing
            match = self._first_reaction_after(
                trigger_event_time,
                not_before=formation_time,
            )
            if match is None:
                continue
            reaction_number, reaction = match
            first_index = int(getattr(reaction, "first_idx"))
            break_index = int(getattr(reaction, "break_idx"))
            source = self._a_source(trigger_index, reaction)
            if source is None:
                continue
            source_index, a_source_time, price = source
            result.append(
                self._zone(
                    direction=self.direction,
                    blue_1_ordinal=previous_ordinal,
                    blue_2_ordinal=ordinal,
                    blue_1_source_time=getattr(previous_line, "source_time"),
                    blue_2_source_time=getattr(line, "source_time"),
                    blue_1_stop_time=source_time,
                    blue_2_stop_time=source_time,
                    blue_1_stop_level=as_decimal(getattr(previous_line, "source_extreme")),
                    blue_2_stop_level=as_decimal(getattr(line, "source_extreme")),
                    continuation_level=as_decimal(getattr(previous_line, "source_extreme")),
                    continuation_source_index=int(getattr(previous_line, "source_index")),
                    continuation_source_time=getattr(previous_line, "source_time"),
                    trigger_index=trigger_index,
                    trigger_time=getattr(self.candles[trigger_index], "timestamp"),
                    trigger_event_time=trigger_event_time,
                    reaction_number=reaction_number,
                    reaction_first_time=getattr(self.candles[first_index], "timestamp"),
                    reaction_break_time=getattr(self.candles[break_index], "timestamp"),
                    source_index=source_index,
                    source_time=a_source_time,
                    price=price,
                    formation_route="double-stop",
                )
            )
            previous = None
        return result

```


### Pair triggers, exact Reaction confirmation and source freeze

[`engine/pipeline/a_zone_detector.py:337-612`](../../../pipeline/a_zone_detector.py#L337)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:337-612 -->
```python
    def _pair_trigger(
        self,
        previous: BlueState,
        current: BlueState,
        expires_at: datetime | None,
    ) -> tuple[
        Decimal,
        int,
        datetime,
        int,
        datetime,
        datetime,
        datetime,
        datetime,
    ] | None:
        if previous.stop_event_time is None or previous.stop_time is None:
            return None
        if (
            expires_at is not None
            and previous.stop_event_time > expires_at
        ):
            return None

        # A following Blue Line inherits the stop level established by the
        # previous line's first aligned Reaction.  The level is the
        # directional extreme from the previous Blue candle through that
        # Reaction breakout, not the following line's own source extreme.
        inherited = self._inherited_stop(previous, current)
        if inherited is not None:
            level, level_index, level_time, reaction_break_time = inherited
            crossing = self._first_crossing(
                level,
                current.formation_time,
                expires_at,
            )
            if crossing is None:
                return None
            trigger_index, trigger_event_time, _ = crossing
            return (
                level,
                level_index,
                level_time,
                trigger_index,
                getattr(self.candles[trigger_index], "timestamp"),
                trigger_event_time,
                level_time,
                getattr(self.candles[trigger_index], "timestamp"),
            )

        if previous.stop_event_time < current.formation_time:
            current_source_time = getattr(
                self.candles[current.formation_index], "timestamp"
            )
            level, level_index, level_time = self._range_extreme(
                previous.stop_event_time,
                current_source_time - timedelta(microseconds=1),
            )
            formation_candle_end = (
                getattr(self.candles[current.formation_index], "timestamp")
                + self.timeframe
            )
            formation_window_end = (
                min(formation_candle_end, expires_at)
                if expires_at is not None
                else formation_candle_end
            )
            formation_crossing = self._first_crossing(
                level,
                current.formation_time,
                formation_window_end,
            )
            if formation_crossing is not None:
                trigger_index, trigger_event_time, _ = formation_crossing
                effective_stop_time = getattr(
                    self.candles[trigger_index], "timestamp"
                )
                return (
                    level,
                    level_index,
                    level_time,
                    trigger_index,
                    effective_stop_time,
                    trigger_event_time,
                    previous.stop_time,
                    effective_stop_time,
                )

            if current.stop_event_time is None or current.stop_time is None:
                return None
            if (
                expires_at is not None
                and current.stop_event_time > expires_at
            ):
                return None
            search_start = current.stop_event_time
            crossing = self._first_crossing(level, search_start, expires_at)
            if crossing is None:
                return None
            trigger_index, trigger_event_time, _ = crossing
            return (
                level,
                level_index,
                level_time,
                trigger_index,
                getattr(self.candles[trigger_index], "timestamp"),
                trigger_event_time,
                previous.stop_time,
                current.stop_time,
            )

        if current.stop_event_time is None or current.stop_time is None:
            return None
        if (
            expires_at is not None
            and current.stop_event_time > expires_at
        ):
            return None
        first, second = sorted(
            (previous, current),
            key=lambda item: (
                item.stop_event_time,
                item.stop_level if self.direction == "bearish" else -item.stop_level,
            ),
        )
        assert first.stop_event_time is not None
        assert second.stop_event_time is not None
        assert first.stop_event_extreme is not None
        assert second.stop_event_extreme is not None
        first_index = int(first.stop_index)
        level = first.stop_event_extreme
        level_time = getattr(self.candles[first_index], "timestamp")

        if first.stop_event_time == second.stop_event_time:
            trigger_index = int(second.stop_index)
            return (
                level,
                first_index,
                level_time,
                trigger_index,
                getattr(self.candles[trigger_index], "timestamp"),
                second.stop_event_time,
                previous.stop_time,
                current.stop_time,
            )

        crossing = self._first_crossing(level, second.stop_event_time, expires_at)
        if crossing is None:
            return None
        trigger_index, trigger_event_time, _ = crossing
        return (
            level,
            first_index,
            level_time,
            trigger_index,
            getattr(self.candles[trigger_index], "timestamp"),
            trigger_event_time,
            previous.stop_time,
            current.stop_time,
        )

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

    def _inherited_stop(
        self,
        previous: BlueState,
        current: BlueState,
    ) -> tuple[Decimal, int, datetime, datetime] | None:
        if previous.formation_time >= current.formation_time:
            return None
        chained = (
            previous.stop_time is not None
            and previous.stop_event_time is not None
            and previous.stop_event_time < current.formation_time
            and not bool(getattr(previous.line, "behavior_internal", False))
            and not bool(getattr(current.line, "behavior_internal", False))
        )
        # A Scale Blue may not inherit a continuation stop from a Reaction
        # that completes before the following Blue while the Scale Blue itself
        # is still live. Its semantic sourceExtreme remains authoritative until
        # the Scale Blue actually strict-stops. Reset-Blue chaining keeps its
        # established pre-stop structural route. This rule is direction-neutral.
        if not chained and str(getattr(previous.line, "kind")) == "scale":
            return None
        window_start = previous.stop_time if chained else previous.formation_time
        reactions = self.reactions
        first_times = self._reaction_first_times
        break_times = self._reaction_break_times
        start = 0
        if self._ordered_firsts and type(window_start) is datetime and window_start.tzinfo is None:
            start = bisect_right(first_times, window_start)
        ordered_limit = (
            self._ordered_breaks and type(current.formation_time) is datetime
            and current.formation_time.tzinfo is None
        )
        for number in range(start, len(reactions)):
            first_time = first_times[number]
            break_time = break_times[number]
            if first_time <= window_start:
                continue
            if break_time >= current.formation_time:
                if ordered_limit:
                    break
                continue
            # Exact directional mirror: once a prior Blue has strictly
            # stopped, its carried stop uses the directional extreme across
            # the complete stop-candle -> next same-direction Reaction
            # Breakout-candle interval. Bullish freezes the minimum Low;
            # Bearish freezes the maximum High. The complete Breakout main
            # candle is included for both directions.
            range_end = (
                break_time + self.timeframe - timedelta(microseconds=1)
                if chained
                else break_time
            )
            level, level_index, level_time = self._range_extreme(
                window_start,
                range_end,
            )
            return level, level_index, level_time, break_time
        return None

    def _a_source(
        self,
        trigger_index: int,
        reaction: object,
    ) -> tuple[int, datetime, Decimal] | None:
        """Return A ownership frozen at the exact confirming Reaction event.

        The Blue-pair trigger opens the candidate on its main candle.  The
        confirming Reaction validates that candidate, but later prices in the
        same Break candle already belong to subsequent chronology and may not
        retroactively move A.  Source/price are therefore selected from the
        trigger main-candle open through exact lower-timeframe confirmation,
        inclusive.
        """
        start = getattr(self.candles[trigger_index], "timestamp")
        end = self._reaction_confirmation_time(reaction)
        if end < start:
            return None
        value, source_index, source_time = self._range_extreme(start, end)
        return source_index, source_time, value

```


### Ordinary cycles, special ownership and first-stop checks

[`engine/pipeline/a_zone_detector.py:613-845`](../../../pipeline/a_zone_detector.py#L613)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:613-845 -->
```python
    def _detect_ordinary_a(self, states: list[BlueState]) -> list[AZone]:
        """Resolve the ordinary adjacent-Blue A lifecycle."""
        output: list[AZone] = []
        cycle_after_index = -1
        bridge_reuse_ordinal: int | None = None
        index = 0

        while index + 1 < len(states):
            previous = states[index]
            current = states[index + 1]
            bridge_pair = (
                bridge_reuse_ordinal is not None
                and previous.ordinal == bridge_reuse_ordinal
            )
            if (
                current.formation_index <= cycle_after_index
                or (
                    previous.formation_index <= cycle_after_index
                    and not bridge_pair
                )
            ):
                if bridge_pair:
                    bridge_reuse_ordinal = None
                index += 1
                continue

            expires_at = (
                states[index + 2].formation_time
                if index + 2 < len(states)
                else None
            )
            trigger = self._pair_trigger(previous, current, expires_at)
            if trigger is None:
                index += 1
                continue

            (
                continuation_level,
                continuation_source_index,
                continuation_source_time,
                trigger_index,
                trigger_time,
                trigger_event_time,
                blue_1_stop_time,
                blue_2_stop_time,
            ) = trigger
            match = self._first_reaction_after(
                trigger_event_time,
                not_before=max(blue_1_stop_time, blue_2_stop_time),
            )
            if match is None:
                break
            reaction_number, reaction = match
            source = self._a_source(trigger_index, reaction)
            if source is None:
                index += 1
                continue
            source_index, source_time, price = source
            break_index = int(getattr(reaction, "break_idx"))
            output.append(
                self._zone(
                    direction=self.direction,
                    blue_1_ordinal=previous.ordinal,
                    blue_2_ordinal=current.ordinal,
                    blue_1_source_time=getattr(previous.line, "source_time"),
                    blue_2_source_time=getattr(current.line, "source_time"),
                    blue_1_stop_time=blue_1_stop_time,
                    blue_2_stop_time=blue_2_stop_time,
                    blue_1_stop_level=previous.stop_level,
                    blue_2_stop_level=current.stop_level,
                    continuation_level=continuation_level,
                    continuation_source_index=continuation_source_index,
                    continuation_source_time=continuation_source_time,
                    trigger_index=trigger_index,
                    trigger_time=trigger_time,
                    trigger_event_time=trigger_event_time,
                    reaction_number=reaction_number,
                    reaction_first_time=getattr(
                        self.candles[int(getattr(reaction, "first_idx"))],
                        "timestamp",
                    ),
                    reaction_break_time=getattr(
                        self.candles[break_index], "timestamp"
                    ),
                    source_index=source_index,
                    source_time=source_time,
                    price=price,
                    formation_route="ordinary",
                    blue_1_stop_event_time=(
                        previous.stop_event_time
                        if previous.stop_time == blue_1_stop_time
                        else None
                    ),
                    blue_2_stop_event_time=(
                        current.stop_event_time
                        if current.stop_time == blue_2_stop_time
                        else None
                    ),
                )
            )
            cycle_after_index = break_index

            confirmation_time = self._reaction_confirmation_time(reaction)
            first_stop = self._first_crossing(price, confirmation_time, None)
            allow_adjacent_reuse = (
                first_stop is not None
                and index + 2 < len(states)
                and states[index + 2].formation_time >= first_stop[1]
            )
            if allow_adjacent_reuse:
                bridge_reuse_ordinal = current.ordinal
                index += 1
            else:
                bridge_reuse_ordinal = None
                while (
                    index < len(states)
                    and states[index].formation_index <= cycle_after_index
                ):
                    index += 1
        return output

    def _filter_special_a(
        self,
        special: list[AZone],
        ordinary: list[AZone],
    ) -> tuple[list[AZone], list[AZone]]:
        """Resolve special double-stop A ownership against ordinary A state."""
        ordinary_reactions = {
            item.reaction_number
            for item in ordinary
            if item.reaction_number is not None
        }
        special = [
            item
            for item in special
            if item.reaction_number not in ordinary_reactions
        ]

        filtered_special: list[AZone] = []
        for item in special:
            prior_candidates = [
                prior
                for prior in ordinary
                if prior.source_time < item.source_time
            ]
            prior = max(
                prior_candidates,
                key=lambda zone: zone.source_time,
                default=None,
            )
            if prior is not None and self._a_was_stopped_before(
                prior,
                item.reaction_first_time,
                not_before=item.blue_1_source_time,
            ):
                continue
            filtered_special.append(item)
        special = filtered_special

        consumed_special = [
            (
                {
                    int(getattr(item, "blue_1_ordinal")),
                    int(getattr(item, "blue_2_ordinal")),
                },
                getattr(item, "trigger_event_time"),
            )
            for item in special
        ]
        if consumed_special:
            ordinary = [
                item
                for item in ordinary
                if not any(
                    getattr(item, "trigger_event_time") > trigger_event_time
                    and {
                        int(getattr(item, "blue_1_ordinal")),
                        int(getattr(item, "blue_2_ordinal")),
                    }
                    & consumed_ordinals
                    for consumed_ordinals, trigger_event_time in consumed_special
                )
            ]
        return ordinary, special

    def detect(self) -> list[AZone]:
        """Return ordinary and special A zones after one ownership resolution."""
        states = self._build_blue_states()
        ordinary = self._detect_ordinary_a(states)
        ordinary, special = self._filter_special_a(
            self._double_stop_a_candidates(), ordinary
        )
        return sorted(
            ordinary + special,
            key=lambda item: (item.source_time, item.trigger_event_time),
        )

    def _zone(self, **fields) -> AZone:
        return AZone(**fields)

    def _a_was_stopped_before(
        self,
        zone: AZone,
        end_time: datetime,
        *,
        not_before: datetime | None = None,
    ) -> bool:
        """Return whether A's *first* strict stop belongs to this lifecycle.

        A stop that happened before ``not_before`` completed the prior cycle.
        A later recross of the same price must not be mistaken for a new stop
        owned by the current Blue pair.
        """
        start = int(getattr(self.candles[zone.source_index], "index")) + 1
        if start >= len(self.candles):
            return False
        first_stop = self._first_crossing(
            zone.price,
            getattr(self.candles[start], "timestamp"),
            end_time,
        )
        if first_stop is None:
            return False
        return not_before is None or first_stop[1] >= not_before


def detect_a_zones(
    direction: str,
    reactions: Sequence[object],
    blue_lines: Sequence[object],
    chronology: object,
) -> list[AZone]:
    return AZoneDetector(direction, reactions, blue_lines, chronology).detect()
```


### Native A continuation and cache decisions

[`engine/pipeline/a_zone_detector.py:846-1069`](../../../pipeline/a_zone_detector.py#L846)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:846-1069 -->
```python


_MarketEvent = tuple[int, datetime, Decimal]
_EventKey = tuple[object, ...]


@dataclass(slots=True)
class _AHistory:
    confirmations: dict[_EventKey, datetime] = field(default_factory=dict)
    reset_formations: dict[_EventKey, datetime] = field(default_factory=dict)
    crossings: dict[_EventKey, tuple[_MarketEvent | None, bool]] = field(default_factory=dict)
    extremes: dict[_EventKey, tuple[Decimal, int, datetime]] = field(default_factory=dict)
    matches: dict[_EventKey, int | None] = field(default_factory=dict)
    inherited_stops: dict[_EventKey, tuple | None] = field(default_factory=dict)
    triggers: dict[_EventKey, tuple | None] = field(default_factory=dict)
    sources: dict[_EventKey, _MarketEvent | None] = field(default_factory=dict)
    zones: dict[_EventKey, AZone] = field(default_factory=dict)


class _LiveAZoneDetector(AZoneDetector):
    """Reuse settled native decisions and advance open searches from the changed main."""

    def __init__(self, direction, reactions, blue_lines, chronology, previous, dirty_time):
        self.history = _AHistory()
        self._previous = previous.history if previous is not None else _AHistory()
        self._dirty_time = dirty_time
        super().__init__(direction, reactions, blue_lines, chronology)
        self.reaction_inputs = list(zip(
            self._reaction_first_times, self._reaction_break_times, self._reaction_confirmations,
        ))
        old_inputs = previous.reaction_inputs if previous is not None else []
        self._same_reactions = len(self.reaction_inputs) == len(old_inputs)
        self._common_reactions = 0
        for old, new in zip(old_inputs, self.reaction_inputs):
            if old != new:
                self._same_reactions = False
                break
            self._common_reactions += 1
        self._changed_reaction_time = min(
            (item[1] for suffix in (old_inputs, self.reaction_inputs)
             for item in suffix[self._common_reactions:]),
            default=None,
        )

    def _settled(self, event_time: datetime) -> bool:
        return self._dirty_time is not None and event_time < self._dirty_time

    def _settled_reaction_window(self, end: datetime) -> bool:
        return self._settled(end) and (
            self._changed_reaction_time is None or end <= self._changed_reaction_time
        )

    def _reaction_confirmation_time(self, reaction):
        index = int(getattr(reaction, "break_idx"))
        level = getattr(reaction, "box_top" if self.direction == "bullish" else "box_bottom")
        key = index, str(level)
        cache = self.history.confirmations
        if key not in cache:
            if self._settled(self.candle_times[index]) and key in self._previous.confirmations:
                cache[key] = self._previous.confirmations[key]
            else:
                cache[key] = super()._reaction_confirmation_time(reaction)
        return cache[key]

    def _reset_formation_time(self, line, source_index):
        key = source_index, str(getattr(line, "broken_level"))
        if self._settled(self.candle_times[source_index]) and key in self._previous.reset_formations:
            result = self._previous.reset_formations[key]
        else:
            result = super()._reset_formation_time(line, source_index)
        self.history.reset_formations[key] = result
        return result

    def _first_crossing(self, level, start, end):
        key = str(level), start, end
        cache = self.history.crossings
        if key in cache:
            return cache[key][0]
        left, right = self.chronology.lower_bounds(start, end)
        has_lower = left < right
        previous = self._previous.crossings.get(key)
        dirty_time = self._dirty_time
        scan_start = start
        if previous is not None and dirty_time is not None and start < dirty_time:
            old_hit, old_had_lower = previous
            if (end is not None and end <= dirty_time) or (
                old_hit is not None and old_hit[1] < dirty_time and old_had_lower == has_lower
            ):
                cache[key] = previous
                return old_hit

            dirty_position = min(right, bisect_left(self.lower_times, dirty_time))
            if old_had_lower and left < dirty_position:
                # An unchanged lower row suppresses the main-candle fallback
                # even when no lower rows remain after the continuation point.
                if dirty_position == right:
                    cache[key] = None, True
                    return None
                scan_start = dirty_time
            elif not old_had_lower and not has_lower:
                scan_start = dirty_time
        result = super()._first_crossing(level, scan_start, end)
        cache[key] = result, has_lower
        return result

    def _range_extreme(self, start, end):
        key = start, end
        if self._settled(end) and key in self._previous.extremes:
            result = self._previous.extremes[key]
        elif key in self.history.extremes:
            return self.history.extremes[key]
        else:
            result = super()._range_extreme(start, end)
        self.history.extremes[key] = result
        return result

    def _first_reaction_after(self, trigger_event_time, *, not_before=None):
        key = trigger_event_time, not_before
        old_match = self._previous.matches.get(key)
        if key in self.history.matches:
            match = self.history.matches[key]
        elif old_match is not None and old_match <= self._common_reactions:
            match = old_match
        elif key in self._previous.matches and old_match is None and self._same_reactions:
            match = None
        else:
            result = super()._first_reaction_after(
                trigger_event_time,
                not_before=not_before,
                start_position=self._common_reactions if key in self._previous.matches else 0,
            )
            match = result[0] if result is not None else None
        self.history.matches[key] = match
        return (match, self.reactions[match - 1]) if match is not None else None

    @staticmethod
    def _blue_key(state):
        return (
            state.formation_index, state.formation_time,
            state.stop_index, state.stop_time, state.stop_event_time,
            str(state.stop_level), str(state.stop_event_extreme),
            getattr(state.line, "kind"), bool(getattr(state.line, "behavior_internal", False)),
        )

    def _inherited_stop(self, previous, current):
        key = self._blue_key(previous), self._blue_key(current)
        if self._settled_reaction_window(current.formation_time) and key in self._previous.inherited_stops:
            result = self._previous.inherited_stops[key]
        else:
            result = super()._inherited_stop(previous, current)
        self.history.inherited_stops[key] = result
        return result

    def _pair_trigger(self, previous, current, expires_at):
        key = self._blue_key(previous), self._blue_key(current), expires_at
        if (
            expires_at is not None and self._settled_reaction_window(current.formation_time)
            and all(self._settled(event) for event in (
                expires_at, previous.formation_time, previous.stop_event_time, current.stop_event_time,
            ) if event is not None)
            and key in self._previous.triggers
        ):
            result = self._previous.triggers[key]
        else:
            result = super()._pair_trigger(previous, current, expires_at)
        self.history.triggers[key] = result
        return result

    def _a_source(self, trigger_index, reaction):
        end = self._reaction_confirmation_time(reaction)
        key = trigger_index, end
        if (
            self._settled(end) and self._settled(self.candle_times[trigger_index])
            and key in self._previous.sources
        ):
            result = self._previous.sources[key]
        else:
            result = super()._a_source(trigger_index, reaction)
        self.history.sources[key] = result
        return result

    def _zone(self, **fields):
        key = tuple(
            (name, value.as_tuple() if isinstance(value, Decimal) else value)
            for name, value in fields.items()
        )
        zone = self._previous.zones.get(key)
        if zone is None:
            zone = super()._zone(**fields)
        self.history.zones[key] = zone
        return zone


class LiveAZoneContinuation:
    """Continue A from the first mutable main candle and revised upstream inputs."""

    def __init__(self, direction, reactions, blue_lines, chronology):
        self._direction = direction
        detector = _LiveAZoneDetector(direction, reactions, blue_lines, chronology, None, None)
        self._result = detector.detect()
        self._detector = detector

    @property
    def result(self) -> list[AZone]:
        return list(self._result)

    def update(self, reactions, blue_lines, chronology, *, first_dirty_main: int) -> list[AZone]:
        previous = self._detector
        if chronology.timeframe != previous.timeframe:
            raise ValueError("A continuation requires the original analysis timeframe.")
        if not 0 <= first_dirty_main <= min(len(previous.candles), len(chronology.candles)):
            raise ValueError("The changed market index is outside the A continuation.")
        dirty_time = min(
            (times[first_dirty_main] for times in (previous.candle_times, chronology.times)
             if first_dirty_main < len(times)),
            default=chronology.times[-1] + chronology.timeframe if chronology.times else None,
        )
        detector = _LiveAZoneDetector(
            self._direction, reactions, blue_lines, chronology, previous, dirty_time,
        )
        result = detector.detect()
        detector._previous = _AHistory()
        self._detector, self._result = detector, result
        return self.result
```


### Invalid Reset Blue producer

[`engine/pipeline/blue_line_detector.py:62-75`](../../../pipeline/blue_line_detector.py#L62)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:62-75 -->
```python
def _stops_on_index(
    direction: str,
    line: object,
    candles: Sequence[object],
    start_index: int,
    end_index: int,
) -> bool:
    policy = policy_for(direction)
    level = Decimal(getattr(line, "source_extreme"))
    for candle in candles[max(0, start_index) : end_index + 1]:
        extreme = Decimal(getattr(candle, policy.extreme_attr))
        if policy.strict_cross(extreme, level):
            return int(getattr(candle, "index")) == end_index
    return False
```

[`engine/pipeline/blue_line_detector.py:271-323`](../../../pipeline/blue_line_detector.py#L271)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:271-323 -->
```python
def _build_reset_blue_line(
    direction: str,
    reaction_number: int,
    reset: object,
    previous_line: BlueLine | None,
    candles: Sequence[object],
    candles_by_index: dict[int, object],
    chronology: object,
    behavior_internal: bool,
) -> BlueLine:
    """Build one Reset Blue while preserving the established double-stop rule."""
    reset_index = int(getattr(reset, "index"))
    source = _main_candle(candles_by_index, reset_index)
    high = Decimal(getattr(source, "high"))
    low = Decimal(getattr(source, "low"))
    line_price = (
        low + (high - low) / Decimal(5)
        if direction == "bullish"
        else high - (high - low) / Decimal(5)
    )
    source_time = getattr(source, "timestamp")
    calculation_valid = not (
        previous_line is not None
        and _stops_on_index(
            direction,
            previous_line,
            candles,
            int(getattr(previous_line, "source_index")) + 1,
            reset_index,
        )
        and (
            low < Decimal(getattr(previous_line, "source_extreme"))
            if direction == "bullish"
            else high > Decimal(getattr(previous_line, "source_extreme"))
        )
    )
    return BlueLine(
        direction=direction,
        kind="reset",
        reaction_number=reaction_number,
        previous_strike_count=None,
        strike_count=None,
        fibonacci_level=None,
        source_index=reset_index,
        source_time=source_time,
        source_extreme=low if direction == "bullish" else high,
        broken_level=Decimal(getattr(reset, "broken_level")),
        line_price=line_price,
        start_time=source_time - chronology.timeframe,
        end_time=source_time + chronology.timeframe,
        calculation_valid=calculation_valid,
        behavior_internal=behavior_internal,
    )
```


### S confirmation, first A stop and ownership windows

[`engine/pipeline/s_zone_detector.py:186-195`](../../../pipeline/s_zone_detector.py#L186)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:186-195 -->
```python
    def _reaction_confirmation_time(
        self, reaction: object, direction: str
    ) -> datetime:
        return self.chronology.reaction_confirmation(direction, reaction)

    def reaction_confirmation_time(
        self, reaction: object, direction: str
    ) -> datetime:
        """Public chronology API used by cross-stage lifecycle ownership."""
        return self._reaction_confirmation_time(reaction, direction)
```

[`engine/pipeline/s_zone_detector.py:201-257`](../../../pipeline/s_zone_detector.py#L201)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:201-257 -->
```python
    def _a_confirmation_time(self, zone: object) -> datetime:
        number = int(getattr(zone, "reaction_number"))
        if number < 1 or number > len(self.trend_reactions):
            raise ValueError("A refers to a missing trend reaction.")
        return self._reaction_confirmation_time(
            self.trend_reactions[number - 1], self.direction
        )

    def _trend_extreme(self, candle: object) -> Decimal:
        return as_decimal(
            getattr(candle, self.policy.extreme_attr)
        )

    def _a_stopped(self, value: Decimal, level: Decimal) -> bool:
        return self.policy.strict_cross(value, level)

    def _first_a_stop(
        self, level: Decimal, start: datetime
    ) -> tuple[int, datetime, datetime] | None:
        scan_start = max(start, self.range_start)
        left = bisect_left(self.lower_times, scan_start)
        right = bisect_left(self.lower_times, self.range_end)
        if right > left and self.lower_index is not None:
            position = (
                self.lower_index.first_less(left, right, level)
                if self.direction == "bullish"
                else self.lower_index.first_greater(left, right, level)
            )
            if position is None:
                return None
            event_time = self.lower_times[position]
            index = self._main_index(event_time)
            return index, getattr(self.candles[index], "timestamp"), event_time

        lower_items = self.lower[left:right]
        for item in lower_items:
            if self._a_stopped(self._trend_extreme(item), level):
                event_time = getattr(item, "timestamp")
                index = self._main_index(event_time)
                return index, getattr(self.candles[index], "timestamp"), event_time
        if lower_items:
            return None
        start_index = max(self.start_index, bisect_left(self.candle_times, start))
        for item in self.candles[start_index : self.end_index + 1]:
            if self._a_stopped(self._trend_extreme(item), level):
                return (
                    int(getattr(item, "index")),
                    getattr(item, "timestamp"),
                    getattr(item, "timestamp"),
                )
        return None

    def first_a_stop(
        self, level: Decimal, start: datetime
    ) -> tuple[int, datetime, datetime] | None:
        """Public lifecycle API for the first strict A stop."""
        return self._first_a_stop(level, start)
```

[`engine/pipeline/s_zone_detector.py:628-694`](../../../pipeline/s_zone_detector.py#L628)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:628-694 -->
```python
    def _a_source_event_time(self, zone: object) -> datetime:
        """Locate the source extreme, including an A-stop main candle."""
        source = getattr(zone, "source_time")
        price = as_decimal(getattr(zone, "price"))
        for item in self._lower_window(source, source + self.timeframe):
            if self._trend_extreme(item) == price:
                return getattr(item, "timestamp")
        return source

    def _a_owned_by_s(self, zone: object) -> bool:
        event_time = self._a_source_event_time(zone)
        for start, end in self.a_ownership_windows:
            if not (start <= event_time and (end is None or event_time < end)):
                continue

            # The exact A-stop handoff owns only candidates whose own trigger
            # began at or before that boundary.  A new A structure whose
            # trigger begins strictly after the handoff is independently
            # eligible; the later lifecycle hierarchy still decides whether
            # it may survive as an equal/smaller behavior.
            trigger_event = getattr(zone, "trigger_event_time", None)
            if trigger_event is not None and trigger_event > start:
                return False

            # A decided S normally owns this continuation. A fresh Reset-Blue
            # pair may open a new A only when the entire pair is born after
            # that S ownership began, Blue-1 has already stopped before Blue-2
            # forms, and Blue-2's stop candle is the A source. Open/undecided S
            # windows never grant this preemption.
            blue_1_source = getattr(zone, "blue_1_source_time", None)
            blue_2_source = getattr(zone, "blue_2_source_time", None)
            blue_1_stop = getattr(zone, "blue_1_stop_time", None)
            blue_2_stop = getattr(zone, "blue_2_stop_time", None)
            source_time = getattr(zone, "source_time", None)
            if (
                end is not None
                and blue_1_source is not None
                and blue_2_source is not None
                and blue_1_stop is not None
                and blue_2_stop is not None
                and source_time is not None
                and start < blue_1_source
                and blue_1_stop < blue_2_source
                and source_time == blue_2_stop
                and self._a_pair_is_reset_reset(zone)
            ):
                return False
            return True
        return False

    def _a_pair_is_reset_reset(self, zone: object) -> bool:
        """Whether both Blue Lines that define A are Reset Blues."""
        first = int(getattr(zone, "blue_1_ordinal", 0)) - 1
        second = int(getattr(zone, "blue_2_ordinal", 0)) - 1
        if not (0 <= first < len(self.trend_blue_lines)):
            return False
        if not (0 <= second < len(self.trend_blue_lines)):
            return False
        return (
            str(getattr(self.trend_blue_lines[first], "kind", "")) == "reset"
            and str(getattr(self.trend_blue_lines[second], "kind", "")) == "reset"
        )

    @property
    def eligible_a_zones(self) -> list[object]:
        """A candidates outside stopped-parent S ownership, before rendering."""
        return [zone for zone in self.a_zones if not self._a_owned_by_s(zone)]
```

[`engine/pipeline/s_zone_detector.py:1251-1304`](../../../pipeline/s_zone_detector.py#L1251)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:1251-1304 -->
```python
    def _detect(self, resolve_candidate: Callable[..., SZone | None]) -> list[SZone]:
        output: list[SZone] = []
        self.a_ownership_windows.clear()
        self.order_audit.clear()
        for zone in self.a_zones:
            self._audit_stopped_a(zone)

        cycle_start_time = self.range_start
        for zone_offset, zone in enumerate(self.a_zones):
            a_ordinal = zone_offset + 1
            if self._a_owned_by_s(zone):
                continue
            source_time = getattr(zone, "source_time")
            if source_time < cycle_start_time or (
                source_time == cycle_start_time and output
            ):
                continue

            next_a_confirmation = (
                self._a_confirmation_time(self.a_zones[zone_offset + 1])
                if zone_offset + 1 < len(self.a_zones)
                else None
            )
            a_price = as_decimal(getattr(zone, "price"))
            a_stop = self._first_a_stop(a_price, self._a_confirmation_time(zone))
            if a_stop is None:
                continue
            _, _, a_stop_event_time = a_stop
            order_match = self._first_order_after(a_stop_event_time)
            if (
                next_a_confirmation is not None
                and a_stop_event_time >= next_a_confirmation
            ):
                continue

            self.a_ownership_windows.append((a_stop_event_time, None))
            s_zone = resolve_candidate(zone, a_ordinal, a_price, a_stop, order_match)
            if s_zone is None:
                continue

            output.append(s_zone)
            cycle_start_time = s_zone.source_time
            self.a_ownership_windows[-1] = (
                a_stop_event_time,
                max(
                    a_stop_event_time,
                    s_zone.decision_event_time + timedelta(microseconds=1),
                ),
            )

        return sorted(
            output,
            key=lambda item: (item.source_time, item.decision_event_time),
        )
```


### Stopped-A physical Order and accepted parent causes

[`engine/pipeline/order_audit_engine.py:2462-2505`](../../../pipeline/order_audit_engine.py#L2462)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:2462-2505 -->
```python
def accepted_audit_entry(
    entry: dict[str, object], accepted_sources: set
) -> dict[str, object] | None:
    """Return an E-facing A audit entry for one accepted A provenance.

    A physical order may be opened by more than one stopped A.  E still
    consumes one identity-keyed entry, so select the first accepted cause
    while retaining the complete cause list for presentation serialization.
    """
    causes = entry.get("a_causes") or [
        (entry["a_source_time"], entry["a_stop_event_time"])
    ]
    accepted_causes = [
        (source_time, stop_time)
        for source_time, stop_time in causes
        if source_time in accepted_sources
    ]
    if not accepted_causes:
        return None
    selected = accepted_causes[0]
    if (
        selected[0] == entry.get("a_source_time")
        and selected[1] == entry.get("a_stop_event_time")
        and accepted_causes == list(causes)
    ):
        return entry
    adjusted = dict(entry)
    adjusted["a_source_time"] = selected[0]
    adjusted["a_stop_event_time"] = selected[1]
    adjusted["a_causes"] = accepted_causes
    return adjusted


def accepted_audit_entries(
    order_audit: dict[tuple[int, int], dict[str, object]],
    accepted_sources: set[datetime],
) -> dict[tuple[int, int], dict[str, object]]:
    """Return Order_A entries whose creating A remains calculation-accepted."""
    return {
        identity: accepted
        for identity, entry in order_audit.items()
        for accepted in [accepted_audit_entry(entry, accepted_sources)]
        if accepted is not None
    }
```

[`engine/pipeline/order_audit_engine.py:2546-2667`](../../../pipeline/order_audit_engine.py#L2546)

<!-- source-excerpt: engine/pipeline/order_audit_engine.py:2546-2667 -->
```python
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

    def _record_a_order_audit(
        self,
        zone: object,
        a_stop_event_time: datetime,
        order_match: tuple[int, object, datetime],
    ) -> None:
        """Attach one stopped-A creation cause to a physical Order identity."""
        source_time = getattr(zone, "source_time")
        order_number, order, order_confirmation_time = order_match
        (
            order_stop_level,
            order_stop_source_index,
            order_stop_source_time,
        ) = self._order_stop(order_number, order)
        identity = reaction_identity(order)
        cause = (source_time, a_stop_event_time)
        entry = self.order_audit.get(identity)
        if entry is None:
            entry = {
                "reaction_number": order_number,
                "reaction": order,
                "confirmation_time": order_confirmation_time,
                "stop_level": order_stop_level,
                "stop_source_index": order_stop_source_index,
                "stop_source_time": order_stop_source_time,
                "a_source_time": source_time,
                "a_stop_event_time": a_stop_event_time,
                "a_causes": [],
            }
            self.order_audit[identity] = entry
        a_causes = entry.setdefault("a_causes", [])
        if cause not in a_causes:
            a_causes.append(cause)


    def _audit_stopped_a(self, zone: object) -> None:
        """Record the independent physical Order created by one stopped A."""
        a_price = as_decimal(getattr(zone, "price"))
        a_stop = self._first_a_stop(a_price, self._a_confirmation_time(zone))
        if a_stop is None:
            return
        _, _, a_stop_event_time = a_stop
        order_match = self._first_order_after(a_stop_event_time)
        if order_match is None:
            return
        self._record_a_order_audit(zone, a_stop_event_time, order_match)
```


### Dominant stopped owners and invalid-head calculation

[`engine/pipeline/lifecycle_engine.py:606-692`](../../../pipeline/lifecycle_engine.py#L606)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:606-692 -->
```python
def resolve_order_context(
    order_audit: dict,
    accepted_a_sources: set[datetime],
    inherited_blocked_first_times: set[datetime],
    invalid_a_zones: Sequence[object],
    pending_s_a_sources: set[datetime],
    opposite_reactions: Sequence[object],
    candles: Sequence[object],
    direction: str,
    stop_finder,
    *,
    accepted_e_stop_events: set[datetime] | None = None,
    opposite_confirmation_finder=None,
    e_parent_order_first_exceptions_out: set[tuple[datetime, datetime]] | None = None,
) -> tuple[dict, set[datetime]]:
    """Resolve accepted stopped-A Orders against provisional Order blocks.

    Calculation ownership is authoritative: a canonical Order already accepted
    from stopped-A audit provenance cannot also be vetoed by the provisional
    invalid-leg-head block.  Keep the complete identity-keyed audit entries
    while filtering causes to A sources that remain calculation-eligible.
    """
    accepted_orders = {
        key: accepted
        for key, value in order_audit.items()
        for accepted in [accepted_audit_entry(value, accepted_a_sources)]
        if accepted is not None
    }

    blocked_order_first_times = set(inherited_blocked_first_times)
    blocked_order_first_times.update(
        blocked_orders_while_invalid_leg_heads_are_live(
            [
                item for item in invalid_a_zones
                if getattr(item, "source_time") in pending_s_a_sources
            ],
            opposite_reactions,
            candles,
            direction,
            stop_finder,
        )
    )

    accepted_initial_first_times = {
        getattr(entry["reaction"], "first_time")
        for entry in accepted_orders.values()
    }
    accepted_initial_first_times = {
        datetime.strptime(value, "%Y-%m-%d %H:%M:%S")
        if isinstance(value, str) else value
        for value in accepted_initial_first_times
    }
    blocked_order_first_times.difference_update(accepted_initial_first_times)

    # This is NOT a global unblock.  Preserve the invalid-A and inherited-S
    # First vetoes for every A/S order route.  Only the accepted E parent whose
    # exact strict stop also ends that invalid A may use a canonical opposite
    # Reaction started in the stop-owning main candle and confirmed afterward.
    # The exception is keyed by both exact E stop event and physical First.
    exceptions: set[tuple[datetime, datetime]] = set()
    if accepted_e_stop_events and opposite_confirmation_finder is not None:
        candle_times = [getattr(item, "timestamp") for item in candles]
        reactions_by_first_index: dict[int, list[object]] = {}
        for reaction in opposite_reactions:
            reactions_by_first_index.setdefault(
                int(getattr(reaction, "first_idx")), []
            ).append(reaction)
        for invalid_a in invalid_a_zones:
            if getattr(invalid_a, "source_time") not in pending_s_a_sources:
                continue
            stop = stop_finder(invalid_a)
            if stop is None or stop[2] not in accepted_e_stop_events:
                continue
            exact_stop = stop[2]
            stop_candle = bisect_right(candle_times, exact_stop) - 1
            if stop_candle < 0:
                continue
            for reaction in reactions_by_first_index.get(stop_candle, ()):
                first_time = candle_times[stop_candle]
                if (first_time in blocked_order_first_times
                        and first_time not in inherited_blocked_first_times
                        and getattr(invalid_a, "source_time") <= first_time < exact_stop
                        and opposite_confirmation_finder(reaction) > exact_stop):
                    exceptions.add((exact_stop, first_time))
    if e_parent_order_first_exceptions_out is not None:
        e_parent_order_first_exceptions_out.update(exceptions)
    return accepted_orders, blocked_order_first_times
```

[`engine/pipeline/lifecycle_engine.py:712-747`](../../../pipeline/lifecycle_engine.py#L712)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:712-747 -->
```python
def module_priority(item: object) -> int:
    """Return the confirmed behavioral ownership priority.

    StopAll > E red > S red > E blue > S blue.  A is intentionally absent:
    this helper is used only after A has become an S candidate.
    """
    if hasattr(item, "stopped_behavior_type"):
        return 5
    if hasattr(item, "family"):
        return 4 if str(getattr(item, "family")).lower() == "red" else 2
    if hasattr(item, "a_source_time"):
        return 3 if str(getattr(item, "color")).lower() == "red" else 1
    return 0

def module_identity(item: object) -> tuple[object, ...]:
    return (
        type(item).__name__,
        getattr(item, "family", getattr(item, "color", None)),
        getattr(item, "number", None),
        getattr(item, "source_time"),
        getattr(item, "source_index", None),
    )

def module_stop_event(item: object, stop_event_finder=None) -> datetime | None:
    """Resolve the strict one-second stop event of an S/E/StopAll object."""
    explicit = getattr(item, "stop_event_time", None)
    if explicit is not None:
        return explicit
    if stop_event_finder is None:
        return None
    found = stop_event_finder(item)
    if found is None:
        return None
    if isinstance(found, tuple):
        return found[-1]
    return found
```

[`engine/pipeline/lifecycle_engine.py:766-993`](../../../pipeline/lifecycle_engine.py#L766)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:766-993 -->
```python
def split_a_zones_by_dominant_stops(
    a_zones, s_zones, e_zones, stopalls, candles, direction,
    stop_event_finder=None, trend_reactions=None, confirmation_finder=None,
    a_stop_event_finder=None, stage_invalid_a_identities=None,
):
    """Separate visible A labels from A objects allowed into downstream math.

    A/Reaction/Blue discovery remains independent inside every half-leg.  Once
    an accepted S/E/StopAll is strictly stopped, however, the main candle that
    contains that stop begins the next leg comparison.  An A whose source
    extreme is strictly beyond the highest-priority stopped owner is the
    leg-start candidate, but it cannot re-enter calculation as an equal or
    smaller behavior. That candidate consumes the closed owner for subsequent
    half-leg A discovery while remaining absent from the public output.

    Equality is deliberately valid.  Stop chronology is exact at one second,
    while leg ownership is assigned to the containing main candle.
    """
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    candle_times = [getattr(item, "timestamp") for item in candles]
    modules = sorted(
        [*s_zones, *e_zones, *stopalls],
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index", -1)),
        ),
    )
    stopped = []
    for module in modules:
        stop_event = module_stop_event(module, stop_event_finder)
        if stop_event is None:
            continue
        stop_index = bisect_right(candle_times, stop_event) - 1
        if stop_index < 0:
            continue
        stopped.append((module, stop_index, stop_event))

    # A is the smallest behavior in the lifecycle hierarchy.  A strict stop
    # therefore owns exactly the next equal/lower transition just like a
    # stopped S/E/StopAll does.  This prevents an A from immediately
    # re-entering after the previous A stop while still consuming the closed
    # owner so a later, genuinely new leg may form normally.
    a_owner_identities = set()
    if a_stop_event_finder is not None:
        for a_owner in a_zones:
            found = a_stop_event_finder(a_owner)
            if found is None:
                continue
            stop_event = found[-1] if isinstance(found, tuple) else found
            stop_index = bisect_right(candle_times, stop_event) - 1
            if stop_index < 0:
                continue
            stopped.append((a_owner, stop_index, stop_event))
            a_owner_identities.add(module_identity(a_owner))

    stopped_modules = []
    stop_indices = {}
    stop_events = {}
    first_stop_events = {}
    for module, stop_index, stop_event in stopped:
        identity = module_identity(module)
        stopped_modules.append((module, identity, stop_index, getattr(module, "source_time")))
        # Dominance uses the last stop per identity. Interior-leg evidence
        # still uses the first record for a duplicate identity.
        stop_indices[identity] = stop_index
        stop_events[identity] = stop_event
        first_stop_events.setdefault(identity, stop_event)

    valid = []
    invalid = []
    consumed = set()
    by_stop = sorted(enumerate(stopped_modules), key=lambda row: row[1][2])
    next_stop = 0
    ready_by_identity = {}
    for a_zone in sorted(
        a_zones,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        ),
    ):
        source_index = int(getattr(a_zone, "source_index"))
        source_time = getattr(a_zone, "source_time")
        eligible = []
        while next_stop < len(by_stop) and by_stop[next_stop][1][2] <= source_index:
            ordinal, row = by_stop[next_stop]
            next_stop += 1
            if row[1] not in consumed:
                ready_by_identity.setdefault(row[1], []).append((ordinal, row))

        # Regressing source indexes must still exclude stops after that A.
        # Retain the original ordinal for otherwise identical dominance keys.
        for rows in ready_by_identity.values():
            for ordinal, (module, identity, stop_index, module_time) in rows:
                if module_time >= source_time or stop_index > source_index:
                    continue
                # A trigger after the prior A stop belongs to a new leg.
                if (identity in a_owner_identities
                        and getattr(a_zone, "trigger_event_time", source_time) > stop_events[identity]):
                    continue
                eligible.append((module, identity, ordinal))
        if not eligible:
            valid.append(a_zone)
            continue
        # A historical high-priority E cannot own every later leg forever.
        # The newest main candle containing a strict stop owns the transition;
        # priority and numbering resolve only owners stopped in that candle.
        dominant, dominant_identity, _ = max(
            eligible,
            key=lambda row: (
                stop_indices[row[1]],
                module_priority(row[0]),
                int(getattr(row[0], "number", 0)),
                getattr(row[0], "source_time"),
                int(getattr(row[0], "source_index", -1)),
                -row[2],
            ),
        )
        crosses_dominant = strictly_beyond_boundary(
            Decimal(str(getattr(a_zone, "price"))),
            Decimal(str(getattr(dominant, "price"))),
            direction,
        )
        if not crosses_dominant:
            valid.append(a_zone)
            continue

        # A confirmed trend Reaction may establish a directional leg head
        # inside the closed owner's range before this A. Preserve that A as an
        # interior-leg behavior, while retaining the existing owner
        # consumption below. This is provenance-based and uses no fixture data.
        interior = False
        if (
            dominant_identity not in a_owner_identities
            and trend_reactions is not None
            and confirmation_finder is not None
            and source_index > 0
            and getattr(a_zone, "reaction_first_time", None) is not None
        ):
            owner_stop = first_stop_events[dominant_identity]
            owner_stop_index = bisect_right(candle_times, owner_stop) - 1
            first_trend_index = bisect_right(
                candle_times, getattr(a_zone, "reaction_first_time")
            ) - 1
            if 0 <= owner_stop_index <= first_trend_index < len(candles):
                extreme_name = "low" if direction == "bullish" else "high"
                head = (
                    min(
                        candles[owner_stop_index:first_trend_index + 1],
                        key=lambda candle: Decimal(str(getattr(candle, extreme_name))),
                    )
                    if direction == "bullish"
                    else max(
                        candles[owner_stop_index:first_trend_index + 1],
                        key=lambda candle: Decimal(str(getattr(candle, extreme_name))),
                    )
                )
                head_extreme = Decimal(str(getattr(head, extreme_name)))
                a_extreme = Decimal(str(getattr(a_zone, "price")))
                if (
                    int(getattr(head, "index", -1)) < source_index
                    and (
                        head_extreme < a_extreme
                        if direction == "bullish"
                        else head_extreme > a_extreme
                    )
                ):
                    interior = any(
                        int(getattr(reaction, "first_idx"))
                        >= int(getattr(head, "index"))
                        and int(getattr(reaction, "first_idx"))
                        <= first_trend_index
                        and int(getattr(reaction, "break_idx")) < source_index
                        and confirmation_finder(reaction, direction)
                        < source_time
                        for reaction in trend_reactions
                    )
        if interior:
            valid.append(a_zone)
            # Continue into the common consumption logic below.
            dominant_priority = module_priority(dominant)
            for module, identity, _ in eligible:
                if module_priority(module) <= dominant_priority:
                    consumed.add(identity)
                    ready_by_identity.pop(identity, None)
            continue

        invalid.append(a_zone)
        dominant_priority = module_priority(dominant)
        if hasattr(dominant, "a_source_time"):
            # Stage-order invariant: A -> S -> E -> StopAll.  When S owns the
            # transition, a rejected fallback A cannot consume that S merely
            # by being rejected; otherwise the next A can re-enter behind S
            # and fabricate a second S branch in the same stage.  Keep S as
            # owner until a genuinely later-stage behavior takes ownership.
            if stage_invalid_a_identities is not None:
                stage_invalid_a_identities.add(
                    (source_time, source_index)
                )
            continue
        for module, identity, _ in eligible:
            if module_priority(module) <= dominant_priority:
                consumed.add(identity)
                ready_by_identity.pop(identity, None)
    return valid, invalid

def blocked_orders_while_invalid_leg_heads_are_live(
    invalid_a_zones, opposite_reactions, candles, direction, stop_finder,
):
    """Return order First times owned by a still-live invalid leg head.

    A strict dominant-boundary crossing can expose a new leg head without
    making its A calculation-valid. Until that head itself stops, an internal
    opposite Reaction cannot take over the larger owner's resumed E space.
    """
    blocked = set()
    for a_zone in invalid_a_zones:
        stop = stop_finder(a_zone)
        if stop is None:
            continue
        stop_event = stop[2]
        source_time = getattr(a_zone, "source_time")
        for reaction in opposite_reactions:
            first_time = getattr(candles[int(getattr(reaction, "first_idx"))], "timestamp")
            if source_time <= first_time < stop_event:
                blocked.add(first_time)
    return blocked
```


### A source occupancy and final visibility lineage

[`engine/pipeline/lifecycle_engine.py:695-710`](../../../pipeline/lifecycle_engine.py#L695)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:695-710 -->
```python
def visible_a_zones_after_s_stops(a_zones, s_zones, candles):
    """Suppress the A candle that contains an already-confirmed S stop.

    That candle is the S-stop/E transition candle. It may still carry the
    order box's BoxBottom, but it cannot receive a new A label.
    """
    times = [getattr(item, "timestamp") for item in candles]
    stop_indices = {
        bisect_right(times, getattr(item, "decision_event_time")) - 1
        for item in s_zones
    }
    stop_indices.discard(-1)
    return [
        item for item in a_zones
        if int(getattr(item, "source_index")) not in stop_indices
    ]
```

[`engine/pipeline/lifecycle_engine.py:1412-1457`](../../../pipeline/lifecycle_engine.py#L1412)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:1412-1457 -->
```python
def visible_a_zones_after_module_boundaries(
    a_zones, s_zones, e_zones, direction, stop_event_finder=None,
):
    """Require A provenance to rebuild after the dominant strict stop.

    A price is deliberately not compared with the old module price.  Reactions
    and Blue Lines remain valid inside every half-leg; only provenance that
    straddles the dominant stop belongs to the closed lifecycle.
    """
    del direction  # Exact-stop ownership is directionally mirrored.
    modules = sorted(
        [*s_zones, *e_zones],
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        ),
    )
    valid = []
    for a_zone in sorted(
        a_zones,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        ),
    ):
        stopped_prior = [
            module for module in modules
            if getattr(module, "source_time") <= getattr(a_zone, "source_time")
            and (
                stop_event := module_stop_event(module, stop_event_finder)
            ) is not None
            and stop_event <= getattr(a_zone, "source_time")
        ]
        if stopped_prior:
            dominant = dominant_module(stopped_prior)
            boundary_event = module_stop_event(dominant, stop_event_finder)
            provenance_times = (
                getattr(a_zone, "blue_1_source_time"),
                getattr(a_zone, "blue_2_source_time"),
                getattr(a_zone, "continuation_source_time"),
                getattr(a_zone, "reaction_first_time"),
            )
            if min(provenance_times) < boundary_event:
                continue
        valid.append(a_zone)
    return valid
```

[`engine/pipeline/lifecycle_engine.py:1496-1610`](../../../pipeline/lifecycle_engine.py#L1496)

<!-- source-excerpt: engine/pipeline/lifecycle_engine.py:1496-1610 -->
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

def finalize_behavior_visibility(
    a_zones,
    s_zones,
    e_zones,
    stopalls,
    direction,
    invalid_s_identities,
    stop_event_finder,
    source_event_finder,
    candles,
    *,
    all_a_zones=None,
):
    """Resolve the final A/S/E lineage closure after StopAll reconciliation."""
    stopall_source_indices = {int(item.source_index) for item in stopalls}
    final_e_zones = [
        item for item in e_zones
        if int(getattr(item, "source_index")) not in stopall_source_indices
    ]
    e_source_indices = {
        int(getattr(item, "source_index")) for item in final_e_zones
    }
    final_s_zones = visible_s_zones_after_module_resets(
        s_zones,
        [*final_e_zones, *stopalls],
        direction,
        stop_event_finder,
        source_event_finder=source_event_finder,
        candles=candles,
    )

    # Presentation is a lineage closure over accepted calculations. If a final
    # E references an S parent, retain that historical S even if it no longer
    # owns downstream lifecycle calculation.
    referenced_s_sources = {
        getattr(item, "parent_source_time")
        for item in final_e_zones
        if str(getattr(item, "parent_type", "")).upper() == "S"
    }
    final_s_identities = {module_identity(item) for item in final_s_zones}
    final_s_zones.extend(
        item for item in s_zones
        if getattr(item, "source_time") in referenced_s_sources
        and module_identity(item) not in final_s_identities
    )
    final_s_zones.sort(
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        )
    )

    final_a_zones = visible_a_zones_after_module_boundaries(
        a_zones,
        final_s_zones,
        [*final_e_zones, *stopalls],
        direction,
        stop_event_finder,
    )
    referenced_a_sources = {getattr(item, "a_source_time") for item in final_s_zones}
    lineage_a_zones = a_zones if all_a_zones is None else all_a_zones
    final_a_identities = {
        (getattr(item, "source_time"), int(getattr(item, "source_index")))
        for item in final_a_zones
    }
    final_a_zones.extend(
        item for item in lineage_a_zones
        if getattr(item, "source_time") in referenced_a_sources
        and (
            getattr(item, "source_time"), int(getattr(item, "source_index"))
        ) not in final_a_identities
    )
    final_a_zones.sort(
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        )
    )

    occupied = e_source_indices | stopall_source_indices
    final_a_zones = [
        item for item in final_a_zones
        if int(getattr(item, "source_index")) not in occupied
    ]
    final_s_zones = [
        item for item in final_s_zones
        if int(getattr(item, "source_index")) not in occupied
        and (
            getattr(item, "source_time"),
            int(getattr(item, "source_index")),
        ) not in invalid_s_identities
    ]
    return final_e_zones, final_s_zones, final_a_zones


def visible_a_zones(a_zones: Sequence[object], s_zones: Sequence[object]) -> list[object]:
    """Return A objects whose source candle is not occupied by a final S."""
    occupied = {int(getattr(item, "source_index")) for item in s_zones}
    return [
        item for item in a_zones
        if int(getattr(item, "source_index")) not in occupied
    ]
```


### Production input, S handoff and A cause reconciliation

[`engine/bridge/trading_pipeline.py:2214-2437`](../../../bridge/trading_pipeline.py#L2214)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2214-2437 -->
```python
def calculate_full_direction_state(
    direction: str,
    engines: EngineBundle,
    market: MarketContext,
    full_results: dict[str, object],
    geometry_detectors: dict[str, object],
    initial_order_geometry: dict[str, object],
    timings: dict[str, float],
    order_b_legs: Sequence[object] = (),
    shared_stages: FullDirectionState | None = None,
    live=None,
    feedback_index: int = 0,
) -> FullDirectionState:
    """Run Blue→A→S→E calculation and lifecycle reconciliation for one direction."""
    blue_engine = engines.blue_line
    a_engine = engines.a_zone
    s_engine = engines.s_zone
    e_engine = engines.e_zone
    lifecycle_engine = engines.lifecycle
    assert e_engine is not None
    candles = market.candles
    chronology = market.chronology
    opposite = engines.reaction.opposite_direction(direction)

    if shared_stages is None:
        blue_lines = timed(
            timings,
            f"Blue Line • {direction.title()}",
            lambda: live.blue_lines(direction, full_results[direction]) if live is not None else blue_engine.detect_blue_lines(
                direction,
                full_results[direction].reactions,
                chronology,
                full_results[direction].resets,
            ),
        )
        a_zones = timed(
            timings,
            f"A • {direction.title()}",
            lambda: live.a_zones(direction, full_results[direction].reactions, blue_lines) if live is not None else a_engine.detect_a_zones(
                direction,
                full_results[direction].reactions,
                blue_lines,
                chronology,
            ),
        )
        s_detector = s_engine.SZoneDetector(
            direction,
            full_results[direction].reactions,
            full_results[opposite].reactions,
            blue_lines,
            a_zones,
            chronology,
            0,
            len(candles) - 1,
            full_results[opposite].resets,
            initial_order_geometry=initial_order_geometry[direction],
        )
        s_zones = timed(
            timings, f"S • {direction.title()}",
            s_detector.detect if live is None else lambda: live.s_zones(direction, s_detector),
        )
        initial_s_zones = list(s_zones)
    else:
        # Reaction, Blue, A and the initial S pass do not depend on Order_B.
        blue_lines = shared_stages.blue_lines
        a_zones = shared_stages.a_zones
        s_detector = shared_stages.s_detector
        s_zones = list(shared_stages.initial_s_zones)
        initial_s_zones = shared_stages.initial_s_zones
    s_candidates = list(s_zones)
    live_e = live.e_continuation if live is not None else None
    order_geometry = live.order_geometry if live is not None else None

    # A detection is provisional. Only A that survives S ownership may create
    # a parent-stop Order_A used by downstream E/Order state. Later lifecycle
    # invalidation applies the same accepted-cause filter again.
    eligible_a_zones = s_detector.eligible_a_zones
    s_accepted_a_sources = {getattr(item, "source_time") for item in eligible_a_zones}
    s_accepted_order_audit = accepted_audit_entries(
        s_detector.order_audit, s_accepted_a_sources
    )

    e_detector = create_e_detector(
        direction,
        e_engine,
        full_results,
        s_zones,
        chronology,
        geometry_detectors,
        s_accepted_order_audit,
        lifecycle_engine,
        order_b_legs=order_b_legs,
        live_continuation=live_e,
        order_geometry=order_geometry,
        live_scope=(feedback_index, "initial"),
    )
    e_zones = timed(
        timings, f"E • {direction.title()} • initial", e_detector.detect
    )
    valid_s_zones = lifecycle_engine.s_zones_for_module_engines(
        s_zones, e_zones, direction
    )
    if len(valid_s_zones) != len(s_zones):
        try:
            valid_s_membership = set(valid_s_zones)
            blocked_s_sources = {
                getattr(item, "source_time") for item in s_zones if item not in valid_s_membership
            }
        except TypeError:
            blocked_s_sources = {
                getattr(item, "source_time") for item in s_zones if item not in valid_s_zones
            }
        e_detector = create_e_detector(
            direction,
            e_engine,
            full_results,
            valid_s_zones,
            chronology,
            geometry_detectors,
            s_accepted_order_audit,
            lifecycle_engine,
            blocked_order_first_times=blocked_s_sources,
            order_b_legs=order_b_legs,
            live_continuation=live_e,
            order_geometry=order_geometry,
            live_scope=(feedback_index, "s-reconciliation"),
        )
        e_zones = timed(
            timings,
            f"E • {direction.title()} • S reconciliation",
            e_detector.detect,
        )
        s_zones = valid_s_zones

    candidate_a = lifecycle_engine.visible_a_zones(
        eligible_a_zones, s_zones
    )
    candidate_a = lifecycle_engine.visible_a_zones_after_s_stops(
        candidate_a, s_zones, candles
    )
    stage_invalid_a_identities: set[tuple[datetime, int]] = set()
    # Cycle validation must see every S-eligible A, even when a provisional
    # S candidate temporarily hides that A from presentation.  Otherwise a
    # later S reconciliation can remove the provisional S and accidentally
    # resurrect an A that should have been rejected by the stopped S/E owner.
    lifecycle_a_candidates = list(eligible_a_zones)
    _calculation_a, invalid_a = lifecycle_engine.split_a_zones_by_dominant_stops(
        lifecycle_a_candidates,
        s_candidates,
        e_zones,
        [],
        candles,
        direction,
        lambda item: e_detector.parent_stop(
            "S" if hasattr(item, "a_source_time") else "E", item
        ),
        trend_reactions=s_detector.trend_reactions,
        confirmation_finder=s_detector.reaction_confirmation_time,
        a_stop_event_finder=lambda item: s_detector.first_a_stop(
            Decimal(str(getattr(item, "price"))),
            s_detector.reaction_confirmation_time(
                s_detector.trend_reactions[int(getattr(item, "reaction_number")) - 1],
                direction,
            ),
        ),
        stage_invalid_a_identities=stage_invalid_a_identities,
    )
    invalid_a_identities = {
        (getattr(item, "source_time"), int(getattr(item, "source_index")))
        for item in invalid_a
    }
    invalid_a_source_times = {source_time for source_time, _ in invalid_a_identities}
    invalid_s = [
        item for item in s_candidates
        if getattr(item, "a_source_time") in invalid_a_source_times
    ]
    invalid_s_identities = {
        (getattr(item, "source_time"), int(getattr(item, "source_index")))
        for item in invalid_s
    }
    stage_invalid_a_source_times = {
        source_time for source_time, _ in stage_invalid_a_identities
    }
    stage_invalid_s_identities = {
        (getattr(item, "source_time"), int(getattr(item, "source_index")))
        for item in s_candidates
        if getattr(item, "a_source_time") in stage_invalid_a_source_times
    }
    # Only S descendants of an A rejected specifically by S-stage ownership
    # are removed from later-stage calculation.  Other suppressed S evidence
    # keeps its established continuation semantics unchanged.
    s_zones = [
        item for item in s_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in stage_invalid_s_identities
    ]

    accepted_a_sources = {
        getattr(item, "source_time")
        for item in eligible_a_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in invalid_a_identities
    }
    pending_s_a_sources = {getattr(item, "a_source_time") for item in s_candidates}
    e_parent_exceptions: set[tuple[datetime, datetime]] = set()
    accepted_orders, blocked_order_first_times = lifecycle_engine.resolve_order_context(
        s_detector.order_audit,
        accepted_a_sources,
        set(getattr(e_detector, "blocked_order_first_times", set())),
        invalid_a,
        pending_s_a_sources,
        full_results[opposite].reactions,
        candles,
        direction,
        lambda item: s_detector.first_a_stop(
            Decimal(str(getattr(item, "price"))),
            getattr(item, "source_time"),
        ),
        accepted_e_stop_events={
            stopped[1]
            for e_zone in e_zones
            if (stopped := e_detector.parent_stop("E", e_zone)) is not None
        },
        opposite_confirmation_finder=lambda reaction: chronology.reaction_confirmation(
```


### Current Bridge range and visible A selection

[`engine/bridge/trading_pipeline.py:2840-3254`](../../../bridge/trading_pipeline.py#L2840)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2840-3254 -->
```python
def calculate_direction_range_state(
    direction: str,
    args,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    timings: dict[str, float],
) -> DirectionRangeState:
    """Collect detector output for one requested direction before visibility rules."""
    result = state.results[direction]
    opposite = engines.reaction.opposite_direction(direction)
    start_index = market.start_index
    end_index = market.end_index

    requires_blue_lines = (
        args.blue_lines == "enabled"
        or args.a_zones == "enabled"
        or args.s_zones == "enabled"
    )
    if state.reusable_full_context and requires_blue_lines:
        blue_lines = [
            item
            for item in state.full_lines_by_direction[direction]
            if start_index <= int(getattr(item, "source_index")) <= end_index
        ]
    elif requires_blue_lines:
        blue_lines = timed(
            timings,
            f"Blue Line - {direction.title()}",
            lambda: engines.blue_line.detect_blue_lines(
                direction,
                result.reactions,
                market.chronology,
                result.resets,
            ),
        )
    else:
        blue_lines = []

    requires_a_zones = args.a_zones == "enabled" or args.s_zones == "enabled"
    if state.reusable_full_context and requires_a_zones:
        a_zones = [
            item
            for item in state.full_a_by_direction[direction]
            if start_index <= int(getattr(item, "source_index")) <= end_index
        ]
    elif requires_a_zones:
        a_zones = timed(
            timings,
            f"A - {direction.title()}",
            lambda: engines.a_zone.detect_a_zones(
                direction,
                result.reactions,
                blue_lines,
                market.chronology,
            ),
        )
    else:
        a_zones = []

    s_candidates: list[object] = []
    accepted_s_zones: list[object] = []
    if args.s_zones == "enabled":
        if state.reusable_full_context:
            s_candidates = state.full_s_candidates_by_direction[direction]
            accepted_s_zones = state.full_s_by_direction[direction]
            a_zones = state.full_s_detectors[direction].eligible_a_zones
        else:
            s_detector = engines.s_zone.SZoneDetector(
                direction,
                result.reactions,
                state.results[opposite].reactions,
                blue_lines,
                a_zones,
                market.chronology,
                0,
                len(market.candles) - 1,
                state.results[opposite].resets,
                initial_order_geometry=state.initial_order_geometry[direction],
            )
            s_candidates = timed(
                timings, f"S - {direction.title()}", s_detector.detect
            )
            state.full_s_detectors[direction] = s_detector
            accepted_s_zones = s_candidates
            a_zones = s_detector.eligible_a_zones

    return DirectionRangeState(
        blue_lines=blue_lines,
        a_zones=a_zones,
        s_candidates=s_candidates,
        accepted_s_zones=accepted_s_zones,
        e_zones=list(state.full_e_zones.get(direction, [])),
        invalid_a_identities=state.invalid_a_identities_by_direction.get(
            direction, set()
        ),
        invalid_s_identities=state.invalid_s_identities_by_direction.get(
            direction, set()
        ),
    )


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


### Native and optional A clocks, range proof and current Order

[`engine/bridge/trading_pipeline.py:464-488`](../../../bridge/trading_pipeline.py#L464)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:464-488 -->
```python
def serialize_a_zones(items):
    return [{
        "direction": item.direction,
        "blue1Ordinal": item.blue_1_ordinal,
        "blue2Ordinal": item.blue_2_ordinal,
        "blue1SourceTime": epoch(item.blue_1_source_time),
        "blue2SourceTime": epoch(item.blue_2_source_time),
        "blue1StopTime": epoch(item.blue_1_stop_time),
        "blue2StopTime": epoch(item.blue_2_stop_time),
        "blue1StopLevel": str(item.blue_1_stop_level),
        "blue2StopLevel": str(item.blue_2_stop_level),
        "continuationLevel": str(item.continuation_level),
        "continuationSourceIndex": item.continuation_source_index,
        "continuationSourceTime": epoch(item.continuation_source_time),
        "triggerIndex": item.trigger_index,
        "triggerTime": epoch(item.trigger_time),
        "triggerEventTime": epoch(item.trigger_event_time),
        "reactionNumber": item.reaction_number,
        "reactionFirstTime": epoch(item.reaction_first_time),
        "reactionBreakTime": epoch(item.reaction_break_time),
        "sourceIndex": item.source_index,
        "sourceTime": epoch(item.source_time),
        "price": str(item.price),
        "calculationValid": True,
    } for item in items]
```

[`engine/bridge/trading_pipeline.py:705-786`](../../../bridge/trading_pipeline.py#L705)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:705-786 -->
```python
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


def _bridge_stop_view(
    market: MarketContext,
    direction: str,
    price: object | None,
    stop_time: datetime | None,
    stop_event_time: datetime | None,
) -> dict[str, object]:
    """Format a known behavior/order stop while respecting the view horizon."""
    if stop_time is None or not _bridge_in_horizon(market, stop_time):
        return {"time": None, "eventTime": None}
    return {
        "time": bridge_datetime(stop_time),
        "eventTime": bridge_datetime(
            _bridge_proven_strict_event(
                market, direction, price, stop_event_time
            )
        ),
    }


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

[`engine/bridge/trading_pipeline.py:876-929`](../../../bridge/trading_pipeline.py#L876)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:876-929 -->
```python
    def current_order(
        self,
        behavior: object,
        parent_type: str,
        parent_family: str | None,
        strict_stop_event: datetime | None,
    ) -> dict[str, object] | None:
        """Resolve a creator Order from an exact final stop-linked cause.

        This intentionally declines to infer ownership from a behavior's
        formation Order, timestamps, row order, unrelated provenance, or a
        provisional Order.  A conflict or a missing exact cause returns null.
        """
        if strict_stop_event is None:
            return None
        source_time = getattr(behavior, "source_time", None)
        if source_time is None:
            return None
        matching: dict[tuple[int, int], object] = {}
        for identity, prepared in self.audit_by_identity.items():
            for cause in prepared["causes"]:
                kind = cause.get("kind")
                if kind == "parent-stop":
                    if (
                        cause.get("parentType") != parent_type
                        or cause.get("parentSourceTime") != source_time
                        or cause.get("eventTime") != strict_stop_event
                    ):
                        continue
                    recorded_family = cause.get("parentFamily")
                    if parent_family is None:
                        if recorded_family not in (None, ""):
                            continue
                    elif recorded_family != parent_family:
                        continue
                elif kind == "reset-leg":
                    post_type = cause.get("postBehaviorType")
                    matches_type = (
                        post_type == parent_type
                        or post_type == "E" and parent_type.startswith("E")
                        or post_type == "StopAll" and parent_type.startswith("StopAll")
                    )
                    if (
                        not matches_type
                        or cause.get("postBehaviorSourceTime") != source_time
                        or cause.get("postBehaviorStopTime") != strict_stop_event
                    ):
                        continue
                else:
                    continue
                matching[identity] = prepared
        if len(matching) != 1:
            return None
        return self.physical_order(next(iter(matching.values())))
```

[`engine/bridge/trading_pipeline.py:1012-1030`](../../../bridge/trading_pipeline.py#L1012)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1012-1030 -->
```python
def _bridge_a_stop(
    projection: BridgeProjection,
    s_detector: object | None,
    item: object,
) -> tuple[datetime | None, datetime | None]:
    """Read the already-authoritative S-stage first A stop."""
    if s_detector is None:
        return None, None
    try:
        found = s_detector.first_a_stop(
            as_decimal(getattr(item, "price")),
            s_detector._a_confirmation_time(item),
        )
    except (AttributeError, IndexError, TypeError, ValueError):
        return None, None
    if found is None:
        return None, None
    _index, main_time, event_time = found
    return main_time, event_time
```

[`engine/bridge/trading_pipeline.py:1173-1272`](../../../bridge/trading_pipeline.py#L1173)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1173-1272 -->
```python
def _bridge_full_lines_by_ordinal(lines: list[object]) -> dict[int, object]:
    ordered = sorted(
        lines,
        key=lambda item: (
            int(getattr(item, "reaction_number")),
            getattr(item, "source_time"),
            str(getattr(item, "kind")),
        ),
    )
    return {ordinal: line for ordinal, line in enumerate(ordered, start=1)}


def _bridge_project_a(
    projection: BridgeProjection,
    direction: str,
    item: object,
    lines_by_ordinal: dict[int, object],
    reactions: list[object],
    s_detector: object | None,
) -> dict[str, object]:
    first_line = lines_by_ordinal.get(int(getattr(item, "blue_1_ordinal")))
    second_line = lines_by_ordinal.get(int(getattr(item, "blue_2_ordinal")))
    first_formation, _first_formation_event = (
        _bridge_blue_formation(projection, direction, first_line, reactions)
        if first_line is not None
        else (None, None)
    )
    second_formation, _second_formation_event = (
        _bridge_blue_formation(projection, direction, second_line, reactions)
        if second_line is not None
        else (None, None)
    )
    stop_time, stop_event_time = _bridge_a_stop(projection, s_detector, item)
    strict_stop_event = _bridge_proven_strict_event(
        projection.market, direction, getattr(item, "price"), stop_event_time
    )
    reaction_number = int(getattr(item, "reaction_number"))
    reaction = (
        reactions[reaction_number - 1]
        if 1 <= reaction_number <= len(reactions)
        else None
    )
    route = getattr(item, "formation_route", None)
    return {
        "type": "A",
        "direction": bridge_direction(direction),
        "formation": {"ordinary": "Type-1", "double-stop": "Type-2"}.get(route),
        "formedAt": {
            "time": bridge_datetime(getattr(item, "source_time")),
            "price": str(getattr(item, "price")),
        },
        "blueLines": {
            "first": {
                "formedAt": {"time": bridge_datetime(first_formation)},
                "stoppedAt": _bridge_stop_view(
                    projection.market,
                    direction,
                    getattr(item, "blue_1_stop_level"),
                    getattr(item, "blue_1_stop_time"),
                    getattr(item, "blue_1_stop_event_time", None),
                ),
                "stopLevel": str(getattr(item, "blue_1_stop_level")),
            },
            "second": {
                "formedAt": {"time": bridge_datetime(second_formation)},
                "stoppedAt": _bridge_stop_view(
                    projection.market,
                    direction,
                    getattr(item, "blue_2_stop_level"),
                    getattr(item, "blue_2_stop_time"),
                    getattr(item, "blue_2_stop_event_time", None),
                ),
                "stopLevel": str(getattr(item, "blue_2_stop_level")),
            },
        },
        "reaction": {
            "startedAt": {
                "time": bridge_datetime(getattr(item, "reaction_first_time")),
            },
            "confirmedAt": {
                "time": bridge_datetime(getattr(item, "reaction_break_time")),
                "eventTime": bridge_datetime(
                    _bridge_reaction_confirmation(
                        projection.market,
                        direction,
                        reaction,
                        use_intrabar_start=False,
                    )
                    if reaction is not None else None
                ),
            },
        },
        "parent": None,
        "currentOrder": projection.current_order(
            item, "A", None, strict_stop_event
        ),
        "stop": _bridge_behavior_stop(
            projection, direction, getattr(item, "price"), stop_time, stop_event_time
        ),
    }
```


### Current live calculation and regime boundary

[`engine/bridge/trading_pipeline.py:3534-3633`](../../../bridge/trading_pipeline.py#L3534)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3534-3633 -->
```python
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
```

[`engine/bridge/trading_pipeline.py:3778-3807`](../../../bridge/trading_pipeline.py#L3778)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3778-3807 -->
```python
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

## Verification evidence

| Check | Result |
| --- | --- |
| Focused A, chronology, Blue, S, audit and regime tests | PASS, 74 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both local References |
| Four-row Bridge option probe in both directions | PASS with S enabled. Existing KeyError reproduced with S disabled. |
| Full historical RAW parity against an independent-language implementation | NOT RUN |
