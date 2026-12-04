"""Calculate directional chart position setups from finalized indicator events."""
from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from decimal import Decimal
from heapq import nsmallest
from typing import Callable

from .direction_policy import policy_for
from .lifecycle_engine import sequence_priority

FOUNDATION = frozenset(("sZones", "eZones"))
TARGET_RISK_MULTIPLE = Decimal(4)
LIQUIDITY_LINE_BARS = 1500


def source_event_lookup(lower_index, from_epoch, to_epoch, timeframe):
    """Locate the first RAW occurrence of the accepted source price."""
    def find(direction, source, price):
        extreme = policy_for(direction).extreme_attr
        level = Decimal(price)
        left = bisect_left(lower_index.times, from_epoch(source))
        right = bisect_left(lower_index.times, from_epoch(source + timeframe), lo=left)
        for index in range(left, right):
            candle = lower_index.candles[index]
            if getattr(candle, extreme) == level:
                return to_epoch(candle.timestamp)
        return source

    return find


def favorable_extreme_lookup(lower_index, from_epoch, to_epoch):
    """Find the favorable RAW extreme and its first owner within inclusive bounds."""
    def find(direction, start, end):
        left = bisect_left(lower_index.times, from_epoch(start))
        right = bisect_right(lower_index.times, from_epoch(end), lo=left)
        if left == right:
            return None
        query = lower_index.range_maximum if direction == "bullish" else lower_index.range_minimum
        price, index = query(left, right)
        return to_epoch(lower_index.times[index]), price

    return find


@dataclass(frozen=True, slots=True)
class PositionEvent:
    collection: str
    source_time: int
    formation_time: int
    decision_time: int
    decision_event_time: int
    closed_at: int
    price: Decimal
    verdict: str | None
    number: int
    rank: tuple[int, int] | None
    repeated: bool

    @property
    def confirmation_order(self):
        return self.decision_event_time, self.source_time


@dataclass(frozen=True, slots=True)
class PositionSetup:
    anchor: PositionEvent
    trigger: PositionEvent
    entry_price: Decimal
    stopped_at: int | None


def position_source_events(group, direction, timeframe, closed_through, source_event_at):
    """Resolve one owner per source candle, in the order used for T/F."""
    primary_key = "primaryLows" if direction == "bullish" else "primaryHighs"
    owners = {}
    for collection in (primary_key, "stopAlls", "eZones", "sZones"):
        for row in group.get(collection, ()):
            source = row["sourceTime"]
            decision = row.get("decisionTime")
            if (source in owners or source >= closed_through or decision is None
                    or row.get("calculationValid") is False):
                continue
            number = row.get("number", 0)
            rank = None
            if collection == "sZones":
                rank = sequence_priority("s", row["color"]), 0
            elif collection == "eZones":
                rank = sequence_priority("e", row["family"]), number
            raw_price = row["price"]
            formation = (source if source_event_at is None else
                         source_event_at(direction, source, raw_price))
            owners[source] = PositionEvent(
                collection, source, formation, decision, row.get("decisionEventTime") or decision,
                decision + timeframe, Decimal(raw_price), row.get("trueFalse"), number, rank,
                row.get("trueFalseRepeated") is True,
            )
    return sorted(owners.values(), key=lambda event: event.source_time)


