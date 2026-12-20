"""RAW session transport for independent indicator calculations."""

from __future__ import annotations

from bisect import bisect_left
from collections import defaultdict
from copy import copy
from dataclasses import replace
import gc
import hashlib
import json
from operator import is_
import os
from pathlib import Path
import sys
from weakref import ref

from trading_pipeline import (
    LiveMarketBuckets, LiveMarketViews, MarketIndexWindow, RegimeSeconds, calculate_live_from_buckets,
    configure_calculation_worker, decode_raw_json, emit_progress, load_engines, parse_arguments,
    progress_events_to, timed,
)
from order_audit_engine import LiveOrderBResetLegs


LIVE_PIPELINE_VERSION = "1.3.4"


def _reaction_evidence(engine, result, previous):
    """Native snapshots share immutable slot values, including exact Decimal objects."""
    reactions = []
    resets = []
    old_rows, old_resets = previous or ((), ())
    for index, item in enumerate(result.reactions):
        fields = engine._candidate_fields(item)
        old = old_rows[index] if index < len(old_rows) else None
        # A shallow snapshot replaces the mutable Candidate. Never rely on
        # its identity or numeric equality (e.g. 1.0 versus 1.00).
        if old is not None and all(map(is_, fields, old[0])):
            reactions.append(old)
        else:
            reactions.append((fields, repr(item)))
    for index, item in enumerate(result.resets):
        old = old_resets[index] if index < len(old_resets) else None
        resets.append(old if old is not None and item is old[0] else (item, repr(item)))
    return reactions, resets


def _blue_dependencies(result, evidence):
    resets = defaultdict(list)
    for item, signature in evidence[1]:
        resets[item.from_first_idx].append(signature)
    return [(row[1], tuple(resets.get(item.first_idx, ())))
            for item, row in zip(result.reactions, evidence[0])]


