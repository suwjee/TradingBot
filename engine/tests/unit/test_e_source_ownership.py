"""Accepted E sources cannot reopen provisional S roots or creator causes.

These artificial state regressions exercise real production reconciliation and
physical Order audit owners; they are independent of any market timestamp.
"""
from dataclasses import replace
from decimal import Decimal

import pytest

from test_order_audit_lifecycle_contracts import (
    EZoneDetector, MarketChronology, candidate, detector_state, moment,
    parent_causes, s_zone,
)
from e_zone_detector import LiveEContinuation
from lifecycle_engine import (
    consumed_s_evidence_after_larger_stop, finalize_behavior_visibility,
    s_zones_for_module_engines, sequence_priority,
)
from order_audit_engine import OrderBResetLeg, PostBehaviorStop


def lineages(direction, red_source=120):
    detector, parent, _physical = detector_state(direction)
    first = detector._zone("blue", 1, "S", parent, moment(125))
    assert first is not None and first.source_time == moment(120)
    red = replace(s_zone(direction, source=red_source, decision=215),
                  color="red", a_source_time=moment(90))
    independent_s = replace(s_zone(direction, source=180, decision=200),
                            a_source_time=moment(150))
    detector.s_zones = [parent, red, independent_s]
    independent = replace(
        first, parent_source_index=6, parent_source_time=moment(180),
        parent_price=independent_s.price, parent_stop_event_time=moment(205),
        source_index=7, source_time=moment(210), price=Decimal("110"),
        decision_index=8, decision_time=moment(240), decision_event_time=moment(245),
    )
    child_price = Decimal("90" if direction == "bullish" else "130")
    child = replace(
        first, parent_type="E", number=2,
        parent_source_index=first.source_index, parent_source_time=first.source_time,
        parent_price=first.price, parent_stop_event_time=moment(270),
        source_index=10, source_time=moment(300), price=child_price,
        decision_index=11, decision_time=moment(330), decision_event_time=moment(335),
    )
    secondary_child = replace(
        child, parent_source_index=independent.source_index,
        parent_source_time=independent.source_time, parent_price=independent.price,
        parent_stop_event_time=moment(300),
    )
    competing_red = replace(
        child, family="red", number=1, parent_type="S",
        parent_source_index=red.source_index, parent_source_time=red.source_time,
    )
    return detector, [first, child, competing_red, independent, secondary_child]


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_same_source_s_cannot_replace_accepted_blue_e_continuation(direction):
    detector, candidates = lineages(direction)
    result = detector._reconcile_candidate_chains(candidates)
    final = next(zone for zone in result if zone.source_time == moment(300))
    assert (final.family, final.number, final.parent_type) == ("blue", 2, "E")
    assert [(zone.source_time, zone.family, zone.number) for zone in result[:-1]] == [
        (moment(120), "blue", 1), (moment(210), "blue", 1),
    ]


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_distinct_source_red_s_retains_its_existing_precedence(direction):
    detector, candidates = lineages(direction, red_source=150)
    final = detector._reconcile_candidate_chains(candidates)[-1]
    assert (final.family, final.number, final.parent_type) == ("red", 1, "S")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_unaccepted_e_candidate_does_not_take_source_ownership_from_s(direction):
    detector, candidates = lineages(direction)
    first = candidates[0]
    detector.invalid_s_root_identities.add((first.parent_source_time, first.parent_source_index))
    final = detector._reconcile_candidate_chains(candidates)[-1]
    assert (final.family, final.number, final.parent_type) == ("red", 1, "S")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_e_owned_s_cannot_veto_another_accepted_e_parent(direction):
    detector, candidates = lineages(direction, red_source=210)
    final = detector._reconcile_candidate_chains(candidates)[-1]
    assert (final.family, final.number, final.parent_source_time) == ("blue", 2, moment(120))


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_reconciliation_recomputes_source_ownership_from_current_acceptance(direction):
    detector, candidates = lineages(direction)
    detector._reconcile_candidate_chains(candidates)
    first = candidates[0]
    detector.invalid_s_root_identities.add((first.parent_source_time, first.parent_source_index))
    final = detector._reconcile_candidate_chains(candidates)[-1]
    assert (final.family, final.number, final.parent_type) == ("red", 1, "S")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("reverse", [False, True])
