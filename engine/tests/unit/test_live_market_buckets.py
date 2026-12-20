from decimal import Decimal
from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "bridge"))
from trading_pipeline import LiveMarketBuckets, build_candle_buckets, decode_raw_json


def row(time, opening, high, low, close):
    return dict(zip(("time", "open", "high", "low", "close"),
                    (time, *map(Decimal, (opening, high, low, close)))))


def test_raw_decoder_preserves_decimal_lexemes_while_reusing_repeated_tokens():
    rows = decode_raw_json(b'[{"time":1,"open":1.00,"high":1E+0,"low":-0.00,"close":0.00},'
                           b'{"time":2,"open":1.00,"high":1e-1,"low":-0.000,"close":1}]')
    expected = ("1.00", "1E+0", "-0.00", "0.00", "1.00", "1e-1", "-0.000")
    values = (*[rows[0][key] for key in ("open", "high", "low", "close")],
              *[rows[1][key] for key in ("open", "high", "low")])
    assert tuple(value.as_tuple() for value in values) == tuple(Decimal(token).as_tuple() for token in expected)
    assert rows[0]["open"] is rows[1]["open"]
    assert type(rows[0]["time"]) is int and type(rows[1]["close"]) is int


@pytest.mark.parametrize("timeframe", (1, 5, 30))
def test_each_suffix_matches_batch_and_preserves_settled_buckets(timeframe):
    rows = [
        row(60, "10.0", "11", "9", "10.0"),
        row(65, "10.00", "12", "8", "8"),
        row(65, "8.00", "13", "7", "13.00"),
        row(89, "13", "14", "12", "12.00"),
        row(90, "12", "15", "11", "13.000"),
        row(3600, "13", "16", "11", "16"),
    ]
    state = LiveMarketBuckets(timeframe)
    for index, candle in enumerate(rows, start=1):
        stable_seconds = tuple(state.second_buckets[:-1])
        stable_main = tuple(state.main_buckets[:-1])
        delta = state.append([candle])
        seconds, main = build_candle_buckets(rows[:index], timeframe)
        # repr also checks Decimal exponent and the identity of equal extrema.
        assert repr(state.second_buckets) == repr(seconds)
        assert repr(state.main_buckets) == repr(main)
        assert delta.settled_seconds == len(seconds) - 1
        assert delta.settled_main == len(main) - 1
        assert all(previous is state.second_buckets[i] for i, previous in enumerate(stable_seconds))
        assert all(previous is state.main_buckets[i] for i, previous in enumerate(stable_main))


def test_appending_inside_last_main_bucket_only_replaces_the_unsettled_bucket():
    state = LiveMarketBuckets(30)
    state.append([row(60, "10", "11", "8", "9"), row(90, "10", "13", "8", "12")])
    first, old_tail = state.main_buckets
    delta = state.append([row(115, "12", "15", "9", "9"), row(120, "9", "10", "8", "10")])
    assert (delta.first_dirty_second, delta.first_dirty_main) == (2, 1)
    assert state.main_buckets[0] is first
    assert old_tail["close"] == Decimal("12")
    assert state.main_buckets[1]["close"] == Decimal("9")
    assert delta.settled_main == 2


def test_rejecting_a_nonappend_batch_keeps_buckets_and_decimal_representation():
    state = LiveMarketBuckets(30)
    state.append([row(60, "10", "11", "8", "9")])
    before = repr(state.main_buckets), repr(state.second_buckets)
    with pytest.raises(ValueError, match="chronological"):
        state.append([row(65, "12.00", "13", "8", "12.00"), row(59, "9", "10", "8", "10")])
    assert (repr(state.main_buckets), repr(state.second_buckets)) == before
    state.append([row(90, "12.0", "13", "8", "12.0")])
    assert str(state.main_buckets[-1]["open"]) == "12.0"


