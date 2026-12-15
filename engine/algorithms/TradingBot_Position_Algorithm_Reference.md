---
title: TradingBot Position Algorithm Reference
document_role: reference
lifecycle: maintained
owner: engine/algorithms
scope:
  - buy-and-sell-position-setups
  - position-public-output
  - foundation-liquidity
  - stopall-liquidity
created_at: 2026-11-26T23:47:55+03:30
last_modified_at: 2026-12-13T22:53:26+03:30
---

# TradingBot position algorithm

The Engine derives chart position setups from finalized indicator behavior, direction, and closed market candles. Bullish regimes are eligible for Buy setups. Bearish regimes are eligible for Sell setups. Use the actual regime at the event being evaluated, including in a calculation requested for one direction. Each reversal starts a fresh scope in the incoming direction. Type 1 is available before the first directional StopAll or directional primary. Type 2 is available before the first directional primary. Type 3 follows the directional primary sequence until reversal. Entry and stop state belong to their own families.

The approved Notion teaching page `position` (`42496a3f-e412-8081-b25e-cb8b0ffcfe8c`) and the user's subsequent clarifications define these rules. The [Primary Structures and True/False reference](TradingBot_Primary_Structures_and_True_False_Algorithm_Reference.md) defines the underlying regime boundaries, accepted PL and PH points, and published T/F labels. The [project authority model](../../AGENTS.md) governs any discrepancy between these rules and executable behavior. The position calculation consumes finalized indicator results to publish chart schematics.

## Direction, entry, and price boundaries

The **anchor** supplies the stop price. The **trigger** supplies the confirmation candle. For an S-triggered setup, the trigger can be either S Blue or S Red, regardless of the S's own T/F label. A Foundation anchor is any accepted group-one S or E. Wherever the rules require a T or F, read the current published indicator label for the anchor at that calculation horizon, including when replaying history.

| Rule | Bullish Buy | Bearish Sell |
| --- | --- | --- |
| Directional primary points | PL-1, PL-2, PL-3 | PH-1, PH-2, PH-3 |
| Stop price from the anchor source candle | Low | High |
| Inclusive S geometry for Type 1 and Type 2 | S source Low ≥ anchor Low | S source High ≤ anchor High |
| Strict S geometry for Type 3.1 | S source Low > PL-1 Low | S source High < PH-1 High |
| Strict stop in RAW | Low < stop price | High > stop price |

Use the following event times for separate purposes.

1. **Source formation.** Use the accepted source candle and the finest authoritative RAW chronology to determine when its source extreme formed. Source order governs window assignment and StopAll ownership. Use exact formation events to determine whether an anchor preceded S, whether an S formed before a strict crossing, and whether a replacement F formed at or after its prerequisite stop. A bucket timestamp identifies the source candle and can precede the exact event inside it.
2. **Confirmation.** The anchor must have confirmed by the trigger's confirmation. Both confirmation candles must be closed at entry. The entry price is the Close of the trigger's closed analysis-timeframe confirmation candle. The entry time identifies that bucket. S confirmation supplies the entry for every type except 3.2 and 3.3. Primary confirmation supplies the entry for Types 3.2 and 3.3. Select the first eligible S by exact confirmation time, with source order as the tie-break.
3. **Strict stop.** Use the first strict adverse crossing in the applicable chronology. Touching the stop price leaves the setup unstopped. An anchor whose level strictly crosses at or before the prospective S formation is ineligible for that S. If S forms first and the level strictly crosses before the confirmation candle closes, publish the setup at that close and record the actual earlier stop. That crossing can unlock the corresponding `.2` under the same window or stage rules. An F formation at the exact prerequisite stop event meets the start boundary for the `.2` search. A strict stop after entry also retains the drawing.

The 4R extension has no effect on selection, state transitions, or subsequent stop eligibility. A target touch leaves the setup eligible to register a later strict stop.

## Setup identifiers

