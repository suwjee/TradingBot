"""Check liquidity geometry, publication, and shared sweeps in both directions."""

from decimal import Decimal

import pytest

from engine.pipeline.position_rules import calculate_liquidity


@pytest.fixture(params=["bullish", "bearish"])
def market(request):
    direction = request.param
    bullish = direction == "bullish"

    def price(value):
        return str(value if bullish else 200 - value)

    def event(source, level, *, number=1, verdict="F", decision=None, color="red"):
        return {"sourceTime": source, "decisionTime": source if decision is None else decision,
                "price": price(level), "number": number, "color": color, "family": color,
                "trueFalse": verdict}

    def calculate(group, raw, *, through=2000, times=tuple(range(1, 3001))):
        def crossing(side, start, level):
            level = Decimal(level)
            for time, low, high in raw:
                if not start <= time < through:
                    continue
                raw_low, raw_high = (low, high) if bullish else (200 - high, 200 - low)
                if raw_low < level if side == "bullish" else raw_high > level:
                    return time
            return None

        rows = calculate_liquidity(
            group, crossing, direction=direction, timeframe=1, closed_through=through,
            source_event_at=None, candle_times=times,
        )
        return {row["sourceTime"]: row for row in rows}

    return event, calculate, price, "primaryLows" if bullish else "primaryHighs"


def test_movement_and_chart_trigger_are_distinct(market):
    event, calculate, price, _ = market
    group = {"eZones": [event(10, 100)]}
    raw = [(11, 100, 107), (16, 100, 105), (18, 99, 103)]
    level = calculate(group, raw)[10]
    assert level["price"] == price(100)
    assert level["movementTime"] == 11
    assert level["collectedTime"] == 18
    assert level["visibleFrom"] is None

    group["sZones"] = [event(16, 102, verdict="T", decision=20)]
    assert calculate(group, raw, through=20)[10]["visibleFrom"] is None
    level = calculate(group, raw)[10]
    assert (level["visibleFrom"], level["lineEndTime"]) == (21, 18)
    assert level["activeLineVisibleFrom"] is None

    group["sZones"] = [event(18, 102, verdict="T")]
    assert calculate(group, raw)[10]["visibleFrom"] is None


def test_active_line_requires_a_later_confirmed_higher_rank_with_strict_geometry(market):
    event, calculate, price, _ = market
    group = {
        "eZones": [
            event(10, 100),
            event(12, 105, number=9, color="blue", verdict="T"),
            event(14, 105, verdict="T"),
            event(16, 100, number=2, verdict="T"),
            event(18, 99, number=3, verdict="T"),
            event(20, 102, number=4, verdict="T", decision=28),
            event(22, 103, number=5, verdict="T"),
        ],
    }
    raw = [(11, 100, 107)]
    pending = calculate(group, raw, through=22)[10]
    assert pending["visibleFrom"] == 13
    assert pending["activeLineVisibleFrom"] is None
    confirmed = calculate(group, raw)[10]
    assert confirmed["activeLineVisibleFrom"] == 23
    assert confirmed["visibleFrom"] == 13
    assert confirmed["price"] == price(100)
    assert confirmed["lineEndTime"] == 1510


@pytest.mark.parametrize("stopall_price, collected_at, active_from", [
    (102, None, 21),
    (100, None, None),
    (99, None, None),
    (102, 17, None),
])
def test_terminal_stopall_can_confirm_active_line_before_reset(
    market, stopall_price, collected_at, active_from,
):
    event, calculate, _, _ = market
    group = {
        "eZones": [event(10, 100), event(22, 104, number=3, verdict="T")],
        "stopAlls": [event(18, stopall_price, number=1, verdict="T", decision=20)],
    }
    raw = [(11, 100, 107)]
    if collected_at is not None:
        raw.append((collected_at, 99, 104))
    assert calculate(group, raw, through=20)[10]["activeLineVisibleFrom"] is None
    level = calculate(group, raw)[10]
    assert level["visibleFrom"] is None
    assert level["activeLineVisibleFrom"] == active_from
    assert level["collectedTime"] == collected_at
    assert level["lineEndTime"] == (1510 if active_from is not None else None)


def test_bearish_active_line_uses_the_confirmers_lower_high():
    group = {"eZones": [
        {"sourceTime": 10, "decisionTime": 11, "price": "250.125", "family": "red",
         "number": 1, "trueFalse": "F"},
        {"sourceTime": 15, "decisionTime": 16, "price": "250.125", "family": "red",
         "number": 2, "trueFalse": "T"},
        {"sourceTime": 18, "decisionTime": 19, "price": "250.124", "family": "red",
         "number": 2, "trueFalse": "T"},
    ]}
    level, = calculate_liquidity(
        group, lambda side, start, price: 12 if side == "bullish" else None,
        direction="bearish", timeframe=1, closed_through=20, source_event_at=None,
        candle_times=tuple(range(10, 20)),
    )
    assert (level["sourceTime"], level["price"]) == (10, "250.125")
    assert level["activeLineVisibleFrom"] == 20


