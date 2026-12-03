"""Match Cooking conditions against finalized, range-bounded Engine evidence."""

from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import dataclass, replace
from decimal import Decimal, InvalidOperation, localcontext
from heapq import merge
import json
import operator
from pathlib import Path
import re
import sys
from time import perf_counter

from cooking_outcomes import TargetResults, replay_trade
from trading_pipeline import (
    _market_calculation_scope,
    _prepare_market_context_from_rows,
    build_response_payload,
    display_epoch,
    epoch,
    load_engines,
    local_datetime,
    parse_arguments,
    prepare_pipeline_state,
)


CATALOG = json.loads(Path(__file__).with_name("cooking_catalog.json").read_text(encoding="utf-8"))
BEHAVIORS = {key: value for group in CATALOG["groups"].values() for key, value in group.items()}
FIELD_TYPES = {kind: re.compile(pattern) for kind, pattern in CATALOG["fieldTypes"].items()}
COMPARE = dict(eq=operator.eq, ne=operator.ne, gt=operator.gt, gte=operator.ge,
               lt=operator.lt, lte=operator.le)
PRESENCE = ("exists", "missing")
NUMBER = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?\Z")
RESULT_LIMIT = 250


def field_names(behavior):
    def expand(fields):
        return [part for field in fields.split()
                for part in CATALOG["expansions"].get(field, field).split()]
    names = expand(CATALOG["common"]) + expand(BEHAVIORS[behavior][4])
    if BEHAVIORS[behavior][2] is None:
        names += expand(CATALOG["nativeDecision"])
    return tuple(dict.fromkeys(names))


FIELDS = {behavior: field_names(behavior) for behavior in BEHAVIORS}


def field_type(field):
    return next((kind for kind, pattern in FIELD_TYPES.items() if pattern.search(field)), "text")


def typed_value(kind, value):
    if kind in ("time", "number"):
        if kind == "time" and isinstance(value, str) and " " in value:
            return display_epoch(value)
        if isinstance(value, bool) or len(str(value)) > 96 or not NUMBER.fullmatch(str(value)):
            raise ValueError("A finite number is required.")
        return Decimal(str(value))
    if kind == "boolean":
        if type(value) is not bool:
            raise ValueError("A Boolean is required.")
        return value
    if not isinstance(value, str) or not value.strip() or len(value) > 160:
        raise ValueError("A nonempty text value is required.")
    return value.strip().casefold()


def compile_filter(behavior, spec):
    field, op = spec["field"], spec["operator"]
    if field not in FIELDS[behavior]:
        raise ValueError(f"{behavior} has no condition field named {field}.")
    kind = field_type(field)
    if op in PRESENCE:
        return field, kind, op, None, None
    allowed = ("eq", "ne", "contains", "excludes") if kind == "list" else ("eq", "ne")
    if kind in ("time", "number"):
        allowed = COMPARE
    if op not in allowed:
        raise ValueError(f"{field} does not support {op}.")
    other_field = spec.get("valueField")
    if other_field is not None:
        if (kind not in ("time", "number") or field == other_field
                or other_field not in FIELDS[behavior] or field_type(other_field) != kind):
            raise ValueError(f"{field} needs a different, compatible comparison field.")
        return field, kind, op, None, other_field
    options = CATALOG["options"].get(f"{field}.{behavior}", CATALOG["options"].get(field))
    value = typed_value(kind, spec["value"])
    if options and value not in {option.casefold() for option in options}:
        raise ValueError(f"{field} requires one of {', '.join(options)}.")
    return field, kind, op, value, None


def compile_stages(stages):
    if not isinstance(stages, list) or not 1 <= len(stages) <= 16:
        raise ValueError("Add between 1 and 16 stages.")
    result = []
    for index, stage in enumerate(stages):
        try:
            alternatives = stage["alternatives"]
            gap = stage.get("maxGapSeconds")
            if gap is not None and (index == 0 or type(gap) is not int or gap < 1):
                raise ValueError("The maximum gap must be a positive number of seconds after stage 1.")
            if not isinstance(alternatives, list) or not 1 <= len(alternatives) <= max(8, len(BEHAVIORS)):
                raise ValueError("Too many alternatives for one stage.")
            branches = []
            for clauses in alternatives:
                if not isinstance(clauses, list) or not 1 <= len(clauses) <= 8:
                    raise ValueError("Add between 1 and 8 conditions per alternative.")
                branch = []
                for clause in clauses:
                    behavior = clause["behavior"]
                    if behavior not in FIELDS:
                        raise ValueError(f"Unknown behavior {behavior}.")
                    filters = clause.get("filters", [])
                    if not isinstance(filters, list) or len(filters) > 16:
                        raise ValueError("Add up to 16 filters per behavior.")
                    branch.append((behavior, tuple(compile_filter(behavior, spec) for spec in filters)))
                branches.append(branch)
            result.append((gap, branches))
        except (AttributeError, InvalidOperation, KeyError, TypeError, ValueError) as error:
            raise ValueError(f"Stage {index + 1}: {error}") from error
    return result


