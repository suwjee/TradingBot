"""Exact-owner StopAll regressions using real lower-timeframe stop geometry."""

from __future__ import annotations

import sys
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))

from lifecycle_engine import StopAllDetector, reconcile_primary_stopall_continuations
from reaction_engine import Candle, MarketChronology


BASE = datetime(2000, 1, 1)


def moment(seconds: int) -> datetime:
    return BASE + timedelta(seconds=seconds)


def candle(index: int, seconds: int, *, low: str = "100", high: str = "100") -> Candle:
    stamp = moment(seconds)
    return Candle(
        index, stamp, stamp.strftime("%Y-%m-%d %H:%M:%S"), "GREEN",
        Decimal("100"), Decimal(high), Decimal(low), Decimal("100"),
    )


def chronology(direction: str, stop_seconds: tuple[int, ...] = ()) -> MarketChronology:
    lower = [
        candle(
            index, index * 5,
            low="99" if direction == "bullish" and index * 5 in stop_seconds else "100",
            high="101" if direction == "bearish" and index * 5 in stop_seconds else "100",
        )
        for index in range(61)
    ]
    main = [candle(index, index * 30) for index in range(11)]
    return MarketChronology(main, lower, 30)


def s(source: int, decision: int, color: str = "blue") -> SimpleNamespace:
    return SimpleNamespace(
        color=color, source_index=source // 30, source_time=moment(source),
        decision_index=decision // 30, decision_time=moment(decision // 30 * 30),
        decision_event_time=moment(decision), price=Decimal("100"),
        order_mode="B" if color == "red" else None,
    )


def e(
    source: int, decision: int, family: str = "red", number: int = 1,
) -> SimpleNamespace:
    return SimpleNamespace(
        family=family, number=number, source_index=source // 30,
        source_time=moment(source), price=Decimal("100"),
        decision_index=decision // 30, decision_time=moment(decision // 30 * 30),
        decision_event_time=moment(decision), order_direction="bullish",
        order_reaction_number=1, order_mode="B", order_causes=(),
        order_parent_stop_cause_time=None,
        order_first_index=source // 30, order_first_time=moment(source),
        order_break_index=source // 30, order_break_time=moment(source),
        order_confirmation_time=moment(decision),
        order_box_top=Decimal("100"), order_box_top_source_index=source // 30,
        order_box_top_source_time=moment(source),
        order_box_bottom=Decimal("100"), order_box_bottom_source_index=source // 30,
        order_box_bottom_source_time=moment(source),
        order_stop_level=Decimal("100"), order_stop_source_index=source // 30,
        order_stop_source_time=moment(source),
    )


def detect(
    direction: str, s_items: list[object], e_items: list[object],
    stops: tuple[int, ...] = (),
):
    return StopAllDetector(direction, s_items, e_items, chronology(direction, stops)).detect()


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_confirmed_primary_ends_stopall_continuation_without_removing_independent_root(direction):
    root = [e(0, 10), e(30, 40)]
    donor = [e(90, 95, number=2), e(150, 155, number=3), e(210, 215, number=4)]
    s_items = [s(220, 225), s(230, 235), s(250, 255, "red")]
    history = detect(direction, s_items, [*root, *donor], (60, 120, 180))
    assert [row.number for row in history] == [1, 2, 3, 1]

    promoted = SimpleNamespace(
        source_index=history[0].source_index, source_time=history[0].source_time,
        decision_event_time=moment(110),
    )
    assert reconcile_primary_stopall_continuations(history, [promoted]) == [
        history[0], history[-1],
    ]
    promoted.decision_event_time = moment(125)
    assert reconcile_primary_stopall_continuations(history, [promoted]) == history


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_primary_stop_owns_the_coincident_stopall_donor_candle(direction):
    e_items = [e(0, 10), e(30, 40), e(90, 95, number=2), e(120, 155, number=3),
               e(180, 185, number=4)]
    s_items = [s(220, 225), s(230, 235), s(250, 255, "red")]
    history = detect(direction, s_items, e_items, (60, 120, 180))
    assert [row.number for row in history] == [1, 2, 3, 1]
    donor = history[1]
    assert (donor.source_time, donor.gate_event_time) == (moment(120), moment(120))
    assert reconcile_primary_stopall_continuations(
        history, [], primary_stops={(donor.source_index, donor.gate_event_time)},
    ) == [history[0], history[-1]]
    assert reconcile_primary_stopall_continuations(
        history, [], primary_stops={(donor.source_index, moment(125))},
    ) == history


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("count", [1, 2, 3])
def test_exact_e_owner_arms_only_after_second_occurrence(direction, count):
    owner = [e(index * 30, index * 30 + 10) for index in range(count)]
    result = detect(direction, [], [*owner, e(180, 190, number=2)], (120,))
    assert len(result) == (1 if count >= 2 else 0)
    if result:
        assert (result[0].stopped_behavior_key, result[0].stopped_behavior_count) == (
            "E1 red", count,
        )


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_equal_level_does_not_stop_armed_blue_owner(direction):
    # An E donor keeps this a price-stop test: S Red has its own direct gate.
    assert detect(direction, [s(0, 10), s(30, 40)], [e(180, 190, "blue")]) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("owner_kind", ["S", "E"])
