"""Production trading pipeline orchestration, input normalization, and serialization.

Owns request parsing, raw-range isolation, candle construction, engine loading,
stage orchestration, progress/timing telemetry, and JSON serialization. Trading
validity/ownership rules belong to their calculation engines; this module must
not reimplement them.
"""

from __future__ import annotations

import argparse
import gc
import importlib.util
import json
import sys
from bisect import bisect_left
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from decimal import Decimal
from functools import lru_cache, partial
from pathlib import Path
from time import perf_counter
from typing import Callable, Iterable, Sequence
from zoneinfo import ZoneInfo

# This bridge lives in ``engine/bridge`` while the calculation modules live in
# the sibling ``engine/pipeline`` package.  Put that directory on the module
# search path before importing shared helpers or dynamically loading detectors.
# The detector files intentionally keep their flat local imports
# (``core_utils`` / ``direction_policy``), so this single bootstrap point keeps
# every production module aligned with the deployed folder structure.
_ENGINE_ROOT = Path(__file__).resolve().parents[1]
_PIPELINE_DIR = _ENGINE_ROOT / "pipeline"
for _import_root in (_ENGINE_ROOT.parent, _PIPELINE_DIR):
    if str(_import_root) not in sys.path:
        sys.path.insert(0, str(_import_root))

from engine.buy_algorithm import calculate_buy_positions
from engine.sell_algorithm import calculate_sell_positions
from engine.pipeline.position_rules import (
    calculate_liquidity, favorable_extreme_lookup, source_event_lookup,
)
from core_utils import as_decimal, order_identity
from order_audit_engine import accepted_audit_entries, order_b_leg_identity
from true_false import apply_true_false, repair_crossing_lookup

_DTFMT = "{:04d}-{:02d}-{:02d} {:02d}:{:02d}:{:02d}"


TRADING_PIPELINE_VERSION = "1.16.0"
TRADING_PIPELINE_IMPLEMENTATION_VERSION = "1.23.10"
TRADING_PIPELINE_LAST_MODIFIED = "2026-12-20T19:23:47+03:30"
MBL_EXTENSION_CANDLES = 400
_WORKER_GC_THRESHOLD = 48_000

TEHRAN = ZoneInfo("Asia/Tehran")
_progress_sink = ContextVar("progress_sink", default=None)


@contextmanager
def progress_events_to(sink):
    token = _progress_sink.set(sink)
    try:
        yield
    finally:
        _progress_sink.reset(token)


def emit_progress(status: str, label: str, duration_ms: float | None = None, **details):
    """Send machine-readable lifecycle events without contaminating JSON stdout."""
    event = {"status": status, "label": label, **details}
    if duration_ms is not None:
        event["durationMs"] = round(duration_ms, 2)
    sink = _progress_sink.get()
    if sink is None:
        print(f"QG_PROGRESS:{json.dumps(event, separators=(',', ':'))}", file=sys.stderr, flush=True)
    else:
        sink(event)


def timed(timings: dict[str, float], label: str, work):
    """Measure an existing pipeline phase without changing its inputs or output."""
    started = perf_counter()
    emit_progress("started", label)
    try:
        return work()
    finally:
        duration_ms = (perf_counter() - started) * 1000
        timings[label] = timings.get(label, 0.0) + duration_ms
        emit_progress("completed", label, duration_ms)


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load reaction engine: {path}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def load_engine(path: Path):
    return load_module("reaction_engine", path)


_local_dt_cache: dict[int, datetime] = {}


def local_datetime(epoch: int) -> datetime:
    cached = _local_dt_cache.get(epoch)
    if cached is not None:
        return cached
    result = datetime.fromtimestamp(epoch, TEHRAN).replace(tzinfo=None)
    _local_dt_cache[epoch] = result
    return result


_epoch_cache: dict[datetime, int] = {}


def epoch(local: datetime) -> int:
    cached = _epoch_cache.get(local)
    if cached is not None:
        return cached
    result = int(local.replace(tzinfo=TEHRAN).timestamp())
    _epoch_cache[local] = result
    return result


_display_epoch_cache: dict[str, int] = {}


