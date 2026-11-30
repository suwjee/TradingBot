---
title: Reaction foundations and shared algorithms
document_role: evidence
lifecycle: historical
owner: engine
scope:
  - reaction-foundations
  - bullish
  - bearish
source_commit: eb43ea730e82f4002ab51b214a7775b8afd4d160
created_at: 2026-11-30T16:43:29+03:30
last_modified_at: 2026-11-30T22:46:53+03:30
---

# Reaction foundations and shared algorithms

This source extraction records the shared definitions needed to express Bullish and Bearish Reaction rules in the independent indicator and Engine language project. It records the executable contract at the cited checkout. The [specialized companion](reaction-specialized-rules.md) applies these definitions to candidate selection, continuation, publication and consumers. Use [the project authority order](../../../../AGENTS.md) when intended semantics and executable behavior differ.

The input construction, price predicates and ownership records below are shared vocabulary. Individual Reaction branches choose which data, reference level, search window and ordering policy to use. In particular, a Reset level, Mode A outer boundary and Order stop can have different values and owners.

## 1. Data from first principles

| Concept | Source-backed meaning |
| --- | --- |
| RAW row | A supplied market sample with epoch-second `time` and prices `open`, `high`, `low`, `close`. Its effective resolution is the input resolution. An array named `seconds` can therefore contain five-second rows. |
| Open and Close | The first and last prices represented by a sampled candle. Aggregation takes Open from the first contributing row and Close from the last. |
| High and Low | The highest and lowest represented prices in a candle. Aggregation takes the maximum High and minimum Low of its contributing rows. OHLC provides price extrema and can leave the order of intrabar events unresolved. |
| Native candle | `Candle(index, timestamp, display_time, tag, open, high, low, close)`. The engine candle is an immutable record. Its index is positional within its own series. Main and lower indexes are distinct. |
| Main candle | A candle at the requested analysis timeframe. It provides coarse color, candidate and crossing gates. |
| Lower candle | A distinct supplied RAW timestamp after same-timestamp aggregation. Lower chronology is used where a branch requires a finer crossing or precedence decision. |
| Source candle | The main candle that owns a level or role. Two edges of a Box can belong to different source candles. A physical lower row can prove a price and still project to the owning main index and time. |
| Confirmed and mutable input | A live bucket can still change while another RAW row belongs to it. The current final main or lower bucket is excluded from its respective settled count until a later bucket starts. |

Candle data is read from the physical RAW supplied to Engine. The CLI strips a leading UTF-8 BOM, then calls `json.loads(..., parse_float=Decimal)`. The live decoder uses the same price parsing. The shared conversion returns an existing Decimal unchanged and otherwise uses `Decimal(str(value))`. Keep the observed Decimal representation as well as its numeric value where prices are serialized with `str`. The bucket cache is keyed by the input type and value. A later equal value with a different representation can therefore reuse the first normalized representation for that key.

The RAW aggregation operation consumes rows in supplied order. At an equal source timestamp, retain the first Open, update High and Low and replace the Close. At analysis duration `T` the main bucket key is `floor(epoch / T) * T`. The same OHLC fold applies to the main bucket. Empty time slots supply no candle or positional index. At `T = 1` the pipeline uses the lower list as the main list. Live staging validates positive whole timestamps and nondecreasing order before committing a batch. Its input append protocol also verifies the RAW prefix and, for delta input, the base digest and expected complete digest.