def test_repeated_line_uses_its_confirmation_and_newest_sweep_collects_older(market):
    event, calculate, _, _ = market
    group = {"eZones": [event(10, 100, number=3), event(20, 100, number=3, verdict="T"),
                        event(30, 110, number=3), event(60, 120, number=3, decision=63)],
             "sZones": [event(40, 115, verdict="T")]}
    raw = [(11, 100, 105), (31, 110, 114), (65, 119, 122), (70, 110, 116), (75, 109, 115)]
    active = calculate(group, raw, through=64)
    assert {row["activeLineVisibleFrom"] for row in active.values()} == {31, 64}
    levels = calculate(group, raw)
    assert list(levels) == [10, 30, 60]
    assert levels[60]["visibleFrom"] == 64
    assert {row["repeatGroupSourceTime"] for row in levels.values()} == {10}
    assert {row["collectedTime"] for row in levels.values()} == {65}
    assert levels[10]["directSweepTime"] is None
    assert levels[10]["lineEndTime"] == 1510
    assert levels[30]["lineEndTime"] == 75


@pytest.mark.parametrize("separator", ["larger", "stopAlls", "primary"])
def test_larger_behavior_and_window_resets_split_runs(market, separator):
    event, calculate, _, primary = market
    group = {"eZones": [event(10, 100), event(40, 100)]}
    middle = event(20, 100, number=2, verdict="T")
    if separator == "larger":
        group["eZones"].append(middle)
    else:
        group[primary if separator == "primary" else separator] = [middle]
    levels = calculate(group, [(11, 100, 110), (41, 100, 110)])
    assert all(row["repeatGroupSourceTime"] is None for row in levels.values())
    assert all(row["visibleFrom"] is None for row in levels.values())


def test_geometry_cap_counts_candles_and_keeps_later_lifecycle(market):
    event, calculate, _, _ = market
    times = tuple([10, 11] + list(range(500, 3001)))
    group = {"eZones": [event(10, 100)], "sZones": [event(11, 105, verdict="T")]}
    level = calculate(group, [(11, 105, 110), (2500, 99, 101)], through=3001, times=times)[10]
    assert level["lineEndTime"] == times[1500]
    assert level["collectedTime"] == 2500


@pytest.mark.parametrize("confirming_verdict", ["T", "F"])
def test_stopall_ordinary_line_requires_the_exact_successor_and_strict_price(market, confirming_verdict):
    event, calculate, price, _ = market
    group = {
        "stopAlls": [
            event(10, 100, number=4),
            event(15, 105, number=6, verdict="T"),
            event(18, 100, number=5, verdict="T"),
            event(20, 102, number=5, verdict=confirming_verdict, decision=23),
        ],
        "sZones": [event(13, 110, verdict="T")],
    }
    raw = [(11, 100, 107), (18, 100, 105)]
    pending = calculate(group, raw, through=23)[10]
    assert pending["activeLineVisibleFrom"] is None
    assert pending["collectedTime"] is None
    level = calculate(group, raw)[10]
    assert (level["visibleFrom"], level["activeLineVisibleFrom"]) == (24, 24)
    assert (level["price"], level["lineEndTime"]) == (price(100), 1510)


@pytest.mark.parametrize("number, primary_price, sweep, confirmed", [
    (1, 103, None, 25),
    (2, 103, None, None),
    (1, 100, None, None),
    (1, 103, 17, None),
])
def test_first_directional_primary_can_confirm_stopall_liquidity(
    market, number, primary_price, sweep, confirmed,
):
    event, calculate, _, primary = market
    group = {
        "stopAlls": [event(10, 100, number=8), event(13, 105, number=2, verdict="T")],
        "sZones": [event(14, 108, verdict="T")],
        primary: [event(20, primary_price, number=number, verdict="T", decision=24)],
    }
    raw = [(11, 100, 107)]
    if sweep is not None:
        raw.append((sweep, 99, 104))
    level = calculate(group, raw)[10]
    assert level["activeLineVisibleFrom"] == confirmed
    assert level["collectedTime"] == sweep


def test_repeated_stopall_clears_the_group_at_the_newest_members_sweep(market):
    event, calculate, price, _ = market
    group = {
        "stopAlls": [
            event(10, 100, number=2),
            event(15, 113, number=1, verdict="T"),
            {**event(20, 110, number=2, decision=23), "trueFalseRepeated": True},
            event(31, 109, number=3, verdict="T", decision=35),
        ],
        "sZones": [event(19, 113, verdict="T")],
    }
    raw = [(11, 100, 112), (21, 110, 113), (31, 109, 112)]
    assert calculate(group, raw, through=23)[10]["activeLineVisibleFrom"] is None
    active = calculate(group, raw, through=30)
    assert list(active) == [10, 20]
    assert [level["price"] for level in active.values()] == [price(100), price(110)]
    assert {level["activeLineVisibleFrom"] for level in active.values()} == {24}
    assert all(level["collectedTime"] is None for level in active.values())
    collected = calculate(group, raw, through=32)
    assert {level["collectedTime"] for level in collected.values()} == {31}
    assert {level["repeatGroupSourceTime"] for level in collected.values()} == {10}
    assert collected[10]["directSweepTime"] is None
    assert collected[20]["directSweepTime"] == 31


def test_repeated_stopall_cannot_start_a_line_after_its_original_group_ends(market):
    event, calculate, _, primary = market
    group = {
        "stopAlls": [
            event(10, 100, number=2),
            event(15, 100, number=4, verdict="T"),
            {**event(20, 105, number=2), "trueFalseRepeated": True},
        ],
        primary: [event(30, 106, number=2, verdict="F")],
    }
    levels = calculate(group, [(11, 100, 111), (21, 105, 110)])
    assert list(levels) == [10]
    assert levels[10]["visibleFrom"] is None
    assert levels[10]["repeatGroupSourceTime"] is None
