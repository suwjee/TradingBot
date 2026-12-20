---
title: Historical mirror procedure and field-mapping material
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Earlier project-specific mirror workflow and field inventory
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:14:09+03:30
---

# Historical mirror procedure and field-mapping material

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## Mirror Trading Pipeline skill — earlier version

> ---
> name: mirror-trading-pipeline
> description: Perform a high-assurance, logically exact Bullish-to-Bearish mirror of the TradingBot pipeline, including every object field, Reaction, Blue Line, A, S, E, StopAll, Order Audit, bridge payload, test, and documentation contract; stop and ask for explicit clarification whenever the source rules do not determine one mirror.
> ---
>
> # Mirror Trading Pipeline
>
> Use this skill when Bearish/downtrend code must be the exact logical reflection
> of maintained Bullish behavior. This skill is a semantic transformation and
> verification contract. It is not find/replace, a new strategy, or permission
> to redesign Bullish behavior.
>
> ## Non-negotiable authority
>
> For this checkout, `docs/algorithms/BULLISH_TO_BEARISH_MIRROR_PROMPT.md` is
> the sole algorithm authority for the mirror task. Do not derive Bearish
> behavior from generated pages, fixtures, historical output, or existing
> Bearish code. Project governance and tests are used only for scope, safety,
> and verification.
>
> Read project instructions and the current handoff first. The authoritative
> order is:
>
> `Reaction -> Blue Line -> A -> S -> E -> StopAll -> bridge -> tests/docs`
>
> Use the prompt for every Bearish rule. Executable source and focused tests are
> implementation/verification evidence only. Generated files, screenshots,
> counts, fixture names, and timestamps are evidence only. Never hardcode a
> fixture or repair a mismatch by copying an expected output into runtime code.
>
> Before editing, create a mirror ledger for every branch, helper, state field,
> object field, comparison, tie policy, provenance link, and test. The ledger
> must classify each item as price-directional, chronology, provenance,
> count/identity, behavioral-family, or presentation-only.
>
> ## Exact reflection contract
>
> For every OHLC or derived price tuple, use the involution:
>
> ```text
> M(O, H, L, C) = (-O, -L, -H, -C)
> ```
>
> Preserve timestamps, indexes, range bounds, event order, nulls, object
> identity, counts, durations, and source provenance. Apply the field-level
> mapping in [object-mirror-matrix.md](references/object-mirror-matrix.md).
>
> The central directional substitutions are:
>
> | Bullish semantic | Bearish semantic |
> | --- | --- |
> | directional Low | directional High |
> | `value < level` | `value > level` |
> | `value >= level` | `value <= level` |
> | minimum Low | maximum High |
> | Breakout above BoxTop | Breakdown below BoxBottom |
> | Reset below BoxBottom | Reset above BoxTop |
> | FirstRed internal role | FirstGreen internal role |
> | opposite Order direction | opposite Order direction |
>
> Strictness is part of the rule. Equality is never a strict crossing. Do not
> reverse time: Bearish is a price reflection, not a reverse chronological scan.
>
> Market candle classification remains `Open <= Close => GREEN`, including doji.
> Internal reference-coordinate role swaps must be explicit adapters; never
> reclassify a market doji or change the public chart tag. `red` and `blue` in
> S/E are behavioral family names and are not renamed when direction changes.
>
> Applying the mirror twice must restore every price, comparison, source owner,
> timestamp, null, cause, and serialized field.
>
> ## Stop-and-ask gate
>
> Stop the affected stage before editing when the source does not uniquely decide
> any of the following: strict versus inclusive comparison; earliest versus
> latest equal-extreme owner; market color versus internal role; behavioral
> family versus market direction; parent/Order/reset/stop/cause ownership;
> same-main-candle lower-timeframe order; rejected-candidate lifetime; or whether
> a mismatch is an algorithm, specification, data, or expectation problem.
>
> Never guess, average alternatives, or continue downstream with an unresolved
> meaning. Use [ambiguity-protocol.md](references/ambiguity-protocol.md) and ask
> one precise question containing file/function/line, source Bullish rule, all
> candidate Bearish meanings, a minimal candle example with exact values and
> event times, downstream impact, and the requested decision. Mark the stage
> `blocked_pending_clarification` until answered.
>
> ## Stage rules
>
> Read the relevant reference before changing a stage:
>
> - Reaction: [reaction-mirror.md](references/reaction-mirror.md)
> - Blue Line: [blue-line-mirror.md](references/blue-line-mirror.md)
> - A: [a-mirror.md](references/a-mirror.md)
> - S and all three S formation paths: [s-mirror.md](references/s-mirror.md)
> - E: [e-mirror.md](references/e-mirror.md)
> - StopAll: [stopall-mirror.md](references/stopall-mirror.md)
> - bridge and Order Audit: [bridge-audit-mirror.md](references/bridge-audit-mirror.md)
>
> The shared object and serialized-field contract is mandatory, not optional.
> Do not implement a stage until its entries in the object matrix and its source
> tests are accounted for.
>
> ## Required workflow
>
> 1. Inspect source, handoff, docs, tests, and current diffs.
> 2. Build the complete ledger and object mapping; record every ambiguity.
> 3. Write the Bearish rule in plain language beside its Bullish source branch.
> 4. Implement the smallest semantic patch. Keep Python calculation authority;
>    browser code only renders the payload.
> 5. Add or update reflection/metamorphic tests and independent Bearish fixtures.
> 6. Run tests in dependency order and validate exact fields and provenance, not
>    only visible labels or counts.
> 7. Stop at the first differing stage/object/field. Classify the cause before
>    changing code.
> 8. Synchronize source docs, module AI docs, versions, and packaged copies.
>
> ## Minimum acceptance set
>
> Every mirror change must cover, where applicable:
>
> - strict equality at every boundary;
> - doji and market-color invariance;
> - equal extrema with the source helper's actual tie policy;
> - one-second versus main-candle chronology and same-candle races;
> - Mode A, Mode B, Reset, cross-direction ownership, and invalid heads;
> - scale and Reset Blue Lines, including spacing and suppressed scale;
> - ordinary A and double-stop/special A;
> - S simple pre-order, S simple post-order, S advanced, and S Type 3;
> - S Blue versus S Red decision races and Type 3 staying Blue;
> - independent Order_A and E Order Audit causes and rejected-A filtering;
> - carried-live and Reset-leg Orders, parent-stop deadlines, replacement;
> - E family dominance and recursive StopAll grouping/numbering;
> - selected-range isolation and empty initial state for each direction;
> - complete bridge nullability, source fields, price strings, and causes.
>
> Reflection parity is necessary but is not independent Bearish validation.
> Report `verified`, `reflection-checked`, `diagnostic`, `skipped`, or
> `unresolved` explicitly.
>
> ## Completion gate
>
> Do not claim completion until the report names the exact checkout, files,
> versions, symbol/timeframe/range, direction, ledger, clarification record,
> Bullish regression evidence, stage/integrated Bearish tests, strict-equality
> checks, involution checks, range-isolation checks, bridge/Order Audit field and
> cause comparisons, independent Bearish status, and reproducible commands or
> hashes for all artifacts.