class PositionRules:
    """Resolve setups in one independent trend segment."""

    def __init__(self, direction, timeframe, closed_through, close_at, first_crossing):
        self.policy = policy_for(direction)
        self.timeframe = timeframe
        self.closed_through = closed_through
        self.close_at = close_at
        self.first_crossing = first_crossing
        self.buy = direction == "bullish"
        self.primary_key = "primaryLows" if self.buy else "primaryHighs"
        self.stop_events: dict[PositionEvent, int | None] = {}

    def stop_time(self, anchor):
        if anchor not in self.stop_events:
            crossed = self.first_crossing(
                self.policy.direction, anchor.formation_time, str(anchor.price),
            )
            self.stop_events[anchor] = (
                crossed if crossed is not None and crossed < self.closed_through else None
            )
        return self.stop_events[anchor]

    def setup(self, anchor, trigger):
        entry = self.close_at(trigger.decision_time)
        if entry is None:
            return None
        return PositionSetup(anchor, trigger, Decimal(entry), self.stop_time(anchor))

    def first_s(self, pairs, *, ready_at=0, before=None, strict=False):
        for anchor, signal in pairs:
            if (signal.closed_at > self.closed_through or signal.closed_at < ready_at
                    or (before is not None and signal.closed_at >= before)
                    or anchor.decision_event_time > signal.decision_event_time
                    or anchor.closed_at > signal.closed_at
                    or signal.formation_time <= anchor.formation_time
                    or self.policy.strict_cross(signal.price, anchor.price)
                    or (strict and signal.price == anchor.price)):
                continue
            stopped_at = self.stop_time(anchor)
            if stopped_at is not None and stopped_at <= signal.formation_time:
                continue
            setup = self.setup(anchor, signal)
            if setup is not None:
                return setup
        return None

    def two_stage(self, pairs_for_verdict, before):
        first = self.first_s(pairs_for_verdict("T", None), before=before)
        if first is None:
            return None, None
        if first.stopped_at is None or first.stopped_at >= before:
            return first, None
        second = self.first_s(
            pairs_for_verdict("F", first.stopped_at),
            ready_at=first.trigger.closed_at, before=before,
        )
        return first, second

    def foundation(self, events, liquidity):
        window, before = position_prefix(events, {"stopAlls", self.primary_key}, self.closed_through)
        fundamentals = [event for event in window if event.collection in FOUNDATION]
        signals = sorted((event for event in fundamentals if event.collection == "sZones"),
                         key=lambda event: event.confirmation_order)
        if not signals:
            return
        t_anchors, f_anchors = foundation_anchors(fundamentals)

        def pairs(verdict, stopped_at):
            anchors = t_anchors if verdict == "T" else (
                anchor for anchor in f_anchors if anchor.formation_time >= stopped_at
            )
            return foundation_pairs(signals, tuple(anchors))

        first, second = self.two_stage(pairs, before)
        yield "1.1", first
        yield "1.2", second
        yield "1.3", self.foundation_liquidity(fundamentals, signals, liquidity, before)

    def foundation_liquidity(self, fundamentals, signals, liquidity, before):
        f_by_source = {event.source_time: event for event in fundamentals if event.verdict == "F"}
        eligible = [level for level in liquidity if level["sourceTime"] in f_by_source
                    and level["visibleFrom"] is not None and level["visibleFrom"] < before]
        next_visible = {}
        levels = []
        for level in sorted(eligible, key=lambda row: row["sourceTime"], reverse=True):
            source = level["sourceTime"]
            ready = level["visibleFrom"]
            group = level.get("repeatGroupSourceTime")
            end = min(before, level["collectedTime"] if level["collectedTime"] is not None else before)
            if group is not None:
                replacement = next_visible.get(group, before)
                end = min(end, replacement)
                next_visible[group] = min(ready, replacement)
            if ready < end:
                levels.append((ready, source, end))

        available = 0
        for visible_at, source, end in sorted(levels):
            ready = max(available, visible_at)
            if ready >= end:
                continue
            available = end
            origin = f_by_source[source]
            anchor_ready = {}
            upgrade_at = end
            for event in fundamentals:
                if event.formation_time <= origin.formation_time:
                    continue
                available_at = max(origin.closed_at, event.closed_at)
                if (ready <= available_at < upgrade_at and liquidity_upgrade(origin, event)
                        and (event.closed_at >= visible_at
                             or self.policy.strict_cross(origin.price, event.price))):
                    upgrade_at = available_at
                if event.verdict == "F" and upgrade_at < end:
                    anchor_ready[event] = upgrade_at

            pairs = ((anchor, signal) for anchor, signal in foundation_pairs(signals, tuple(anchor_ready))
                     if signal.closed_at >= anchor_ready[anchor])
            setup = self.first_s(pairs, before=end)
            if setup is not None:
                return setup
        return None

    def stopall(self, events, calculation_start, favorable_extreme, position_annotations):
        window, before = position_prefix(events, {self.primary_key}, self.closed_through)
        owned = stopall_signal_pairs(window)

        def pairs(verdict, stopped_at):
            return ((anchor, signal) for anchor, signal in owned
                    if anchor.verdict == verdict
                    and (stopped_at is None or anchor.formation_time >= stopped_at))

        first, second = self.two_stage(pairs, before)
        yield "2.1", first
        yield "2.2", second
        if (second is None or second.stopped_at is None or second.stopped_at >= before
                or favorable_extreme is None):
            return

        extreme = favorable_extreme(calculation_start, second.stopped_at)
        if extreme is None:
            return
        reference_time, reference = extreme
        breakout = self.first_crossing(
            self.policy.opposite_direction, second.stopped_at + 1, str(reference),
        )
        if breakout is not None and breakout >= min(before, self.closed_through):
            breakout = None
        ceiling = None
        ineligible = []
        if breakout is not None:
            stopalls = [event for event in window if event.collection == "stopAlls"]
            ceiling = max(event.number for event in stopalls if event.formation_time <= breakout)
            ineligible = [event.source_time for event in stopalls
                          if event.formation_time > breakout and event.closed_at < before
                          and event.number <= ceiling]

        if position_annotations is not None:
            end = min(before, self.closed_through) - 1 if breakout is None else breakout
            position_annotations["positionBreakout"] = {
                "sourceTime": reference_time,
                "price": str(reference),
                "endTime": end,
                "breakTime": breakout,
                "stopAllCeiling": ceiling,
                "ineligibleStopAllSourceTimes": ineligible,
            }
        if breakout is None:
            return

        used = set()
        for anchor, signal in owned:
            if anchor.formation_time <= breakout or anchor.number <= ceiling or anchor in used:
                continue
            setup = self.first_s(((anchor, signal),),
                                 ready_at=max(second.trigger.closed_at, breakout + 1), before=before)
            if setup is not None:
                used.add(anchor)
                yield "2.3", setup

    def primary(self, events):
        first = second = third = None
        for event in events:
            if event.collection != self.primary_key:
                continue
            if first is None and event.number == 1:
                first = event
            elif first is not None and second is None and event.number == 2:
                second = event
            elif second is not None and event.number == 3:
                third = event
                break

        if first is None:
            return
        signals = sorted(
            (event for event in events if event.collection == "sZones"
             and first.source_time < event.source_time
             and (third is None or event.source_time < third.source_time)),
            key=lambda event: event.confirmation_order,
        )
        entry_one = self.first_s(((first, signal) for signal in signals), strict=True,
                                 before=third.closed_at if third is not None else None)
        yield "3.1", entry_one
        if second is None or second.closed_at > self.closed_through or first.closed_at > second.closed_at:
            return
        if entry_one is not None:
            if entry_one.trigger.closed_at < second.closed_at and stopped_by(entry_one, second.closed_at):
                yield "3.2", self.setup(second, second)
        elif third is not None and second.closed_at <= third.closed_at <= self.closed_through:
            yield "3.3", self.setup(third, third)

    def serialize(self, number, setup):
        side = "Buy" if self.buy else "Sell"
        label = number + ("B" if self.buy else "S")
        anchor, trigger = setup.anchor, setup.trigger
        entry = setup.entry_price
        stop = anchor.price
        reward = abs(entry - stop) * TARGET_RISK_MULTIPLE
        if number.startswith("3."):
            owner = ("PL" if self.buy else "PH") + number[-1]
        elif number == "1.3":
            owner = "Foundation_L+1"
        elif number == "2.3":
            owner = "StopAll_+1"
        else:
            owner = ("Foundation_" if number.startswith("1.") else "StopAll_") + anchor.verdict

        output = {
            "id": f"{label}:{anchor.source_time}:{trigger.source_time}",
            "type": label,
            "algorithm": f"{side}_{owner}",
            "side": side.lower(),
            "anchorSourceTime": anchor.source_time,
            "triggerSourceTime": trigger.source_time,
            "entryTime": trigger.decision_time,
            "entryPrice": str(entry),
            "stopPrice": str(stop),
            "targetPrice": str(entry + reward if self.buy else entry - reward),
        }
        if setup.stopped_at is not None:
            output["stopEventTime"] = setup.stopped_at
            if setup.stopped_at < trigger.closed_at:
                output["preEntryStop"] = True
        return output


