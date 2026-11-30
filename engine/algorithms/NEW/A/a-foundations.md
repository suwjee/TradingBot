---
title: A behavior foundations and shared rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - a-behavior-foundations
  - bullish
  - bearish
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T17:06:56+03:30
last_modified_at: 2026-11-30T17:11:18+03:30
---

# A behavior foundations and shared rules

This extraction defines the inputs and reusable operations used to reconstruct A in both directions. The executable rules come from the live `engine` Source at the cited checkout. The [specialized companion](a-specialized-rules.md) applies these definitions to ordinary A, double-stop A, downstream acceptance, serialization and continuation. Existing references were checked as comparison evidence. Source-aligned corrections are recorded in the new A documents.

The native owner is [a_zone_detector.py](../../../pipeline/a_zone_detector.py). Related contracts are described in the [Reaction foundations](../reaction/reaction-foundations.md), the [specialized Reaction rules](../reaction/reaction-specialized-rules.md), the [Blue foundations](../blue/blue-foundations.md) and the [specialized Blue rules](../blue/blue-specialized-rules.md).

## 1. Inputs and first principles

| Concept | Definition in the A path |
| --- | --- |
| Main candle | Analysis-timeframe candle with positional index, opening timestamp, market color and Decimal OHLC. A uses its Low or High for directional extrema and price crossings when the applicable fallback calls for it. |
| Lower candle | The normalized RAW observation at its supplied resolution. It can prove a strict crossing or directional extreme within the main candle. |
| Market chronology | The ordered main and lower sequences, configured timeframe, positional mapping, range indexes and the Reaction confirmation clock. |
| Reaction | Same-direction native record with a First, Break, confirmation edge, and optional exact lower evidence. Input order supplies the 1-based Reaction ordinal. |
| Blue Line | The calculation ledger record emitted by the Blue engine. The `scale` or `reset` kind, source main time/index, `source_extreme`, optional `broken_level`, calculation validity and owner-internal metadata are relevant to A. |
| First and Break | First selects a Reaction's source candle. Break selects its confirming main candle. The Break opening time and the lower event time can differ. |
| Blue source versus formation | The source anchors the line's geometry. Formation tells consumers when the line becomes usable. Scale formation is tied to its owning Reaction Break. Reset formation uses the Reset source interval. |
| Blue stop level | Blue `source_extreme`. The drawing price and the Reset's broken level serve separate roles. |
| Continuation level | Price with source main index/time selected by a pair trigger route. It can be an inherited extreme, a bounded interval extreme, the first stop's observed extreme, or an earlier Blue source extreme in the special route. |
| A source | Directional extreme and associated main candle selected for the A itself. Its source can be on the trigger main candle even before the lower trigger row. |
| A trigger | The event opening the candidate, recorded with main owner index/time and a separate event clock. The related Reaction still supplies the confirmation. |
| A lifecycle stop | A strict adverse crossing of the finalized A price in an explicitly chosen window. The detector, prior-A suppression, S handoff and invalid-head pathways choose their own starts and ends. |

