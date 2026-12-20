"""Cross-stage behavior lifecycle, visibility, priority, and StopAll ownership.

Owns the single shared behavior-priority table, accepted-vs-blocked Order
precedence, A/S/E/StopAll public ownership boundaries, Internal-Reaction output
filters, and StopAll detection/reconciliation. It does not reconstruct detector
geometry.
"""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from decimal import Decimal
from heapq import heapify, heappop, heappush
from typing import Sequence

from core_utils import as_decimal, order_identity
from order_audit_engine import (
    accepted_audit_entry, prepare_order_audit,
)
from direction_policy import policy_for


STOP_ALL_VERSION = "1.18.6"
STOP_ALL_IMPLEMENTATION_VERSION = "1.22.7"
STOP_ALL_LAST_MODIFIED = "2026-12-20T17:54:33+03:30"


SEQUENCE_PRIORITY = {
    ("s", "blue"): 1,
    ("e", "blue"): 2,
    ("s", "red"): 3,
    ("e", "red"): 4,
}


def sequence_priority(kind: str, family: str) -> int:
    """Return the single authoritative cross-stage behavior priority."""
    return SEQUENCE_PRIORITY[(str(kind).lower(), str(family).lower())]


@dataclass(frozen=True, slots=True)
class StopAll:
    direction: str
    number: int
    source_index: int
    source_time: datetime
    price: Decimal
    decision_index: int
    decision_time: datetime
    decision_event_time: datetime
    gate_type: str
    gate_event_time: datetime
    stopped_behavior_type: str
    stopped_behavior_key: str
    stopped_behavior_count: int
    underlying_e_family: str | None
    underlying_e_number: int | None
    order_direction: str | None
    order_reaction_number: int | None
    order_mode: str | None
    order_causes: tuple[str, ...]
    order_parent_stop_cause_time: datetime | None
    order_first_index: int | None
    order_first_time: datetime | None
    order_break_index: int | None
    order_break_time: datetime | None
    order_confirmation_time: datetime | None
    order_box_top: Decimal | None
    order_box_top_source_index: int | None
    order_box_top_source_time: datetime | None
    order_box_bottom: Decimal | None
    order_box_bottom_source_index: int | None
    order_box_bottom_source_time: datetime | None
    order_stop_level: Decimal | None
    order_stop_source_index: int | None
    order_stop_source_time: datetime | None
    stop_index: int | None
    stop_time: datetime | None
    stop_event_time: datetime | None
    # Immutable presentation provenance for the exact constructor donor. It is
    # intentionally separate from stopped_behavior_* (the lifecycle gate).
    # These fields never affect StopAll formation, priority, visibility, or
    # Order selection.
    donor_type: str | None = field(default=None, kw_only=True)
    donor_source_index: int | None = field(default=None, kw_only=True)
    donor_source_time: datetime | None = field(default=None, kw_only=True)
    donor_color: str | None = field(default=None, kw_only=True)
    donor_number: int | None = field(default=None, kw_only=True)
    donor_price: Decimal | None = field(default=None, kw_only=True)
    donor_stop_time: datetime | None = field(default=None, kw_only=True)
    donor_stop_event_time: datetime | None = field(default=None, kw_only=True)
    continuation_parents: tuple[tuple[int, datetime, datetime], ...] = field(default=(), kw_only=True)


@dataclass(frozen=True, slots=True)
class _DominantBehavior:
    """The only active exact S/E owner and its StopAll occurrence count."""

    kind: str
    family: str
    number: int | None
    count: int
    latest: object

    @property
    def priority(self) -> int:
        return sequence_priority(self.kind, self.family)

    @property
    def armed(self) -> bool:
        return self.count >= 2

    @property
    def key(self) -> str:
        return (
            f"E{self.number} {self.family}"
            if self.kind == "E" else f"S {self.family}"
        )


def advance_dominant_behavior(
    owner: _DominantBehavior | None, kind: str, family: str,
    number: int | None, item: object,
) -> _DominantBehavior:
    """Accept one finalized S/E occurrence using the shared exact-owner rule."""
    incoming = _DominantBehavior(kind, family, number, 1, item)
    if owner is None:
        return incoming
    if (owner.kind, owner.family, owner.number) == (kind, family, number):
        return replace(owner, count=owner.count + 1, latest=item)
    if incoming.priority > owner.priority or (
        incoming.priority == owner.priority
        and kind == owner.kind == "E"
        and StopAllDetector._dominates_e(
            (family, int(number)), (owner.family, int(owner.number))
        )
    ):
        return incoming
    return owner


@dataclass(frozen=True, slots=True)
class _StopAllCheckpoint:
    owner: _DominantBehavior | None = None
    pending_stop: tuple[_DominantBehavior, datetime] | None = None
    active: tuple[StopAll, ...] = ()
    output_count: int = 0