def test_nested_regime_seconds_fix_bounds_and_rebase_only_the_local_ordinal():
    from reaction_engine import Candle
    from trading_pipeline import RegimeSeconds

    price = Decimal("12.00")
    rows = [Candle(i, i * 5, str(i), "", price, price, price, price) for i in range(7)]
    middle = RegimeSeconds(rows, 1, 6)
    nested = RegimeSeconds(middle, 1, 4)
    rows.append(rows[0])
    assert nested.validate_order()
    assert not RegimeSeconds(rows, 0, len(rows)).validate_order()
    assert [(item.index, item.timestamp) for item in nested] == [(0, 10), (1, 15), (2, 20)]
    assert nested[-1].high is price and rows[4].index == 4
    assert nested[::-1] == [nested[2], nested[1], nested[0]]
    for outside in (-4, 3):
        with pytest.raises(IndexError):
            nested[outside]
    with pytest.raises(ValueError):
        RegimeSeconds(nested, 0, 4)


def test_primary_reflection_captures_only_the_bounded_native_price_references():
    from PL_PH_detector import _ReflectedRows
    from reaction_engine import Candle
    from trading_pipeline import RegimeSeconds

    price = Decimal("10.00")
    rows = [Candle(i, i * 5, str(i), "", price, price + i, price - i, price) for i in range(6)]
    native = RegimeSeconds(RegimeSeconds(rows, 1, 6), 1, 3)
    reflected = _ReflectedRows(native)
    assert reflected._rows[0] is rows[2] and reflected._rows[1] is rows[3]
    rows[2:4] = [rows[0], rows[0]]
    assert len(reflected) == 2
    assert str(reflected[0].high) == "-8.00"
    assert str(reflected[-1].low) == "-13.00"
    with pytest.raises(IndexError):
        reflected[2]


def test_segment_index_keeps_exact_bounds_and_first_equal_price_across_offsets():
    from types import SimpleNamespace

    from reaction_engine import LowerTimeframeIndex
    from trading_pipeline import MarketIndexWindow

    lows = ("1", "6.00", "5.00", "5.0", "7", "1")
    highs = ("99", "9.0", "12.00", "12.0", "9", "99")
    candles = [SimpleNamespace(timestamp=i, low=Decimal(low), high=Decimal(high))
               for i, (low, high) in enumerate(zip(lows, highs))]
    base = LowerTimeframeIndex(candles, retain_crossings=True)
    middle = MarketIndexWindow(base, candles[1:5], 1, 5)
    nested = MarketIndexWindow(middle, candles[2:4], 1, 3)
    for window in (middle, nested):
        fresh = LowerTimeframeIndex(window.candles)
        assert window.times == fresh.times
        for left in range(-1, len(window.candles) + 1):
            for right in range(left, len(window.candles) + 2):
                for level in map(Decimal, ("5", "6", "12", "13")):
                    assert window.first_less(left, right, level) == fresh.first_less(left, right, level)
                    assert window.first_greater(left, right, level) == fresh.first_greater(left, right, level)
                for method in ("range_minimum", "range_maximum"):
                    query = getattr(window, method)
                    if 0 <= left < right <= len(window.candles):
                        assert repr(query(left, right)) == repr(getattr(fresh, method)(left, right))
                    else:
                        with pytest.raises(ValueError, match="Range contains no lower-timeframe candles"):
                            query(left, right)


def test_native_reaction_evidence_retains_decimal_scale_and_ordered_reset_multiplicity():
    from dataclasses import replace
    from types import SimpleNamespace
    from live_pipeline import _blue_dependencies, _reaction_evidence

    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
    import reaction_engine as engine
    item = engine.Candidate(0, "0", 0, "0", Decimal("1.0"), 0, "0", Decimal("0"), "A", break_idx=1)
    reset = engine.ResetEvent(1, "1", None, Decimal("1.0"), 0)
    result = SimpleNamespace(reactions=[item], resets=[reset])
    first = _reaction_evidence(engine, result, None)
    result.reactions = [replace(item)]
    second = _reaction_evidence(engine, result, first)
    assert first[0][0] is second[0][0]
    result.reactions[0].box_top = Decimal("1.00")
    third = _reaction_evidence(engine, result, second)
    assert first[0][0][1] != third[0][0][1]
    result.resets.append(reset)
    repeated = _reaction_evidence(engine, result, third)
    assert _blue_dependencies(result, third) != _blue_dependencies(result, repeated)