def test_restoring_independent_roots_cannot_revive_a_newly_e_owned_s(direction, reverse):
    detector, candidates = lineages(direction)
    first, _child, red_root = candidates[:3]
    detector._last_candidate_zones = [red_root, first] if reverse else [first, red_root]
    restored = detector.restore_independent_s_roots([])
    assert [(zone.source_time, zone.family, zone.number) for zone in restored] == [
        (moment(120), "blue", 1),
    ]


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_same_source_s_evidence_cannot_reopen_consumed_continuation(direction):
    detector, parent, _physical = detector_state(direction)
    owner = detector._zone("blue", 1, "S", parent, moment(125))
    assert owner is not None
    owner = replace(owner, source_time=parent.source_time, source_index=parent.source_index)
    assert detector.continuation_chain_from_s(owner, parent) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("operation", ["replacement", "restoration"])
def test_external_acceptance_blocks_later_same_source_s_evidence(direction, operation):
    initial, parent, _physical = detector_state(direction)
    lower = list(initial.chronology.seconds)
    for time in [250, 275]:
        cross_low = (time == 250) == (direction == "bullish")
        lower[time] = replace(lower[time],
                              low=Decimal("99" if cross_low else "100"),
                              high=Decimal("120" if cross_low else "121"))
    later_s = s_zone(direction, source=120, decision=180)
    detector = EZoneDetector(
        direction, [], [candidate(5, 6), candidate(7, 8)], [parent, later_s], [],
        MarketChronology(initial.chronology.candles, lower, 30),
        sequence_priority=sequence_priority,
    )
    template = detector._zone("blue", 1, "S", parent, moment(125))
    assert template is not None
    first_owner = replace(template, source_index=0, source_time=moment(0),
                          decision_event_time=moment(100))
    second_owner = replace(template, family="red", source_index=1,
                           source_time=moment(30), decision_event_time=moment(100))
    late_child = replace(template, parent_type="E", parent_source_index=0,
                         parent_source_time=moment(0), source_index=10,
                         source_time=moment(300), decision_event_time=moment(330))
    base = detector.rebuild_accepted_order_audit([first_owner, second_owner, late_child])
    if operation == "replacement":
        continuation = detector.continuation_chain_from_s(first_owner, parent)
        assert continuation and continuation[0].source_time == moment(120)
        selected = detector.replace_with_earlier_continuation(base, first_owner, continuation)
    else:
        detector._last_candidate_zones = [template]
        selected = detector.restore_independent_s_roots(base)
    assert any(item.source_time == later_s.source_time for item in selected)
    assert detector.continuation_chain_from_s(second_owner, later_s) == []


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("creation", ["none", "a", "reset-leg"])
def test_e_continuation_requires_an_independent_cause_after_s_loses_source(direction, creation):
    initial, parent, _physical = detector_state(direction)
    lower = list(initial.chronology.seconds)
    for time in [230, 250, 275]:
        cross_low = (time != 275) == (direction == "bullish")
        lower[time] = replace(lower[time],
                              low=Decimal("99" if cross_low else "100"),
                              high=Decimal("120" if cross_low else "121"))
    detector = EZoneDetector(
        direction, [], [candidate(5, 6), candidate(6, 8)],
        [parent, s_zone(direction, source=120, decision=180)], [],
        MarketChronology(initial.chronology.candles, lower, 30),
        sequence_priority=sequence_priority,
    )
    physical = detector.opposite_reactions[1]
    if creation == "a":
        level, source_index, source_time = detector._order_stop(2, physical, moment(250))
        detector.initial_order_audit[(6, 8)] = {
            "reaction_number": 2, "reaction": physical, "confirmation_time": moment(250),
            "stop_level": level, "stop_source_index": source_index, "stop_source_time": source_time,
            "a_source_time": moment(150), "a_stop_event_time": moment(175),
        }
    elif creation == "reset-leg":
        detector.order_b_legs = (replace(reset_leg(direction, physical),
                                          physical_confirmation_time=moment(250)),)
    accepted = detector.detect()
    assert {(zone.order_first_index, zone.order_break_index) for zone in accepted} <= set(detector.order_audit)
    if creation == "none":
        assert [(zone.source_time, zone.family, zone.number) for zone in accepted] == [
            (moment(120), "blue", 1),
        ]
        assert (6, 8) not in detector.order_audit
    else:
        assert any(zone.source_time == moment(210) for zone in accepted)
        entry = detector.order_audit[(6, 8)]
        assert entry["reaction"] is physical
        assert not any(cause[1] == "S" for cause in entry["causes"])
        if creation == "a":
            assert any(cause[1] == "A" for cause in entry["causes"])
        else:
            assert entry["order_b_causes"]