def display_epoch(value: str | datetime) -> int:
    """Convert each engine display or native timestamp once per calculation."""
    if isinstance(value, datetime):
        return epoch(value)
    cached = _display_epoch_cache.get(value)
    if cached is not None:
        return cached
    # Native display times use the canonical ISO calendar form. Preserve the
    # original parser for the other spellings accepted by strptime.
    if type(value) is str and len(value) == 19 and value[10] == " ":
        try:
            stamp = datetime.fromisoformat(value)
        except ValueError:
            stamp = None
        if stamp is not None and stamp.isoformat(" ") == value:
            result = epoch(stamp)
            _display_epoch_cache[value] = result
            return result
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
    decimal_prices: dict[Decimal, Decimal] = {}

    def cached_decimal(value: object) -> Decimal:
        # Exact JSON prices are already Decimal. Preserve the first equivalent
        # representation with one lookup, including its exponent and sign.
        if type(value) is Decimal:
            return decimal_prices.setdefault(value, value)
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
        self._prices: dict[type, dict[object, Decimal]] = {}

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
        new_prices: dict[type, dict[object, Decimal]] = {}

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
            kind = type(value)
            prices = self._prices.get(kind)
            if prices is not None:
                saved = prices.get(value)
                if saved is not None:
                    return saved
            staged = new_prices.get(kind)
            if staged is None:
                staged = new_prices[kind] = {}
            saved = staged.get(value)
            if saved is None:
                saved = staged[value] = as_decimal(value)
            return saved

        seconds, main = _aggregate_candle_buckets(
            checked_rows(), self.timeframe, cached_decimal,
            second_tail=second_tail, main_tail=main_tail, lower_only=shared_main,
        )
        old_second_suffix = self.second_buckets[dirty_second:]
        old_main_suffix = self.main_buckets[dirty_main:] if not shared_main else []
        old_last_time = self.last_raw_time
        for kind, prices in new_prices.items():
            self._prices.setdefault(kind, {}).update(prices)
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
            for kind, prices in new_prices.items():
                committed = self._prices[kind]
                for value in prices:
                    del committed[value]
                if not committed:
                    del self._prices[kind]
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
    for index, item in enumerate(buckets, start=start_index):
        stamp = local(item["time"])
        append(candle_type(
            index=index,
            timestamp=stamp,
            display_time=stamp.isoformat(" ", timespec="seconds"),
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

def _index_selected(index: object, start_index: int | None, end_index: int | None) -> bool:
    return (
        start_index is None
        or end_index is None
        or start_index <= int(index) <= end_index
    )


def select_reaction_serialization_items(
    result, start_index=None, end_index=None, reaction_transform=None,
):
    """Select the exact legacy Reaction/Reset sequence once for both views.

    This is a presentation selection only.  It retains the legacy filtering
    and ordering verbatim while exposing the same finalized source objects to
    the optional Bridge Output projector.
    """
    resets = [
        item
        for item in result.resets
        if _index_selected(item.index, start_index, end_index)
    ]
    reactions = []
    for item in result.reactions:
        if not _index_selected(item.first_idx, start_index, end_index):
            continue
        public_item = reaction_transform(item) if reaction_transform is not None else item
        reactions.append((item, public_item))
    return reactions, resets


def serialize(
    result,
    start_index=None,
    end_index=None,
    reaction_transform=None,
    selected_items=None,
):
    """Serialize legacy Reaction/Reset output without changing its contract."""
    selected_reactions, selected_resets = (
        selected_items
        if selected_items is not None
        else select_reaction_serialization_items(
            result, start_index, end_index, reaction_transform
        )
    )
    resets = [{
        "index": item.index,
        "time": display_epoch(item.display_time),
        "secondTime": (
            display_epoch(item.second_time)
            if item.second_time is not None
            else None
        ),
        "brokenLevel": str(item.broken_level),
        "fromFirstIndex": item.from_first_idx,
    } for item in selected_resets]
    reactions = []
    for _item, public_item in selected_reactions:
        reactions.append({
            "firstIndex": public_item.first_idx,
            "firstTime": display_epoch(public_item.first_time),
            "boxTopSourceIndex": public_item.box_top_source_idx,
            "boxTopSourceTime": display_epoch(public_item.box_top_source_time),
            "boxTop": str(public_item.box_top),
            "boxBottomSourceIndex": public_item.box_bottom_source_idx,
            "boxBottomSourceTime": display_epoch(public_item.box_bottom_source_time),
            "boxBottom": str(public_item.box_bottom),
            "breakIndex": public_item.break_idx,
            "breakTime": display_epoch(public_item.break_time),
            "mode": public_item.mode,
        })
    return reactions, resets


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


def serialize_s_zones(items):
    return [{
        "direction": item.direction,
        "color": item.color,
        "formationType": item.formation_type,
        "aOrdinal": item.a_ordinal,
        "aSourceIndex": item.a_source_index,
        "aSourceTime": epoch(item.a_source_time),
        "aPrice": str(item.a_price),
        "aStopIndex": item.a_stop_index,
        "aStopTime": epoch(item.a_stop_time),
        "aStopEventTime": epoch(item.a_stop_event_time),
        "orderDirection": item.order_direction,
        "orderReactionNumber": item.order_reaction_number,
        "orderMode": item.order_mode,
        "orderFirstIndex": item.order_first_index,
        "orderFirstTime": (
            epoch(item.order_first_time) if item.order_first_time is not None else None
        ),
        "orderBreakIndex": item.order_break_index,
        "orderBreakTime": (
            epoch(item.order_break_time) if item.order_break_time is not None else None
        ),
        "orderConfirmationTime": (
            epoch(item.order_confirmation_time)
            if item.order_confirmation_time is not None
            else None
        ),
        "orderBoxTop": str(item.order_box_top) if item.order_box_top is not None else None,
        "orderBoxTopSourceIndex": item.order_box_top_source_index,
        "orderBoxTopSourceTime": (
            epoch(item.order_box_top_source_time)
            if item.order_box_top_source_time is not None
            else None
        ),
        "orderBoxBottom": (
            str(item.order_box_bottom) if item.order_box_bottom is not None else None
        ),
        "orderBoxBottomSourceIndex": item.order_box_bottom_source_index,
        "orderBoxBottomSourceTime": (
            epoch(item.order_box_bottom_source_time)
            if item.order_box_bottom_source_time is not None
            else None
        ),
        "orderStopLevel": (
            str(item.order_stop_level) if item.order_stop_level is not None else None
        ),
        "orderStopSourceIndex": item.order_stop_source_index,
        "orderStopSourceTime": (
            epoch(item.order_stop_source_time)
            if item.order_stop_source_time is not None
            else None
        ),
        "resetReactionNumber": item.reset_reaction_number,
        "resetTime": epoch(item.reset_time) if item.reset_time is not None else None,
        "sourceIndex": item.source_index,
        "sourceTime": epoch(item.source_time),
        "price": str(item.price),
        "decisionIndex": item.decision_index,
        "decisionTime": epoch(item.decision_time),
        "decisionEventTime": epoch(item.decision_event_time),
        "calculationValid": True,
    } for item in items]


def serialize_e_zones(items):
    return [{
        "direction": item.direction,
        "family": item.family,
        "number": item.number,
        "parentType": item.parent_type,
        "parentSourceIndex": item.parent_source_index,
        "parentSourceTime": epoch(item.parent_source_time),
        "parentPrice": str(item.parent_price),
        "parentStopIndex": item.parent_stop_index,
        "parentStopTime": epoch(item.parent_stop_time),
        "parentStopEventTime": epoch(item.parent_stop_event_time),
        "orderDirection": item.order_direction,
        "orderReactionNumber": item.order_reaction_number,
        "orderMode": item.order_mode,
        "orderCauses": list(item.order_causes),
        "orderParentStopCauseTime": (
            epoch(item.order_parent_stop_cause_time)
            if item.order_parent_stop_cause_time is not None else None
        ),
        "orderFirstIndex": item.order_first_index,
        "orderFirstTime": epoch(item.order_first_time),
        "orderBreakIndex": item.order_break_index,
        "orderBreakTime": epoch(item.order_break_time),
        "orderConfirmationTime": epoch(item.order_confirmation_time),
        "orderBoxTop": str(item.order_box_top),
        "orderBoxTopSourceIndex": item.order_box_top_source_index,
        "orderBoxTopSourceTime": epoch(item.order_box_top_source_time),
        "orderBoxBottom": str(item.order_box_bottom),
        "orderBoxBottomSourceIndex": item.order_box_bottom_source_index,
        "orderBoxBottomSourceTime": epoch(item.order_box_bottom_source_time),
        "orderStopLevel": str(item.order_stop_level),
        "orderStopSourceIndex": item.order_stop_source_index,
        "orderStopSourceTime": epoch(item.order_stop_source_time),
        "sourceIndex": item.source_index,
        "sourceTime": epoch(item.source_time),
        "price": str(item.price),
        "decisionIndex": item.decision_index,
        "decisionTime": epoch(item.decision_time),
        "decisionEventTime": epoch(item.decision_event_time),
    } for item in items]


def serialize_stopalls(items):
    return [{
        "direction": item.direction,
        "number": item.number,
        "sourceIndex": item.source_index,
        "sourceTime": epoch(item.source_time),
        "price": str(item.price),
        "decisionIndex": item.decision_index,
        "decisionTime": epoch(item.decision_time),
        "decisionEventTime": epoch(item.decision_event_time),
        "gateType": item.gate_type,
        "gateEventTime": epoch(item.gate_event_time),
        "stoppedBehaviorType": item.stopped_behavior_type,
        "stoppedBehaviorKey": item.stopped_behavior_key,
        "stoppedBehaviorCount": item.stopped_behavior_count,
        "underlyingEFamily": item.underlying_e_family,
        "underlyingENumber": item.underlying_e_number,
        "orderDirection": item.order_direction,
        "orderReactionNumber": item.order_reaction_number,
        "orderMode": item.order_mode,
        "orderCauses": list(item.order_causes),
        "orderParentStopCauseTime": (
            epoch(item.order_parent_stop_cause_time)
            if item.order_parent_stop_cause_time is not None else None
        ),
        "orderFirstIndex": item.order_first_index,
        "orderFirstTime": (
            epoch(item.order_first_time) if item.order_first_time is not None else None
        ),
        "orderBreakIndex": item.order_break_index,
        "orderBreakTime": (
            epoch(item.order_break_time) if item.order_break_time is not None else None
        ),
        "orderConfirmationTime": (
            epoch(item.order_confirmation_time)
            if item.order_confirmation_time is not None else None
        ),
        "orderBoxTop": (
            str(item.order_box_top) if item.order_box_top is not None else None
        ),
        "orderBoxTopSourceIndex": item.order_box_top_source_index,
        "orderBoxTopSourceTime": (
            epoch(item.order_box_top_source_time)
            if item.order_box_top_source_time is not None else None
        ),
        "orderBoxBottom": (
            str(item.order_box_bottom) if item.order_box_bottom is not None else None
        ),
        "orderBoxBottomSourceIndex": item.order_box_bottom_source_index,
        "orderBoxBottomSourceTime": (
            epoch(item.order_box_bottom_source_time)
            if item.order_box_bottom_source_time is not None else None
        ),
        "orderStopLevel": (
            str(item.order_stop_level) if item.order_stop_level is not None else None
        ),
        "orderStopSourceIndex": item.order_stop_source_index,
        "orderStopSourceTime": (
            epoch(item.order_stop_source_time)
            if item.order_stop_source_time is not None else None
        ),
        "stopIndex": item.stop_index,
        "stopTime": epoch(item.stop_time) if item.stop_time else None,
        "stopEventTime": epoch(item.stop_event_time) if item.stop_event_time else None,
    } for item in items]


def bridge_datetime(value: object | None) -> str | None:
    """Format a native Tehran-local timestamp for the YAML-facing view."""
    if value is None:
        return None
    if isinstance(value, str):
        return value
    if not isinstance(value, datetime):
        return None
    return _DTFMT.format(
        value.year, value.month, value.day,
        value.hour, value.minute, value.second,
    )


def bridge_direction(direction: str) -> str:
    return str(direction).title()


def bridge_mode(mode: object) -> str | None:
    return {"A": "Leg Start", "B": "Normal"}.get(str(mode))


def bridge_color(value: object | None) -> str | None:
    if value in (None, ""):
        return None
    return str(value).title()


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


def _bridge_order_identity(item: object) -> tuple[int, int] | None:
    first_index = getattr(item, "order_first_index", None)
    break_index = getattr(item, "order_break_index", None)
    if first_index is None or break_index is None:
        return None
    return order_identity(int(first_index), int(break_index))


class BridgeProjection:
    """Read-only formatter for the optional, finalized Bridge Output mapping.

    The constructor receives only final selection/audit facts.  It owns newly
    allocated dictionaries and indexes and does not mutate detector data,
    lifecycle state, or legacy serializer output.
    """

    def __init__(
        self,
        *,
        direction: str,
        market: MarketContext,
        prepared_order_audit: list[object],
        order_direction: str,
    ) -> None:
        self.direction = direction
        self.market = market
        self.order_direction = order_direction
        self.audit_by_identity: dict[tuple[int, int], object] = {
            order_identity(
                int(getattr(item["reaction"], "first_idx")),
                int(getattr(item["reaction"], "break_idx")),
            ): item
            for item in prepared_order_audit
        }
        self._stop_causes = {}
        for identity, prepared in self.audit_by_identity.items():
            for cause in prepared["causes"]:
                kind = cause.get("kind")
                if kind == "parent-stop":
                    key = cause.get("parentSourceTime"), cause.get("eventTime")
                elif kind == "reset-leg":
                    key = cause.get("postBehaviorSourceTime"), cause.get("postBehaviorStopTime")
                else:
                    continue
                self._stop_causes.setdefault(key, []).append((identity, prepared, cause))

    def physical_order(self, prepared: object | None) -> dict[str, object] | None:
        """Project one final accepted physical Order by canonical identity."""
        if prepared is None:
            return None
        entry = prepared["entry"]
        reaction = prepared["reaction"]
        first_index = int(getattr(reaction, "first_idx"))
        break_index = int(getattr(reaction, "break_idx"))
        if not (
            0 <= first_index < len(self.market.candles)
            and 0 <= break_index < len(self.market.candles)
        ):
            return None
        crossed = prepared.get("crossed")
        stop_time = crossed[1] if crossed is not None else None
        stop_event_time = crossed[2] if crossed is not None else None
        confirmation = _bridge_reaction_confirmation(
            self.market,
            self.order_direction,
            reaction,
        )
        return {
            "firstCandle": {
                "time": bridge_datetime(
                    getattr(self.market.candles[first_index], "timestamp")
                ),
            },
            "breakoutCandle": {
                "time": bridge_datetime(
                    getattr(self.market.candles[break_index], "timestamp")
                ),
                "eventTime": bridge_datetime(confirmation),
            },
            "stop": {
                "price": str(entry["stop_level"]),
                **_bridge_stop_view(
                    self.market,
                    self.order_direction,
                    entry["stop_level"],
                    stop_time,
                    stop_event_time,
                ),
            },
        }

    def parent_order(self, behavior: object) -> dict[str, object] | None:
        """Return a behavior's recorded formation/decision Order, if final."""
        identity = _bridge_order_identity(behavior)
        return self.physical_order(
            self.audit_by_identity.get(identity) if identity is not None else None
        )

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
        for identity, prepared, cause in self._stop_causes.get((source_time, strict_stop_event), ()):
            if cause.get("kind") == "parent-stop":
                if cause.get("parentType") != parent_type:
                    continue
                recorded_family = cause.get("parentFamily")
                if parent_family is None:
                    if recorded_family not in (None, ""):
                        continue
                elif recorded_family != parent_family:
                    continue
            else:
                post_type = cause.get("postBehaviorType")
                if not (post_type == parent_type
                        or post_type == "E" and parent_type.startswith("E")
                        or post_type == "StopAll" and parent_type.startswith("StopAll")):
                    continue
            matching[identity] = prepared
        if len(matching) != 1:
            return None
        return self.physical_order(next(iter(matching.values())))

    def order_audit(self, prepared: object) -> dict[str, object]:
        """Project final accepted audit evidence using the physical formatter."""
        entry = prepared["entry"]
        reaction = prepared["reaction"]
        physical = self.physical_order(prepared)
        if physical is None:
            raise RuntimeError("Bridge Output received an invalid final Order Audit")
        causes = []
        for cause in prepared["causes"]:
            if cause["kind"] == "parent-stop":
                causes.append({
                    "kind": "parent-stop",
                    "parentType": cause["parentType"],
                    "parentFamily": bridge_color(cause["parentFamily"]),
                    "eventTime": bridge_datetime(cause["eventTime"]),
                    "parentSourceTime": bridge_datetime(cause["parentSourceTime"]),
                })
            elif cause["kind"] == "reset-leg":
                causes.append({
                    key: bridge_datetime(value) if isinstance(value, datetime) else value
                    for key, value in cause.items()
                })
        return {
            "type": "Order Audit",
            "direction": bridge_direction(self.order_direction),
            "mode": bridge_mode(getattr(reaction, "mode")),
            "firstCandle": {
                "index": int(getattr(reaction, "first_idx")),
                **physical["firstCandle"],
            },
            "structure": {
                "boxTop": {
                    "time": bridge_datetime(
                        getattr(reaction, "box_top_source_time", None)
                    ),
                    "price": str(getattr(reaction, "box_top", None)),
                },
                "boxBottom": {
                    "time": bridge_datetime(
                        getattr(reaction, "box_bottom_source_time", None)
                    ),
                    "price": str(getattr(reaction, "box_bottom", None)),
                },
                "breakoutCandle": {
                    "index": int(getattr(reaction, "break_idx")),
                    **physical["breakoutCandle"],
                },
            },
            "stop": {
                "level": str(entry["stop_level"]),
                "sourceTime": bridge_datetime(entry["stop_source_time"]),
                "stoppedAt": {
                    "time": physical["stop"]["time"],
                    "eventTime": physical["stop"]["eventTime"],
                },
            },
            "causes": causes,
        }


def _bridge_parent_stop(
    projection: BridgeProjection,
    detector: object | None,
    parent_type: str,
    item: object,
) -> tuple[datetime | None, datetime | None]:
    """Read an existing E-lifecycle stop; never perform a new stop search."""
    if detector is None:
        return None, None
    try:
        found = detector.parent_stop(parent_type, item)
    except (AttributeError, TypeError, ValueError):
        return None, None
    if found is None:
        return None, None
    index, event_time = found
    if not 0 <= int(index) < len(projection.market.candles):
        return None, None
    return getattr(projection.market.candles[int(index)], "timestamp"), event_time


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


def _bridge_behavior_stop(
    projection: BridgeProjection,
    direction: str,
    price: object,
    stop_time: datetime | None,
    stop_event_time: datetime | None,
) -> dict[str, object]:
    return {
        **_bridge_stop_view(
            projection.market, direction, price, stop_time, stop_event_time
        ),
        "price": str(price),
    }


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


def _bridge_project_reaction(
    projection: BridgeProjection,
    direction: str,
    raw: object,
    public: object,
) -> dict[str, object]:
    first_index = int(getattr(raw, "first_idx"))
    break_index = int(getattr(raw, "break_idx"))
    return {
        "type": "Reaction",
        "direction": bridge_direction(direction),
        "mode": bridge_mode(getattr(public, "mode")),
        "firstCandle": {
            "color": bridge_color(
                getattr(projection.market.candles[first_index], "tag")
            ),
            "time": bridge_datetime(
                getattr(projection.market.candles[first_index], "timestamp")
            ),
        },
        "structure": {
            "boxTop": {
                "time": bridge_datetime(getattr(public, "box_top_source_time")),
                "price": str(getattr(public, "box_top")),
            },
            "boxBottom": {
                "time": bridge_datetime(getattr(public, "box_bottom_source_time")),
                "price": str(getattr(public, "box_bottom")),
            },
            "breakoutCandle": {
                "time": bridge_datetime(
                    getattr(projection.market.candles[break_index], "timestamp")
                ),
                "eventTime": bridge_datetime(
                    _bridge_reaction_confirmation(
                        projection.market, direction, raw
                    )
                ),
            },
        },
    }


def _bridge_project_reset(
    projection: BridgeProjection,
    direction: str,
    reset: object,
) -> dict[str, object]:
    first_index = int(getattr(reset, "from_first_idx"))
    previous_time = (
        getattr(projection.market.candles[first_index], "timestamp")
        if 0 <= first_index < len(projection.market.candles)
        else None
    )
    return {
        "type": "Reset",
        "direction": bridge_direction(direction),
        "occurredAt": {
            "time": bridge_datetime(getattr(reset, "display_time", None)),
            "eventTime": bridge_datetime(getattr(reset, "second_time", None)),
        },
        "previousReaction": {"firstCandle": {"time": bridge_datetime(previous_time)}},
        "brokenLevel": str(getattr(reset, "broken_level")),
    }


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


def _bridge_project_s(
    projection: BridgeProjection,
    direction: str,
    item: object,
    e_detector: object | None,
) -> dict[str, object]:
    stop_time, stop_event_time = _bridge_parent_stop(
        projection, e_detector, "S", item
    )
    strict_stop_event = _bridge_proven_strict_event(
        projection.market, direction, getattr(item, "price"), stop_event_time
    )
    color = str(getattr(item, "color", "")).lower()
    formation = None
    if color == "blue":
        formation = {
            "simple": "Type-1",
            "advanced": "Type-2",
            "type3": "Type-3",
            "type4": "Type-4",
        }.get(str(getattr(item, "formation_type", "")).lower())
    return {
        "type": "S",
        "direction": bridge_direction(direction),
        "color": bridge_color(getattr(item, "color")),
        "formation": formation,
        "formedAt": {
            "time": bridge_datetime(getattr(item, "source_time")),
            "price": str(getattr(item, "price")),
        },
        "parent": {
            "behavior": {
                "type": "A",
                "formedAt": {
                    "time": bridge_datetime(getattr(item, "a_source_time")),
                    "price": str(getattr(item, "a_price")),
                },
                "stoppedAt": _bridge_stop_view(
                    projection.market,
                    direction,
                    getattr(item, "a_price"),
                    getattr(item, "a_stop_time"),
                    getattr(item, "a_stop_event_time"),
                ),
            },
            "order": projection.parent_order(item),
        },
        "currentOrder": projection.current_order(
            item, "S", str(getattr(item, "color")), strict_stop_event
        ),
        "stop": _bridge_behavior_stop(
            projection, direction, getattr(item, "price"), stop_time, stop_event_time
        ),
    }


def _bridge_source_index(item: object) -> tuple[int, datetime] | None:
    source_index = getattr(item, "source_index", None)
    source_time = getattr(item, "source_time", None)
    if source_index is None or source_time is None:
        return None
    return int(source_index), source_time


def _bridge_parent_behavior_for_e(
    projection: BridgeProjection,
    direction: str,
    item: object,
    s_by_source: dict[tuple[int, datetime], object],
    e_by_source: dict[tuple[int, datetime], object],
    stopall_by_source: dict[tuple[int, datetime], object],
) -> dict[str, object]:
    parent_type = str(getattr(item, "parent_type"))
    parent_identity = (
        int(getattr(item, "parent_source_index")),
        getattr(item, "parent_source_time"),
    )
    parent = None
    color = None
    number = None
    if parent_type == "S":
        parent = s_by_source.get(parent_identity)
        color = bridge_color(getattr(parent, "color", None))
    elif parent_type == "E":
        parent = e_by_source.get(parent_identity)
        color = bridge_color(getattr(parent, "family", None))
        number = getattr(parent, "number", None)
    elif parent_type == "StopAll":
        parent = stopall_by_source.get(parent_identity)
        number = getattr(parent, "number", None)
    return {
        "type": parent_type,
        "color": color,
        "number": number,
        "formedAt": {
            "time": bridge_datetime(getattr(item, "parent_source_time")),
            "price": str(getattr(item, "parent_price")),
        },
        "stoppedAt": _bridge_stop_view(
            projection.market,
            direction,
            getattr(item, "parent_price"),
            getattr(item, "parent_stop_time"),
            getattr(item, "parent_stop_event_time"),
        ),
    }


def _bridge_project_e(
    projection: BridgeProjection,
    direction: str,
    item: object,
    e_detector: object | None,
    s_by_source: dict[tuple[int, datetime], object],
    e_by_source: dict[tuple[int, datetime], object],
    stopall_by_source: dict[tuple[int, datetime], object],
) -> dict[str, object]:
    stop_time, stop_event_time = _bridge_parent_stop(
        projection, e_detector, "E", item
    )
    strict_stop_event = _bridge_proven_strict_event(
        projection.market, direction, getattr(item, "price"), stop_event_time
    )
    return {
        "type": "E",
        "direction": bridge_direction(direction),
        "color": bridge_color(getattr(item, "family")),
        "number": int(getattr(item, "number")),
        "formedAt": {
            "time": bridge_datetime(getattr(item, "source_time")),
            "price": str(getattr(item, "price")),
        },
        "parent": {
            "behavior": _bridge_parent_behavior_for_e(
                projection,
                direction,
                item,
                s_by_source,
                e_by_source,
                stopall_by_source,
            ),
            "order": projection.parent_order(item),
        },
        "currentOrder": projection.current_order(
            item,
            f"E{int(getattr(item, 'number'))}",
            str(getattr(item, "family")),
            strict_stop_event,
        ),
        "stop": _bridge_behavior_stop(
            projection, direction, getattr(item, "price"), stop_time, stop_event_time
        ),
    }


def _bridge_project_stopall(
    projection: BridgeProjection,
    direction: str,
    item: object,
) -> dict[str, object]:
    donor_type = getattr(item, "donor_type", None)
    donor_price = getattr(item, "donor_price", None)
    donor_stop_time = getattr(item, "donor_stop_time", None)
    donor_stop_event_time = getattr(item, "donor_stop_event_time", None)
    own_stop_event = _bridge_proven_strict_event(
        projection.market,
        direction,
        getattr(item, "price"),
        getattr(item, "stop_event_time"),
    )
    formation = {
        "sequence-group-stop": "Type-1",
        "stopall-stop": "Type-2",
        "opposite-s-group-stop": "Type-3",
    }.get(getattr(item, "gate_type", None))
    return {
        "type": "StopAll",
        "direction": bridge_direction(direction),
        "number": int(getattr(item, "number")),
        "formation": formation,
        "formedAt": {
            "time": bridge_datetime(getattr(item, "source_time")),
            "price": str(getattr(item, "price")),
        },
        "parent": {
            "behavior": {
                "type": donor_type,
                "color": bridge_color(getattr(item, "donor_color", None)),
                "number": getattr(item, "donor_number", None),
                "formedAt": {
                    "time": bridge_datetime(
                        getattr(item, "donor_source_time", None)
                    ),
                    "price": str(donor_price) if donor_price is not None else None,
                },
                # Donor stop metadata remains independent from the group-level
                # gate. Type-3 S-Red promotion consequently keeps this null
                # unless an actual donor stop was retained.
                "stoppedAt": _bridge_stop_view(
                    projection.market,
                    direction,
                    donor_price,
                    donor_stop_time,
                    donor_stop_event_time,
                ),
            },
            "order": projection.parent_order(item),
        },
        "currentOrder": projection.current_order(
            item,
            f"StopAll{int(getattr(item, 'number'))}",
            None,
            own_stop_event,
        ),
        "stop": _bridge_behavior_stop(
            projection,
            direction,
            getattr(item, "price"),
            getattr(item, "stop_time"),
            getattr(item, "stop_event_time"),
        ),
    }


def _bridge_audit_order_key(
    prepared: object, detector: object,
) -> tuple[int, int]:
    reaction = prepared["reaction"]
    return (
        epoch(detector.candles[int(getattr(reaction, "first_idx"))].timestamp),
        epoch(detector.candles[int(getattr(reaction, "break_idx"))].timestamp),
    )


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


def validate_order_audit_bridge(
    prepared_items, s_zones, e_zones, stopalls,
) -> None:
    """Assert that public behavior Order provenance matches canonical OrderAudit.

    This is a bridge consistency invariant only; it does not choose, rank, or
    reconstruct Orders.  All trading ownership decisions remain in the
    calculation engines.  Every public S/E/StopAll carrying a physical Order
    identity must reference an identity retained by the already-resolved audit.
    The resolved audit must also keep one owner per exact parent-stop cause.
    """
    audit_identities = {
        order_identity(
            int(getattr(item["reaction"], "first_idx")),
            int(getattr(item["reaction"], "break_idx")),
        )
        for item in prepared_items
    }

    missing: list[str] = []
    for behavior_type, items in (
        ("S", s_zones), ("E", e_zones), ("StopAll", stopalls)
    ):
        for item in items:
            first_index = getattr(item, "order_first_index", None)
            break_index = getattr(item, "order_break_index", None)
            if first_index is None or break_index is None:
                continue
            identity = order_identity(int(first_index), int(break_index))
            if identity in audit_identities:
                continue
            missing.append(
                f"{behavior_type}@{getattr(item, 'source_time', None)!s}"
                f"->{identity}"
            )
    if missing:
        raise RuntimeError(
            "OrderAudit bridge invariant failed; public behavior references "
            "an Order identity absent from canonical audit: " + ", ".join(missing)
        )

    parent_owner: dict[tuple[object, object, object, object], tuple[int, int]] = {}
    duplicate_parent_causes: list[str] = []
    for prepared in prepared_items:
        reaction = prepared["reaction"]
        identity = order_identity(
            int(getattr(reaction, "first_idx")),
            int(getattr(reaction, "break_idx")),
        )
        for cause in prepared["causes"]:
            if cause.get("kind") != "parent-stop":
                continue
            key = (
                cause.get("parentType"),
                cause.get("parentFamily"),
                cause.get("eventTime"),
                cause.get("parentSourceTime"),
            )
            previous = parent_owner.setdefault(key, identity)
            if previous != identity:
                duplicate_parent_causes.append(f"{key!r}:{previous}->{identity}")
    if duplicate_parent_causes:
        raise RuntimeError(
            "OrderAudit bridge invariant failed; one exact parent-stop owns "
            "multiple physical Orders: " + ", ".join(duplicate_parent_causes)
        )


def serialize_order_audit(prepared_items, detector):
    """Serialize already-resolved Order Audit identities without business filtering."""
    output = []
    for prepared in prepared_items:
        entry = prepared["entry"]
        reaction = prepared["reaction"]
        crossed = prepared["crossed"]
        first_index = int(getattr(reaction, "first_idx"))
        causes = []
        for cause in prepared["causes"]:
            if cause["kind"] == "parent-stop":
                causes.append({
                    "kind": "parent-stop",
                    "parentType": cause["parentType"],
                    "parentFamily": cause["parentFamily"],
                    "eventTime": epoch(cause["eventTime"]),
                    "parentSourceTime": epoch(cause["parentSourceTime"]),
                })
            elif cause["kind"] == "reset-leg":
                causes.append({
                    key: epoch(value) if isinstance(value, datetime) else value
                    for key, value in cause.items()
                })
        output.append({
            "direction": detector.order_direction,
            "reactionNumber": int(
                getattr(reaction, "behavior_public_number", None)
                or entry["reaction_number"]
            ),
            "reactionMode": str(getattr(reaction, "mode")),
            "firstIndex": first_index,
            "firstTime": epoch(detector.candles[first_index].timestamp),
            "boxTopSourceIndex": int(getattr(reaction, "box_top_source_idx")),
            "boxTopSourceTime": display_epoch(getattr(reaction, "box_top_source_time")),
            "boxTop": str(getattr(reaction, "box_top")),
            "boxBottomSourceIndex": int(getattr(reaction, "box_bottom_source_idx")),
            "boxBottomSourceTime": display_epoch(getattr(reaction, "box_bottom_source_time")),
            "boxBottom": str(getattr(reaction, "box_bottom")),
            "breakIndex": int(getattr(reaction, "break_idx")),
            "breakTime": epoch(
                detector.candles[int(getattr(reaction, "break_idx"))].timestamp
            ),
            "stopLevel": str(entry["stop_level"]),
            "stopSourceIndex": entry["stop_source_index"],
            "stopSourceTime": epoch(entry["stop_source_time"]),
            "stopHitIndex": crossed[0] if crossed is not None else None,
            "stopHitTime": epoch(crossed[1]) if crossed is not None else None,
            "stopHitEventTime": epoch(crossed[2]) if crossed is not None else None,
            "causes": causes,
        })
    return sorted(output, key=lambda item: (item["firstTime"], item["breakTime"]))


@dataclass(frozen=True, slots=True)
class EngineBundle:
    reaction: object
    blue_line: object
    a_zone: object
    s_zone: object
    e_zone: object | None
    lifecycle: object | None
    primary: object | None = None


@dataclass(frozen=True, slots=True)
class MarketContext:
    seconds: Sequence[object]
    candles: list[object]
    lower_index: object
    chronology: object
    start_index: int
    end_index: int
    index_offset: int = 0
    initial_bullish_trend: bool = False
    initial_bearish_trend: bool = False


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


class RegimeSeconds(Sequence):
    """Bound a native candle sequence without copying a whole reversal suffix.

    Each access projects the regime-local ordinal. A nested window retains
    only the original sequence and its absolute offset. Its length stays
    fixed while the Live owner advances the verified backing prefix.
    """

    def __init__(self, rows, start, stop):
        if not 0 <= start <= stop <= len(rows):
            raise ValueError("Invalid native candle window.")
        self._length = stop - start
        if isinstance(rows, RegimeSeconds):
            self._rows, self._start = rows._rows, rows._start + start
        else:
            self._rows, self._start = rows, start

    def __len__(self):
        return self._length

    def __getitem__(self, index):
        if isinstance(index, slice):
            return [self[i] for i in range(*index.indices(self._length))]
        if index < 0:
            index += self._length
        if not 0 <= index < self._length:
            raise IndexError(index)
        item = self._rows[self._start + index]
        if item.index == index:
            return item
        return type(item)(index, item.timestamp, item.display_time, item.tag,
                          item.open, item.high, item.low, item.close)

    def _price_snapshot(self):
        # The primary mirror reads high and low only. Capture the original
        # row references in this exact window without allocating local candles.
        return tuple(self._rows[self._start:self._start + self._length])

    def validate_order(self):
        # The local ordinal is consecutive by construction.
        rows = self._rows
        return all(rows[i - 1].timestamp < rows[i].timestamp
                   for i in range(self._start + 1, self._start + self._length))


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
                   initial_bearish_trend=None, indexed_reaction=None, reindex_live=None):
    """Build a physically independent [start, stop) calculation context."""
    if not 0 <= start < stop <= len(market.candles):
        raise ValueError("Market segment must contain existing main candles.")
    first_time = market.candles[start].timestamp
    stop_time = (market.candles[stop].timestamp if stop < len(market.candles)
                 else market.candles[-1].timestamp + market.chronology.timeframe)
    left = bisect_left(market.chronology.second_times, first_time)
    right = bisect_left(market.chronology.second_times, stop_time)
    def reindex(rows):
        if indexed_reaction is None:
            return [replace(row, index=index) for index, row in enumerate(rows)]
        candle = indexed_reaction.Candle
        return [
            candle(index, row.timestamp, row.display_time, row.tag, row.open, row.high, row.low, row.close)
            if type(row) is candle else replace(row, index=index)
            for index, row in enumerate(rows)
        ]

    candles = market.candles[start:stop]
    native = (indexed_reaction is not None and left < right
              and type(market.seconds[left]) is indexed_reaction.Candle)
    seconds = RegimeSeconds(market.seconds, left, right) if native else market.seconds[left:right]
    if reindex_live is not None:
        candles, seconds = reindex_live(market.index_offset + start, candles, seconds)
    else:
        if indexed_reaction is None or start:
            candles = reindex(candles)
        if not native and (indexed_reaction is None or left):
            seconds = reindex(seconds)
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


def serialize_trend_transition(transition, market):
    """Expose the finalized event and actual fiftieth candle for presentation."""
    source = market.candles[transition.index]
    target_index = transition.index + 49
    target = market.candles[target_index] if target_index < len(market.candles) else None
    direction = getattr(transition, "target_direction", "bullish")
    bullish = direction == "bullish"
    prefix = "ph" if bullish else "pl"
    return {
        "id": f"{direction}:trend:{epoch(source.timestamp)}",
        "direction": direction, "previousDirection": "bearish" if bullish else "bullish",
        "sourceIndex": transition.index + market.index_offset,
        "sourceTime": epoch(source.timestamp), "eventTime": epoch(transition.event_time),
        "level": str(transition.level), f"{prefix}Number": 3,
        f"{prefix}SourceIndex": transition.high.source_index + market.index_offset,
        f"{prefix}SourceTime": epoch(transition.high.source_time),
        "iconCandleIndex": target_index + market.index_offset if target is not None else None,
        "iconCandleTime": epoch(target.timestamp) if target is not None else None,
        "iconCandleHigh" if bullish else "iconCandleLow":
            str(target.high if bullish else target.low) if target is not None else None,
    }


def parse_arguments(argv=None):
    """Parse and validate the production pipeline command line."""
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--reaction-engine",
        "--engine",
        dest="reaction_engine",
        type=Path,
        required=True,
    )
    parser.add_argument(
        "--blue-line-engine",
        "--blue-engine",
        dest="blue_line_engine",
        type=Path,
        required=True,
    )
    parser.add_argument(
        "--a-zone-engine",
        "--a-engine",
        dest="a_zone_engine",
        type=Path,
        required=True,
    )
    parser.add_argument(
        "--s-zone-engine",
        "--s-engine",
        dest="s_zone_engine",
        type=Path,
        required=True,
    )
    parser.add_argument(
        "--e-zone-engine",
        "--e-engine",
        dest="e_zone_engine",
        type=Path,
        required=False,
    )
    parser.add_argument(
        "--lifecycle-engine",
        "--stopall-engine",
        dest="lifecycle_engine",
        type=Path,
        required=False,
    )
    parser.add_argument(
        "--blue-lines", choices=("enabled", "disabled"), default="enabled"
    )
    parser.add_argument(
        "--a-zones", choices=("enabled", "disabled"), default="enabled"
    )
    parser.add_argument(
        "--s-zones", choices=("enabled", "disabled"), default="enabled"
    )
    parser.add_argument(
        "--bridge-output",
        action="store_true",
        help="Add the presentation-only Bridge Output projection.",
    )
    parser.add_argument("--pl-ph", choices=("enabled", "disabled"), default="enabled")
    parser.add_argument("--extended-primary", action="store_true", help="Include independent E +n chart markers.")
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--timeframe", type=int, required=True)
    parser.add_argument("--raw-timeframe", type=int, default=1,
                        help="Duration in seconds of each closed RAW input candle.")
    parser.add_argument("--from-time", type=int, required=True)
    parser.add_argument("--to-time", type=int, required=True)
    parser.add_argument(
        "--direction", choices=("bullish", "bearish", "both"), required=True
    )
    args = parser.parse_args(argv)
    if args.timeframe < 1:
        raise ValueError("Timeframe must be at least one second.")
    if args.raw_timeframe < 1:
        raise ValueError("RAW timeframe must be at least one second.")
    return args


