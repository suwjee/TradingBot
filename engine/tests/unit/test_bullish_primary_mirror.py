"""Approved bullish primary rules and exact directional reflection."""
from dataclasses import replace
from decimal import Decimal
from types import SimpleNamespace as NS

from test_pl_ph_detector import fixture, initial, order
from reaction_engine import MarketChronology
import PL_PH_detector as primary
import pytest


def mirror_values(values):
    original, s_zones, e_zones, stopalls = values
    rows = [NS(**{**vars(row), "open": -row.open, "high": -row.low,
                  "low": -row.high, "close": -row.close}) for row in original.candles]
    return MarketChronology(rows, rows, 30), s_zones, e_zones, stopalls


def run_bullish(values, choices):
    chronology = values[0]
    def resolve(kind, number, index, event):
        return [order(chronology, index, *args) for args in choices.get((kind, index), [])]
    return primary.detect_bullish(*values, resolve)


@pytest.mark.parametrize("direction", ["bearish", "bullish"])
@pytest.mark.parametrize("reference_number", [3, 5])
def test_qualified_first_primary_uses_the_earliest_eligible_order_stop(direction, reference_number):
    values = fixture(initial())
    values[3][-1].number = reference_number
    if direction == "bullish":
        values = mirror_values(values)
    market = values[0]
    kind = "PH" if direction == "bearish" else "PL"
    early_stop = replace(order(market, 5, 10), stop_level=Decimal("98.250"))
    formed_first = order(market, 4, 12, "reset-leg")
    stopped_before_break = order(market, 3, 7)
    predates_reference = order(market, 0, 9)
    native = [formed_first, stopped_before_break, predates_reference, early_stop]
    detect = primary.detect_bearish if direction == "bearish" else primary.detect_bullish

    def orders(requested_kind, number, gate, event):
        assert (requested_kind, number, gate, event) == (kind, 1, 8, market.times[8])
        return native

    result = detect(*values, orders)
    points = result.highs if direction == "bearish" else result.lows
    assert [(p.kind, p.number, p.source_index, p.decision_index) for p in points] == [(kind, 1, 9, 10)]
    assert points[0].price == (Decimal("110") if direction == "bearish" else Decimal("-110"))
    assert points[0].order == early_stop
    assert result.mbl.second_behavior_index == 5


@pytest.mark.parametrize("direction", ["bearish", "bullish"])
@pytest.mark.parametrize("occurrences", [0, 1])
def test_reference_break_and_order_stop_require_two_dominant_occurrences(direction, occurrences):
    market, _, _, stopalls = fixture(initial())
    stopalls[-1].number = 5
    e_zones = [NS(source_index=5, source_time=market.times[5],
                  decision_event_time=market.times[5], family="red", number=3)][:occurrences]
    values = (market, [], e_zones, stopalls)
    if direction == "bullish":
        values = mirror_values(values)
    kind = "PH" if direction == "bearish" else "PL"
    detect = primary.detect_bearish if direction == "bearish" else primary.detect_bullish

    def orders(requested_kind, number, gate, event):
        assert (requested_kind, number, gate, event) == (kind, 1, 8, market.times[8])
        return [order(market, gate, 10)]

    result = detect(*values, orders)
    assert result.status == "waiting-for-matching-behaviors"
    assert not result.highs and not result.lows and not result.cycles


@pytest.mark.parametrize("direction", ["bearish", "bullish"])
@pytest.mark.parametrize("mbl_cross", [15, 17, 18])
def test_final_second_point_waits_for_third_confirmation_and_then_its_stop(direction, mbl_cross):
    values = fixture(initial({
        12: ("111", "90"), 13: ("120", "90"), 16: ("121", "90"),
        mbl_cross: ("99", "79"), 21: ("121", "90"), 22: ("122", "90"),
    }))
    kind = "PH" if direction == "bearish" else "PL"
    if direction == "bullish":
        values = mirror_values(values)
    market = values[0]
    detect = primary.detect_bearish if direction == "bearish" else primary.detect_bullish

    def orders(requested_kind, number, gate, event):
        stops = {8: 10, 12: 14, 16: 18}
        return [order(market, gate, stops[gate])] if requested_kind == kind and gate in stops else []

    result = detect(*values, orders)
    points = result.highs if direction == "bearish" else result.lows
    assert [(p.number, p.trigger_index, p.source_index, p.decision_index) for p in points] == [
        (1, 8, 9, 10), (2, 12, 13, 14), (3, 16, 16, 18),
    ]
    assert result.transition.point.source_index == 16
    assert result.transition.event_time == market.times[22]