@pytest.mark.parametrize("direction", ("bullish", "bearish"))
def test_live_s_rechecks_mutable_native_hits(direction):
    from types import SimpleNamespace
    from test_live_s_zones import make_detector
    from s_zone_detector import LiveSZoneDetector

    def stage(revision, previous):
        source = make_detector(direction, 6, revision=revision)
        level = Decimal("9.4" if direction == "bullish" else "-9.4")
        line = SimpleNamespace(kind="reset", reaction_number=2, source_index=4, broken_level=level)
        detector = LiveSZoneDetector(
            direction, source.trend_reactions, [], [line], source.a_zones, source.chronology,
            previous=previous, first_dirty_main=4,
        )
        return detector, detector.first_a_stop(level, detector.candle_times[3])

    initial, hit = stage("9.3", None)
    assert hit[0] == 4
    changed, equal_hit = stage("9.4", initial.checkpoint())
    assert equal_hit is None
    assert changed.checkpoint()[0] == {}
    _, new_hit = stage("9.2", changed.checkpoint())
    assert new_hit == hit


def test_feedback_leg_cache_requires_exact_anchors_and_discards_skipped_cursor(monkeypatch):
    from types import SimpleNamespace
    import live_pipeline

    stages = live_pipeline._LiveStageCheckpoints(None)
    stages.first_dirty_main = 0
    stages._leg_inputs = {}
    calls = []

    def update(self, *args, **kwargs):
        calls.append(kwargs["behavior_anchors"])
        return [len(calls)]

    monkeypatch.setattr(live_pipeline.LiveOrderBResetLegs, "update", update)
    args = ("bearish", object(), [], [], [], [], [])
    anchors = [SimpleNamespace(number=1)]
    first = stages.order_b_finder(0)(*args, behavior_anchors=anchors)
    stages._order_b[1, "bearish"] = object()
    first.clear()
    assert stages.order_b_finder(1)(*args, behavior_anchors=list(anchors)) == [1]
    assert (1, "bearish") not in stages._order_b
    assert stages.order_b_finder(2)(*args, behavior_anchors=[SimpleNamespace(number=2)]) == [2]
    assert len(calls) == 2


@pytest.mark.parametrize("direction", ("bullish", "bearish"))
def test_reset_blue_with_same_source_opens_at_new_native_event(direction):
    from dataclasses import replace
    from datetime import timedelta
    from types import SimpleNamespace
    from test_live_s_zones import make_detector
    from reaction_engine import MarketChronology
    from s_zone_detector import LiveSZoneDetector

    source = make_detector(direction, 6)
    main = source.candles
    edge = Decimal("9.4" if direction == "bullish" else "-9.4")
    level = "low" if direction == "bullish" else "high"
    line = SimpleNamespace(kind="reset", reaction_number=2, source_index=4, broken_level=edge)
    event = main[4].timestamp + timedelta(seconds=5)
    prefix = [*main[:4], replace(main[4], **{level: edge})]

    def detect(lower, previous):
        return LiveSZoneDetector(
            direction, source.trend_reactions, [], [line], source.a_zones,
            MarketChronology(main, lower, 30), previous=previous, first_dirty_main=4,
        )

    initial = detect(prefix, None)
    assert initial._reset_blue_formation_by_reaction[2] == main[4].timestamp
    updated = detect([*prefix, replace(main[4], timestamp=event)], initial.checkpoint())
    assert updated._reset_blue_formation_by_reaction[2] == event