class StopAllDetector:
    def __init__(
        self,
        direction: str,
        s_zones: Sequence[object],
        e_zones: Sequence[object],
        chronology: object,
    ) -> None:
        if direction not in {"bullish", "bearish"}:
            raise ValueError("Direction must be 'bullish' or 'bearish'.")
        self.direction = direction
        self.s_zones = list(s_zones)
        self.e_zones = list(e_zones)
        self.chronology = chronology
        self.candles = chronology.candles
        self.lower = chronology.seconds
        self.lower_times = chronology.second_times
        self.lower_index = chronology.lower_index
        self.times = chronology.times

    def _strict_stop(
        self, start: datetime, level: Decimal
    ) -> tuple[int, datetime, datetime] | None:
        left = bisect_left(self.lower_times, start)
        right = len(self.lower)
        position = (
            self.lower_index.first_less(left, right, level)
            if self.direction == "bullish"
            else self.lower_index.first_greater(left, right, level)
        )
        if position is None:
            return None
        event = self.lower_times[position]
        index = self.chronology.main_index(event, clamp=True)
        return index, self.times[index], event

    @staticmethod
    def _dominates_e(new: tuple[str, int], old: tuple[str, int]) -> bool:
        new_family, new_number = new
        old_family, old_number = old
        if new_family == old_family:
            return new_number > old_number
        # Red is always the dominant E family. A higher-numbered Blue E must
        # not separate or replace an active Red group.
        return new_family == "red" and old_family == "blue"

    def _stopall_from_e(
        self,
        item: object,
        number: int,
        gate_type: str,
        gate_event: datetime,
        behavior_type: str,
        behavior_key: str,
        behavior_count: int,
    ) -> StopAll:
        return StopAll(
            direction=self.direction,
            number=number,
            source_index=int(item.source_index),
            source_time=item.source_time,
            price=as_decimal(item.price),
            decision_index=int(item.decision_index),
            decision_time=item.decision_time,
            decision_event_time=item.decision_event_time,
            gate_type=gate_type,
            gate_event_time=gate_event,
            stopped_behavior_type=behavior_type,
            stopped_behavior_key=behavior_key,
            stopped_behavior_count=behavior_count,
            underlying_e_family=str(item.family),
            underlying_e_number=int(item.number),
            order_direction=str(item.order_direction),
            order_reaction_number=int(item.order_reaction_number),
            order_mode=str(item.order_mode),
            order_causes=tuple(getattr(item, "order_causes", ())),
            order_parent_stop_cause_time=getattr(
                item, "order_parent_stop_cause_time", None
            ),
            order_first_index=int(item.order_first_index),
            order_first_time=item.order_first_time,
            order_break_index=int(item.order_break_index),
            order_break_time=item.order_break_time,
            order_confirmation_time=item.order_confirmation_time,
            order_box_top=as_decimal(item.order_box_top),
            order_box_top_source_index=int(item.order_box_top_source_index),
            order_box_top_source_time=item.order_box_top_source_time,
            order_box_bottom=as_decimal(item.order_box_bottom),
            order_box_bottom_source_index=int(item.order_box_bottom_source_index),
            order_box_bottom_source_time=item.order_box_bottom_source_time,
            order_stop_level=as_decimal(item.order_stop_level),
            order_stop_source_index=int(item.order_stop_source_index),
            order_stop_source_time=item.order_stop_source_time,
            stop_index=None,
            stop_time=None,
            stop_event_time=None,
            donor_type="E",
            donor_source_index=int(item.source_index),
            donor_source_time=item.source_time,
            donor_color=str(item.family),
            donor_number=int(item.number),
            donor_price=as_decimal(item.price),
        )

    @staticmethod
    def _optional_int(value: object | None) -> int | None:
        return None if value is None else int(value)

    @staticmethod
    def _optional_decimal(value: object | None) -> Decimal | None:
        return None if value is None else as_decimal(value)

    def _stopall_from_s(
        self,
        item: object,
        behavior_type: str,
        behavior_key: str,
        behavior_count: int,
        underlying_e_key: tuple[str, int] | None,
        gate_event: datetime,
    ) -> StopAll:
        """Materialize StopAll from an accepted S Red and eligible Blue owner."""
        return StopAll(
            direction=self.direction,
            number=1,
            source_index=int(item.source_index),
            source_time=item.source_time,
            price=as_decimal(item.price),
            decision_index=int(item.decision_index),
            decision_time=item.decision_time,
            decision_event_time=item.decision_event_time,
            gate_type="opposite-s-group-stop",
            gate_event_time=gate_event,
            stopped_behavior_type=behavior_type,
            stopped_behavior_key=behavior_key,
            stopped_behavior_count=behavior_count,
            underlying_e_family=(
                underlying_e_key[0] if underlying_e_key is not None else None
            ),
            underlying_e_number=(
                underlying_e_key[1] if underlying_e_key is not None else None
            ),
            order_direction=getattr(item, "order_direction", None),
            order_reaction_number=self._optional_int(
                getattr(item, "order_reaction_number", None)
            ),
            order_mode=getattr(item, "order_mode", None),
            order_causes=(),
            order_parent_stop_cause_time=getattr(
                item, "a_stop_event_time", None
            ),
            order_first_index=self._optional_int(
                getattr(item, "order_first_index", None)
            ),
            order_first_time=getattr(item, "order_first_time", None),
            order_break_index=self._optional_int(
                getattr(item, "order_break_index", None)
            ),
            order_break_time=getattr(item, "order_break_time", None),
            order_confirmation_time=getattr(
                item, "order_confirmation_time", None
            ),
            order_box_top=self._optional_decimal(
                getattr(item, "order_box_top", None)
            ),
            order_box_top_source_index=self._optional_int(
                getattr(item, "order_box_top_source_index", None)
            ),
            order_box_top_source_time=getattr(
                item, "order_box_top_source_time", None
            ),
            order_box_bottom=self._optional_decimal(
                getattr(item, "order_box_bottom", None)
            ),
            order_box_bottom_source_index=self._optional_int(
                getattr(item, "order_box_bottom_source_index", None)
            ),
            order_box_bottom_source_time=getattr(
                item, "order_box_bottom_source_time", None
            ),
            order_stop_level=self._optional_decimal(
                getattr(item, "order_stop_level", None)
            ),
            order_stop_source_index=self._optional_int(
                getattr(item, "order_stop_source_index", None)
            ),
            order_stop_source_time=getattr(
                item, "order_stop_source_time", None
            ),
            stop_index=None,
            stop_time=None,
            stop_event_time=None,
            donor_type="S",
            donor_source_index=int(item.source_index),
            donor_source_time=item.source_time,
            donor_color=str(item.color),
            donor_number=None,
            donor_price=as_decimal(item.price),
        )

    def _events(self) -> list[tuple[str, object]]:
        return sorted(
            [("S", item) for item in self.s_zones] + [("E", item) for item in self.e_zones],
            key=lambda event: (event[1].source_time, event[0], event[1].source_index),
        )

    def detect(self) -> list[StopAll]:
        output: list[StopAll] = []
        self._detect_events(self._events(), _StopAllCheckpoint(), output)
        return [self._resolve_stop(item) for item in output]

    def _detect_events(self, events, checkpoint, output, checkpoints=None) -> None:
        owner = checkpoint.owner
        # A completed stop is frozen historical evidence awaiting an existing
        # S-Red Mode-B or E donor. It cannot arm a displaced behavior again.
        pending_stop = checkpoint.pending_stop
        active = checkpoint.active

        def armed_stop_before(
            boundary: datetime, donor_e: object | None = None,
        ) -> datetime | None:
            if owner is None or not owner.armed:
                return None
            stop = self._strict_stop(
                owner.latest.decision_event_time, as_decimal(owner.latest.price)
            )
            if stop is None:
                return None
            if stop[2] < boundary:
                return stop[2]
            if donor_e is None or stop[2] > donor_e.decision_event_time:
                return None
            # An independently accepted E can donate its physical source when
            # its extreme strictly stops the armed owner *inside that source
            # candle*.  Its earlier source timestamp is only a bucket label;
            # the authoritative lower-timeframe stop must be inside the bucket
            # and no later than E's decision event.  This is independent of
            # the E parent: its parent may predate the dominant owner.
            source_index = int(donor_e.source_index)
            if (
                self.chronology.main_index(stop[2], clamp=True) == source_index
                and donor_e.source_time <= stop[2]
                and stop[2] < donor_e.source_time + self.chronology.timeframe
                and (
                    as_decimal(donor_e.price) < as_decimal(owner.latest.price)
                    if self.direction == "bullish"
                    else as_decimal(donor_e.price) > as_decimal(owner.latest.price)
                )
            ):
                return stop[2]
            # E source geometry is retrospective and may use the main candle
            # containing its own parent's strict stop. Match that physical
            # parent exactly before allowing a stop at/after E source time.
            parent_index = getattr(donor_e, "parent_source_index", None)
            parent_price = getattr(donor_e, "parent_price", None)
            if (
                str(getattr(donor_e, "parent_type", "")).upper() == owner.kind
                and parent_index is not None
                and int(parent_index) == int(owner.latest.source_index)
                and getattr(donor_e, "parent_source_time", None)
                == owner.latest.source_time
                and parent_price is not None
                and as_decimal(parent_price) == as_decimal(owner.latest.price)
                and getattr(donor_e, "parent_stop_event_time", None) == stop[2]
            ):
                return stop[2]
            return None

        def accept(kind: str, family: str, number: int | None, item: object) -> None:
            nonlocal owner
            owner = advance_dominant_behavior(owner, kind, family, number, item)

        def process_s_event(s_item: object) -> None:
            nonlocal owner, pending_stop, active
            color = str(s_item.color).lower()
            # An armed exact Blue owner reverses directly on the first
            # accepted S Red. Neither a prior price stop nor Order Mode B
            # is required; S decision chronology, not retrospective source,
            # determines whether the second Blue had already confirmed.
            if (
                color == "red"
                and owner is not None
                and owner.family == "blue"
                and owner.armed
                and owner.latest.decision_event_time < s_item.decision_event_time
            ):
                zone = self._stopall_from_s(
                    s_item, owner.kind, owner.key, owner.count,
                    (owner.family, int(owner.number))
                    if owner.kind == "E" else None,
                    s_item.decision_event_time,
                )
                output.append(zone)
                active = (zone,)
                owner = None
                pending_stop = None
                return

            gate_event = armed_stop_before(s_item.source_time)
            completed = pending_stop or (
                (owner, gate_event) if owner is not None and gate_event is not None
                else None
            )
            if (
                color == "red" and completed is not None
                and completed[0].family == "blue"
                and str(getattr(s_item, "order_mode", "")).upper() == "B"
            ):
                stopped_owner, stopped_at = completed
                zone = self._stopall_from_s(
                    s_item, stopped_owner.kind, stopped_owner.key,
                    stopped_owner.count,
                    (stopped_owner.family, int(stopped_owner.number))
                    if stopped_owner.kind == "E" else None,
                    stopped_at,
                )
                output.append(zone)
                active = (zone,)
                owner = None
                pending_stop = None
                return
            if pending_stop is None and completed is not None:
                pending_stop = completed
            accept("S", color, None, s_item)

        def process_e_event(e_item: object) -> None:
            nonlocal owner, pending_stop, active
            e_decision = e_item.decision_event_time
            stopped_active = []
            for item in active:
                stop = self._strict_stop(item.decision_event_time, item.price)
                if stop is not None and stop[2] <= e_decision:
                    stopped_active.append((item, stop))
            if stopped_active:
                highest = max(item.number for item, _ in stopped_active)
                gate_event = min(stop[2] for _, stop in stopped_active)
                zone = self._stopall_from_e(
                    e_item, highest + 1, "stopall-stop", gate_event,
                    "StopAll", f"StopAll{highest}", len(stopped_active),
                )
                zone = replace(zone, continuation_parents=tuple(
                    (int(item.source_index), item.source_time, stop[2])
                    for item, stop in stopped_active
                ))
                stopped_ids = {id(item) for item, _ in stopped_active}
                active = tuple(item for item in active if id(item) not in stopped_ids)
                output.append(zone)
                active += (zone,)
                owner = None
                pending_stop = None
                return

            gate_event = armed_stop_before(e_item.source_time, e_item)
            completed = pending_stop or (
                (owner, gate_event) if owner is not None and gate_event is not None
                else None
            )
            if completed is not None:
                stopped_owner, stopped_at = completed
                zone = self._stopall_from_e(
                    e_item, 1, "sequence-group-stop", stopped_at,
                    stopped_owner.kind, stopped_owner.key, stopped_owner.count,
                )
                output.append(zone)
                active += (zone,)
                owner = None
                pending_stop = None
                return

            accept("E", str(e_item.family).lower(), int(e_item.number), e_item)

        for kind, item in events:
            if kind == "S":
                process_s_event(item)
            else:
                process_e_event(item)
            if checkpoints is not None:
                checkpoints.append(_StopAllCheckpoint(owner, pending_stop, active, len(output)))

    def _resolve_stop(self, item: StopAll, *, after: datetime | None = None) -> StopAll:
        start = item.decision_event_time
        stop = self._strict_stop(max(start, after) if after is not None else start, item.price)
        return replace(
            item, stop_index=stop[0] if stop else None, stop_time=stop[1] if stop else None,
            stop_event_time=stop[2] if stop else None,
        )