def load_engines(args, timings: dict[str, float]) -> EngineBundle:
    """Load every configured calculation engine exactly once."""
    reaction = timed(
        timings, "Load Reaction engine", lambda: load_engine(args.reaction_engine)
    )
    blue_line = timed(
        timings,
        "Load Blue Line engine",
        lambda: load_module("blue_line_detector", args.blue_line_engine),
    )
    a_zone = timed(
        timings, "Load A engine", lambda: load_module("a_zone_detector", args.a_zone_engine)
    )
    s_zone = timed(
        timings, "Load S engine", lambda: load_module("s_zone_detector", args.s_zone_engine)
    )
    e_zone = (
        timed(
            timings,
            "Load E engine",
            lambda: load_module("e_zone_detector", args.e_zone_engine),
        )
        if args.e_zone_engine is not None
        else None
    )
    lifecycle_path = args.lifecycle_engine or (_PIPELINE_DIR / "lifecycle_engine.py")
    lifecycle = timed(
        timings,
        "Load Lifecycle engine",
        lambda: load_module("lifecycle_engine", lifecycle_path),
    )
    primary = (
        load_module("PL_PH_detector", _PIPELINE_DIR / "PL_PH_detector.py")
        if getattr(args, "pl_ph", "disabled") == "enabled" else None
    )
    return EngineBundle(reaction, blue_line, a_zone, s_zone, e_zone, lifecycle, primary)


