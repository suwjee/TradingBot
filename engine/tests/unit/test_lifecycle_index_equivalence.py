"""Protect owner identity, inclusive lifetimes and stable selection during indexing."""
from datetime import datetime, timedelta
from pathlib import Path
import random
import sys
from types import SimpleNamespace
from decimal import Decimal

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
from order_audit_engine import dominant_post_behavior_stops, PostBehaviorStop
from lifecycle_engine import s_zones_for_module_engines, module_priority, strictly_beyond_boundary
from lifecycle_engine import blocked_orders_while_invalid_leg_heads_are_live, visible_a_zones_after_module_boundaries

BASE = datetime(2026, 1, 1)


@pytest.mark.parametrize("direction,price", [("bullish", "9"), ("bearish", "11")])
def test_stopped_a_survives_a_regressing_trigger_exactly_on_its_stop(direction, price):
    from lifecycle_engine import split_a_zones_by_dominant_stops

    times = [BASE + timedelta(seconds=i * 30) for i in range(6)]
    stop = times[2] + timedelta(seconds=5)

    def zone(index, trigger, value):
        return SimpleNamespace(source_index=index, source_time=times[index],
                               trigger_event_time=trigger, price=Decimal(value))

    owner = zone(1, times[1], "10.00")
    after = zone(2, stop + timedelta(seconds=1), price)
    equal = zone(3, stop, price)
    later = zone(4, times[4], price)
    valid, invalid = split_a_zones_by_dominant_stops(
        [later, equal, after, owner], [], [], [], [], direction, candle_times=times,
        a_stop_event_finder=lambda item: stop if item is owner else None,
    )
    assert valid == [owner, after, later]
    assert invalid == [equal]


def test_module_boundaries_keep_first_equal_owner_when_it_stops_later():
    def time(seconds):
        return BASE + timedelta(seconds=seconds)

    common = dict(color="red", number=1, source_time=time(10), source_index=1, a_source_time=BASE)
    modules = [SimpleNamespace(**common, stop_event_time=time(value)) for value in (40, 30)]
    zones = [
        SimpleNamespace(source_time=time(source), source_index=index,
                        blue_1_source_time=time(provenance), blue_2_source_time=time(provenance),
                        continuation_source_time=time(provenance), reaction_first_time=time(provenance))
        for index, (source, provenance) in enumerate(((29, 0), (30, 29), (40, 35), (41, 40)))
    ]
    assert visible_a_zones_after_module_boundaries(zones, modules, [], "bullish") == [zones[0], zones[3]]


def test_invalid_leg_first_lookup_unions_overlapping_intervals_with_exact_endpoints():
    times = [BASE + timedelta(seconds=value) for value in (10, 20, 30, 40, 50, 60)]
    candles = [SimpleNamespace(timestamp=time) for time in times]
    reactions = [SimpleNamespace(first_idx=index) for index in (4, 1, 3, 0, 2, 5, 2)]
    zones = [SimpleNamespace(source_time=times[left], stop=times[right])
             for left, right in ((2, 4), (0, 3), (5, 5))]
    blocked = blocked_orders_while_invalid_leg_heads_are_live(
        zones, reactions, candles, "bullish", lambda zone: (0, 0, zone.stop),
    )
    assert blocked == set(times[:4])