class LiveStopAllContinuation:
    """Continue accepted S/E ownership and keep StopAlls awaiting a strict stop."""

    def __init__(self, direction, s_zones, e_zones, chronology):
        self._direction = direction
        self._checkpoints = [_StopAllCheckpoint()]
        self._event_keys = []
        self._output = []
        self._result = []
        self._covered_until = None
        self.update(s_zones, e_zones, chronology, first_dirty_main=0)

    @property
    def result(self) -> list[StopAll]:
        return self._result.copy()

    def update(self, s_zones, e_zones, chronology, *, first_dirty_main: int) -> list[StopAll]:
        if not 0 <= first_dirty_main <= len(chronology.times):
            raise ValueError("The changed market index is outside the StopAll chronology.")
        dirty = chronology.times[first_dirty_main] if first_dirty_main < len(chronology.times) else None
        # Only the prior observed RAW prefix can be known to contain no stop.
        if self._covered_until is not None and (dirty is None or self._covered_until < dirty):
            dirty = self._covered_until
        detector = StopAllDetector(self._direction, s_zones, e_zones, chronology)
        events = detector._events()
        # Native immutable S/E records include exact Decimal representations.
        event_keys = [(kind, repr(item)) for kind, item in events]
        unchanged = 0
        for (_, item), old_key, new_key in zip(events, self._event_keys, event_keys):
            if old_key != new_key or (
                dirty is not None and max(item.source_time, item.decision_event_time) >= dirty
            ):
                break
            unchanged += 1
        checkpoint = self._checkpoints[unchanged]
        checkpoints = self._checkpoints[:unchanged + 1]
        output = self._output[:checkpoint.output_count]
        detector._detect_events(events[unchanged:], checkpoint, output, checkpoints)
        result = []
        for i, item in enumerate(output):
            if i < checkpoint.output_count:
                old = self._result[i]
                if old.stop_event_time is not None and (dirty is None or old.stop_event_time < dirty):
                    result.append(old)
                    continue
                result.append(detector._resolve_stop(item, after=dirty))
            else:
                result.append(detector._resolve_stop(item))
        self._checkpoints = checkpoints
        self._event_keys = event_keys
        self._output = output
        self._result = result
        self._covered_until = (
            chronology.second_times[-1] + timedelta(microseconds=1)
            if chronology.second_times else None
        )
        return self.result


