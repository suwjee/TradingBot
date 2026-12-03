"""Verify exact filtering, stage chronology, and the Cooking RAW boundary."""

from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "bridge"))
from cooking_conditions import (
    Event, candle_fields, compile_stages, evidence_for_regime, match, match_paths, prepare_trade, raw_scope, satisfies,
)


def spec(behavior, *filters):
    return {"behavior": behavior, "filters": list(filters)}


def stage(*alternatives, gap=None):
    return {"alternatives": [list(branch) for branch in alternatives], "maxGapSeconds": gap}


def event(behavior, time, identity=None, **fields):
    return Event(identity or f"{behavior}:{time}", behavior, time, time // 10 * 10, fields)


def test_exact_filters_and_missing_values_are_distinct():
    rules = compile_stages([stage((spec("s",
        {"field": "price", "operator": "gt", "value": "1.0000000000000000001"},
        {"field": "color", "operator": "eq", "value": "red"},
        {"field": "trueFalse", "operator": "missing"},
    ),))])
    filters = rules[0][1][0][0][1]
    assert satisfies({"price": "1.0000000000000000002", "color": "RED"}, filters)
    assert not satisfies({"price": "1.0000000000000000001", "color": "RED"}, filters)
    assert not satisfies({"price": "2", "color": "blue"}, filters)
    assert not satisfies({"price": "2", "color": "red", "trueFalse": "F"}, filters)
    rules = compile_stages([stage((spec("stopall",
        {"field": "trueFalseRepeatF", "operator": "eq", "value": True},
        {"field": "orderCauses", "operator": "contains", "value": "reset-leg"},
        {"field": "number", "operator": "eq", "value": "3"},
    ),))])
    assert satisfies({"number": 3, "trueFalseRepeatF": True, "orderCauses": ["reset-leg"]},
                     rules[0][1][0][0][1])


@pytest.mark.parametrize("flt", [
    {"field": "unknown", "operator": "eq", "value": "1"},
    {"field": "color", "operator": "gt", "value": "red"},
    {"field": "color", "operator": "eq", "value": "green"},
    {"field": "price", "operator": "eq", "value": "NaN"},
])
def test_invalid_filters_name_the_stage(flt):
    with pytest.raises(ValueError, match="Stage 1"):
        compile_stages([stage((spec("s", flt),))])


def test_and_or_and_temporal_conditions_are_deterministic():
    rules = compile_stages([
        stage((spec("a"),)),
        stage((spec("reaction"), spec("blue")), (spec("stopall"),)),
        stage((spec("pl"),), gap=5),
    ])
    streams = {
        "a": [event("a", 19), event("a", 32)],
        "reaction": [event("reaction", 20), event("reaction", 31)],
        "blue": [event("blue", 24), event("blue", 35)],
        "stopall": [event("stopall", 28), event("stopall", 40)],
        "pl": [event("pl", 24), event("pl", 27), event("pl", 40)],
    }
    # 20 + 24 satisfies AND, but neither a simultaneous PL nor a PL beyond
    # the configured start-to-start interval can finish that candidate.
    assert not list(match(rules, streams, 10))
    streams["pl"].insert(1, event("pl", 25))
    assert [[(row.start, row.end) for row in chain] for chain in match(rules, streams, 10)] == [
        [(19, 19), (20, 24), (25, 25)],
    ]


def test_later_viable_candidate_is_used_and_and_does_not_cross_buckets():
    rules = compile_stages([
        stage((spec("a"),)),
        stage((spec("reaction"), spec("blue")), (spec("stopall"),)),
        stage((spec("ph"),), gap=5),
    ])
    streams = {
        "a": [event("a", 10)],
        "reaction": [event("reaction", 13), event("reaction", 29)],
        "blue": [event("blue", 15), event("blue", 30)],
        "stopall": [event("stopall", 32), event("stopall", 34)],
        "ph": [event("ph", 34), event("ph", 37)],
    }
    assert [[row.start for row in chain] for chain in match(rules, streams, 10)] == [[10, 32, 34]]


def test_comparing_candle_fields_waits_for_the_close():
    rules = compile_stages([
        stage((spec("reaction", {"field": "confirmationCandle.close", "operator": "gt",
                                "valueField": "boxTop"}),)),
        stage((spec("blue"),)),
    ])
    streams = {
        "reaction": [event("reaction", 11, **{"confirmationCandle.close": "5.00001", "boxTop": "5"})],
        "blue": [event("blue", 18), event("blue", 19), event("blue", 20)],
    }
    chain, = match(rules, streams, 10)
    assert [row.end for row in chain] == [19, 20]
    assert chain[0].events[0].fields["conditionReadyTime"] == 19


def test_raw_scope_trims_at_the_selected_end_and_keeps_warmup():
    rows = [{"time": value} for value in (0, 5, 10, 15, 20, 25, 30, 35, 40)]
    assert raw_scope(rows, {"from": 14, "to": 36}, 5, 15) == (rows[:6], 30)


def test_source_candle_uses_the_engine_color_when_open_equals_close():
    candle = SimpleNamespace(open=5, close=5, high=6, low=4, tag="GREEN")
    assert candle_fields(candle)["color"] == "green"


def test_text_alternative_uses_the_earliest_completion_and_resolves_stage_prices():
    paths = [
        (compile_stages([stage((spec("a"),)), stage((spec("blue"),))]), None),
        (compile_stages([stage((spec("a"),)), stage((spec("s"),))]), {
            "ep": {"index": 1, "field": "candle.close"}, "sl": {"index": 0, "field": "candle.low"}, "tp": "3",
        }),
    ]
    streams = {
        "a": [event("a", 9, **{"sourceTime": 0, "candle.low": "98"})],
        "s": [event("s", 13, **{"sourceTime": 10, "candle.close": "100"})],
        "blue": [event("blue", 17)],
    }
    [(chain, trade)] = list(match_paths(paths, streams, 10))
    assert chain[-1].events[0].behavior == "s"
    assert prepare_trade(trade, chain, 10, "bullish") == {
        "entry": "100", "stop": "98", "risk": "2", "ready": 19, "tp": "3",
        "target": "106", "status": "prepared", "entryClose": True,
    }


def test_native_decision_clock_is_separate_from_source_and_regime():
    compiled = compile_stages([stage((spec("e"),), (spec("blue"),))])
    request = {"compiled": [(compiled, None)], "from": 100, "timeframe": 10, "rawTimeframe": 1}
    group = {
        "calculationStartTime": 100, "calculationEndTime": 120,
        "eZones": [
            {"sourceTime": 100, "decisionTime": 110, "decisionEventTime": 112, "family": "red", "number": 3},
            {"sourceTime": 110, "decisionTime": 120, "decisionEventTime": 120, "family": "blue", "number": 4},
        ],
        "blueLines": [{"sourceIndex": 11, "sourceTime": 110, "kind": "reset", "brokenLevel": "5"}],
        "resets": [
            {"index": 11, "time": 110, "brokenLevel": "5", "secondTime": 113},
            {"index": 12, "time": 110, "brokenLevel": "5", "secondTime": 118},
        ],
    }
    result = evidence_for_regime("bearish", group, {}, {112, 113}, request, 90, 130)
    assert [row.time for row in result["blue"]] == [113]
    assert len(result["e"]) == 1
    assert result["e"][0].fields["color"] == "red"
    assert result["e"][0].fields["sourceTime"] == 100
    assert result["e"][0].fields["confirmedTime"] == 112
    coarse = evidence_for_regime("bearish", group, {}, set(), request | {"rawTimeframe": 5}, 90, 130)
    assert coarse["e"][0].fields["confirmedTime"] == 119
    assert coarse["e"][0].fields["precision"] == "bar-close"
    group["eZones"][0]["decisionEventTime"] = 110
    coarse = evidence_for_regime("bearish", group, {}, {110}, request | {"rawTimeframe": 5}, 90, 130)
    assert coarse["e"][0].fields["confirmedTime"] == 114
    assert coarse["e"][0].fields["precision"] == "raw-interval-close"