def decode_raw_json(data: bytes):
    # This cache is local to one decode and keyed by the original token.
    # Equal Decimal values with different scales or signs keep their bytes.
    return json.loads(data, parse_float=lru_cache(maxsize=65_536)(Decimal))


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
        lambda: decode_raw_json(source_bytes),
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
        main_index = lower_index if candles is seconds else reaction.shared_lower_timeframe_index(candles)
        chronology = reaction.MarketChronology(candles, seconds, args.timeframe, lower_index, main_index)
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

@dataclass(slots=True)
class PipelineState:
    """Mutable calculation state shared across direction serialization passes."""

    directions: tuple[str, ...]
    results: dict[str, object]
    reusable_full_context: bool
    initial_order_geometry: dict[str, object]
    internal_reaction_identities: dict[str, set[tuple[int, int]]]
    full_e_zones: dict[str, list[object]]
    full_stopalls_by_direction: dict[str, list[object]]
    full_e_detectors: dict[str, object]
    full_s_detectors: dict[str, object]
    full_lines_by_direction: dict[str, list[object]]
    full_a_by_direction: dict[str, list[object]]
    invalid_a_identities_by_direction: dict[str, set[tuple[datetime, int]]]
    invalid_s_identities_by_direction: dict[str, set[tuple[datetime, int]]]
    full_s_by_direction: dict[str, list[object]]
    full_s_candidates_by_direction: dict[str, list[object]]
    primary_result: object | None = None
    live_stages: object | None = None


@dataclass(slots=True)
class FullDirectionState:
    """Authoritative full-range behavior state for one trend direction."""

    e_zones: list[object]
    e_detector: object
    s_detector: object
    blue_lines: list[object]
    a_zones: list[object]
    invalid_a_identities: set[tuple[datetime, int]]
    invalid_s_identities: set[tuple[datetime, int]]
    s_zones: list[object]
    s_candidates: list[object]
    initial_s_zones: list[object]
    initial_order_audit: dict = field(default_factory=dict)
    stopalls: list[object] = field(default_factory=list)