def test_bullish_stopall_low_break_selects_minimum_pl_and_fixed_maximum_mbl():
    values = mirror_values(fixture(initial()))
    result = run_bullish(values, {("PL", 8): [(10,)]})
    assert result.direction == "bullish"
    assert [(p.kind, p.number, p.source_index, p.decision_index, p.price)
            for p in result.lows] == [("PL", 1, 9, 10, Decimal("-110"))]
    assert (result.mbl.source_index, result.mbl.price) == (7, Decimal("-80"))
    assert len(list(primary.formed_matching_legs(result, through_index=10))) == 1
    assert list(primary.formed_matching_legs(result, through_index=9)) == []


def test_bullish_reference_equality_does_not_activate_a_cycle():
    values = mirror_values(fixture({8: ("100", "80")}))
    assert run_bullish(values, {}).mbl is None


def test_bullish_secondary_ph_uses_its_own_break_to_order_stop_maximum():
    values = mirror_values(fixture(initial({12: ("100", "79"), 13: ("99", "70")})))
    result = run_bullish(values, {("PL", 8): [(10,)], ("PH", 12): [(15,)]})
    assert [(p.kind, p.number, p.source_index, p.price) for p in result.highs] == [
        ("PH", 1, 13, Decimal("-70"))]


def test_bullish_third_pl_stop_reverses_all_cycles_without_pl4():
    values = mirror_values(fixture(initial({12: ("111", "90"), 13: ("120", "90"),
        16: ("121", "90"), 17: ("130", "90"), 20: ("131", "90")})))
    result = run_bullish(values, {("PL", 8): [(10,)], ("PL", 12): [(14,)],
                                ("PL", 16): [(18,)], ("PL", 20): [(22,)]})
    assert [point.number for point in result.lows] == [1, 2, 3]
    assert result.transition.index == 20
    assert result.transition.level == Decimal("-130")
    assert result.transition.target_direction == "bearish"
    assert result.transition.high.kind == "PL"
    assert result.status == "reversed-to-bearish"


def test_bullish_equal_pl3_low_does_not_reverse():
    values = mirror_values(fixture(initial({12: ("111", "90"), 13: ("120", "90"),
        16: ("121", "90"), 17: ("130", "90"), 20: ("130", "90")})))
    result = run_bullish(values, {("PL", 8): [(10,)], ("PL", 12): [(14,)], ("PL", 16): [(18,)]})
    assert result.transition is None


def test_lower_physical_pl_continues_final_number_after_local_reset():
    from test_primary_high_numbering import high
    lows = [replace(high(2, 5, 8, "110", "first"), kind="PL", price=Decimal("-110")),
            replace(high(1, 9, 12, "120", "second"), kind="PL", price=Decimal("-120"))]
    result = NS(lows=lows, cycles=[])
    assert [p.number for p in primary.resolve_primary_lows(result, through_index=12)] == [2, 3]
    assert [p.number for p in primary.resolve_primary_lows(result, through_index=10)] == [2]


def test_bullish_mirror_retains_real_order_prices_and_physical_provenance():
    values = mirror_values(fixture(initial()))
    native = replace(order(values[0], 8, 10, direction="bearish"),
                     stop_level=Decimal("-77"), box_top=Decimal("-70"),
                     box_bottom=Decimal("-100"),
                     audit_causes=({"kind": "parent-stop", "parent": "S", "price": "-77"},))
    result = primary.detect_bullish(*values, lambda *args: [native])
    actual = result.lows[0].order
    assert actual == native
    assert native.audit_causes[0]["price"] == "-77"


