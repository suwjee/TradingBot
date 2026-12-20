"""Recursive E-zone formation and reconciliation from accepted Order state.

The Order module owns physical creation, stops, reuse, and provenance. This
detector owns E source/decision geometry, chains, family, and numbering.
Cross-stage visibility and StopAll grouping remain lifecycle-owned.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right, insort
from dataclasses import dataclass, replace
from datetime import datetime
from decimal import Decimal
from functools import partial
from heapq import heapify, heappop, heappush
from typing import Callable, Sequence

from core_utils import as_decimal
from core_utils import reaction_identity as reaction_identity
from direction_policy import policy_for
from order_audit_engine import (
    OrderAuditEngineMixin, OrderBResetLeg, OrderMatch, PostBehaviorStop, _RACE_BLOCK,
    discover_accepted_order_b_reset_legs, discover_order_b_reset_legs,
    dominant_post_behavior_stops, order_b_reset_event_time,
)


E_ZONE_VERSION = "6.16.2"
E_ZONE_IMPLEMENTATION_VERSION = "6.20.9"
E_ZONE_LAST_MODIFIED = "2026-12-20T19:23:47+03:30"

_E_PARENT_STOP_CACHE_LIMIT = 65536
_LIVE_DISCOVERY_MIN_CANDLES = 2048
_NOT_CACHED = object()


def _order_choice_key(match: OrderMatch):
    return match[6][2], -int(match[1].first_idx)


def _merge_order_choices(choices, accepted):
    """Keep direct-route precedence on ties and read accepted Orders lazily."""
    accepted = iter(accepted)
    head = next(accepted, None)
    for choice in choices:
        choice_key = _order_choice_key(choice)
        while head is not None and _order_choice_key(head) < choice_key:
            yield head
            head = next(accepted, None)
        yield choice
    if head is not None:
        yield head
        yield from accepted


@dataclass(frozen=True, slots=True)
class EZone:
    direction: str
    family: str
    number: int
    parent_type: str
    parent_source_index: int
    parent_source_time: datetime
    parent_price: Decimal
    parent_stop_index: int
    parent_stop_time: datetime
    parent_stop_event_time: datetime
    order_direction: str
    order_reaction_number: int
    order_mode: str
    order_causes: tuple[str, ...]
    order_parent_stop_cause_time: datetime | None
    order_first_index: int
    order_first_time: datetime
    order_break_index: int
    order_break_time: datetime
    order_confirmation_time: datetime
    order_box_top: Decimal
    order_box_top_source_index: int
    order_box_top_source_time: datetime
    order_box_bottom: Decimal
    order_box_bottom_source_index: int
    order_box_bottom_source_time: datetime
    order_stop_level: Decimal
    order_stop_source_index: int
    order_stop_source_time: datetime
    source_index: int
    source_time: datetime
    price: Decimal
    decision_index: int
    decision_time: datetime
    decision_event_time: datetime
    parent_is_consumed_s: bool = False


@dataclass(frozen=True, slots=True)
class _ParentStopProgress:
    scanned_until: datetime
    event: datetime | None


@dataclass(frozen=True, slots=True)
class _EReconciliationStep:
    source: int
    count: int
    active: tuple[EZone, ...]
    sequence_start: datetime | None


class _ReopenedERace(Exception):
    pass


@dataclass(frozen=True, slots=True)
class _ReconciledE:
    candidates: tuple[EZone, ...]
    numbered: tuple[EZone, ...]
    accepted: frozenset[tuple[datetime, int]]
    lifecycle_starts: frozenset[datetime]
    evidence: tuple
    steps: tuple[_EReconciliationStep, ...]
    native_numbered: tuple[EZone, ...]


@dataclass(frozen=True, slots=True)
class _DetectedE:
    range_end: datetime
    last_index: int
    order_tail: tuple
    inputs: tuple
    zones: tuple[EZone, ...]
    candidates: tuple[EZone, ...]
    ledger: dict
    confirmations: tuple
    accepted: frozenset
    lifecycle_starts: frozenset


class EOrderMarketCache:
    """Share Order and candle geometry within one immutable market horizon."""

    def __init__(self, chronology):
        self.chronology = chronology
        self.chronologies = {}
        self.crossings = {}
        self.direct_orders = {}
        self.canonical_stops = {}
        self.trend_leg_positions = {}
        self.order_windows = {}
        self.initial_order_views = {}
        self.reset_leg_indexes = {}
        self.main_positions: dict[datetime, int] = {}
        self.source_extremes: dict[tuple[str, int, int], tuple[int, datetime, Decimal]] = {}
        self.parent_stops: dict[tuple, tuple[int, datetime] | None] = {}


class LiveEContinuation:
    """Retain exact E geometry and decisions across market updates.

    The active Order ledger is authoritative every time. A candidate can be
    reused only after selecting the same Order with the current ledger. The
    recursive ownership result is reusable only with the same candidates and
    ownership evidence, and without a dynamically reopened parent race.
    """

    def __init__(self) -> None:
        self._chronology: object | None = None
        self._scope: tuple | None = None
        self._dirty: datetime | None = None
        self._stops: dict[tuple, _ParentStopProgress] = {}
        self._previous_stops: dict[tuple, _ParentStopProgress] = {}
        self._extremes: dict[tuple, tuple[int, datetime, Decimal]] = {}
        self._previous_extremes: dict[tuple, tuple[int, datetime, Decimal]] = {}
        self._zones: dict[tuple, EZone] = {}
        self._previous_zones: dict[tuple, EZone] = {}
        self._reconciled: dict[tuple, _ReconciledE] = {}
        self._previous_reconciled: dict[tuple, _ReconciledE] = {}
        self._scoped_reconciliations: dict[tuple, _ReconciledE] = {}
        self._previous_scoped: dict[tuple, _ReconciledE] = {}
        self._main_index = None
        self._order_market = None
        self._discoveries = {}
        self._previous_discoveries = {}
        self._lifecycle = {}
        self._previous_lifecycle = {}
        self._discovery_gates = {}
        self._previous_discovery_gates = {}
        self._discovery_signatures = {}
        self._validated_discovery = {}
        self._stop_dependencies = {"bullish": set(), "bearish": set()}
        self._previous_stop_dependencies = {}

    def advance(self, chronology: object, *, first_dirty_main: int) -> None:
        times = chronology.times
        if not times or not 0 <= first_dirty_main <= len(times):
            raise ValueError("The changed market index is outside the current chronology.")
        scope = (times[0], chronology.timeframe)
        self._dirty = (
            times[first_dirty_main] if first_dirty_main < len(times)
            else times[-1] + chronology.timeframe
        )
        same_market = scope == self._scope
        self._previous_stops, self._stops = (self._stops if same_market else {}), {}
        self._previous_extremes, self._extremes = (self._extremes if same_market else {}), {}
        self._previous_zones, self._zones = (self._zones if same_market else {}), {}
        self._previous_reconciled, self._reconciled = (self._reconciled if same_market else {}), {}
        self._previous_scoped, self._scoped_reconciliations = (
            self._scoped_reconciliations if same_market else {}
        ), {}
        self._main_index = None
        self._chronology, self._scope = chronology, scope
        self._order_market = EOrderMarketCache(chronology)
        self._previous_lifecycle, self._lifecycle = (self._lifecycle if same_market else {}), {}
        self._previous_discoveries, self._discoveries = (self._discoveries if same_market else {}), {}
        self._previous_discovery_gates, self._discovery_gates = (
            self._discovery_gates if same_market else {}
        ), {}
        self._discovery_signatures.clear()
        self._validated_discovery.clear()
        self._previous_stop_dependencies = self._stop_dependencies if same_market else {}
        self._stop_dependencies = {"bullish": set(), "bearish": set()}

    def discovery_geometry(self, finder, direction, gate, limit, event):
        key = direction, gate, limit, event
        if key not in self._discovery_gates:
            geometry = finder(direction, gate, limit, event)
            confirmation = self._chronology.reaction_confirmation(direction, geometry) if geometry is not None else None
            self._discovery_gates[key] = geometry, repr(geometry), confirmation
        return self._discovery_gates[key][0]

    def remember_reactions(self, rows, signatures):
        """Use the verified worker's exact, ordered native input evidence."""
        self._discovery_signatures[id(rows)] = rows, signatures

    def _discovery_signature(self, rows):
        identity = id(rows)
        saved = self._discovery_signatures.get(identity)
        if saved is None:
            saved = self._discovery_signatures[identity] = rows, repr(rows)
        return saved[1]

    def _validate_discovery_market(self, detector):
        direction = detector.direction
        if direction in self._validated_discovery:
            return self._validated_discovery[direction]
        self._validated_discovery[direction] = False
        dirty = self._dirty_time(detector)

        # A newly reached open stop can change an old chain or create a new
        # Order. Recheck all unproven crossings, even when S has not changed.
        dependencies = self._previous_stop_dependencies.get(direction, ())
        for less, start, level in dependencies:
            progress = self._previous_stops.get((less, start, level))
            previous = progress.event if progress is not None else None
            if previous is None or previous >= dirty:
                event = detector._search_strict_cross(max(start, dirty), detector.range_end, level, less=less)
                if event != previous:
                    return False
        for (owner, left, right), result in self._previous_extremes.items():
            if owner == direction and detector.times[right] >= dirty:
                current = self.extreme(detector, left, right)
                if current[:2] != result[:2] or str(current[2]) != str(result[2]):
                    return False
        for args, previous in self._previous_discovery_gates.items():
            owner, gate, _, event = args
            if owner == detector.order_direction:
                self.discovery_geometry(detector._native_geometry_finder, owner, gate, detector.end_index, event)
                current = self._discovery_gates[(owner, gate, detector.end_index, event)]
                if current[1:] != previous[1:]:
                    return False

        # Retain proofs for later iterations that skip the same discovery.
        for key in dependencies:
            progress = self._previous_stops.get(key)
            self._stops.setdefault(key, progress if progress is not None and progress.event is not None
                                   else _ParentStopProgress(detector.range_end, None))
        self._stop_dependencies[direction].update(dependencies)
        for key, result in self._previous_extremes.items():
            if key[0] == direction:
                self._extremes.setdefault(key, result)
        self._validated_discovery[direction] = True
        return True

    @staticmethod
    def _copy_discovery_ledger(ledger):
        # Detection and later PH/PL reparenting can mutate causes in place.
        return {
            key: {**entry, "causes": entry["causes"].copy(),
                  **({"order_b_causes": [cause.copy() for cause in entry["order_b_causes"]]}
                     if "order_b_causes" in entry else {})}
            for key, entry in ledger.items()
        }

    @staticmethod
    def _order_tail(detector, start):
        # A Mode A stop uses the entire Break candle. Compare its exact stop
        # even when the shape and native confirmation of the Order are equal.
        return tuple(
            (number, repr(detector._order_stop(number, item)))
            for number, item in enumerate(detector.opposite_reactions, 1) if item.break_idx >= start
        )

    def detect(self, detector):
        scope = detector.direction, detector._live_scope
        windows = detector._order_chronology_inputs
        signature = self._discovery_signature
        inputs = (
            *(signature(rows) for rows in windows), signature(detector._s_input),
            signature(detector.initial_order_audit), signature(detector._order_b_input),
            signature(detector._trend_confirmations), signature(detector._opposite_confirmations),
            frozenset(detector.blocked_order_first_times), frozenset(detector.invalid_s_root_identities),
            detector.e_parent_order_first_exceptions, tuple(detector.sequence_resets.items()),
        )
        saved = self._previous_discoveries.get(scope)
        dirty_index = bisect_left(detector.times, self._dirty_time(detector))
        # A larger range end only relaxes the open-order sentinel. Every
        # existing confirmation still precedes it, every strict crossing
        # must be unchanged, and gate geometry is rechecked at the new end.
        if (saved is not None and detector.range_end >= saved.range_end and inputs == saved.inputs
                and dirty_index >= saved.last_index
                and all(leg.physical_reaction.break_idx < dirty_index or (
                    1 <= leg.reaction_number <= len(detector.opposite_reactions)
                    and leg.physical_reaction is detector.opposite_reactions[leg.reaction_number - 1]
                ) for leg in detector.order_b_legs)
                and all(entry["confirmation_time"] < saved.range_end for entry in detector.initial_order_audit.values())
                and self._order_tail(detector, saved.last_index) == saved.order_tail
                and self._validate_discovery_market(detector)):
            detector._restored_discovery = saved
            detector.order_audit = self._copy_discovery_ledger(saved.ledger)
            detector._order_audit_confirmation_index = list(saved.confirmations)
            detector._invalidate_carried_order_caches()
            detector._invalidate_post_stop_order_cache()
            detector._last_candidate_zones = list(saved.candidates)
            detector._accepted_e_source_identities = set(saved.accepted)
            detector.visual_lifecycle_starts = set(saved.lifecycle_starts)
            self._discoveries[scope] = replace(
                saved, range_end=detector.range_end, last_index=detector.end_index,
                order_tail=self._order_tail(detector, detector.end_index),
            )
            return list(saved.zones)

        detector._restored_discovery = None
        zones = detector._detect()
        self._discoveries[scope] = _DetectedE(
            detector.range_end, detector.end_index, self._order_tail(detector, detector.end_index),
            inputs, tuple(zones), tuple(detector._last_candidate_zones),
            self._copy_discovery_ledger(detector.order_audit), tuple(detector._order_audit_confirmation_index),
            frozenset(detector._accepted_e_source_identities), frozenset(detector.visual_lifecycle_starts),
        )
        return zones

    def _direct_breaks_closed(self, detector):
        # A noncanonical gated Order can have an unchanged confirmation
        # while its Mode A stop still depends on the evolving Break candle.
        dirty = bisect_left(detector.times, self._dirty_time(detector))
        return all(
            geometry is None or geometry.break_idx < dirty
            for (owner, _, _, _), (geometry, _, _) in self._discovery_gates.items()
            if owner == detector.order_direction
        )

    def finalize_ledger(self, detector, evidence, work):
        """Continue the selected E pass only after validating its full market proof.

        Consumed S evidence is selected afresh (including dirty candle closes).
        The prior discovery already authenticates the ordered S input, initial
        ledger, Order_B legs, blocked identities, gates, stops and extrema.
        Downstream primary registration must never mutate a saved ledger.
        """
        scope = detector.direction, detector._live_scope
        discovery = self._discoveries.get(scope)
        if discovery is None:
            return work()
        previous = self._previous_lifecycle.get(scope)
        inputs = tuple((repr(item), owner.source_time, owner.source_index) for item, owner in evidence)
        if (previous is not None and previous[0] is detector._restored_discovery
                and previous[1] == inputs
                and self._direct_breaks_closed(detector)):
            _, _, zones, ledger, confirmations, accepted = previous
            detector.order_audit = self._copy_discovery_ledger(ledger)
            detector._order_audit_confirmation_index = list(confirmations)
            detector._accepted_e_source_identities = set(accepted)
            detector._invalidate_carried_order_caches()
            detector._invalidate_post_stop_order_cache()
            self._lifecycle[scope] = discovery, inputs, zones, ledger, confirmations, accepted
            return list(zones)
        result = work()
        self._lifecycle[scope] = (
            discovery, inputs, tuple(result), self._copy_discovery_ledger(detector.order_audit),
            tuple(detector._order_audit_confirmation_index), frozenset(detector._accepted_e_source_identities),
        )
        return result

    def _dirty_time(self, detector: EZoneDetector) -> datetime:
        if detector.chronology is not self._chronology or self._dirty is None:
            raise ValueError("Advance the live E state to the detector's chronology.")
        return self._dirty

    def first_stop(
        self, detector: EZoneDetector, start: datetime, level: Decimal,
        *, less: bool, search: Callable[[datetime, datetime, Decimal], datetime | None],
    ) -> datetime | None:
        dirty = self._dirty_time(detector)
        key = (less, start, level)
        if len(detector.times) >= _LIVE_DISCOVERY_MIN_CANDLES:
            self._stop_dependencies[detector.direction].add(key)
        progress = self._stops.get(key)
        if progress is None:
            progress = self._previous_stops.get(key)
            if progress is not None and (progress.event is None or progress.event >= dirty):
                progress = _ParentStopProgress(min(progress.scanned_until, dirty), None)
        if progress is not None:
            self._stops[key] = progress
            if progress.event is not None:
                return progress.event if progress.event < detector.range_end else None
            start = max(start, progress.scanned_until)

        if start >= detector.range_end:
            return None
        event = search(start, detector.range_end, level)
        self._stops[key] = _ParentStopProgress(event or detector.range_end, event)
        return event

    def extreme(
        self, detector: EZoneDetector, start_index: int, end_index: int,
    ) -> tuple[int, datetime, Decimal]:
        dirty = self._dirty_time(detector)
        key = (detector.direction, start_index, end_index)
        result = self._extremes.get(key)
        if result is None and detector.times[end_index] < dirty:
            result = self._previous_extremes.get(key)
        if result is None:
            if self._main_index is None:
                prepared = getattr(detector.chronology, "main_range_index", None)
                if getattr(prepared, "candles", None) is detector.candles:
                    self._main_index = prepared
                else:
                    from reaction_engine import LowerTimeframeIndex

                    self._main_index = LowerTimeframeIndex(detector.candles)
            query = (self._main_index.range_minimum if detector.direction == "bullish"
                     else self._main_index.range_maximum)
            price, position = query(start_index, end_index + 1)
            result = (int(detector.candles[position].index), detector.times[position], price)
        self._extremes[key] = result
        return result

    def zone(
        self, detector: EZoneDetector, family: str, number: int, parent_type: str,
        parent: object, stop_event: datetime, match: OrderMatch,
        source: tuple[int, datetime, Decimal],
    ) -> EZone:
        dirty = self._dirty_time(detector)
        order_number, order, confirmation, level, stop_index, stop_time, crossed, causes, cause_time = match
        assert crossed is not None
        key = (
            detector.direction, family, number, parent_type, parent.source_index,
            parent.source_time, str(parent.price), stop_event, order_number,
            order.first_idx, order.break_idx, order.mode, order.box_top_source_idx,
            str(order.box_top), order.box_bottom_source_idx, str(order.box_bottom),
            confirmation, str(level), stop_index, stop_time, crossed, causes, cause_time,
            source[0], source[1], str(source[2]),
        )
        zone = self._zones.get(key)
        if zone is None and max(stop_event, crossed[2], confirmation) < dirty:
            zone = self._previous_zones.get(key)
        if zone is None:
            zone = detector._build_zone(family, number, parent_type, parent, stop_event, match, source)
        self._zones[key] = zone
        return zone

    def reconcile(self, detector: EZoneDetector, candidates: list[EZone]) -> list[EZone]:
        self._dirty_time(detector)
        if not candidates:
            return detector._compute_reconciliation(candidates)[0]

        identities = {(zone.order_first_index, zone.order_break_index) for zone in candidates}
        ledger = {}
        for identity in sorted(identities):
            entry = detector.order_audit.get(identity)
            ledger[identity] = (
                entry is not None, identity in detector.initial_order_audit,
                bool(entry and entry.get("order_b_causes")), frozenset(entry.get("causes", ())) if entry else (),
            )
        grouped = {}
        for zone in candidates:
            order = (zone.order_first_index, zone.order_break_index)
            dependency = (
                # _ReconciledE holds the exact frozen candidates alive.
                # A replacement, even one differing only in scale, reopens
                # its source. Mutable external records still need a snapshot.
                id(zone) if type(zone) is EZone else repr(zone),
                ledger[order], detector._blocked_by_gate_owned_order(zone),
                detector.sequence_priority(zone.parent_type, "red"),
                detector.sequence_priority(zone.parent_type, "blue"),
                zone.parent_source_index if zone.parent_type == "E" else zone.source_index,
            )
            grouped.setdefault(zone.source_index, []).append(dependency)
        parents = {}
        for item in detector.s_zones:
            parents.setdefault(item.source_index, []).append(
                (item.source_time, item.a_source_time, item.decision_event_time, item.color),
            )
        resets = frozenset(detector.sequence_resets.items())
        validity = frozenset(detector.invalid_s_root_identities), frozenset(detector.visual_lifecycle_starts)
        evidence = (grouped, parents, resets, validity)
        scope = (detector.direction, detector._live_scope)
        key = (
            tuple(map(id, candidates)),
            tuple((source, tuple(rows)) for source, rows in grouped.items()),
            tuple((source, tuple(rows)) for source, rows in parents.items()),
            resets, validity,
        )
        saved = self._reconciled.get(key) or self._previous_reconciled.get(key)
        if saved is not None:
            self._reconciled[key] = saved
            self._scoped_reconciliations[scope] = saved
            detector._last_candidate_zones = list(saved.candidates)
            detector._accepted_e_source_identities = set(saved.accepted)
            detector.visual_lifecycle_starts.update(saved.lifecycle_starts)
            return list(saved.numbered)

        previous = self._previous_scoped.get(scope)
        steps = []
        frontier = 0
        checkpoint = None
        if previous is not None and previous.evidence[3] == validity:
            old_groups, old_parents, old_resets, _ = previous.evidence
            frontier = detector._main_index(self._dirty)
            for source in grouped.keys() | old_groups.keys():
                before, after = old_groups.get(source, []), grouped.get(source, [])
                if before != after:
                    # A newly confirmed child can change the race of an
                    # already active parent before the child's source.
                    frontier = min(frontier, source, *(row[-1] for row in before + after))
            for source in parents.keys() | old_parents.keys():
                if parents.get(source) != old_parents.get(source):
                    frontier = min(frontier, source)
            for instant, _ in resets ^ old_resets:
                frontier = min(frontier, detector._main_index(instant))
            position = bisect_left(previous.steps, frontier, key=lambda step: step.source)
            steps.extend(previous.steps[:position])
            if position < len(previous.steps):
                checkpoint = previous.steps[position]
            else:
                checkpoint = previous.steps[-1]
                steps.pop()
        try:
            numbered, native = detector._compute_reconciliation(
                candidates, steps=steps, checkpoint=checkpoint, previous=previous, frontier=frontier,
            )
        except _ReopenedERace:
            # Dynamic Order races can insert a candidate before the apparent
            # frontier. Restart before mutating any native Order provenance.
            steps.clear()
            numbered, native = detector._compute_reconciliation(candidates, steps=steps)
        if not detector._reconciliation_reopened:
            saved = _ReconciledE(
                tuple(candidates), tuple(numbered),
                frozenset(detector._accepted_e_source_identities),
                frozenset(detector.visual_lifecycle_starts),
                evidence, tuple(steps), native,
            )
            self._reconciled[key] = self._scoped_reconciliations[scope] = saved
        return numbered