class _LiveStageCheckpoints:
    """Own stage state for one independently clocked calculation regime."""

    def __init__(self, engines):
        self.engines = engines
        self._reactions = {}
        self._reaction_inputs = {}
        self._evidence = {}
        self._s_market = {}
        self._behavior_reaction_views = None
        self._order_gates = {}
        self._previous_order_gates = {}
        self._gate_dirty = {}
        self._blue = {}
        self._blue_inputs = {}
        self._a = {}
        self._s = {}
        self._stopall = {}
        self._order_b = {}
        self._primary = {}
        self._active_regimes = {}
        self._regime_candles = {}
        self._used_regime_candles = set()
        self._reaction_type = None
        self._used_regimes = set()
        self._committed_main = self._committed_lower = 0
        self.e_continuation = None

    def _indexed_reaction_type(self):
        owner = ref(self)
        engine = self.engines.reaction

        class IndexedReactions(engine.LiveReactionContinuation):
            def _lower_history(self, previous, incoming):
                # Called only by the verified worker. The committed lower
                # prefix excludes the mutable main candle, including on retry.
                return RegimeSeconds(owner()._market.seconds, 0, len(previous) + len(incoming))

            def _validate_lower(self, lower, previous):
                if previous is None and isinstance(lower, RegimeSeconds):
                    if not lower.validate_order():
                        raise engine.LiveReactionUnavailable("Lower candles must extend the committed chronology.")
                else:
                    super()._validate_lower(lower, previous)

            def _detector(self, candles, lower):
                market = owner()._market
                for rows, base in ((candles, market.chronology.main_range_index), (lower, market.lower_index)):
                    engine.shared_lower_timeframe_index(rows, prepared=MarketIndexWindow(base, rows, 0, len(rows)))
                return super()._detector(candles, lower)

        return IndexedReactions

    def begin(self, market, first_dirty_main, closed_regime=None):
        self._market = market
        self._leg_inputs = {}
        self._closed_resolver = closed_regime
        self.first_dirty_main = first_dirty_main
        self._used_regimes.clear()
        self._used_regime_candles.clear()
        self._previous_order_gates, self._order_gates = self._order_gates, {}
        if self.e_continuation is None:
            self.e_continuation = self.engines.e_zone.LiveEContinuation()
        self.e_continuation.advance(market.chronology, first_dirty_main=first_dirty_main)

    def _dirty_absolute(self):
        return self._market.index_offset + self.first_dirty_main

    def closed_regime(self, direction, context, boundary, work):
        return self._closed_resolver(direction, context, boundary, work)

    def reindex_regime_candles(self, offset, candles, seconds):
        """Keep regime-local Candle identities over the verified RAW prefix."""
        self._used_regime_candles.add(offset)
        previous_candles = self._regime_candles.get(offset, ())
        dirty = max(0, self._dirty_absolute() - offset)
        stable_candles = min(dirty, len(candles), len(previous_candles))
        candle = self.engines.reaction.Candle

        def reindex(rows, previous, stable):
            prefix = list(previous[:stable])
            prefix.extend(candle(index, row.timestamp, row.display_time, row.tag, row.open, row.high, row.low, row.close)
                          for index, row in enumerate(rows[stable:], stable))
            return prefix

        result = reindex(candles, previous_candles, stable_candles)
        self._regime_candles[offset] = result
        return result, seconds if isinstance(seconds, RegimeSeconds) else reindex(seconds, (), 0)

    def active_regime(self, context, direction):
        key = (direction, context.index_offset)
        self._used_regimes.add(key)
        dirty = max(0, min(len(context.candles), self._dirty_absolute() - context.index_offset))
        stage = self._active_regimes.get(key)
        if stage is None or dirty < stage._committed_main:
            stage = self._active_regimes[key] = _LiveStageCheckpoints(self.engines)
            dirty = 0
        stage.begin(context, dirty)
        return stage

    def finish_regimes(self):
        self._active_regimes = {key: value for key, value in self._active_regimes.items() if key in self._used_regimes}
        self._regime_candles = {key: value for key, value in self._regime_candles.items()
                                if key in self._used_regime_candles}
        self._closed_resolver = None

    def reactions(self, detectors, timings):
        engine = self.engines.reaction
        market = self._market
        chronology = market.chronology
        timeframe = int(chronology.timeframe.total_seconds())
        committed_main = len(market.candles) - 1
        if committed_main < 2:
            results = {direction: timed(timings, f"Reaction geometry • {direction.title()}", detector.detect)
                       for direction, detector in detectors.items()}
            self._update_order_dependencies(results)
            return results
        if self.first_dirty_main < self._committed_main:
            self._reactions.clear()
            self._committed_main = self._committed_lower = 0
        if self._reaction_type is None:
            self._reaction_type = self._indexed_reaction_type()
        committed_lower = bisect_left(chronology.second_times, chronology.times[committed_main])
        new_main = market.candles[self._committed_main:committed_main]
        new_lower = market.seconds[self._committed_lower:committed_lower]
        preview_main = market.candles[committed_main:]
        preview_lower = market.seconds[committed_lower:]
        def continue_direction(direction, detector):
            stage = self._reactions.get(direction)
            if stage is None:
                stage = self._reactions[direction] = self._reaction_type(
                    market.candles[:committed_main], RegimeSeconds(market.seconds, 0, committed_lower),
                    direction, timeframe_seconds=timeframe,
                    initial_bullish_trend=market.initial_bullish_trend and direction == "bullish",
                    initial_bearish_trend=market.initial_bearish_trend and direction == "bearish",
                )
            elif new_main or new_lower:
                stage.advance(new_main, new_lower)
            result = stage.preview(preview_main, preview_lower)
            # Native Order_A still reads the complete accepted Reaction context.
            detector.all_reactions[direction] = result.reactions
            detector.all_resets[direction] = result.resets
            return result

        results = {}
        for direction, detector in detectors.items():
            label = f"Reaction geometry • {direction.title()}"
            try:
                results[direction] = timed(timings, label, lambda: continue_direction(direction, detector))
            except engine.LiveReactionUnavailable:
                self._reactions.pop(direction, None)
                results[direction] = timed(timings, label, detector.detect)
        self._committed_main, self._committed_lower = committed_main, committed_lower
        self._update_order_dependencies(results)
        return results

    def internal_reaction_identities(self, results):
        chronology = self._market.chronology
        stage = self._behavior_reaction_views
        if stage is None:
            create = getattr(self.engines.reaction, "LiveBehaviorReactionViews", None)
            if create is not None:
                stage = self._behavior_reaction_views = create(results, chronology)
                if hasattr(stage, "blocked"):
                    return stage.blocked
            return self.engines.reaction.build_behavior_reaction_views(results, chronology)[2]
        return stage.update(results, chronology, first_dirty_main=self.first_dirty_main)[2]

    def _update_order_dependencies(self, results):
        for direction, result in results.items():
            evidence = self._evidence[direction] = _reaction_evidence(
                self.engines.reaction, result, self._evidence.get(direction),
            )
            # Native Reaction input streams stay read-only during behavior
            # detection. Keep Reset multiplicity and order for E and Blue.
            for rows, records in zip((result.reactions, result.resets), evidence):
                self.e_continuation.remember_reactions(rows, tuple(row[1] for row in records))
            current = (
                [(row[1], item.break_idx) for item, row in zip(result.reactions, evidence[0])],
                {(signature, item.index) for item, signature in evidence[1]},
            )
            previous = self._reaction_inputs.get(direction)
            dirty = self.first_dirty_main
            if previous is not None:
                for before, after in zip(previous[0], current[0]):
                    if before != after:
                        dirty = min(dirty, before[1], after[1])
                        break
                shared = min(len(previous[0]), len(current[0]))
                for sequence in (previous[0], current[0]):
                    if shared < len(sequence):
                        dirty = min(dirty, sequence[shared][1])
                for _, index in previous[1] ^ current[1]:
                    dirty = min(dirty, index)
            self._reaction_inputs[direction] = current
            self._gate_dirty[direction] = dirty

    def order_geometry(self, detector, direction, gate, limit, event):
        key = (direction, gate, event)
        current = self._order_gates.get(key)
        if current is None:
            previous = self._previous_order_gates.get(key)
            if previous is not None and previous.break_idx < self._gate_dirty[direction]:
                current = previous
        if current is not None and gate < limit and current.break_idx <= limit:
            self._order_gates[key] = current
            return self.engines.reaction._copy_candidate(current)
        result = detector.first_order_reaction_after_gate(direction, gate, limit, event)
        if result is not None and len(self._order_gates) < 32_768:
            self._order_gates[key] = self.engines.reaction._copy_candidate(result)
        return result

    def primary_structures(self, direction, chronology, groups, orders, detector, ledger_inputs):
        """Resume confirmed points only with the same native Order dependencies."""
        candles = chronology.times
        dirty = (candles[self.first_dirty_main] if self.first_dirty_main < len(candles)
                 else candles[-1] + chronology.timeframe)
        # The native callback may make an initially hidden Order visible.
        # Compare its inputs as well as both prepared physical Order streams.
        evidence = repr((ledger_inputs, tuple(group["OrderAudit"] for group in groups.values())))
        saved = self._primary.get(direction)
        dependencies = {}
        commit = orders.on_high

        def dependency(point):
            key = id(point)
            if key not in dependencies:
                dependencies[key] = point, detector.primary_order_dependency(point)
            return dependencies[key][1]

        registrations = []

        def register(point):
            registrations.append((point, dependency(point)))
            commit(point)

        orders.on_high = register
        s, e, stops = (groups[direction][name] for name in ("S", "E", "StopAll"))
        if saved is not None and saved[0] == evidence:
            stage = saved[1]
            for point, previous in saved[2]:
                if point.decision_event_time < dirty and previous != dependency(point):
                    dirty = point.decision_event_time
            result = stage.update(chronology, s, e, stops, orders, first_dirty_event=dirty)
        else:
            stage = self.engines.primary.LivePrimaryContinuation(direction, chronology, s, e, stops, orders)
            result = stage.result
        self._primary[direction] = evidence, stage, registrations
        return result

    def blue_lines(self, direction, result):
        chronology = self._market.chronology
        stage = self._blue.get(direction)
        current = _blue_dependencies(result, self._evidence[direction])
        if stage is None:
            stage = self._blue[direction] = self.engines.blue_line.LiveBlueLineContinuation(
                direction, result.reactions, chronology, result.resets,
            )
            lines = stage.result
        else:
            previous = self._blue_inputs[direction]
            first = next((i for i, (old, new) in enumerate(zip(previous, current)) if old != new),
                         min(len(previous), len(current)))
            lines = stage.update(
                result.reactions, chronology, result.resets,
                first_changed=first, first_dirty_main=self.first_dirty_main,
            )
        self._blue_inputs[direction] = current
        # Later visibility passes annotate the returned native Blue objects.
        return [replace(line) for line in lines]

    def a_zones(self, direction, reactions, blue_lines):
        chronology = self._market.chronology
        stage = self._a.get(direction)
        if stage is None:
            stage = self._a[direction] = self.engines.a_zone.LiveAZoneContinuation(
                direction, reactions, blue_lines, chronology,
            )
            return stage.result
        return stage.update(reactions, blue_lines, chronology, first_dirty_main=self.first_dirty_main)

    def create_s_detector(self, direction, *args, **kwargs):
        return self.engines.s_zone.LiveSZoneDetector(
            direction, *args, **kwargs, previous=self._s_market.get(direction),
            first_dirty_main=self.first_dirty_main,
        )

    def s_zones(self, direction, detector):
        stage = self._s.get(direction)
        if stage is None:
            stage = self._s[direction] = self.engines.s_zone.LiveSZoneContinuation()
        result = stage.update(detector, first_dirty_main=self.first_dirty_main)
        self._s_market[direction] = detector.checkpoint()
        return result

    def stopall_finder(self, scope):
        def find(direction, s_zones, e_zones, chronology):
            key = (scope, direction)
            stage = self._stopall.get(key)
            if stage is None:
                stage = self._stopall[key] = self.engines.lifecycle.LiveStopAllContinuation(
                    direction, s_zones, e_zones, chronology,
                )
                return stage.result
            return stage.update(s_zones, e_zones, chronology, first_dirty_main=self.first_dirty_main)
        return find

    def order_b_finder(self, scope):
        def find(direction, chronology, trend, resets, opposite, stops, formations, *, behavior_anchors):
            key = (scope, direction)
            # A feedback pass can leave every accepted input unchanged.
            # Legs refer to physical Reactions in this exact market only.
            previous = self._leg_inputs.get(direction)
            inputs = tuple(stops), tuple(formations), tuple(behavior_anchors)
            if (previous is not None and previous[0] is chronology and previous[1] is trend
                    and previous[2] is resets and previous[3] is opposite and previous[4] == inputs):
                # This scope did not advance its crossing cursor. It cannot
                # reuse that older cursor against a later dirty boundary.
                self._order_b.pop(key, None)
                return list(previous[5])
            stage = self._order_b.get(key)
            if stage is None:
                stage = self._order_b[key] = LiveOrderBResetLegs(direction)
            legs = stage.update(
                chronology, trend, resets, opposite, stops, formations,
                behavior_anchors=behavior_anchors, first_dirty_main=self.first_dirty_main,
                _order_market=getattr(self.e_continuation, "_order_market", None),
            )
            self._leg_inputs[direction] = chronology, trend, resets, opposite, inputs, tuple(legs)
            return legs
        return find


