---
title: TradingBot knowledge and exact mirror procedure
document_role: procedure
lifecycle: maintained
owner: ai-engineering-workflow
scope:
  - Portable rule retrieval, engine teaching and bidirectional validation
created_at: 2026-12-19T22:11:04+03:30
last_modified_at: 2026-12-19T22:11:04+03:30
---

# Knowledge, semantic teaching and directional mirror procedure

This procedure adapts project-specific TradingBot Intelligence retrieval and Mirror Trading Pipeline instructions for any assistant. [Root AGENTS.md](../../../AGENTS.md) governs authority. The historical mirror material remains available in the [archive](../../archive/ai/README.md), including the older object matrix and stage checklists. Its historical paths and assumptions must be checked against current Source and References.

## 1. Retrieve current normative and executable evidence

If TradingBot Intelligence tools are available, begin with `system.authority` and `system.retrieval`. Search for the applicable entity and read its note, linked relations, status, validity/authority and warning/sync review fields. Default searches may hide unresolved or invalid-for-reasoning entities; use explicit identifiers/diagnostic access when investigating discrepancies. Typical relevant entities include `core.invariants`, `core.pipeline`, `workflow.operating`, `version.current`, `source.source_manifest`, `source.reference_registry`, `source.reference_consistency`, `algorithm.raw` and `algorithm.orderaudit`. Confirm live tool support and actual IDs.

Use captured source excerpts for executable claims and normative notes for intended rules. Check hash-pinned local Vault Reference copies, registry and Source Manifest. If configured with an external Engine root, compare its actual bytes and pins. Distinguish a healthy standalone Vault from a newer checkout with different Reference pins. `verify_vault(mode="knowledge")` checks the knowledge store; `verify_vault(mode="full-data")` is required before claiming that registered RAW data was checked. Empty registered RAW or fixture stores can be `EMPTY_BY_DESIGN` and their market regression status `NOT_TESTED`. A saved expectation or fixture does not establish a fresh run.

When MCP/plugin is absent, locate an independently authorized current TradingBot Intelligence CLI and its configured Vault, if available. Consult CLI help rather than guessing arguments. An installed plugin may expose `vault_cli.py` with `verify --mode knowledge`. The project is still understandable through its current accepted [Bullish Reference](../../../engine/algorithms/TradingBot_Bullish_Algorithm_Reference_V5.4.33_Source_Synchronized.md), [Bearish Reference](../../../engine/algorithms/TradingBot_Bearish_Algorithm_Reference_V5.4.33_Source_Synchronized.md), [primary-structure companion](../../../engine/algorithms/TradingBot_Primary_Structures_and_True_False_Algorithm_Reference.md), [position reference](../../../engine/algorithms/TradingBot_Position_Algorithm_Reference.md) and actual Source. Discover the current pair dynamically if filenames/versions change. State unavailable authority; do not manufacture a rule or claim unperformed verification.

## 2. Teaching and ambiguity intake

Read the complete current user-provided normative page/Reference before changing taught rules. Capture the user's explanation, conditions, exceptions and subsequent clarifications separately from example geometry. A schematic represents stipulated labels and relationships; its candle drawing does not need to reproduce the actual underlying Order stop or every native condition.

During teaching maintain an ordered list of confirmed rules and unresolved points. Reflect them in simple Persian if requested. Collect all genuine unresolved questions at the end, unless an answer is needed to follow subsequent teaching. Before implementing, obtain the user's explicit implementation instruction and derive the intended complete general rules. Follow agreed module boundaries and mark past training as historical.

A material ambiguity question names the stage and Source symbol/path, exact relevant rule/condition, candidate interpretations, minimal indexed OHLC example with native event times when useful, downstream effects, and precise decision. Do not modify the affected semantic path until the necessary choice is known.

## 3. Exact directional reflection

For a pricing mirror, use the mathematical involution `M(O,H,L,C)=(-O,-L,-H,-C)` as a reasoning/test transformation where applicable. Use the current source's Decimal-safe negation and preserve exact representation/ownership. Chronology never reverses.