A consumes the Blue **calculation** input. It does not require the public Blue display flag. Market tags remain the same for both directions. Any upstream color rules belong to Reaction and Blue, while A uses the already computed directional structures. [Native inputs](../../../pipeline/a_zone_detector.py#L68) · [Bridge full calculation](../../../bridge/trading_pipeline.py#L2214)

## 2. Direction, exact prices and price predicates

| Operation | Bullish | Bearish |
| --- | --- | --- |
| Adverse price field | Low | High |
| Strict adverse crossing of a level `L` | `Low < L` | `High > L` |
| Better directional extreme | Strictly lower Low | Strictly higher High |
| Directional extreme for A source or continuation | Minimum eligible Low | Maximum eligible High |
| Reaction confirmation edge | First strict High above BoxTop in the applicable lower window | First strict Low below BoxBottom in the applicable lower window |
| Same-event Blue order tiebreak in the paired-stop branch | Higher stop level first | Lower stop level first |

Equality preserves an existing level in a strict crossing or better-extreme test. An equal extreme keeps the earliest eligible observation, while a pair-specific simultaneity test may deliberately use an equal **timestamp** to choose a route. S separately uses exact price equality to locate the first lower observation of an already chosen A source extreme within its full source candle.

A uses the shared `as_decimal` conversion. An incoming Decimal survives unchanged, and other types are converted through their string representation. Calculated critical prices remain Decimal through detection. Native public prices are converted to strings. Live zone reuse includes the Decimal tuple so that numeric equality alone cannot substitute a different representation. [Policy](../../../pipeline/direction_policy.py) · [Decimal](../../../pipeline/core_utils.py#L51) · [A live output identity](../../../pipeline/a_zone_detector.py#L1027)

## 3. Time and source selection primitives

### 3.1 Strict first crossing

For `first_crossing(level, open, end)`, the lower-time slice is `[open, end)`. A null end means all remaining lower observations. The result is `(main_owner_index, event_time, observed_directional_extreme)` for the earliest strict crossing.

- Use the lower range index when available and the slice is nonempty. Otherwise walk the nonempty lower observations in order.
- A nonempty lower slice with no qualifying observation returns no crossing. It suppresses the main fallback.
- With an empty lower slice, scan main candles from the first opening at or after `open` up to the first main opening at or after `end`, exclusive. A found main row supplies the event time and observed extreme.

### 3.2 Directional extrema

`range_extreme(start, end)` takes both time endpoints inclusively. It rejects reversed bounds. The implementation converts the inclusive upper endpoint to an exclusive lower-query bound by adding one microsecond. Return `(price, main_owner_index, main_owner_time)` from the appropriate minimum Low or maximum High, with the first source winning an equal value.

When lower evidence exists it determines the extreme. With an empty lower interval the fallback uses each main candle from the candle containing the start through the candle containing the end, inclusive, applying the actual clamping in the source. This containing-candle policy is distinct from the opening-time fallback for strict crossings.

### 3.3 Confirmation and ownership clocks

The A detector asks `MarketChronology.reaction_confirmation(..., use_intrabar_start=False)`. A starts its exact confirmation scan at the Break open and receives the first strict lower confirmation or the native main-time fallback. The S consumer resolves the confirming Reaction through the default chronology call, which can use an in-range intrabar start. The optional Bridge uses a Break-open proof check for A's confirming Reaction and the S clock for finding A's stop. Relevant source fields retain the main timestamps even when a lower event supplies causality.

| Clock | Record or consumer |
| --- | --- |
| Blue source time | Main owner of the source geometry. |
| Blue formation time | Time assigned when entering A's Blue-state ledger. |
| Blue stop time and stop event | Main owner and lower event where available. An A route can assign different effective Blue stop times. |
| Continuation source time | Main owner of the level selected for the pair. |
| A trigger time and trigger event | Main owner and event times for the pair decision evidence. |
| A Reaction First, Break and confirmation | Two owning main roles plus the caller's confirmation clock. |
| A source time | Main owner of the selected A extreme. |
| A stop | First strict crossing within the applicable lifecycle window, kept independently of its source and confirmation. |

The specialized document provides the exact window for each native route. [First crossing and extrema](../../../pipeline/a_zone_detector.py#L129) · [A confirmation](../../../pipeline/a_zone_detector.py#L497) · [S confirmation](../../../pipeline/s_zone_detector.py#L186) · [Bridge A projection](../../../bridge/trading_pipeline.py#L1185)

## 4. Native records, ordering and provenance

### BlueState

The native A constructor sorts the complete supplied Blue list by `(reaction_number, source_time, kind)`. Blue ordinals are assigned **before** filtering the ordinary list to calculation-valid entries. There can be holes in ordinary Blue ordinals. An internal line is still eligible for the ordinary state list if it is valid. Internal flags participate in specific inherited and lifecycle decisions.

A `BlueState` holds its original lookup ordinal and line object, formation main index and time, nullable main stop index/time and event time, semantic stop level and nullable actual stop-event extreme. These are distinct from the fields of the original BlueLine. [Native record](../../../pipeline/a_zone_detector.py#L26) · [State assembly](../../../pipeline/a_zone_detector.py#L245)

### AZone

| Field group | Native field names and meaning |
| --- | --- |
| Direction and Blue references | `direction`, `blue_1_ordinal`, `blue_2_ordinal`, `blue_1_source_time`, `blue_2_source_time`. |
| Blue stop data | Effective main `blue_1_stop_time` and `blue_2_stop_time`, original semantic `blue_1_stop_level` and `blue_2_stop_level`. |
| Continuation ownership | `continuation_level`, `continuation_source_index` and `continuation_source_time`. |
| Trigger ownership | `trigger_index`, main `trigger_time` and exact or fallback `trigger_event_time`. |
| Confirming Reaction | `reaction_number`, `reaction_first_time`, `reaction_break_time`. |
| Geometry | `source_index`, `source_time` and Decimal `price`. |
| Projection provenance | Keyword-only `formation_route`, `blue_1_stop_event_time` and `blue_2_stop_event_time`. The exact stop fields are optional evidence. The stored values do not alter A acceptance. |

Keep distinct the Reaction ordinal, A's Blue ordinal, A's position in S's ordered input and A source identity `(source_time, source_index)`. The A detector emits the merged ordinary/special result sorted by `(source_time, trigger_event_time)`. S orders its supplied A by `(reaction_break_time, source_index)` before assigning its position. Downstream acceptance uses actual source evidence and the documented ownership gates. [A ordering](../../../pipeline/a_zone_detector.py#L798) · [S input ordering](../../../pipeline/s_zone_detector.py#L88)

## 5. General ownership boundaries

The A detector owns provisional ordinary and double-stop formation, the pair continuation price and the selected A source. S owns its actual A-stop handoff and A eligibility within S windows. Lifecycle owns accepted/cross-stage invalidation. OrderAudit owns parent-stop causes and accepted physical Order identities. The Bridge projects the final selected rows and existing exact evidence. Chart consumes those records for display.

The eventual independent language should be able to represent these states using separate types or explicit fields. A visible record, a provisional A candidate, the accepted parent of an S and the accepted cause of a physical Order serve different consumers.

## 6. Source appendix

The code below is reproduced from the live Engine with line endings normalized for Markdown. Together with the [specialized appendix](a-specialized-rules.md#12-source-appendix), it includes every line of the current A owner and the immediate reusable interfaces.

### Source identities

| Live source | SHA-256 of file bytes |
| --- | --- |
| [`engine/pipeline/a_zone_detector.py`](../../../pipeline/a_zone_detector.py) | `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593` |
| [`engine/pipeline/blue_line_detector.py`](../../../pipeline/blue_line_detector.py) | `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5` |
| [`engine/pipeline/core_utils.py`](../../../pipeline/core_utils.py) | `f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0` |
| [`engine/pipeline/direction_policy.py`](../../../pipeline/direction_policy.py) | `a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea` |
| [`engine/pipeline/reaction_engine.py`](../../../pipeline/reaction_engine.py) | `0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066` |

### Native records, ordering, strict crossing and range extrema

[`engine/pipeline/a_zone_detector.py:1-215`](../../../pipeline/a_zone_detector.py#L1)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:1-215 -->
```python
"""A-zone calculation from authoritative Reaction and Blue state.

Owns Blue-pair/double-stop A formation, trigger chronology, continuation
geometry, and A source selection. Downstream S/larger-module ownership is
handled by the S and lifecycle engines rather than rewritten here.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Sequence

from core_utils import as_decimal, ordered_naive_datetimes
from direction_policy import policy_for


A_ZONE_VERSION = "1.7.0"
A_ZONE_IMPLEMENTATION_VERSION = "1.8.1"
A_ZONE_LAST_MODIFIED_DATE = "2026-11-19"


@dataclass(frozen=True, slots=True)
class BlueState:
    ordinal: int
    line: object
    formation_index: int
    formation_time: datetime
    stop_index: int | None
    stop_time: datetime | None
    stop_event_time: datetime | None
    stop_level: Decimal
    stop_event_extreme: Decimal | None


@dataclass(frozen=True, slots=True)
class AZone:
    direction: str
    blue_1_ordinal: int
    blue_2_ordinal: int
    blue_1_source_time: datetime
    blue_2_source_time: datetime
    blue_1_stop_time: datetime
    blue_2_stop_time: datetime
    blue_1_stop_level: Decimal
    blue_2_stop_level: Decimal
    continuation_level: Decimal
    continuation_source_index: int
    continuation_source_time: datetime
    trigger_index: int
    trigger_time: datetime
    trigger_event_time: datetime
    reaction_number: int
    reaction_first_time: datetime
    reaction_break_time: datetime
    source_index: int
    source_time: datetime
    price: Decimal
    # Immutable, presentation-only provenance. These fields never participate
    # in A acceptance, ordering, visibility, or downstream calculations.
    formation_route: str | None = field(default=None, kw_only=True)
    blue_1_stop_event_time: datetime | None = field(default=None, kw_only=True)
    blue_2_stop_event_time: datetime | None = field(default=None, kw_only=True)


class AZoneDetector:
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

    @property
    def extreme_name(self) -> str:
        return self.policy.extreme_attr

    def _strict_cross(self, value: Decimal, level: Decimal) -> bool:
        return self.policy.strict_cross(value, level)

    def _better(self, value: Decimal, current: Decimal) -> bool:
        return self.policy.better_extreme(value, current)

    def _main_index(self, timestamp: datetime) -> int:
        return self.chronology.main_index(timestamp)

    def _lower_window(
        self, start: datetime, end: datetime | None
    ) -> Sequence[object]:
        return self.chronology.lower_window(start, end)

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

    def _range_extreme(
        self, start: datetime, end: datetime
    ) -> tuple[Decimal, int, datetime]:
        if end < start:
            raise ValueError("Extreme range end precedes its start.")
        window_end = end + timedelta(microseconds=1)
        left, right = self.chronology.lower_bounds(start, window_end)
        if left < right and self.lower_index is not None:
            query = (
                self.lower_index.range_minimum
                if self.direction == "bullish"
                else self.lower_index.range_maximum
            )
            value, position = query(left, right)
            source_index = self._main_index(self.lower_times[position])
            return value, source_index, getattr(self.candles[source_index], "timestamp")
        lower_items = self._lower_window(start, window_end)
        if lower_items:
            source = lower_items[0]
            value = as_decimal(getattr(source, self.extreme_name))
            for item in lower_items[1:]:
                candidate = as_decimal(getattr(item, self.extreme_name))
                if self._better(candidate, value):
                    source = item
                    value = candidate
            source_index = self._main_index(getattr(source, "timestamp"))
            return (
                value,
                source_index,
                getattr(self.candles[source_index], "timestamp"),
            )
        start_index = max(0, bisect_right(self.candle_times, start) - 1)
        end_index = min(
            len(self.candles) - 1,
            max(start_index, bisect_right(self.candle_times, end) - 1),
        )
        source = self.candles[start_index]
        value = as_decimal(getattr(source, self.extreme_name))
        for item in self.candles[start_index + 1 : end_index + 1]:
            candidate = as_decimal(getattr(item, self.extreme_name))
            if self._better(candidate, value):
                source = item
                value = candidate
        return value, int(getattr(source, "index")), getattr(source, "timestamp")

```


### Directional price policy

[`engine/pipeline/direction_policy.py:1-70`](../../../pipeline/direction_policy.py#L1)

<!-- source-excerpt: engine/pipeline/direction_policy.py:1-70 -->
```python
"""Shared, behavior-neutral Bullish/Bearish direction primitives.

This module deliberately contains only price-direction semantics.  It does not
own chronology, lifecycle, numbering, visibility, or trading state.  Keeping
these primitives in one place prevents Bullish/Bearish drift while preserving
the existing algorithms in their owning engines.
"""

from __future__ import annotations

DIRECTION_POLICY_VERSION = "1.0.0"

from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

Direction = Literal["bullish", "bearish"]


@dataclass(frozen=True, slots=True)
class DirectionPolicy:
    direction: Direction
    extreme_attr: Literal["low", "high"]
    opposite_extreme_attr: Literal["high", "low"]
    first_reaction_tag: Literal["RED", "GREEN"]
    context_tag: Literal["GREEN", "RED"]

    @property
    def opposite_direction(self) -> Direction:
        return "bearish" if self.direction == "bullish" else "bullish"

    def strict_cross(self, value: Decimal, level: Decimal) -> bool:
        return value < level if self.direction == "bullish" else value > level

    def better_extreme(self, value: Decimal, current: Decimal) -> bool:
        return value < current if self.direction == "bullish" else value > current

    def choose_extreme(self, left: Decimal, right: Decimal) -> Decimal:
        return min(left, right) if self.direction == "bullish" else max(left, right)

    def confirmation_cross(self, value: Decimal, level: Decimal) -> bool:
        """Reaction confirmation mirror: high>top vs low<bottom.

        ``value`` is the already-selected confirmation-side price.
        """
        return value > level if self.direction == "bullish" else value < level


def policy_for(direction: str) -> DirectionPolicy:
    if direction == "bullish":
        return BULLISH
    if direction == "bearish":
        return BEARISH
    raise ValueError("Direction must be 'bullish' or 'bearish'.")


BULLISH = DirectionPolicy(
    direction="bullish",
    extreme_attr="low",
    opposite_extreme_attr="high",
    first_reaction_tag="RED",
    context_tag="GREEN",
)
BEARISH = DirectionPolicy(
    direction="bearish",
    extreme_attr="high",
    opposite_extreme_attr="low",
    first_reaction_tag="GREEN",
    context_tag="RED",
)
```


### Decimal conversion and time ordering

[`engine/pipeline/core_utils.py:44-53`](../../../pipeline/core_utils.py#L44)

<!-- source-excerpt: engine/pipeline/core_utils.py:44-53 -->
```python
def ordered_naive_datetimes(values: Sequence[datetime]) -> bool:
    """Check whether a search can use bisect without reordering records."""
    return all(type(value) is datetime and value.tzinfo is None for value in values) and all(
        values[index - 1] <= values[index] for index in range(1, len(values))
    )


def as_decimal(value: object) -> Decimal:
    """Preserve Decimal values and normalize other numeric inputs losslessly."""
    return value if isinstance(value, Decimal) else Decimal(str(value))
```


### Native Reaction mapping and confirmation clock

[`engine/pipeline/reaction_engine.py:1185-1209`](../../../pipeline/reaction_engine.py#L1185)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:1185-1209 -->
```python
    def main_index(self, timestamp: datetime, *, clamp: bool = False) -> int:
        """Map an exact lower-timeframe timestamp to its owning main candle."""
        index = bisect.bisect_right(self.times, timestamp) - 1
        if index < 0:
            if clamp:
                return 0
            raise ValueError("Lower-timeframe event precedes the main candles.")
        return index

    def lower_bounds(
        self, start: datetime, end: datetime | None = None
    ) -> tuple[int, int]:
        left = bisect.bisect_left(self.second_times, start)
        right = (
            len(self.seconds)
            if end is None
            else bisect.bisect_left(self.second_times, end)
        )
        return left, right

    def lower_window(
        self, start: datetime, end: datetime | None = None
    ) -> Sequence[Candle]:
        left, right = self.lower_bounds(start, end)
        return self.seconds[left:right]
```

[`engine/pipeline/reaction_engine.py:1257-1302`](../../../pipeline/reaction_engine.py#L1257)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:1257-1302 -->
```python
    def reaction_confirmation(
        self,
        direction: str,
        reaction: object,
        *,
        use_intrabar_start: bool = True,
    ) -> datetime:
        """Return the first strict lower-timeframe Reaction confirmation.

        ``use_intrabar_start=False`` preserves the established A-engine
        chronology contract, which starts its scan at the Break candle open.
        S/E and public Reaction chronology use the exact intrabar start when
        present.
        """
        cache_key = self._reaction_cache_key(
            reaction, direction, use_intrabar_start
        )
        cached = self._confirmation_cache.get(cache_key)
        if cached is not None:
            return cached
        break_index = int(getattr(reaction, "break_idx"))
        break_candle = self.candles[break_index]
        candle_start = getattr(break_candle, "timestamp")
        start = (
            getattr(reaction, "intrabar_start", None) or candle_start
            if use_intrabar_start
            else candle_start
        )
        candle_end = candle_start + self.timeframe
        if start < candle_start or start >= candle_end:
            start = candle_start
        level = _decimal_value(
            getattr(reaction, "box_top" if direction == "bullish" else "box_bottom")
        )
        left, right = self.lower_bounds(start, candle_end)
        field = "high" if direction == "bullish" else "low"
        for position in range(left, right):
            item = self.seconds[position]
            value = _decimal_value(getattr(item, field))
            confirms = value > level if direction == "bullish" else value < level
            if confirms:
                result = getattr(item, "timestamp")
                self._confirmation_cache[cache_key] = result
                return result
        self._confirmation_cache[cache_key] = candle_start
        return candle_start
```


### Input Blue calculation record

[`engine/pipeline/blue_line_detector.py:32-48`](../../../pipeline/blue_line_detector.py#L32)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:32-48 -->
```python
@dataclass(frozen=True, slots=True)
class BlueLine:
    direction: str
    kind: str
    reaction_number: int
    previous_strike_count: int | None
    strike_count: int | None
    fibonacci_level: Decimal | None
    source_index: int
    source_time: datetime
    source_extreme: Decimal
    broken_level: Decimal | None
    line_price: Decimal
    start_time: datetime
    end_time: datetime
    calculation_valid: bool = True
    behavior_internal: bool = False
```

## Verification evidence

| Check | Result |
| --- | --- |
| Focused A, chronology, Blue, S, audit and regime tests | PASS, 74 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both local References |
| Four-row Bridge option probe in both directions | PASS with S enabled. Existing KeyError reproduced with S disabled. |
| Full historical RAW parity against an independent-language implementation | NOT RUN |