def create_e_detector(
    direction: str,
    e_engine,
    full_results: dict[str, object],
    s_zones: list[object],
    chronology,
    geometry_detectors: dict[str, object],
    initial_order_audit,
    lifecycle_engine,
    *,
    blocked_order_first_times: set[datetime] | None = None,
    e_parent_order_first_exceptions: frozenset[tuple[datetime, datetime]] = frozenset(),
    invalid_s_root_identities: set[tuple[datetime, int]] | None = None,
    order_b_legs: Sequence[object] = (),
    live_continuation=None,
    order_geometry=None,
    live_scope=(),
    order_market=None,
):
    """Construct one E detector from shared geometry and physical Orders."""
    opposite = chronology.opposite_direction(direction)
    end_index = len(chronology.candles) - 1

    def direct_geometry(
        geometry_direction, geometry_start, geometry_end, gate_event
    ):
        if order_geometry is not None:
            return order_geometry(
                geometry_detectors[geometry_direction],
                geometry_direction, geometry_start, geometry_end, gate_event,
            )
        return geometry_detectors[geometry_direction].first_order_reaction_after_gate(
            geometry_direction,
            geometry_start,
            geometry_end,
            gate_event,
        )

    order_options = {}
    if live_continuation is not None:
        order_options = {
            "live_continuation": live_continuation,
            "live_scope": live_scope,
            "share_direct_orders": order_geometry is not None,
        }
    elif order_market is not None:
        order_options = {"order_market": order_market, "share_direct_orders": True}
    return e_engine.EZoneDetector(
        direction,
        full_results[direction].reactions,
        full_results[opposite].reactions,
        s_zones,
        full_results[opposite].resets,
        chronology,
        0,
        end_index,
        direct_geometry,
        blocked_order_first_times=blocked_order_first_times,
        e_parent_order_first_exceptions=e_parent_order_first_exceptions,
        initial_order_audit=initial_order_audit,
        sequence_priority=lifecycle_engine.sequence_priority,
        invalid_s_root_identities=invalid_s_root_identities,
        order_b_legs=order_b_legs,
        **order_options,
    )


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
    order_market=None,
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
        create_s = s_engine.SZoneDetector if live is None else live.create_s_detector
        s_detector = create_s(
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
    if shared_stages is None:
        s_accepted_a_sources = {item.source_time for item in eligible_a_zones}
        s_accepted_order_audit = accepted_audit_entries(s_detector.order_audit, s_accepted_a_sources)
    else:
        # Only the input ledger is shared. Each E pass still builds and
        # reconciles its own mutable physical Orders and provenance.
        s_accepted_order_audit = shared_stages.initial_order_audit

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
        order_market=order_market,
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
            order_market=order_market,
        )
        e_zones = timed(
            timings,
            f"E • {direction.title()} • S reconciliation",
            e_detector.detect,
        )
        s_zones = valid_s_zones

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
        stage_invalid_a_identities=stage_invalid_a_identities, candle_times=chronology.times,
        main_range_index=getattr(chronology, "main_range_index", None),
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
        candle_times=chronology.times,
        accepted_e_stop_events={
            stopped[1]
            for e_zone in e_zones
            if (stopped := e_detector.parent_stop("E", e_zone)) is not None
        },
        opposite_confirmation_finder=lambda reaction: chronology.reaction_confirmation(
            opposite, reaction
        ),
        e_parent_order_first_exceptions_out=e_parent_exceptions,
    )
    e_detector = create_e_detector(
        direction,
        e_engine,
        full_results,
        s_zones,
        chronology,
        geometry_detectors,
        accepted_orders,
        lifecycle_engine,
        blocked_order_first_times=blocked_order_first_times,
        e_parent_order_first_exceptions=e_parent_exceptions,
        invalid_s_root_identities=invalid_s_identities,
        order_b_legs=order_b_legs,
        live_continuation=live_e,
        order_geometry=order_geometry,
        live_scope=(feedback_index, "final"),
        order_market=order_market,
    )
    e_zones = timed(
        timings, f"E • {direction.title()} • final audit", e_detector.detect
    )

    # A still-open S candidate may be decided by the strict stop of a later
    # calculation-accepted physical Order in the same chronology.  Reconcile
    # against accepted ledgers only; arbitrary opposite Reactions are never
    # promoted into Orders by this pass.  Rebuild E once when S provenance or
    # decision chronology changes because E consumes S as authoritative input.
    shared_order_entries = [
        *accepted_orders.values(),
        *e_detector.order_audit.values(),
    ]
    reconciled_s_zones = s_detector.reconcile_shared_order_stops(
        s_zones, shared_order_entries
    )
    if reconciled_s_zones != s_zones:
        s_zones = reconciled_s_zones
        reconciled_by_identity = {
            (getattr(item, "a_source_time"), getattr(item, "source_time")): item
            for item in s_zones
        }
        s_candidates = [
            reconciled_by_identity.get(
                (getattr(item, "a_source_time"), getattr(item, "source_time")),
                item,
            )
            for item in s_candidates
        ]
        e_detector = create_e_detector(
            direction,
            e_engine,
            full_results,
            s_zones,
            chronology,
            geometry_detectors,
            accepted_orders,
            lifecycle_engine,
            blocked_order_first_times=blocked_order_first_times,
            e_parent_order_first_exceptions=e_parent_exceptions,
            invalid_s_root_identities=invalid_s_identities,
            order_b_legs=order_b_legs,
            live_continuation=live_e,
            order_geometry=order_geometry,
            live_scope=(feedback_index, "shared-order"),
            order_market=order_market,
        )
        e_zones = timed(
            timings,
            f"E • {direction.title()} • shared Order-stop reconciliation",
            e_detector.detect,
        )
        
    calculation_s_candidates = [
        item for item in s_candidates
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in stage_invalid_s_identities
    ]
    consumed_s_evidence = lifecycle_engine.consumed_s_evidence_after_larger_stop(
        calculation_s_candidates,
        s_zones,
        e_zones,
        direction,
        lambda item: e_detector.parent_stop("E", item),
        candles,
        candle_times=chronology.times,
    )

    def finalize_ledger(zones=e_zones):
        return _finalize_consumed_orders(e_detector, zones, accepted_orders, consumed_s_evidence)

    e_zones = (live_e.finalize_ledger(e_detector, consumed_s_evidence, finalize_ledger)
               if live_e is not None else finalize_ledger())

    s_zones = [
        item for item in s_zones
        if (getattr(item, "source_time"), int(getattr(item, "source_index")))
        not in invalid_s_identities
    ]

    return FullDirectionState(
        e_zones=e_zones,
        e_detector=e_detector,
        s_detector=s_detector,
        blue_lines=blue_lines,
        a_zones=a_zones,
        invalid_a_identities=invalid_a_identities,
        invalid_s_identities=invalid_s_identities,
        s_zones=s_zones,
        s_candidates=s_candidates,
        initial_s_zones=initial_s_zones,
        initial_order_audit=s_accepted_order_audit,
    )


def _finalize_consumed_orders(e_detector, e_zones, accepted_orders, consumed_s_evidence):
    # Preserve only physical Order identities already backed by accepted A
    # provenance. Provisional/S-owned A candidates must not reopen Order_A.
    independent_a_order_identities = frozenset(accepted_orders)
    for evidence_s, original_owner in consumed_s_evidence:
        owner = next(
            (
                item for item in e_zones
                if int(getattr(item, "source_index")) == int(getattr(original_owner, "source_index"))
                and getattr(item, "source_time") == getattr(original_owner, "source_time")
            ),
            None,
        )
        if owner is None:
            continue
        continuation = e_detector.continuation_chain_from_s(
            owner, evidence_s, independent_a_order_identities
        )
        e_zones = e_detector.replace_with_earlier_continuation(
            e_zones, owner, continuation
        )

    # Continuation replacement happens after the detector's normal final audit.
    # Rebuild the accepted ledger from the actual final E state so OrderAudit
    # cannot lag behind a branch that the lifecycle has just made authoritative.
    return e_detector.rebuild_accepted_order_audit(
        e_zones, supplemental_s_zones=[item for item, _ in consumed_s_evidence]
    )


def calculate_direction_with_order_b_feedback(
    direction: str,
    engines: EngineBundle,
    market: MarketContext,
    full_results: dict[str, object],
    geometry_detectors: dict[str, object],
    initial_order_geometry: dict[str, object],
    timings: dict[str, float],
    *,
    stopall_enabled: bool,
    live=None,
    order_market=None,
) -> FullDirectionState:
    """Recalculate only while proven Order_B causes change accepted state."""
    opposite = engines.reaction.opposite_direction(direction)
    order_b_legs: list[object] = []
    seen: set[tuple[object, ...]] = set()
    shared_stages: FullDirectionState | None = None
    for _pass in range(8):
        state = calculate_full_direction_state(
            direction, engines, market, full_results, geometry_detectors,
            initial_order_geometry, timings, order_b_legs=order_b_legs,
            shared_stages=shared_stages,
            live=live,
            feedback_index=_pass,
            order_market=order_market,
        )
        if shared_stages is None:
            shared_stages = state
        if stopall_enabled:
            # An independent E can donate at an omitted physical source.
            # Keep the accepted E and its provenance at occupied sources.
            accepted_sources = {(item.source_index, item.source_time) for item in state.e_zones}
            independent = state.e_detector.restore_independent_s_roots(state.e_zones)
            donors = [
                *state.e_zones,
                *(item for item in independent
                  if (item.source_index, item.source_time) not in accepted_sources),
            ]
            e_zones, stopalls = engines.lifecycle.reconcile_stopall_lifecycle(
                state.e_detector, state.s_zones, donors,
                market.chronology, direction,
                lambda label, work: timed(timings, label, work),
                stopall_finder=live.stopall_finder(("feedback", _pass)) if live is not None else None,
            )
        else:
            e_zones, stopalls = list(state.e_zones), []
        e_zones = state.e_detector.restore_independent_s_roots(e_zones)
        e_zones = state.e_detector.ensure_accepted_order_audit(e_zones)
        discovered = timed(
            timings,
            f"Order_B reset legs - {direction.title()}",
            lambda: engines.e_zone.discover_accepted_order_b_reset_legs(
                direction,
                market.chronology,
                full_results[direction].reactions,
                full_results[direction].resets,
                full_results[opposite].reactions,
                state.s_detector.eligible_a_zones,
                state.invalid_a_identities,
                state.s_zones,
                e_zones,
                stopalls,
                state.s_detector,
                state.e_detector,
                engines.lifecycle.module_priority,
                reset_leg_finder=live.order_b_finder(("feedback", _pass)) if live is not None else None,
            ),
        )
        old_identity = order_b_leg_identity(order_b_legs)
        new_identity = order_b_leg_identity(discovered)
        if new_identity == old_identity:
            state.e_detector.register_order_b_reset_legs(discovered)
            return replace(state, e_zones=e_zones, stopalls=stopalls)
        if new_identity in seen:
            raise RuntimeError("Order_B lifecycle feedback did not converge.")
        seen.add(new_identity)
        order_b_legs = discovered
    raise RuntimeError("Order_B lifecycle feedback exceeded eight passes.")