class Chronology:
    def main_index(self, value, *, clamp=False):
        return max(0, int((value - BASE).total_seconds()) // 30)


def legacy_stops(lifetimes, priority):
    selected = {}
    for kind, behavior, event in lifetimes:
        if event is None:
            continue
        active = [item for _, item, end in lifetimes
                  if (getattr(item, "trigger_event_time", None)
                      or getattr(item, "decision_event_time", None) or item.source_time) <= event
                  and (end is None or event <= end)]
        if not active:
            continue
        owner = max(active, key=lambda item: (priority(item), item.number, item.source_time, item.source_index))
        if owner is not behavior:
            continue
        rank = priority(behavior), behavior.number, behavior.source_time, behavior.source_index, event
        index = Chronology().main_index(event, clamp=True)
        if index not in selected or rank > selected[index][0]:
            selected[index] = rank, PostBehaviorStop(kind, behavior.source_index, behavior.source_time, event)
    return sorted((item[1] for item in selected.values()), key=lambda item: (item.event_time, item.behavior_source_index))


@pytest.mark.parametrize("seed", range(20))
def test_dominance_preserves_inclusive_boundaries_ties_and_duplicate_objects(seed):
    rng = random.Random(seed)
    items = []
    for i in range(55):
        source = BASE + timedelta(seconds=rng.randrange(10) * 5)
        item = SimpleNamespace(source_time=source, source_index=rng.randrange(10),
                               number=rng.randrange(4), priority=rng.randrange(4),
                               trigger_event_time=None, decision_event_time=None)
        if i % 3:
            item.decision_event_time = source + timedelta(seconds=rng.randrange(5))
        if i % 5 == 0:
            item.trigger_event_time = source + timedelta(seconds=rng.randrange(5))
        items.append(item)
    lifetimes = [("S" if i % 2 else "E", item,
                  None if i % 7 == 0 else BASE + timedelta(seconds=rng.randrange(15) * 5))
                 for i, item in enumerate(items)]
    lifetimes.extend([("duplicate", items[0], BASE + timedelta(seconds=50)),
                      ("same-object", items[-1], BASE + timedelta(seconds=75))])
    rng.shuffle(lifetimes)
    priority = lambda item: item.priority
    assert dominant_post_behavior_stops(Chronology(), lifetimes, priority) == legacy_stops(lifetimes, priority)


def test_dominance_ranks_each_lifetime_once_in_dense_history():
    size = 700
    lifetimes = [("S", SimpleNamespace(source_time=BASE, source_index=i, number=i),
                  BASE + timedelta(seconds=60)) for i in range(size)]
    calls = 0
    def priority(item):
        nonlocal calls
        calls += 1
        return 1
    actual = dominant_post_behavior_stops(Chronology(), lifetimes, priority)
    assert actual == [PostBehaviorStop("S", size - 1, BASE, BASE + timedelta(seconds=60))]
    assert calls <= size * 2, "Dense histories must not repeatedly rank all active lifetimes."


def legacy_s_zones(s_zones, e_zones, direction):
    ordered_e = sorted(e_zones, key=lambda item: item.source_time)
    visible = []
    for zone in sorted(s_zones, key=lambda item: item.source_time):
        prior_modules = [item for item in [*ordered_e, *visible] if item.source_time < zone.source_time]
        if prior_modules:
            prior = max(prior_modules, key=lambda item: item.source_time)
            if module_priority(zone) <= module_priority(prior):
                if zone.a_source_time < prior.source_time:
                    continue
                boundary = Decimal(str(prior.price))
                if strictly_beyond_boundary(Decimal(str(zone.a_price)), boundary, direction):
                    continue
                if strictly_beyond_boundary(Decimal(str(zone.price)), boundary, direction):
                    continue
        visible.append(zone)
    return visible


@pytest.mark.parametrize("direction", ("bullish", "bearish"))
@pytest.mark.parametrize("seed", range(20))
def test_s_eligibility_preserves_first_equal_source_and_e_precedence(direction, seed):
    rng = random.Random(seed)
    zones, es = [], []
    for i in range(75):
        source = BASE + timedelta(seconds=rng.randrange(12) * 5)
        price = Decimal(rng.choice(("10.0", "10.00", "9", "11")))
        if i % 3:
            zones.append(SimpleNamespace(source_time=source, price=price, color=rng.choice(("red", "blue")),
                a_source_time=BASE + timedelta(seconds=rng.randrange(12) * 5),
                a_price=Decimal(rng.choice(("10.00", "9", "11")))))
        else:
            es.append(SimpleNamespace(source_time=source, price=price, family=rng.choice(("red", "blue"))))
    actual = s_zones_for_module_engines(zones, es, direction)
    expected = legacy_s_zones(zones, es, direction)
    assert [id(item) for item in actual] == [id(item) for item in expected]


def test_s_eligibility_does_not_rescan_prior_history():
    class Zone:
        reads = 0
        color = "red"
        price = a_price = Decimal("10.00")
        def __init__(self, number):
            self.time = self.a_source_time = BASE + timedelta(seconds=number)
        @property
        def source_time(self):
            Zone.reads += 1
            return self.time
    zones = [Zone(i) for i in range(600)]
    actual = s_zones_for_module_engines(zones, [], "bullish")
    assert all(left is right for left, right in zip(actual, zones)) and len(actual) == len(zones)
    assert Zone.reads < 600 * 100, "S eligibility must not rescan the accepted history for every S."