@pytest.mark.parametrize("order_mode", ["A", "B"])
def test_armed_blue_owner_reverses_on_red_s_without_a_price_stop(
    direction, owner_kind, order_mode,
):
    incoming = s(180, 190, "red")
    incoming.order_mode = order_mode
    s_items = [s(0, 10), s(30, 40)] if owner_kind == "S" else []
    e_items = [e(0, 10, "blue", 3), e(30, 40, "blue", 3)] if owner_kind == "E" else []
    result = detect(direction, [*s_items, incoming], e_items)
    assert len(result) == 1
    stopped, = result
    assert (stopped.number, stopped.source_time, stopped.gate_event_time) == (
        1, moment(180), moment(190),
    )
    assert stopped.gate_type == "opposite-s-group-stop"
    assert stopped.stopped_behavior_key == ("S blue" if owner_kind == "S" else "E3 blue")
    assert stopped.stopped_behavior_count == 2
    assert (stopped.donor_type, stopped.donor_color, stopped.order_mode) == ("S", "red", order_mode)


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("owner_kind", ["S", "E"])
def test_red_s_cannot_reverse_blue_before_second_blue_has_confirmed(
    direction, owner_kind,
):
    s_items = [s(0, 10), s(30, 190)] if owner_kind == "S" else []
    e_items = [e(0, 10, "blue"), e(30, 190, "blue")] if owner_kind == "E" else []
    assert detect(direction, [*s_items, s(60, 190, "red")], e_items) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize(
    ("s_items", "e_items"),
    [
        ([s(0, 10), s(30, 40)], [e(90, 190, "blue")]),
        ([s(0, 10, "red"), s(30, 40, "red")], [e(90, 190, "red")]),
    ],
)
def test_higher_priority_formation_before_stop_disarms_lower_owner(
    direction, s_items, e_items,
):
    assert detect(direction, s_items, e_items, (120,)) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_stop_before_higher_priority_formation_remains_valid(direction):
    result = detect(direction, [s(0, 10), s(30, 40)], [e(90, 190, "blue")], (80,))
    assert len(result) == 1
    assert (result[0].gate_type, result[0].gate_event_time) == (
        "sequence-group-stop", moment(80),
    )


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("same_parent", [False, True])
@pytest.mark.parametrize("color", ["blue", "red"])
def test_e_child_of_armed_owner_can_donate_at_its_retrospective_source(
    direction, same_parent, color,
):
    first = s(0, 10, color)
    latest = s(30, 40, color)
    donor = e(120, 190, color)
    donor.parent_type = "S"
    donor.parent_source_index = latest.source_index
    donor.parent_source_time = latest.source_time if same_parent else first.source_time
    donor.parent_price = latest.price
    donor.parent_stop_event_time = moment(120)

    result = detect(direction, [first, latest], [donor], (120,))

    if not same_parent:
        assert result == []
    else:
        assert len(result) == 1
        assert (
            result[0].gate_type,
            result[0].gate_event_time,
            result[0].stopped_behavior_key,
            result[0].stopped_behavior_count,
        ) == ("sequence-group-stop", moment(120), f"S {color}", 2)


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_single_s_owner_cannot_use_direct_e_child_stop(direction):
    owner = s(30, 40, "red")
    donor = e(120, 190, "red")
    donor.parent_type = "S"
    donor.parent_source_index = owner.source_index
    donor.parent_source_time = owner.source_time
    donor.parent_price = owner.price
    donor.parent_stop_event_time = moment(120)

    assert detect(direction, [owner], [donor], (120,)) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_red_s_direct_gate_uses_its_decision_even_after_blue_price_stop(direction):
    result = detect(
        direction, [s(180, 190, "red")],
        [e(0, 10, "blue"), e(30, 40, "blue")], (120,),
    )
    assert len(result) == 1
    assert (result[0].gate_type, result[0].gate_event_time) == (
        "opposite-s-group-stop", moment(190),
    )
    assert (result[0].stopped_behavior_key, result[0].stopped_behavior_count) == (
        "E1 blue", 2,
    )


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_mode_a_red_s_takes_direct_gate_before_later_e_donor(direction):
    higher_s = s(90, 100, "red")
    higher_s.order_mode = "A"
    result = detect(
        direction, [s(0, 10), s(30, 40), higher_s],
        [e(180, 190, "red")], (80,),
    )
    assert len(result) == 1
    assert (result[0].gate_type, result[0].gate_event_time) == (
        "opposite-s-group-stop", moment(100),
    )
    assert (result[0].stopped_behavior_key, result[0].stopped_behavior_count) == (
        "S blue", 2,
    )
    assert (result[0].source_time, result[0].donor_type) == (moment(90), "S")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_completed_red_stop_survives_lower_s_before_e_donor(direction):
    result = detect(
        direction, [s(0, 10, "red"), s(30, 40, "red"), s(90, 100)],
        [e(180, 190, "red")], (80,),
    )
    assert len(result) == 1
    assert (result[0].gate_type, result[0].gate_event_time) == (
        "sequence-group-stop", moment(80),
    )
    assert (result[0].stopped_behavior_key, result[0].stopped_behavior_count) == (
        "S red", 2,
    )


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("family", ["blue", "red"])
def test_different_e_numbers_do_not_form_an_exact_repeat(direction, family):
    result = detect(
        direction, [s(180, 190, "red")],
        [e(0, 10, family, 1), e(30, 40, family, 2)], (120,),
    )
    assert result == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_lower_blue_occurrences_cannot_arm_behind_red_e(direction):
    result = detect(
        direction, [s(60, 70), s(90, 100), s(180, 190, "red")],
        [e(0, 10, "red")], (120,),
    )
    assert result == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_lower_e_blue_occurrences_cannot_arm_behind_red_e(direction):
    result = detect(
        direction, [s(180, 190, "red")],
        [e(0, 10, "red"), e(60, 70, "blue"), e(90, 100, "blue")],
        (120,),
    )
    assert result == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_hard_stopall_resets_exact_owner_count(direction):
    result = detect(
        direction,
        [s(0, 10), s(30, 40), s(150, 160), s(210, 220, "red")],
        [e(90, 110, "blue")], (80, 180),
    )
    assert len(result) == 1
    assert result[0].source_time == moment(90)


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_valid_stopall_chain_keeps_existing_numbering(direction):
    result = detect(
        direction,
        [s(0, 10), s(30, 40)],
        [e(90, 110, "blue"), e(180, 190, "red")],
        (80, 120),
    )
    assert [(item.number, item.gate_type, item.gate_event_time) for item in result] == [
        (1, "sequence-group-stop", moment(80)),
        (2, "stopall-stop", moment(120)),
    ]