def prepare_pipeline_state(
    args,
    engines: EngineBundle,
    market: MarketContext,
    timings: dict[str, float],
    *,
    live=None,
    report_stage=None,
) -> PipelineState:
    """Run shared calculation stages once and retain reusable detector state."""
    engine = engines.reaction
    e_engine = engines.e_zone
    seconds = market.seconds
    candles = market.candles
    chronology = market.chronology
    directions = ("bullish", "bearish") if args.direction == "both" else (args.direction,)
    behavior_modules_enabled = (
        args.blue_lines == "enabled"
        or args.a_zones == "enabled"
        or args.s_zones == "enabled"
    )
    required_directions = (
        ("bullish", "bearish") if behavior_modules_enabled else directions
    )
    reusable_full_context = e_engine is not None and args.s_zones == "enabled"

    full_e_zones: dict[str, list[object]] = {}
    full_stopalls_by_direction: dict[str, list[object]] = {}
    full_e_detectors: dict[str, object] = {}
    full_s_detectors: dict[str, object] = {}
    full_lines_by_direction: dict[str, list[object]] = {}
    full_a_by_direction: dict[str, list[object]] = {}
    invalid_a_identities_by_direction: dict[str, set[tuple[datetime, int]]] = {}
    invalid_s_identities_by_direction: dict[str, set[tuple[datetime, int]]] = {}
    full_s_by_direction: dict[str, list[object]] = {}
    full_s_candidates_by_direction: dict[str, list[object]] = {}

    if reusable_full_context:
        geometry_detectors = {
            direction: engine.UnifiedReactionDetector(
                candles, seconds, 0, len(candles) - 1, direction,
                initial_bullish_trend=market.initial_bullish_trend and direction == "bullish",
                initial_bearish_trend=market.initial_bearish_trend and direction == "bearish",
            )
            for direction in ("bullish", "bearish")
        }
        if live is None:
            results = {
                direction: timed(
                    timings,
                    f"Reaction geometry • {direction.title()}",
                    detector.detect,
                )
                for direction, detector in geometry_detectors.items()
            }
        else:
            results = live.reactions(geometry_detectors, timings)
        internal_reaction_identities = timed(
            timings,
            "Internal Reaction ownership",
            lambda: (live.internal_reaction_identities(results) if live is not None
                     else engine.build_behavior_reaction_views(results, chronology)[2]),
        )
        if report_stage is not None:
            report_stage("Reaction geometry and ownership ready")
        # A-stop Order_A geometry has its own independent post-stop First gate.
        # Reuse the already-detected opposite-direction engine and its cached
        # lower-TF chronology; continuous public Reaction ownership must not
        # suppress a complete nested post-stop Order geometry.
        initial_order_geometry = {
            direction: (
                lambda gate_index, gate_event, end_index,
                order_direction=engine.opposite_direction(direction):
                    live.order_geometry(
                        geometry_detectors[order_direction], order_direction, gate_index, end_index, gate_event
                    ) if live is not None else geometry_detectors[order_direction].first_order_reaction_after_gate(
                        order_direction, gate_index, end_index, gate_event
                    )
            )
            for direction in ("bullish", "bearish")
        }
        calculation_directions = (
            ("bullish", "bearish")
            if engines.primary is not None
            else directions
        )
        create_order_market = getattr(e_engine, "EOrderMarketCache", None)
        order_market = create_order_market(chronology) if live is None and create_order_market is not None else None
        for direction in calculation_directions:
            state = calculate_direction_with_order_b_feedback(
                direction,
                engines,
                market,
                results,
                geometry_detectors,
                initial_order_geometry,
                timings,
                stopall_enabled=(args.lifecycle_engine is not None),
                live=live,
                order_market=order_market,
            )
            if report_stage is not None:
                report_stage(f"{direction.title()} lifecycle ready")
            full_e_zones[direction] = state.e_zones
            full_stopalls_by_direction[direction] = state.stopalls
            full_e_detectors[direction] = state.e_detector
            full_s_detectors[direction] = state.s_detector
            full_lines_by_direction[direction] = state.blue_lines
            full_a_by_direction[direction] = state.a_zones
            invalid_a_identities_by_direction[direction] = state.invalid_a_identities
            invalid_s_identities_by_direction[direction] = state.invalid_s_identities
            full_s_by_direction[direction] = state.s_zones
            full_s_candidates_by_direction[direction] = state.s_candidates
    else:
        initial_order_geometry = {
            direction: engine.directional_a_stop_order_finder(
                candles, seconds, direction
            )
            for direction in ("bullish", "bearish")
        }
        results = {
            direction: timed(
                timings,
                f"Reaction • {direction.title()}",
                lambda direction=direction: engine.UnifiedReactionDetector(
                    candles, seconds, 0, len(candles) - 1, direction,
                    initial_bullish_trend=market.initial_bullish_trend and direction == "bullish",
                    initial_bearish_trend=market.initial_bearish_trend and direction == "bearish",
                ).detect(),
            )
            for direction in required_directions
        }
        if behavior_modules_enabled:
            _, _, internal_reaction_identities, _ = timed(
                timings,
                "Internal Reaction ownership",
                lambda: engine.build_behavior_reaction_views(results, chronology),
            )
        else:
            internal_reaction_identities = {"bullish": set(), "bearish": set()}

    return PipelineState(
        directions=tuple(directions),
        results=results,
        reusable_full_context=reusable_full_context,
        initial_order_geometry=initial_order_geometry,
        internal_reaction_identities=internal_reaction_identities,
        full_e_zones=full_e_zones,
        full_stopalls_by_direction=full_stopalls_by_direction,
        full_e_detectors=full_e_detectors,
        full_s_detectors=full_s_detectors,
        full_lines_by_direction=full_lines_by_direction,
        full_a_by_direction=full_a_by_direction,
        invalid_a_identities_by_direction=invalid_a_identities_by_direction,
        invalid_s_identities_by_direction=invalid_s_identities_by_direction,
        full_s_by_direction=full_s_by_direction,
        full_s_candidates_by_direction=full_s_candidates_by_direction,
        live_stages=live,
    )


@dataclass(slots=True)
class DirectionRangeState:
    """Unserialized calculation state for one requested direction/range."""

    blue_lines: list[object]
    a_zones: list[object]
    s_candidates: list[object]
    accepted_s_zones: list[object]
    e_zones: list[object]
    invalid_a_identities: set[tuple[datetime, int]]
    invalid_s_identities: set[tuple[datetime, int]]


@dataclass(slots=True)
class DirectionVisibilityState:
    """Final public behavior state after lifecycle and internal-Reaction rules."""

    blue_lines: list[object]
    a_zones: list[object]
    s_zones: list[object]
    e_zones: list[object]
    stopalls: list[object]
    prepared_order_audit: list[object]
    # Final accepted source collections retained only for Bridge Output parent
    # joins. They are never serialized as public legacy rows or fed back into
    # lifecycle decisions.
    projection_s_zones: list[object]
    projection_e_zones: list[object]
    projection_stopalls: list[object]
    primary_groups: dict[str, list[object]] = field(default_factory=dict, kw_only=True)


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
    *,
    stopall_history=None,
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
    stopalls = list(state.full_stopalls_by_direction.get(direction, ())
                    if stopall_history is None else stopall_history)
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
            accepted_s_zones=projection_s_zones,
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


def serialize_primary_order(order, market, owner_direction):
    """Preserve physical direction separately from the conceptual owner."""
    stamp = lambda index: epoch(market.candles[index].timestamp)
    def value(item):
        if isinstance(item, datetime):
            return epoch(item)
        if isinstance(item, Decimal):
            return str(item)
        return item
    return {
        "ownerDirection": owner_direction, "direction": order.direction,
        "reactionNumber": order.reaction_number,
        "reactionMode": order.reaction_mode,
        "types": [label for cause, label in (("parent-stop", "Order_A"), ("reset-leg", "Order_B"))
                  if cause in order.causes],
        "auditCauses": [{key: value(item) for key, item in cause.items()}
                        for cause in order.audit_causes],
        "firstIndex": order.first_index, "firstTime": stamp(order.first_index),
        "breakIndex": order.break_index, "breakTime": stamp(order.break_index),
        "confirmationEventTime": epoch(order.confirmation_event_time),
        "stopLevel": str(order.stop_level), "stopSourceIndex": order.stop_source_index,
        "stopSourceTime": stamp(order.stop_source_index),
        "stopHitIndex": order.stop_index, "stopHitTime": stamp(order.stop_index),
        "stopHitEventTime": epoch(order.stop_event_time), "causes": list(order.causes),
        "boxTop": str(order.box_top) if order.box_top is not None else None,
        "boxBottom": str(order.box_bottom) if order.box_bottom is not None else None,
    }


def serialize_primary_structures(primary, market):
    """Project finalized structure state without price or lifecycle decisions."""
    from PL_PH_detector import (resolve_primary_highs, resolve_primary_lows,
                                relabel_primary_order, formed_matching_legs)
    direction = getattr(primary, "direction", "bearish")
    bullish = direction == "bullish"
    offset = getattr(market, "index_offset", 0)
    final_primary = (resolve_primary_lows if bullish else resolve_primary_highs)(
        primary, through_index=market.end_index)
    cycles = getattr(primary, "cycles", None) or [primary]
    first_matching_cycle = next((cycle for cycle in cycles if cycle.mbl is not None), cycles[0])
    first_cycle_id = getattr(first_matching_cycle, "cycle_id", None)
    def cycle_identity(value):
        if value and offset:
            parts = value.split(":")
            if len(parts) == 4 and parts[1] == "cycle":
                return f"{parts[0]}:cycle:{int(parts[2])+offset}:{int(parts[3])+offset}"
            if len(parts) == 3 and parts[1] == "primary":
                return f"{parts[0]}:primary:{int(parts[2])+offset}"
        return value
    def point(item):
        order = relabel_primary_order(item.order, final_primary)
        cycle_id = getattr(item, "cycle_id", None)
        origin = getattr(item, "identity_source", None) or item
        identity = f"{direction}:{origin.kind}:{origin.number}:{origin.trigger_index+offset}:{origin.decision_index+offset}"
        origin_cycle_id = getattr(origin, "cycle_id", None)
        if origin_cycle_id is not None and origin_cycle_id != first_cycle_id:
            identity += f":{cycle_identity(origin_cycle_id)}"
        row = {
            "id": identity,
            "direction": direction, "kind": item.kind, "number": item.number,
            "sourceIndex": item.source_index, "sourceTime": epoch(item.source_time),
            "price": str(item.price), "triggerIndex": item.trigger_index,
            "triggerTime": epoch(market.candles[item.trigger_index].timestamp),
            "triggerEventTime": epoch(item.trigger_event_time),
            "decisionIndex": item.decision_index,
            "decisionTime": epoch(market.candles[item.decision_index].timestamp),
            "decisionEventTime": epoch(item.decision_event_time),
            "order": serialize_primary_order(order, market,
                                              "bearish" if item.kind == "PH" else "bullish"),
        }
        if cycle_id is not None:
            row["cycleId"] = cycle_identity(cycle_id)
        return row
    selected = lambda items: [point(item) for item in items
        if market.start_index <= item.source_index <= market.end_index
        and item.decision_index <= market.end_index]
    legs = []
    visible_cycles = [cycle for cycle in cycles
                      if cycle.mbl is not None and cycle.mbl.trigger_index <= market.end_index]
    for cycle, confirmation in formed_matching_legs(primary, through_index=market.end_index):
        leg = cycle.mbl
        row = {
            "id": f"{direction}:MBL:{leg.reference_stopall_index+offset}:{leg.second_behavior_index+offset}",
            "direction": direction, "sourceIndex": leg.source_index,
            "sourceTime": epoch(leg.source_time), "price": str(leg.price),
            "referenceStopAllIndex": leg.reference_stopall_index,
            "secondBehaviorIndex": leg.second_behavior_index,
            "capTime": epoch(market.candles[leg.source_index + MBL_EXTENSION_CANDLES].timestamp)
                if leg.source_index + MBL_EXTENSION_CANDLES < len(market.candles)
                else epoch(market.candles[-1].timestamp +
                           market.chronology.timeframe * (leg.source_index + MBL_EXTENSION_CANDLES + 1 - len(market.candles))),
            "triggerIndex": leg.trigger_index,
            "triggerTime": epoch(market.candles[leg.trigger_index].timestamp),
            "triggerEventTime": epoch(leg.trigger_event_time),
            "confirmationIndex": confirmation.decision_index,
            "confirmationTime": epoch(market.candles[confirmation.decision_index].timestamp),
            "confirmationEventTime": epoch(confirmation.decision_event_time),
            "stopIndex": leg.stop_index if leg.stop_index is not None and leg.stop_index <= market.end_index else None,
            "stopTime": epoch(market.candles[leg.stop_index].timestamp) if leg.stop_index is not None and leg.stop_index <= market.end_index else None,
            "stopEventTime": epoch(leg.stop_event_time) if leg.stop_index is not None and leg.stop_index <= market.end_index else None,
        }
        if getattr(cycle, "cycle_id", None) is not None:
            row["cycleId"] = cycle_identity(cycle.cycle_id)
        legs.append(row)
    highs = selected(primary.highs if bullish else final_primary)
    lows = selected(final_primary if bullish else primary.lows)
    main_rows = lows if bullish else highs
    main_points = primary.lows if bullish else primary.highs
    by_source = {(row["sourceIndex"], row["sourceTime"]): row for row in main_rows}
    for row in main_rows:
        row["cycleIds"] = list(dict.fromkeys(
            cycle_identity(item.cycle_id) for item in main_points
            if item.source_index == row["sourceIndex"] and epoch(item.source_time) == row["sourceTime"]
            and item.decision_index <= market.end_index and getattr(item, "cycle_id", None) is not None))
    def cycle_origin(cycle):
        leg = cycle.mbl
        return {"referenceStopAllIndex": leg.reference_stopall_index,
                "secondBehaviorIndex": leg.second_behavior_index,
                "triggerIndex": leg.trigger_index,
                "triggerTime": epoch(market.candles[leg.trigger_index].timestamp),
                "triggerEventTime": epoch(leg.trigger_event_time)}
    cycle_rows = [{
        "id": cycle_identity(cycle.cycle_id), "direction": direction, "status": cycle.status,
        **cycle_origin(cycle),
        "highCount": len(selected(cycle.highs)),
        "lowIds" if bullish else "highIds": list(dict.fromkeys(
            by_source[(item.source_index, epoch(item.source_time))]["id"]
            for item in (cycle.lows if bullish else cycle.highs) if item.decision_index <= market.end_index
            and (item.source_index, epoch(item.source_time)) in by_source)),
        "lowCount": len(selected(cycle.lows)) if bullish else
            sum(row.get("cycleId") == cycle_identity(cycle.cycle_id) for row in lows),
    } for cycle in visible_cycles if getattr(cycle, "cycle_id", None) is not None]
    post_orders = []
    for cycle in visible_cycles:
        for order in cycle.post_pl3_orders:
            if order.stop_index > market.end_index:
                continue
            row = serialize_primary_order(relabel_primary_order(order, final_primary), market,
                                          "bearish" if bullish else "bullish")
            if getattr(cycle, "cycle_id", None) is not None:
                row["cycleId"] = cycle_identity(cycle.cycle_id)
            post_orders.append(row)
    qualification = getattr(primary, "qualification_event_time", None)
    horizon = market.candles[market.end_index].timestamp + market.chronology.timeframe
    status = (visible_cycles[-1].status if visible_cycles else
              "waiting-for-stopall-break" if qualification is not None and qualification < horizon
              else "waiting-for-matching-behaviors")
    return {"primaryHighs": highs, "primaryLows": lows,
            "matchingBehaviorLegs": legs, "primaryStatus": status,
            "primaryCycles": cycle_rows,
            "postPH3Orders" if bullish else "postPL3Orders": post_orders}