class EZoneDetector(OrderAuditEngineMixin):
    def __init__(
        self,
        direction: str,
        trend_reactions: Sequence[object],
        opposite_reactions: Sequence[object],
        s_zones: Sequence[object],
        opposite_resets: Sequence[object],
        chronology: object,
        start_index: int = 0,
        end_index: int | None = None,
        direct_geometry_finder: Callable[
            [str, int, int, datetime], object | None
        ] | None = None,
        blocked_order_first_times: set[datetime] | None = None,
        e_parent_order_first_exceptions: frozenset[tuple[datetime, datetime]] = frozenset(),
        initial_order_audit: dict[tuple[int, int], dict[str, object]] | None = None,
        sequence_resets: dict[datetime, int] | None = None,
        sequence_priority: Callable[[str, str], int] | None = None,
        invalid_s_root_identities: set[tuple[datetime, int]] | None = None,
        order_b_legs: Sequence[OrderBResetLeg] = (),
        live_continuation: LiveEContinuation | None = None,
        live_scope: tuple = (),
        share_direct_orders: bool = False,
        order_market: EOrderMarketCache | None = None,
    ) -> None:
        if direction not in {"bullish", "bearish"}:
            raise ValueError("Direction must be 'bullish' or 'bearish'.")
        self.direction = direction
        self.policy = policy_for(direction)
        if sequence_priority is None:
            raise ValueError("EZoneDetector requires the shared sequence-priority resolver.")
        self.sequence_priority = sequence_priority
        self.invalid_s_root_identities = set(invalid_s_root_identities or set())
        self._accepted_e_source_identities: set[tuple[datetime, int]] = set()
        self.sequence_resets = sequence_resets or {}
        self.order_direction = chronology.opposite_direction(direction)
        self.chronology = chronology
        self.trend_reactions = list(trend_reactions)
        self.opposite_reactions = list(opposite_reactions)
        self.s_zones = sorted(
            s_zones,
            key=lambda item: (
                getattr(item, "source_time"),
                int(getattr(item, "source_index")),
            ),
        )
        self.opposite_resets = sorted(opposite_resets, key=self._reset_time)
        self.candles = chronology.candles
        self.lower = chronology.seconds
        self.lower_times = chronology.second_times
        self.lower_index = chronology.lower_index
        self.timeframe = chronology.timeframe
        self.times = chronology.times
        self.start_index = int(start_index)
        self.end_index = len(self.candles) - 1 if end_index is None else int(end_index)
        self.range_start = self.times[self.start_index]
        self.range_end = self.times[self.end_index] + self.timeframe
        self._shared_main_extreme = None
        market_index = getattr(chronology, "main_range_index", None)
        if market_index is None and self.timeframe.total_seconds() == 1:
            market_index = self.lower_index
        if live_continuation is None and getattr(market_index, "candles", None) is self.candles:
            # Use the prepared range tree over this exact main sequence.
            # Both queries assign equality to the first row.
            self._shared_main_extreme = getattr(
                market_index,
                "range_minimum" if direction == "bullish" else "range_maximum",
                None,
            )
        if live_continuation is None and self._shared_main_extreme is None:
            self._initialize_main_extremes()
        self.direct_geometry_finder = direct_geometry_finder
        self.blocked_order_first_times = blocked_order_first_times or set()
        self.e_parent_order_first_exceptions = e_parent_order_first_exceptions
        self.initial_order_audit = initial_order_audit or {}
        self.order_b_legs = tuple(order_b_legs)
        self._live_continuation = live_continuation
        self._live_scope = live_scope
        if live_continuation is not None:
            order_market = live_continuation._order_market
        self._order_market = order_market if order_market is not None and order_market.chronology is chronology else None
        self._order_chronology_inputs = (trend_reactions, opposite_reactions, opposite_resets)
        self._initialize_order_audit()
        if self._order_market is not None:
            # Order crossing depends only on this detector's range, direction
            # and immutable market, even when accepted Order ownership changes.
            key = direction, self.range_start, self.range_end
            self._cross_order_cache = self._order_market.crossings.setdefault(key, {})
            if share_direct_orders:
                # Explicitly enabled only by the bridge, whose feedback
                # detectors use one canonical geometry finder for this market.
                # The chronology cache retains these input objects throughout
                # the pass. Distinct canonical streams never share Order ranks.
                geometry_key = (*key, *(id(rows) for rows in self._order_chronology_inputs))
                self._shared_direct_orders = self._order_market.direct_orders.setdefault(geometry_key, {})
                self._canonical_order_stop_cache = self._order_market.canonical_stops.setdefault(geometry_key, {})
                self._trend_leg_order_positions = self._order_market.trend_leg_positions.setdefault(geometry_key, {})
                # The input references prevent address reuse within a pass.
                _, windows = self._order_market.order_windows.setdefault(
                    (*geometry_key, id(order_b_legs)), (order_b_legs, {}),
                )
                self._shared_order_windows = windows
                if (live_continuation is not None
                        and len(self.times) >= _LIVE_DISCOVERY_MIN_CANDLES and self.start_index == 0
                        and self.direct_geometry_finder is not None):
                    self._s_input = s_zones
                    self._order_b_input = order_b_legs
                    self._native_geometry_finder = self.direct_geometry_finder
                    self.direct_geometry_finder = partial(
                        live_continuation.discovery_geometry, self._native_geometry_finder,
                    )
        self.visual_lifecycle_starts: set[datetime] = set()
        self._consumed_s_evidence: list[tuple[object, tuple[int, datetime]]] = []
        self._last_candidate_zones: list[EZone] = []

    def _initial_order_records(self):
        if self._initial_order_records_cache is None and hasattr(self, "_shared_order_windows"):
            key = self.direction, self.range_start, self.range_end, id(self.initial_order_audit)
            shared = self._order_market.initial_order_views
            view = shared.get(key)
            if view is None:
                records = super()._initial_order_records()
                shared[key] = (self.initial_order_audit, records, self._initial_order_first_times,
                               self._initial_orders_by_first_time, self._initial_order_confirmation_records,
                               self._initial_order_confirmation_times)
                return records
            (_, self._initial_order_records_cache, self._initial_order_first_times,
             self._initial_orders_by_first_time, self._initial_order_confirmation_records,
             self._initial_order_confirmation_times) = view
        return super()._initial_order_records()

    def _prepare_order_chronology(self):
        if self._order_market is None:
            return super()._prepare_order_chronology()
        inputs = self._order_chronology_inputs
        key = self.direction, *(id(rows) for rows in inputs)
        shared = self._order_market.chronologies
        cached = shared.get(key)
        if cached is None:
            # Retain the references so another stream cannot reuse their IDs.
            cached = inputs, super()._prepare_order_chronology()
            shared[key] = cached
        return cached[1]

    @property
    def sequence_resets(self) -> dict[datetime, int]:
        return self._sequence_resets

    @sequence_resets.setter
    def sequence_resets(self, resets: dict[datetime, int]) -> None:
        """Publish hard boundaries and refresh their dependent query state once."""
        self._sequence_resets = dict(resets)
        self._sequence_reset_times = sorted(self._sequence_resets)
        for cache_name in (
            "_order_candidates_cache",
            "_carried_orders_cache",
            "_e_race_heads",
            "_post_stop_orders_cache",
            "_direct_parent_stop_cache",
            "_registered_parent_geometry",
        ):
            cache = getattr(self, cache_name, None)
            if cache is not None:
                cache.clear()

    def _reset_time(self, reset: object) -> datetime:
        return self.chronology.reset_time(reset)

    def _main_index(self, value: datetime) -> int:
        market = self._order_market
        if market is None or value.tzinfo is not self.range_start.tzinfo:
            return self.chronology.main_index(value, clamp=True)
        position = market.main_positions.get(value)
        if position is None:
            position = self.chronology.main_index(value, clamp=True)
            market.main_positions[value] = position
        return position


    def _first_cross_position(
        self, left: int, right: int, level: Decimal, *, less: bool
    ) -> int | None:
        """Return the first strict lower-timeframe crossing in [left, right)."""
        if self.lower_index is not None:
            return (
                self.lower_index.first_less(left, right, level)
                if less
                else self.lower_index.first_greater(left, right, level)
            )
        field = "low" if less else "high"
        for position in range(left, right):
            value = as_decimal(getattr(self.lower[position], field))
            if value < level if less else value > level:
                return position
        return None

    def _stop_value(self, item: object) -> Decimal:
        return as_decimal(getattr(item, self.policy.extreme_attr))

    def _initialize_main_extremes(self) -> None:
        chronology = self.chronology
        main_extremes = getattr(chronology, "_e_main_extremes", None)
        cached = main_extremes.get(self.direction) if main_extremes is not None else None
        if cached is None:
            self._stop_values = [
                as_decimal(getattr(candle, self.policy.extreme_attr))
                for candle in self.candles
            ]
            self._candle_codes = [int(getattr(candle, "index")) for candle in self.candles]
            self._extreme_sparse = self._build_extreme_sparse()
            if main_extremes is not None:
                main_extremes[self.direction] = (
                    self._stop_values, self._candle_codes, self._extreme_sparse,
                )
        else:
            self._stop_values, self._candle_codes, self._extreme_sparse = cached

    def _build_extreme_sparse(self) -> list[list[int]]:
        """Sparse table of first extreme candle positions over the main series."""
        values = self._stop_values
        n = len(values)
        if n == 0:
            return []
        less = self.direction == "bullish"
        st: list[list[int]] = [list(range(n))]
        k = 1
        while (1 << k) <= n:
            prev = st[-1]
            span = 1 << (k - 1)
            width = n - (1 << k) + 1
            cur = [0] * width
            for i in range(width):
                left = prev[i]
                right = prev[i + span]
                lv = values[left]
                rv = values[right]
                if (lv < rv) if less else (lv > rv):
                    cur[i] = left
                elif (rv < lv) if less else (rv > lv):
                    cur[i] = right
                else:
                    cur[i] = left if left <= right else right
            st.append(cur)
            k += 1
        return st

    def _extreme_position(self, left: int, right: int) -> int:
        """Return the first extreme candle position in ``[left, right]``."""
        values = self._stop_values
        less = self.direction == "bullish"
        length = right - left + 1
        if length <= 0:
            return left
        k = length.bit_length() - 1
        st = self._extreme_sparse
        i1 = st[k][left]
        i2 = st[k][right - (1 << k) + 1]
        lv = values[i1]
        rv = values[i2]
        if (lv < rv) if less else (lv > rv):
            return i1
        if (rv < lv) if less else (rv > lv):
            return i2
        return i1 if i1 <= i2 else i2


    def _first_parent_stop(
        self, source_time: datetime, level: Decimal
    ) -> tuple[int, datetime] | None:
        start = max(source_time, self.range_start)
        if self._live_continuation is not None:
            # One horizon can visit the same parent during discovery, audit
            # rebuilding, and Order_B feedback. Record the crossing dependency
            # on its first lookup and retain the resolved main-candle position
            # for the other callers at this exact horizon.
            market = self._live_continuation._order_market
            cache = market.parent_stops if market is not None and market.chronology is self.chronology else None
            key = self.direction, start, self.range_end, level
            found = cache.get(key, _NOT_CACHED) if cache is not None else _NOT_CACHED
            if found is not _NOT_CACHED:
                return found
            event = self._live_continuation.first_stop(
                self, start, level, less=self.direction == "bullish", search=self._search_parent_stop,
            )
            found = (self._main_index(event), event) if event is not None else None
            if cache is not None and len(cache) < _E_PARENT_STOP_CACHE_LIMIT:
                cache[key] = found
            return found

        # Cold feedback passes share this immutable chronology. Retain the
        # market lookup only, scoped by the strict comparison and exact range.
        cache = getattr(self.chronology, "_e_parent_stops", None)
        if cache is None:
            event = self._search_parent_stop(start, self.range_end, level)
            return (self._main_index(event), event) if event is not None else None
        key = self.direction, start, self.range_end, level
        found = cache.get(key, _NOT_CACHED)
        if found is not _NOT_CACHED:
            return found
        event = self._search_parent_stop(start, self.range_end, level)
        found = (self._main_index(event), event) if event is not None else None
        if len(cache) >= _E_PARENT_STOP_CACHE_LIMIT:
            cache.clear()
        cache[key] = found
        return found

    def _search_parent_stop(
        self, start: datetime, end: datetime, level: Decimal,
    ) -> datetime | None:
        return self._search_strict_cross(start, end, level, less=self.direction == "bullish")

    def _search_order_stop(
        self, start: datetime, end: datetime, level: Decimal,
    ) -> datetime | None:
        return self._search_strict_cross(start, end, level, less=self.order_direction != "bearish")

    def _search_strict_cross(
        self, start: datetime, end: datetime, level: Decimal, *, less: bool,
    ) -> datetime | None:
        left = bisect_left(self.lower_times, start)
        right = bisect_left(self.lower_times, end)
        position = self._first_cross_position(left, right, level, less=less)
        return self.lower_times[position] if position is not None else None

    def _cross_order(
        self, start: datetime, level: Decimal,
    ) -> tuple[int, datetime, datetime] | None:
        if self._live_continuation is None:
            return super()._cross_order(start, level)
        # The accepted-Order stream uses this per-detector cache to distinguish
        # a proven open stop from a ledger row whose crossing still needs a lookup.
        key = start, level
        if key in self._cross_order_cache:
            self._live_continuation._dirty_time(self)
            return self._cross_order_cache[key]
        event = self._live_continuation.first_stop(
            self, max(start, self.range_start), level,
            less=self.order_direction != "bearish", search=self._search_order_stop,
        )
        result = None
        if event is not None:
            index = self._main_index(event)
            result = index, self.times[index], event
        self._cross_order_cache[key] = result
        return result

    def _confirmation_for(self, reaction: object, direction: str) -> datetime:
        return self.chronology.reaction_confirmation(direction, reaction)

    def _confirmation(self, reaction: object) -> datetime:
        return self._confirmation_for(reaction, self.order_direction)

    def _reaction_first_time(self, reaction: object) -> datetime:
        return self.times[int(getattr(reaction, "first_idx"))]


    def _parent_stop(self, parent_type: str, parent: object) -> tuple[int, datetime] | None:
        # Both S and E can stop only from the event that confirmed them.
        start = getattr(parent, "decision_event_time")
        return self._first_parent_stop(start, as_decimal(getattr(parent, "price")))

    def parent_stop(
        self, parent_type: str, parent: object
    ) -> tuple[int, datetime] | None:
        """Public lifecycle API for the first strict parent stop."""
        return self._parent_stop(parent_type, parent)


    def _extreme_between(self, start: datetime, end: datetime) -> tuple[int, datetime, Decimal]:
        # E source ownership is candle-based: include the complete main candle
        # containing the parent stop and the complete main candle containing
        # the order stop. Lower-timeframe chronology decides whether each stop
        # happened, but it must not truncate either boundary candle's OHLC.
        start_index = max(self.start_index, self._main_index(start))
        end_index = min(self.end_index, self._main_index(end))
        if end_index < start_index:
            end_index = start_index
        if self._live_continuation is not None:
            return self._live_continuation.extreme(self, start_index, end_index)
        if self._order_market is None:
            return self._find_extreme(start_index, end_index)
        key = self.direction, start_index, end_index
        extremes = self._order_market.source_extremes
        result = extremes.get(key)
        if result is None:
            result = extremes[key] = self._find_extreme(start_index, end_index)
        return result

    def _find_extreme(self, start_index: int, end_index: int) -> tuple[int, datetime, Decimal]:
        if self._shared_main_extreme is not None:
            if 0 <= start_index <= end_index < len(self.candles):
                value, position = self._shared_main_extreme(start_index, end_index + 1)
                return int(getattr(self.candles[position], "index")), self.times[position], value
            if not hasattr(self, "_extreme_sparse"):
                self._initialize_main_extremes()
        position = self._extreme_position(start_index, end_index)
        return (
            self._candle_codes[position],
            self.times[position],
            self._stop_values[position],
        )

    def _zone(
        self, family: str, number: int, parent_type: str,
        parent: object, stop_event: datetime,
        *, e_owned_source_times: set[datetime] | None = None,
        parent_order_registered: bool = False,
    ) -> EZone | None:
        # Every E-space cycle starts at the strict parent stop. Parent-stop
        # and reset-leg are creation causes; carried/accepted are use routes.
        inherited = (
            self._unconsumed_s_orders(parent, stop_event)
            if parent_type == "S"
            else []
        )
        # A registered E parent can query an unchanged race without
        # materializing its carried list. Registration itself may insert
        # an Order, so a new parent needs the pre-registration snapshot.
        carried = None
        if not parent_order_registered:
            carried = self._carried_orders_for_parent(parent, stop_event)
            self._register_order_audit(parent_type, parent, stop_event)
        # A ledger insertion or earlier cause invalidates the affected
        # stop block. Only cache a race wholly inside one such block.
        # Only the unfiltered first match is shareable across E branches.
        # Every branch rechecks creator ownership against its own lineage.
        race_key = None
        if parent_type == "E" and e_owned_source_times is not None:
            race_key = parent.decision_event_time, stop_event
            block = self._main_index(stop_event) // _RACE_BLOCK
            heads = self._e_race_heads.setdefault(block, {})
            head = heads.get(race_key)
            if head is not None:
                match, source, identity = head
                if not self._order_created_only_by_disowned_s(identity, e_owned_source_times, source[1]):
                    return self._matched_zone(family, number, parent_type, parent, stop_event, match, source)
            if carried is not None and race_key not in self._carried_orders_cache:
                race_key = None
        if carried is None:
            carried = self._carried_orders_for_parent(parent, stop_event)
        post_stop_accepted = self._iter_post_stop_accepted_orders(
            parent, stop_event, newest_first=True,
        )
        continuous_deadline = None
        if parent_type == "S" and not carried:
            continuous_deadline = min(
                (item[6][2] for item in inherited if item[6] is not None),
                default=self.range_end,
            )
        direct = self.order_candidates(
            stop_event,
            continuous_deadline,
            allow_bounded_continue=(parent_type == "S"),
            allow_trend_leg_continue=(parent_type == "E"),
            e_parent=(parent_type == "E"),
        )
        # E consumption owns one global adjudication across every eligible
        # physical Order route. Route-local reductions must not discard a
        # later First before the canonical exact-stop tie-break can run.
        choices = [item for route in (direct, inherited, carried) for item in route if item[6] is not None]
        if len(choices) > 1:
            choices.sort(key=_order_choice_key)
        matches = _merge_order_choices(choices, post_stop_accepted) if choices else post_stop_accepted
        owned_sources = e_owned_source_times if e_owned_source_times is not None else {
            source_time for source_time, _index in self._accepted_e_source_identities
        }
        order_match = None
        for match in matches:
            prospective_source = self._extreme_between(stop_event, max(stop_event, match[6][2]))
            identity = int(match[1].first_idx), int(match[1].break_idx)
            if race_key is not None:
                if match[6][0] // _RACE_BLOCK == block and match[6][2] >= stop_event:
                    heads[race_key] = match, prospective_source, identity
                race_key = None
            if self._order_created_only_by_disowned_s(identity, owned_sources, prospective_source[1]):
                continue
            order_match = match
            break
        if order_match is None:
            return None
        return self._matched_zone(family, number, parent_type, parent, stop_event, order_match, prospective_source)

    def _matched_zone(self, family, number, parent_type, parent, stop_event, order_match, prospective_source):
        if self._live_continuation is not None:
            return self._live_continuation.zone(
                self, family, number, parent_type, parent, stop_event, order_match, prospective_source,
            )
        return self._build_zone(family, number, parent_type, parent, stop_event, order_match, prospective_source)

    def _build_zone(
        self, family: str, number: int, parent_type: str, parent: object,
        stop_event: datetime, order_match: OrderMatch,
        prospective_source: tuple[int, datetime, Decimal],
    ) -> EZone:
        (
            order_number, order, order_confirmation, order_stop,
            stop_source, stop_source_time, crossed, order_causes,
            order_parent_stop_cause_time,
        ) = order_match
        assert crossed is not None
        decision_event = max(stop_event, crossed[2])
        decision_index = self._main_index(decision_event)
        decision_time = self.times[decision_index]
        source_index, source_time, price = prospective_source
        parent_stop_index = self._main_index(stop_event)
        order_first_index = int(getattr(order, "first_idx"))
        top_source = int(getattr(order, "box_top_source_idx"))
        bottom_source = int(getattr(order, "box_bottom_source_idx"))
        order_break_index = int(getattr(order, "break_idx"))
        return EZone(
            direction=self.direction,
            family=family,
            number=number,
            parent_type=parent_type,
            parent_source_index=int(getattr(parent, "source_index")),
            parent_source_time=getattr(parent, "source_time"),
            parent_price=as_decimal(getattr(parent, "price")),
            parent_stop_index=parent_stop_index,
            parent_stop_time=self.times[parent_stop_index],
            parent_stop_event_time=stop_event,
            order_direction=self.order_direction,
            order_reaction_number=order_number,
            order_mode=str(getattr(order, "mode")),
            order_causes=order_causes,
            order_parent_stop_cause_time=order_parent_stop_cause_time,
            order_first_index=order_first_index,
            order_first_time=self.times[order_first_index],
            order_break_index=order_break_index,
            order_break_time=self.times[order_break_index],
            order_confirmation_time=order_confirmation,
            order_box_top=as_decimal(getattr(order, "box_top")),
            order_box_top_source_index=top_source,
            order_box_top_source_time=self.times[top_source],
            order_box_bottom=as_decimal(getattr(order, "box_bottom")),
            order_box_bottom_source_index=bottom_source,
            order_box_bottom_source_time=self.times[bottom_source],
            order_stop_level=order_stop,
            order_stop_source_index=stop_source,
            order_stop_source_time=stop_source_time,
            source_index=source_index,
            source_time=source_time,
            price=price,
            decision_index=decision_index,
            decision_time=decision_time,
            decision_event_time=decision_event,
        )

    def set_consumed_s_evidence(
        self, evidence: Sequence[tuple[object, object]],
    ) -> None:
        """Register non-public S evidence that continues a stopped larger E."""
        self._consumed_s_evidence = [
            (
                s_zone,
                (int(getattr(owner, "source_index")), getattr(owner, "source_time")),
            )
            for s_zone, owner in evidence
        ]

    def _apply_consumed_s_evidence(self, zones: Sequence[EZone]) -> list[EZone]:
        result = list(zones)
        for s_zone, owner_id in self._consumed_s_evidence:
            owner = next(
                (
                    item for item in result
                    if (item.source_index, item.source_time) == owner_id
                ),
                None,
            )
            if owner is None:
                continue
            continuation = self.continuation_chain_from_s(owner, s_zone)
            result = self.replace_with_earlier_continuation(
                result, owner, continuation
            )
        return result

    def continuation_chain_from_s(
        self, owner: EZone, s_zone: object,
        independent_a_order_identities: frozenset[tuple[int, int]] = frozenset(),
    ) -> list[EZone]:
        """Build the E continuation opened by one S consumed by a stopped E.

        The S remains a calculation/evidence object, not a new public owner.
        Its first E inherits the stopped larger E's reconciled family and next
        number.  Recursive children are then rebuilt from the promoted E so
        Order discovery and stop chronology remain native E calculations.
        """
        family = owner.family
        if self.sequence_priority("s", s_zone.color) >= self.sequence_priority("e", family):
            return []
        source_identity = (s_zone.source_time, int(s_zone.source_index))
        if source_identity == (owner.source_time, int(owner.source_index)) or (
            source_identity in self._accepted_e_source_identities
        ):
            return []
        stopped = self._parent_stop("S", s_zone)
        if stopped is None:
            return []
        _, stop_event = stopped
        number = int(getattr(owner, "number")) + 1
        parent_type = "S"
        parent: object = s_zone
        chain: list[EZone] = []
        seen_sources: set[int] = set()
        owned_sources = {source_time for source_time, _index in self._accepted_e_source_identities}
        owned_sources.add(owner.source_time)
        while True:
            zone = self._zone(family, number, parent_type, parent, stop_event,
                              e_owned_source_times=owned_sources)
            if zone is None or zone.source_index in seen_sources:
                break
            # The stopped-A ledger can hold a physical Order before that
            # independent cause reaches this detector's filtered E ledger.
            # An invalid S cannot create its own cause, but it may continue a
            # larger E with an Order already created by a stopped A.
            if (
                self._invalid_s_without_order_cause(zone)
                and (zone.order_first_index, zone.order_break_index)
                not in independent_a_order_identities
            ):
                break
            parent_source_time = getattr(parent, "source_time")
            if self._has_sequence_reset_between(
                parent_source_time, zone.source_time
            ):
                break
            if parent_type == "S":
                zone = replace(zone, parent_is_consumed_s=True)
            chain.append(zone)
            seen_sources.add(zone.source_index)
            owned_sources.add(zone.source_time)
            next_stop = self._parent_stop("E", zone)
            if next_stop is None:
                break
            _, stop_event = next_stop
            parent_type, parent = "E", zone
            number += 1
        return chain

    def replace_with_earlier_continuation(
        self, base_zones: Sequence[EZone], owner: EZone, continuation: Sequence[EZone],
    ) -> list[EZone]:
        """Replace an owner's not-yet-decided descendant branch when an earlier one wins."""
        if not continuation:
            return list(base_zones)
        owner_id = (owner.source_index, owner.source_time)
        by_id = {(item.source_index, item.source_time): item for item in base_zones}

        def descends_from_owner(item: EZone) -> bool:
            current = item
            seen: set[tuple[int, datetime]] = set()
            while current.parent_type == "E":
                parent_id = (current.parent_source_index, current.parent_source_time)
                if parent_id == owner_id:
                    return True
                if parent_id in seen:
                    return False
                seen.add(parent_id)
                parent = by_id.get(parent_id)
                if parent is None:
                    return False
                current = parent
            return False

        direct_children = [
            item for item in base_zones
            if item.parent_type == "E"
            and (item.parent_source_index, item.parent_source_time) == owner_id
        ]
        first = continuation[0]
        if direct_children:
            winner = min(
                direct_children,
                key=lambda item: (item.decision_event_time, item.source_time),
            )
            if first.decision_event_time >= winner.decision_event_time:
                return list(base_zones)

        kept = [item for item in base_zones if not descends_from_owner(item)]
        merged = [*kept, *continuation]
        selected = self.resolve_same_source_conflicts(merged)
        self._accepted_e_source_identities = {
            (item.source_time, int(item.source_index)) for item in selected
        }
        return selected

    def resolve_same_source_conflicts(
        self, zones: Sequence[EZone],
    ) -> list[EZone]:
        """Keep exactly one accepted E behavior for each physical source candle.

        Candidate discovery may legitimately reach the same source through
        multiple S/E lineages.  Those alternatives are evidence only; once E
        reconciliation has assigned an accepted family/number, a lower-ranked
        alternative at that *same physical source* is not a second behavior.

        Dominance is the shared project rule: Red E outranks Blue E regardless
        of number, and within the same family the higher E number outranks the
        lower number.  Exact ties preserve the earlier accepted object so this
        resolver never rewrites provenance merely to deduplicate output.
        """
        winners: dict[tuple[int, datetime], EZone] = {}
        order: list[tuple[int, datetime]] = []

        def outranks(candidate: EZone, current: EZone) -> bool:
            candidate_priority = self.sequence_priority("e", candidate.family)
            current_priority = self.sequence_priority("e", current.family)
            if candidate_priority != current_priority:
                return candidate_priority > current_priority
            if candidate.family == current.family and candidate.number != current.number:
                return candidate.number > current.number
            return False

        for zone in zones:
            identity = (int(zone.source_index), zone.source_time)
            current = winners.get(identity)
            if current is None:
                winners[identity] = zone
                order.append(identity)
            elif outranks(zone, current):
                winners[identity] = zone

        result = [winners[identity] for identity in order]
        result.sort(
            key=lambda item: (
                item.source_time, item.source_index, item.decision_event_time,
            )
        )
        return result

    def restore_independent_s_roots(
        self, dominant_zones: Sequence[EZone],
    ) -> list[EZone]:
        """Restore calculation-valid E1 roots owned directly by accepted S.

        E dominance chooses which chain owns larger-module continuation, but
        formation of a new E behavior is independent: every accepted, stopped
        S may still form its own direct E1.  A reconciled dominant zone that
        came from that same S is therefore replaced by the original direct
        root (family/number from the S chain), while missing roots are added.
        Suppressed S evidence consumed by a larger E is not in ``self.s_zones``
        and cannot manufacture a competing E1 through this path.
        """
        # A physical source already owned by an accepted E cannot also keep
        # an S parent alive for downstream E-root restoration. Public lifecycle
        # finality already gives that candle to E; applying the same ownership
        # here prevents a provisional same-source S from manufacturing a later
        # E1 after reconciliation.
        dominant_sources = {
            (int(getattr(item, "source_index")), getattr(item, "source_time"))
            for item in dominant_zones
        }
        accepted_s = {
            (int(getattr(item, "source_index")), getattr(item, "source_time"))
            for item in self.s_zones
            if (int(getattr(item, "source_index")), getattr(item, "source_time"))
            not in dominant_sources
        }
        roots = [
            item for item in self._last_candidate_zones
            if item.parent_type == "S"
            and int(item.number) == 1
            and (item.parent_source_index, item.parent_source_time) in accepted_s
            and not self._invalid_s_without_order_cause(item)
        ]
        result = list(dominant_zones)
        dominant_times = {time for _, time in dominant_sources}
        by_parent = {}
        for position, item in enumerate(result):
            if item.parent_type == "S":
                by_parent.setdefault((item.parent_source_index, item.parent_source_time), []).append(position)
        pending_roots = [(root.source_time, root.source_index, ordinal, root)
                         for ordinal, root in enumerate(roots)]
        heapify(pending_roots)
        known_roots = set(roots)
        root_ordinal = len(roots)
        while pending_roots:
            _time, _index, _ordinal, root = heappop(pending_roots)
            parent_id = (root.parent_source_index, root.parent_source_time)
            # A root restored earlier in this pass can itself occupy the
            # physical source of another provisional S parent.
            if parent_id in dominant_sources:
                continue
            if self._order_created_only_by_disowned_s(
                (root.order_first_index, root.order_break_index),
                dominant_times, root.source_time,
            ):
                parent = next(item for item in self.s_zones
                              if (int(item.source_index), item.source_time) == parent_id)
                replacement = self._zone(
                    root.family, 1, "S", parent, root.parent_stop_event_time,
                    e_owned_source_times=dominant_times,
                )
                if replacement is not None and replacement not in known_roots:
                    known_roots.add(replacement)
                    heappush(pending_roots, (replacement.source_time, replacement.source_index,
                                             root_ordinal, replacement))
                    root_ordinal += 1
                continue
            # Preserve stable winner removal by object identity, even if
            # the same object is then reinserted at the end of the run.
            positions = by_parent.setdefault(parent_id, [])
            if positions:
                winner = min((result[i] for i in positions),
                             key=lambda item: (item.decision_event_time, item.source_time))
                for i in positions:
                    if result[i] is winner:
                        result[i] = None
                positions[:] = [i for i in positions if result[i] is not None]
            positions.append(len(result))
            result.append(root)
            dominant_sources.add((root.source_index, root.source_time))
            dominant_times.add(root.source_time)
        selected = self.resolve_same_source_conflicts([item for item in result if item is not None])
        self._accepted_e_source_identities = {
            (item.source_time, int(item.source_index)) for item in selected
        }
        return selected

    def _invalid_s_without_order_cause(self, zone: EZone) -> bool:
        """Reject an invalid S root unless its Order has another creation cause."""
        if zone.parent_type != "S" or (
            zone.parent_source_time, zone.parent_source_index
        ) not in self.invalid_s_root_identities:
            return False
        identity = (zone.order_first_index, zone.order_break_index)
        if identity in self.initial_order_audit:
            return False
        entry = self.order_audit.get(identity)
        if entry is None:
            return True
        if entry.get("order_b_causes"):
            return False
        invalid_s_times = {
            source_time for source_time, _ in self.invalid_s_root_identities
        }
        return not any(
            cause[0] == "parent-stop" and not (
                cause[1] == "S" and cause[4] in invalid_s_times
            )
            for cause in entry.get("causes", ())
        )

    def _discover_candidate_chains(self) -> list[EZone]:
        """Build provisional recursive E chains from every stopped S parent.

        Calculation-invalid S geometry remains provisional discovery evidence.
        Its explicit invalid identity cannot create or retain a parent-stop
        Order_A cause or open a competing cross-family root over an occupied
        native E continuation. Valid historical S provenance and shared
        Order_B reset-leg causes remain eligible in the physical Order ledger.
        """
        # Discover S-owned orders before walking recursive E chains.  A valid
        # order formed inside an E parent's lifetime must remain available even
        # when that S branch is reconciled later than the E branch.
        stopped_parents: list[tuple[object, datetime]] = []
        for s_zone in self.s_zones:
            stop = self._parent_stop("S", s_zone)
            if stop is not None:
                _, stop_event = stop
                self._register_order_audit("S", s_zone, stop_event)
                stopped_parents.append((s_zone, stop_event))

        chains: list[tuple[object, list[EZone]]] = []
        candidates: list[EZone] = []
        registered_e_parents = set()
        for s_zone, stop_event in stopped_parents:
            # Every fully formed S starts an independent provisional E chain.
            # Final lifecycle eligibility is resolved after all candidate
            # continuations are visible, so exact same-source cross-family
            # collisions can be judged without timestamp/fixture exceptions.
            family = str(getattr(s_zone, "color"))
            number = 1

            parent_type: str = "S"
            parent: object = s_zone
            chain_sources: set[int] = set()
            chain: list[EZone] = []
            owned_sources = {source_time for source_time, _index in self._accepted_e_source_identities}
            while True:
                # Discovery only adds to the audit ledger. A repeated E parent
                # in another provisional chain already registered the same
                # physical Order and creation cause at this exact stop.
                registration = None if parent_type == "S" else (
                    parent.source_time, parent.family, parent.number, stop_event,
                )
                zone = self._zone(
                    family, number, parent_type, parent, stop_event,
                    e_owned_source_times=owned_sources,
                    parent_order_registered=registration is None or registration in registered_e_parents,
                )
                if registration is not None:
                    registered_e_parents.add(registration)
                if zone is None:
                    break
                if zone.source_index in chain_sources:
                    break
                chain.append(zone)
                candidates.append(zone)
                chain_sources.add(zone.source_index)
                owned_sources.add(zone.source_time)
                parent_type, parent = "E", zone
                next_stop = self._parent_stop("E", zone)
                if next_stop is None:
                    break
                _, stop_event = next_stop
                number += 1
            if chain:
                chains.append((s_zone, chain))

        if not self.invalid_s_root_identities or not candidates:
            return candidates

        continuation_families: dict[tuple[datetime, int], set[str]] = {}
        for zone in candidates:
            if zone.parent_type != "E":
                continue
            identity = (zone.source_time, int(zone.source_index))
            continuation_families.setdefault(identity, set()).add(zone.family)

        blocked_roots: set[tuple[datetime, int]] = set()
        for s_zone, _ in chains:
            identity = (
                getattr(s_zone, "source_time"),
                int(getattr(s_zone, "source_index")),
            )
            if identity not in self.invalid_s_root_identities:
                continue
            s_family = str(getattr(s_zone, "color"))
            if any(
                family != s_family
                for family in continuation_families.get(identity, set())
            ):
                blocked_roots.add(identity)

        if not blocked_roots:
            return candidates

        return [
            zone
            for s_zone, chain in chains
            if (
                getattr(s_zone, "source_time"),
                int(getattr(s_zone, "source_index")),
            ) not in blocked_roots
            for zone in chain
        ]

    def _reconcile_candidate_chains(
        self, candidates: list[EZone]
    ) -> list[EZone]:
        """Resolve competing E chains into the accepted chronological lifecycle."""
        if self._live_continuation is not None:
            return self._live_continuation.reconcile(self, candidates)
        return self._compute_reconciliation(candidates)[0]

    def _compute_reconciliation(
        self, candidates: list[EZone], *, steps=None, checkpoint=None, previous=None, frontier=0,
    ) -> tuple[list[EZone], tuple[EZone, ...]]:
        # Resolve competing chains chronologically.  A stopped E is removed
        # from the active set immediately; it remains only as historical
        # output and cannot affect a later family or number.
        # Candidate discovery also publishes its input list for inspection.
        # Copy on the first generated continuation to preserve that input.
        by_source: dict[int, list[EZone]] = {}
        for zone in candidates:
            by_source.setdefault(zone.source_index, []).append(zone)
        # A later E continuation can supersede a provisional E that was
        # started directly from an S before the continuation was confirmed.
        # Keep the later, deeper (bullish) / higher (bearish) structure.  This
        # This prevents a provisional S-owned object from consuming the active
        # chain before the later confirmed continuation.
        pending = [(min(item.source_time for item in group),
                    min(item.decision_event_time for item in group), source)
                   for source, group in by_source.items() if source >= frontier]
        heapify(pending)
        scheduled = {source for _, _, source in pending}
        known = None
        regenerated: set[EZone] = set()
        self._reconciliation_reopened = False
        numbered = list(previous.native_numbered[:checkpoint.count]) if checkpoint is not None else []
        active = list(checkpoint.active) if checkpoint is not None else []
        accepted_sources = {(item.source_time, item.source_index) for item in numbered}
        accepted_source_times = {item.source_time for item in numbered}
        self._accepted_e_source_identities = accepted_sources
        sequence_start = checkpoint.sequence_start if checkpoint is not None else None

        candidates_by_source_time = {
            (item.source_index, item.source_time): item
            for item in candidates
        }
        s_by_source: dict[tuple[int, datetime], object] = {}
        for item in self.s_zones:
            s_by_source.setdefault((int(item.source_index), item.source_time), item)
        red_s_sources = [
            (item.source_time, (item.source_time, int(item.source_index)), item.decision_event_time)
            for item in self.s_zones if str(item.color) == "red"
        ]
        red_s_sources.sort(key=lambda item: item[0])
        # A source at or after the parent stop cannot qualify when every
        # S decision is at or after its own source.
        red_s_times = [source for source, _, _ in red_s_sources]
        chronologically_formed = all(source <= decision for source, _, decision in red_s_sources)

        def has_unconsumed_red_s(zone: EZone) -> bool:
            left = bisect_right(red_s_times, zone.parent_source_time)
            stop = zone.parent_stop_event_time
            right = bisect_left(red_s_times, stop, lo=left) if chronologically_formed else len(red_s_sources)
            return any(
                red_s_sources[position][2] < stop and red_s_sources[position][1] not in accepted_sources
                for position in range(left, right)
            )

        numbered_by_source: dict[tuple[int, datetime], EZone] = {}
        first_numbered_at_time: dict[datetime, EZone] = {}
        numbered_times: list[datetime] = []
        numbered_s_parent_times: set[datetime] = set()

        def index_numbered(item: EZone) -> None:
            # First accepted wins an equal source time, including when a
            # regenerated race adds an earlier source out of order.
            numbered_by_source.setdefault((item.source_index, item.source_time), item)
            if item.source_time not in first_numbered_at_time:
                first_numbered_at_time[item.source_time] = item
                if not numbered_times or numbered_times[-1] < item.source_time:
                    numbered_times.append(item.source_time)
                else:
                    insort(numbered_times, item.source_time)
            if item.parent_type == "S":
                numbered_s_parent_times.add(item.parent_source_time)

        for item in numbered:
            index_numbered(item)

        child_decision_by_parent: dict[tuple[int, datetime], datetime] = {}

        def index_child(zone: EZone) -> None:
            if zone.parent_type == "E":
                identity = (zone.parent_source_index, zone.parent_source_time)
                child_decision_by_parent[identity] = max(
                    child_decision_by_parent.get(identity, zone.decision_event_time),
                    zone.decision_event_time,
                )

        for zone in candidates:
            index_child(zone)

        def enqueue(zone: EZone | None, current_source: int) -> None:
            nonlocal candidates, known
            if zone is None:
                return
            if known is None:
                known = set(candidates)
            if zone in known:
                return
            if not regenerated:
                candidates = candidates.copy()
            known.add(zone)
            regenerated.add(zone)
            candidates.append(zone)
            candidates_by_source_time[(zone.source_index, zone.source_time)] = zone
            index_child(zone)
            by_source.setdefault(zone.source_index, []).append(zone)
            if zone.source_index != current_source and zone.source_index not in scheduled:
                heappush(pending, (zone.source_time, zone.decision_event_time, zone.source_index))
                scheduled.add(zone.source_index)

        def valid_order(zone: EZone) -> bool:
            identity = (zone.order_first_index, zone.order_break_index)
            if self._order_created_only_by_disowned_s(identity, accepted_source_times, zone.source_time):
                return False
            return (
                not self._blocked_by_gate_owned_order(zone)
                and not self._invalid_s_without_order_cause(zone)
            )

        def parent_active(zone: EZone, seen: set[tuple[int, datetime]] | None = None) -> bool:
            if zone.parent_type == "S":
                parent_s = s_by_source.get((zone.parent_source_index, zone.parent_source_time))
                if parent_s is None or (
                    parent_s.source_time, int(parent_s.source_index)
                ) in accepted_sources:
                    return False
                if sequence_start is not None and (
                    parent_s.source_time <= sequence_start
                    or parent_s.a_source_time < sequence_start
                ):
                    return False
                position = bisect_left(numbered_times, zone.source_time)
                if position == 0:
                    return True
                prior_time = numbered_times[position - 1]
                if sequence_start is not None and prior_time <= sequence_start:
                    return True
                prior = first_numbered_at_time[prior_time]
                rebuilt_after_e = (
                    getattr(parent_s, "source_time")
                    > getattr(prior, "source_time")
                    and getattr(parent_s, "a_source_time")
                    >= getattr(prior, "source_time")
                )
                # A still-unconsumed Red S is not invalidated by a nested
                # Blue E. Its later strict stop owns the Red transition.
                dominant_s = (
                    str(getattr(parent_s, "color")) == "red"
                    and prior.family == "blue"
                    and parent_s.source_time < prior.source_time
                    and zone.parent_source_time not in numbered_s_parent_times
                )
                return rebuilt_after_e or dominant_s
            if zone.parent_source_time == sequence_start:
                # The StopAll source is a valid order gate, but never an
                # active E whose family/number could leak across the reset.
                return True
            if any(
                item.source_index == zone.parent_source_index
                and item.source_time == zone.parent_source_time
                for item in active
            ):
                return True
            identity = (zone.parent_source_index, zone.parent_source_time)
            if seen is None:
                seen = set()
            if identity in seen:
                return False
            seen.add(identity)
            skipped_parent = candidates_by_source_time.get(identity)
            return (
                skipped_parent is not None
                and not valid_order(skipped_parent)
                and not self._invalid_s_without_order_cause(skipped_parent)
                and parent_active(skipped_parent, seen)
            )

        def stopped_by(zone: EZone, prior: EZone) -> bool:
            if zone.decision_event_time <= prior.decision_event_time:
                return False
            if self.direction == "bullish":
                return zone.price < prior.price
            return zone.price > prior.price

        while pending:
            _source_time, _decision_time, current_source = heappop(pending)
            scheduled.remove(current_source)
            if steps is not None:
                steps.append(_EReconciliationStep(current_source, len(numbered), tuple(active), sequence_start))
            group = by_source[current_source]
            # Another source can disown an Order after its E parent was
            # accepted. Reopen that parent's complete native race here.
            for item in group:
                if (self._order_created_only_by_disowned_s(
                            (item.order_first_index, item.order_break_index),
                            accepted_source_times, item.source_time)
                        and parent_active(item)):
                    parents = s_by_source if item.parent_type == "S" else numbered_by_source
                    parent = parents.get((item.parent_source_index, item.parent_source_time))
                    if parent is None:
                        continue
                    if checkpoint is not None:
                        raise _ReopenedERace
                    family = item.family if item.parent_type == "S" else parent.family
                    number = item.number if item.parent_type == "S" else parent.number + 1
                    self._reconciliation_reopened = True
                    enqueue(self._zone(family, number, item.parent_type, parent,
                                       item.parent_stop_event_time,
                                       e_owned_source_times=accepted_source_times), current_source)
            eligible = [
                item for item in group
                if valid_order(item) and parent_active(item)
            ]
            if not eligible:
                continue
            # A lower-priority S cannot steal an active E continuation.
            # Red S may supersede Blue E, but no S supersedes Red E.
            # Color follows the accepted stopped parent's reconciled family.
            eligible = [
                item
                for item in eligible
                if not (
                    item.parent_type == "S"
                    and any(
                        stopped_by(item, owner)
                        and (owner.family == "red" or item.family == "blue")
                        and (child_decision := child_decision_by_parent.get(
                            (owner.source_index, owner.source_time)
                        )) is not None
                        and child_decision >= item.decision_event_time
                        for owner in active
                    )
                )
            ]
            if not eligible:
                continue
            current_owners = [
                item for item in eligible
                if not (
                    item.parent_type == "E"
                    and item.family == "blue"
                    and has_unconsumed_red_s(item)
                )
            ]
            if current_owners:
                eligible = current_owners
            def ownership_priority(item: EZone) -> int:
                parent = next((prior for prior in active
                    if item.parent_type == "E"
                    and prior.source_time == item.parent_source_time), None)
                parent_family = parent.family if parent else item.family
                return self.sequence_priority(item.parent_type, parent_family)

            # One physical E source may be reachable through competing
            # Red/Blue S/E lineages.  Family priority is authoritative at the
            # physical source: Red outranks Blue even when the Blue candidate
            # happens to reach its decision a few lower-timeframe ticks
            # earlier.  Chronology remains the tie-breaker *within* the same
            # behavioral priority.  Applying this before chain reconciliation
            # prevents the dominant Red candidate from being discarded before
            # the final same-source resolver can see it.
            zone = min(
                eligible,
                key=lambda item: (
                    -ownership_priority(item),
                    item.decision_event_time,
                    item.parent_stop_event_time,
                ),
            )
            stopped_by_family: dict[str, list[EZone]] = {"red": [], "blue": []}
            for prior in active:
                if stopped_by(zone, prior):
                    stopped_by_family[prior.family].append(prior)

            parent_identity = (zone.parent_source_index, zone.parent_source_time)
            parent_is_active = (
                zone.parent_type == "S"
                or zone.parent_source_time == sequence_start
            ) or any(
                (item.source_index, item.source_time) == parent_identity
                for item in active
            )
            if not parent_is_active:
                # Without independent secondary Order creation causes, a child
                # cannot detach from an inactive parent lineage.
                continue

            owner = next((item for item in active
                          if zone.parent_type == "E"
                          and item.source_time == zone.parent_source_time), None)
            # Color follows the accepted stopped parent, not merely the most
            # recent S. A still-unbroken Red S does not recolor a nested E.
            parent_family = owner.family if owner is not None else zone.family

            if parent_family == "red":
                family = "red"
                number = (
                    max(item.number for item in stopped_by_family["red"]) + 1
                    if stopped_by_family["red"]
                    else 1
                )
            elif stopped_by_family["red"]:
                family = "red"
                number = max(item.number for item in stopped_by_family["red"]) + 1
            elif parent_family == "blue":
                family = "blue"
                number = (
                    max(item.number for item in stopped_by_family["blue"]) + 1
                    if stopped_by_family["blue"]
                    else 1
                )
            elif stopped_by_family["blue"]:
                family = "blue"
                number = max(item.number for item in stopped_by_family["blue"]) + 1
            else:
                family = zone.family
                number = 1
            stopped_ids = {
                (item.source_index, item.source_time)
                for values in stopped_by_family.values() for item in values
            }
            active = [
                item for item in active
                if (item.source_index, item.source_time) not in stopped_ids
            ]
            numbered_zone = replace(zone, family=family, number=number)
            numbered.append(numbered_zone)
            index_numbered(numbered_zone)
            accepted_sources.add((numbered_zone.source_time, numbered_zone.source_index))
            accepted_source_times.add(numbered_zone.source_time)
            if zone.source_time in self.sequence_resets:
                active.clear()
                sequence_start = zone.source_time
            else:
                active.append(numbered_zone)
            # Original native children already participate in pending. Only
            # a regenerated parent needs a fresh descendant chain, including
            # when that parent's source is a hard-reset boundary.
            next_stop = self._parent_stop("E", numbered_zone) if regenerated and zone in regenerated else None
            if next_stop is not None:
                self._reconciliation_reopened = True
                child = self._zone(numbered_zone.family, numbered_zone.number + 1,
                                   "E", numbered_zone, next_stop[1],
                                   e_owned_source_times=accepted_source_times)
                if child is not None and child.source_index > current_source:
                    enqueue(child, current_source)
        def collect_lineage(zone: EZone, seen: set[tuple[int, datetime]]) -> None:
            identity = (zone.source_index, zone.source_time)
            if identity in seen:
                return
            seen.add(identity)
            self.visual_lifecycle_starts.add(zone.parent_stop_event_time)
            if zone.parent_type == "S":
                return
            parent = candidates_by_source_time.get(
                (zone.parent_source_index, zone.parent_source_time)
            )
            if parent is not None:
                collect_lineage(parent, seen)

        lineage_seen: set[tuple[int, datetime]] = set()
        for zone in numbered:
            collect_lineage(zone, lineage_seen)

        if steps is not None:
            steps.append(_EReconciliationStep(len(self.candles), len(numbered), tuple(active), sequence_start))
        native = tuple(numbered)
        numbered = [replace(item, parent_type="StopAll")
                    if item.parent_type == "E"
                    and item.parent_source_time in self.sequence_resets
                    else item for item in numbered]
        self._accepted_e_source_identities = accepted_sources
        self._last_candidate_zones = list(candidates)
        return numbered, native


    def detect(self) -> list[EZone]:
        """Discover, reconcile and audit recursive E lifecycles."""
        if hasattr(self, "_native_geometry_finder") and not self._consumed_s_evidence:
            return self._live_continuation.detect(self)
        return self._detect()

    def _detect(self) -> list[EZone]:
        self._accepted_e_source_identities.clear()
        self._clear_order_audit()
        self.register_order_b_reset_legs(self.order_b_legs)
        self.visual_lifecycle_starts.clear()
        candidates = self._discover_candidate_chains()
        self._last_candidate_zones = list(candidates)
        numbered = self._reconcile_candidate_chains(candidates)
        numbered = self._apply_consumed_s_evidence(numbered)
        numbered = self.resolve_same_source_conflicts(numbered)
        return self._rebuild_accepted_order_audit(numbered)


def detect_e_zones(
    direction: str,
    trend_reactions: Sequence[object],
    opposite_reactions: Sequence[object],
    s_zones: Sequence[object],
    opposite_resets: Sequence[object],
    chronology: object,
    start_index: int = 0,
    end_index: int | None = None,
    direct_geometry_finder: Callable[[str, int, int, datetime], object | None] | None = None,
    blocked_order_first_times: set[datetime] | None = None,
    initial_order_audit: dict[tuple[int, int], dict[str, object]] | None = None,
    sequence_priority: Callable[[str, str], int] | None = None,
    invalid_s_root_identities: set[tuple[datetime, int]] | None = None,
) -> list[EZone]:
    return EZoneDetector(
        direction,
        trend_reactions,
        opposite_reactions,
        s_zones,
        opposite_resets,
        chronology,
        start_index,
        end_index,
        direct_geometry_finder,
        blocked_order_first_times=blocked_order_first_times,
        initial_order_audit=initial_order_audit,
        sequence_priority=sequence_priority,
        invalid_s_root_identities=invalid_s_root_identities,
    ).detect()
