"""Replay Cooking price levels using the available RAW interval evidence."""

from bisect import bisect_right
from collections import Counter, defaultdict
from decimal import Decimal
from fractions import Fraction
from operator import gt, lt


OUTCOMES = ("win", "loss", "open", "ambiguous")


def first_at_or_below(index, start, end, value):
    return index._first(start, end, value, index.minimum, gt)


def first_at_or_above(index, start, end, value):
    return index._first(start, end, value, index.maximum, lt)


def first_touch(index, start, end, price):
    """Find a RAW candle whose observed range includes the requested price."""
    cursor = start
    crossing = first_at_or_below
    while cursor < end:
        cursor = crossing(index, cursor, end, price)
        if cursor is None:
            return None
        candle = index.candles[cursor]
        if candle.low <= price <= candle.high:
            return cursor
        crossing = first_at_or_above if candle.high < price else first_at_or_below
        cursor += 1
    return None


def evaluate_after_entry(plan, index, entry_index, direction, *, at_close=False):
    """Evaluate target outcomes after a known activation of the entry level."""
    bullish = direction == "bullish"
    entry, stop, risk = (Decimal(plan[key]) for key in ("entry", "stop", "risk"))
    entry_price, risk_size = Fraction(entry), Fraction(risk)
    end = len(index.times)
    entry_candle = index.candles[entry_index]
    at_open = entry_candle.open == entry
    against = (lambda candle: candle.low) if bullish else (lambda candle: candle.high)
    favorable = (lambda candle: candle.high) if bullish else (lambda candle: candle.low)
    touches_stop = (lambda price: price <= stop) if bullish else (lambda price: price >= stop)
    sign = 1 if bullish else -1
    risk_multiple = lambda price: max(0, (Fraction(price) - entry_price) * sign / risk_size)
    if not at_open and not at_close and touches_stop(against(entry_candle)):
        return "ambiguous" if plan["tp"] != "*" else [(1, None, "ambiguous")]

    start = entry_index if at_open and not at_close else entry_index + 1
    first_stop = first_at_or_below if bullish else first_at_or_above
    stop_index = first_stop(index, start, end, stop)
    last = end if stop_index is None else stop_index
    range_extreme = index.range_maximum if bullish else index.range_minimum
    won = risk_multiple(range_extreme(start, last)[0]) if start < last else 0
    unresolved = [won]
    if not at_open and not at_close:
        unresolved.append(risk_multiple(favorable(entry_candle)))
    if stop_index is not None:
        unresolved.append(risk_multiple(favorable(index.candles[stop_index])))
    uncertain = max(unresolved)
    remainder = "open" if stop_index is None else "loss"
    if plan["tp"] != "*":
        multiple = Fraction(Decimal(plan["tp"]))
        return "win" if multiple <= won else "ambiguous" if multiple <= uncertain else remainder

    highest_win, highest_uncertain = int(won), int(uncertain)
    bands = []
    if highest_win:
        bands.append((1, highest_win, "win"))
    if highest_uncertain > highest_win:
        bands.append((highest_win + 1, highest_uncertain, "ambiguous"))
    return [*bands, (highest_uncertain + 1, None, remainder)]


def replay_trade(plan, index, direction, raw_timeframe, to_datetime, to_epoch):
    if plan is None or plan["status"] != "prepared":
        return plan
    start = bisect_right(index.times, to_datetime(plan["ready"]))
    entry = Decimal(plan["entry"])
    at_close = (plan.get("entryClose") and start > 0
                and to_epoch(index.times[start - 1]) + raw_timeframe - 1 == plan["ready"]
                and index.candles[start - 1].close == entry)
    entry_index = start - 1 if at_close else first_touch(index, start, len(index.times), entry)
    if entry_index is None:
        return plan | {"status": "unfilled"}
    outcome = evaluate_after_entry(plan, index, entry_index, direction, at_close=at_close)
    filled_at = plan["ready"] if at_close else to_epoch(index.times[entry_index])
    return plan | {"status": "filled", "filledAt": filled_at,
                   "fillClock": "candle-close" if at_close else "raw-interval", "outcomes": outcome}


class TargetResults:
    """Summarize every whole R multiple as adjacent intervals of equal counts."""

    def __init__(self):
        self.trades = Counter()
        self.fixed = Counter()
        self.transitions = defaultdict(Counter)

    def add(self, trade):
        if trade is None:
            return
        self.trades[trade["status"]] += 1
        if trade["status"] != "filled":
            return
        outcomes = trade["outcomes"]
        if isinstance(outcomes, str):
            self.fixed[outcomes] += 1
            return
        for start, stop, outcome in outcomes:
            self.transitions[start][outcome] += 1
            if stop is not None:
                self.transitions[stop + 1][outcome] -= 1

    def summarize(self):
        if not self.trades:
            return None
        counts = Counter()
        bands = []
        edges = sorted(self.transitions)
        for offset, start in enumerate(edges):
            counts.update(self.transitions[start])
            end = edges[offset + 1] - 1 if offset + 1 < len(edges) else None
            outcomes = {status: counts[status] for status in OUTCOMES}
            if bands and bands[-1]["counts"] == outcomes:
                bands[-1]["to"] = str(end) if end is not None else None
            else:
                bands.append({"from": str(start), "to": str(end) if end is not None else None, "counts": outcomes})
        return {"trades": dict(self.trades), "fixed": dict(self.fixed), "bands": bands}