## a-mirror

> # A Zone Mirror
>
> Source module: `indicator/Modules/3_A-zone/app/a_detector.py`.
>
> ## BlueState
>
> Build a state for each valid Blue Line. Formation time is Reaction confirmation
> for Scale and the exact Reset strict-cross event for Reset. Stop scanning starts
> at the same source event and uses the directional extreme:
>
> ```text
> Bullish stop: Low < stop_level
> Bearish stop: High > stop_level
> ```
>
> Preserve the first strict stop index, containing main-candle time, lower-time
> event time, and event extreme. A live (`None`) stop remains live in the mirror.
>
> ## Pair and continuation
>
> Pair adjacent Blue states using the source `_pair_trigger` lifecycle. Mirror
> all strict crossing, expiry, inherited-stop, range-extreme, same-event, and
> lower-time chronology branches. A following Blue inherits the prior line's
> directional extreme through the relevant Reaction Break; it does not use its
> own source extreme when the Bullish rule says inherited geometry.
>
> Directional substitutions are minimum Low -> maximum High and `<` -> `>`.
> When stop events share a timestamp, preserve the source tie key and source
> object ordering; do not choose a generic earliest/last object.
>
> ## AZone and source ownership
>
> An accepted pair requires the first valid Reaction after the trigger and the
> same lower-time event eligibility. Mirror every AZone field, including both
> Blue ordinals/stops, continuation source, trigger event, Reaction identity,
> and A source/price.
>
> The A source is the directional extreme of the trigger-to-Reaction geometry:
> minimum Low in Bullish, maximum High in Bearish, with the helper's actual strict
> tie behavior.
>
> ## Double-stop and invalid Blue paths
>
> Handle the special double-stop A separately from ordinary pair output:
>
> - an invalid would-be Blue may observe the same double-stop but cannot replace
>   an already valid ordinary pair or duplicate its Reaction;
> - the latest prior A can block a special A only when its first strict stop is
>   inside the same Blue lifecycle;
> - a stop before the new Blue pair is a completed prior cycle and does not block;
> - a special double-stop A consumes the producing Blue pair and suppresses only
>   later ordinary A output after its ownership boundary;
> - a later same-direction Reaction belongs to S when the double-stop candle
>   stopped an already active A.
>
> All four rules reflect by changing Low to High and `<` to `>` while preserving
> the lifecycle timestamps, ordinals, and invalid/internal status.
>
> ## A-to-S boundary
>
> A is authoritative input to S. Do not let S recompute Blue pairing or silently
> drop an invalid/special A needed for ownership. Public A visibility may be
> filtered by a stopped higher-priority S/E/StopAll owner, but the internal A
> object and its provenance remain available for the ledger.

## ambiguity-protocol

> # Ambiguity Protocol
>
> Use this protocol whenever the Bullish source, normative document, and focused
> tests do not uniquely determine the Bearish meaning.
>
> ## Required question format
>
> ```text
> Stage/module: <Reaction|Blue|A|S|E|StopAll|bridge>
> Source: <absolute file path>, <function/class>, <line or symbol>
> Bullish rule: <exact condition and ownership rule>
> Observed evidence: <source/test/doc references and exact values/times>
> Bearish option A: <complete transformed rule>
> Bearish option B: <complete alternative>
> Minimal example: <indexed candles, OHLC, tags, lower-timeframe events>
> Downstream impact: <objects, Order Audit causes, payload fields, tests>
> Decision needed: Choose A or B, or state the intended rule explicitly.
> ```
>
> Ask in the user's language. Do not ask "should I mirror this?" without the
> concrete alternatives. Do not proceed with a guessed answer. Keep unrelated
> stages read-only while the affected stage is blocked.
>
> ## Mandatory ambiguity triggers
>
> - strict versus inclusive boundary;
> - equal extrema source owner;
> - market tag versus internal reflected role;
> - behavioral family versus direction;
> - parent, Order, reset, stop, or cause ownership;
> - candidate invalidation versus confirmation chronology;
> - same main candle but different one-second event order;
> - whether a rejected candidate is internal evidence;
> - missing output classification.

## blue-line-mirror

