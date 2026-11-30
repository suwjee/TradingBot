---
title: Blue Line foundations and shared rules
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - blue-line-foundations
  - bullish
  - bearish
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T16:57:44+03:30
last_modified_at: 2026-11-30T17:00:50+03:30
---

# Blue Line foundations and shared rules

This independent-language extraction defines the shared vocabulary required to reconstruct Blue Lines. It describes the live `engine` implementation at the cited checkout. The [specialized companion](blue-specialized-rules.md) specifies how those shared definitions produce Scale and Reset Blue Lines in both directions. Read the [Reaction foundations](../reaction/reaction-foundations.md) for the full OHLC, Box, RAW and time primitives and the [specialized Reaction rules](../reaction/reaction-specialized-rules.md) for the owner stream.

The owning implementation is [blue_line_detector.py](../../../pipeline/blue_line_detector.py). Its inputs are authoritative same-direction Reactions and Resets plus MarketChronology. In this document Blue Line means the engine object with kind `scale` or `reset`. The Blue labels of S and E belong to those behavior families.

## 1. Inputs defined from first principles

| Input | Required meaning |
| --- | --- |
| Main candle | Analysis-timeframe candle with positional `index`, opening `timestamp`, immutable market color `tag` and Decimal OHLC. Candle bodies and extremes are distinct. |
| Lower candle | Supplied normalized RAW row. Its timestamp represents the available input resolution. A name such as `second` in the implementation can refer to a coarser supplied row. |
| Direction | `bullish` or `bearish`. The same native market color classification is used in both. |
| Reaction | Confirmed structure carrying `first_idx`, `break_idx`, `mode`, directional Box edges and optional `anchor_value`, `leg_boundary_value` and `intrabar_start`. The detector determines the stream and order. |
| Reset | Event carrying its main `index`, `broken_level`, owner `from_first_idx` and optional exact lower time. The source record is supplied by the Reaction engine. |
| Market chronology | Main and lower series, configured analysis duration, lower interval bounds, mapping of lower timestamps to main positions and direction-aware confirmation clock. |
| Market candle color | Native `GREEN` when `Close >= Open`, otherwise `RED`. Thus a doji is GREEN. Blue compares a main tag via `str(tag).upper()`. |

The detector builds a dictionary keyed by main index and expects all required source candles to exist. A missing required index raises `ValueError`. Reaction input order supplies the 1-based `reaction_number`. Reset rows are grouped by the Reaction's `first_idx` via `from_first_idx`, preserving their supplied order inside each group. An event whose owner is absent from the input Reaction sequence does not enter the per-Reaction Blue emission loop. The source search, time conversion and role contracts remain those of the Engine. [Blue cycle](../../../pipeline/blue_line_detector.py#L333) · [Market chronology](../../../pipeline/reaction_engine.py#L1132)

## 2. Directional primitives and price ownership

| Operation | Bullish | Bearish |
| --- | --- | --- |
| Semantic extreme of a main or lower candle | Low | High |
| New directional penetration of level `L` | `Low < L` | `High > L` |
| Better eligible semantic extreme | Lower Low | Higher High |
| Reaction confirmation of a fixed Box edge | `High > BoxTop` | `Low < BoxBottom` |
| Color that can confirm a pending scale strike | GREEN | RED |
| Previous Reaction's opposite edge for a normal scale reference | BoxBottom | BoxTop |

Equality neither penetrates a threshold nor replaces a pending extreme. When a minimum or maximum scan sees equal eligible prices, the first eligible row supplies the chosen evidence unless a branch explicitly selects another order. Direction selects fields and comparison operators. It does not transform the source candle's recorded market color.