Input validity differs by boundary. The fold itself assumes the provided keys and order. A replacement should not attribute broader validation to this function. Timeframe compatibility and RAW identity are enforced at their calling boundaries. [Aggregation and live buckets](../../../bridge/trading_pipeline.py#L143) · [RAW loading](../../../bridge/trading_pipeline.py#L2015) · [Live input](../../../bridge/live_pipeline.py#L81)

## 2. Candle color, direction and roles

```text
MarketColor(c) =
    GREEN if c.close >= c.open
    RED   if c.close <  c.open
```

A doji is GREEN. The same market tag applies in both directions. Color is stored separately from roles. A candle can be a Break of one structure and a First of another when the specialized continuation rules permit it.

| Term | Definition |
| --- | --- |
| Context | The preceding candle or contiguous color run that a branch uses to seed its candidate. A terminating candle is outside a contiguous run. |
| First | The source/start candle of a Reaction candidate. Its positional identity is separate from the source of a Box edge and the candle that confirms it. The ordinary First-color rule is FirstRed in Bullish and FirstGreen in Bearish. |
| Breakout and breakdown | A breakout is a strict High crossing above a reference level. A breakdown is a strict Low crossing below it. In Reaction the reference is the fixed confirmation edge. |
| Break | The main candle assigned by detection when the fixed confirmation edge is strictly crossed. Its opening time and the exact lower confirmation event can differ. |
| Anchor | An optional selected candle that supplies structural ownership or a level. Its meaning depends on branch and origin, for example an ordinary scan anchor or an inherited leg boundary. An Anchor and First can be adjacent. |
| Leg | A directional search and ownership interval. A Mode A candidate starts a leg or a same-direction search after Reset. Mode B continues a confirmed leg. This vocabulary is distinct from an independent PH/PL trend regime or a downstream matching-behavior leg. |
| Leg boundary | The fixed outer level relevant to a candidate's starting route. Bullish uses a floor and Bearish a ceiling. It can be carried as `leg_boundary_value` or as an Anchor level, depending on the specialized route. |
| Leg start and end evidence | Track the opening search boundary, optional Anchor, first accepted Mode A, subsequent Mode B results and the Reset or regime boundary that ends that continuation. The native Reaction result exposes these through mode, source and event records. A standalone leg start/end interval is not a native Reaction output shape. |
| Reset | A strict adverse crossing of a confirmed Reaction's active opposite edge. Its event owns the previous Reaction's First index and reopens same-direction search. |
| Invalidation | Loss of an unconfirmed candidate's outer ownership. The waiting draft can be discarded without publishing a Reset of a confirmed Reaction. |

The directional adapter keeps chronology and identities invariant. Its internal OHLC reflection is `(Open, High, Low, Close) → (-Open, -Low, -High, -Close)`. It swaps the internal GREEN/RED tags and inverts level signs using exact Decimal operations. It does not recalculate or modify the original market color. Reflection swaps Box top and bottom values and their respective source indexes/times, mirrors Anchor and leg levels, and retains First, Break, mode and applicable provenance. The reflected lower index maps first-less to original first-greater at the negated threshold and vice versa. [Direction primitives](../../../pipeline/direction_policy.py) · [Price reflection](../../../pipeline/reaction_engine.py#L642)

## 3. Box geometry and price predicates

A Box consists of two price edges and a provenance record for each edge. `BoxTop` always means a High-side price and `BoxBottom` a Low-side price, including in Bearish mode. The directional meaning of these edges changes.

| Operation or field | Bullish | Bearish |
| --- | --- | --- |
| Standard context color | GREEN | RED |
| Standard First color | RED | GREEN |
| Fixed confirmation edge | BoxTop, initialized from an eligible High and retained during candidate scanning | BoxBottom, initialized from an eligible Low and retained during candidate scanning |
| Opposite edge | BoxBottom, can move on a strictly lower eligible Low | BoxTop, can move on a strictly higher eligible High |
| Strict confirmation | `price_bar.high > box_top` | `price_bar.low < box_bottom` |
| Strict adverse crossing of explicit level `L` | `price_bar.low < L` | `price_bar.high > L` |
| Mode A invalidation level | The effective leg floor chosen by the branch | The effective leg ceiling chosen by the branch |
| Ordinary confirmed Reset level | Previous BoxBottom | Previous BoxTop |
| Better running confirmation-side extreme | Strictly higher High | Strictly lower Low |

A strict predicate excludes equality. Other events, such as a First surviving an outer-level eligibility test or an Internal box touching an outer edge, have their own inclusive predicates. A directional utility takes an already selected price field and compares it with a level. Using the wrong field can reverse the meaning even with the right operator.

An `argmin` or `argmax` returns both the value and the owning position. Equal price values ordinarily retain the earliest eligible row because the owner moves only on a strict improvement. The detector's green-run scan also resolves equal Highs to the earlier source even though it scans backward. The reflected version retains the corresponding earlier Low. Some input representation rules are determined before an extremum is taken.

```text
RangeLow(rows, start, end_exclusive) =
    argmin by (row.low, row.position)

RangeHigh(rows, start, end_exclusive) =
    argmin by (-row.high, row.position)

FirstStrictBelow(rows, start, end_exclusive, level) =
    earliest position where row.low < level, or None

FirstStrictAbove(rows, start, end_exclusive, level) =
    earliest position where row.high > level, or None
```

The executable range implementation is an index over the data, not a new definition of the predicates. Its nodes hold min Low, max High and owner positions. It prunes a node only when the predicate cannot succeed anywhere inside it, then searches left before right. Main-candle detector extrema use inclusive end indexes and adapt them to a half-open indexed query for longer ranges. The short-range endpoint behavior and strict tie policy are preserved by existing tests. Live index updates replace the dirty suffix, repair ancestors and discard cached evidence as required by the update. [Range implementation](../../../pipeline/reaction_engine.py#L886) · [Primitive tests](../../../tests/unit/test_main_range_index.py)

## 4. Time, windows and event evidence

| Concept | Executable contract |
| --- | --- |
| Physical input time | Integer epoch seconds. Raw timestamp, local calendar conversion and elapsed duration have distinct roles. |
| Engine datetime and display | Bridge converts epoch using Asia/Tehran and strips the timezone from the resulting local datetime. Its display form has seconds. Native JSON returns epoch seconds for relevant main indexes and times. |
| Analysis duration | `MarketChronology` receives the configured analysis timeframe. `DetectorBase` separately infers its duration from the first two actual main timestamps and uses one second for a single main candle. One must preserve this observed distinction when analyzing gaps. |
| Main calculation indices | Detector start and end are inclusive. Full supplied RAW normally backs the calculation. The visible from/to range is bucket-aligned and projected afterward. A Chart route that supplies physically clipped RAW can only calculate from that supplied subset. |
| Lower window | Uses an inclusive lower bound and exclusive upper bound unless the branch expressly includes a decisive row or both endpoints. `bisect_left` resolves ordinary bounds. |
| RAW-to-main owner | Select the last main opening time at or before the lower timestamp. The next actual opening limits that owner's interval when present. Reject an owner outside the detector bounds. |
| Crossing evidence | Record whether the predicate was proven by a supplied lower row or evaluated through the main-candle gate and allowed fallback. A positional tie in one lower OHLC candle is resolved by the applicable Engine precedence. |
| Confirmation time vs. Break time | `reaction_confirmation` scans the Break interval, honoring an in-range intrabar start unless the caller chooses the Break open. Its native fallback is the main opening time. The optional Bridge only emits an exact event when the matching supplied row proves the strict crossing in horizon. |
| Reset time vs. Reset main index | `ResetEvent.second_time` is nullable. Internal chronology can use the main display time as fallback. The optional exact Reset output remains nullable and is based on stored evidence. |

When two predicates compete in one main candle, search the same eligible lower interval for each. Compare the first proven positions. A strict adverse crossing owns a true same-position tie in the Reaction/Reset races. In these races, when the main candle qualifies for both predicates and lower evidence proves neither, the adverse branch owns the outcome. Apply a branch's own fallback when only one condition qualifies. A same-Break remainder begins strictly later than the exact confirmation time, which the Python implementation expresses with a one-microsecond lower-bound offset. That offset distinguishes endpoints within the available timestamp model and does not invent a subsecond market observation.

Separate the two common measurements around a Break:

1. The exact-confirmation prefix used for an existing Box ends at the decisive lower row, including that row where specified.
2. The check for Reset in the remainder starts strictly after the decisive row. Only after the handoff passes may a future candidate use the whole Break candle.

Window operations can be implemented once in the new language. Each specialized rule must still state its start, end, known-at boundary, comparison and fallback. [Time and crossing owners](../../../pipeline/reaction_engine.py#L1132) · [Bridge time parsing](../../../bridge/trading_pipeline.py#L103)

## 5. Native data contracts

| Record | Fields and interpretation |
| --- | --- |
| `Candidate` | `first_idx`, `first_time`; top and bottom price, source index and source time; `mode`; optional `anchor_idx`, `anchor_value`, `leg_boundary_value`; optional `break_idx`, `break_time`, `intrabar_start`. Break fields are absent for an open draft. |
| Candidate gate provenance | `cross_direction_origin`, `cross_direction_chain_owner`, `order_gate_decision` document how a Reaction-like record was obtained. They do not create canonical membership by themselves. |
| Candidate behavior metadata | `behavior_public_number`, `behavior_public_box_top`, `behavior_public_box_bottom`, `behavior_confirmation_time`, `behavior_first_time`, `behavior_internal`. These are downstream metadata associated with an accepted native result. |
| `ResetEvent` | Main `index` and `display_time`, optional exact lower `second_time`, Decimal `broken_level`, `from_first_idx`. |
| `IntrabarAnalysis` | The decisive lower row `event_second`, exact opposite `extreme` and its main `extreme_source`. |
| `DetectionResult` | Direction, ordered Reaction sequence, ordered Reset sequence and inclusive detection bounds. |
| Physical identity | `(FirstIndex, BreakIndex)`. Direction is carried by its owning stream. Public count/ordinal, display time, Anchor and regime offsets serve different purposes. |

Source time and confirmation time both survive an extraction. Keep the source index alongside the price when copying a level. Copying a candidate for publication or preview should also preserve any scalar or optional metadata the consumer relies on.

## 6. Regime and calculation boundaries

The Engine can build a physically independent regime with a main interval `[start, stop)` and corresponding RAW interval. New local indexes start at zero. Output is translated to original input indexes using the segment offset. The reversal boundary candle belongs to the incoming segment. The closed segment's end is exclusive in calculation, while output metadata exposes the boundary time. Nested selected ranges and preserved missing-index sentinels retain their existing contracts.

The same data can be exposed through an indexed window in the current Bridge. Its strict-crossing searches clamp the local query and translate the returned absolute position into local coordinates. Extrema require a valid nonempty local interval. Live closed-prefix reuse and its conditions are covered in the [specialized companion](reaction-specialized-rules.md).

## 7. Rules a replacement can reuse

| Primitive | Inputs and result |
| --- | --- |
| Normalize and bucket RAW | Ordered rows and timeframe → lower and main candles with exact prices and stable source ownership. |
| Assign market color | Open and Close → GREEN or RED, with equality GREEN. |
| Apply direction policy | Direction and a named price field → strict confirmation/adverse predicate and best-extreme comparator. |
| Compute bounded extrema and crossings | Source series, interval, field, level → price and owner or earliest proven crossing. |
| Resolve competing evidence | Qualified main predicates, bounded lower chronology, tie and fallback policy → ordered decision and available evidence. |
| Project physical events | Exact event with possible owner mapping → main index, main time and nullable lower event time. |
| Reflect geometry | Original OHLC, tags and edge provenance → internal reflected view with reversible price mapping. |
| Partition market input | Main range and raw boundaries → independent local input plus an index offset. |

The first-principles operations above are sufficient to state structure rules with stable provenance and deterministic chronology. Candidate eligibility, order of route selection and lifecycle exceptions are detailed in the [specialized companion](reaction-specialized-rules.md).

## 8. Source appendix

The excerpts below are exact live text with line endings normalized for Markdown. Their source paths and line ranges identify the original owners. Together with the companion's Reaction excerpts, they cover the entire current `reaction_engine.py`. Adjacent interfaces are excerpted where they participate in its observable contract.

### Source identities

| Live source | SHA-256 of the file bytes |
| --- | --- |
| [`engine/bridge/live_pipeline.py`](../../../bridge/live_pipeline.py) | `682ac1ced42c41bdab93c7f18c070b089d0fb414ea3d532a4e4e38028eb6c455` |
| [`engine/bridge/trading_pipeline.py`](../../../bridge/trading_pipeline.py) | `cf2a1570e14181f170155a33dab00dc63725c7dda1d21e7ee068136194a62689` |
| [`engine/pipeline/core_utils.py`](../../../pipeline/core_utils.py) | `f0764f52943ed3a9b02e90183196f4cabcbcc99217480e063a271cb56c1d4fd0` |
| [`engine/pipeline/direction_policy.py`](../../../pipeline/direction_policy.py) | `a27ac63c2f066311c9381e2ead6fb44f0789f423a37b465da65c80e6329397ea` |
| [`engine/pipeline/reaction_engine.py`](../../../pipeline/reaction_engine.py) | `0b37fbf91a0f2cdd65fec85eee6c39095e835bc928a98c657f1fe808e204b066` |

### Native module setup and data records

[`engine/pipeline/reaction_engine.py:1-99`](../../../pipeline/reaction_engine.py#L1)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:1-99 -->
```python
"""Authoritative Reaction geometry and shared market chronology.

Owns candle semantics, Bullish/Bearish Reaction and Reset detection, exact
lower-timeframe chronology, canonical Order-stop geometry, and
Internal-Reaction classification. It does not decide Blue/A/S/E/StopAll
visibility or lifecycle priority.
"""

from __future__ import annotations

import bisect
from array import array
from collections import OrderedDict
from copy import copy
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from decimal import Decimal
from operator import ge, le
from typing import Iterable, Sequence

from core_utils import ChronologicalContainmentIndex, as_decimal as _decimal_value
from direction_policy import policy_for


REACTION_ENGINE_VERSION = "9.9.1"
REACTION_ENGINE_IMPLEMENTATION_VERSION = "9.13.4"
REACTION_ENGINE_LAST_MODIFIED = "2026-11-20T22:06:11+03:30"

_ORDER_GATE_CACHE_MAX_ENTRIES = 32_768
_LIVE_CROSSING_CACHE_MAX_ENTRIES = 16_384

_SEQUENCE_TIME_INDEXES: dict[int, tuple[Sequence[Candle], list[datetime]]] = {}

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


@dataclass(slots=True)
class Candidate:
    first_idx: int
    first_time: str
    box_top_source_idx: int
    box_top_source_time: str
    box_top: Decimal
    box_bottom_source_idx: int
    box_bottom_source_time: str
    box_bottom: Decimal
    mode: str
    anchor_idx: int | None = None
    anchor_value: Decimal | None = None
    leg_boundary_value: Decimal | None = None
    break_idx: int | None = None
    break_time: str | None = None
    intrabar_start: datetime | None = None
    cross_direction_origin: bool = False
    cross_direction_chain_owner: bool = False
    order_gate_decision: str | None = None
    behavior_public_number: int | None = None
    behavior_public_box_top: Decimal | None = None
    behavior_public_box_bottom: Decimal | None = None
    behavior_confirmation_time: datetime | None = None
    behavior_first_time: datetime | None = None
    behavior_internal: bool = False


@dataclass(frozen=True, slots=True)
class ResetEvent:
    index: int
    display_time: str
    second_time: str | None
    broken_level: Decimal
    from_first_idx: int


@dataclass(frozen=True, slots=True)
class IntrabarAnalysis:
    event_second: Candle
    extreme: Decimal
    extreme_source: Candle


@dataclass(frozen=True, slots=True)
class DetectionResult:
    direction: str
    reactions: list[Candidate]
    resets: list[ResetEvent]
    start_index: int
    end_index: int


@dataclass(slots=True)
```


### Market color, shared candle access and range extrema

[`engine/pipeline/reaction_engine.py:138-234`](../../../pipeline/reaction_engine.py#L138)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:138-234 -->
```python
def classify_candle_color(open_price: Decimal, close_price: Decimal) -> str:
    """Match Lightweight Charts: Open <= Close is an up/green candle."""
    return "GREEN" if open_price <= close_price else "RED"


def opposite_direction(direction: str) -> str:
    """Return the exact Bullish/Bearish mirror direction."""
    return policy_for(direction).opposite_direction


class DetectorBase:
    def __init__(
        self,
        candles: Sequence[Candle],
        one_second_candles: Sequence[Candle],
        start_index: int,
        end_index: int,
    ) -> None:
        self.candles = candles
        self.seconds = one_second_candles
        self.start_index = start_index
        self.end_index = end_index
        self.main_times = self._shared_time_index(candles)
        self.second_times = self._shared_time_index(one_second_candles)
        self.lower_index = shared_lower_timeframe_index(one_second_candles)
        self._reaction_break_index_cache: dict[str, tuple[int, list[int]]] = {}

        if len(candles) > 1:
            self.timeframe = candles[1].timestamp - candles[0].timestamp
        else:
            self.timeframe = timedelta(seconds=1)

        if self.timeframe.total_seconds() <= 0:
            raise ValueError("Main timeframe must be positive.")

    @staticmethod
    def _shared_time_index(candles: Sequence[Candle]) -> list[datetime]:
        """Build one immutable-source timestamp index per calculation process."""
        key = id(candles)
        cached = _SEQUENCE_TIME_INDEXES.get(key)
        if cached is not None and cached[0] is candles:
            return cached[1]
        times = [candle.timestamp for candle in candles]
        _SEQUENCE_TIME_INDEXES[key] = (candles, times)
        return times

    def seconds_between(self, start: datetime, end: datetime) -> Iterable[Candle]:
        left = bisect.bisect_left(self.second_times, start)
        right = bisect.bisect_left(self.second_times, end)
        return (self.seconds[index] for index in range(left, right))

    def main_source_for_time(self, timestamp: datetime) -> Candle | None:
        position = bisect.bisect_right(self.main_times, timestamp) - 1
        if position < self.start_index or position > self.end_index:
            return None
        end = (
            self.candles[position + 1].timestamp
            if position + 1 < len(self.candles)
            else self.candles[position].timestamp + self.timeframe
        )
        if timestamp < end:
            return self.candles[position]
        return None

    def minimum_low(self, start_index: int, end_index: int) -> tuple[Decimal, Candle]:
        if end_index - start_index >= 16:
            if isinstance(self.candles, _ReflectedCandles):
                value, position = shared_lower_timeframe_index(self.candles.source).range_maximum(start_index, end_index + 1)
                value = value.copy_negate()
            else:
                value, position = shared_lower_timeframe_index(self.candles).range_minimum(start_index, end_index + 1)
            return value, self.candles[position]
        source = self.candles[start_index]
        candles = self.candles
        for index in range(start_index + 1, end_index + 1):
            candle = candles[index]
            if candle.low < source.low:
                source = candle
        return source.low, source

    def maximum_high(self, start_index: int, end_index: int) -> tuple[Decimal, Candle]:
        if end_index - start_index >= 16:
            if isinstance(self.candles, _ReflectedCandles):
                value, position = shared_lower_timeframe_index(self.candles.source).range_minimum(start_index, end_index + 1)
                value = value.copy_negate()
            else:
                value, position = shared_lower_timeframe_index(self.candles).range_maximum(start_index, end_index + 1)
            return value, self.candles[position]
        source = self.candles[start_index]
        candles = self.candles
        for index in range(start_index + 1, end_index + 1):
            candle = candles[index]
            if candle.high > source.high:
                source = candle
        return source.high, source


```


### Reversible candle, geometry and lower input reflection

[`engine/pipeline/reaction_engine.py:642-727`](../../../pipeline/reaction_engine.py#L642)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:642-727 -->
```python
def mirror_candle(candle: Candle) -> Candle:
    """Internal coordinate/role adapter; never reclassify a market candle here.

    Input dojis are GREEN in both market directions, matching the chart.
    Swapping that tag inside the Bullish reference makes its RED/FirstRed
    branch implement the original GREEN/FirstGreen Bearish branch. This is
    not permission to treat a market doji as RED or emit a changed chart color.
    """
    return Candle(
        index=candle.index,
        timestamp=candle.timestamp,
        display_time=candle.display_time,
        tag={"GREEN": "RED", "RED": "GREEN"}.get(candle.tag, candle.tag),
        open=candle.open.copy_negate(),
        high=candle.low.copy_negate(),
        low=candle.high.copy_negate(),
        close=candle.close.copy_negate(),
    )


def mirror_candidate(candidate: Candidate | None) -> Candidate | None:
    """Mirror geometry while preserving invariant dynamic gate state."""
    if candidate is None:
        return None
    mirrored = replace(
        candidate,
        box_top=candidate.box_bottom.copy_negate(),
        box_bottom=candidate.box_top.copy_negate(),
        box_top_source_idx=candidate.box_bottom_source_idx,
        box_top_source_time=candidate.box_bottom_source_time,
        box_bottom_source_idx=candidate.box_top_source_idx,
        box_bottom_source_time=candidate.box_top_source_time,
        anchor_value=(candidate.anchor_value.copy_negate()
                      if candidate.anchor_value is not None else None),
        leg_boundary_value=(candidate.leg_boundary_value.copy_negate()
                            if candidate.leg_boundary_value is not None else None),
    )
    return mirrored

def mirror_analysis(analysis: IntrabarAnalysis | None) -> IntrabarAnalysis | None:
    if analysis is None:
        return None
    return IntrabarAnalysis(
        mirror_candle(analysis.event_second), analysis.extreme.copy_negate(),
        mirror_candle(analysis.extreme_source),
    )


class _ReflectedCandles(Sequence[Candle]):
    """Read-only coordinate view with one-time mirror caching.

    Each source candle is mirrored at most once (on first access) and the
    result is cached, so repeated scans reuse the same object instead of
    allocating a fresh mirrored Candle on every access.
    """

    def __init__(self, source: Sequence[Candle]) -> None:
        self.source = source
        self._cache: list[Candle | None] = [None] * len(source)

    def __len__(self) -> int:
        return len(self.source)

    def __getitem__(self, index):
        if isinstance(index, slice):
            return [self[i] for i in range(*index.indices(len(self.source)))]
        cached = self._cache[index]
        if cached is None:
            cached = mirror_candle(self.source[index])
            self._cache[index] = cached
        return cached


_REFLECTED_VIEWS: dict[int, tuple[Sequence[Candle], _ReflectedCandles]] = {}


def _reflected_view(source: Sequence[Candle]) -> _ReflectedCandles:
    key = id(source)
    cached = _REFLECTED_VIEWS.get(key)
    if cached is not None and cached[0] is source:
        return cached[1]
    view = _ReflectedCandles(source)
    _REFLECTED_VIEWS[key] = (source, view)
    return view


```


### Strict-crossing indexes and exact market chronology

[`engine/pipeline/reaction_engine.py:886-1304`](../../../pipeline/reaction_engine.py#L886)

<!-- source-excerpt: engine/pipeline/reaction_engine.py:886-1304 -->
```python
class LowerTimeframeIndex:
    """Segment index for exact first strict High/Low crossings.

    The index is direction-agnostic and shared by A/S/E so heavy 1-second
    inputs are not rescanned for every stop/trigger lookup.
    """

    def __init__(self, candles: Sequence[Candle], *, retain_crossings: bool = False) -> None:
        self.candles = candles
        self._crossings = OrderedDict() if retain_crossings else None
        self.times = [getattr(item, "timestamp") for item in candles]
        size = 1
        while size < len(candles):
            size <<= 1
        self.size = size
        self.length = len(candles)
        self.minimum: list[Decimal | None] = [None] * (2 * size)
        self.maximum: list[Decimal | None] = [None] * (2 * size)
        self.minimum_position = array("i", [-1]) * (2 * size)
        self.maximum_position = array("i", [-1]) * (2 * size)
        self._fill_leaves(0)
        self._update_parents(size - 1, 0)

    def _fill_leaves(self, first: int) -> None:
        for position in range(first, self.length):
            candle = self.candles[position]
            node = self.size + position
            self.minimum[node] = _decimal_value(getattr(candle, "low"))
            self.maximum[node] = _decimal_value(getattr(candle, "high"))
            self.minimum_position[node] = position
            self.maximum_position[node] = position
    def _update_parents(self, last: int, before_first: int) -> None:
        for node in range(last, before_first, -1):
            left, right = node * 2, node * 2 + 1
            low_left, low_right = self.minimum[left], self.minimum[right]
            high_left, high_right = self.maximum[left], self.maximum[right]
            if low_left is None:
                self.minimum[node] = low_right
                self.minimum_position[node] = self.minimum_position[right]
            elif low_right is None or low_left <= low_right:
                self.minimum[node] = low_left
                self.minimum_position[node] = self.minimum_position[left]
            else:
                self.minimum[node] = low_right
                self.minimum_position[node] = self.minimum_position[right]
            if high_left is None:
                self.maximum[node] = high_right
                self.maximum_position[node] = self.maximum_position[right]
            elif high_right is None or high_left >= high_right:
                self.maximum[node] = high_left
                self.maximum_position[node] = self.maximum_position[left]
            else:
                self.maximum[node] = high_right
                self.maximum_position[node] = self.maximum_position[right]

    def refresh_suffix(self, first: int) -> None:
        """Refresh an owned tail and its ancestors before exposing the next market view."""
        length = len(self.candles)
        if not 0 <= first <= self.length <= length <= self.size:
            raise ValueError("Invalid range-index suffix.")
        if first == length:
            return
        if self._crossings is not None and first < self.length - 1:
            self._crossings.clear()
        self.times[first:] = [self.candles[position].timestamp for position in range(first, length)]
        self.length = length
        self._fill_leaves(first)
        left, right = (self.size + first) >> 1, (self.size + length - 1) >> 1
        while left:
            self._update_parents(right, left - 1)
            left >>= 1
            right >>= 1

    def first_less(self, left: int, right: int, level: Decimal) -> int | None:
        return self._first(left, right, level, self.minimum, ge)

    def first_greater(self, left: int, right: int, level: Decimal) -> int | None:
        return self._first(left, right, level, self.maximum, le)

    def range_minimum(self, left: int, right: int) -> tuple[Decimal, int]:
        """Return the minimum Low and earliest owning position in [left, right)."""
        return self._range_query(left, right, minimum=True)

    def range_maximum(self, left: int, right: int) -> tuple[Decimal, int]:
        """Return the maximum High and earliest owning position in [left, right)."""
        return self._range_query(left, right, minimum=False)

    def _range_query(
        self, left: int, right: int, *, minimum: bool
    ) -> tuple[Decimal, int]:
        if left < 0 or right > self.length or left >= right:
            raise ValueError("Range contains no lower-timeframe candles.")
        values = self.minimum if minimum else self.maximum
        positions = self.minimum_position if minimum else self.maximum_position
        left += self.size
        right += self.size
        best_value: Decimal | None = None
        best_position = -1
        while left < right:
            if left & 1:
                value = values[left]
                position = positions[left]
                if value is not None and (
                    best_value is None
                    or (value < best_value if minimum else value > best_value)
                    or (value == best_value and position < best_position)
                ):
                    best_value, best_position = value, position
                left += 1
            if right & 1:
                right -= 1
                value = values[right]
                position = positions[right]
                if value is not None and (
                    best_value is None
                    or (value < best_value if minimum else value > best_value)
                    or (value == best_value and position < best_position)
                ):
                    best_value, best_position = value, position
            left >>= 1
            right >>= 1
        if best_value is None or best_position < 0:
            raise ValueError("Range contains no lower-timeframe candles.")
        return best_value, best_position

    def _first(self, left, right, level, values, excludes) -> int | None:
        left, right = max(0, left), min(self.length, right)
        if left >= right:
            return None
        if self._crossings is None:
            return self._search_first(left, right, level, values, excludes)
        return self._first_with_history(left, right, level, values, excludes)

    def _first_with_history(self, left, right, level, values, excludes) -> int | None:
        # Only remember searches through settled rows. The latest candle can
        # still receive quotes and must be evaluated again on the next append.
        key = left, level, excludes
        examined, crossed = self._crossings.get(key, (left, None))
        if crossed is not None:
            return crossed if crossed < right else None
        if examined >= right:
            return None
        crossed = self._search_first(examined, right, level, values, excludes)
        settled = self.length - 1
        through = min(right, settled)
        if crossed is not None and crossed < settled:
            self._remember_crossing(key, (crossed, crossed))
        elif through > examined:
            self._remember_crossing(key, (through, None))
        return crossed

    def _remember_crossing(self, key, evidence) -> None:
        self._crossings[key] = evidence
        if len(self._crossings) > _LIVE_CROSSING_CACHE_MAX_ENTRIES:
            self._crossings.popitem(last=False)

    def _search_first(self, left, right, level, values, excludes) -> int | None:
        if values[1] is None or excludes(values[1], level):
            return None
        left += self.size
        right += self.size
        deferred = []
        # Right edge intervals are discovered in reverse chronological order.
        while left < right:
            if left & 1:
                if not excludes(values[left], level):
                    return self._descend_first(left, values, level, excludes)
                left += 1
            if right & 1:
                right -= 1
                deferred.append(right)
            left >>= 1
            right >>= 1
        for node in reversed(deferred):
            if not excludes(values[node], level):
                return self._descend_first(node, values, level, excludes)
        return None

    def _descend_first(self, node, values, level, excludes) -> int:
        while node < self.size:
            node <<= 1
            if excludes(values[node], level):
                node += 1
        return node - self.size


_LOWER_TIMEFRAME_INDEXES: dict[
    int, tuple[Sequence[Candle], LowerTimeframeIndex]
] = {}


def shared_lower_timeframe_index(
    candles: Sequence[Candle], *, prepared: LowerTimeframeIndex | None = None,
) -> LowerTimeframeIndex:
    """Reuse one prepared range index per source sequence within the calculation."""
    key = id(candles)
    if prepared is not None:
        if prepared.candles is not candles:
            raise ValueError("The prepared index belongs to a different candle sequence.")
        _LOWER_TIMEFRAME_INDEXES[key] = (candles, prepared)
        return prepared
    cached = _LOWER_TIMEFRAME_INDEXES.get(key)
    if cached is not None and cached[0] is candles:
        return cached[1]
    index = LowerTimeframeIndex(candles)
    _LOWER_TIMEFRAME_INDEXES[key] = (candles, index)
    return index


class ReflectedLowerTimeframeIndex:
    """Price-reflected view over a lower-timeframe index without rebuilding it."""

    __slots__ = ("base", "times")

    def __init__(self, base: LowerTimeframeIndex) -> None:
        self.base = base
        self.times = base.times

    def first_less(self, left: int, right: int, level: Decimal) -> int | None:
        return self.base.first_greater(left, right, level.copy_negate())

    def first_greater(self, left: int, right: int, level: Decimal) -> int | None:
        return self.base.first_less(left, right, level.copy_negate())

    def range_minimum(self, left: int, right: int) -> tuple[Decimal, int]:
        value, position = self.base.range_maximum(left, right)
        return value.copy_negate(), position

    def range_maximum(self, left: int, right: int) -> tuple[Decimal, int]:
        value, position = self.base.range_minimum(left, right)
        return value.copy_negate(), position


def clear_market_indexes() -> None:
    """Release every process-local market index after an independent replay."""
    for cache in (_SEQUENCE_TIME_INDEXES, _LOWER_TIMEFRAME_INDEXES, _REFLECTED_VIEWS):
        cache.clear()


def release_market_indexes(*sequences: Sequence[Candle]) -> None:
    """Release indexes that hold finished calculation segments by identity."""
    for sequence in sequences:
        for cache in (_SEQUENCE_TIME_INDEXES, _LOWER_TIMEFRAME_INDEXES, _REFLECTED_VIEWS):
            cache.pop(id(sequence), None)


class MarketChronology:
    """Shared immutable market-time services for downstream behavior engines.

    Reaction owns chronology semantics.  A/S/E receive this object rather than
    rebuilding timestamp indexes, lower-timeframe windows, confirmation scans,
    and Reset timestamp parsing independently.
    """

    __slots__ = (
        "candles",
        "seconds",
        "times",
        "second_times",
        "timeframe",
        "lower_index",
        "main_range_index",
        "_confirmation_cache",
        "_reset_time_cache",
        "_e_main_extremes",
    )

    def __init__(
        self,
        candles: Sequence[Candle],
        seconds: Sequence[Candle],
        timeframe_seconds: int,
        lower_index: LowerTimeframeIndex | None = None,
        main_range_index: LowerTimeframeIndex | None = None,
    ) -> None:
        if timeframe_seconds < 1:
            raise ValueError("Timeframe must be at least one second.")
        self.candles = candles
        self.seconds = seconds
        self.times = main_range_index.times if main_range_index is not None else [getattr(item, "timestamp") for item in candles]
        self.second_times = (
            lower_index.times
            if lower_index is not None
            else [getattr(item, "timestamp") for item in seconds]
        )
        self.timeframe = timedelta(seconds=timeframe_seconds)
        self.lower_index = lower_index or shared_lower_timeframe_index(seconds)
        self.main_range_index = main_range_index
        self._confirmation_cache: dict[tuple[object, ...], datetime] = {}
        self._reset_time_cache: dict[tuple[object, ...], datetime] = {}
        # E feedback detectors share only immutable main-candle geometry.
        # Each batch/regime/append creates its own chronology and cache.
        self._e_main_extremes: dict[str, tuple] = {}

    @staticmethod
    def opposite_direction(direction: str) -> str:
        """Expose the shared mirror-direction contract to downstream engines."""
        return opposite_direction(direction)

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

    @staticmethod
    def _reset_cache_key(reset: object) -> tuple[object, ...]:
        """Return a stable Reset identity suitable for chronology caches."""
        return (
            int(getattr(reset, "index", -1)),
            int(getattr(reset, "from_first_idx", -1)),
            getattr(reset, "second_time", None),
            getattr(reset, "display_time", None),
            getattr(reset, "timestamp", None),
            str(getattr(reset, "broken_level", "")),
        )

    @staticmethod
    def _reaction_cache_key(
        reaction: object, direction: str, use_intrabar_start: bool
    ) -> tuple[object, ...]:
        """Return a stable physical/geometry identity for confirmation caches."""
        return (
            direction,
            bool(use_intrabar_start),
            int(getattr(reaction, "first_idx")),
            int(getattr(reaction, "break_idx")),
            str(getattr(reaction, "box_top")),
            str(getattr(reaction, "box_bottom")),
            getattr(reaction, "intrabar_start", None) if use_intrabar_start else None,
        )

    def reset_time(self, reset: object) -> datetime:
        """Return the exact Reset event time, preserving legacy provenance."""
        cache_key = self._reset_cache_key(reset)
        cached = self._reset_time_cache.get(cache_key)
        if cached is not None:
            return cached
        second = getattr(reset, "second_time", None)
        if second:
            result = datetime.strptime(second, "%Y-%m-%d %H:%M:%S")
        else:
            display = getattr(reset, "display_time", None)
            result = (
                datetime.strptime(display, "%Y-%m-%d %H:%M:%S")
                if display
                else getattr(reset, "timestamp")
            )
        self._reset_time_cache[cache_key] = result
        return result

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


### Direction and price-side policies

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


### Decimal price and physical identity primitives

[`engine/pipeline/core_utils.py:1-66`](../../../pipeline/core_utils.py#L1)

<!-- source-excerpt: engine/pipeline/core_utils.py:1-66 -->
```python
"""Small behavior-neutral primitives shared by calculation engines."""

from __future__ import annotations

from bisect import bisect_left
from collections.abc import Iterable, Iterator, Sequence
from datetime import datetime
from decimal import Decimal
from typing import Generic, TypeAlias, TypeVar

CORE_UTILS_VERSION = "1.1.0"


_Payload = TypeVar("_Payload")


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


def ordered_naive_datetimes(values: Sequence[datetime]) -> bool:
    """Check whether a search can use bisect without reordering records."""
    return all(type(value) is datetime and value.tzinfo is None for value in values) and all(
        values[index - 1] <= values[index] for index in range(1, len(values))
    )


def as_decimal(value: object) -> Decimal:
    """Preserve Decimal values and normalize other numeric inputs losslessly."""
    return value if isinstance(value, Decimal) else Decimal(str(value))


OrderIdentity: TypeAlias = tuple[int, int]


def order_identity(first_index: object, break_index: object) -> OrderIdentity:
    """Return the canonical physical Order/Reaction geometry identity."""
    return int(first_index), int(break_index)


def reaction_identity(reaction: object) -> OrderIdentity:
    """Return ``(FirstIndex, BreakIndex)`` for a Reaction-like object."""
    return int(reaction.first_idx), int(reaction.break_idx)
```


### Time conversion, aggregation, immutable records and retained market views

[`engine/bridge/trading_pipeline.py:107-113`](../../../bridge/trading_pipeline.py#L107)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:107-113 -->
```python
def local_datetime(epoch: int) -> datetime:
    cached = _local_dt_cache.get(epoch)
    if cached is not None:
        return cached
    result = datetime.fromtimestamp(epoch, TEHRAN).replace(tzinfo=None)
    _local_dt_cache[epoch] = result
    return result
```

[`engine/bridge/trading_pipeline.py:119-125`](../../../bridge/trading_pipeline.py#L119)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:119-125 -->
```python
def epoch(local: datetime) -> int:
    cached = _epoch_cache.get(local)
    if cached is not None:
        return cached
    result = int(local.replace(tzinfo=TEHRAN).timestamp())
    _epoch_cache[local] = result
    return result
```

[`engine/bridge/trading_pipeline.py:131-367`](../../../bridge/trading_pipeline.py#L131)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:131-367 -->
```python
def display_epoch(value: str | datetime) -> int:
    """Convert each engine display or native timestamp once per calculation."""
    if isinstance(value, datetime):
        return epoch(value)
    cached = _display_epoch_cache.get(value)
    if cached is not None:
        return cached
    result = epoch(datetime.strptime(value, "%Y-%m-%d %H:%M:%S"))
    _display_epoch_cache[value] = result
    return result


def _aggregate_candle_buckets(
    rows: Iterable[dict], timeframe: int, cached_decimal: Callable[[object], Decimal],
    *, second_tail: dict | None = None, main_tail: dict | None = None,
    lower_only: bool = False,
) -> tuple[list[dict], list[dict]]:
    current_second = second_tail
    second_buckets = [] if second_tail is None else [second_tail]
    current = main_tail
    buckets = [] if main_tail is None else [main_tail]
    for row in rows:
        timestamp = int(row["time"])
        o = cached_decimal(row["open"])
        high = cached_decimal(row["high"])
        low = cached_decimal(row["low"])
        close = cached_decimal(row["close"])
        if current_second is None or current_second["time"] != timestamp:
            current_second = {
                "time": timestamp,
                "open": o,
                "high": high,
                "low": low,
                "close": close,
            }
            second_buckets.append(current_second)
        else:
            current_second["high"] = max(current_second["high"], high)
            current_second["low"] = min(current_second["low"], low)
            current_second["close"] = close
        if lower_only:
            continue
        bucket_time = timestamp if timeframe == 1 else timestamp // timeframe * timeframe
        if current is None or current["time"] != bucket_time:
            current = {
                "time": bucket_time,
                "open": o,
                "high": high,
                "low": low,
                "close": close,
            }
            buckets.append(current)
        else:
            current["high"] = max(current["high"], high)
            current["low"] = min(current["low"], low)
            current["close"] = close
    return second_buckets, buckets


def build_candle_buckets(rows: list[dict], timeframe: int, *, lower_only: bool = False):
    """Normalize raw rows once, preserving lower and selected-timeframe buckets."""
    to_decimal = as_decimal
    decimal_cache: dict[tuple[type, object], Decimal] = {}

    def cached_decimal(value: object) -> Decimal:
        # Keep the first normalized representation for each type/value pair.
        key = (type(value), value)
        try:
            return decimal_cache[key]
        except KeyError:
            normalized = to_decimal(value)
            decimal_cache[key] = normalized
            return normalized

    return _aggregate_candle_buckets(rows, timeframe, cached_decimal, lower_only=lower_only)


@dataclass(frozen=True, slots=True)
class BucketAppend:
    first_dirty_second: int
    first_dirty_main: int
    settled_seconds: int
    settled_main: int


class LiveMarketBuckets:
    """Hold normalized history and recompute only buckets touched by new RAW."""

    def __init__(self, timeframe: int):
        if type(timeframe) is not int or timeframe < 1:
            raise ValueError("Live timeframe must be a positive integer number of seconds.")
        self.timeframe = timeframe
        self.second_buckets: list[dict] = []
        self.main_buckets: list[dict] = self.second_buckets if timeframe == 1 else []
        self.last_raw_time: int | None = None
        self._prices: dict[tuple[type, object], Decimal] = {}

    def append(self, rows: Sequence[dict]) -> BucketAppend:
        with self.stage_append(rows) as delta:
            return delta

    @contextmanager
    def stage_append(self, rows: Sequence[dict]):
        """Refresh input buckets and restore the prior prefix if replay fails."""
        dirty_second = len(self.second_buckets)
        dirty_main = len(self.main_buckets)
        if not rows:
            yield self._delta(dirty_second, dirty_main)
            return

        first_time = int(rows[0]["time"])
        first_bucket = first_time // self.timeframe * self.timeframe
        second_tail = None
        main_tail = None
        if self.second_buckets and self.last_raw_time == first_time:
            dirty_second -= 1
            second_tail = self.second_buckets[-1].copy()
        shared_main = self.timeframe == 1
        if not shared_main and self.main_buckets and self.main_buckets[-1]["time"] == first_bucket:
            dirty_main -= 1
            main_tail = self.main_buckets[-1].copy()

        if shared_main:
            dirty_main = dirty_second
        previous_time = self.last_raw_time
        new_prices: dict[tuple[type, object], Decimal] = {}

        def checked_rows():
            nonlocal previous_time
            for row in rows:
                time = int(row["time"])
                if time != row["time"] or time <= 0:
                    raise ValueError("Live RAW requires positive integer times.")
                if previous_time is not None and time < previous_time:
                    raise ValueError("Live RAW must be appended in chronological order.")
                previous_time = time
                yield row

        def cached_decimal(value: object) -> Decimal:
            key = (type(value), value)
            if key in self._prices:
                return self._prices[key]
            if key not in new_prices:
                new_prices[key] = as_decimal(value)
            return new_prices[key]

        seconds, main = _aggregate_candle_buckets(
            checked_rows(), self.timeframe, cached_decimal,
            second_tail=second_tail, main_tail=main_tail, lower_only=shared_main,
        )
        old_second_suffix = self.second_buckets[dirty_second:]
        old_main_suffix = self.main_buckets[dirty_main:] if not shared_main else []
        old_last_time = self.last_raw_time
        self._prices.update(new_prices)
        self.second_buckets[dirty_second:] = seconds
        if not shared_main:
            self.main_buckets[dirty_main:] = main
        self.last_raw_time = previous_time
        try:
            yield self._delta(dirty_second, dirty_main)
        except BaseException:
            self.second_buckets[dirty_second:] = old_second_suffix
            if not shared_main:
                self.main_buckets[dirty_main:] = old_main_suffix
            self.last_raw_time = old_last_time
            for value in new_prices:
                del self._prices[value]
            raise

    def _delta(self, dirty_second: int, dirty_main: int) -> BucketAppend:
        # The final bucket remains mutable until a later bucket starts. The
        # counts are exclusive boundaries, safe even across missing RAW slots.
        return BucketAppend(
            dirty_second, dirty_main,
            max(0, len(self.second_buckets) - 1), max(0, len(self.main_buckets) - 1),
        )


def build_candle_objects(engine, buckets: list[dict], *, start_index: int = 0):
    """Create maintained engine candles from already-normalized buckets."""
    candles = []
    append = candles.append
    candle_type = engine.Candle
    classify = engine.classify_candle_color
    local = local_datetime
    fmt = _DTFMT.format
    for index, item in enumerate(buckets, start=start_index):
        stamp = local(item["time"])
        append(candle_type(
            index=index,
            timestamp=stamp,
            display_time=fmt(
                stamp.year,
                stamp.month,
                stamp.day,
                stamp.hour,
                stamp.minute,
                stamp.second,
            ),
            tag=classify(item["open"], item["close"]),
            open=item["open"],
            high=item["high"],
            low=item["low"],
            close=item["close"],
        ))
    return candles


class LiveMarketViews:
    """Keep immutable candle history and refresh its range indexes at the RAW tail."""

    def __init__(self):
        self.seconds = []
        self.candles = []
        self.lower_index = None
        self.main_index = None
        self.closed_regimes = LiveClosedRegimes()

    @staticmethod
    def _update_series(engine, buckets, candles, index, first_dirty):
        first = first_dirty if index is not None else 0
        candles[first:] = build_candle_objects(engine, buckets[first:], start_index=first)
        if index is None or len(candles) > index.size:
            return engine.LowerTimeframeIndex(candles, retain_crossings=True)
        index.refresh_suffix(first)
        return index

    def update(self, engine, timeframe, second_buckets, main_buckets, delta, timings):
        self.lower_index = timed(timings, "Update live lower candle views", lambda: self._update_series(
            engine, second_buckets, self.seconds, self.lower_index, delta.first_dirty_second,
        ))
        if timeframe == 1:
            self.candles, self.main_index = self.seconds, self.lower_index
        else:
            self.main_index = timed(timings, "Update live timeframe candle views", lambda: self._update_series(
                engine, main_buckets, self.candles, self.main_index, delta.first_dirty_main,
            ))
```


### Market context, local range indexing and segment projection

[`engine/bridge/trading_pipeline.py:1746-1756`](../../../bridge/trading_pipeline.py#L1746)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1746-1756 -->
```python
@dataclass(frozen=True, slots=True)
class MarketContext:
    seconds: list[object]
    candles: list[object]
    lower_index: object
    chronology: object
    start_index: int
    end_index: int
    index_offset: int = 0
    initial_bullish_trend: bool = False
    initial_bearish_trend: bool = False
```

[`engine/bridge/trading_pipeline.py:1791-1874`](../../../bridge/trading_pipeline.py#L1791)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:1791-1874 -->
```python
class MarketIndexWindow:
    """Expose the retained market index in one independent regime's coordinates."""

    def __init__(self, index, candles, start, stop):
        self.candles = candles
        self.times = index.times[start:stop]
        self._length = stop - start
        if isinstance(index, MarketIndexWindow):
            self._base, self._start = index._base, index._start + start
        else:
            self._base, self._start = index, start

    def _first(self, query, left, right, level):
        left, right = max(left, 0), min(right, self._length)
        if left >= right:
            return None
        position = query(self._start + left, self._start + right, level)
        return position - self._start if position is not None else None

    def first_less(self, left, right, level):
        return self._first(self._base.first_less, left, right, level)

    def first_greater(self, left, right, level):
        return self._first(self._base.first_greater, left, right, level)

    def _extreme(self, query, left, right):
        if not 0 <= left < right <= self._length:
            raise ValueError("Range contains no lower-timeframe candles.")
        value, position = query(self._start + left, self._start + right)
        return value, position - self._start

    def range_minimum(self, left, right):
        return self._extreme(self._base.range_minimum, left, right)

    def range_maximum(self, left, right):
        return self._extreme(self._base.range_maximum, left, right)


def market_segment(market, start, stop, *, initial_bullish_trend=None,
                   initial_bearish_trend=None, indexed_reaction=None):
    """Build a physically independent [start, stop) calculation context."""
    if not 0 <= start < stop <= len(market.candles):
        raise ValueError("Market segment must contain existing main candles.")
    first_time = market.candles[start].timestamp
    stop_time = (market.candles[stop].timestamp if stop < len(market.candles)
                 else market.candles[-1].timestamp + market.chronology.timeframe)
    left = bisect_left(market.chronology.second_times, first_time)
    right = bisect_left(market.chronology.second_times, stop_time)
    candles = market.candles[start:stop]
    seconds = market.seconds[left:right]
    if indexed_reaction is None or start:
        candles = [replace(row, index=index) for index, row in enumerate(candles)]
    if indexed_reaction is None or left:
        seconds = [replace(row, index=index) for index, row in enumerate(seconds)]
    indexes = ()
    if indexed_reaction is not None:
        lower = MarketIndexWindow(market.lower_index, seconds, left, right)
        main = MarketIndexWindow(market.chronology.main_range_index, candles, start, stop)
        register = indexed_reaction.shared_lower_timeframe_index
        indexes = register(seconds, prepared=lower), register(candles, prepared=main)
    chronology = type(market.chronology)(
        candles, seconds, int(market.chronology.timeframe.total_seconds()), *indexes,
    )
    return MarketContext(seconds,candles,chronology.lower_index,chronology,
        max(0,market.start_index-start),min(stop-start-1,market.end_index-start),
        market.index_offset+start,
        (market.initial_bullish_trend and start == 0) if initial_bullish_trend is None
            else initial_bullish_trend,
        (market.initial_bearish_trend and start == 0) if initial_bearish_trend is None
            else initial_bearish_trend)


def absolute_payload_indexes(value, offset):
    """Project independent local calculation indexes into the input's indexes."""
    if isinstance(value,list):
        return [absolute_payload_indexes(item,offset) for item in value]
    if isinstance(value,dict):
        return {key: (item+offset if (key == "index" or key.endswith("Index"))
                and type(item) is int and item >= 0
                else [part+offset if type(part) is int and part >= 0 else part for part in item]
                if key in {"physicalOrderIdentity", "resetReactionIdentity"} and isinstance(item, (list, tuple))
                else absolute_payload_indexes(item,offset))
                for key,item in value.items()}
    return value
```


### Numeric decoding and separation of supplied and visible bounds

[`engine/bridge/trading_pipeline.py:2015-2114`](../../../bridge/trading_pipeline.py#L2015)

<!-- source-excerpt: engine/bridge/trading_pipeline.py:2015-2114 -->
```python
def prepare_market_context(
    args, engines: EngineBundle, timings: dict[str, float]
) -> MarketContext:
    """Read, isolate, normalize and index the selected raw-data range."""
    source_bytes = timed(
        timings, "Read source file", lambda: args.data.read_bytes()
    )
    # Price lexemes must remain exact: orjson converts all JSON decimals to
    # binary float before the downstream Decimal(str(value)) normalization.
    # This can silently change strict crossings near a price boundary.
    source_bytes = source_bytes.removeprefix(b"\xef\xbb\xbf")
    source_rows = timed(
        timings, "Parse source JSON",
        lambda: json.loads(source_bytes, parse_float=Decimal),
    )
    return _prepare_market_context_from_rows(args, engines, timings, source_rows)


def _prepare_market_context_from_rows(
    args, engines: EngineBundle, timings: dict[str, float], source_rows: list[dict],
) -> MarketContext:
    """Build a new market context directly from RAW rows."""
    # A requested time range is a presentation window only.  Reaction state
    # can remain open past ``to_time`` and be resolved by later RAW chronology;
    # truncating calculation at the visible end manufactures provisional
    # Reactions/Blue/A state that does not exist in a full-file run.  Calculate
    # on the complete physical RAW and apply from/to only during serialization.
    rows = timed(
        timings,
        "Use full RAW calculation context",
        lambda: source_rows,
    )
    if not rows:
        raise ValueError("The selected range contains no raw candles.")

    second_buckets, timeframe_buckets = timed(
        timings,
        "Normalize raw candles",
        lambda: build_candle_buckets(rows, args.timeframe, lower_only=args.timeframe == 1),
    )
    return _prepare_market_context_from_buckets(args, engines, timings, second_buckets, timeframe_buckets)


def _prepare_market_context_from_buckets(
    args, engines: EngineBundle, timings: dict[str, float],
    second_buckets: list[dict], timeframe_buckets: list[dict],
    live_views: LiveMarketViews | None = None, bucket_delta: BucketAppend | None = None,
) -> MarketContext:
    reaction = engines.reaction
    if live_views is None:
        seconds = timed(
            timings,
            "Build lower candle views",
            lambda: build_candle_objects(reaction, second_buckets),
        )
        lower_index = reaction.shared_lower_timeframe_index(seconds)
        candles = seconds if args.timeframe == 1 else timed(
            timings, "Build timeframe candle views",
            lambda: build_candle_objects(reaction, timeframe_buckets),
        )
        chronology = reaction.MarketChronology(candles, seconds, args.timeframe, lower_index)
    else:
        assert bucket_delta is not None
        live_views.update(reaction, args.timeframe, second_buckets, timeframe_buckets, bucket_delta, timings)
        seconds, candles = live_views.seconds, live_views.candles
        lower_index = reaction.shared_lower_timeframe_index(seconds, prepared=live_views.lower_index)
        main_index = reaction.shared_lower_timeframe_index(candles, prepared=live_views.main_index)
        chronology = reaction.MarketChronology(candles, seconds, args.timeframe, lower_index, main_index)

    # Resolve the visible main-candle range inside the prefix calculation.
    # Bucket boundaries are epoch-aligned exactly as ``build_candle_buckets``
    # constructs them, which also keeps full-run source indexes/ordinals
    # stable in a short-window request.
    # At 1s the lower and main candles share the same timestamps and
    # aggregation, including equal-timestamp rows.
    main_buckets = second_buckets if args.timeframe == 1 else timeframe_buckets
    requested_start_bucket = (
        args.from_time
        if args.timeframe == 1
        else args.from_time // args.timeframe * args.timeframe
    )
    requested_end_bucket = (
        args.to_time
        if args.timeframe == 1
        else args.to_time // args.timeframe * args.timeframe
    )
    start_index = bisect_left(main_buckets, requested_start_bucket, key=lambda bucket: bucket["time"])
    end_index = bisect_left(main_buckets, requested_end_bucket + args.timeframe, key=lambda bucket: bucket["time"]) - 1
    if start_index >= len(candles) or end_index < start_index:
        raise ValueError("The selected range contains no timeframe candles.")
    end_index = min(end_index, len(candles) - 1)

    return MarketContext(
        seconds=seconds,
        candles=candles,
        lower_index=lower_index,
        chronology=chronology,
        start_index=start_index,
        end_index=end_index,
    )
```


### Live RAW file and delta verification

[`engine/bridge/live_pipeline.py:73-156`](../../../bridge/live_pipeline.py#L73)

<!-- source-excerpt: engine/bridge/live_pipeline.py:73-156 -->
```python
class LiveRawChanged(ValueError):
    """A previously observed source candle was removed or revised."""


class LiveRawDeltaMismatch(ValueError):
    """The private append message could not prove byte-exact continuity."""


def _decode_raw(data):
    rows = json.loads(data, parse_float=Decimal)
    if not isinstance(rows, list) or not rows:
        raise LiveRawChanged("The RAW source is empty. Use Apply again.")
    return rows


class LiveRawSource:
    """Bind a manual range to its exact original RAW prefix across renames."""

    def __init__(self, selected, data, original):
        start = bisect_left(original, selected[0]["time"], key=lambda item: item["time"])
        end = start + len(selected)
        if selected is not original and selected != original[start:end]:
            raise LiveRawChanged("The selected range differs from the original RAW precision. Use Apply again.")
        self._catchup = original[end:]
        self._last_time = original[-1]["time"]
        self._remember_prefix(data)

    def _remember_prefix(self, data):
        # The RAW writer preserves everything before the closing bracket.
        # Hash the bytes without parsing or normalizing the previous candles.
        self._end = data.rfind(b"]")
        self._prefix_hash = hashlib.sha256(memoryview(data)[:self._end])
        self._ending = data[self._end:]
        self._raw_sha256 = self._file_digest(self._prefix_hash, self._ending)

    @staticmethod
    def _file_digest(prefix_hash, ending):
        digest = prefix_hash.copy()
        digest.update(ending)
        return digest.hexdigest()

    def append_delta(self, data, base_sha256, raw_sha256, pipeline):
        if base_sha256 != self._raw_sha256 or not data.startswith(b","):
            raise LiveRawDeltaMismatch
        prefix = self._prefix_hash.copy()
        prefix.update(data)
        if self._file_digest(prefix, self._ending) != raw_sha256:
            raise LiveRawDeltaMismatch

        new_rows = _decode_raw(b"[" + data[1:] + b"]")
        result = self._append_rows(new_rows, pipeline)
        self._end += len(data)
        self._prefix_hash = prefix
        self._raw_sha256 = raw_sha256
        return result

    def append(self, data, pipeline):
        if len(data) <= self._end or hashlib.sha256(memoryview(data)[:self._end]).digest() != self._prefix_hash.digest():
            raise LiveRawChanged("Existing RAW candles changed. Use Apply again.")
        tail = data[self._end:].lstrip()
        if tail.startswith(b","):
            new_rows = _decode_raw(b"[" + tail[1:])
        elif tail.rstrip() == b"]":
            new_rows = []
        else:
            raise LiveRawChanged("The RAW file is no longer an append of the original source. Use Apply again.")
        result = self._append_rows(new_rows, pipeline)
        if new_rows:
            self._remember_prefix(data)
        elif data[self._end:] != self._ending:
            self._ending = data[self._end:]
            self._raw_sha256 = self._file_digest(self._prefix_hash, self._ending)
        return result

    def _append_rows(self, new_rows, pipeline):
        previous = self._last_time
        for row in new_rows:
            if row["time"] <= previous:
                raise LiveRawChanged("RAW candles no longer extend the previous history. Use Apply again.")
            previous = row["time"]
        result = pipeline.append(self._catchup + new_rows)
        self._catchup = []
        self._last_time = previous
        return result
```

## Verification evidence

| Check | Result |
| --- | --- |
| Focused Reaction, trend bootstrap, chronology and bucket tests | PASS, 41 existing cases |
| Current Engine suite | PASS, 635 existing cases |
| Existing directional embedded-source verifier | PASS for both directional References |
| Full historical RAW parity against a new-language implementation | NOT RUN |