def stopped_by(setup, time):
    return setup is None or (setup.stopped_at is not None and setup.stopped_at < time)


def position_prefix(events, boundaries, limit):
    for index, event in enumerate(events):
        if event.collection in boundaries:
            return events[:index], min(limit + 1, event.formation_time)
    return events, limit + 1


def liquidity_upgrade(origin, candidate):
    s_red = sequence_priority("s", "red")
    if origin.rank[0] < s_red:
        return candidate.rank == (s_red, 0) or candidate.rank == (
            sequence_priority("e", "blue"), origin.number + 1,
        )
    return candidate.rank == (sequence_priority("e", "red"), origin.number + 1)


def position_windows(events, boundaries):
    window = []
    for event in events:
        if event.collection in boundaries:
            if window:
                yield window, event
            window = []
        else:
            window.append(event)
    if window:
        yield window, None


def foundation_anchors(events):
    t_anchors, f_anchors = [], []
    largest_rank = (0, 0)
    for event in events:
        if event.verdict == "T":
            t_anchors.append(event)
        elif event.verdict == "F" and event.rank > largest_rank:
            f_anchors.append(event)
        largest_rank = max(largest_rank, event.rank)
    return t_anchors, f_anchors


def foundation_pairs(signals, anchors):
    for signal in signals:
        for anchor in anchors:
            if anchor.source_time >= signal.source_time:
                break
            yield anchor, signal


