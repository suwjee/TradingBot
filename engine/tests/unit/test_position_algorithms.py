"""Exercise each directional position family and its chronology."""
from decimal import Decimal

import pytest

from engine.buy_algorithm import calculate_buy_positions
from engine.sell_algorithm import calculate_sell_positions


@pytest.fixture(params=["buy", "sell"])
def market(request):
    buy = request.param == "buy"
    direction = "bullish" if buy else "bearish"
    primary = "primaryLows" if buy else "primaryHighs"
    calculate = calculate_buy_positions if buy else calculate_sell_positions
    suffix = "B" if buy else "S"

    def price(value):
        value = Decimal(value)
        return str(value if buy else Decimal(300) - value)

    def row(source, value, *, decision=None, number=None, verdict="T", color="red"):
        decision = source if decision is None else decision
        detail = {"color": color} if number is None else {"family": color, "number": number}
        return dict(sourceTime=source, decisionTime=decision, decisionEventTime=decision + 1,
                    price=price(value), trueFalse=verdict, **detail)

    def positions(group, crosses=(), *, through=800, formed=None, entry=120, favorable=(), **options):
        def first_crossing(side, start, level):
            adverse = side == direction
            compare = Decimal.__lt__ if (side == "bullish") else Decimal.__gt__
            return next((time for time, value in (crosses if adverse else favorable)
                         if start <= time < through and compare(Decimal(price(value)), Decimal(level))), None)

        return calculate(group, lambda _: Decimal(price(entry)), first_crossing, timeframe=10,
                         closed_through=through,
                         source_event_at=lambda _, time, __: (formed or {}).get(time, time), **options)

    return primary, suffix, row, positions, price


def test_foundation_f_requires_record_rank_and_unbroken_source(market):
    _, suffix, row, positions, price = market
    group = {
        "eZones": [row(30, 100, number=2),
                   row(100, 95, number=1, verdict="F"),
                   row(150, 90, number=3, verdict="F"),
                   row(200, 80, number=4, verdict="F"),
                   row(300, 75, number=5, verdict="F")],
        "sZones": [row(10, 105), row(50, 102), row(120, 96), row(180, 92),
                   row(240, 84), row(330, 83)],
    }
    crosses = [(90, 99), (155, 89), (280, 79)]
    result = positions(group, crosses)
    assert [(p["type"], p["anchorSourceTime"], p["triggerSourceTime"]) for p in result] == [
        ("1.1" + suffix, 30, 50),
        ("1.2" + suffix, 200, 240),
    ]
    assert [p["stopEventTime"] for p in result] == [90, 280]
    assert result[0]["targetPrice"] == price(200)
    assert [p["type"] for p in positions(group, [(90, 100)])] == ["1.1" + suffix]


def test_stopall_pre_entry_stop_keeps_drawing_and_enables_second_stage(market):
    _, suffix, row, positions, price = market
    group = {
        "stopAlls": [row(30, 100, number=1), row(70, 90, number=2, verdict="F"),
                     row(140, 86, number=3), row(190, 76, number=4, verdict="F")],
        "sZones": [row(50, 110, decision=70), row(90, 110), row(160, 105), row(210, 101)],
    }
    crosses = [(74, 100), (75, 99), (110, 89), (180, 85)]
    result = positions(group, crosses, formed={70: 76})
    assert [(p["type"], p["entryTime"], p["anchorSourceTime"]) for p in result] == [
        ("2.1" + suffix, 70, 30), ("2.2" + suffix, 90, 70),
    ]
    assert result[0]["preEntryStop"] is True
    assert result[0]["stopEventTime"] == 75
    assert result[0]["targetPrice"] == price(200)
    assert not positions(group, crosses, formed={70: 76}, through=79)
    assert [p["type"] for p in positions(group, crosses, formed={70: 74})] == ["2.1" + suffix, "2.2" + suffix]
    assert positions(group, crosses, formed={70: 74})[-1]["anchorSourceTime"] == 190
    assert positions(group, crosses, formed={70: 75})[-1]["anchorSourceTime"] == 70