def detect_stopalls(
    direction: str,
    s_zones: Sequence[object],
    e_zones: Sequence[object],
    chronology: object,
) -> list[StopAll]:
    return StopAllDetector(direction, s_zones, e_zones, chronology).detect()


def reconcile_primary_stopall_continuations(stopalls, points, *, primary_stops=()):
    """Keep independent StopAll gates after the directional primary takes ownership."""
    primary_decisions = {}
    for point in points:
        identity = int(point.source_index), point.source_time
        decision = point.decision_event_time
        primary_decisions[identity] = min(primary_decisions.get(identity, decision), decision)
    if not primary_decisions and not primary_stops:
        return list(stopalls)

    accepted = []
    by_source = {}
    for zone in stopalls:
        parents = getattr(zone, "continuation_parents", ())
        if parents:
            surviving = []
            for index, source, stop_event in parents:
                identity = index, source
                decision = primary_decisions.get(identity)
                # The exact stop in the prospective donor candle opens the
                # primary continuation. A separate StopAll gate can survive.
                if (int(zone.source_index), stop_event) in primary_stops:
                    continue
                if identity in by_source and (decision is None or stop_event <= decision):
                    surviving.append((by_source[identity], stop_event))
            if not surviving:
                continue
            highest = max(parent.number for parent, _ in surviving)
            gate_event = min(stop for _, stop in surviving)
            if (zone.number, zone.gate_event_time, zone.stopped_behavior_count) != (
                highest + 1, gate_event, len(surviving),
            ):
                zone = replace(
                    zone, number=highest + 1, stopped_behavior_key=f"StopAll{highest}",
                    gate_event_time=gate_event, stopped_behavior_count=len(surviving),
                )
        accepted.append(zone)
        by_source[int(zone.source_index), zone.source_time] = zone
    return accepted

# ---------------------------------------------------------------------------
# Cross-stage lifecycle ownership
# ---------------------------------------------------------------------------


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
    candle_times=None,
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
        if candle_times is None:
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

def strictly_beyond_boundary(
    price: Decimal, boundary: Decimal, direction: str,
) -> bool:
    return policy_for(direction).strict_cross(price, boundary)

def _module_dominance_key(item: object) -> tuple:
    return (
        module_priority(item),
        int(getattr(item, "number", 0)),
        getattr(item, "source_time"),
        int(getattr(item, "source_index", -1)),
    )


def dominant_module(modules: Sequence[object]) -> object:
    return max(modules, key=_module_dominance_key)