def calculate_primary_structures(args, engines, market, state, visibility, timings,
                                 direction="bearish"):
    """Connect finalized full-history behaviors to existing native Order services."""
    opposite = market.chronology.opposite_direction(direction)
    groups = {direction: visibility.primary_groups}
    opposite_state = calculate_direction_range_state(
        opposite, args, engines, market, state, timings
    )
    opposite_visibility = finalize_direction_visibility(
        opposite, engines, market, state, opposite_state, timings
    )
    groups[opposite] = opposite_visibility.primary_groups
    accepted_by_owner = {}
    for owner in ("bullish", "bearish"):
        detector = state.full_e_detectors[owner]
        s_detector = state.full_s_detectors[owner]
        accepted_sources = {item.source_time for item in s_detector.eligible_a_zones
            if (item.source_time, int(item.source_index))
            not in state.invalid_a_identities_by_direction[owner]}
        accepted_by_owner[owner] = accepted_sources
        groups[owner]["OrderAudit"] = engines.lifecycle.prepare_order_audit(
            detector, 0, len(market.candles)-1, s_detector, accepted_sources
        )
    def commit_high(point):
        detector = state.full_e_detectors[direction]
        register = (detector.register_primary_low if direction == "bullish"
                    else detector.register_primary_high)
        register(point)
        groups[direction]["OrderAudit"] = engines.lifecycle.prepare_order_audit(
            detector, 0, len(market.candles)-1, state.full_s_detectors[direction],
            accepted_by_owner[direction],
        )

    resolver = engines.primary.NativePrimaryOrders(market.chronology, groups,
        on_high=commit_high, direction=direction)
    detector = state.full_e_detectors[direction]
    if state.live_stages is not None:
        primary = state.live_stages.primary_structures(
            direction, market.chronology, groups, resolver, detector,
            (detector.order_audit, state.full_s_detectors[direction].order_audit,
             sorted(accepted_by_owner[direction])),
        )
    else:
        detect = engines.primary.detect_bullish if direction == "bullish" else engines.primary.detect_bearish
        primary = detect(
            market.chronology, groups[direction]["S"], groups[direction]["E"],
            groups[direction]["StopAll"], resolver,
        )
    resolve = engines.primary.resolve_primary_lows if direction == "bullish" else engines.primary.resolve_primary_highs
    reconcile = detector.reconcile_primary_low_labels if direction == "bullish" else detector.reconcile_primary_high_labels
    reconcile(resolve(primary, through_index=market.end_index))
    required = {order_identity(item["reaction"].first_idx, item["reaction"].break_idx)
                for item in visibility.prepared_order_audit}
    visibility.prepared_order_audit = engines.lifecycle.prepare_order_audit(
        detector, market.start_index, market.end_index,
        state.full_s_detectors[direction], accepted_by_owner[direction], required,
    )
    return primary


def build_direction_output(
    direction: str,
    args,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    timings: dict[str, float],
    *, omit_replaced=False,
):
    """Calculate, finalize and serialize one requested trend direction."""
    direction_state = calculate_direction_range_state(
        direction, args, engines, market, state, timings
    )
    visibility = finalize_direction_visibility(
        direction,
        engines,
        market,
        state,
        direction_state,
        timings,
    )
    primary = None
    primary_direction = "bearish" if getattr(args, "direction", "both") == "both" else args.direction
    if (direction == primary_direction and engines.primary is not None
            and direction in state.full_e_detectors and args.lifecycle_engine is not None):
        primary = timed(timings, f"PH/PL - {direction.title()}", lambda: calculate_primary_structures(
            args, engines, market, state, visibility, timings, direction))
        state.primary_result = primary
        direction_points = primary.lows if direction == "bullish" else primary.highs
        primary_points = [point for point in direction_points if point.decision_index <= market.end_index]
        resolve = (engines.primary.resolve_primary_lows if direction == "bullish"
                   else engines.primary.resolve_primary_highs)
        primary_stops = engines.primary.primary_continuation_stops(
            market.chronology, resolve(primary, through_index=market.end_index),
            through_index=market.end_index,
        )
        original_stopalls = visibility.projection_stopalls
        stopall_history = engines.lifecycle.reconcile_primary_stopall_continuations(
            original_stopalls, primary_points, primary_stops=primary_stops,
        )
        if stopall_history != original_stopalls:
            state.full_e_detectors[direction].reconcile_stopall_labels(
                original_stopalls, stopall_history,
            )
            visibility = finalize_direction_visibility(
                direction, engines, market, state, direction_state, timings,
                stopall_history=stopall_history,
            )
        # A promoted source owns the same physical candle across behavior types.
        # A displaced StopAll donor on the exact trigger candle has no fallback.
        owned_sources = {(point.source_index, point.source_time) for point in primary_points}
        surviving_stopalls = {(item.source_index, item.source_time) for item in stopall_history}
        owned_sources.update((item.source_index, item.source_time) for item in original_stopalls
                             if (item.source_index, item.gate_event_time) in primary_stops
                             and (item.source_index, item.source_time) not in surviving_stopalls)
        visibility.s_zones = [item for item in visibility.s_zones
                              if (int(item.source_index), item.source_time) not in owned_sources]
        visibility.e_zones = [item for item in visibility.e_zones
                              if (int(item.source_index), item.source_time) not in owned_sources]
        visibility.stopalls = engines.primary.resolve_stopall_ownership(
            visibility.stopalls, primary, through_index=market.end_index,
        )
        validate_order_audit_bridge(
            visibility.prepared_order_audit, visibility.s_zones,
            visibility.e_zones, visibility.stopalls,
        )
        transition = primary.transition
        if omit_replaced and transition is not None and transition.index <= market.end_index:
            return {}
    payload = serialize_direction_payload(
        direction, args, engines, market, state, visibility, timings
    )
    if primary is not None:
        payload.update(serialize_primary_structures(primary, market))
    return payload

def merge_regime_outputs(regimes):
    """Keep aggregate public arrays and independent historical render bounds."""
    output = {}
    grouped = {}
    for direction, segment in regimes:
        grouped.setdefault(direction, []).append(segment)
    for direction, segments in grouped.items():
        if len(segments) == 1:
            output[direction] = segments[0]
            continue
        aggregate = dict(segments[-1])
        # Array fields are finalized objects, never reconstructed by this merge.
        keys = {key for segment in segments for key, value in segment.items()
                if isinstance(value, list)}
        for key in keys:
            aggregate[key] = [row for segment in segments for row in segment.get(key, [])]
        bridge_outputs = [segment.get("bridgeOutput", {}) for segment in segments]
        if any(bridge_outputs):
            bridge_keys = dict.fromkeys(key for item in bridge_outputs for key in item)
            aggregate["bridgeOutput"] = {
                key: [row for item in bridge_outputs for row in item.get(key, [])]
                for key in bridge_keys
            }
        aggregate.pop("calculationEndTime", None)
        aggregate["calculationSegments"] = segments
        output[direction] = aggregate
    return output


def publish_primary_stop_times(direction_payloads, first_crossing):
    """Expose the strict RAW stop of a confirmed PH/PL within its own regime."""
    reversal_times = {
        (row["previousDirection"], row["sourceTime"]): row["eventTime"]
        for group in direction_payloads.values()
        for row in group.get("trendTransitions", ())
    }
    for direction, group in direction_payloads.items():
        for segment in group.get("calculationSegments", (group,)):
            end = segment.get("calculationEndTime")
            boundary = reversal_times.get((direction, end), end)
            for collection, stop_direction in (("primaryHighs", "bearish"), ("primaryLows", "bullish")):
                for row in segment.get(collection, ()):
                    stopped = first_crossing(stop_direction, row["decisionEventTime"] + 1, row["price"])
                    row["stopEventTime"] = stopped if stopped is not None and (
                        boundary is None or stopped <= boundary
                    ) else None


def build_reversed_trend_outputs(args, engines, market, transition, timings, *,
                                 live=None, closed_regime=None, project_extended=None):
    """Alternate fresh directional regimes without carrying prior input/state."""
    from copy import copy
    regimes = []
    current = market
    incoming = None
    current_direction = "bearish" if getattr(transition, "target_direction", "bullish") == "bullish" else "bullish"
    indexed_reaction = (
        engines.reaction if getattr(market.chronology, "main_range_index", None) is not None else None
    )
    resolve_closed = live.closed_regime if live is not None else closed_regime

    def calculate(context, direction, continuation=None, *, omit_replaced=False):
        local_args = copy(args)
        local_args.direction = direction
        if continuation is None:
            local_state = prepare_pipeline_state(local_args, engines, context, timings)
        else:
            local_state = prepare_pipeline_state(local_args, engines, context, timings, live=continuation)
        projection = {"omit_replaced": True} if omit_replaced else {}
        group = build_direction_output(direction, local_args, engines, context, local_state, timings, **projection)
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
            indexed_reaction=indexed_reaction,
            reindex_live=live.reindex_regime_candles if live is not None else None)
        current_direction = target
        try:
            continuation = live.active_regime(current, current_direction) if live is not None else None
            group, state = calculate(current, current_direction, continuation, omit_replaced=True)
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
        if project_extended is not None:
            project_extended(current, state, transition)
    return merge_regime_outputs(regimes)