class LivePipelineContinuation:
    """Advance native checkpoints across verified RAW appends."""

    def __init__(self, args, engines):
        if engines.e_zone is None or args.s_zones != "enabled":
            raise ValueError("Live indicator requires the complete behavior pipeline.")
        if type(args.timeframe) is not int or args.timeframe < 1:
            raise ValueError("Live timeframe must be a positive integer number of seconds.")
        self.args = copy(args)
        self.engines = engines
        self._buckets = LiveMarketBuckets(args.timeframe)
        self._market_views = LiveMarketViews()
        self._stages = _LiveStageCheckpoints(engines)

    def append(self, rows: list[dict], *, consume_rows: bool = False) -> dict[str, object]:
        """Calculate from appended rows, optionally releasing a worker-owned input list."""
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
                if consume_rows:
                    rows.clear()
                payload = calculate_live_from_buckets(
                    args, self.engines, self._buckets, live_views=self._market_views, bucket_delta=delta,
                    report_stage=report_stage, live_stages=self._stages,
                )
                report_stage("Calculated result ready for validation")
        except BaseException:
            # The input transaction rolled back. Rebuild geometry on retry.
            self._market_views = LiveMarketViews()
            self._stages = _LiveStageCheckpoints(self.engines)
            raise
        return payload


class LiveRawChanged(ValueError):
    """A previously observed source candle was removed or revised."""


