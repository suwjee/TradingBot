---
title: Specialized Bullish and Bearish Blue Line rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - scale-blue
  - reset-blue
  - bullish
  - bearish
  - blue-line-consumer-contracts
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T16:59:55+03:30
last_modified_at: 2026-11-30T17:00:50+03:30
---

# Specialized Bullish and Bearish Blue Line rules

This source-first extraction covers Scale Blue and Reset Blue in the current TradingBot Engine. The [foundations companion](blue-foundations.md) defines the data, direction, chronology and price fields used below. The live [Blue detector](../../../pipeline/blue_line_detector.py) governs the observed behavior. Existing references and the Vault were used for comparison. This document records the current rules for the independent indicator and Engine language project.

## 1. Entry point and authoritative input

`detect_blue_lines(direction, reactions, chronology, resets)` validates the direction and starts an empty ledger and a fresh checkpoint. The supplied native Reaction list defines ordinals and scan order. The Reset list is indexed by `from_first_idx`. The ledger may contain internal or calculation-invalid rows needed by earlier consumers. The source, formation, and drawing clocks can all differ.

The Bridge loads the configured Blue module. It normally resolves to `engine/pipeline/blue_line_detector.py`. Full context is available when the E engine is loaded and S is enabled. The full-direction calculation calls Blue before A and S on authoritative same-direction Reactions and Resets, and can reuse those shared stages during Order_B feedback. The range path still requires Blue if Blue, A or S is enabled. Disabling public Blue output can therefore leave Blue calculation required by A or S. [Loader](../../../bridge/trading_pipeline.py#L1977) · [Full stage](../../../bridge/trading_pipeline.py#L2214) · [Range stage](../../../bridge/trading_pipeline.py#L2840)

## 2. Fibonacci reference and directional constants

Let `fixed` denote the current Reaction confirmation edge, `ref` the reference defined below, and `F` the resulting scale threshold.

| Operation | Bullish | Bearish |
| --- | --- | --- |
| Confirmation edge | BoxTop | BoxBottom |
| Mode A reference | Anchor price when present, otherwise the leg-opening boundary value | Same field precedence, interpreted as the bearish ceiling |
| Normal reference | Immediately previous Reaction's BoxBottom | Immediately previous Reaction's BoxTop |
| Fibonacci threshold | `F = BoxTop - 0.618 * (BoxTop - ref)` | `F = BoxBottom + 0.618 * (ref - BoxBottom)` |
| Strike comparison | Strictly lower Low | Strictly higher High |
| Main candle confirmation color | GREEN | RED |
| Lower fallback confirmation | `lower.high > BoxTop` | `lower.low < BoxBottom` |

Mode A clears the previous strike count before Scale eligibility is evaluated. It still computes the full strike list and becomes the count baseline for the next Normal Reaction. A Mode A candidate without both possible boundary fields raises `ValueError`. A Normal Reaction with no preceding Reaction also raises `ValueError`. The current source treats mode `A` explicitly and uses the Normal branch for the other supplied modes. Keep the evaluated formula in Decimal with the existing operation order. [Fibonacci formula](../../../pipeline/blue_line_detector.py#L78) · [Reference selection](../../../pipeline/blue_line_detector.py#L354)

## 3. Exactly how a Scale strike is counted

### 3.1 Build the main scan and the eligible Break price

1. Collect the main candles at indexes from First through Break inclusive. Every index must exist in the main index map.
2. Resolve the owning Reaction confirmation using the standard `MarketChronology.reaction_confirmation` call with its default intrabar-start behavior.
3. Take the available lower rows from Break open through the configured exclusive end. Keep only rows whose timestamp is at or before the returned confirmation time.
4. At the Break position use the minimum eligible lower Low for Bullish or maximum eligible lower High for Bearish. A later main-candle extreme cannot be used as the strike price. If the lower prefix is empty, skip that main position in the color-confirmation loop.
5. Use the full main Low or High at all earlier Main positions. On the Break position the available lower-price prefix and the **main** candle's recorded color play distinct roles.

### 3.2 Main confirmation loop

Keep `confirmed_strikes` and at most one pending strike. For each eligible main position:

1. The comparison threshold is the most recent **confirmed** strike extreme or `F` when none is confirmed.
2. A Bullish Low must go strictly below that threshold, and a Bearish High strictly above. Replace an existing pending candidate only when the new extreme strictly improves it. Equality preserves the previous candidate.
3. Make a new pending record with the main index and main time. Its numeric extreme is the main price except for an eligible Break-prefix extreme.
4. After the pending update, a GREEN main candle in Bullish or RED main candle in Bearish confirms the pending strike and clears it. The candle can both establish and confirm the candidate in this iteration. The strike retains the source that owned the pending extreme.
5. Continue using the newly confirmed extreme for subsequent comparisons. The number of confirmed strikes can differ from the number of candles that touched the Fibonacci level.

### 3.3 Resolve a pending strike that remains open at Break

The fallback runs only when the main loop finishes with a pending strike. It scans available lower rows from the pending source **main time** to Break's exclusive end, stopping after the owning confirmation time. Its threshold is the last confirmed strike or `F`.

- For every eligible lower row, record its semantic extreme if it strictly penetrates the threshold.
- In the same iteration check the strict Reaction confirmation predicate from §2. The decisive lower row can contribute the strike extreme before it confirms the Reaction.
- At the first encountered qualifying break with eligible evidence already collected, select the lowest eligible Low for Bullish or highest eligible High for Bearish. Earliest lower evidence owns an equal extreme.
- Map that lower timestamp to the owning main index. Retain the selected lower extreme with that main index/time. Missing main ownership raises `ValueError`. With no completed proof, leave the pending strike out of the count.

The fallback works on chronological price evidence. It does not require the desired main color. Both passes are capped by the returned confirmation clock. An unavailable exact event can leave the standard chronology fallback at the Break main open. The fallback still checks the strict lower confirmation predicate rather than assuming confirmation from that timestamp alone.

[Lower fallback](../../../pipeline/blue_line_detector.py#L87) · [Strike loop](../../../pipeline/blue_line_detector.py#L145)

## 4. Scale emission, spacing and line geometry

### 4.1 State order

The loop tracks the preceding Reaction, its strike count, whether any line is already in the calculation ledger, and `healthy_reactions_since_blue`. The name of the last field reflects its role as a spacing counter. The executable update does not apply a separate health, public or internal filter to the current Reaction.

Per Reaction, the order is:

1. Determine the reference and count strikes. Set Scale eligibility only when the previous count exists and the current count is strictly greater.
2. Emit Scale if eligible and either the ledger is empty or the spacing counter is at least one. Record inherited owner-internal status. Clear spacing after emission.
3. If the ledger has a line and the current iteration emitted no Scale, increment the spacing counter **before** evaluating this Reaction's linked Resets.
4. Visit the linked Reset list in supplied order. Each Reset needs an empty ledger or a spacing count of at least one. A Reset append clears spacing even if the appended line is calculation-invalid or internal.
5. Save the current Reaction and strike count and optionally append a checkpoint.

This order lets a Reaction with no Scale emission itself supply the spacing credit used by one of its linked Resets. A Scale on that Reaction ordinarily blocks its linked Reset in the same iteration. A Reset that is published to the calculation ledger can block later same-owner Reset rows after the counter is cleared. Eligibility is based on the full calculation ledger, so public visibility is not an alternate spacing criterion. [Emission and spacing](../../../pipeline/blue_line_detector.py#L333)

### 4.2 Geometry of an emitted Scale Blue

| Field | Bullish | Bearish |
| --- | --- | --- |
| Decisive strike | Last confirmed strike in the computed list | Same |
| Semantic source extreme | The selected strike Low, which can come from RAW | The selected strike High, which can come from RAW |
| Drawing price | `Low + (High - Low) / 3` | `High - (High - Low) / 3` |
| Drawing source range | Complete source main High and Low | Complete source main High and Low |
| Endpoints | Source main time minus and plus the analysis timeframe | Same |

The line stores both count values and the exact Fibonacci level. Its `broken_level` is null. Using the complete main range to draw is intentional even when the semantic Break strike was capped at the confirmation prefix. [Scale construction](../../../pipeline/blue_line_detector.py#L233)

## 5. Reset Blue and double-stop validity

A Reset Blue is associated with the Reaction ordinal of the Reset owner. Its source is the Reset main candle. Copy the Reaction Reset's `broken_level`. Use the source candle's Low in Bullish and High in Bearish as the new Blue's `source_extreme`. Both strike counts and the Fibonacci value are null.

| Geometry | Bullish | Bearish |
| --- | --- | --- |
| Drawing price | `Low + (High - Low) / 5` | `High - (High - Low) / 5` |
| New semantic extreme | Reset main Low | Reset main High |
| Own stop predicate | Later eligible Low strictly below that source extreme | Later eligible High strictly above that source extreme |
| Drawing endpoints | Source main time minus and plus timeframe | Same |

To determine calculation validity, take the **last appended** Blue in the calculation ledger if it exists. The detector does not first select a previous public or valid line. Search the main candles from the prior Blue's source index plus one through the Reset main index inclusive. The first strict direction-specific crossing of the prior Blue's source extreme must occur at the Reset main index. Also check that the Reset candle extends strictly farther than the prior source extreme in the adverse direction. When both tests hold, append the new Reset Blue with `calculation_valid=False`. The scan is a main-candle validity check, with its own start index, and the line still participates in emission spacing. Equality cannot pass the predicate. The new line remains part of the A calculation evidence and does not enter native public Blue output. [Reset builder](../../../pipeline/blue_line_detector.py#L271) · [First main stop](../../../pipeline/blue_line_detector.py#L62)

Synthetic examples for a prior Bullish Blue with source extreme 100:

| Earliest strictly sub-100 main Low after its source | Reset main Low | Result |
| --- | --- | --- |
| The Reset main candle | 99 | New Reset Blue is calculation-invalid. |
| A main candle before the Reset | 99 | This same-candle validity exclusion does not apply. |
| No strict lower Low in the scan | 100 | Equality does not activate the exclusion. |

In Bearish the first strictly above-level High supplies the mirrored test.

## 6. Internal classification and visibility

The constructor copies initial `behavior_internal` from the supplied Reaction. The final visibility stage then calls `mark_internal_blue_lines` over the relevant direction's Blue list and the full available Reaction metadata.

1. Resolve the owning Reaction through its 1-based ordinal. Its internal flag alone suffices. Missing or out-of-range ownership does not satisfy this branch.
2. Alternatively, require a Reaction for which `FirstTime < Blue.source_time <= ConfirmedAt`.
3. That **same** Reaction must strictly contain both prices. Require `BoxBottom < source_extreme < BoxTop` and `BoxBottom < line_price < BoxTop` using its public Box. Touching either edge or only drawing inside is insufficient.
4. The search can use the chronological containment index for native naive datetimes or traverse the supplied sequence directly. The inputs are available Reaction metadata from both directions. There is no separate direction or active-stop test inside this point-containment loop.
5. The late pass sets `behavior_internal=True` on a matching line. It does not clear a flag on an existing object when a later call finds no match. The final public predicate retains only valid and noninternal Blue lines.

The Bridge computes A and applicable S state from the calculation Blue input before this late public filter. Consequently the early owner-internal flag and the late geometric visibility check operate at different program points. [Blue visibility functions](../../../pipeline/blue_line_detector.py#L517) · [Visibility call site](../../../bridge/trading_pipeline.py#L3055)

## 7. Consumer formation and stop clocks

### 7.1 A ledger

A sorts its calculation Blue rows by `(reaction_number, source_time, kind)` and assigns its own 1-based line ordinal before filtering ordinary ledger state. It requires an in-range owning Reaction ordinal for both kinds.

| Blue kind | Formation in A | Start of own stop search |
| --- | --- | --- |
| Scale | The main owner is the linked Reaction Break. Use its confirmation clock with `use_intrabar_start=False`, so the lookup starts at the Break open. | The resolved confirmation event time, inclusive at the lower search boundary. |
| Reset | The main owner is its source. Scan `[sourceTime, sourceTime + timeframe)` for the first strict directional crossing of the old `broken_level`. Fall back to the source main time. | The end of the source interval. This avoids counting the formation candle in the own-stop scan. |

The own-stop level is the Blue `source_extreme`. A's strict first-crossing query carries the owning main index, time, exact event where available and the observed extremum. When the requested window has lower observations, it uses that sequence and does not replace an unsuccessful lower scan with a coarse crossing. When the lower slice is empty, the existing main-window fallback can apply.

The ordinary Blue state ledger skips calculation-invalid rows while retaining the ordinal assigned in the full sorted list. The special double-stop branch can inspect invalid evidence and pair it with its previous valid Blue. It verifies a crossing of the previous source extreme inside the invalid line's source interval with the same main owner, then seeks a qualifying same-direction Reaction and applies A's ordinary precedence rules. These are consumer decisions distinct from constructing a Reset Blue.

A can calculate inherited stop geometry between suitable Blue pairs. An earlier Scale Blue can enter that route only once it has actually strict-stopped before the later formation and the applicable internal restrictions pass. The Reset Blue route has its own pre-stop structural alternative. The inherited level does not rewrite the original Blue line's drawing price or native source extreme.

[A ordering and state](../../../pipeline/a_zone_detector.py#L68) · [A formation and special route](../../../pipeline/a_zone_detector.py#L216) · [Inherited geometry](../../../pipeline/a_zone_detector.py#L533)

### 7.2 S gates

S can take an explicit formation time if the supplied record has one. Native Blue records do not define that field. S otherwise resolves Scale formation through the valid linked Reaction confirmation or falls back to the source main time. For Reset, S finds the first strict directional crossing of the old broken level within its source interval or falls back to source time.

For aligned Reset qualification, S records the first calculation-valid Reset Blue per owning Reaction ordinal. It can qualify a candidate cross when the formation event is at or before that cross. For the Type-4 Blue gate, S indexes calculation-valid and noninternal Blue formation times and checks for one in the interval from the candidate source main time through the crossing event, including both boundaries. These gates consume Blue evidence and are part of the S algorithm. [S input indexes](../../../pipeline/s_zone_detector.py#L118) · [Type-4 window](../../../pipeline/s_zone_detector.py#L453) · [S formation clock](../../../pipeline/s_zone_detector.py#L807)

## 8. Native payload, optional Bridge and chart presentation

| Interface | Observable contract |
| --- | --- |
| Native `blueLines` | `direction`, `kind`, `reactionNumber`, nullable `previousStrikeCount`, `strikeCount`, `fibonacciLevel`, then `sourceIndex`, `sourceTime`, `sourceExtreme`, nullable `brokenLevel`, `linePrice`, `startTime`, `endTime`. The price fields serialize as Decimal strings. Times are epoch seconds. |
| Selection | The finalized validity/internal gate and the enabled public flag apply. Source index is selected inclusively within the visible main bounds. The full-context path can select the range earlier, without rebuilding the raw calculation ledger. |
| Optional Bridge `blueLines` | Uses the same ordered selection. Reports `type: Blue Line`, title-cased direction, kind mapping `Scale` or `Reset`, `formedAt`, and `line.price`/ `line.sourceExtreme`. |
| Optional Scale formation | `formedAt.time` is the linked Break main time. `eventTime` is the validated lower strict event from the Break-open clock, with the Bridge horizon and proof conditions. |
| Optional Reset formation | `formedAt.time` is the Blue source main time and `eventTime` is null. The old broken level is included. |
| Optional standalone stop | `stop.price` is the semantic source extreme. `stop.time` and `stop.eventTime` are null. The projector does not reconstruct A's standalone Blue state. |
| Nested Blue references in A | Resolve A's Blue ordinals from the sorted full direction ledger when available. The current fallback uses visibility rows. Exact stop evidence on A comes from A's recorded fields. |
| Chart | Draws at `linePrice` between `startTime` and `endTime`. Per-object appearance, placement and hiding are presentation state. |
| Alerts | For Reset, prefer a matched native Reset by source index, time and broken level, using its exact second time or main time. Otherwise use the optional Blue formation evidence with the existing Reset source-time fallback. Scale relies on optional formation event time or main formation time for event admission. |

The specialized source appendix contains the Engine-side serializers and calculations. Follow the direct UI links for the presentation consumers. [Native serialization](../../../bridge/trading_pipeline.py#L444) · [Optional formation](../../../bridge/trading_pipeline.py#L1048) · [Optional payload](../../../bridge/trading_pipeline.py#L1137) · [Renderer](../../../../apps/chart/src/chart/indicator-renderer.js#L202) · [Alerts](../../../../apps/chart/src/features/alerts/rules.js#L66)

## 9. Continuation and independent regimes

`LiveBlueLineContinuation` is a native Engine capability. Its constructor calculates the initial ledger and creates a checkpoint per processed Reaction, plus the initial checkpoint. Each checkpoint retains a copied previous Reaction, previous count, spacing value and line count.

An update begins at the caller's earliest changed Reaction position. If the earliest dirty main index is given, it can lower that position further when a prior Reaction Break is at or after the dirty index or a Reset at or after the dirty index belongs to a prior Reaction. It slices the checkpoints and ledger to the chosen prefix, then reruns the same tail algorithm. It can truncate a deleted suffix. A nonexisting checkpoint or invalid position raises `ValueError`. Returned ledger lists are shallow copies, preserving line objects.

The current Chart live worker calls the Bridge's ordinary state preparation from validated bucket views and has a closed-regime reuse mechanism. The focused Engine call-site search finds `LiveBlueLineContinuation` exercised by tests. The supported current worker does not construct that class directly. The Bridge has a separate optional `live.blue_lines` hook on the full-direction path. Verify any future wiring independently of the helper's existence.

A Primary3 trend reversal makes a new independent direction context. Its Reaction/Reset input starts at that regime's boundary and Blue begins with fresh ordering and spacing. Closed prefixes may be reused by the Bridge when the validated input boundary still permits it. Projection restores global positional indexes as described in the Reaction extraction. [Continuation](../../../pipeline/blue_line_detector.py#L462) · [Direct continuation tests](../../../tests/unit/test_live_blue_lines.py) · [Worker preparation](../../../bridge/trading_pipeline.py#L3796) · [Regime execution](../../../bridge/trading_pipeline.py#L3534)

## 10. Comparison evidence and reconstruction checks

| Evidence | Verified finding |
| --- | --- |
| Working tree | Commit `eb43ea730e82f4002ab51b214a7775b8afd4d160`. The production owner identifies `BLUE_LINE_VERSION = 2.4.1`. |
| Native source | SHA-256 `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5`. This matches the verified Vault Blue owner. Git reports the same Blue blob in the current commit and captured commit `41fb682dd72452c5349695c2c44ce88987335ecd`. |
| Directional references | Both local chapter 5 narratives matched their respective Vault captures in the checked section. The local embedded-source verifier also passed. |
| Layered rule detail | The references summarize the spacing rule with a healthy-Reaction label. The executable counter increments on a non-Scale-emitting iteration before the linked Reset loop, including when an earlier emitted line is later hidden. The shared summary does not carry those timing and ledger distinctions. |
| Surrounding code | The newer local Bridge and live worker differ from the older Vault checkout, including independent-regime handling. The core Blue and A owners had no Git source delta from that captured commit. Current Bridge formation and publication contracts were traced separately. |

A replacement should preserve strict Fibonacci equality rejection, the earliest eligible source on ties, confirming color and fallback differences, inclusive confirmation-prefix handling, complete-main drawing geometry, exact spacing order, same-main double-stop behavior, internal visibility boundaries, independent regimes, and consumer versus display chronology. Existing Engine tests establish checks on the current code. A future implementation needs its own paired exact-output and RAW verification.

[Local Bullish reference](../../TradingBot_Bullish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L219) · [Local Bearish reference](../../TradingBot_Bearish_Algorithm_Reference_V5.4.33_Source_Synchronized.md#L219)

## 11. Source appendix

The excerpts below reproduce the live specialized implementation and directly relevant Engine interfaces. Together with the [foundations appendix](blue-foundations.md#5-source-appendix), they cover all native Blue detector source lines in their assigned sections. Other behavior owners appear to the extent required for the Blue-facing contract.

### Source identities

| Live source | SHA-256 of file bytes |
| --- | --- |
| [`engine/bridge/live_pipeline.py`](../../../bridge/live_pipeline.py) | `682ac1ced42c41bdab93c7f18c070b089d0fb414ea3d532a4e4e38028eb6c455` |
| [`engine/bridge/trading_pipeline.py`](../../../bridge/trading_pipeline.py) | `cf2a1570e14181f170155a33dab00dc63725c7dda1d21e7ee068136194a62689` |
| [`engine/pipeline/a_zone_detector.py`](../../../pipeline/a_zone_detector.py) | `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593` |
| [`engine/pipeline/blue_line_detector.py`](../../../pipeline/blue_line_detector.py) | `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5` |
| [`engine/pipeline/s_zone_detector.py`](../../../pipeline/s_zone_detector.py) | `3da3424c2a292ee8fb0f08854462bce57f075721bb370c9619d3e795fd134b78` |

### Fibonacci, strict strikes, Scale and Reset construction, spacing and continuation

[`engine/pipeline/blue_line_detector.py:78-516`](../../../pipeline/blue_line_detector.py#L78)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:78-516 -->
```python
def fibonacci_level(direction: str, reaction: object, reference: Decimal) -> Decimal:
    policy = policy_for(direction)  # validates direction centrally
    if policy.direction == "bullish":
        top = Decimal(getattr(reaction, "box_top"))
        return top - FIBONACCI_RATIO * (top - reference)
    bottom = Decimal(getattr(reaction, "box_bottom"))
    return bottom + FIBONACCI_RATIO * (reference - bottom)


def _intrabar_pending_confirmation(
    direction: str,
    chronology: object,
    reaction: object,
    comparison_extreme: Decimal,
    start_time: datetime,
    break_time: datetime,
    candles_by_index: dict[int, object],
) -> ScaleStrike | None:
    policy = policy_for(direction)
    confirmation_time = chronology.reaction_confirmation(direction, reaction)
    end_time = break_time + chronology.timeframe
    left, right = chronology.lower_bounds(start_time, end_time)
    relevant = chronology.seconds[left:right]
    if not relevant:
        return None

    break_level = Decimal(
        getattr(reaction, "box_top" if direction == "bullish" else "box_bottom")
    )
    eligible: list[object] = []
    for second in relevant:
        if second.timestamp > confirmation_time:
            break
        extreme = Decimal(getattr(second, policy.extreme_attr))
        penetrates = (
            extreme < comparison_extreme
            if direction == "bullish"
            else extreme > comparison_extreme
        )
        if penetrates:
            eligible.append(second)
        breaks = (
            Decimal(getattr(second, "high")) > break_level
            if direction == "bullish"
            else Decimal(getattr(second, "low")) < break_level
        )
        if breaks and eligible:
            decisive = (
                min(eligible, key=lambda item: Decimal(getattr(item, "low")))
                if direction == "bullish"
                else max(eligible, key=lambda item: Decimal(getattr(item, "high")))
            )
            decisive_time = getattr(decisive, "timestamp")
            source_position = chronology.main_index(decisive_time)
            source = candles_by_index.get(source_position)
            if source is None:
                raise ValueError("Cannot map decisive one-second candle to a main candle.")
            return ScaleStrike(
                source_index=int(getattr(source, "index")),
                source_time=getattr(source, "timestamp"),
                extreme=Decimal(
                    getattr(decisive, policy.extreme_attr)
                ),
            )
    return None


def count_scale_strikes(
    direction: str,
    reaction: object,
    chronology: object,
    reference: Decimal,
    candles_by_index: dict[int, object] | None = None,
) -> tuple[Decimal, list[ScaleStrike]]:
    """Return the exact 0.618 level and confirmed strikes for one reaction."""
    level = fibonacci_level(direction, reaction, reference)
    if candles_by_index is None:
        candles_by_index = {
            int(getattr(candle, "index")): candle for candle in chronology.candles
        }
    first_index = int(getattr(reaction, "first_idx"))
    break_index = int(getattr(reaction, "break_idx"))
    reaction_candles = [
        _main_candle(candles_by_index, index)
        for index in range(first_index, break_index + 1)
    ]
    confirming_color = "GREEN" if direction == "bullish" else "RED"
    # Reaction Break is an exact lower-timeframe event, not the end of the
    # published main OHLC candle. Later prices cannot create scale strikes.
    break_candle = reaction_candles[-1]
    confirmation_time = chronology.reaction_confirmation(direction, reaction)
    break_left, break_right = chronology.lower_bounds(
        break_candle.timestamp, break_candle.timestamp + chronology.timeframe
    )
    available_break_rows = [
        item for item in chronology.seconds[break_left:break_right]
        if item.timestamp <= confirmation_time
    ]
    break_extreme = (
        (min if direction == "bullish" else max)(
            Decimal(getattr(item, "low" if direction == "bullish" else "high"))
            for item in available_break_rows
        ) if available_break_rows else None
    )
    strikes: list[ScaleStrike] = []
    pending: ScaleStrike | None = None

    for candle in reaction_candles:
        last_extreme = strikes[-1].extreme if strikes else level
        candle_extreme = (
            break_extreme if int(getattr(candle, "index")) == break_index
            else Decimal(getattr(candle, "low" if direction == "bullish" else "high"))
        )
        if candle_extreme is None:
            continue  # A missing lower-TF prefix cannot prove a new strike.
        is_new = (
            candle_extreme < last_extreme
            if direction == "bullish"
            else candle_extreme > last_extreme
        )
        if is_new and (
            pending is None
            or (
                candle_extreme < pending.extreme
                if direction == "bullish"
                else candle_extreme > pending.extreme
            )
        ):
            pending = ScaleStrike(
                source_index=int(getattr(candle, "index")),
                source_time=getattr(candle, "timestamp"),
                extreme=candle_extreme,
            )

        if pending is not None and _is_color(candle, confirming_color):
            strikes.append(pending)
            pending = None

    if pending is not None:
        break_candle = reaction_candles[-1]
        intrabar = _intrabar_pending_confirmation(
            direction=direction,
            chronology=chronology,
            reaction=reaction,
            comparison_extreme=strikes[-1].extreme if strikes else level,
            start_time=pending.source_time,
            break_time=getattr(break_candle, "timestamp"),
            candles_by_index=candles_by_index,
        )
        if intrabar is not None:
            strikes.append(intrabar)

    return level, strikes


def _build_scale_blue_line(
    direction: str,
    reaction_number: int,
    previous_count: int,
    level: Decimal,
    strikes: Sequence[ScaleStrike],
    candles_by_index: dict[int, object],
    chronology: object,
    behavior_internal: bool,
) -> BlueLine:
    """Build one scale Blue from its decisive confirmed strike."""
    decisive = strikes[-1]
    source = _main_candle(candles_by_index, decisive.source_index)
    high = Decimal(getattr(source, "high"))
    low = Decimal(getattr(source, "low"))
    line_price = (
        low + (high - low) / Decimal(3)
        if direction == "bullish"
        else high - (high - low) / Decimal(3)
    )
    return BlueLine(
        direction=direction,
        kind="scale",
        reaction_number=reaction_number,
        previous_strike_count=previous_count,
        strike_count=len(strikes),
        fibonacci_level=level,
        source_index=decisive.source_index,
        source_time=decisive.source_time,
        source_extreme=decisive.extreme,
        broken_level=None,
        line_price=line_price,
        start_time=decisive.source_time - chronology.timeframe,
        end_time=decisive.source_time + chronology.timeframe,
        behavior_internal=behavior_internal,
    )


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

@dataclass(frozen=True, slots=True)
class _BlueCheckpoint:
    previous_reaction: object | None = None
    previous_count: int | None = None
    healthy_since_blue: int = 0
    line_count: int = 0


def _calculate_blue_tail(
    direction: str,
    reactions: Sequence[object],
    chronology: object,
    resets: Sequence[object],
    *,
    start: int,
    checkpoint: _BlueCheckpoint,
    output: list[BlueLine],
    checkpoints: list[_BlueCheckpoint] | None = None,
) -> list[BlueLine]:
    candles = chronology.candles
    candles_by_index = {
        int(getattr(candle, "index")): candle for candle in candles
    }
    resets_by_first: dict[int, list[object]] = {}
    for reset in resets:
        resets_by_first.setdefault(
            int(getattr(reset, "from_first_idx")), []
        ).append(reset)

    previous_reaction = checkpoint.previous_reaction
    previous_count = checkpoint.previous_count
    has_blue_line = bool(output)
    healthy_reactions_since_blue = checkpoint.healthy_since_blue

    suffix = reactions[start:] if start else reactions
    for reaction_number, reaction in enumerate(suffix, start=start + 1):
        behavior_internal = bool(getattr(reaction, "behavior_internal", False))
        if str(getattr(reaction, "mode")) == "A":
            boundary = getattr(reaction, "anchor_value", None)
            if boundary is None:
                boundary = getattr(reaction, "leg_boundary_value", None)
            if boundary is None:
                raise ValueError(
                    "Leg-Start reaction is missing its leg-head boundary."
                )
            reference = Decimal(boundary)
            previous_count = None
        else:
            if previous_reaction is None:
                raise ValueError(
                    "A Normal reaction cannot precede the Leg-Start reaction."
                )
            reference = Decimal(
                getattr(
                    previous_reaction,
                    "box_bottom" if direction == "bullish" else "box_top",
                )
            )

        level, strikes = count_scale_strikes(
            direction,
            reaction,
            chronology,
            reference,
            candles_by_index,
        )
        scale_candidate = (
            previous_count is not None and len(strikes) > previous_count
        )
        scale_emitted = False
        if scale_candidate and (
            not has_blue_line or healthy_reactions_since_blue >= 1
        ):
            output.append(
                _build_scale_blue_line(
                    direction,
                    reaction_number,
                    previous_count,
                    level,
                    strikes,
                    candles_by_index,
                    chronology,
                    behavior_internal,
                )
            )
            has_blue_line = True
            healthy_reactions_since_blue = 0
            scale_emitted = True

        if has_blue_line and not scale_emitted:
            healthy_reactions_since_blue += 1

        for reset in resets_by_first.get(
            int(getattr(reaction, "first_idx")), []
        ):
            if has_blue_line and healthy_reactions_since_blue < 1:
                continue
            output.append(
                _build_reset_blue_line(
                    direction,
                    reaction_number,
                    reset,
                    output[-1] if output else None,
                    candles,
                    candles_by_index,
                    chronology,
                    behavior_internal,
                )
            )
            has_blue_line = True
            healthy_reactions_since_blue = 0

        previous_reaction = reaction
        previous_count = len(strikes)
        if checkpoints is not None:
            checkpoints.append(_BlueCheckpoint(
                copy(reaction), previous_count, healthy_reactions_since_blue, len(output),
            ))

    return output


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


class LiveBlueLineContinuation:
    """Reuse Blue decisions before the earliest changed Reaction.

    The event owner supplies the first revised Reaction or Reset owner. The
    market owner can also supply the first changed candle, since Blue reads
    its source candle even when the Reaction and Reset records stay equal.
    """

    def __init__(
        self, direction: str, reactions: Sequence[object], chronology: object,
        resets: Sequence[object] = (),
    ) -> None:
        if direction not in {"bullish", "bearish"}:
            raise ValueError("Direction must be 'bullish' or 'bearish'.")
        self.direction = direction
        self._checkpoints = [_BlueCheckpoint()]
        self._lines = _calculate_blue_tail(
            direction, reactions, chronology, resets,
            start=0, checkpoint=self._checkpoints[0], output=[], checkpoints=self._checkpoints,
        )

    @property
    def result(self) -> list[BlueLine]:
        return self._lines.copy()

    def update(
        self, reactions: Sequence[object], chronology: object, resets: Sequence[object],
        *, first_changed: int, first_dirty_main: int | None = None,
    ) -> list[BlueLine]:
        if not 0 <= first_changed < len(self._checkpoints) or first_changed > len(reactions):
            raise ValueError("The Blue continuation must start at an existing checkpoint.")
        if first_dirty_main is not None:
            reset_owners = {
                int(getattr(reset, "from_first_idx")) for reset in resets
                if int(getattr(reset, "index")) >= first_dirty_main
            }
            for index in range(first_changed):
                reaction = reactions[index]
                if (int(getattr(reaction, "break_idx")) >= first_dirty_main
                        or int(getattr(reaction, "first_idx")) in reset_owners):
                    first_changed = index
                    break
        checkpoint = self._checkpoints[first_changed]
        checkpoints = self._checkpoints[:first_changed + 1]
        lines = self._lines[:checkpoint.line_count]
        if first_changed < len(reactions):
            _calculate_blue_tail(
                self.direction, reactions, chronology, resets, start=first_changed,
                checkpoint=checkpoint, output=lines, checkpoints=checkpoints,
            )
        self._checkpoints = checkpoints
        self._lines = lines
        return self.result


```


### Late internal point classification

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


### A formation and stop chronology

[`engine/pipeline/a_zone_detector.py:69-109`](../../../pipeline/a_zone_detector.py#L69)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:69-109 -->
```python
    def __init__(
        self,
        direction: str,
        reactions: Sequence[object],
        blue_lines: Sequence[object],
        chronology: object,
    ) -> None:
        if direction not in {"bullish", "bearish"}:
            raise ValueError("Direction must be 'bullish' or 'bearish'.")
        self.direction = direction
        self.policy = policy_for(direction)
        self.reactions = list(reactions)
        self.blue_lines = sorted(
            blue_lines,
            key=lambda item: (
                int(getattr(item, "reaction_number")),
                getattr(item, "source_time"),
                str(getattr(item, "kind")),
            ),
        )
        self.chronology = chronology
        self.candles = chronology.candles
        self.lower = chronology.seconds
        self.timeframe = chronology.timeframe
        self.candle_times = chronology.times
        self.lower_times = chronology.second_times
        self.lower_index = chronology.lower_index
        self._reaction_first_times = [
            self.candle_times[int(getattr(reaction, "first_idx"))]
            for reaction in self.reactions
        ]
        self._reaction_break_times = [
            self.candle_times[int(getattr(reaction, "break_idx"))]
            for reaction in self.reactions
        ]
        self._reaction_confirmations = [
            self._reaction_confirmation_time(reaction) for reaction in self.reactions
        ]
        self._ordered_firsts = ordered_naive_datetimes(self._reaction_first_times)
        self._ordered_breaks = ordered_naive_datetimes(self._reaction_break_times)
        self._ordered_confirmations = ordered_naive_datetimes(self._reaction_confirmations)
```

[`engine/pipeline/a_zone_detector.py:129-169`](../../../pipeline/a_zone_detector.py#L129)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:129-169 -->
```python
    def _first_crossing(
        self,
        level: Decimal,
        start: datetime,
        end: datetime | None,
    ) -> tuple[int, datetime, Decimal] | None:
        left = bisect_left(self.lower_times, start)
        right = len(self.lower) if end is None else bisect_left(self.lower_times, end)
        if right > left and self.lower_index is not None:
            position = (
                self.lower_index.first_less(left, right, level)
                if self.direction == "bullish"
                else self.lower_index.first_greater(left, right, level)
            )
            if position is None:
                return None
            item = self.lower[position]
            event_time = getattr(item, "timestamp")
            value = as_decimal(getattr(item, self.extreme_name))
            return self._main_index(event_time), event_time, value

        lower_items = self.lower[left:right]
        for item in lower_items:
            value = as_decimal(getattr(item, self.extreme_name))
            if self._strict_cross(value, level):
                event_time = getattr(item, "timestamp")
                return self._main_index(event_time), event_time, value
        if lower_items:
            return None

        start_index = max(0, bisect_left(self.candle_times, start))
        end_index = (
            len(self.candles)
            if end is None
            else max(start_index, bisect_left(self.candle_times, end))
        )
        for item in self.candles[start_index:end_index]:
            value = as_decimal(getattr(item, self.extreme_name))
            if self._strict_cross(value, level):
                return int(getattr(item, "index")), getattr(item, "timestamp"), value
        return None
```

[`engine/pipeline/a_zone_detector.py:216-335`](../../../pipeline/a_zone_detector.py#L216)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:216-335 -->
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

[`engine/pipeline/a_zone_detector.py:497-500`](../../../pipeline/a_zone_detector.py#L497)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:497-500 -->
```python
    def _reaction_confirmation_time(self, reaction: object) -> datetime:
        return self.chronology.reaction_confirmation(
            self.direction, reaction, use_intrabar_start=False
        )
```

[`engine/pipeline/a_zone_detector.py:533-590`](../../../pipeline/a_zone_detector.py#L533)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:533-590 -->
```python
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
```


### S formation and aligned Reset or Type-4 input

[`engine/pipeline/s_zone_detector.py:67-176`](../../../pipeline/s_zone_detector.py#L67)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:67-176 -->
```python
    def __init__(
        self,
        direction: str,
        trend_reactions: Sequence[object],
        opposite_reactions: Sequence[object],
        trend_blue_lines: Sequence[object],
        a_zones: Sequence[object],
        chronology: object,
        start_index: int | None = None,
        end_index: int | None = None,
        opposite_resets: Sequence[object] = (),
        initial_order_geometry: Callable[[int, datetime, int], object | None] | None = None,
    ) -> None:
        if direction not in {"bullish", "bearish"}:
            raise ValueError("Direction must be 'bullish' or 'bearish'.")
        self.direction = direction
        self.policy = policy_for(direction)
        self.order_direction = chronology.opposite_direction(direction)
        self.trend_reactions = list(trend_reactions)
        self.opposite_reactions = list(opposite_reactions)
        self.opposite_resets = list(opposite_resets)
        self.initial_order_geometry = initial_order_geometry
        self.trend_blue_lines = list(trend_blue_lines)
        self.a_zones = sorted(
            a_zones,
            key=lambda item: (
                getattr(item, "reaction_break_time"),
                int(getattr(item, "source_index")),
            ),
        )
        self.chronology = chronology
        self.candles = chronology.candles
        self.lower = chronology.seconds
        self.timeframe = chronology.timeframe
        self.candle_times = chronology.times
        self.lower_times = chronology.second_times
        self.lower_index = chronology.lower_index
        self.start_index = 0 if start_index is None else int(start_index)
        self.end_index = (
            len(self.candles) - 1 if end_index is None else int(end_index)
        )
        if not 0 <= self.start_index <= self.end_index < len(self.candles):
            raise ValueError("Invalid S analysis range.")
        self.range_start = self.candle_times[self.start_index]
        self.range_end = self.candle_times[self.end_index] + self.timeframe
        self.order_audit: dict[tuple[int, int], dict[str, object]] = {}
        # The exact A-stop handoff and the post-decision live-S interval are
        # distinct ownership phases.  Pre-decision handoff keeps Behavior
        # Independence for candidates opened after the A stop; once S is
        # decided, ordinary A re-entry is blocked until the S strict stop.
        self.a_ownership_windows: list[tuple[datetime, datetime | None]] = []
        self._reset_blue_formation_by_reaction: dict[int, datetime] = {}
        self._initialize_stopped_a_order_lookup()

        for line in self.trend_blue_lines:
            if not bool(getattr(line, "calculation_valid", True)):
                continue
            if str(getattr(line, "kind")) != "reset":
                continue
            reaction_number = int(getattr(line, "reaction_number"))
            if reaction_number not in self._reset_blue_formation_by_reaction:
                self._reset_blue_formation_by_reaction[reaction_number] = (
                    self._blue_formation_time(line)
                )

        # Performance implementation detail: immutable chronology indexes.
        # They preserve the exact legacy sort keys and are scoped to this run.
        trend_rows = [
            (
                self._reaction_confirmation_time(item, self.direction),
                int(getattr(item, "first_idx")),
                int(getattr(item, "break_idx")),
                number,
                item,
            )
            for number, item in enumerate(self.trend_reactions, start=1)
        ]
        confirmations = [row[0] for row in trend_rows]
        self._confirmations_in_reaction_order = confirmations if ordered_naive_datetimes(confirmations) else None
        first_indexes = [row[1] for row in trend_rows]
        # Native Reactions allow us to ignore Firsts outside the Order without
        # sorting the candidates or changing which contained Reaction wins.
        self._ordered_first_indexes = first_indexes if (
            all(0 <= first <= end < len(self.candles) for _, first, end, _, _ in trend_rows)
            and all(first_indexes[i - 1] <= first_indexes[i] for i in range(1, len(first_indexes)))
        ) else None
        self._trend_ordered = sorted(trend_rows)
        self._trend_ordered_confirmation_times = [item[0] for item in self._trend_ordered]
        self._opposite_confirmation_by_first = {
            int(getattr(item, "first_idx")): self._reaction_confirmation_time(
                item, self.order_direction
            )
            for item in self.opposite_reactions
        }
        self._opposite_reset_events = sorted(
            ((self._reset_time(reset), reset) for reset in self.opposite_resets),
            key=lambda item: item[0],
        )
        self._opposite_reset_event_times = [item[0] for item in self._opposite_reset_events]
        self._opposite_reset_times_by_owner: dict[int, list[datetime]] = {}
        for reset_time, reset in self._opposite_reset_events:
            self._opposite_reset_times_by_owner.setdefault(
                int(getattr(reset, "from_first_idx")), []
            ).append(reset_time)
        self._public_blue_formation_times = sorted(
            self._blue_formation_time(line)
            for line in self.trend_blue_lines
            if bool(getattr(line, "calculation_valid", True))
            and not bool(getattr(line, "behavior_internal", False))
        )
```

[`engine/pipeline/s_zone_detector.py:186-189`](../../../pipeline/s_zone_detector.py#L186)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:186-189 -->
```python
    def _reaction_confirmation_time(
        self, reaction: object, direction: str
    ) -> datetime:
        return self.chronology.reaction_confirmation(direction, reaction)
```

[`engine/pipeline/s_zone_detector.py:453-462`](../../../pipeline/s_zone_detector.py#L453)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:453-462 -->
```python
    def _type4_has_blue(
        self, candidate_source_index: int, crossing_event: datetime
    ) -> bool:
        """Return whether a public calculation-valid Blue exists in Type-4 window."""
        window_start = self.candle_times[candidate_source_index]
        position = bisect_left(self._public_blue_formation_times, window_start)
        return (
            position < len(self._public_blue_formation_times)
            and self._public_blue_formation_times[position] <= crossing_event
        )
```

[`engine/pipeline/s_zone_detector.py:807-852`](../../../pipeline/s_zone_detector.py#L807)

<!-- source-excerpt: engine/pipeline/s_zone_detector.py:807-852 -->
```python
    def _blue_formation_time(self, line: object) -> datetime:
        explicit = getattr(line, "formation_time", None)
        if explicit is not None:
            return explicit
        source_index = int(getattr(line, "source_index"))
        source_time = getattr(self.candles[source_index], "timestamp")
        if str(getattr(line, "kind")) != "reset":
            reaction_number = int(getattr(line, "reaction_number"))
            if 1 <= reaction_number <= len(self.trend_reactions):
                return self._reaction_confirmation_time(
                    self.trend_reactions[reaction_number - 1], self.direction
                )
            return source_time
        broken_level = getattr(line, "broken_level", None)
        if broken_level is None:
            return source_time
        end = source_time + self.timeframe
        for item in self._lower_window(source_time, end):
            value = as_decimal(
                getattr(item, "low" if self.direction == "bullish" else "high")
            )
            crossed = (
                value < as_decimal(broken_level)
                if self.direction == "bullish"
                else value > as_decimal(broken_level)
            )
            if crossed:
                return getattr(item, "timestamp")
        return source_time

    def _candidate_cross_has_blue(
        self,
        reaction_number: int,
        event_time: datetime,
    ) -> bool:
        """Return whether the candidate cross has its aligned Reset Blue.

        The Reset Blue belongs to the same-direction reaction, but it does
        not have to be drawn on the candidate candle or on the candle that
        crosses the candidate.  Its exact formation event only needs to be
        no later than the candidate crossing event.
        """
        if reaction_number < 1 or reaction_number > len(self.trend_reactions):
            return False
        formation_time = self._reset_blue_formation_by_reaction.get(reaction_number)
        return formation_time is not None and formation_time <= event_time
```


### Production full-context Blue stage and immediate A/S calls

[`engine/bridge/trading_pipeline.py:2214-2283`](../../../bridge/trading_pipeline.py#L2214)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2214-2283 -->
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
```


### Public Blue selection and native or optional payload

[`engine/bridge/trading_pipeline.py:369-374`](../../../bridge/trading_pipeline.py#L369)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:369-374 -->
```python
def _index_selected(index: object, start_index: int | None, end_index: int | None) -> bool:
    return (
        start_index is None
        or end_index is None
        or start_index <= int(index) <= end_index
    )
```

[`engine/bridge/trading_pipeline.py:444-461`](../../../bridge/trading_pipeline.py#L444)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:444-461 -->
```python
def serialize_blue_lines(items, start_index=None, end_index=None):
    return [{
        "direction": item.direction,
        "kind": item.kind,
        "reactionNumber": item.reaction_number,
        "previousStrikeCount": item.previous_strike_count,
        "strikeCount": item.strike_count,
        "fibonacciLevel": str(item.fibonacci_level) if item.fibonacci_level is not None else None,
        "sourceIndex": item.source_index,
        "sourceTime": epoch(item.source_time),
        "sourceExtreme": str(item.source_extreme),
        "brokenLevel": str(item.broken_level) if item.broken_level is not None else None,
        "linePrice": str(item.line_price),
        "startTime": epoch(item.start_time),
        "endTime": epoch(item.end_time),
    } for item in items if _index_selected(
        getattr(item, "source_index"), start_index, end_index
    )]
```

[`engine/bridge/trading_pipeline.py:694-742`](../../../bridge/trading_pipeline.py#L694)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:694-742 -->
```python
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

[`engine/bridge/trading_pipeline.py:1048-1068`](../../../bridge/trading_pipeline.py#L1048)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1048-1068 -->
```python
def _bridge_blue_formation(
    projection: BridgeProjection,
    direction: str,
    line: object,
    reactions: list[object],
) -> tuple[datetime | None, datetime | None]:
    if str(getattr(line, "kind", "")).lower() != "scale":
        return getattr(line, "source_time", None), None
    reaction_number = int(getattr(line, "reaction_number"))
    if not 1 <= reaction_number <= len(reactions):
        return None, None
    reaction = reactions[reaction_number - 1]
    break_index = int(getattr(reaction, "break_idx"))
    if not 0 <= break_index < len(projection.market.candles):
        return None, None
    return (
        getattr(projection.market.candles[break_index], "timestamp"),
        _bridge_reaction_confirmation(
            projection.market, direction, reaction, use_intrabar_start=False
        ),
    )
```

[`engine/bridge/trading_pipeline.py:1137-1182`](../../../bridge/trading_pipeline.py#L1137)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1137-1182 -->
```python
def _bridge_project_blue(
    projection: BridgeProjection,
    direction: str,
    line: object,
    reactions: list[object],
) -> dict[str, object]:
    formation_time, formation_event_time = _bridge_blue_formation(
        projection, direction, line, reactions
    )
    kind = str(getattr(line, "kind", "")).lower()
    output: dict[str, object] = {
        "type": "Blue Line",
        "direction": bridge_direction(direction),
        "formation": {"scale": "Scale", "reset": "Reset"}.get(kind),
        "formedAt": {
            "time": bridge_datetime(formation_time),
            "eventTime": bridge_datetime(formation_event_time),
        },
        "line": {
            "price": str(getattr(line, "line_price")),
            "sourceExtreme": str(getattr(line, "source_extreme")),
        },
        # The final bridge does not retain standalone BlueState stop evidence.
        # Returning null is deliberate: creating a detector here would be a
        # second calculation instead of a read-only projection.
        "stop": {
            "time": None,
            "eventTime": None,
            "price": str(getattr(line, "source_extreme")),
        },
    }
    if kind == "reset":
        output["brokenLevel"] = str(getattr(line, "broken_level"))
    return output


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

[`engine/bridge/trading_pipeline.py:2840-2939`](../../../bridge/trading_pipeline.py#L2840)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2840-2939 -->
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
```

[`engine/bridge/trading_pipeline.py:3116-3254`](../../../bridge/trading_pipeline.py#L3116)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3116-3254 -->
```python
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


### Late Blue visibility and shared regime grouping

[`engine/bridge/trading_pipeline.py:3055-3064`](../../../bridge/trading_pipeline.py#L3055)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3055-3064 -->
```python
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
```

[`engine/bridge/trading_pipeline.py:3102-3113`](../../../bridge/trading_pipeline.py#L3102)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:3102-3113 -->
```python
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
```


### Current worker and independent regime execution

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


### Live worker entry point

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

## Verification evidence

| Check | Result |
| --- | --- |
| Focused Blue, A, S, Reaction ownership and bootstrap tests | PASS, 30 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both local References |
| Full historical RAW parity against an independent-language implementation | NOT RUN |