def split_a_zones_by_dominant_stops(
    a_zones, s_zones, e_zones, stopalls, candles, direction,
    stop_event_finder=None, trend_reactions=None, confirmation_finder=None,
    a_stop_event_finder=None, stage_invalid_a_identities=None, *, candle_times=None, main_range_index=None,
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
    if candle_times is None:
        candle_times = [getattr(item, "timestamp") for item in candles]
    bullish = direction == "bullish"
    extreme_name = "low" if bullish else "high"
    extreme_lookup = None
    if getattr(main_range_index, "candles", None) is candles:
        extreme_lookup = main_range_index.range_minimum if bullish else main_range_index.range_maximum
    trend_firsts = None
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
    # Rank each row once. A stop in the latest main candle takes precedence,
    # then native priority and numbering resolve the tie in stable order.
    ranked = sorted(stopped_modules, key=lambda row: (
        stop_indices[row[1]], *_module_dominance_key(row[0]),
    ), reverse=True)
    by_stop = sorted(range(len(ranked)), key=lambda rank: ranked[rank][2])
    next_stop = 0
    ready = []
    ordered = sorted(a_zones, key=lambda item: (item.source_time, int(item.source_index)))
    # Triggers can regress. Retire a stopped A only after the earliest
    # trigger still to be considered has moved strictly past its stop.
    earliest = []
    if a_owner_identities:
        for item in reversed(ordered):
            event = getattr(item, "trigger_event_time", item.source_time)
            earliest.append(min(event, earliest[-1]) if earliest else event)
    for a_zone in ordered:
        trigger_floor = earliest.pop() if earliest else None
        source_index = int(getattr(a_zone, "source_index"))
        source_time = getattr(a_zone, "source_time")
        trigger = getattr(a_zone, "trigger_event_time", source_time)

        def eligible(row):
            _, identity, stop_index, module_time = row
            return (module_time < source_time and stop_index <= source_index
                    and not (identity in a_owner_identities and trigger > stop_events[identity]))

        while next_stop < len(by_stop) and ranked[by_stop[next_stop]][2] <= source_index:
            rank = by_stop[next_stop]
            next_stop += 1
            identity = ranked[rank][1]
            if identity in a_owner_identities and trigger_floor > stop_events[identity]:
                continue
            if identity not in consumed:
                heappush(ready, rank)

        # A regressing index or a later trigger may exclude a row for this
        # A only. Restore those rows before considering the next A.
        deferred = []
        dominant_row = None
        while ready:
            row = ranked[ready[0]]
            if row[1] in consumed or (
                row[1] in a_owner_identities and trigger_floor > stop_events[row[1]]
            ):
                heappop(ready)
            elif eligible(row):
                dominant_row = row
                break
            else:
                deferred.append(heappop(ready))
        for rank in deferred:
            heappush(ready, rank)
        if dominant_row is None:
            valid.append(a_zone)
            continue
        dominant, dominant_identity, _, _ = dominant_row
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
                if extreme_lookup is None:
                    chooser = min if bullish else max
                    head = chooser(
                        candles[owner_stop_index:first_trend_index + 1],
                        key=lambda candle: Decimal(str(getattr(candle, extreme_name))),
                    )
                    head_extreme = Decimal(str(getattr(head, extreme_name)))
                else:
                    head_extreme, position = extreme_lookup(owner_stop_index, first_trend_index + 1)
                    head = candles[position]
                head_index = int(getattr(head, "index", -1))
                a_extreme = Decimal(str(getattr(a_zone, "price")))
                if (
                    head_index < source_index
                    and (head_extreme < a_extreme if bullish else head_extreme > a_extreme)
                ):
                    head_index = int(getattr(head, "index"))
                    if trend_firsts is None and isinstance(trend_reactions, Sequence):
                        firsts = [int(getattr(reaction, "first_idx")) for reaction in trend_reactions]
                        trend_firsts = firsts if all(a <= b for a, b in zip(firsts, firsts[1:])) else ()
                    if trend_firsts:
                        left = bisect_left(trend_firsts, head_index)
                        right = bisect_right(trend_firsts, first_trend_index)
                        interior = any(
                            int(getattr(trend_reactions[index], "break_idx")) < source_index
                            and confirmation_finder(trend_reactions[index], direction) < source_time
                            for index in range(left, right)
                        )
                    else:
                        interior = any(
                            head_index <= int(getattr(reaction, "first_idx")) <= first_trend_index
                            and int(getattr(reaction, "break_idx")) < source_index
                            and confirmation_finder(reaction, direction) < source_time
                            for reaction in trend_reactions
                        )
        if interior:
            valid.append(a_zone)
        else:
            invalid.append(a_zone)
            if hasattr(dominant, "a_source_time"):
                # A rejected A cannot consume its stopped S owner.
                if stage_invalid_a_identities is not None:
                    stage_invalid_a_identities.add((source_time, source_index))
                continue
        dominant_priority = module_priority(dominant)
        for rank in ready:
            row = ranked[rank]
            if row[1] in a_owner_identities and trigger_floor > stop_events[row[1]]:
                consumed.add(row[1])
            elif row[1] not in consumed and eligible(row) and module_priority(row[0]) <= dominant_priority:
                consumed.add(row[1])
        ready = [rank for rank in ready if ranked[rank][1] not in consumed]
        heapify(ready)
    return valid, invalid

def blocked_orders_while_invalid_leg_heads_are_live(
    invalid_a_zones, opposite_reactions, candles, direction, stop_finder,
):
    """Return order First times owned by a still-live invalid leg head.

    A strict dominant-boundary crossing can expose a new leg head without
    making its A calculation-valid. Until that head itself stops, an internal
    opposite Reaction cannot take over the larger owner's resumed E space.
    """
    intervals = []
    for a_zone in invalid_a_zones:
        stop = stop_finder(a_zone)
        if stop is not None:
            intervals.append((getattr(a_zone, "source_time"), stop[2]))
    if not intervals:
        return set()

    first_times = sorted({
        getattr(candles[int(getattr(reaction, "first_idx"))], "timestamp")
        for reaction in opposite_reactions
    })
    blocked = set()
    right = 0
    for start, stop_event in sorted(intervals):
        # Earlier intervals already consumed every qualifying First before
        # right. The stop endpoint remains exclusive.
        left = bisect_left(first_times, start, lo=right)
        right = bisect_left(first_times, stop_event, lo=left)
        blocked.update(first_times[left:right])
    return blocked


def consumed_s_evidence_after_larger_stop(
    s_candidates, accepted_s_zones, e_zones, direction, stop_event_finder, candles, *, candle_times=None,
):
    """Return the earliest suppressed S evidence that continues each stopped E.

    A lower-priority S remains non-public when it belongs to the continuation
    of the current larger E lifecycle, but its stopped geometry must remain
    available to E.  The parent A must form strictly after the larger E's
    exact stop; an A that straddles that stop belongs to the older handoff and
    cannot advance the E chain.  The source candle must also continue strictly
    beyond the stop-main-candle Close.
    """
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    accepted = {
        (getattr(item, "a_source_time"), getattr(item, "source_time"))
        for item in accepted_s_zones
    }
    if candle_times is None:
        candle_times = [getattr(item, "timestamp") for item in candles]
    ordered_e = sorted(
        e_zones,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index", -1)),
        ),
    )
    # One suppressed S may be downstream of several historical E objects.
    # Resolve the actual stopped owner at the A leg head, not the most recently
    # *formed* E. A later-formed, smaller E cannot renumber a transition
    # already owned by a larger E stopped in the latest stop-main-candle.
    # Cache exact stop events without changing their lower-timeframe semantics.
    source_times = [item.source_time for item in ordered_e]
    ranks = [(module_priority(item), int(getattr(item, "number", 0))) for item in ordered_e]
    stopped_e = []
    stops_by_owner = {}
    for ordinal, owner in enumerate(ordered_e):
        owner_stop = module_stop_event(owner, stop_event_finder)
        if owner_stop is None:
            continue
        stop_index = bisect_right(candle_times, owner_stop) - 1
        if 0 <= stop_index < len(candles):
            entry = owner, owner_stop, stop_index, ordinal
            stopped_e.append(entry)
            stops_by_owner.setdefault(id(owner), []).append(entry)
    stopped_e.sort(key=lambda row: row[1])
    stop_times = [row[1] for row in stopped_e]
    stop_closes = {}

    earliest_by_owner = {}
    for candidate in sorted(
        s_candidates,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index", -1)),
        ),
    ):
        identity = (getattr(candidate, "a_source_time"), getattr(candidate, "source_time"))
        if identity in accepted:
            continue
        a_source_time = getattr(candidate, "a_source_time")
        source_index = int(getattr(candidate, "source_index"))
        if not 0 <= source_index < len(candles):
            continue
        latest_position = bisect_left(source_times, a_source_time) - 1
        if latest_position < 0:
            continue
        latest_source = ordered_e[latest_position]
        latest_rank = ranks[latest_position]
        latest_decision = getattr(latest_source, "decision_event_time", latest_source.source_time)
        source_close = Decimal(str(getattr(candles[source_index], "close")))
        candidate_priority = module_priority(candidate)

        def crosses_close(entry):
            stop_index = entry[2]
            close = stop_closes.get(stop_index)
            if close is None:
                close = stop_closes[stop_index] = Decimal(str(getattr(candles[stop_index], "close")))
            return strictly_beyond_boundary(source_close, close, direction)

        eligible = [entry for entry in stops_by_owner.get(id(latest_source), ())
                    if candidate_priority < latest_rank[0] and entry[1] < a_source_time
                    and crosses_close(entry)]
        # Older owners can compete only with stops strictly between the
        # latest accepted E's decision and the candidate's A formation.
        earliest_stop_index = eligible[0][2] if eligible else -1
        left = bisect_right(stop_times, latest_decision)
        right = bisect_left(stop_times, a_source_time, lo=left)
        for entry in stopped_e[left:right]:
            owner, _, stop_index, ordinal = entry
            rank = ranks[ordinal]
            if (owner is not latest_source and source_times[ordinal] < a_source_time
                    and stop_index >= earliest_stop_index
                    and rank > latest_rank and candidate_priority < rank[0]
                    and crosses_close(entry)):
                eligible.append(entry)
        if not eligible:
            continue
        # Lifecycle ownership first follows the *latest stopped main candle*.
        # Within that boundary use the shared S/E priority and the accepted E
        # number. Neither family priority nor numbering is direction-mirrored.
        owner, _, _, _ = max(
            eligible,
            key=lambda entry: (
                entry[2],
                *ranks[entry[3]],
                source_times[entry[3]],
                int(getattr(entry[0], "source_index", -1)),
                -entry[3],
            ),
        )
        owner_id = module_identity(owner)
        current = earliest_by_owner.get(owner_id)
        if current is None or (
            getattr(candidate, "source_time"), int(getattr(candidate, "source_index", -1))
        ) < (
            getattr(current[0], "source_time"), int(getattr(current[0], "source_index", -1))
        ):
            earliest_by_owner[owner_id] = (candidate, owner)
    return sorted(
        earliest_by_owner.values(),
        key=lambda pair: (
            getattr(pair[0], "source_time"),
            int(getattr(pair[0], "source_index", -1)),
        ),
    )