def test_pre_entry_crossing_keeps_original_stop_when_close_is_beyond_it(market):
    _, suffix, row, positions, price = market
    group = {"stopAlls": [row(30, 100, number=1)],
             "sZones": [row(50, 110, decision=70)]}
    entry, = positions(group, [(75, 98)], entry=98)
    assert (entry["type"], entry["entryPrice"], entry["stopPrice"], entry["targetPrice"]) == (
        "2.1" + suffix, price(98), price(100), price(106),
    )
    assert entry["preEntryStop"] is True


def test_foundation_ends_at_first_stopall(market):
    _, suffix, row, positions, _ = market
    group = {
        "stopAlls": [row(90, 94, number=1)],
        "sZones": [row(30, 100), row(60, 110), row(110, 101), row(140, 105)],
    }
    result = positions(group)
    assert [(p["type"], p["anchorSourceTime"]) for p in result] == [
        ("1.1" + suffix, 30),
        ("2.1" + suffix, 90),
    ]


def test_stopall_first_eligible_t_owner_and_primary_cutoff(market):
    primary, suffix, row, positions, _ = market
    group = {
        "stopAlls": [row(30, 100, number=1), row(50, 95, number=2, verdict="F"),
                     row(90, 85, number=3), row(230, 75, number=1)],
        "sZones": [row(70, 115), row(110, 112), row(250, 110)],
        primary: [row(170, 80, number=2)],
    }
    result = positions(group)
    assert [(p["type"], p["anchorSourceTime"]) for p in result if p["type"].startswith("2.")] == [
        ("2.1" + suffix, 90),
    ]


def test_primary_three_requires_no_primary_one_entry_and_respects_stops(market):
    primary, suffix, row, positions, price = market
    group = {primary: [row(30, 100, number=1), row(100, 90, number=2),
                       row(180, 80, number=3)]}
    result = positions(group, [(170, 88)])
    assert [(p["type"], p["entryTime"], p["stopPrice"]) for p in result] == [
        ("3.3" + suffix, 180, price(80)),
    ]
    assert [p["type"] for p in positions(group)] == ["3.3" + suffix]
    group["sZones"] = [row(60, 100), row(70, 110)]
    assert [p["type"] for p in positions(group) if p["type"].startswith("3.")] == ["3.1" + suffix]
    result = [p for p in positions(group, [(96, 99), (170, 88)]) if p["type"].startswith("3.")]
    assert [p["type"] for p in result] == ["3.1" + suffix, "3.2" + suffix]
    assert result[0]["triggerSourceTime"] == 70


def test_stop_before_s_formation_does_not_draw_or_enable_second_stage(market):
    _, _, row, positions, _ = market
    group = {"stopAlls": [row(30, 100, number=1), row(110, 90, number=2, verdict="F")],
             "sZones": [row(70, 110), row(140, 112)]}
    assert not positions(group, [(60, 99)])


def test_nearest_stopall_owns_s_even_if_its_confirmation_is_later(market):
    _, _, row, positions, _ = market
    group = {
        "stopAlls": [row(30, 100, number=1), row(60, 90, number=2, decision=120, verdict="F")],
        "sZones": [row(90, 115)],
    }
    assert not positions(group, through=105)


def test_first_confirmed_s_supplies_entry_in_source_window(market):
    _, suffix, row, positions, _ = market
    group = {
        "stopAlls": [row(30, 100, number=1)],
        "sZones": [row(60, 110, decision=110), row(80, 112, decision=90)],
    }
    first = positions(group, through=100)
    assert first == positions(group, through=120)
    assert [(p["type"], p["triggerSourceTime"]) for p in first] == [("2.1" + suffix, 80)]


def test_regime_cutoff_caps_pending_confirmation_and_followup_stop(market):
    _, suffix, row, positions, _ = market
    group = {
        "calculationEndTime": 110,
        "stopAlls": [row(30, 100, number=1), row(90, 90, number=2, verdict="F")],
        "sZones": [row(60, 110), row(100, 112, decision=110)],
    }
    result = positions(group, [(115, 99)])
    assert [p["type"] for p in result] == ["2.1" + suffix]
    assert not result[0].get("stopEventTime")


def test_primary_one_can_still_qualify_after_primary_two(market):
    primary, suffix, row, positions, _ = market
    group = {primary: [row(30, 100, number=1), row(100, 101, number=2),
                       row(180, 97, number=3)],
             "sZones": [row(130, 106)]}
    assert [p["type"] for p in positions(group) if p["type"].startswith("3.")] == ["3.1" + suffix]