def build_response_payload(
    args,
    engines: EngineBundle,
    market: MarketContext,
    state: PipelineState,
    timings: dict[str, float],
    pipeline_started: float,
    *,
    closed_regime=None,
) -> dict[str, object]:
    """Build the public response envelope around serialized direction outputs."""
    e_enabled = engines.e_zone is not None and args.s_zones == "enabled"
    stop_all_enabled = (
        args.lifecycle_engine is not None
        and engines.e_zone is not None
        and args.s_zones == "enabled"
    )
    payload: dict[str, object] = {
        "engine": "reaction_engine.py",
        "version": engines.reaction.REACTION_ENGINE_VERSION,
        "pipelineVersion": TRADING_PIPELINE_VERSION,
        "primaryVersion": engines.primary.PL_PH_VERSION if engines.primary is not None else None,
        "blueLineVersion": engines.blue_line.BLUE_LINE_VERSION,
        "aVersion": engines.a_zone.A_ZONE_VERSION,
        "sVersion": engines.s_zone.S_ZONE_VERSION,
        "eVersion": engines.e_zone.E_ZONE_VERSION if engines.e_zone else None,
        "stopAllVersion": (
            engines.lifecycle.STOP_ALL_VERSION
            if args.lifecycle_engine is not None
            else None
        ),
        "blueLinesEnabled": args.blue_lines == "enabled",
        "aEnabled": args.a_zones == "enabled",
        "sEnabled": args.s_zones == "enabled",
        "eEnabled": e_enabled,
        "stopAllEnabled": stop_all_enabled,
        "timeframe": args.timeframe,
        "actualFrom": epoch(market.candles[market.start_index].timestamp),
        "actualTo": epoch(market.candles[market.end_index].timestamp),
        "directions": {},
    }
    direction_payloads = payload["directions"]
    assert isinstance(direction_payloads, dict)
    for direction in state.directions:
        direction_payloads[direction] = build_direction_output(
            direction, args, engines, market, state, timings, omit_replaced=True,
        )
    transition = getattr(state.primary_result,"transition",None)
    if transition is not None and transition.index <= market.end_index:
        project_extended = None
        if getattr(args, "extended_primary", False):
            points = []

            def project_extended(context, candidate, reversal):
                direction = "bearish" if reversal.target_direction == "bullish" else "bullish"
                detector = candidate.full_e_detectors[direction]
                rows = engines.primary.extended_primary_points(context.chronology, detector, reversal,
                                                               through_index=context.end_index)
                for number, (source, price, decision, event, order) in enumerate(rows, 1):
                    if source < context.start_index:
                        continue
                    time = epoch(context.candles[source].timestamp)
                    reaction_number, reaction, (stop_level, stop_source, stop_source_time) = order
                    offset = context.index_offset
                    points.append({"id": f"{direction}:+{number}:{epoch(reversal.event_time)}:{time}",
                                   "direction": direction, "number": number, "sourceTime": time,
                                   "sourceIndex": source + offset, "price": str(price),
                                   "decisionIndex": decision + offset, "decisionEventTime": epoch(event),
                                   "order": {
                                       "direction": detector.order_direction, "reactionNumber": reaction_number,
                                       "firstIndex": reaction.first_idx + offset,
                                       "firstTime": epoch(context.candles[reaction.first_idx].timestamp),
                                       "breakIndex": reaction.break_idx + offset,
                                       "breakTime": epoch(context.candles[reaction.break_idx].timestamp),
                                       "boxTop": str(reaction.box_top), "boxBottom": str(reaction.box_bottom),
                                       "boxTopSourceTime": display_epoch(reaction.box_top_source_time),
                                       "boxBottomSourceTime": display_epoch(reaction.box_bottom_source_time),
                                       "stopLevel": str(stop_level), "stopSourceIndex": stop_source + offset,
                                       "stopSourceTime": epoch(stop_source_time),
                                       "stopHitIndex": decision + offset, "stopHitEventTime": epoch(event),
                                   }})

            project_extended(market, state, transition)
        payload["directions"] = build_reversed_trend_outputs(
            args, engines, market, transition, timings,
            live=state.live_stages, closed_regime=closed_regime, project_extended=project_extended,
        )
        if project_extended is not None and points:
            payload["extendedPrimary"] = points
        candidates = [(segment.get("calculationStartIndex", -1), direction)
            for direction, group in payload["directions"].items()
            for segment in group.get("calculationSegments", [group])]
        payload["activeDirection"] = max(candidates, default=(-1,
            getattr(transition, "target_direction", "bullish")))[1]
    through = (market.candles[market.end_index].timestamp
               + market.chronology.timeframe - timedelta(seconds=1))
    find_repair = repair_crossing_lookup(market.lower_index, local_datetime, epoch, through=through)
    publish_primary_stop_times(payload["directions"], find_repair)
    raw_timeframe = getattr(args, "raw_timeframe", 1)
    closed_through = min(epoch(through) + 1, epoch(market.seconds[-1].timestamp) + raw_timeframe)

    def stopall_confirmation_closed(row):
        return row["decisionTime"] + args.timeframe <= closed_through

    source_event_at = source_event_lookup(market.lower_index, local_datetime, epoch, args.timeframe)
    favorable_extreme = favorable_extreme_lookup(market.lower_index, local_datetime, epoch)
    closes = {epoch(candle.timestamp): candle.close
              for candle in market.candles[market.start_index:market.end_index + 1]}
    candle_times = tuple(closes)
    for direction, group in payload["directions"].items():
        calculate_positions = (calculate_buy_positions if direction == "bullish"
                               else calculate_sell_positions)
        segments = group.get("calculationSegments", (group,))
        for segment in segments:
            timed(timings, f"Evaluate T/F - {direction.title()}", lambda: apply_true_false(
                direction, segment, find_repair, stopall_confirmation_closed=stopall_confirmation_closed,
            ))
            liquidity = timed(timings, f"Evaluate liquidity - {direction.title()}", lambda: calculate_liquidity(
                segment, find_repair, direction=direction,
                timeframe=args.timeframe, closed_through=closed_through,
                source_event_at=source_event_at, candle_times=candle_times,
            ))
            if liquidity:
                segment["liquidity"] = liquidity
            else:
                segment.pop("liquidity", None)
            positions = timed(timings, f"Evaluate positions - {direction.title()}", lambda: calculate_positions(
                segment, closes.get, find_repair,
                timeframe=args.timeframe, closed_through=closed_through,
                source_event_at=source_event_at, liquidity=liquidity,
                favorable_extreme=partial(favorable_extreme, direction),
                calculation_start=segment.get("calculationStartTime", payload["actualFrom"]),
                position_annotations=segment,
            ))
            if positions:
                segment["positions"] = positions
            else:
                segment.pop("positions", None)
        if "calculationSegments" in group:
            positions = [position for segment in segments for position in segment.get("positions", ())]
            if positions:
                group["positions"] = positions
            else:
                group.pop("positions", None)
            liquidity = [level for segment in segments for level in segment.get("liquidity", ())]
            if liquidity:
                group["liquidity"] = liquidity
            else:
                group.pop("liquidity", None)
    payload["timings"] = {
        "phasesMs": {
            label: round(duration, 2) for label, duration in timings.items()
        },
        "bridgeTotalMs": round((perf_counter() - pipeline_started) * 1000, 2),
    }
    return payload


@contextmanager
def _market_calculation_scope(reaction):
    """Give each calculation its own timestamp conversions and market indexes."""
    time_caches = (_local_dt_cache, _epoch_cache, _display_epoch_cache)
    for cache in time_caches:
        cache.clear()
    clear_indexes = getattr(reaction, "clear_market_indexes", None)
    if clear_indexes is not None:
        clear_indexes()
    try:
        yield
    finally:
        if clear_indexes is not None:
            clear_indexes()
        for cache in time_caches:
            cache.clear()


def calculate_live_from_raw(
    args, engines: EngineBundle, rows: list[dict], *, report_stage=None,
) -> dict[str, object]:
    """Run a complete calculation in the live worker with a fresh market context."""
    return _run_live_calculation(args, engines, _prepare_market_context_from_rows, (rows,), report_stage)


def calculate_live_from_buckets(
    args, engines: EngineBundle, buckets: LiveMarketBuckets, *,
    live_views: LiveMarketViews | None = None, bucket_delta: BucketAppend | None = None, report_stage=None, live_stages=None,
) -> dict[str, object]:
    """Calculate from normalized RAW using verified Live checkpoints when available."""
    inputs = buckets.second_buckets, buckets.main_buckets, live_views, bucket_delta
    if live_views is None:
        return _run_live_calculation(
            args, engines, _prepare_market_context_from_buckets, inputs, report_stage,
        )
    assert bucket_delta is not None
    with live_views.closed_regimes.stage(bucket_delta.first_dirty_main) as closed_regime:
        return _run_live_calculation(
            args, engines, _prepare_market_context_from_buckets, inputs, report_stage,
            closed_regime=closed_regime, live_stages=live_stages, dirty=bucket_delta.first_dirty_main,
        )


def _run_live_calculation(args, engines, prepare_market, market_inputs, report_stage, *,
                          closed_regime=None, live_stages=None, dirty=0):
    started = perf_counter()
    timings: dict[str, float] = {}
    with _market_calculation_scope(engines.reaction):
        market = prepare_market(args, engines, timings, *market_inputs)
        if report_stage is not None:
            report_stage("Market chronology ready")
        if live_stages is not None:
            live_stages.begin(market, dirty, closed_regime)
        state = prepare_pipeline_state(args, engines, market, timings, report_stage=report_stage, live=live_stages)
        result = build_response_payload(
            args, engines, market, state, timings, started, closed_regime=closed_regime,
        )
        if live_stages is not None:
            live_stages.finish_regimes()
        return result


def configure_calculation_worker() -> None:
    """Amortize cyclic collection in a dedicated calculation process."""
    threshold, generation1, generation2 = gc.get_threshold()
    if 0 < threshold < _WORKER_GC_THRESHOLD:
        gc.set_threshold(_WORKER_GC_THRESHOLD, generation1, generation2)


def main() -> int:
    configure_calculation_worker()
    pipeline_started = perf_counter()
    timings: dict[str, float] = {}
    validation_started = perf_counter()
    emit_progress("started", "Validate request")
    args = parse_arguments()
    validation_ms = (perf_counter() - validation_started) * 1000
    timings["Validate request"] = validation_ms
    emit_progress("completed", "Validate request", validation_ms)

    engines = load_engines(args, timings)
    with _market_calculation_scope(engines.reaction):
        market = prepare_market_context(args, engines, timings)
        state = prepare_pipeline_state(args, engines, market, timings)
        payload = build_response_payload(
            args, engines, market, state, timings, pipeline_started
        )

    emit_progress(
        "completed",
        "Calculation pipeline",
        (perf_counter() - pipeline_started) * 1000,
    )
    encoding_started = perf_counter()
    encoded_payload = json.dumps(payload, separators=(",", ":"))
    emit_progress(
        "completed",
        "Encode response JSON",
        (perf_counter() - encoding_started) * 1000,
    )
    print(encoded_payload)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        raise SystemExit(1)