def test_bullish_stopall_ownership_is_promoted_only_by_confirmed_primary_pl():
    values = mirror_values(fixture(initial()))
    result = run_bullish(values, {("PL", 8): [(10,)]})
    source = result.lows[0]
    stop = NS(source_index=source.source_index, source_time=source.source_time)
    assert primary.resolve_stopall_ownership([stop], result, through_index=9) == [stop]
    assert primary.resolve_stopall_ownership([stop], result, through_index=10) == []


def test_bullish_primary_native_gate_admits_older_first_and_joint_confirmation():
    from test_order_audit_lifecycle_contracts import detector_state, moment
    from test_pl_ph_detector import accepted_order
    service, _, physical = detector_state("bullish")
    resolver = primary.NativePrimaryOrders(service.chronology,
        {"bullish": {"OrderAudit": [accepted_order(service, physical)]}}, direction="bullish")
    assert len(resolver("PL", 1, 6, moment(190))) == 1
    assert resolver("PL", 1, 6, moment(191)) == []


def test_bullish_secondary_ph_keeps_strict_first_gate_and_first_direct_a_lock():
    from test_order_audit_lifecycle_contracts import detector_state, moment
    from test_pl_ph_detector import accepted_order
    service, _, physical = detector_state("bearish")
    first = accepted_order(service, physical)
    resolver = primary.NativePrimaryOrders(service.chronology,
        {"bearish": {"OrderAudit": [first]}}, direction="bullish")
    assert resolver("PH", 1, 6, moment(190)) == []
    first["crossed"] = None
    later = accepted_order(service, replace(physical, first_idx=6))
    resolver.groups["bearish"]["OrderAudit"].append(later)
    assert resolver("PH", 1, 4, moment(125)) == []


@pytest.mark.parametrize("direction", ("bearish", "bullish"))
def test_ranked_native_stop_view_matches_complete_audit_races(direction):
    from test_order_audit_lifecycle_contracts import detector_state, moment
    from test_pl_ph_detector import accepted_order
    other = "bullish" if direction == "bearish" else "bearish"
    service, _, physical = detector_state(direction)
    other_service, _, other_physical = detector_state(other)
    groups = {}
    for owner, detector, reaction in ((direction, service, physical), (other, other_service, other_physical)):
        native = accepted_order(detector, reaction)
        # Keep the first direct Order locked even when it is open.
        native["crossed"] = None
        clock = moment(230)
        later = accepted_order(detector, replace(reaction, first_idx=6))
        later["crossed"] = (7, moment(210), clock)
        reset = accepted_order(detector, replace(reaction, first_idx=4), "reset-leg")
        reset["crossed"] = (7, moment(210), clock)
        overlap = accepted_order(detector, replace(reaction, first_idx=7), "reset-leg")
        overlap["crossed"] = (7, moment(210), clock)
        groups[owner] = {"OrderAudit": [later, native, reset, overlap]}
    resolver = primary.NativePrimaryOrders(service.chronology, groups, direction=direction)
    kind = "PH" if direction == "bearish" else "PL"
    secondary = "PL" if kind == "PH" else "PH"
    ranking = lambda order: (order.stop_event_time, -order.first_index, order.break_index)
    for probe in (125, 190, 195, 230):
        for gate in (4, 6, 8):
            event = moment(probe)
            reference = moment(125)
            first = sorted(resolver.first_primary_orders(kind, gate, event, reference), key=ranking)
            assert list(resolver.orders_by_stop(kind, gate, event, reference)) == first
            for point_kind in (kind, secondary):
                expected = sorted(resolver(point_kind, 2, gate, event), key=ranking)
                assert list(resolver.orders_by_stop(point_kind, gate, event, None)) == expected
    # PH/PL commitment replaces the native audit list, so no old ranked row survives.
    groups[direction]["OrderAudit"] = []
    assert list(resolver.orders_by_stop(kind, 4, moment(125), None)) == []


def test_native_pl_continuation_exposes_reset_leg_order_for_the_primary_gate():
    from test_order_audit_lifecycle_contracts import detector_state, moment
    from test_pl_ph_detector import accepted_order
    service, _, physical = detector_state("bullish")
    resolver = primary.NativePrimaryOrders(service.chronology,
        {"bullish": {"OrderAudit": [accepted_order(service, physical, "reset-leg")]}},
        direction="bullish")
    assert resolver("PL", 2, 4, moment(125))[0].causes == ("reset-leg",)
    assert resolver("PL", 1, 4, moment(125))[0].causes == ("reset-leg",)