def at(row, path):
    for key in path.split("."):
        if not isinstance(row, dict):
            return None
        row = row.get(key)
    return row


def satisfies(row, filters):
    for field, kind, op, expected, other_field in filters:
        value = row.get(field)
        if other_field is not None:
            compared = row.get(other_field)
            if compared is None:
                return False
            expected = typed_value(kind, compared)
        if op in PRESENCE:
            passed = (value is not None) == (op == "exists")
        elif value is None:
            passed = False
        elif kind == "list":
            contains = any(str(item).casefold() == expected for item in value)
            passed = contains if op in ("eq", "contains") else not contains
        else:
            passed = COMPARE[op](typed_value(kind, value), expected)
        if not passed:
            return False
    return True


def candle_fields(candle):
    return {key: str(getattr(candle, key)) for key in ("open", "high", "low", "close")} | {
        "color": candle.tag.lower(),
    }


def evidence_for_regime(direction, group, candles, raw_times, request, first_time, close_time):
    """Keep provenance clocks separate from source-candle OHLC."""
    timeframe = request["timeframe"]
    raw_seconds = request["rawTimeframe"]
    bridge = group.get("bridgeOutput", {})
    start = group.get("calculationStartTime", first_time)
    end = group.get("calculationEndTime", close_time)
    reset_exact = {(row["index"], row["time"], row["brokenLevel"]): row.get("secondTime")
                   for row in group.get("resets", ())}
    wanted = {behavior for stages, _ in request["compiled"] for _, branches in stages
              for branch in branches for behavior, _ in branch}
    streams = {}
    for behavior in sorted(wanted):
        _, stream, bridge_clock, source_key, _fields = BEHAVIORS[behavior]
        details = bridge.get(stream, ())
        rows = []
        for ordinal, original in enumerate(group.get(stream, ())):
            if original.get("calculationValid") is False:
                continue
            detail = details[ordinal] if ordinal < len(details) else {}
            source = original[source_key]
            if bridge_clock:
                exact = at(detail, f"{bridge_clock}.eventTime")
                exact = display_epoch(exact) if exact is not None else None
                bar = at(detail, f"{bridge_clock}.time")
                bar = display_epoch(bar) if bar is not None else original.get(
                    "breakTime", original.get("reactionBreakTime", source))
                if behavior == "reset":
                    exact = original.get("secondTime")
                if behavior == "blue" and original.get("kind") == "reset":
                    exact = reset_exact.get((original["sourceIndex"], source, original["brokenLevel"]))
            else:
                exact, bar = original.get("decisionEventTime"), original["decisionTime"]
            if exact is None and bar is None:
                continue
            # A source candle selected by the Engine is not an intrabar clock.
            if exact in raw_times:
                stamp = exact + raw_seconds - 1
                precision = "raw-event" if raw_seconds == 1 else "raw-interval-close"
            elif bar is not None:
                stamp = bar + timeframe - 1
                precision = "bar-close"
            else:
                continue
            if not max(start, request["from"]) <= stamp < min(end, close_time):
                continue
            confirmation_bucket = stamp // timeframe * timeframe
            candle = candles.get(source // timeframe * timeframe)
            confirmed_candle = candles.get(confirmation_bucket)
            row = original | {
                "bridge": detail, "candle": candle_fields(candle) if candle is not None else {},
                "confirmationCandle": candle_fields(confirmed_candle) if confirmed_candle is not None else {},
                "direction": direction, "sourceTime": source, "confirmedTime": stamp,
                "precision": precision,
                "regimeStart": start, "regimeEnd": end,
            }
            if behavior == "e":
                row["color"] = row["family"]
            fields = {}
            for field in FIELDS[behavior]:
                value = at(row, field)
                if value is not None:
                    fields[field] = (
                        display_epoch(value) if field_type(field) == "time"
                        and isinstance(value, str) and " " in value else value
                    )
            rows.append(Event(f"{behavior}:{ordinal}", behavior, stamp, confirmation_bucket, fields))
        streams[behavior] = sorted(rows, key=lambda event: (event.time, event.id))
    return streams


@dataclass(frozen=True)
class Event:
    id: str
    behavior: str
    time: int
    bucket: int
    fields: dict


@dataclass(frozen=True)
class Candidate:
    start: int
    end: int
    events: tuple


def stage_candidates(branches, streams, timeframe):
    """Each AND alternative witnesses all its clauses in a common confirmation candle."""
    found = {}
    for branch in branches:
        clause_buckets = []
        for behavior, filters in branch:
            buckets = defaultdict(list)
            used = {operand.split(".")[0] for field, _, _, _, other in filters
                    for operand in (field, other) if operand}
            for event in streams[behavior]:
                if satisfies(event.fields, filters):
                    ready = event.time
                    if "candle" in used:
                        source = event.fields["sourceTime"]
                        ready = max(ready, source // timeframe * timeframe + timeframe - 1)
                    if "confirmationCandle" in used:
                        ready = max(ready, event.bucket + timeframe - 1)
                    if ready != event.time:
                        event = replace(event, time=ready, fields=event.fields | {"conditionReadyTime": ready})
                    buckets[event.bucket].append(event)
            for bucket in buckets.values():
                bucket.sort(key=lambda event: (event.time, event.id))
            clause_buckets.append(buckets)
        common = set(clause_buckets[0]).intersection(*clause_buckets[1:])
        for bucket in common:
            candidates = [buckets[bucket] for buckets in clause_buckets]
            if len(candidates) == 1:
                for event in candidates[0]:
                    found[(event.id, event.time)] = Candidate(event.time, event.time, (event,))
                continue
            clocks = [[event.time for event in events] for events in candidates]
            anchors = set(stamp for times in clocks for stamp in times)
            for stamp in anchors:
                indexes = [bisect_left(times, stamp) for times in clocks]
                if any(index == len(events) for events, index in zip(candidates, indexes)):
                    continue
                witnesses = [events[index] for events, index in zip(candidates, indexes)]
                ordered = sorted(witnesses, key=lambda event: (event.time, event.id))
                unique = {event.id: event for event in ordered}
                events = tuple(sorted(unique.values(), key=lambda event: (event.time, event.id)))
                if ordered[0].time == stamp:
                    found[tuple((event.id, event.time) for event in events)] = Candidate(stamp, events[-1].time, events)
    return sorted(found.values(), key=lambda row: (row.start, row.end, tuple(event.id for event in row.events)))


def match(stages, streams, timeframe):
    """Resolve viable suffixes once, then emit one match per valid initial candidate."""
    tails = [(candidate, None) for candidate in stage_candidates(stages[-1][1], streams, timeframe)]
    for index in range(len(stages) - 2, -1, -1):
        starts = [candidate.start for candidate, _ in tails]
        gap = stages[index + 1][0]
        viable = []
        for candidate in stage_candidates(stages[index][1], streams, timeframe):
            following = bisect_right(starts, candidate.end)
            if following < len(starts) and (gap is None or starts[following] - candidate.start <= gap):
                viable.append((candidate, tails[following]))
        tails = viable
    for tail in tails:
        chain = []
        while tail is not None:
            candidate, tail = tail
            chain.append(candidate)
        yield chain


def raw_scope(rows, request, raw_seconds, timeframe):
    # RAW timestamps identify the opening of each RAW interval. Retain the
    # pre-window prefix, excluding the partial analysis candle at the end.
    selected = [row for row in rows if int(row["time"]) <= request["to"]]
    if not selected:
        return [], None
    end = ((int(selected[-1]["time"]) + raw_seconds) // timeframe) * timeframe
    return [row for row in selected if int(row["time"]) < end], end


def compile_paths(request):
    if "paths" not in request:
        return [(compile_stages(request["stages"]), None)]
    paths = request["paths"]
    if not isinstance(paths, list) or not 1 <= len(paths) <= 64:
        raise ValueError("Define between 1 and 64 strategy alternatives.")
    return [(compile_stages(path["stages"]), path["trade"]) for path in paths]


def match_paths(paths, streams, timeframe):
    if len(paths) == 1:
        stages, trade = paths[0]
        yield from ((chain, trade) for chain in match(stages, streams, timeframe))
        return

    def labeled(stages, trade, ordinal):
        for chain in match(stages, streams, timeframe):
            yield chain, trade, ordinal

    candidates = [labeled(stages, trade, ordinal) for ordinal, (stages, trade) in enumerate(paths)]
    # Textual OR chooses one completion per opening behavior. The order of
    # alternatives only breaks ties between simultaneous completions.
    seen = set()
    for chain, trade, _ in merge(*candidates, key=lambda row: (row[0][-1].end, row[2])):
        identity = chain[0].events[0].id
        if identity not in seen:
            seen.add(identity)
            yield chain, trade


def prepare_trade(trade, chain, timeframe, direction):
    if trade is None:
        return None

    def price(reference):
        if "literal" in reference:
            return Decimal(reference["literal"]), None
        event = chain[reference["index"]].events[0]
        field = reference["field"]
        value = event.fields.get(field)
        if field.startswith("candle."):
            close = event.fields["sourceTime"] // timeframe * timeframe + timeframe - 1
        elif field.startswith("confirmationCandle."):
            close = event.bucket + timeframe - 1
        else:
            close = event.time
        return (Decimal(value) if value is not None else None), close

    entry, entry_clock = price(trade["ep"])
    stop, stop_clock = price(trade["sl"])
    ready = max(stamp for stamp in (chain[-1].end, entry_clock, stop_clock) if stamp is not None)
    if entry is None or stop is None:
        return {"status": "missing-price", "ready": ready}
    sign = 1 if direction == "bullish" else -1
    plan = {"entry": str(entry), "stop": str(stop), "ready": ready, "tp": trade["tp"]}
    if (trade["ep"].get("field") in ("candle.close", "confirmationCandle.close")
            and ready == entry_clock):
        plan["entryClose"] = True
    multiple = Decimal(trade["tp"]) if trade["tp"] != "*" else None
    with localcontext() as context:
        width = max(entry.adjusted(), stop.adjusted()) - min(entry.as_tuple().exponent, stop.as_tuple().exponent)
        ratio = multiple.as_tuple() if multiple is not None else Decimal(1).as_tuple()
        context.prec = max(context.prec, width + len(ratio.digits) + abs(ratio.exponent) + 4)
        risk = (entry - stop) * sign
        if risk <= 0:
            return plan | {"status": "invalid-stop"}
        return plan | {"risk": str(risk), "status": "prepared",
                       "target": str(entry + risk * multiple * sign) if multiple is not None else None}


def run(args, request):
    request["compiled"] = compile_paths(request)
    request["timeframe"] = args.timeframe
    request["rawTimeframe"] = args.raw_timeframe
    with args.data.open(encoding="utf-8-sig") as source:
        rows = json.load(source, parse_float=Decimal)
    rows, close_time = raw_scope(rows, request, args.raw_timeframe, args.timeframe)
    results = {"count": 0, "matches": [], "trades": [], "through": close_time,
               "resultLimit": RESULT_LIMIT, "targets": None}
    if not rows or close_time <= request["from"]:
        return results
    args.from_time, args.to_time = int(rows[0]["time"]), int(rows[-1]["time"])
    started = perf_counter()
    timings = {}
    engines = load_engines(args, timings)
    with _market_calculation_scope(engines.reaction):
        market = _prepare_market_context_from_rows(args, engines, timings, rows)
        state = prepare_pipeline_state(args, engines, market, timings)
        payload = build_response_payload(args, engines, market, state, timings, started)
        direction = args.direction
        group = payload["directions"].get(direction, {})
        candles = {epoch(candle.timestamp): candle for candle in market.candles}
        raw_times = {epoch(candle.timestamp) for candle in market.seconds}
        targets = TargetResults()
        for segment in group.get("calculationSegments", [group]):
            streams = evidence_for_regime(direction, segment, candles, raw_times, request,
                                          payload["actualFrom"], close_time)
            for chain, trade in match_paths(request["compiled"], streams, args.timeframe):
                results["count"] += 1
                plan = replay_trade(prepare_trade(trade, chain, args.timeframe, direction),
                                    market.lower_index, direction, args.raw_timeframe, local_datetime, epoch)
                targets.add(plan)
                if len(results["matches"]) < RESULT_LIMIT:
                    results["matches"].append([[
                        {"behavior": event.behavior, "fields": event.fields}
                        for event in step.events
                    ] for step in chain])
                    results["trades"].append(plan)
        results["targets"] = targets.summarize()
    return results


if __name__ == "__main__":
    try:
        args = parse_arguments()
        request = json.load(sys.stdin)
        print(json.dumps(run(args, request), separators=(",", ":"), allow_nan=False))
    except Exception as error:
        print(json.dumps({"error": str(error)}))
        raise SystemExit(1)