def alternative_order_state(direction, moved_source=False, live=None):
    initial, parent, _physical = detector_state(direction)
    lower = list(initial.chronology.seconds)
    for time, low, high in [(245, "98", "120"), (280, "98", "120"),
                            (310, "97", "120"), (305, "100", "122"),
                            (335, "100", "123")]:
        if direction == "bearish":
            low, high = str(Decimal(220) - Decimal(high)), str(Decimal(220) - Decimal(low))
        lower[time] = replace(lower[time], low=Decimal(low), high=Decimal(high))
    if moved_source:
        lower[340] = replace(lower[340], **{
            "low" if direction == "bullish" else "high": Decimal("96" if direction == "bullish" else "124"),
        })
    main = [replace(candle, low=min(row.low for row in lower[index * 30:(index + 1) * 30]),
                    high=max(row.high for row in lower[index * 30:(index + 1) * 30]))
            for index, candle in enumerate(initial.chronology.candles)]
    field = "box_bottom" if direction == "bullish" else "box_top"
    physical = [candidate(5, 6),
                replace(candidate(6, 9), **{field: Decimal("99" if direction == "bullish" else "121")}),
                replace(candidate(8, 10), **{field: Decimal("98" if direction == "bullish" else "122")})]
    chronology = MarketChronology(main, lower, 30)
    if live is not None:
        live.advance(chronology, first_dirty_main=0)
    detector = EZoneDetector(direction, [], physical,
                            [parent, s_zone(direction, source=120, decision=180)], [],
                            chronology, sequence_priority=sequence_priority,
                            live_continuation=live, live_scope=("alternative-order",))
    return detector, parent


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("moved_source", [False, True])
def test_invalid_creator_reselects_the_next_native_order_without_losing_e(direction, moved_source):
    detector, _parent = alternative_order_state(direction, moved_source)
    accepted = detector.detect()
    assert accepted[0].source_time == moment(120)
    final = accepted[-1]
    assert final.source_time == moment(330 if moved_source else 300)
    assert (final.order_first_index, final.order_break_index) == (8, 10)
    assert final.family == "blue" and final.number == 2
    assert {(zone.order_first_index, zone.order_break_index) for zone in accepted} <= set(detector.order_audit)


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_consumed_s_recursion_reselects_after_its_new_e_disowns_a_creator(direction):
    detector, parent = alternative_order_state(direction)
    detector._discover_candidate_chains()
    template = detector._zone("blue", 1, "S", parent, moment(125))
    assert template is not None
    owner = replace(template, source_index=0, source_time=moment(0), decision_event_time=moment(100))
    detector.rebuild_accepted_order_audit([owner])
    continuation = detector.continuation_chain_from_s(owner, parent)
    assert continuation[0].source_time == moment(120)
    assert continuation[-1].source_time == moment(300)
    assert (continuation[-1].order_first_index, continuation[-1].order_break_index) == (8, 10)
    assert not any((zone.order_first_index, zone.order_break_index) == (6, 9) for zone in continuation)


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("use_live", [False, True])
def test_stopped_red_s_seeds_only_red_e_descendants(direction, use_live):
    live = LiveEContinuation() if use_live else None
    detector, parent = alternative_order_state(direction, live=live)
    red = replace(parent, color="red", formation_type="simple")
    detector.s_zones[0] = red

    root, child = detector.detect()

    assert (root.family, root.number, root.parent_type) == ("red", 1, "S")
    assert (root.parent_source_time, root.parent_stop_event_time) == (red.source_time, moment(125))
    assert (child.family, child.number, child.parent_type) == ("red", 2, "E")
    assert (child.parent_source_time, child.parent_source_index) == (root.source_time, root.source_index)
    assert (root.order_first_index, root.order_break_index) == (5, 6)
    assert (child.order_first_index, child.order_break_index) == (8, 10)
    assert detector.restore_independent_s_roots([root, child]) == [root, child]


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize(("owner_family", "s_color", "consumed"), [
    ("blue", "blue", True), ("red", "red", True), ("red", "blue", True),
    ("blue", "red", False),
])
def test_e_lineage_only_restores_an_independent_s_parent(direction, owner_family, s_color, consumed):
    detector, parent, _physical = detector_state(direction)
    parent = replace(parent, a_source_index=1, a_source_time=moment(30))
    if s_color == "red":
        parent = replace(parent, color="red", formation_type="simple")
    independent = detector._zone(s_color, 1, "S", parent, moment(125))
    assert independent is not None
    former_owner = replace(
        independent, family=owner_family, parent_source_index=-1, parent_source_time=moment(-30),
        parent_stop_index=0, parent_stop_time=moment(0), parent_stop_event_time=moment(0),
        source_index=0, source_time=moment(0),
        price=Decimal("102" if direction == "bullish" else "118"),
        decision_index=0, decision_time=moment(0), decision_event_time=moment(15),
    )
    candles = list(detector.chronology.candles)
    close = Decimal("108" if direction == "bullish" else "112")
    candles[parent.source_index] = replace(candles[parent.source_index], close=close)

    def find_stop(item):
        return moment(25) if item is former_owner else None

    accepted_s = s_zones_for_module_engines([parent], [former_owner], direction)
    assert accepted_s == ([] if consumed else [parent])
    evidence = consumed_s_evidence_after_larger_stop(
        [parent], accepted_s, [former_owner], direction, find_stop, candles,
    )
    assert evidence == ([(parent, former_owner)] if consumed else [])
    continuation = detector.continuation_chain_from_s(former_owner, parent)
    assert bool(continuation) is consumed
    if consumed:
        # A tie in the source Close or a parent A starting on the exact E
        # stop must not advance the prior E chain.
        source = candles[parent.source_index]
        candles[parent.source_index] = replace(source, close=candles[0].close)
        assert not consumed_s_evidence_after_larger_stop(
            [parent], [], [former_owner], direction, find_stop, candles,
        )
        candles[parent.source_index] = source
        assert not consumed_s_evidence_after_larger_stop(
            [parent], [], [former_owner], direction,
            lambda item: moment(30) if item is former_owner else None, candles,
        )
    children = continuation if consumed else [independent]
    assert children and children[0].number == (2 if consumed else 1)
    assert children[0].family == (owner_family if consumed else s_color)
    assert children[0].parent_is_consumed_s is consumed
    assert children[0].parent_source_time == parent.source_time
    assert children[0].parent_stop_event_time == moment(125)
    assert (children[0].order_first_index, children[0].order_break_index) == (5, 6)
    e_zones = [former_owner, *children]

    final_e, final_s, _ = finalize_behavior_visibility(
        [], [parent], e_zones, [], direction, set(),
        find_stop, lambda item: item.source_time, candles,
        accepted_s_zones=accepted_s,
    )

    assert final_e == e_zones
    assert final_s == ([] if consumed else [parent])


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("accepted", [False, True])
def test_red_s_requires_independent_acceptance_to_supersede_stopped_blue_e(direction, accepted):
    detector, parent, _physical = detector_state(direction)
    red = replace(parent, color="red", formation_type="simple", a_source_index=1, a_source_time=moment(30))
    blue_e = detector._zone("blue", 1, "S", parent, moment(125))
    assert blue_e is not None
    blue_e = replace(
        blue_e, parent_source_index=-1, parent_source_time=moment(-30),
        source_index=0, source_time=moment(0),
        price=Decimal("102" if direction == "bullish" else "118"),
        decision_index=0, decision_time=moment(0), decision_event_time=moment(15),
    )
    assert s_zones_for_module_engines([red], [blue_e], direction) == [red]

    _, final_s, _ = finalize_behavior_visibility(
        [], [red], [blue_e], [], direction, set(),
        lambda item: moment(25) if item is blue_e else None,
        lambda item: item.source_time, detector.chronology.candles,
        accepted_s_zones=[red] if accepted else [],
    )

    assert final_s == ([red] if accepted else [])


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_independent_root_restoration_reselects_a_valid_native_order(direction):
    detector, _parent = alternative_order_state(direction)
    independent = s_zone(direction, source=180, decision=220)
    detector.s_zones.append(independent)
    detector._last_candidate_zones = detector._discover_candidate_chains()
    restored = detector.restore_independent_s_roots([])
    assert restored[0].source_time == moment(120)
    final = next(zone for zone in restored if zone.parent_source_time == independent.source_time)
    assert final.source_time == moment(300)
    assert (final.order_first_index, final.order_break_index) == (8, 10)
    assert (final.family, final.number, final.parent_type) == ("blue", 1, "S")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("hard_reset", [False, True])