> # Blue Line Mirror
>
> Source module: `indicator/Modules/2_blue-line/app/blue_line.py`.
>
> ## Objects
>
> Mirror `ScaleStrike` and `BlueLine` fields using the object matrix. Preserve
> `kind`, reaction ordinal, strike counts, times, `calculation_valid`, and source
> identity. Negate `extreme`, `fibonacci_level`, `source_extreme`,
> `broken_level`, and `line_price`.
>
> ## Fibonacci and strikes
>
> The ratio is exact `Decimal("0.618")`.
>
> ```text
> Bullish: level = box_top - 0.618 * (box_top - reference)
> Bearish: level = box_bottom + 0.618 * (reference - box_bottom)
> ```
>
> These formulas are exact reflections. A strike is a strict new directional
> extreme: Bullish Low `<` prior level; Bearish High `>` prior level. Equality
> does not create a strike. Pending strikes are confirmed only by the required
> internal confirming color: Bullish GREEN, Bearish RED in reference behavior.
> The public market tags remain unchanged.
>
> When a pending strike survives to the reaction Break, use lower-timeframe
> intrabar penetration and Break order. Choose minimum Low in Bullish and maximum
> High in Bearish with the same source tie policy; map the decisive second to the
> same main candle index.
>
> ## Scale Blue
>
> Emit a scale Blue only when the current strike count exceeds the previous count
> and the spacing lock allows it (`no prior Blue` or at least one healthy reaction
> since the previous Blue). The carrying reaction is not spacing for its own
> following Reset. A scale candidate suppressed by the lock still counts as a
> healthy spacing reaction for later decisions.
>
> Line price is one third from the directional edge:
>
> ```text
> Bullish: low + (high - low) / 3
> Bearish: high - (high - low) / 3
> ```
>
> The source candle, start/end window, and strike provenance are unchanged.
>
> ## Reset Blue
>
> Reset Blue uses the exact reset event, `broken_level`, and one-fifth line price:
>
> ```text
> Bullish: low + (high - low) / 5
> Bearish: high - (high - low) / 5
> ```
>
> Its `source_extreme` is Low in Bullish and High in Bearish. Its
> `calculation_valid` is evaluated by the reflected strict prior-line stop and
> strict new directional extreme. Invalid Reset Blue objects remain available
> to A ownership logic; bridge serialization may filter them only according to
> the established public contract.
>
> ## Required tests
>
> Cover 0.618 equality, strict strike equality, pending intrabar confirmation,
> same-second penetration/break order, scale spacing, suppressed scale becoming
> the next reference, Reset Blue one-fifth geometry, invalid Reset provenance,
> and an exact Bullish/Bearish reflected pair.

## bridge-audit-mirror

> # Bridge and Order Audit Mirror
>
> Source module: `indicator/indicator-settings/backend/reaction_bridge.py`.
>
> ## Pipeline authority
>
> The bridge must orchestrate the same dependency chain for both directions:
>
> `Reaction -> Blue -> A -> S -> E -> StopAll`
>
> Python modules own all calculations. JavaScript/UI consumes serialized payloads
> and must not recreate reaction, strike, A, S, E, Order, or StopAll rules.
>
> ## Direction and range isolation
>
> Run each direction from empty state over the complete selected raw-candle
> range. Filter raw lower-time candles before aggregation so the selected range
> is inclusive at the start and includes `to + timeframe` as required by the
> source contract. Do not reuse a prior direction's caches, reaction numbers,
> ownership windows, or audit ledger except through explicitly passed immutable
> evidence. Preserve lower-time chronology and map each event to its containing
> main candle.
>
> ## Payload groups and fields
>
> Serialize the exact groups and key names:
>
> `reactions`, `resets`, `blueLines`, `aZones`, `sZones`, `eZones`, `stopAlls`,
> `orderAudit`.
>
> Prices are strings from exact Decimal values. Times are epoch conversions of
> the same source event. Indexes, direction, modes, family/formation names,
> counts, causes, source fields, and nullable fields follow the object matrix.
>
> The bridge may filter invalid/public objects only at the established display
> boundary. It must not change calculation ownership or silently erase internal
> evidence required by E/StopAll.
>
> ## Order Audit contract
>
> `serialize_order_audit` merges the independent S Order_A ledger and E order
> ledger by `(firstIndex, breakIndex)`. Preserve:
>
> - order direction (opposite to the parent direction);
> - reaction number and mode;
> - First/Break index/time;
> - BoxTop/BoxBottom values and both source index/time pairs;
> - stop level/source and optional stop hit index/time/event;
> - all cause records without duplicate causes.
>
> S Order_A causes are `parent-stop` records with `parentType="A"`, event stop
> time, and A source time. E causes include `parent-stop` with parent type/family
> and `reset-leg` with reset and boundary-break times. Carried-live evidence is
> preserved where present. Filter S causes by accepted A source times so a
> rejected A never appears in an accepted audit row.
>
> ## Verification
>
> Compare both directions field-by-field, including nulls and cause arrays. A
> matching reaction count or chart image is insufficient. Verify selected-range
> isolation, payload direction, source provenance, exact Decimal strings, and
> the final integrated reconciliation output.

## e-mirror