The native detector performs Decimal arithmetic. `FIBONACCI_RATIO` is exactly `Decimal("0.618")`. The current code converts its market/record prices using `Decimal` inside the Blue module, with the Bridge already normalizing market prices as Decimal. Preserve the arithmetic order and existing Decimal context for division and output. A rewrite should represent exact source extrema and serialized decimal strings with the same observable meaning. [Shared directional policy](../../../pipeline/direction_policy.py) · [Blue constant and records](../../../pipeline/blue_line_detector.py#L21)

### Three different prices

| Field | Meaning |
| --- | --- |
| `source_extreme` | Semantic proof level of the Blue. It is the decisive strike extreme for Scale and the Reset candle's directional extreme for Reset. A strict stop uses this value. For Scale, a lower RAW timestamp can prove it while its owner remains a main candle. |
| `line_price` | Drawing price computed from the complete source main candle's range. The fraction depends on the Blue kind. It can differ from `source_extreme`. |
| `broken_level` | Upstream Reaction Reset level copied to a Reset Blue. It identifies what was crossed to form the Reset and differs in role from the new Blue's own stop level. Scale leaves it empty. |

A future implementation should carry all three values and their provenance through the type system. The same applies to the source main time, actual event time and drawing endpoints.

## 3. Time windows and evidence

| Clock or window | Meaning |
| --- | --- |
| Source main index and timestamp | Identifies the main candle carrying the selected strike or Reset. This main timestamp anchors the drawing even when the decisive price was proven by a finer row. |
| Reaction First through Break | Inclusive range of main positions examined by strike counting. For the Break position the eligible extreme comes only from the available lower prefix. |
| Lower interval | A query such as `[start, end)` uses an inclusive opening timestamp and exclusive cutoff. It can be further capped by a condition at the confirmation row. |
| Exact confirmation prefix | Available Break lower rows through the Reaction confirmation time, including the decisive lower row as applicable. Later lower prices do not enter the strike extreme. |
| Native Blue geometry | Both kinds draw from `source_time - timeframe` through `source_time + timeframe`. These endpoints are offsets, including when a neighboring candle is missing. |
| Formation clock | Calculation consumers resolve this from Reaction Break or from a strict crossing of the Reset's broken level. The optional public projection has its own evidence contract. |
| Stop clock | Earliest applicable strict adverse crossing of the Blue `source_extreme` after the consumer's scan boundary. A main candle and a finer event timestamp can both be retained. |

`MarketChronology.reaction_confirmation` returns the matching lower confirmation or its native main-time fallback. The Scale strike implementation uses that returned time to bound the available prefix. The extra pending-strike resolver still requires a strict lower breakout or breakdown to complete the fallback. A missing Break prefix supplies no candidate extreme for the Break position. A and S read existing chronology with their own explicitly documented confirmation start and fallback policies. [Confirmation clock](../../../pipeline/reaction_engine.py#L1257) · [Specialized clocks](blue-specialized-rules.md#7-consumer-formation-and-stop-clocks)

## 4. General record and ordering contracts

| Record or state | Fields and use |
| --- | --- |
| `ScaleStrike` | Frozen record of `source_index`, `source_time`, `extreme`. A pending strike is a candidate until its confirmation occurs. |
| `BlueLine` identity and kind | Frozen output record with `direction`, `kind`, 1-based `reaction_number` and source index/time. The owning Reaction ordinal is not the index in the filtered public Blue list. |
| Scale attributes | `previous_strike_count`, `strike_count`, `fibonacci_level`. Reset has null in these fields. |
| Geometry and provenance | `source_index`, `source_time`, `source_extreme`, nullable `broken_level`, `line_price`, `start_time`, `end_time`. |
| Calculation and visibility flags | `calculation_valid` and `behavior_internal`. Defaults are True and False. The calculation ledger can contain evidence later excluded from publication. |
| A's `BlueState` | Consumer ledger adds its own ordinal, formation index/time, nullable stop index/time/event time, stop level and nullable stop event extreme. This is a separate record owned by A. |

Blue emission follows Reaction scan order and the per-Reaction Scale-before-Reset rule. A independently sorts the full supplied Blue calculation ledger by `(reaction_number, source_time, kind)` before assigning its own 1-based Blue ordinals. Internal/invalid flags do not renumber the source `reaction_number`. The public gate keeps the lines with `calculation_valid and not behavior_internal`.

The native Blue stop-validity helper `_stops_on_index` scans full main candles across an inclusive index interval. It starts at the provided position clamped to zero and returns true only when the first strict adverse cross occurs at the requested last index. The A consumer's first-crossing search separately queries lower chronology over its supplied window. These two operations answer different questions. [Main stop helper](../../../pipeline/blue_line_detector.py#L62) · [A ledger record](../../../pipeline/a_zone_detector.py#L26) · [A chronological crossing](../../../pipeline/a_zone_detector.py#L129)

## 5. Source appendix

The code below is reproduced from the live Engine and preserves source text with Markdown line-ending normalization. Together with the [specialized appendix](blue-specialized-rules.md#11-source-appendix), it covers every line of the current Blue owner and the immediate reusable interfaces.

### Source identities

| Live source | SHA-256 of file bytes |
| --- | --- |
| [`engine/pipeline/a_zone_detector.py`](../../../pipeline/a_zone_detector.py) | `a77c57d1c2e148461e5c9a5f1f9ea569a1a66c64e5b97b08380ec0d6a16d8593` |
| [`engine/pipeline/blue_line_detector.py`](../../../pipeline/blue_line_detector.py) | `0171a1bfc48bc40b3b82781ac935614b75905a740e69b703ef3654d897d76df5` |
| [`engine/pipeline/core_utils.py`](../../../pipeline/core_utils.py) | `f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0` |
| [`engine/pipeline/direction_policy.py`](../../../pipeline/direction_policy.py) | `a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea` |
| [`engine/pipeline/reaction_engine.py`](../../../pipeline/reaction_engine.py) | `0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066` |

### Native Blue records, constants and strict main-candle stop evidence

[`engine/pipeline/blue_line_detector.py:1-77`](../../../pipeline/blue_line_detector.py#L1)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:1-77 -->
```python
"""Blue Line calculation over authoritative Reaction output.

Owns Scale and Reset Blue detection, strike/spacing state, Blue stop validity,
and the distinction between calculation state and public Blue visibility. It
does not decide A/S/E lifecycle ownership.
"""

from __future__ import annotations

from collections.abc import Iterable
from copy import copy
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Sequence

from core_utils import ChronologicalContainmentIndex
from direction_policy import policy_for


BLUE_LINE_VERSION = "2.4.1"
FIBONACCI_RATIO = Decimal("0.618")


@dataclass(frozen=True, slots=True)
class ScaleStrike:
    source_index: int
    source_time: datetime
    extreme: Decimal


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


def _is_color(candle: object, color: str) -> bool:
    return str(getattr(candle, "tag")).upper() == color


def _main_candle(candles_by_index: dict[int, object], index: int) -> object:
    try:
        return candles_by_index[index]
    except KeyError as exc:
        raise ValueError(f"Missing main candle index {index}.") from exc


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


### Public Blue list predicate

[`engine/pipeline/blue_line_detector.py:517-525`](../../../pipeline/blue_line_detector.py#L517)

<!-- source-excerpt: engine/pipeline/blue_line_detector.py:517-525 -->
```python
def public_blue_lines(lines: Sequence[BlueLine]) -> list[BlueLine]:
    """Return only calculation-valid, public Blue Lines for serialization."""
    return [
        line
        for line in lines
        if bool(getattr(line, "calculation_valid", True))
        and not bool(getattr(line, "behavior_internal", False))
    ]

```


### Direction and opposite price fields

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


### Decimal values and bounded chronological containment

[`engine/pipeline/core_utils.py:17-41`](../../../pipeline/core_utils.py#L17)

<!-- source-excerpt: engine/pipeline/core_utils.py:17-41 -->
```python
class ChronologicalContainmentIndex(Generic[_Payload]):
    """Find enclosing intervals with a strict start and inclusive end."""

    def __init__(self, intervals: Iterable[tuple[datetime, datetime, _Payload]]) -> None:
        self._runs: list[tuple[list[datetime], list[datetime], list[_Payload]]] = []
        starts: list[datetime] = []
        ends: list[datetime] = []
        payloads: list[_Payload] = []
        for start, end, payload in intervals:
            # Keep chronological runs separate to preserve the caller's order.
            if starts and (start < starts[-1] or end < ends[-1]):
                self._runs.append((starts, ends, payloads))
                starts, ends, payloads = [], [], []
            starts.append(start)
            ends.append(end)
            payloads.append(payload)
        if starts:
            self._runs.append((starts, ends, payloads))

    def enclosing(self, start: datetime, end: datetime) -> Iterator[_Payload]:
        for starts, ends, payloads in self._runs:
            stop = bisect_left(starts, start)
            first = bisect_left(ends, end, 0, stop)
            for position in range(first, stop):
                yield payloads[position]
```

[`engine/pipeline/core_utils.py:51-53`](../../../pipeline/core_utils.py#L51)

<!-- source-excerpt: engine/pipeline/core_utils.py:51-53 -->
```python
def as_decimal(value: object) -> Decimal:
    """Preserve Decimal values and normalize other numeric inputs losslessly."""
    return value if isinstance(value, Decimal) else Decimal(str(value))
```


### Candle, Reset and confirmation primitives

[`engine/pipeline/reaction_engine.py:34-43`](../../../pipeline/reaction_engine.py#L34)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:34-43 -->
```python
@dataclass(frozen=True, slots=True)
class Candle:
    index: int
    timestamp: datetime
    display_time: str
    tag: str
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
```

[`engine/pipeline/reaction_engine.py:74-80`](../../../pipeline/reaction_engine.py#L74)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:74-80 -->
```python
@dataclass(frozen=True, slots=True)
class ResetEvent:
    index: int
    display_time: str
    second_time: str | None
    broken_level: Decimal
    from_first_idx: int
```

[`engine/pipeline/reaction_engine.py:138-140`](../../../pipeline/reaction_engine.py#L138)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:138-140 -->
```python
def classify_candle_color(open_price: Decimal, close_price: Decimal) -> str:
    """Match Lightweight Charts: Open <= Close is an up/green candle."""
    return "GREEN" if open_price <= close_price else "RED"
```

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


### Blue state record owned by A

[`engine/pipeline/a_zone_detector.py:25-35`](../../../pipeline/a_zone_detector.py#L25)

<!-- source-excerpt: engine/pipeline/a_zone_detector.py:25-35 -->
```python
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
```

## Verification evidence

| Check | Result |
| --- | --- |
| Focused Blue, A, S, Reaction ownership and bootstrap tests | PASS, 30 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both local References |
| Full historical RAW parity against an independent-language implementation | NOT RUN |