def test_later_source_ownership_reselects_an_earlier_parents_native_order(direction, hard_reset):
    detector, parent = alternative_order_state(direction)
    ghost = replace(detector.s_zones[1], source_index=6, source_time=moment(180))
    independent_s = replace(s_zone(direction, source=150, decision=200), a_source_time=moment(150))
    detector.s_zones = [parent, ghost, independent_s]
    discovered = detector._discover_candidate_chains()
    first = next(zone for zone in discovered if zone.source_time == moment(120))
    child = next(zone for zone in discovered if zone.parent_type == "E"
                 and zone.parent_source_time == first.source_time)
    independent_e = replace(first, parent_source_index=5, parent_source_time=moment(150),
                            source_index=6, source_time=moment(180),
                            price=Decimal("90" if direction == "bullish" else "130"),
                            decision_event_time=moment(220))
    if hard_reset:
        detector.sequence_resets = {moment(120): 1}
    accepted = detector._reconcile_candidate_chains([first, independent_e, child])
    final = next(zone for zone in accepted if zone.source_time == moment(300))
    # Without a reset the competing independent E is rejected by the live
    # parent; its merely provisional source must not disown the existing S.
    assert (final.order_first_index, final.order_break_index) == ((8, 10) if hard_reset else (6, 9))
    assert final.parent_type == ("StopAll" if hard_reset else "E")


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_moved_fallback_rebuilds_its_native_descendant_after_hard_reset(direction):
    initial, parent = alternative_order_state(direction, moved_source=True)
    lower = list(initial.chronology.seconds)
    for time in range(360, 480):
        lower.append(replace(lower[-1], index=time, timestamp=moment(time),
                             display_time=moment(time).strftime("%Y-%m-%d %H:%M:%S"),
                             low=Decimal("100"), high=Decimal("120")))
    for time, low, high in [(380, "95", "120"), (400, "94", "120"), (435, "100", "124")]:
        if direction == "bearish":
            low, high = str(Decimal(220) - Decimal(high)), str(Decimal(220) - Decimal(low))
        lower[time] = replace(lower[time], low=Decimal(low), high=Decimal(high))
    main = [replace(lower[index * 30], index=index,
                    low=min(row.low for row in lower[index * 30:(index + 1) * 30]),
                    high=max(row.high for row in lower[index * 30:(index + 1) * 30]))
            for index in range(16)]
    ghost = replace(initial.s_zones[1], source_index=6, source_time=moment(180))
    independent_s = replace(s_zone(direction, source=150, decision=200), a_source_time=moment(150))
    fourth = replace(candidate(12, 13), **{
        "box_bottom" if direction == "bullish" else "box_top": Decimal("95" if direction == "bullish" else "125"),
    })
    detector = EZoneDetector(direction, [], [*initial.opposite_reactions, fourth],
                            [parent, ghost, independent_s], [], MarketChronology(main, lower, 30),
                            sequence_priority=sequence_priority)
    discovered = detector._discover_candidate_chains()
    first = next(zone for zone in discovered if zone.source_time == moment(120))
    child = next(zone for zone in discovered if zone.parent_type == "E"
                 and zone.parent_source_time == first.source_time)
    independent_e = replace(first, parent_source_index=5, parent_source_time=moment(150),
                            source_index=6, source_time=moment(180),
                            price=Decimal("90" if direction == "bullish" else "130"),
                            decision_event_time=moment(220))
    detector.sequence_resets = {moment(120): 1}
    accepted = detector._reconcile_candidate_chains([first, independent_e, child])
    moved = next(zone for zone in accepted if zone.source_time == moment(330))
    descendant = next(zone for zone in accepted if zone.source_time == moment(390))
    assert (moved.order_first_index, moved.order_break_index) == (8, 10)
    assert (descendant.order_first_index, descendant.order_break_index) == (12, 13)
    assert descendant.parent_source_time == moved.source_time
    assert descendant.number == moved.number + 1


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_prospective_e_source_cannot_disown_its_orders_only_creator(direction):
    initial, parent, _physical = detector_state(direction)
    lower = list(initial.chronology.seconds)
    for time, low, high in [(155, "100", "130"), (215, "100", "120"),
                            (280, "99", "120"), (305, "100", "121")]:
        if direction == "bearish":
            low, high = str(Decimal(220) - Decimal(high)), str(Decimal(220) - Decimal(low))
        lower[time] = replace(lower[time], low=Decimal(low), high=Decimal(high))
    main = [replace(candle, low=min(row.low for row in lower[index * 30:(index + 1) * 30]),
                    high=max(row.high for row in lower[index * 30:(index + 1) * 30]))
            for index, candle in enumerate(initial.chronology.candles)]
    main[5] = replace(main[5], tag="RED" if direction == "bullish" else "GREEN",
                      open=Decimal("111" if direction == "bullish" else "109"))
    later_s = replace(s_zone(direction, source=120, decision=180), formation_type="simple",
                      a_source_index=3, a_source_time=moment(90), a_stop_index=4,
                      a_stop_time=moment(120), a_stop_event_time=moment(126))
    detector = EZoneDetector(
        direction, [], [candidate(5, 6), replace(candidate(7, 9), anchor_idx=6)],
        [parent, later_s], [], MarketChronology(main, lower, 30), sequence_priority=sequence_priority,
    )
    detector._register_order_audit("S", later_s, moment(190))
    assert (7, 9) in detector.order_audit
    assert detector._zone("blue", 1, "S", parent, moment(125)) is None
    accepted = detector.detect()
    assert all(zone.source_time != moment(120) for zone in accepted)
    assert {(zone.order_first_index, zone.order_break_index) for zone in accepted} <= set(detector.order_audit)