> # E Zone Mirror
>
> Source module: `indicator/Modules/5_E-zones/app/e_detector.py`.
>
> ## EZone fields
>
> Mirror every field listed in the object matrix. Flip `direction` and
> `order_direction`; preserve `family`, `number`, `parent_type`, causes, and all
> indexes/times/nullability. Negate parent/price/stop values and swap/negate
> order box values with their source owners.
>
> ## Strict geometry
>
> - Parent stop starts at the parent's exact decision event and uses the
>   directional strict stop (`Low < parent price` for Bullish, `High > parent
>   price` for Bearish).
> - Order stop crossing uses the order direction (`High > stop` when order is
>   Bearish, `Low < stop` when order is Bullish). Equality never stops an order.
> - Mode-A order stop scans the full contiguous context leg through Order Break,
>   including the anchor candle. Bullish order geometry uses maximum High for a
>   Bearish order; Bearish uses minimum Low for a Bullish order.
> - Mode-B inherits the previous opposite Reaction's semantic boundary: BoxTop
>   for a Bearish order and BoxBottom for a Bullish order, including source
>   index/time and any direct-gate/anchor exception.
>
> ## Order candidates and causes
>
> Direct parent-stop and Reset-leg creation are independent. A reaction may have
> both causes, and the audit must retain both without duplicate identities.
> `parent-stop`, `reset-leg`, and `carried-live` cause kinds remain unchanged;
> embedded times and reflected prices follow the matrix.
>
> Reset-leg evidence must prove the complete Reset -> crossing -> first valid
> geometry sequence. A Reset of a provisional order does not erase a proven
> order; it can create a replacement only under the source replacement gate.
> When a parent stops while an order is live, carry that order until its own
> strict stop. Do not relabel nested geometry as a new direct parent-stop order.
>
> ## Parent and family ownership
>
> The E sequence priority is fixed and direction-invariant:
>
> `E red > S red > E blue > S blue`
>
> The current `_SEQUENCE_PRIORITY` values encode this ordering. A lower-priority
> event remains valid output but cannot replace or separate the active dominant
> group. A later Red S can close an older Blue-E lifecycle before final audit.
>
> ## Reconciliation and deadlines
>
> Use the same fixed-point reconciliation for E and StopAll. Re-run order
> eligibility after S/StopAll changes until stable; do not use provisional audit
> rows as final eligibility. Preserve `blocked_order_first_times`, initial
> accepted Order Audit, sequence reset gates, carried-live owners, and range
> deadlines. A missing or changing E is diagnosed at the first upstream cause,
> not patched by inventing a downstream order.

## mirror-contract

> # Mirror Contract
>
> This file is the algebraic contract for every stage.
>
> ## Price and coordinate mapping
>
> ```text
> M(O,H,L,C) = (-O,-L,-H,-C)
> M(H) = -L
> M(L) = -H
> ```
>
> For an object with semantic upper and lower box fields, field names keep their
> meaning while their values and source owners map as follows:
>
> ```text
> new.box_top    = -old.box_bottom
> new.box_bottom = -old.box_top
> new.box_top_source_*    = old.box_bottom_source_*
> new.box_bottom_source_* = old.box_top_source_*
> ```
>
> This is a coordinate mapping, not a request to rename `BoxTop` to `BoxBottom`.
> All scalar prices (`price`, levels, extrema, boundaries, Fibonacci values,
> line prices, stop levels) change sign. Counts, indexes, timestamps, durations,
> mode strings, formation strings, family strings, flags, and nullability do not.
>
> ## Comparisons
>
> | Bullish | Bearish |
> | --- | --- |
> | `low < level` | `high > level` |
> | `low <= level` | `high >= level` |
> | `low >= level` | `high <= level` |
> | `high > box_top` | `low < box_bottom` |
> | `low < box_bottom` Reset | `high > box_top` Reset |
> | minimum low | maximum high |
>
> Equality never creates a strict crossing. If the source helper updates only on
> strictly better values, the mirror does too. If the source helper intentionally
> assigns equality to the last value, the mirror must intentionally do the same.
> There is no global earliest/last tie rule.
>
> ## Invariants
>
> Preserve chronology, indexes, selected range, source identity, event order,
> lower-timeframe ordering, null fields, rejected/internal status, counts,
> recursive numbering, and ownership graph. An intrabar event remains attached
> to its containing main candle using the same mapping.
>
> ## Direction and family
>
> The parent direction flips `bullish <-> bearish`. An Order direction is always
> the opposite of its parent direction. S/E `red` and `blue` are behavioral
> families and remain `red` and `blue`. StopAll has no color family of its own.
>
> ## Involution checks
>
> For each object and serialized payload, check:
>
> 1. `M(M(price)) == price` for every price field.
> 2. Box source indexes/times return to their original fields.
> 3. `None` remains `None`.
> 4. Strict/equality operators return to the source operator.
> 5. Cause tuples and parent identities return exactly.
> 6. Sort keys return the same chronology and tie owner.

## object-mirror-matrix