| Family | Buy type | Buy algorithm | Sell type | Sell algorithm |
| --- | --- | --- | --- | --- |
| Foundation T | `1.1B` | `Buy_Foundation_T` | `1.1S` | `Sell_Foundation_T` |
| Foundation F | `1.2B` | `Buy_Foundation_F` | `1.2S` | `Sell_Foundation_F` |
| Foundation liquidity and upgrade | `1.3B` | `Buy_Foundation_L+1` | `1.3S` | `Sell_Foundation_L+1` |
| StopAll T | `2.1B` | `Buy_StopAll_T` | `2.1S` | `Sell_StopAll_T` |
| StopAll F | `2.2B` | `Buy_StopAll_F` | `2.2S` | `Sell_StopAll_F` |
| StopAll after favorable breakout | `2.3B` | `Buy_StopAll_+1` | `2.3S` | `Sell_StopAll_+1` |
| First directional primary | `3.1B` | `Buy_PL1` | `3.1S` | `Sell_PH1` |
| Second directional primary | `3.2B` | `Buy_PL2` | `3.2S` | `Sell_PH2` |
| Third directional primary | `3.3B` | `Buy_PL3` | `3.3S` | `Sell_PH3` |

## Type 1 — Foundation

Use the beginning of the calculation or incoming trend through the first StopAll or directional primary. Both the anchor and S must be sourced in the window. The trigger candle must close strictly before the boundary forms in RAW.

1. **1.1** uses the first eligible S following a Foundation T. Select in exact S confirmation order, with the earliest eligible anchor by source as the tie-break. Take at most one entry.
2. **1.2** requires a strict stop of 1.1 within that window. Consider Foundation F anchors formed at or after that stop and strictly larger than every earlier Foundation behavior in the window. An earlier behavior counts regardless of verdict or entry eligibility. Use the first eligible S following a qualifying F and take at most one entry.
3. **1.3** is independent of 1.1 and 1.2. Start with the first available published Foundation liquidity line. Keep its source behavior's family, color and E number for the upgrade rule. For a Blue origin, require a later S Red or the Blue E at exactly the next number. For a Red origin, require the Red E at exactly the next number. Treat S as number zero within its color. The upgrade may itself make the line visible and may supply the F if its verdict is F. Otherwise consider each new F sourced after the upgrade. An eligible upgrade must be available by the entry S confirmation close. Use the F as the stop anchor and the first eligible later S as the entry. Require the line to stay active through the S confirmation close. A newer confirmed identical F in the same repetition group replaces the older line for this entry calculation. When a line expires, a later available line can start a new search. Take the first valid 1.3 in the window.

Foundation rank is `S Blue < E Blue < S Red < E Red`. Within each E color, the larger E number ranks higher. Equality is insufficient for 1.2. The 1.3 upgrade has its own color and number rules. A separate F used after the upgrade follows the ordinary F-to-S geometry and chronology.

## Type 2 — StopAll

Use the beginning of the calculation or incoming trend through the first directional primary. A trigger candle must close strictly before that primary forms in RAW. The newest StopAll source preceding an S owns it until the next StopAll source, even if the later owner confirms out of source order.

1. **2.1** uses the first qualifying T StopAll and its eligible owned S. Take at most one entry in the window.
2. **2.2** requires a strict stop of 2.1. Use the first F StopAll formed at or after that stop with an eligible owned S. Take at most one entry in the window.
3. **2.3** requires strict stops of both previous entries. Freeze the maximum RAW High for Buy or minimum RAW Low for Sell between the calculation or regime start and the 2.2 stop, inclusive. Scan strictly later RAW for `High > reference` in Buy or `Low < reference` in Sell. Touching the reference leaves the stage pending.
4. At the breakout, freeze the largest native StopAll number sourced through that event. A StopAll sourced strictly after the breakout at or below that number is a repeated prefix for this rule and is marked `N/A` for position entry. Its native T/F stays available. Lower-numbered intervening sequences leave the search open.
5. Any higher-numbered StopAll sourced after the breakout can trigger 2.3 on its first eligible owned S, regardless of its T/F. Use the S confirmation Close and the StopAll Low for Buy or High for Sell. Each distinct eligible StopAll may supply one 2.3 in the same window.