def reset_leg(direction, physical):
    return OrderBResetLeg(
        post_stop=PostBehaviorStop("A", 0, moment(0), moment(35)),
        anchor_behavior_type="A", anchor_behavior_source_index=0,
        anchor_behavior_source_time=moment(0),
        anchor_behavior_extreme=physical.box_bottom if direction == "bullish" else physical.box_top,
        reset_reaction=candidate(1, 2), reset_confirmation_time=moment(70),
        reset_source_index=3, reset_broken_level=physical.box_top, reset_time=moment(105),
        leg_boundary=physical.box_bottom if direction == "bullish" else physical.box_top,
        leg_source_index=2, leg_source_time=moment(60), strict_break_time=moment(140),
        reaction_number=1, physical_reaction=physical, physical_confirmation_time=moment(190),
    )


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
@pytest.mark.parametrize("ensure", [False, True])
@pytest.mark.parametrize("independent", ["none", "e", "reset-leg"])
def test_e_owned_s_loses_only_its_order_creation_cause(direction, ensure, independent):
    detector, parent, physical = detector_state(direction)
    evidence = detector._zone("blue", 1, "S", parent, moment(125))
    assert evidence is not None
    identity = (physical.first_idx, physical.break_idx)
    valid_e_cause = ("parent-stop", "E1", "blue", moment(125), parent.source_time)
    if independent == "e":
        detector.order_audit[identity]["causes"].add(valid_e_cause)
    elif independent == "reset-leg":
        detector.order_b_legs = (reset_leg(direction, physical),)
        detector.register_order_b_reset_legs(detector.order_b_legs)
    owner = replace(
        evidence, source_index=parent.source_index, source_time=parent.source_time,
        parent_type="E", order_causes=("accepted-live",), order_parent_stop_cause_time=None,
    )
    rebuild = detector.ensure_accepted_order_audit if ensure else detector.rebuild_accepted_order_audit
    rebuild([owner])
    assert not any(cause[1] == "S" for cause in parent_causes(detector))
    if independent == "none":
        assert identity not in detector.order_audit
    else:
        entry = detector.order_audit[identity]
        assert entry["reaction"] is physical
        assert entry["confirmation_time"] == moment(190)
        if independent == "e":
            assert entry["causes"] == {valid_e_cause}
        else:
            assert entry["causes"] == set()
            assert len(entry["order_b_causes"]) == 1
    # Repeating the final rebuild must not resurrect a rejected creator.
    rebuild([owner])
    assert not any(cause[1] == "S" for cause in parent_causes(detector))