class LiveRawDeltaMismatch(ValueError):
    """The private append message could not prove byte-exact continuity."""


def _decode_raw(data):
    rows = decode_raw_json(data)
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


def _send_worker_message(kind, **fields):
    print(json.dumps({"type": kind, **fields}, separators=(",", ":")), flush=True)


def _send_worker_progress(event):
    _send_worker_message("progress", event=event)


def _report_worker_progress(event):
    if event["status"] == "started" or "completedStages" in event:
        _send_worker_progress(event)


def main():
    """Serve the selected RAW and subsequent appends on the private pipe."""
    configure_calculation_worker()
    # Only the dedicated Live process retains several generations of
    # checkpoints. Keep collection enabled, amortizing scans of that graph.
    threshold, young, old = gc.get_threshold()
    if 0 < threshold < 160_000:
        gc.set_threshold(160_000, young, old)
    try:
        args = parse_arguments()
        original_path = Path(os.environ["TRADINGBOT_LIVE_RAW_SOURCE"])
        selected_data = args.data.read_bytes()
        selected = _decode_raw(selected_data)
        original_data = selected_data if args.data == original_path else original_path.read_bytes()
        original = selected if args.data == original_path else _decode_raw(original_data)
        lineage = LiveRawSource(selected, original_data, original)
        del original, selected_data, original_data
        seed_progress = _send_worker_progress if os.environ.get("TRADINGBOT_LIVE_SEED_PROGRESS") == "1" else None
        with progress_events_to(seed_progress):
            pipeline = LivePipelineContinuation(args, load_engines(args, {}))
            payload = pipeline.append(selected, consume_rows=True)
        _send_worker_message("seed", ready=True, payload=payload)
        del selected, payload
        # The server supplies exact append bytes when it owns the commit lineage.
        pipe = sys.stdin.buffer
        while header := pipe.readline(256):
            if not header.endswith(b"\n"):
                raise ValueError("Invalid live RAW update header.")
            request = json.loads(header)
            size = request.get("bytes")
            digest = request.get("sha256")
            base_digest = request.get("baseSha256")
            if type(size) is not int or size <= 0 or not isinstance(digest, str) or len(digest) != 64:
                raise ValueError("Invalid live RAW update header.")
            raw = pipe.read(size)
            if len(raw) != size:
                raise ValueError("Incomplete live RAW update.")
            sink = _report_worker_progress if request.get("progress") is True else lambda _event: None
            with progress_events_to(sink):
                if base_digest is not None:
                    try:
                        updated = lineage.append_delta(raw, base_digest, digest, pipeline)
                    except LiveRawDeltaMismatch:
                        _send_worker_message("error", code="RAW_DELTA_MISMATCH",
                                             message="The RAW append could not be verified against the live checkpoint.")
                        continue
                elif hashlib.sha256(raw).hexdigest() != digest:
                    _send_worker_message("error", code="RAW_RETRY",
                                         message="RAW changed during the indicator update. Retrying at the next check.")
                    continue
                else:
                    updated = lineage.append(raw, pipeline)
            _send_worker_message("update", payload=updated)
            del updated, raw
    except LiveRawChanged as exc:
        _send_worker_message("error", code="RAW_CHANGED", message=str(exc))
        return 1
    except Exception as exc:
        print(f"Live Engine: {exc}", file=sys.stderr, flush=True)
        _send_worker_message("error", code="LIVE_ENGINE_FAILED",
                             message="The live Engine could not continue this calculation. Use Apply again.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