For example, a 2.2 anchored to StopAll-4 may be followed by StopAll-5 before the breakout. Once the breakout occurs, StopAll-1 through StopAll-5 are position-ineligible. StopAll-6 or higher can qualify if it supplies a valid S.

## Type 3 — Directional primary sequence

Buy follows PL-1, PL-2 and PL-3. Sell follows PH-1, PH-2 and PH-3. A reversal ends the sequence. A primary event still supplies the anchor at its accepted source extreme.

| Type | Required state | Trigger |
| --- | --- | --- |
| `3.1B` / `3.1S` | The first directional primary is confirmed and supplies an anchor that survives a later valid S formation with strictly favorable geometry. The S source precedes the third directional primary source, if present. | The S confirmation Close before the third primary confirmation closes, if present. |
| `3.2B` / `3.2S` | A 3.1 entry was taken and strictly stopped before the second directional primary confirmation closes. | The PL-2 or PH-2 confirmation Close. |
| `3.3B` / `3.3S` | The first, second and third directional primaries are confirmed in order. No 3.1 was taken before the third confirmation closes. | The PL-3 or PH-3 confirmation Close. |

When the second primary confirms before any 3.1 has qualified, the search for 3.1 stays open while its anchor can still qualify. A completed 3.1 makes 3.3 ineligible. Types 3.2 and 3.3 enter on their own primary confirmation without requiring S.

## Engine output and chart behavior

The Buy and Sell entry points call the shared mirrored rules in [position_rules.py](../pipeline/position_rules.py). The indicator bridge supplies its finalized behavior rows and exact RAW evidence. The Chart consumes the published setups and liquidity lines through its [position renderer](../../apps/chart/src/chart/indicator-positions.js) and [liquidity renderer](../../apps/chart/src/chart/indicator-liquidity.js). The Engine tests cover positions and liquidity separately. [Position fixtures](../tests/unit/test_position_algorithms.py), [liquidity fixtures](../tests/unit/test_position_liquidity.py).

The Engine publishes finalized setup rows in `positions` for Chart rendering. A row has these fields.

| Field | Meaning |
| --- | --- |
| `id` | Stable setup identity for the same type, anchor, and trigger across equivalent calculations. |
| `type`, `algorithm`, `side` | Compact type and algorithm identifier from the table above. Side is `buy` or `sell`. |
| `anchorSourceTime`, `triggerSourceTime` | Accepted anchor and trigger source-candle timestamps. A primary-only trigger can identify the same source as its anchor. |
| `entryTime` | Timestamp of the closed analysis-timeframe confirmation bucket. |
| `entryPrice`, `stopPrice`, `targetPrice` | Decimal strings for the entry Close, stop level, and initial visual 4R level. |
| `stopEventTime` | Optional exact timestamp of the recognized strict crossing. |
| `preEntryStop` | Present as `true` for a recognized strict stop before the trigger's confirmation close. |

The initial visual risk distance is `R = abs(entryPrice - stopPrice)`. Plot the target at `entryPrice + 4R` for Buy and `entryPrice - 4R` for Sell. Plot the compact type below the Buy stop region and above the Sell stop region. The position settings offer independent per-type visibility controls. Chart users can edit, move, or delete individual objects as presentation changes. Engine setup selection, prices, and stop chronology continue to come from the calculation. Setup rows and chart objects have no broker-order side effects.

When 2.2 has strictly stopped, its directional segment can also publish `positionBreakout`. It includes the exact RAW timestamp of the reference extreme (`sourceTime`), its Decimal-string `price`, and the exact endpoint of the dashed purple line (`endTime`). Before a breakout, the line extends through the last eligible timestamp and `breakTime` and `stopAllCeiling` are null. After a breakout, those fields identify the exact RAW event and the frozen ceiling. `ineligibleStopAllSourceTimes` identifies repeated StopAll sources for the Chart's N/A markers. The 2.3 visibility setting controls the line and its position-related markers. StopAll and secondary verdict settings apply to marker display.

## Foundation liquidity

Evaluate liquidity from finalized group-one S/E and the same source ownership used for T/F. Start fresh candidate and repetition history at the calculation start, every regime reversal, every published StopAll, and every directional primary source (PL in bullish, PH in bearish). Continue checking already formed levels against later RAW, including after a reset or reversal.