> # Object and Field Mirror Matrix
>
> This is the required field inventory for the current TradingBot contracts.
> When source code adds a field, update this matrix before mirroring it.
>
> ## Global field classes
>
> ### Invariant fields
>
> Preserve exactly: indexes, timestamps, display times, selected range,
> timeframe/durations, ordinals, numbers, counts, mode strings, formation type
> strings, family strings (`red`/`blue`), flags, `None`, ordering, and object
> identity/provenance references.
>
> ### Direction fields
>
> `bullish` becomes `bearish`; `bearish` becomes `bullish`. An order direction is
> the opposite of the parent direction in both halves. Internal role words such
> as FirstRed/FirstGreen are mapped only inside the reference-coordinate adapter.
>
> ### Price fields
>
> Negate exactly with `Decimal.copy_negate()` or an equivalent exact Decimal
> operation. Never round:
>
> `open`, `high`, `low`, `close`, `price`, `level`, `extreme`, `boundary`,
> `broken_level`, `source_extreme`, `fibonacci_level`, `line_price`,
> `stop_level`, `parent_price`, `a_price`, `continuation_level`, and all order
> box/stop prices.
>
> ### Upper/lower box fields
>
> Field names keep semantic meaning. Values and source owners swap while negating:
>
> ```text
> new.box_top = -old.box_bottom
> new.box_top_source_index/time = old.box_bottom_source_index/time
> new.box_bottom = -old.box_top
> new.box_bottom_source_index/time = old.box_top_source_index/time
> ```
>
> ## Reaction objects
>
> ### `Candle`
>
> Fields: `index`, `timestamp`, `display_time`, `tag`, `open`, `high`, `low`,
> `close`. Preserve all identity/time fields. Reflect OHLC with
> `O'=-O, H'=-L, L'=-H, C'=-C`. Public market `tag` remains the chart result
> (`Open <= Close` is GREEN, including doji). A reference-coordinate adapter may
> swap GREEN/RED roles for executing the Bullish state machine, but must map the
> result back without recoloring market candles.
>
> ### `Candidate`
>
> Fields: `first_idx`, `first_time`, `box_top_source_idx`,
> `box_top_source_time`, `box_top`, `box_bottom_source_idx`,
> `box_bottom_source_time`, `box_bottom`, `mode`, `anchor_idx`, `anchor_value`,
> `leg_boundary_value`, `break_idx`, `break_time`, `intrabar_start`,
> `cross_direction_origin`, `cross_direction_chain_owner`.
>
> Preserve indexes/times/mode/flags/nulls. Apply the upper/lower box mapping to
> box values and source fields. Negate `anchor_value` and
> `leg_boundary_value`; preserve `anchor_idx`. `break_idx`, `break_time`, and
> `intrabar_start` remain chronological.
>
> ### `ResetEvent`
>
> Fields: `index`, `display_time`, `second_time`, `broken_level`,
> `from_first_idx`. Negate only `broken_level`; preserve the owner First index and
> the exact optional lower-time event.
>
> ### `IntrabarAnalysis`
>
> Fields: `event_second`, `extreme`, `extreme_source`. Mirror the nested Candle,
> negate `extreme`, and preserve the source identity/index/time.
>
> ### `DetectionResult`
>
> Fields: `direction`, `reactions`, `resets`, `start_index`, `end_index`.
> Flip direction, mirror nested objects, and preserve range bounds and list order.
>
> ## Blue Line objects
>
> ### `ScaleStrike`
>
> Fields: `source_index`, `source_time`, `extreme`. Negate `extreme`; preserve the
> source and chronology.
>
> ### `BlueLine`
>
> Fields: `direction`, `kind`, `reaction_number`, `previous_strike_count`,
> `strike_count`, `fibonacci_level`, `source_index`, `source_time`,
> `source_extreme`, `broken_level`, `line_price`, `start_time`, `end_time`,
> `calculation_valid`.
>
> Flip direction. Preserve `kind` (`scale` or `reset`), counts, times, and
> `calculation_valid`. Negate price fields. A reset's `broken_level` is the
> reflected opposite box boundary; its source index/time remains the reset
> candle. Invalid Reset Blue objects remain internal evidence and must not be
> silently removed before A ownership is resolved.
>
> ## A objects
>
> ### `BlueState`
>
> Fields: `ordinal`, `line`, `formation_index`, `formation_time`, `stop_index`,
> `stop_time`, `stop_event_time`, `stop_level`, `stop_event_extreme`.
>
> Preserve ordinals, nested line identity, indexes, times, and nulls. Mirror the
> nested Blue Line and negate the two price fields.
>
> ### `AZone`
>
> Fields: `direction`, `blue_1_ordinal`, `blue_2_ordinal`,
> `blue_1_source_time`, `blue_2_source_time`, `blue_1_stop_time`,
> `blue_2_stop_time`, `blue_1_stop_level`, `blue_2_stop_level`,
> `continuation_level`, `continuation_source_index`, `continuation_source_time`,
> `trigger_index`, `trigger_time`, `trigger_event_time`, `reaction_number`,
> `reaction_first_time`, `reaction_break_time`, `source_index`, `source_time`,
> `price`.
>
> Flip direction and negate all listed price fields. Preserve every ordinal,
> source index/time, stop event, reaction identity, and the exact A source candle.
>
> ## S objects
>
> ### `SZone`
>
> Fields: `direction`, `color`, `formation_type`, `a_ordinal`, `a_source_index`,
> `a_source_time`, `a_price`, `a_stop_index`, `a_stop_time`,
> `a_stop_event_time`, `order_direction`, `order_reaction_number`, `order_mode`,
> `order_first_index`, `order_first_time`, `order_break_index`,
> `order_break_time`, `order_confirmation_time`, `order_box_top`,
> `order_box_top_source_index`, `order_box_top_source_time`, `order_box_bottom`,
> `order_box_bottom_source_index`, `order_box_bottom_source_time`,
> `order_stop_level`, `order_stop_source_index`, `order_stop_source_time`,
> `reset_reaction_number`, `reset_time`, `source_index`, `source_time`, `price`,
> `decision_index`, `decision_time`, `decision_event_time`.
>
> Flip only `direction` and `order_direction`; preserve `color` and
> `formation_type` strings. Negate all scalar prices and apply the upper/lower
> box/source swap to order boxes. Preserve all order indexes/times, A-stop
> events, reset ownership, and decision chronology. For Type 3, every Order
> field is `None` in both directions; do not synthesize an Order.
>
> ## E objects
>
> ### `EZone`
>
> Fields: `direction`, `family`, `number`, `parent_type`, `parent_source_index`,
> `parent_source_time`, `parent_price`, `parent_stop_index`, `parent_stop_time`,
> `parent_stop_event_time`, `order_direction`, `order_reaction_number`,
> `order_mode`, `order_causes`, `order_parent_stop_cause_time`,
> `order_reset_leg_reset_time`, `order_reset_leg_break_time`, `order_first_index`,
> `order_first_time`, `order_break_index`, `order_break_time`,
> `order_confirmation_time`, `order_box_top`, `order_box_top_source_index`,
> `order_box_top_source_time`, `order_box_bottom`,
> `order_box_bottom_source_index`, `order_box_bottom_source_time`,
> `order_stop_level`, `order_stop_source_index`, `order_stop_source_time`,
> `source_index`, `source_time`, `price`, `decision_index`, `decision_time`,
> `decision_event_time`.
>
> Flip `direction` and `order_direction`; preserve `family`, `number`, parent
> type, causes, and all provenance/time fields. Negate parent/price/stop values
> and swap/negate order boxes and their source owners. Cause kinds remain the
> same (`parent-stop`, `reset-leg`, `carried-live`); only embedded price values,
> if any, reflect.
>
> ### `OrderMatch` internal tuple
>
> The E detector's `OrderMatch` positions are: reaction number, reaction object,
> confirmation time, stop level, stop source index, stop source time, optional
> stop-cross tuple `(index, main time, event time)`, cause tuple, optional parent
> stop cause time, optional reset time, optional reset boundary-break time.
>
> Preserve tuple position, identity, chronology, causes, and nullability. Negate
> only the stop level and mirror the nested reaction box. A synthetic/direct
> order object must expose the same Candidate box/source/mode contract; it may
> not omit fields merely because it is not present in the published Reaction
> list.
>
> ### `_CrossIndex` directional search
>
> The cached minimum tree answers first strict Low `< level`; the maximum tree
> answers first strict High `> level`. Reflection swaps which query is used but
> preserves the first chronological match. Equality must be pruned as non-crossing.
>
> ## Internal Order Audit ledgers
>
> ### S Order_A entry
>
> Fields: `reaction_number`, `reaction`, `confirmation_time`, `stop_level`,
> `stop_source_index`, `stop_source_time`, `a_source_time`,
> `a_stop_event_time`, `a_causes`. The key is `(reaction.first_idx,
> reaction.break_idx)`. `a_causes` contains unique `(A source time, A stop event
> time)` pairs. Mirror reaction and stop price; preserve identity, times, key,
> and every accepted cause.
>
> ### E Order entry
>
> Fields: `reaction_number`, `reaction`, `confirmation_time`, `stop_level`,
> `stop_source_index`, `stop_source_time`, optional `stop_cross`, and `causes`.
> The key is the same First/Break identity. Causes are sets of parent-stop or
> reset-leg tuples until serialization. Mirror reaction/stop price; preserve
> exact optional stop-cross chronology and cause provenance.
>
> ## StopAll objects
>
> ### `StopAll`
>
> Fields: `direction`, `number`, `source_index`, `source_time`, `price`,
> `decision_index`, `decision_time`, `decision_event_time`, `gate_type`,
> `gate_event_time`, `stopped_behavior_type`, `stopped_behavior_key`,
> `stopped_behavior_count`, `underlying_e_family`, `underlying_e_number`,
> `order_direction`, `order_reaction_number`, `order_mode`, `order_causes`,
> `order_parent_stop_cause_time`, `order_reset_leg_reset_time`,
> `order_reset_leg_break_time`, `order_first_index`, `order_first_time`,
> `order_break_index`, `order_break_time`, `order_confirmation_time`,
> `order_box_top`, `order_box_top_source_index`, `order_box_top_source_time`,
> `order_box_bottom`, `order_box_bottom_source_index`,
> `order_box_bottom_source_time`, `order_stop_level`,
> `order_stop_source_index`, `order_stop_source_time`, `stop_index`,
> `stop_time`, `stop_event_time`.
>
> Flip direction and order direction. Preserve StopAll number, gate type/event,
> behavior key/count, and underlying E family/number. Negate price/stop values;
> swap/negate order boxes and preserve all source fields and optional final stop.
>
> ## Serialized payload fields
>
> The bridge must preserve the exact key names and nullability. The primary
> groups are `reactions`, `resets`, `blueLines`, `aZones`, `sZones`, `eZones`,
> `stopAlls`, and `orderAudit`. Every serialized price is a string; every time is
> the epoch conversion of the same event; indexes are unchanged.
>
> `orderAudit` entries preserve `direction`, reaction identity/mode, First/Break
> identity, both order box edges and source fields, stop level/source, optional
> stop hit fields, and all cause records. `parent-stop` records keep parent type,
> family, event time, and parent source time. `reset-leg` records keep reset and
> boundary-break times. Rejected A causes must not leak into accepted audit rows.