| Directional meaning | Mirrored meaning |
| --- | --- |
| Low or strict below | High or strict above |
| `value < level` | `value > level` |
| `value >= level` | `value <= level` |
| Minimum Low | Maximum High |
| Upper BoxTop breakout | Lower BoxBottom breakdown |
| Reset below BoxBottom | Reset above BoxTop |
| Internal FirstRed role | Internal FirstGreen role |
| Opposite-direction physical Order | Opposite-direction physical Order |

Preserve strictness, equality tie policy and source owner; swap upper/lower box values and their corresponding source indexes/times under exact negation. Preserve indexes, timestamps, order, range bounds, duration, count, ordinal, ID, mode, nullability, candidate lifetime, parent/cause and source/stop links. Market doji remain GREEN according to the existing market candle contract; a reflected internal coordinate adapter can map internal roles without recoloring the public market tag. S/E red and blue are behavioral family names and remain their family under direction change.

Apply the mirror twice in relevant metamorphic tests and confirm original coordinates, provenance, nulls and serialized fields. Check accepted intentional asymmetries rather than assuming every rule is mechanically mirrored. Track all fields in current native objects and bridge; historical matrix cannot replace newly added fields.

## 4. Stage ledger and checks

Before a substantive directional change, inventory each changed branch, helper, state field, object field, comparison, tie policy, creation/confirmation/stop role and related test. Classify price-directional values, invariant chronology, provenance, counts/identity, family, and presentation-only fields. Identify accepted rule and exact source for each changed decision. Use actual stage order and shared native Order ledger.

| Native stage | Representative proof obligations |
| --- | --- |
| Reaction / Reset | Modes A/B, valid/invalid heads, internal and opposite ownership, strict boundaries, doji, equal extrema, same main-candle native ordering and range isolation. |
| Blue | Scale and Reset, actual stop and strike chronology, invalid/suppressed records retained where needed for native A ownership. |
| A | Regular and special/double-stop A, first eligible owner, exact extrema, activation/cancellation boundaries and A Order causes. |
| S | Applicable simple, advanced and Type 3 formation paths; red/blue family eligibility, independent accepted A/S causes and valid transition/stop chronology. |
| E | Parent and consumed S ownership, red/blue chains, first valid native stop, exact physical Order source and exception gates, recursive reconciliation/replacement. |
| OrderAudit / Order_B | All independent valid causes, physical First/Break identity, accepted/retired evidence, reset legs, carried/self-invalidating causes, parent-stop deadlines, stable creation/confirmation/stop chronology. |
| StopAll | Independent family behavior, progression/numbering, dominant lifecycle, accepted Reset/cancellation and stop events. |
| PH/PL and reversal | Independent cycles, protected PL-1/PH-1, point confirmation by first eligible canonical stopped Order, source extreme, transition as a later distinct event when required, isolate regimes and preserve first Reaction. |
| Bridge and Chart | Complete nullability, stable price representation, source/event identity, object/cause ordering, optional auxiliary projections, final verdicts, independent presentation/visibility. |

Use accepted current Sources and tests for details. Keep Python calculation authority for native decisions; Chart consumes finalized output. Find first divergence before altering further stages. Never hard-code known expected fixtures or draw a label to hide native mismatch.

## 5. Acceptance

Test strict equality at changed bounds, equal extremes, doji, actual finest-native chronology, same-candle event races, range isolation and empty initial state for both directions. Use independent direction-specific fixtures/RAW beyond reflection parity. Check native and public identities, all relevant causes, nullability, exact stable serialization and Live continuation versus fresh Apply. For implementation-only work use the preserved baseline and performance acceptance process in [Zero-Difference Refactor](../development/zero-difference-refactor.md).

Record exact checkout, current reference and rule authority, changed stage/field, direction, symbol/timeframe/range, selection ledger, clarification record, test/reproduction input and hashes. Report reflection parity, independent verification, diagnostic cases, skipped cases and unresolved/blocked cases separately. Do not declare complete directional verification from a mirrored test or schematic alone.