| Rule | Bullish | Bearish |
| --- | --- | --- |
| Level of a confirmed F | Source Low | Source High |
| Favorable RAW movement after F forms | High > level | Low < level |
| Strict direct collection | Low < level | High > level |
| Favorable later S/E source | Source Low > F Low | Source High < F High |

The first favorable RAW movement establishes ordinary liquidity if it precedes the first strict direct collection. Movement can stay inside the F candle's full range. Use Decimal prices and the finest available RAW chronology. Equality at the level leaves it active. When both directions first cross in the same RAW candle, require an earlier favorable event to establish ordinary liquidity.

Keep ordinary eligibility for position evaluation and collected-line display. The anchor and a later S/E of either verdict must confirm on closed candles. The S/E source must form inside the same window, in favorable geometry and strictly before any direct collection of the F level. A level can form and be collected without ever qualifying for a line.

An ordinary active line requires a later confirmed S/E of strictly higher Foundation rank, or the confirmed StopAll that closes the current window. A StopAll confirms only inside the window it closes and still resets candidate and repetition history. Use the same directional source-price and direct-collection rules for either confirmer. Use the earliest qualifying confirmation close at which the F is also confirmed. Draw from the F source candle at its own level.

Two or more F behaviors with the same group-one family, color and E number form a repetition group within the same window. Smaller intervening S/E and same-rank T leave the group open. A strictly larger S/E ends the smaller-rank group. When a matching F confirms, it qualifies for a line without a subsequent S/E. The first member also qualifies when the repetition is confirmed. A strict crossing of the newest member at the time collects all older, still-active members of the group. A member can also be collected directly at its own level. Preserve the earliest collection event.

## StopAll liquidity

A confirmed StopAll with a native F verdict and without the native N/A repetition flag can start a candidate. Use its source Low in bullish and source High in bearish, with the same favorable RAW movement and strict collection rules as Foundation liquidity. A later confirmed StopAll of exactly the next number, or the directional primary numbered one (PL-1 in bullish, PH-1 in bearish), can confirm an ordinary line. The confirmers use the same strict source-price geometry as Foundation. Their source must precede any direct collection of the candidate. Confirm on closed candles and draw from the original F extreme.

StopAll candidate and repetition history is independent of Foundation. Foundation behaviors and lower-numbered StopAlls leave the StopAll history open. A confirmed F N/A with the same StopAll number joins the existing F run and qualifies both lines when the repetition is confirmed. An F N/A needs a matching run in the current window. A larger StopAll ends a smaller-numbered repetition run, and a directional primary closes the window. An already formed level continues to be checked across these boundaries. A strict sweep of the newest member at the time collects older, still-active members of the same group, including those at untouched prices.

## Liquidity publication and display

The directional `liquidity` rows publish `sourceTime`, Decimal-string `price`, `movementTime`, `visibleFrom`, `activeLineVisibleFrom`, `repeatGroupSourceTime`, `directSweepTime`, `collectedTime`, and `lineEndTime`. Use `activeLineVisibleFrom` for current active-line display and `visibleFrom` for collected-line display. For StopAll, both fields use the same confirmation rules. Position Type 1.3 consumes `visibleFrom` for Foundation sources. Saved results without `activeLineVisibleFrom` use their original `visibleFrom` until recalculated. Nullable fields indicate unavailable movement, eligibility, group, collection or drawing geometry. The line ends at its own first strict crossing candle or at 1,500 analysis candles after its source, whichever comes first. Project the remainder of the cap when the calculation has fewer future candles. The cap and collection through a similar F affect display geometry and validity independently.

The Chart paints eligible lines at 0.5 CSS pixels in `#b8b8b8` with a centered `$$$` when the line has room. The center text follows the source S, E, or StopAll label size. The Liquidity configuration provides Active, Collected, and Repeated F switches. The status switch applies to repeated lines as well. Each eligible line has a stable Chart object identity. Chart edits, movement, resizing, and deletion affect its presentation while the published Engine liquidity record remains available. Position entry families continue to use the rules above.