## reaction-mirror

> # Reaction Mirror
>
> Source module: `indicator/Modules/1_reaction-detector/app/Reaction-detection-new.py`.
>
> ## Market and reference coordinates
>
> The public candle tag is always produced by `Open <= Close => GREEN`, so a
> doji is GREEN in both directions. The Bearish detector may execute the
> Bullish reference state machine over a read-only reflected view that negates
> OHLC and swaps internal GREEN/RED roles. The adapter must mirror the result
> back and must not recolor the market candle.
>
> ## Candidate and result mapping
>
> Mirror `Candle`, `Candidate`, `ResetEvent`, `IntrabarAnalysis`, and
> `DetectionResult` exactly as specified in the object matrix. In particular:
>
> - Bullish `FirstRed` becomes the internal Bearish `FirstGreen` role.
> - Bullish BoxTop remains semantic upper bound and is `-old BoxBottom`.
> - Bullish BoxBottom remains semantic lower bound and is `-old BoxTop`.
> - `anchor_idx`, `break_idx`, `intrabar_start`, flags, and all source identities
>   remain chronological and unchanged.
>
> ## State-machine substitutions
>
> | Bullish reference branch | Bearish mirror |
> | --- | --- |
> | GREEN run peak before FirstRed (`maximum_high`) | RED run bottom before FirstGreen (`minimum_low`) |
> | breakout `second.high > BoxTop` | breakdown `second.low < BoxBottom` |
> | track minimum lower-time Low before breakout | track maximum lower-time High before breakdown |
> | Mode-A invalidation `low < frozen leg floor` | Mode-A invalidation `high > frozen leg ceiling` |
> | Reset `low < confirmed BoxBottom` | Reset `high > confirmed BoxTop` |
> | post-breakout reset `low < BoxBottom` | post-breakdown reset `high > BoxTop` |
> | same-direction FirstRed after reset | same-direction FirstGreen after reset |
> | opposite Anchor boundary extension by Low/High | reflected boundary extension by High/Low |
>
> Every displayed reaction still has `mode` `A` (Leg-Start) or `B` (Normal).
> Normal search must not run before the first complete leg-start reaction.
>
> ## Strict chronology and ownership
>
> - Use lower-timeframe timestamps to decide event order inside one main candle.
> - A reset that occurs before a breakout/breakdown cancels the waiting candidate
>   and opens a new A leg.
> - If a confirmation candle also contains a post-break/reset event, record the
>   confirmed reaction and reset event in source event order.
> - A candidate's first strict outer-boundary crossing owns invalidation; a
>   later nested candidate cannot take ownership while the first is unresolved.
> - A cross-direction Anchor may extend only the outer boundary; it cannot shrink
>   the candidate's own opposite edge.
> - The confirmation candle may open the next Normal Search only when the source
>   state machine permits it; preserve the complete-candle/remainder rule.
>
> ## Equal extrema and intrabar sources
>
> `minimum_low` and `maximum_high` helpers update only on a strict improvement,
> so equal values keep the source selected by that helper. Do not impose a
> global tie rule. A lower-time extreme used to refine a breakout/breakdown must
> retain its exact second event and containing main-candle source.
>
> ## Bearish implementation guard
>
> Prefer one Bullish reference state machine plus a tested coordinate adapter
> when that is the maintained architecture. If a separate Bearish branch is
> necessary, prove each branch against the reference ledger and independent
> Bearish fixtures. A full-file text reflection is not proof of independent
> Bearish correctness.

