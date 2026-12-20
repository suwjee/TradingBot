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
from dataclasses import dataclass, fields, replace
from datetime import datetime, timedelta
from decimal import Decimal
from operator import attrgetter, ge, le
from typing import Iterable, Sequence

from core_utils import ChronologicalContainmentIndex, as_decimal as _decimal_value
from direction_policy import policy_for


REACTION_ENGINE_VERSION = "9.9.1"
REACTION_ENGINE_IMPLEMENTATION_VERSION = "9.13.8"
REACTION_ENGINE_LAST_MODIFIED = "2026-12-20T17:54:33+03:30"

_ORDER_GATE_CACHE_MAX_ENTRIES = 32_768
_LIVE_CROSSING_CACHE_MAX_ENTRIES = 16_384
_ORDER_GATE_SCAN_BUDGET = 64
_ORDER_GATE_INDEX_MIN_REMAINING = 32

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


_candidate_fields = attrgetter(*(field.name for field in fields(Candidate)))


def _copy_candidate(candidate: Candidate) -> Candidate:
    # Native snapshots copy the slots in field order without rebuilding the
    # dataclass keyword mapping. Non-native candidates keep replace semantics.
    return Candidate(*_candidate_fields(candidate)) if type(candidate) is Candidate else replace(candidate)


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
        indexed = _LOWER_TIMEFRAME_INDEXES.get(key)
        if indexed is not None and indexed[0] is candles:
            return indexed[1].times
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
            candidate = _copy_candidate(initial.candidate) if initial.candidate is not None else None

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

                    confirmed = _copy_candidate(candidate)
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
    if type(candidate) is Candidate:
        mirrored = _copy_candidate(candidate)
        mirrored.box_top = candidate.box_bottom.copy_negate()
        mirrored.box_bottom = candidate.box_top.copy_negate()
        mirrored.box_top_source_idx = candidate.box_bottom_source_idx
        mirrored.box_top_source_time = candidate.box_bottom_source_time
        mirrored.box_bottom_source_idx = candidate.box_top_source_idx
        mirrored.box_bottom_source_time = candidate.box_top_source_time
        if candidate.anchor_value is not None:
            mirrored.anchor_value = candidate.anchor_value.copy_negate()
        if candidate.leg_boundary_value is not None:
            mirrored.leg_boundary_value = candidate.leg_boundary_value.copy_negate()
        return mirrored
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
    published = _copy_candidate(candidate)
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
        candles = self.candles
        size = self.size
        minimum, maximum = self.minimum, self.maximum
        minimum_position, maximum_position = self.minimum_position, self.maximum_position
        for position in range(first, self.length):
            candle = candles[position]
            node = size + position
            minimum[node] = _decimal_value(candle.low)
            maximum[node] = _decimal_value(candle.high)
            minimum_position[node] = position
            maximum_position[node] = position

    def _update_parents(self, last: int, before_first: int) -> None:
        minimum, maximum = self.minimum, self.maximum
        minimum_position, maximum_position = self.minimum_position, self.maximum_position
        for node in range(last, before_first, -1):
            left, right = node * 2, node * 2 + 1
            low_left, low_right = minimum[left], minimum[right]
            high_left, high_right = maximum[left], maximum[right]
            # Keep the original left owner on an equal price. Use the very
            # same Decimal object from the winning child, including its scale.
            low_owner = left if low_left is not None and (low_right is None or low_left <= low_right) else right
            high_owner = left if high_left is not None and (high_right is None or high_left >= high_right) else right
            minimum[node] = minimum[low_owner]
            minimum_position[node] = minimum_position[low_owner]
            maximum[node] = maximum[high_owner]
            maximum_position[node] = maximum_position[high_owner]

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
        "_e_parent_stops",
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
        self._reset_time_cache: dict[str | tuple[object, ...], datetime] = {}
        # E feedback detectors share only immutable main-candle geometry.
        # Each batch/regime/append creates its own chronology and cache.
        self._e_main_extremes: dict[str, tuple] = {}
        self._e_parent_stops: dict[tuple, tuple[int, datetime] | None] = {}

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
        stamp = (reset.second_time or reset.display_time) if type(reset) is ResetEvent else None
        # Native Reset time depends on its timestamp text alone.
        cache_key = stamp if type(stamp) is str and stamp else self._reset_cache_key(reset)
        cached = self._reset_time_cache.get(cache_key)
        if cached is not None:
            return cached
        if type(cache_key) is str:
            result = datetime.strptime(cache_key, "%Y-%m-%d %H:%M:%S")
            self._reset_time_cache[cache_key] = result
            return result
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
        bullish = direction == "bullish"
        price_field = "box_top" if bullish else "box_bottom"
        price = getattr(reaction, price_field)
        intrabar = getattr(reaction, "intrabar_start", None) if use_intrabar_start else None
        if (type(reaction) is Candidate and type(reaction.first_idx) is int
                and type(reaction.break_idx) is int and type(price) is Decimal):
            # Confirmation reads only the Break, crossed box edge and exact
            # start. Different Firsts and opposite edges can share the scan.
            cache_key = direction, reaction.break_idx, str(price), intrabar
        else:
            cache_key = self._reaction_cache_key(reaction, direction, use_intrabar_start)
        cached = self._confirmation_cache.get(cache_key)
        if cached is not None:
            return cached
        break_index = int(getattr(reaction, "break_idx"))
        break_candle = self.candles[break_index]
        candle_start = getattr(break_candle, "timestamp")
        start = intrabar or candle_start
        candle_end = candle_start + self.timeframe
        if start < candle_start or start >= candle_end:
            start = candle_start
        level = _decimal_value(price)
        left, right = self.lower_bounds(start, candle_end)
        field = "high" if bullish else "low"
        for position in range(left, right):
            item = self.seconds[position]
            value = _decimal_value(getattr(item, field))
            confirms = value > level if bullish else value < level
            if confirms:
                result = getattr(item, "timestamp")
                self._confirmation_cache[cache_key] = result
                return result
        self._confirmation_cache[cache_key] = candle_start
        return candle_start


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

            bearish = order_direction == "bearish"
            index = self.main_range_index
            if (break_index - scan_start >= 16 and 0 <= scan_start <= break_index < len(self.candles)
                    and getattr(index, "candles", None) is self.candles):
                extreme = index.range_maximum if bearish else index.range_minimum
                level, position = extreme(scan_start, break_index + 1)
                source_index = scan_start if position == scan_start else int(self.candles[position].index)
                return level, source_index, self.candles[source_index].timestamp

            attribute = "high" if bearish else "low"
            source_index = scan_start
            level = _decimal_value(getattr(self.candles[source_index], attribute))
            for candle in self.candles[scan_start + 1 : break_index + 1]:
                candidate = _decimal_value(getattr(candle, attribute))
                better = (
                    candidate > level
                    if bearish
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
        first, end = int(reaction.first_idx), int(reaction.break_idx)
        opposite_source = (reaction.box_bottom_source_idx if direction == "bullish"
                           else reaction.box_top_source_idx)
        published = (published_reaction_candidate(direction, reaction, chronology)
                     if int(opposite_source) == end else reaction)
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

    Keep one proven owner per inner Reaction. If that owner changes or
    disappears, check every possible owner before releasing the inner one.
    """

    def __init__(self, full_results: dict[str, object], chronology: MarketChronology):
        self._entries = {"bullish": [], "bearish": []}
        self._owners = {"bullish": {}, "bearish": {}}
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

        owners = {}
        blocked = {}
        for direction, inner_entries in entries.items():
            opposite = opposite_direction(direction)
            outer_entries = entries[opposite]
            inner_changed, outer_changed = changed[direction], changed[opposite]
            previous = self._owners[direction]
            full_search = inner_changed | {
                i for i, j in previous.items()
                if i < len(inner_entries) and (j >= len(outer_entries) or j in outer_changed)
            }
            index_changes = len(outer_changed) >= 24 and len(inner_entries) >= 128
            can_index = (bool(full_search) or index_changes) and all(
                type(instant) is datetime and instant.tzinfo is None
                for rows in (inner_entries, outer_entries)
                for entry in rows
                for instant in (entry.span.first_time, entry.span.confirmed_at)
            )
            containment = ChronologicalContainmentIndex(
                (outer.span.first_time, outer.span.confirmed_at, j)
                for j, outer in enumerate(outer_entries)
            ) if full_search and can_index else None
            changed_containment = ChronologicalContainmentIndex(
                (outer_entries[j].span.first_time, outer_entries[j].span.confirmed_at, j)
                for j in outer_changed
            ) if index_changes and can_index else None
            current = owners[direction] = {}
            for i, inner in enumerate(inner_entries):
                if i not in full_search:
                    if i in previous:
                        current[i] = previous[i]
                        continue
                    possible_owners = (
                        outer_changed if changed_containment is None
                        else changed_containment.enclosing(inner.span.first_time, inner.span.confirmed_at)
                    )
                elif containment is None:
                    possible_owners = range(len(outer_entries))
                else:
                    possible_owners = containment.enclosing(inner.span.first_time, inner.span.confirmed_at)
                for j in possible_owners:
                    outer = outer_entries[j].span
                    if outer.may_contain(inner.span) and outer.contains_path(inner.extremes):
                        current[i] = j
                        break
            blocked[direction] = {inner_entries[i].span.identity for i in current}

        spans = {direction: [item.span for item in current] for direction, current in entries.items()}
        result = _apply_behavior_reaction_views(full_results, chronology, spans, blocked)
        self._entries, self._owners = entries, owners
        self.blocked = blocked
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

        self.all_reactions[direction].append(_copy_candidate(candidate))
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
            return _copy_candidate(candidate) if direction == "bullish" else mirror_candidate(candidate)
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
            _copy_candidate(initial_result.reactions[0])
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
        candidate = _copy_candidate(initial.candidate) if initial is not None and initial.candidate is not None else None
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
            return _copy_candidate(_cached) if _cached is not None else None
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
        visits = 0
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
            visits += len(active)
            if visits >= _ORDER_GATE_SCAN_BUDGET and limit - scan >= _ORDER_GATE_INDEX_MIN_REMAINING:
                return self._indexed_gate_confirmation(direction, reset_index, scan + 1, limit, active)
        return None

    def _indexed_gate_confirmation(self, direction, reset_index, start, end, active):
        """Resolve the remaining race by strict crossings in the main index."""
        index = shared_lower_timeframe_index(self.candles)
        bullish = direction == "bullish"
        find_break = index.first_greater if bullish else index.first_less
        find_invalidation = index.first_less if bullish else index.first_greater
        first_tag, context_tag = ("RED", "GREEN") if bullish else ("GREEN", "RED")
        candles = self.candles

        def find_confirmed(candidate, left, right):
            # The confirmation price and invalidation boundary stay fixed.
            # Only the opposite edge can move while this candidate is open.
            price = candidate.box_top if bullish else candidate.box_bottom
            reached = find_break(left, right, price)
            if reached is None:
                return None
            boundary = candidate.leg_boundary_value
            if boundary is not None:
                invalidation = find_invalidation(left, reached + 1, boundary)
                if invalidation is not None and (
                    invalidation < reached
                    or self._owner_boundary_before_confirmation(direction, candidate, candles[reached])
                ):
                    return None
            return reached

        winner = None
        upper = end + 1
        # Candidates are visited in First order. Once a Break is found, only
        # an earlier Break can replace it. A tied Break keeps the earlier First.
        for candidate in active:
            reached = find_confirmed(candidate, start, upper)
            if reached is not None:
                winner = candidate, start
                upper = reached
        for first in range(start, end):
            if first + 1 >= upper:
                break
            if candles[first].tag != first_tag or candles[first - 1].tag != context_tag:
                continue
            candidate = self._build_direct_candidate(direction, reset_index, first)
            if candidate is None:
                continue
            reached = find_confirmed(candidate, first + 1, upper)
            if reached is not None:
                winner = candidate, first + 1
                upper = reached
        if winner is None:
            return None

        candidate, lower = winner
        candle = candles[upper]
        if bullish:
            _, source = self.minimum_low(lower, upper)
            if source.low < candidate.box_bottom:
                candidate.box_bottom = source.low
                candidate.box_bottom_source_idx = source.index
                candidate.box_bottom_source_time = source.display_time
        else:
            _, source = self.maximum_high(lower, upper)
            if source.high > candidate.box_top:
                candidate.box_top = source.high
                candidate.box_top_source_idx = source.index
                candidate.box_top_source_time = source.display_time
        candidate.break_idx = candle.index
        candidate.break_time = candle.display_time
        self._refine(direction, candidate, candle)
        return candidate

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
                            index, _copy_candidate(previous), _copy_candidate(candidate) if candidate is not None else None,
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
                        previous = _copy_candidate(candidate)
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
                        previous = _copy_candidate(candidate)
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
        self._lower = self._lower_history((), lower)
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
            reactions=[_copy_candidate(candidate) for candidate in result.reactions],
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
        self._validate_lower(lower, previous_lower)
        if lower[0].timestamp < candles[0].timestamp or lower[-1].timestamp >= candles[-1].timestamp + self._timeframe:
            raise LiveReactionUnavailable("Lower candles must fall inside the newly committed main range.")

    def _lower_history(self, previous, incoming):
        return [*previous, *incoming]

    def _validate_lower(self, lower, previous_lower):
        for candle in lower:
            if previous_lower is None:
                valid = candle.index == 0
            else:
                valid = candle.index == previous_lower.index + 1 and candle.timestamp > previous_lower.timestamp
            if not valid:
                raise LiveReactionUnavailable("Lower candles must extend the committed chronology.")
            previous_lower = candle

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
        next_lower = self._lower_history(self._lower, lower)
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
                    checkpoint.cursor, previous=_copy_candidate(checkpoint.cursor.previous),
                    candidate=_copy_candidate(checkpoint.cursor.candidate) if checkpoint.cursor.candidate is not None else None,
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