def s_zones_for_module_engines(s_zones, e_zones, direction):
    """Preserve the established S eligibility contract consumed by E/StopAll."""
    ordered_e = sorted(e_zones, key=lambda item: getattr(item, "source_time"))
    e_times = [getattr(item, "source_time") for item in ordered_e]
    visible = []
    visible_times = []

    def latest_prior(items, times, source):
        position = bisect_left(times, source) - 1
        if position < 0:
            return None
        # max() on the old concatenated list retained the first equal-time
        # owner. Locate that first entry, rather than the final duplicate.
        return items[bisect_left(times, times[position])]

    for s_zone in sorted(s_zones, key=lambda item: getattr(item, "source_time")):
        source = getattr(s_zone, "source_time")
        prior = latest_prior(ordered_e, e_times, source)
        prior_s = latest_prior(visible, visible_times, source)
        if prior_s is not None and (prior is None or getattr(prior_s, "source_time") > getattr(prior, "source_time")):
            prior = prior_s
        if prior is not None:
            # A strictly higher-priority behavior may supersede a lower one;
            # equal or lower priority remains owned by the prior lifecycle.
            # This preserves the original hierarchy contract while allowing
            # Red S to outrank Blue S / Blue E in either market direction.
            if module_priority(s_zone) <= module_priority(prior):
                if getattr(s_zone, "a_source_time") < getattr(prior, "source_time"):
                    continue
                boundary = Decimal(str(getattr(prior, "price")))
                if strictly_beyond_boundary(
                    Decimal(str(getattr(s_zone, "a_price"))), boundary, direction
                ):
                    continue
                if strictly_beyond_boundary(
                    Decimal(str(getattr(s_zone, "price"))), boundary, direction
                ):
                    continue
        visible.append(s_zone)
        visible_times.append(source)
    return visible