## s-mirror

> # S Zone Mirror
>
> Source module: `indicator/Modules/4_S-zones/app/s_detector.py`.
>
> ## Canonical S formation names
>
> The current source stores `SZone.formation_type` as:
>
> | Canonical source value | Meaning | Order metadata |
> | --- | --- | --- |
> | `simple` | ordinary or pre-order candidate path | normally present for final ordered S |
> | `advanced` | nested aligned Reaction wholly inside Order box | present |
> | `type3` | Reset-leg candidate before a new Order | all Order fields are `None` |
>
> If another document calls these Type 1/2/3, verify that mapping against the
> current source/tests before changing labels. Do not invent a fourth type or
> rename a behavioral family.
>
> ## SZone field and lifecycle invariants
>
> Mirror every `SZone` field in the object matrix. The parent direction flips;
> `order_direction` remains the opposite direction; `color` (`blue` or `red`)
> and `formation_type` remain behavioral labels. All order boxes swap/negate;
> all times, indexes, A-stop events, reset fields, and decision events remain
> chronological. A Type 3 has `order_direction=None`, all order identity,
> confirmation, box, and stop fields `None`, and only reset-reaction/reset-time
> metadata populated.
>
> ## Common S gates
>
> 1. Audit every stopped A independently before S ownership/cycle filters.
> 2. Find the first strict A stop after A confirmation:
>    Bullish Low `<` A price; Bearish High `>` A price.
> 3. Start a fresh opposite Order search strictly after that exact lower-time
>    stop event. Confirmation must be strictly later than the A stop.
> 4. A newer A confirmed before the older A stops owns the unopened S lifecycle,
>    but does not erase the Order gender created by the older strict stop.
> 5. A stopped A reserves its S continuation. A decided S reopens ownership at
>    its source and prevents an A source inside its ownership window from being
>    treated as an independent later A.
>
> ## Candidate geometry and timing
>
> - Candidate source is a directional extreme from the required inclusive
>   interval. Ordinary candidate helper uses strict improvement (first owner on
>   equality); Type 3 reset-leg helper intentionally assigns equality to the
>   last candle. Preserve these helper-specific policies.
> - Candidate event time is the first lower-time event that reaches its exact
>   level, not merely the main candle open.
> - Candidate timing compares the opposite Order boundary with the A-stop
>   candle extreme. Equality belongs to the after-order path.
> - In pre-order logic, use the A-stop-through-Order-First range and require
>   strict candidate penetration before treating it as pre-order.
> - In post-order logic, use the selected trend Reaction confirmation as the
>   candidate decision start.
> - When candidate and Order stop cross in the same lower-time event, return no
>   S. The first separate Order stop wins Red; otherwise a qualified candidate
>   cross can be Blue.
> - A candidate cross is qualified by the same-direction Reset Blue being formed
>   no later than the cross or by an ordinary aligned Reaction completed after
>   behavior start and no later than the cross. An unqualified pre-order cross
>   may be a diagnostic fallback only; it is not a final S.
>
> ## S path 1: Simple (ordinary/pre-order)
>
> The simple source range is inclusive Order Break through aligned Reaction
> Break. It chooses the source directional extreme with the ordinary tie policy.
> For a valid pre-order candidate, source is the A-stop-through-Order-First
> extreme and the decision race starts at the candidate's exact event time.
>
> Mirror all pre-order rejection cases: no aligned Reaction, no strict
> penetration, candidate cross before the required Reaction/Reset evidence,
> simultaneous candidate and Order stop, and a later fallback that is not a
> qualified final S. Rejected A sources must not appear in the accepted Order
> Audit causes.
>
> ## S path 2: Advanced (nested)
>
> An advanced candidate uses the order boundary corresponding to the trend
> direction (`Order BoxBottom` source in Bullish, `Order BoxTop` source in
> Bearish) and the first aligned Reaction that:
>
> - starts strictly inside the Order First/Break interval;
> - breaks no later than the Order Break;
> - confirms no later than Order confirmation; and
> - is wholly contained in the Order box (`trend BoxTop <= order BoxTop` and
>   `trend BoxBottom >= order BoxBottom`, with reflected values).
>
> If no nested Reaction qualifies, continue through the simple post-order path.
> Do not accept a partially outside Reaction or use a later nested candidate.
>
> ## S path 3: Type 3 Reset-leg, no Order
>
> Type 3 is the exact reset-leg mirror and remains Blue in both directions.
>
> 1. Build the eligible opposite Reaction set whose confirmation is at or before
>    the A stop and which has no owner Reset at or before that stop.
> 2. For a later eligible opposite Reset, use the inclusive owner Order_B Break
>    through Reset interval.
> 3. Choose the directional extreme with the `last-on-equality` helper:
>    Bullish minimum Low, Bearish maximum High; equal extrema belong to the last
>    candle in that interval.
> 4. Scan lower-time events strictly from Reset time until the next Order
>    deadline for a strict candidate cross (`Low < level` or `High > level`).
> 5. Require at least one aligned trend Reaction confirmation strictly after the
>    A stop and no later than the crossing.
> 6. The earliest crossing wins. The decision main candle contains that exact
>    lower-time event; reset owner number/time are retained.
> 7. Emit `color="blue"`, `formation_type="type3"`, and no Order metadata.
>
> Type 3 must never be promoted to Red merely because its reflected geometry
> resembles an Order path, and it must not seed an E chain as if it had an Order.
>
> ## Color and ownership
>
> S color is decided by behavior, not market direction. Red means the opposite
> Order stop wins the race; Blue means the qualified candidate wins. Preserve
> the S/E family names through reflection. A Red S can supersede a Blue-E
> lifecycle under the established E ownership rules; a Type 3 Blue does not
> gain Order metadata to force such a supersession.
>
> ## Order Audit coupling
>
> `SDetector.order_audit` is an independent ledger keyed by `(order first,
> order break)`. Populate it for every stopped A before S output filters. Keep
> first A source/stop causes, order reaction/mode, confirmation, stop level and
> source, and all cause deduplication. Serialize only causes whose A source was
> accepted for the requested direction; rejected causes cannot leak downstream.