def test_foundation_liquidity_can_supply_its_own_upgrade(market):
    _, suffix, row, positions, _ = market
    group = {
        "eZones": [row(20, 100, number=1, verdict="F", color="blue"),
                   row(100, 102, number=1, verdict="F")],
        "sZones": [row(60, 105), row(150, 106)],
    }
    liquidity = [{"sourceTime": 20, "visibleFrom": 70, "collectedTime": None,
                  "repeatGroupSourceTime": None}]
    setup, = [p for p in positions(group, liquidity=liquidity) if p["type"] == "1.3" + suffix]
    assert (setup["anchorSourceTime"], setup["triggerSourceTime"]) == (100, 150)
    assert setup["algorithm"].endswith("Foundation_L+1")


def test_foundation_upgrade_can_confirm_before_its_liquidity_origin(market):
    _, suffix, row, positions, _ = market
    group = {
        "eZones": [row(20, 100, number=1, decision=100, verdict="F", color="blue"),
                   row(90, 102, number=1, verdict="F")],
        "sZones": [row(60, 105, decision=70), row(150, 106)],
    }
    liquidity = [{"sourceTime": 20, "visibleFrom": 110, "collectedTime": None,
                  "repeatGroupSourceTime": None}]
    setup, = [p for p in positions(group, liquidity=liquidity) if p["type"] == "1.3" + suffix]
    assert (setup["anchorSourceTime"], setup["triggerSourceTime"]) == (90, 150)


def test_foundation_uses_the_first_available_upgrade(market):
    _, suffix, row, positions, _ = market
    group = {
        "eZones": [row(20, 100, number=1, verdict="F", color="blue"),
                   row(70, 102, number=2, verdict="F", color="blue")],
        "sZones": [row(40, 105, color="blue"), row(60, 106, decision=150), row(110, 108)],
    }
    liquidity = [{"sourceTime": 20, "visibleFrom": 50, "collectedTime": None,
                  "repeatGroupSourceTime": None}]
    setup, = [p for p in positions(group, liquidity=liquidity) if p["type"] == "1.3" + suffix]
    assert (setup["anchorSourceTime"], setup["triggerSourceTime"]) == (70, 110)


def test_replacement_liquidity_sweep_rejects_the_old_line(market):
    _, suffix, row, positions, _ = market
    group = {
        "eZones": [row(20, 100, number=1, verdict="F"),
                   row(60, 110, number=1, verdict="F"),
                   row(90, 105, number=2, verdict="F"),
                   row(120, 107, number=3, verdict="F")],
        "sZones": [row(160, 115)],
    }
    liquidity = [{"sourceTime": 20, "visibleFrom": 40, "collectedTime": None,
                  "repeatGroupSourceTime": 20},
                 {"sourceTime": 60, "visibleFrom": 70, "collectedTime": 90,
                  "repeatGroupSourceTime": 20}]
    assert not [p for p in positions(group, [(90, 105)], liquidity=liquidity)
                if p["type"] == "1.3" + suffix]


def test_stopall_breakout_freezes_ceiling_and_accepts_multiple_later_owners(market):
    _, suffix, row, positions, price = market
    group = {
        "stopAlls": [row(30, 100, number=1), row(100, 94, number=4, verdict="F"),
                     row(170, 90, number=5), row(230, 105, number=1),
                     row(280, 104, number=5), row(330, 98, number=6),
                     row(400, 96, number=7, verdict="F")],
        "sZones": [row(60, 105), row(130, 101), row(300, 112),
                   row(355, 108), row(430, 104)],
    }
    annotations = {}
    def extreme(start, end):
        assert (start, end) == (0, 160)
        return 13, Decimal(price(130))

    result = positions(group, [(90, 99), (160, 93)], favorable=[(190, 130), (205, 132)],
                       favorable_extreme=extreme, position_annotations=annotations)
    assert [p["anchorSourceTime"] for p in result if p["type"] == "2.3" + suffix] == [330, 400]
    assert annotations["positionBreakout"] == {
        "sourceTime": 13, "price": price(130), "endTime": 205, "breakTime": 205,
        "stopAllCeiling": 5, "ineligibleStopAllSourceTimes": [230, 280],
    }
