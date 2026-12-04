from copy import copy
from decimal import Decimal

from test_order_b_reset_leg import nested_order_b_scenario, scenario
import order_audit_engine as order


def test_live_order_b_reuses_the_boundary_and_extends_an_open_strict_crossing(monkeypatch):
    chronology, trend, resets, opposite, stops, formations = scenario()
    prefix = copy(chronology)
    prefix.seconds = chronology.seconds[:31]
    prefix.second_times = chronology.second_times[:31]
    anchor = order.OrderBBehaviorAnchor("A", 0, chronology.times[0], 0, 1)
    live = order.LiveOrderBResetLegs("bullish")
    assert live.update(
        prefix, trend, resets, opposite, stops, formations, behavior_anchors=[anchor],
        first_dirty_main=0,
    ) == []
    expected = order.discover_order_b_reset_legs(
        "bullish", chronology, trend, resets, opposite, stops, formations,
        behavior_anchors=[anchor],
    )
    assert expected

    def no_closed_boundary(*args):
        raise AssertionError("An unchanged historic leg boundary was recalculated")

    monkeypatch.setattr(order, "_order_b_boundary", no_closed_boundary)
    actual = live.update(
        chronology, trend, resets, opposite, stops, formations, behavior_anchors=[anchor],
        first_dirty_main=5,
    )
    assert actual == expected
    assert actual[0].strict_break_time == chronology.second_times[31]


def test_live_order_b_invalidates_a_revised_strict_crossing():
    chronology, trend, resets, opposite, stops, formations = scenario()
    anchor = order.OrderBBehaviorAnchor("A", 0, chronology.times[0], 0, 1)
    live = order.LiveOrderBResetLegs("bullish")
    assert live.update(
        chronology, trend, resets, opposite, stops, formations, behavior_anchors=[anchor],
        first_dirty_main=0,
    )
    revised, *_ = scenario(crossing_low="9")
    assert live.update(
        revised, trend, resets, opposite, stops, formations, behavior_anchors=[anchor],
        first_dirty_main=5,
    ) == []


def test_live_order_b_reconsiders_a_revised_reset_candle():
    values, preferred = nested_order_b_scenario("bearish")
    chronology = values[0]
    anchor = order.OrderBBehaviorAnchor("A", 0, chronology.times[0], 0, 1)
    live = order.LiveOrderBResetLegs("bearish")
    previous = live.update(*values, behavior_anchors=[anchor], first_dirty_main=0)
    assert previous[-1].physical_reaction is values[3][-1]

    reset_row = chronology.seconds[28]
    reset_row.open, reset_row.high = Decimal("29"), Decimal("32")
    actual = live.update(*values, behavior_anchors=[anchor], first_dirty_main=4)
    assert actual == order.discover_order_b_reset_legs("bearish", *values, behavior_anchors=[anchor])
    assert actual[-1].physical_reaction is preferred

    reset_row.high = Decimal("31")
    assert live.update(*values, behavior_anchors=[anchor], first_dirty_main=4) == previous