## stage-checklist

> # Stage Checklist
>
> Use this checklist with the object matrix and stage references.
>
> ## Before editing
>
> - Read `AGENTS.md`, current handoff, algorithm docs, source, tests, and diff.
> - Identify the Bullish authority and the Bearish implementation seam.
> - Record versions and selected range/timeframe.
> - Build a branch/field/tie/provenance ledger.
> - Resolve every ambiguity or stop and ask.
>
> ## During editing
>
> - Keep price reflection separate from chronology and provenance.
> - Preserve strictness and helper-specific tie policy.
> - Keep market tags unchanged; use explicit internal role adapters.
> - Preserve nullability and rejected/internal objects.
> - Do not duplicate upstream rules in downstream modules.
> - Do not let a later module repair an earlier-stage mismatch.
>
> ## After editing
>
> - Run source syntax/compile checks and focused stage tests.
> - Run Bullish regression and independent Bearish fixtures.
> - Run involution/metamorphic checks.
> - Compare every serialized field, source owner, cause, and null.
> - Run the integrated bridge and selected-range isolation checks.
> - Sync docs, versions, package copies, and hashes.

## stopall-mirror

> # StopAll Mirror
>
> Source module: `indicator/Modules/6_StopAll/app/stopall_detector.py`.
>
> ## Strict stop
>
> StopAll uses the exact lower-time stop from each accepted behavior's decision
> event:
>
> ```text
> Bullish: lower Low < behavior price
> Bearish: lower High > behavior price
> ```
>
> Equality does not stop. Map the lower event to the same containing main candle
> index/time and preserve its exact event timestamp.
>
> ## Sequence priority and grouping
>
> The direction-invariant priority is:
>
> `S blue < E blue < S red < E red`
>
> An active E group dominates an S group. Within one E family, a higher E number
> dominates a lower number. A higher-numbered Blue E cannot replace an active Red
> group. A lower-priority event remains valid output but cannot separate or
> replace the active dominant group.
>
> When the minimum confirmed group size is reached and the parent strict stop is
> before the incoming E decision, emit StopAll with the source E's order data,
> gate type/event, stopped behavior type/key/count, and recursive number. A
> strict stop of active members emits a `stopall-stop` gate, removes stopped
> members, appends the new StopAll as active, and resets grouping state.
>
> ## Object mapping
>
> Mirror every StopAll field. Direction and order direction flip; number, gate
> type, behavior key/count, underlying E family/number, causes, and all chronology
> remain unchanged. Negate price/stop fields and swap/negate order boxes. Final
> `stop_index`, `stop_time`, and `stop_event_time` remain optional and preserve
> nullability.
>
> StopAll has no S/E color of its own. Do not rename its underlying family or
> promote/demote an E/S family because the price direction changed.

## validation-contract

> # Validation Contract
>
> ## Evidence classes
>
> - `verified`: independently exercised Bearish behavior with expected rules.
> - `reflection-checked`: exact transformed Bullish fixture parity only.
> - `diagnostic`: observed source/data behavior without a complete oracle.
> - `skipped`: not run, with the reason stated.
> - `unresolved`: mismatch or ambiguity remains.
>
> Never present reflection parity as independent Bearish correctness.
>
> ## Required properties
>
> For a valid Bullish fixture `x` and transformed fixture `M(x)`:
>
> - direction changes only where specified;
> - chronology, index, range, and event order are identical;
> - all price values are reflected exactly with Decimal sign copying;
> - BoxTop/BoxBottom and source owners follow the object matrix;
> - all strict equality boundaries remain non-crossing;
> - counts, modes, families, nulls, causes, and numbering are preserved;
> - twice-reflected objects equal the originals.
>
> ## Required adversarial cases
>
> Test doji, equality at every boundary, equal extrema, intrabar races,
> same-candle chronology, Mode A/B, Reset, invalid heads, suppressed Scale,
> double-stop A, S pre-order, S post-order, S advanced, S Type 3, Order_A audit,
> Reset-leg and carried-live Orders, E deadlines, family dominance, StopAll
> recursion, and ranges with no prior state.