def s_zones_for_stopall(s_zones, e_zones, direction):
    """Return accepted S state that may participate in StopAll grouping.

    E reconciliation still consumes the established S eligibility contract.
    StopAll adds one final same-source rule: when an accepted E owns the same
    physical source as an S candidate, E is final and the losing S must not
    be counted as another sequence member.
    """
    visible = s_zones_for_module_engines(s_zones, e_zones, direction)
    e_sources = {
        (int(getattr(item, "source_index")), getattr(item, "source_time"))
        for item in e_zones
    }
    return [
        item for item in visible
        if (int(getattr(item, "source_index")), getattr(item, "source_time"))
        not in e_sources
    ]

def visible_s_zones_after_module_resets(
    s_zones, e_zones, direction, stop_event_finder=None, source_event_finder=None,
    candles=None, *, accepted_s_identities=frozenset(),
):
    """Apply dominant-behavior ownership to successive S candidates.

    Bullish/bearish half-leg calculations remain active under a larger
    behavior.  But once the currently dominant S/E/StopAll and the candidate
    S's parent A have both stopped, that A belongs to the next larger module
    lifecycle.  The would-be S is therefore consumed, while its historical
    inputs remain available for chart rendering and audits.
    """
    if direction not in {"bullish", "bearish"}:
        raise ValueError("Direction must be 'bullish' or 'bearish'.")
    ordered_external = sorted(
        e_zones,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index", -1)),
        ),
    )
    # Immutable per invocation. Building this inside the S loop made the
    # visibility pass O(S*C) allocations on large RAW histories.
    candle_times = (
        [getattr(candle, "timestamp") for candle in candles]
        if candles is not None else None
    )
    stop_event_cache: dict[int, datetime | None] = {}

    def cached_stop_event(module: object) -> datetime | None:
        key = id(module)
        if key not in stop_event_cache:
            stop_event_cache[key] = module_stop_event(module, stop_event_finder)
        return stop_event_cache[key]

    external_times = [getattr(item, "source_time") for item in ordered_external]
    visible = []
    visible_times = []
    consumed = set()
    for s_zone in sorted(
        s_zones,
        key=lambda item: (
            getattr(item, "source_time"),
            int(getattr(item, "source_index", -1)),
        ),
    ):
        a_stop_event = getattr(s_zone, "a_stop_event_time", None)
        ownership_event = a_stop_event
        if direction in {"bullish", "bearish"}:
            # The larger head may stop while the internal S search is open,
            # after A stops but before the candidate's own extreme forms.
            # A later stop after that extreme must not rewrite its ownership.
            ownership_event = (
                source_event_finder(s_zone) if source_event_finder is not None
                else getattr(s_zone, "source_time")
            )
        source_time = getattr(s_zone, "source_time")
        external_end = bisect_left(external_times, source_time)
        visible_end = bisect_left(visible_times, source_time)
        # Only the newest external source can delimit the current lifecycle.
        # Keep every same-source external row in its original sorted order.
        if external_end:
            lifecycle_start = external_times[external_end - 1]
            external_start = bisect_left(external_times, lifecycle_start, hi=external_end)
            visible_start = bisect_left(visible_times, lifecycle_start, hi=visible_end)
        else:
            external_start = visible_start = 0
        prior_modules = [
            item for item in (*ordered_external[external_start:external_end], *visible[visible_start:visible_end])
            if module_identity(item) not in consumed
        ]
        if prior_modules and ownership_event is not None:
            stopped_prior = [
                module for module in prior_modules
                if (
                    module_stop := cached_stop_event(module)
                ) is not None
                and module_stop <= ownership_event
            ]
            if stopped_prior:
                # A lower-priority S may not re-form inside the next lifecycle
                # of the most recent stopped larger module.  Use the latest
                # stopped E/StopAll owner for this continuation-boundary test;
                # do not let an older, higher-priority historical module steal
                # ownership from the current lifecycle.
                stopped_external = [
                    module for module in stopped_prior
                    if not hasattr(module, "a_source_time")
                ]
                if candle_times is not None and stopped_external:
                    latest_external = max(
                        stopped_external,
                        key=lambda item: (
                            getattr(item, "source_time"),
                            int(getattr(item, "source_index", -1)),
                        ),
                    )
                    if module_priority(s_zone) < module_priority(latest_external):
                        larger_stop = cached_stop_event(latest_external)
                        if larger_stop is not None:
                            stop_index = bisect_right(candle_times, larger_stop) - 1
                            source_index = int(getattr(s_zone, "source_index"))
                            if (
                                0 <= stop_index < len(candles)
                                and 0 <= source_index < len(candles)
                            ):
                                stop_close = Decimal(str(
                                    getattr(candles[stop_index], "close")
                                ))
                                source_close = Decimal(str(
                                    getattr(candles[source_index], "close")
                                ))
                                if strictly_beyond_boundary(
                                    source_close, stop_close, direction
                                ):
                                    continue

                # Lifecycle ownership is chronological first.  An old
                # high-priority StopAll/E must not steal the transition from
                # the behavior that stopped most recently before this source.
                # Priority/number only resolve a true same-stop-event tie.
                dominant = max(
                    stopped_prior,
                    key=lambda item: (
                        cached_stop_event(item),
                        module_priority(item),
                        int(getattr(item, "number", 0)),
                        getattr(item, "source_time"),
                        int(getattr(item, "source_index", -1)),
                    ),
                )
                # The shared priority admits Red S after a stopped Blue S.
                # Superseding a stopped E also requires independent S acceptance.
                dominant_priority = module_priority(dominant)
                if module_priority(s_zone) > dominant_priority and (
                    hasattr(dominant, "a_source_time")
                    or (s_zone.a_source_time, s_zone.source_time) in accepted_s_identities
                ):
                    visible.append(s_zone)
                    visible_times.append(source_time)
                    continue
                # A stopped owner advances the lifecycle only when the new S
                # is itself the strict directional extreme of that leg.
                # Equality belongs to the earlier owner and remains valid.
                if not strictly_beyond_boundary(
                    Decimal(str(getattr(s_zone, "price"))),
                    Decimal(str(getattr(dominant, "price"))),
                    direction,
                ):
                    visible.append(s_zone)
                    visible_times.append(source_time)
                    continue
                # All lower/equal stopped owners involved in this transition
                # leave subsequent calculation ownership together.  The
                # highest-priority object determines the next module number.
                for module in stopped_prior:
                    module_stop = cached_stop_event(module)
                    if (
                        module_priority(module) <= dominant_priority
                    ):
                        consumed.add(module_identity(module))
                continue
        # An active larger behavior does not disable the independent A/S
        # lifecycle inside the current half-leg.
        visible.append(s_zone)
        visible_times.append(source_time)
    return visible