@pytest.mark.parametrize("direction", ["bullish", "bearish"])
def test_order_b_converges_with_the_independent_e_donor_used_for_publication(direction, monkeypatch):
    from types import SimpleNamespace

    from test_live_pipeline_continuation import pipeline

    opposite = "bearish" if direction == "bullish" else "bullish"
    dominant = SimpleNamespace(source_index=3, source_time=moment(90), name="dominant E")
    replacement = SimpleNamespace(source_index=3, source_time=moment(90), name="same-source E")
    independent = SimpleNamespace(source_index=4, source_time=moment(120), name="independent E")
    stopall = SimpleNamespace(source_index=4, source_time=moment(120))
    converged_leg = "StopAll anchor"
    feedback = []
    registered = []

    def make_state(*args, order_b_legs, **kwargs):
        feedback.append(list(order_b_legs))
        detector = SimpleNamespace(
            order_b_legs=order_b_legs,
            restore_independent_s_roots=lambda rows: (
                [replacement, independent] if rows == [dominant] else rows
            ),
            ensure_accepted_order_audit=lambda rows: rows,
            register_order_b_reset_legs=registered.append,
        )
        return pipeline.FullDirectionState(
            e_zones=[dominant], e_detector=detector,
            s_detector=SimpleNamespace(eligible_a_zones=[]),
            blue_lines=[], a_zones=[], invalid_a_identities=set(), invalid_s_identities=set(),
            s_zones=[], s_candidates=[], initial_s_zones=[],
        )

    def settle_stopall(detector, s_zones, donors, chronology, trend, *args, **kwargs):
        assert trend == direction
        assert donors == [dominant, independent]
        return [dominant], [stopall]

    def discover(*args, **kwargs):
        assert args[0] == direction
        assert args[8] == [replacement, independent]
        assert args[9] == [stopall]
        return [converged_leg]

    monkeypatch.setattr(pipeline, "calculate_full_direction_state", make_state)
    monkeypatch.setattr(pipeline, "order_b_leg_identity", tuple)
    engines = SimpleNamespace(
        reaction=SimpleNamespace(opposite_direction=lambda trend: opposite),
        lifecycle=SimpleNamespace(reconcile_stopall_lifecycle=settle_stopall, module_priority=None),
        e_zone=SimpleNamespace(discover_accepted_order_b_reset_legs=discover),
    )
    full_results = {trend: SimpleNamespace(reactions=[], resets=[]) for trend in (direction, opposite)}
    state = pipeline.calculate_direction_with_order_b_feedback(
        direction, engines, SimpleNamespace(chronology=None),
        full_results, {}, {}, {}, stopall_enabled=True,
    )

    assert feedback == [[], [converged_leg]]
    assert registered == [[converged_leg]]
    assert state.e_zones == [replacement, independent]
    assert state.stopalls == [stopall]