def stopall_signal_pairs(events):
    pairs = []
    owner = None
    for event in events:
        if event.collection == "stopAlls":
            owner = event
        elif owner is not None and event.collection == "sZones":
            pairs.append((owner, event))
    return sorted(pairs, key=lambda pair: pair[1].confirmation_order)


def calculate_positions(group, close_at: Callable, first_crossing: Callable, *, direction,
                        timeframe, closed_through, source_event_at: Callable | None = None,
                        liquidity=(), favorable_extreme=None, calculation_start=0,
                        position_annotations=None):
    """Publish positions from final T/F and confirmed trigger closes for one regime."""
    end = group.get("calculationEndTime")
    limit = closed_through if end is None else min(closed_through, end)
    rules = PositionRules(direction, timeframe, limit, close_at, first_crossing)
    events = position_source_events(group, direction, timeframe, limit, source_event_at)
    if position_annotations is not None:
        position_annotations.pop("positionBreakout", None)
    families = (
        rules.foundation(events, liquidity),
        rules.stopall(events, calculation_start, favorable_extreme, position_annotations),
        rules.primary(events),
    )
    output = [
        rules.serialize(label, setup)
        for family in families
        for label, setup in family
        if setup is not None
    ]
    return sorted(output, key=lambda row: (row["entryTime"], row["type"], row["anchorSourceTime"]))


def _liquidity_runs(events, *, stopalls):
    """Keep same-rank F groups open until a larger behavior or a window reset."""
    active, runs = [], []
    for index, event in enumerate(events):
        rank = event.number if stopalls else event.rank
        while active and active[-1][0] < rank:
            active.pop()
        if event.verdict != "F":
            continue
        matching = bool(active) and active[-1][0] == rank
        if stopalls and event.repeated and not matching:
            continue
        if not matching or (stopalls and not event.repeated):
            run = []
            runs.append(run)
            active.append((rank, run))
        active[-1][1].append(index)
    return runs


def _liquidity_windows(events, primary_key, limit):
    """Keep Foundation and StopAll runs in their own boundary windows."""
    stopall_events = [event for event in events if event.collection in ("stopAlls", primary_key)]
    for stream, boundaries, terminal in (
        (events, {"stopAlls", primary_key}, "stopAlls"),
        (stopall_events, {primary_key}, primary_key),
    ):
        for window, boundary in position_windows(stream, boundaries):
            confirmed = [event for event in window if event.closed_at <= limit]
            runs = _liquidity_runs(confirmed, stopalls=terminal == primary_key)
            if boundary is not None and boundary.collection == terminal and boundary.closed_at <= limit:
                confirmed.append(boundary)
            yield confirmed, runs