@pytest.mark.parametrize("direction,kind", [("bearish", "PH"), ("bullish", "PL")])
def test_first_primary_ledger_admits_an_earlier_order_only_while_it_remains_open(direction, kind):
    from test_order_audit_lifecycle_contracts import detector_state, moment
    from test_pl_ph_detector import accepted_order
    service, _, physical = detector_state(direction)
    resolver = primary.NativePrimaryOrders(service.chronology,
        {direction: {"OrderAudit": [accepted_order(service, physical, "reset-leg")]}},
        direction=direction)
    selected, = resolver.first_primary_orders(kind, 6, moment(195), moment(125))
    assert selected.confirmation_event_time == moment(190)
    assert selected.stop_event_time == moment(215)
    assert selected.direction == service.order_direction
    assert (selected.first_index, selected.break_index) == (5, 6)
    assert not resolver.first_primary_orders(kind, 7, moment(215), moment(125))
    assert not resolver.first_primary_orders(kind, 6, moment(195), moment(191))
    assert not resolver(kind, 2, 6, moment(195))


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_numbered_continuations_choose_first_canonical_order_stop_from_trigger_candle(direction):
    values = fixture(initial({12: ("111", "90"), 13: ("120", "90"),
                              18: ("121", "90"), 19: ("130", "90"), 20: ("130", "90")}))
    market = values[0]
    initial_order = order(market, 8, 10)
    old_first = replace(order(market, 11, 13), first_index=11)
    audit_only = replace(order(market, 11, 13), reaction_number=0)
    second_order = replace(order(market, 11, 14, "reset-leg"), box_top=Decimal("109"))
    third_order = replace(order(market, 18, 20, "reset-leg"), box_top=Decimal("120"))
    by_gate = {8: [initial_order],
               12: [old_first, audit_only, order(market, 12, 16), second_order],
               18: [order(market, 18, 21), third_order]}

    def resolve(kind, number, gate, event):
        candidates = by_gate.get(gate, [])
        if direction == "bearish":
            return candidates
        return [replace(item, direction="bearish", box_top=None,
                        box_bottom=item.box_top.copy_negate() if item.box_top is not None else None)
                for item in candidates]

    if direction == "bullish":
        points = primary.detect_bullish(*mirror_values(values), resolve).lows
    else:
        points = primary.detect_bearish(*values, resolve).highs
    assert [(point.number, point.source_index, point.decision_index) for point in points] == [
        (1, 9, 10), (2, 13, 14), (3, 19, 20),
    ]
    assert [point.order.causes for point in points[1:]] == [("reset-leg",)] * 2
    assert [point.order.first_index for point in points[1:]] == [12, 19]


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_local_reset_cannot_skip_the_final_number_two_order_gate(direction):
    values = fixture(initial({12: ("99", "79"), 13: ("99", "70"),
                              16: ("111", "90"), 18: ("120", "90")}))
    market = values[0]
    directional = "PL" if direction == "bullish" else "PH"

    def resolve(kind, number, gate, event):
        if gate == 8:
            return [order(market, 8, 10)]
        if gate == 12:
            return [order(market, 12, 14, "reset-leg")]
        if gate == 16:
            return [replace(order(market, 15, 17), reaction_number=0),
                    order(market, 17, 19, "reset-leg")]
        return []

    if direction == "bullish":
        result = primary.detect_bullish(*mirror_values(values), resolve)
        points = primary.resolve_primary_lows(result, through_index=31)
    else:
        result = primary.detect_bearish(*values, resolve)
        points = primary.resolve_primary_highs(result, through_index=31)
    assert [(point.kind, point.number, point.source_index, point.decision_index)
            for point in points] == [(directional, 1, 9, 10), (directional, 2, 18, 19)]


