"""Verify text-strategy execution independently of indicator stage semantics."""

from decimal import Decimal
from pathlib import Path
import sys
from types import SimpleNamespace

from engine.pipeline.reaction_engine import LowerTimeframeIndex

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "bridge"))
from cooking_outcomes import TargetResults, first_touch, replay_trade


def market(*rows):
    candles = [SimpleNamespace(timestamp=time, open=Decimal(open), high=Decimal(high),
                               low=Decimal(low), close=Decimal(close))
               for time, (open, high, low, close) in enumerate(rows)]
    return LowerTimeframeIndex(candles)


def plan(target="*", **overrides):
    return {"entry": "100", "stop": "99", "risk": "1", "ready": 0,
            "tp": target, "status": "prepared"} | overrides


def replay(trade, index, direction="bullish"):
    return replay_trade(trade, index, direction, 1, int, int)


def test_price_touch_excludes_a_preconfirmation_visit_and_a_gap():
    index = market(("100", "100", "100", "100"), ("103", "105", "102", "103"),
                   ("97", "98", "96", "97"), ("101", "102", "100", "100"))
    assert first_touch(index, 1, 4, Decimal(100)) == 3
    result = replay(plan(), index)
    assert result["filledAt"] == 3
    assert result["outcomes"] == [(1, 2, "ambiguous"), (3, None, "open")]
    assert replay(plan(ready=3), index)["status"] == "unfilled"


def test_close_entry_excludes_price_action_before_the_close():
    index = market(("101", "110", "95", "100"), ("100", "102", "100", "101"))
    result = replay(plan("2", entryClose=True), index)
    assert result["fillClock"] == "candle-close"
    assert result["filledAt"] == 0
    assert result["outcomes"] == "win"
    assert replay(plan("3", entryClose=True), index)["outcomes"] == "open"


def test_integer_targets_keep_exact_boundaries_and_same_interval_uncertainty():
    index = market(("100", "100", "100", "100"), ("100", "102.999999999999999999999999999999999", "99.5", "101"),
                   ("101", "103", "99", "100"))
    result = replay(plan(), index)
    assert result["outcomes"] == [(1, 2, "win"), (3, 3, "ambiguous"), (4, None, "loss")]
    assert replay(plan("2.999999999999999999999999999999999"), index)["outcomes"] == "win"
    assert replay(plan("4"), index)["outcomes"] == "loss"


def test_equal_stop_is_reached_for_bearish_trade():
    index = market(("100", "100", "100", "100"), ("100", "100", "98", "99"),
                   ("99", "101", "98.5", "100"))
    result = replay(plan(stop="101"), index, "bearish")
    assert result["outcomes"] == [(1, 2, "win"), (3, None, "loss")]


def test_target_summary_keeps_the_unbounded_tail_without_enumerating_r_values():
    results = TargetResults()
    large = 10 ** 30
    results.add({"status": "filled", "outcomes": [(1, large, "win"), (large + 1, None, "loss")]})
    results.add({"status": "filled", "outcomes": [(1, 2, "win"), (3, None, "open")]})
    results.add({"status": "unfilled"})
    summary = results.summarize()
    assert summary["trades"] == {"filled": 2, "unfilled": 1}
    assert summary["bands"] == [
        {"from": "1", "to": "2", "counts": {"win": 2, "loss": 0, "open": 0, "ambiguous": 0}},
        {"from": "3", "to": str(large), "counts": {"win": 1, "loss": 0, "open": 1, "ambiguous": 0}},
        {"from": str(large + 1), "to": None, "counts": {"win": 0, "loss": 1, "open": 1, "ambiguous": 0}},
    ]