def _liquidity_triggers(events, index, direct_sweep, bullish):
    """Find confirmations from favorably placed sources formed before a direct sweep."""
    anchor = events[index]
    stopall = anchor.collection == "stopAlls"
    if stopall and anchor.repeated:
        return None, None
    ordinary = active = None
    for candidate_index in range(index + 1, len(events)):
        candidate = events[candidate_index]
        if direct_sweep is not None and candidate.formation_time >= direct_sweep:
            break
        favorable = candidate.price > anchor.price if bullish else candidate.price < anchor.price
        if not favorable:
            continue
        ready = max(anchor.closed_at, candidate.closed_at)
        if stopall:
            # The only non-StopAll candidate in this window is its closing PL or PH.
            required_number = anchor.number + 1 if candidate.collection == "stopAlls" else 1
            if candidate.number == required_number:
                active = ready if active is None else min(active, ready)
            continue
        if candidate.rank is not None:
            ordinary = ready if ordinary is None else min(ordinary, ready)
            if candidate.rank <= anchor.rank:
                continue
        # A terminal StopAll can confirm the active line in the window it closes.
        active = ready if active is None else min(active, ready)
    return (active if stopall else ordinary), active


def _liquidity_line_end(times, source, direct_sweep, timeframe):
    start = bisect_left(times, source)
    if start == len(times) or times[start] != source:
        return None
    cap = start + LIQUIDITY_LINE_BARS
    if direct_sweep is not None:
        hit = bisect_right(times, direct_sweep, lo=start) - 1
        if hit <= cap:
            return times[hit]
    if cap < len(times):
        return times[cap]
    return times[-1] + (cap - len(times) + 1) * timeframe


def calculate_liquidity(group, first_crossing, *, direction, timeframe,
                        closed_through, source_event_at, candle_times):
    """Publish liquidity and chart eligibility for Foundation and StopAll behaviors."""
    end = group.get("calculationEndTime")
    limit = closed_through if end is None else min(closed_through, end)
    events = position_source_events(group, direction, timeframe, limit, source_event_at)
    bullish = direction == "bullish"
    primary_key = "primaryLows" if bullish else "primaryHighs"
    favorable_direction = "bearish" if bullish else "bullish"
    output = []
    for confirmed, runs in _liquidity_windows(events, primary_key, limit):
        for run in runs:
            repeated = len(run) > 1
            group_time = confirmed[run[0]].source_time if repeated else None
            group_confirmation = (
                nsmallest(2, (confirmed[index].closed_at for index in run))[-1] if repeated else None
            )
            shared_sweep = next_formation = None
            for index in reversed(run):
                anchor = confirmed[index]
                price = str(anchor.price)
                direct = first_crossing(direction, anchor.formation_time + 1, price)
                if direct is not None and direct >= closed_through:
                    direct = None
                move = first_crossing(favorable_direction, anchor.formation_time + 1, price)
                if move is not None and (move >= limit or (direct is not None and move >= direct)):
                    move = None

                if direct is not None and (next_formation is None or direct < next_formation):
                    shared_sweep = direct if shared_sweep is None else min(direct, shared_sweep)
                collected = min((time for time in (direct, shared_sweep) if time is not None), default=None)
                next_formation = anchor.formation_time

                visible = None if group_confirmation is None else max(anchor.closed_at, group_confirmation)
                active_visible = visible
                if visible != anchor.closed_at:
                    ordinary, stronger = _liquidity_triggers(confirmed, index, direct, bullish)
                    if ordinary is not None:
                        visible = ordinary if visible is None else min(ordinary, visible)
                    if stronger is not None:
                        active_visible = stronger if active_visible is None else min(stronger, active_visible)
                display = visible if collected is not None else active_visible
                if move is None and visible is None and display is None:
                    continue
                output.append({
                    "sourceTime": anchor.source_time,
                    "price": price,
                    "movementTime": move,
                    "visibleFrom": visible,
                    "activeLineVisibleFrom": active_visible,
                    "repeatGroupSourceTime": group_time,
                    "directSweepTime": direct,
                    "collectedTime": collected,
                    "lineEndTime": (_liquidity_line_end(candle_times, anchor.source_time, direct, timeframe)
                                    if visible is not None or display is not None else None),
                })
    return sorted(output, key=lambda row: row["sourceTime"])