def reconcile_stopall_lifecycle(
    detector, s_zones, e_zones, chronology, direction, timed_step=None,
    *, stopall_finder=None,
):
    """Freeze StopAll boundaries from the accepted chronological E state.

    StopAll is a hard historical lifecycle boundary.  Once the accepted E/S
    chronology produces a StopAll, future sequence state may not feed back and
    delete or move that already-decided boundary.  The previous global
    fixed-point loop violated that prefix rule: rebuilding E with future reset
    maps could remove an earlier StopAll, then a later pass would recreate it.

    Detect the complete StopAll sequence once from the already reconciled E
    calculation state.  The StopAll detector itself processes events
    chronologically and resets its active sequence whenever a StopAll is
    created, so later StopAll numbers are derived from the hard boundaries in
    the same pass.  Publish the resulting reset map to E for downstream audit
    semantics, but never retroactively rebuild the E prefix from that map.
    """
    measure = timed_step or (lambda _label, work: work())
    find_stopalls = stopall_finder or detect_stopalls
    visible_s = measure(
        f"Reconcile S visibility - {direction.title()}",
        lambda: s_zones_for_stopall(s_zones, e_zones, direction),
    )
    stopalls = measure(
        f"StopAll - {direction.title()}",
        lambda: find_stopalls(direction, visible_s, e_zones, chronology),
    )
    detector.sequence_resets = {
        item.source_time: item.number for item in stopalls
    }
    return list(e_zones), stopalls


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
    ordered_a = sorted(a_zones, key=lambda item: (item.source_time, int(item.source_index)))
    if not ordered_a:
        return []

    boundaries = []
    last_source = ordered_a[-1].source_time
    for ordinal, module in enumerate(modules):
        if module.source_time > last_source:
            break
        stop_event = module_stop_event(module, stop_event_finder)
        if stop_event is not None:
            activation = max(module.source_time, stop_event)
            # Equal ranks retain the first module in original source order.
            boundaries.append((activation, (*_module_dominance_key(module), -ordinal), stop_event))
    boundaries.sort(key=lambda item: item[0])

    valid = []
    next_boundary = 0
    dominant_rank = None
    boundary_event = None
    for a_zone in ordered_a:
        while next_boundary < len(boundaries) and boundaries[next_boundary][0] <= a_zone.source_time:
            _, rank, stop_event = boundaries[next_boundary]
            if dominant_rank is None or rank > dominant_rank:
                dominant_rank, boundary_event = rank, stop_event
            next_boundary += 1
        if boundary_event is not None:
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

def reaction_number_is_internal(items, number, identities):
    """Return whether a numbered Reaction resolves to a protected internal owner."""
    if number is None:
        return False
    number = int(number)
    if number < 1 or number > len(items):
        return False
    reaction = items[number - 1]
    return order_identity(
        getattr(reaction, "first_idx"),
        getattr(reaction, "break_idx"),
    ) in identities


def point_is_inside_healthy_reaction(source_time, price, reactions):
    """Return True only for a strict protected Reaction interior.

    First and published box edges are ownership boundaries, so equality and
    the First timestamp itself remain eligible.
    """
    if source_time is None or price is None:
        return False
    value = as_decimal(price)
    for reaction in reactions:
        first = getattr(reaction, "behavior_first_time", None)
        confirmed = getattr(reaction, "behavior_confirmation_time", None)
        if first is None or confirmed is None:
            continue
        if source_time <= first or source_time > confirmed:
            continue
        bottom = as_decimal(getattr(reaction, "behavior_public_box_bottom"))
        top = as_decimal(getattr(reaction, "behavior_public_box_top"))
        if bottom < value < top:
            return True
    return False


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
    accepted_s_zones=(),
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
    # A winning continuation retains the consumed S as evidence of its
    # physical stop. Public S parents require independent acceptance.
    consumed_s_parents = {
        (item.parent_source_time, item.parent_source_index)
        for item in e_zones if getattr(item, "parent_is_consumed_s", False)
    }
    if consumed_s_parents:
        s_zones = [
            item for item in s_zones
            if (item.source_time, item.source_index) not in consumed_s_parents
        ]
    final_s_zones = visible_s_zones_after_module_resets(
        s_zones,
        [*final_e_zones, *stopalls],
        direction,
        stop_event_finder,
        source_event_finder=source_event_finder,
        candles=candles,
        accepted_s_identities={
            (item.a_source_time, item.source_time) for item in accepted_s_zones
        },
    )

    # Presentation is a lineage closure over accepted calculations. If a final
    # E references an independently accepted S parent, retain that historical
    # S even if it no longer owns downstream lifecycle calculation.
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