@pytest.mark.parametrize("changes,choices", [
    (initial({6: ("99", "80"), 10: ("110", "90")}), {("PH", 8): [(11,)]}),
    (initial({12: ("99", "79"), 13: ("99", "70")}),
        {("PH", 8): [(10,)], ("PL", 12): [(15, "reset-leg")]}),
    (initial({12: ("111", "90"), 14: ("111", "79"), 15: ("99", "60")}),
        {("PH", 8): [(10,)], ("PH", 12): [(16,)], ("PL", 14): [(17, "reset-leg")]}),
    (initial({12: ("99", "79"), 13: ("99", "70"), 16: ("111", "90"),
              17: ("115", "90"), 20: ("99", "69"), 21: ("99", "60")}),
        {("PH", 8): [(10,)], ("PL", 12): [(14,)],
         ("PH", 16): [(18,)], ("PL", 20): [(22,)]}),
])
def test_primary_mirror_preserves_decisions_cancellations_and_source_ownership(changes, choices):
    from test_pl_ph_detector import run
    values = fixture(changes)
    bearish = run(values, choices)
    mirrored_choices = {("PL" if kind == "PH" else "PH", gate): rows
                        for (kind, gate), rows in choices.items()}
    bullish = run_bullish(mirror_values(values), mirrored_choices)
    for original, mirrored in ((bearish.highs, bullish.lows), (bearish.lows, bullish.highs)):
        assert [(p.number, p.source_index, p.trigger_index, p.decision_index, p.price)
                for p in original] == [
            (p.number, p.source_index, p.trigger_index, p.decision_index, p.price.copy_negate())
            for p in mirrored]
    assert bearish.mbl.source_index == bullish.mbl.source_index
    assert bearish.mbl.price == bullish.mbl.price.copy_negate()


def test_reflection_preserves_long_decimal_lexemes_under_a_small_context():
    from decimal import localcontext
    values = mirror_values(fixture(initial()))
    exact = Decimal("-110.123456789012345678901234567890")
    values[0].candles[9].low = exact
    # Rebuild the authoritative original index after the fixture change.
    values = (MarketChronology(values[0].candles, values[0].candles, 30), *values[1:])
    with localcontext() as context:
        context.prec = 8
        result = run_bullish(values, {("PL", 8): [(10,)]})
    assert result.lows[0].price == exact
@pytest.mark.parametrize("bearish", [False, True])
def test_extended_primary_chain_stays_independent_of_later_analysis(bearish):
    from datetime import datetime, timedelta

    base = datetime(2026, 12, 1)
    times = [base + timedelta(seconds=index * 30) for index in range(12)]
    # A strict breakout at 7 opens the second race after the first low at 3.
    lows = [8, 8, 7, 5, 6, 6, 5, 4, 3, 4, 4, 4]
    highs = [8, 8, 8, 7, 8, 10, 8, 6, 6, 8, 10, 10]
    rows = [NS(index=index, timestamp=time, low=Decimal(-high if bearish else low),
               high=Decimal(-low if bearish else high))
            for index, (time, low, high) in enumerate(zip(times, lows, highs))]
    market = MarketChronology(rows, rows, 30)
    market_confirmation = lambda _direction, reaction: times[reaction.break_idx]
    market = NS(candles=rows, times=times, seconds=rows, second_times=times,
                lower_index=market.lower_index, main_index=market.main_index,
                reaction_confirmation=market_confirmation)
    detector = NS(opposite_reactions=[NS(first_idx=2, break_idx=2), NS(first_idx=8, break_idx=9)],
                  order_direction="bullish" if bearish else "bearish",
                  order_stop=lambda *_: (Decimal(-9 if bearish else 9), 0, times[0]))
    transition = NS(target_direction="bullish" if bearish else "bearish", index=2, event_time=times[2])
    expected = [(3, Decimal(-5 if bearish else 5), 5, times[5]),
                (8, Decimal(-3 if bearish else 3), 10, times[10])]
    before_second_stop = list(primary.extended_primary_points(market, detector, transition, through_index=9))
    completed = list(primary.extended_primary_points(market, detector, transition, through_index=11))
    assert before_second_stop == completed[:1]
    assert [point[:4] for point in completed] == expected
    for number, (*_, order) in enumerate(completed, 1):
        assert order == (number, detector.opposite_reactions[number - 1], detector.order_stop())
