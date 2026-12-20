---
title: Historical position, verdict and Engine teaching
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Dated project-specific assistant notes
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:15:27+03:30
---

# Historical position, verdict and Engine teaching

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## 2026-11-26T09-19-51-tradingbot-group-one-repeat-base-behavior

> # TradingBot group-one T/F rule taught on 2026-11-26
>
> The user explicitly asked to remember this rule for later and deferred source changes. Treat it as current user teaching, pending implementation authorization and normal TradingBot verification.
>
> When two or more consecutive group-one behaviors share the same base behavior (S or E rank, and color), give the current behavior T if it is strictly larger than the repeated base behavior under the established behavior hierarchy. Prior T/F labels may be the same or different. This rule replaces the earlier requirement that the repeated behaviors also match in T/F for this verdict condition.
>
> Examples: E2 Red F, E2 Red T -> E3 Red T; E4 Red T, E4 Red F -> E5 Red T; S Blue T, S Blue T -> E1 Blue T; E3 Blue F, E3 Blue T -> S Red T.
>
> Clarified RAW example: 2026-11-06 22:30:00 E2 Red F, 2026-11-09 02:51:30 E2 Red T, 2026-11-09 03:46:00 E3 Red T. Use the example for verification when authorized, without timestamp-specific production logic.

## 2026-11-26T09-20-51-tradingbot-repeat-examples-are-illustrative

> # Clarification of the TradingBot group-one T/F lesson
>
> The user clarified on 2026-11-26 that every sequence and candle timestamp in the preceding base-behavior repetition lesson is illustrative only. Apply the taught rule generally to any applicable base behavior that repeats at least twice consecutively and is followed by a current behavior strictly larger under the established hierarchy. Concrete ranks, colors, label combinations, and candle timestamps from the examples do not define an exhaustive list or fixed pattern. Teaching only. Source changes remain deferred.

## 2026-11-26T09-21-44-tradingbot-repeat-intervening-dominance

> # TradingBot group-one T/F lesson: what counts as consecutive
>
> On 2026-11-26 the user clarified that the same base behavior must occur at least twice in succession with no intervening behavior larger than that base behavior under the established behavior hierarchy. A smaller intervening behavior does not break this succession. Keep the previous conditions: base identity ignores prior T/F, and the current behavior is T under this rule if it is strictly larger than the repeated base behavior. The examples are illustrative. Teaching only; source changes are deferred.

## 20261102T110851-tradingbot-bullish-trade-teaching-intake

> # TradingBot trade-execution teaching intake
>
> Source: Explicit user instruction in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation has been authorized by this instruction.
>
> - The user will teach how to execute trades based on the previously obtained behaviors.
> - First understand every taught rule completely and accurately and save it in memory, as explicitly requested by the user.
> - Implement the taught rules only after the user explicitly approves implementation.
> - Ask about every question or ambiguity and resolve it fully before treating the affected rule as settled or implementing it.
> - All teaching in this sequence concerns bullish trends. Do not infer or authorize bearish rules from it.
> - The user will use diagrams and schematics as teaching aids. These show only a general picture and do not precisely depict all behaviors.
> - Do not infer unstated rules, exhaustive cases, exact geometry, price relationships, timing, or exceptions from a schematic alone. Ask when a detail matters.
> - Reflect the understood rules back to the user in clear, ordered terms and distinguish explicit teaching from open questions.
> - No detailed trade-entry, exit, sizing, or management rule has been taught in this initial message.
> - This note records the current teaching workflow and scope; it does not supersede existing algorithm rules by implication.

## 20261102T112351-tradingbot-bullish-buy-stopall-1-2-teaching

> # TradingBot bullish trade teaching: StopAll-1 behavior entry and StopAll-2 re-entry
>
> Source: Explicit user teaching in the TradingBot chat on 2026-11-02.
> Status: Recorded teaching with open questions. Learning only; implementation requires later explicit user approval.
> Related intake: extensions/ad_hoc/notes/20261102T110851-tradingbot-bullish-trade-teaching-intake.md
>
> ## Example context supplied by the user
>
> - Dataset: FXCM/USOIL/RAW FXCM_USOIL 5S FROM 2026-10-01 22-00-00 TO 2026-10-31 00-14-55.json.
> - Calculation timeframe: 30 seconds. Initial calculation direction: bearish, starting at the beginning of the file.
> - The user identifies the 2026-10-07 16:57:30 candle as the start of the bullish trend after the turn. The trade-entry teaching applies after that bullish transition, not to bearish trades.
> - This is a USER CLAIM / teaching anchor, not a newly verified replay result. The RAW file was not loaded or recalculated during this teaching intake. The timestamp timezone was not specified in this lesson.
> - These file/timeframe/timestamp details identify an example; they must not become production special cases.
>
> ## Explicit first-entry rule
>
> 1. After the bullish reversal, wait for the first StopAll, StopAll-1, to form.
> 2. Then wait for the first confirmed valid S or E behavior after StopAll-1. Examples given are S Blue, E2 Red, E1 Red, and similar behaviors; the examples are not an exhaustive list.
> 3. The candle that confirms and validates this S/E is the Buy entry candle.
> 4. The Buy stop-loss level is the Low of StopAll-1.
> 5. The user states that S/E behavior after StopAll-1 indicates subsequent movement with StopAll-3, StopAll-5, StopAll-7, and so on. The exact future entry trigger on those odd numbers has not yet been specified; do not extrapolate.
>
> ## Explicit StopAll-2 re-entry rule
>
> 1. This scenario is conditional on StopAll-1 having the S/E behavior described above, followed by its stop being hit and StopAll-2 forming.
> 2. The first Buy is stopped at the StopAll-1 stop level.
> 3. Enter the process/region in which StopAll-2 forms; a break of the StopAll-1 level alone is not the stated new entry trigger.
> 4. The candle that confirms and validates StopAll-2 is the new Buy entry candle. The user permits entry as soon as StopAll-2 forms; no additional fresh S/E wait was stated for this entry.
> 5. The new Buy stop-loss level is the Low of StopAll-2.
> 6. Do not generalize this conditional StopAll-2 rule into unconditional entries at all even StopAll numbers or all future StopAll events.
>
> ## Schematic interpretation limits
>
> - Attachment: WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-3b6ffc76-37dd-46b3-afef-517c040b6478.png.
> - The schematic shows PH-1/2/3 before the turn, then marked StopAll-1 and StopAll-2 lows, an S after StopAll-1, and two illustrative Buy risk/reward rectangles.
> - The image is an approximate teaching aid, not an exhaustive precise market sequence. No take-profit, risk/reward ratio, fill price, price offset, position size, or general exit rule may be inferred from rectangle heights, line geometry, or omitted events.
>
> ## Questions to ask and keep unresolved until answered
>
> 1. What exact entry price applies on the confirmation candle: its Close or a price/level reached at the intrabar confirmation event? The entry candle is specified; the fill-price convention is not.
> 2. For the Buy stop-loss itself, does touching/equaling the StopAll Low trigger the stop, or is a strict break below that Low required? Existing behavior strict-cross rules do not automatically define a newly taught position stop-loss.
> 3. For StopAll-3, StopAll-5, StopAll-7, etc., is a fresh first S/E confirmation required after each StopAll, or does confirmation of the StopAll itself trigger entry? Preserve the odd-number statement without choosing either rule.
>
> ## Evidence and scope
>
> - TradingBot Knowledge Plugin authority/retrieval, core invariants/pipeline, and StopAll notes/relations were consulted for terminology only. Returned StopAll status=active, authority=executable, sync_review_state=reviewed-scoped-with-disclosed-ambiguity; a related reference-consistency node reports a documented source/reference ambiguity. Captured knowledge is not a fresh live-Source or market replay verification.
> - New trade rules above come from the current explicit user instruction. Plugin behavior-detection rules must not silently replace them or fill the unanswered position-execution details.
> - No production Source, Algorithm Reference, canonical Vault content, or RAW data was modified. No trading computation or test was run. Only this memory note was added.

## 20261102T112706-tradingbot-buy-close-strict-stop-four-r-target

> # TradingBot bullish Buy teaching: Close entry, strict stop, provisional 4R target
>
> Source: Explicit user clarification in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization. Append-only clarification of extensions/ad_hoc/notes/20261102T112351-tradingbot-bullish-buy-stopall-1-2-teaching.md.
>
> ## Resolved rules
>
> - For both taught Buy entries, the entry price is the Close of the confirmation candle in the selected calculation timeframe (30 seconds in the example).
> - First entry: use the Close of the candle confirming the first valid S/E after StopAll-1. Stop-loss reference remains Low of StopAll-1.
> - Conditional StopAll-2 re-entry: use the Close of the candle confirming StopAll-2. Stop-loss reference remains Low of StopAll-2.
> - The Buy stop-loss triggers only when price strictly crosses below its StopAll Low: Low < SL. Equality/touch alone does not trigger the stop.
> - The user will explain the StopAll-3, StopAll-5, StopAll-7, etc. entry rules later. Preserve that question as explicitly deferred; do not infer an answer or ask the same deferred question again before the user teaches it.
> - The provisional target for the taught positions is risk:reward = 1:4. Apply it separately using each position's own entry and stop-loss reference.
>
> ## Arithmetic consequence of the specified ratio
>
> For a Buy with entry price Entry and stop-loss reference SL:
> R = Entry - SL
> TP = Entry + 4 * R
>
> This defines the target level; it does not establish a new target-hit boundary, execution/slippage convention, or additional position-management rule.
>
> ## Remaining target question
>
> - Ask whether reaching/equaling TP counts as hitting the target, or a strict price crossing above TP is required. The strict rule supplied by the user applies to the stop-loss; do not silently extend it to the target.
>
> ## Scope
>
> - The current clarification resolves entry-price and stop-equality questions from the prior teaching note; use it instead of those older unresolved entries.
> - No production code, canonical Vault, Algorithm Reference, or RAW was changed; no trading replay or test was run. Only this memory clarification note was added.

## 20261102T114019-tradingbot-stopall-parity-true-false-and-pl-teaching

> # TradingBot bullish trade teaching: StopAll parity T/F and movement with F
>
> Source: Explicit user teaching and five attached schematics in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. Recorded explicit teaching, schematic examples, and unresolved ambiguities. No implementation authorization.
> Earlier notes: 20261102T112351-tradingbot-bullish-buy-stopall-1-2-teaching.md and 20261102T112706-tradingbot-buy-close-strict-stop-four-r-target.md in this directory.
>
> ## Terminology and unchanged prior clarifications
>
> - Whenever the user says behavior in this teaching sequence, it means S or E.
> - Prior rules remain: entry price is confirmation-candle Close; the position stop requires strict Low < SL, not equality; provisional risk:reward is 1:4 for each position separately.
> - The earlier question about target touch versus strict crossing remains unanswered. Do not assign a target-hit boundary.
> - Teaching is bullish and schematic, not a precise exhaustive reconstruction of RAW. No fresh RAW replay or live Source validation is implied.
>
> ## Main explicit odd-family rule
>
> - If StopAll-1 gives S/E behavior and its stop is subsequently hit, StopAll-1 becomes F (False).
> - The user's conclusion is that upward movement did not originate successfully from StopAll-1, so odd StopAll numbers 1, 3, 5, 7, etc. are all False as origins of upward movement.
> - Do not shorten this main temporal condition to behavior alone: the user's main rule includes behavior followed by the stop. Some later image explanations omit that second clause; the image-4 wording conflict is recorded below for clarification.
> - When a behavior is False, draw a red F below that behavior. The schematics place red F under the numbered StopAll annotations; exact UI geometry is not specified.
>
> ## Explicit StopAll-2 cases
>
> 1. StopAll-2 forms, then gives S/E, upward movement starts, and StopAll-2 is not stopped: StopAll-2 is True (T).
> 2. StopAll-2 forms, gives no S/E, and its stop is hit: StopAll-2 still remains True (T).
> 3. StopAll-2 forms, gives S/E, and its stop is subsequently hit: StopAll-2 becomes False (F), and all even StopAll numbers 2, 4, 6, etc. are False as origins of upward movement.
>
> T/F therefore does not directly encode a trade win/loss: a stopped position may coexist with a T StopAll when that StopAll produced no S/E before its stop. Do not require an unstopped position for T in case 2.
>
> ## Five illustrated examples
>
> - Image 1: StopAll-1 gives S then stops and is F; odd StopAll-3 inherits F. StopAll-2 remains T despite stopping without giving S/E. Buy rectangles are shown after StopAll-2 and StopAll-4; StopAll-4 is T in this illustration.
> - Image 2: The user describes StopAll-1 as F after giving behavior, with a Buy on StopAll-2. StopAll-2 also gives behavior and is F; the drawing shows subsequent lower lows. Both odd and even families are F. Treat the abbreviated 'gave behavior, therefore F' wording alongside the main subsequent-stop condition, without silently resolving it.
> - Image 3: StopAll-2 gives no behavior and stops, so it is T. StopAll-4 gives S Red but its stop has not been hit after that behavior, so it is still T. This explicitly shows that S/E alone does not imply F under the main rule.
> - Image 4: The user explicitly says StopAll-1 F implies all odd F; StopAll-2 T without behavior implies even T and a Buy; StopAll-3 inherits odd F. StopAll-4 starts T and must receive a position, then becomes F. The textual explanation says 'when it gives behavior it becomes false,' while the drawing also shows a later break below StopAll-4. This differs from the image-3 statement that behavior without a subsequent stop remains T. Preserve both claims and ask exactly when the T-to-F transition occurs. The illustrated final result is both odd and even F; the historical StopAll-2 is still labeled T in the image.
> - Image 5: StopAll-1 F establishes odd F; StopAll-2 F establishes even F. Price nevertheless rises from F conditions and strictly exceeds the highest High measured from the first trend-change candle. The user calls this movement with F, contrary to the stated rules. After that strict high break, wait for the larger structure/movement, a PL (PL-1 is shown), and the larger upward move. The schematic includes later orange numbering 1/2/3 and a Buy rectangle near PL-1; neither a numbering-reset rule nor an exact PL entry trigger is established by these drawing details alone.
>
> ## Both families F and high-break context
>
> - The user explicitly defers teaching how to trade once both odd and even StopAll families are F. Do not invent an entry, exit, reset, or strategy for that state.
> - Record strict High > reference highest High as the user's movement-with-F observation; equality does not qualify.
> - The reference-high interval begins at the first bullish trend-change candle. Its endpoint and freeze/update policy have not been specified.
> - The PL wait is taught, but its detailed trade trigger, entry price, stop, and its relationship to any reset are not yet taught. Continue waiting for the user's later instruction.
>
> ## Questions to ask now
>
> 1. Is T-to-F triggered only after S/E followed by a strict stop, including image 4, or does S/E alone turn StopAll-4 F in that specific case? Image 3 and the main three-case rule retain T if behavior occurs without a later stop; image-4 prose says behavior makes it false.
> 2. When a later StopAll invalidates a parity family (for example StopAll-4 F), do older historical T members such as StopAll-2 remain labeled T while the family state/future members are F, or are previous labels retroactively changed to F as well? Do not apply future information to past entries or labels without clarification.
> 3. What is the precise endpoint/freeze event for the highest High reference starting at the trend-change candle? Is it fixed at an event, or updated through each preceding candle until the first qualifying break? Do not choose a rolling or frozen reference silently.
>
> ## Attachment references
>
> 1. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-6219f2de-904d-4536-83ca-93600fbdd614.png
> 2. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-bf333cb6-38c3-4fa3-b120-ea543d6e2bf7.png
> 3. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-f582312d-7756-4fbd-a72b-7fa0caf557d9.png
> 4. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-0030865c-df61-468d-937d-b9f78ad32217.png
> 5. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-0191d668-eff3-4af7-b708-7bda7e4fb24c.png
>
> ## Work performed
>
> Only this memory note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed. No replay, calculation test, or UI implementation was run.

## 20261102T115736-tradingbot-image3-even-stopall4-buy-clarified

> # TradingBot teaching clarification: image 3 and Buy at StopAll-4
>
> Source: Explicit user clarification in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Related teaching: extensions/ad_hoc/notes/20261102T114019-tradingbot-stopall-parity-true-false-and-pl-teaching.md.
>
> ## Confirmed image-3 chronology
>
> 1. StopAll-1 forms.
> 2. S Blue forms after StopAll-1.
> 3. StopAll-1 is subsequently stopped; only then does StopAll-1 become F. All odd StopAll numbers are F.
> 4. StopAll-2 forms.
> 5. StopAll-2 is stopped without first giving any S/E behavior. It therefore remains T.
> 6. Upward movement can still originate from an even StopAll. The user explicitly requires taking the Buy at StopAll-4 in this scenario.
> 7. The entry candle is the candle confirming StopAll-4. With the previously taught entry-price convention, enter at that candle's Close; do not wait for an additional S/E after StopAll-4 to trigger this entry.
> 8. The position stop-loss reference is Low of StopAll-4. The earlier strict crossing rule still applies: Low < SL, not equality.
> 9. The provisional target remains 4R from this position's own entry and stop, per the earlier user instruction.
>
> ## Clarification scope and pending points
>
> - This explicitly confirms why a stopped StopAll-2 can remain T and why StopAll-4 is a Buy entry despite StopAll-1 and all odd numbers being F.
> - It does not explicitly resolve the image-4 shorthand about whether StopAll-4 becomes F at S/E confirmation or only upon the subsequent strict stop. Ask one simple concrete question about image 4 rather than repeating the now-clear image-3 explanation.
> - The prior questions about historical T labels after family invalidation, the endpoint/freeze of the reference highest High, and target-touch versus strict target crossing remain unresolved. Keep them pending and ask progressively; do not invent answers or overload the user.
> - The user explicitly asks that any questions be precise and simple. Prefer one concrete scenario per question.
> - Future trading rules once both families are F and the detailed PL trade remain deferred.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay or test was run.

## 20261102T120128-tradingbot-stopall-tf-confirmation-events

> # TradingBot teaching: events that confirm a StopAll T/F result
>
> Source: Explicit user clarification in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Related notes: 20261102T114019-tradingbot-stopall-parity-true-false-and-pl-teaching.md and 20261102T115736-tradingbot-image3-even-stopall4-buy-clarified.md in this directory.
>
> ## Current explicit confirmation rule
>
> - After a StopAll forms, its own T/F result is determined and confirmed when its stop is hit, or when another StopAll forms before the current StopAll is stopped.
> - At the current StopAll's strict stop, apply the prior taught condition: accepted S/E occurred after formation and before that stop => F; no S/E in that interval => T.
> - If a new StopAll forms while the current StopAll has not been stopped, the current StopAll is confirmed T. The user states this route without requiring absence of S/E.
> - S/E confirmation alone is not an event that confirms F. This resolves the earlier image-4 shorthand: do not make StopAll-4 F merely when its S/E appears.
> - Before either qualifying event, the StopAll's own T/F outcome is not yet confirmed. Earlier descriptions of an unstopped object as T must not be mistaken for a final confirmed result merely at formation or at S/E confirmation.
> - This clarification concerns result confirmation. It does not move the previously taught Buy entry from the confirmation-candle Close to a later stop or successor-formation event.
> - Previously taught price-stop boundary remains strict Low < the StopAll Low; equality is not a stop. Behavior continues to mean S or E.
>
> ## Immediate question
>
> - How does this per-StopAll confirmation timing interact with inherited parity F labels? Concrete question: after StopAll-1 becomes F and all odd numbers are declared F, is a new StopAll-3 labeled F immediately upon formation, or is its label withheld until its own stop or a successor-formation event? Preserve both rules without inventing separate labels or silently choosing one.
>
> ## Other pending scope
>
> - A T confirmed because a new StopAll formed might later have its price level crossed; permanence/reclassification after such a later crossing is not specified. Do not assume either policy.
> - Historical T relabeling after later parity invalidation, the reference-high endpoint/freeze event, and target touch versus strict crossing remain unanswered.
> - Detailed trading once both parity families are F and detailed PL entries remain deferred to later teaching.
> - Ask precise, simple questions, preferably one concrete scenario at a time.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed. No replay or test was run.

## 20261102T120338-tradingbot-inherited-odd-f-at-formation

> # TradingBot teaching: inherited odd F is displayed at formation
>
> Source: Explicit user answer in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Clarifies: extensions/ad_hoc/notes/20261102T120128-tradingbot-stopall-tf-confirmation-events.md, immediate parity-label timing question.
>
> ## Confirmed rule
>
> - In the stated scenario, StopAll-1 has become F and the odd StopAll family is False.
> - As soon as StopAll-3 forms, write F beneath it. The prior presentation rule specifies that F is red.
> - Do not wait for StopAll-3's own stop or a later StopAll to display this inherited F.
> - Therefore, the earlier rule about waiting for a stop or a successor to determine a StopAll's own T/F result must not delay the inherited odd-family F label in this scenario.
> - This resolves the immediate question in the prior note. It does not by itself answer whether earlier historical T labels change when a family later becomes F.
>
> ## Next precise question
>
> - If StopAll-2 was previously confirmed T, and StopAll-4 later becomes F so that the even family is False, does the historical StopAll-2 label remain T or change to F as well?
>
> ## Scope
>
> - Other unresolved issues remain pending: reference-high endpoint/freeze, target-hit equality, and whether a T confirmed by successor formation can later be reclassified. Trading once both families are F and detailed PL entries remain deferred.
> - Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay or test was run.

## 20261102T120725-tradingbot-retroactive-parity-f-and-batched-questions

> # TradingBot teaching: retrospective parity F labels and batched questions
>
> Source: Explicit user answer and communication instruction in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Clarifies the historical-label question in extensions/ad_hoc/notes/20261102T120338-tradingbot-inherited-odd-f-at-formation.md.
>
> ## Confirmed historical and future labels
>
> - In the stated scenario, StopAll-2 was previously T and a later StopAll-4 causes the even family to become F.
> - The user explicitly confirms that the historical StopAll-2 label also changes to F.
> - From that point onward, all even StopAll numbers are F as well. Do not retain the previous StopAll-2 T label on the grounds of preserving its earlier display state.
> - Keep the chronology of when the family became F distinct from the new retrospective displayed labels. Whether historical Buy entries are affected is a separate unanswered question, not permission to rewrite executions.
> - This answer resolves the historical even-label question. Do not ask it again.
>
> ## Current question-presentation instruction
>
> - The user explicitly says to ask all questions together.
> - This supersedes earlier notes preferring one question/scenario at a time. Keep each question precise and simple, but group all currently identified questions in a single response.
> - Do not repeatedly drip-feed known unresolved questions across turns.
>
> ## Consolidated remaining questions for the taught scope
>
> 1. Successor-confirmed T: StopAll-2 has S/E, then StopAll-3 forms before StopAll-2 is stopped, confirming StopAll-2 T. If the StopAll-2 Low is strictly crossed later, does StopAll-2 remain T or become F and invalidate the even family?
> 2. Reference highest High: from the first bullish trend-change candle, through what exact endpoint is the maximum High calculated? Is it frozen when both families become F, or does it include each completed preceding candle up to the first strict high break, or another event-defined endpoint?
> 3. Target hit: does touching/equaling the provisional 4R target close the position, or is a strict crossing above the target required?
> 4. Target then later StopAll stop: if the Buy has already closed at 4R, can a later strict stop of its S/E-producing StopAll still make that StopAll and its parity family F, or does the completed target change classification eligibility?
> 5. Historical Buy entries: when StopAll-2's old T label is changed to F after a later parity invalidation, does the Buy that was permitted at its original entry remain in trade history, or should it also be marked invalid/removed? Do not infer either treatment from the label instruction alone.
> 6. Overlapping positions: if a previously permitted Buy remains open and a new permitted StopAll entry occurs, should a second Buy open concurrently, should the current Buy be closed/replaced, or should the new entry be skipped? No concurrency/management policy has been taught.
>
> ## Explicitly deferred teaching
>
> - Do not ask for an immediate implementation decision about how to trade once both odd and even families are F, detailed PL entry rules, or other future branches the user has said will be taught later.
> - Continue to preserve the approved Close entry, strict Low stop, provisional 1:4 target, behavior=S/E, and immediate inherited F labels in their specified contexts.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay or test was run.

## 20261102T121619-tradingbot-chart-schematics-only-fixed-reference-high

> # TradingBot teaching: chart schematics only and fixed reference-high interval
>
> Source: Explicit user answers to all six grouped questions and a chart screenshot in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization. This clarification supersedes trade-execution assumptions and affected open questions in earlier teaching notes.
> Related questions: extensions/ad_hoc/notes/20261102T120725-tradingbot-retroactive-parity-f-and-batched-questions.md.
>
> ## Explicit scope correction
>
> - No positions are to be opened or executed under any circumstances as part of this feature. The user only wants chart schematics showing the taught entry and stop points, similar to the supplied long-position drawing.
> - This is a chart annotation requirement, not live trading, paper-trade execution, position accounting, or a trade-management simulator.
> - Prior teaching language about taking Buy positions describes where to draw the Buy setup, not an instruction to execute a trade.
> - Entry remains the Close of the taught confirmation candle. The stop reference remains the relevant StopAll Low. Prior strict StopAll-stop semantics remain needed for S/E and T/F classification; no stop-loss order is to be submitted.
> - The previously requested provisional risk:reward 1:4 remains the schematic target geometry: R = Entry - SL; TP = Entry + 4 * R. The screenshot is a visual example, not a replacement for that ratio.
> - No target-hit closure, PnL, quantity, actual fill, open/closed position state, historical trade ledger, or concurrent-position management is required by this lesson. Do not keep asking the user to decide execution policies for those excluded concepts.
>
> ## StopAll-2/3 chronology correction
>
> - The user states that, under the rules and algorithms, StopAll-3 forms only after StopAll-2 has been stopped.
> - The assistant's hypothetical scenario in which StopAll-3 forms before StopAll-2 stops is invalid. Retire that example and its question; do not treat it as a valid test fixture or production scenario.
> - This is a newly taught/user-asserted chronology rule, not a fresh verification against live Source or RAW.
> - The earlier general teaching that a current StopAll is T if another StopAll forms before its stop remains recorded, but this lesson explicitly rules out using consecutive StopAll-2/3 as its example. Do not invent the identities/cycles of another valid example.
>
> ## Fixed highest-High reference
>
> - Start: the first candle of the bullish trend (the trend-change/start candle).
> - End: the candle that confirms StopAll-1, including that candle itself.
> - Both boundary candles are included.
> - H_ref = maximum High over that inclusive interval. In this taught context the interval ends at StopAll-1 confirmation; do not keep extending it until both parity families become F or until a later breakout.
> - The previously taught movement-with-F condition remains a strict price High > H_ref, with equality insufficient.
> - This example's first bullish candle was earlier identified by the user as 2026-10-07 16:57:30 on the specified USOIL 30-second calculation. Do not hardcode it into production.
>
> ## Grouped-question disposition
>
> 1. Successor-confirmed T hypothetical using StopAll-2/3: invalid premise, as clarified above.
> 2. Reference-high endpoint/freeze: resolved by the inclusive trend-start through StopAll-1-confirmation range.
> 3. Target-touch versus strict target crossing to close a position: NOT APPLICABLE; only draw the schematic.
> 4. Target-hit then later stop and resulting trade handling: user says unnecessary; do not infer an execution policy.
> 5. Historical Buy trade entries after retroactive F labels: user says unnecessary; there is no trade-history feature in this requirement. Previously approved retrospective F label changes remain applicable.
> 6. Overlapping open Buy positions: user says unnecessary; no positions are executed or managed.
>
> ## Image reference and interpretation
>
> - Attachment: WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-79c16ed0-2366-4d38-8269-a5116324bb4a.png.
> - The screenshot shows a long-position-style schematic: an entry boundary, a green target region above it, and a pink/red risk region down to the stop below it.
> - Do not import the screenshot's numeric prices, displayed ratio, quantity, PnL, amounts, or control-handle details as new trading requirements. Use the explicit taught entry, stop, and provisional 4R ratio.
>
> ## Remaining scope
>
> - How to identify the later drawings once both odd and even families are F, and the detailed PL entry/stop rules, remain deferred to further user teaching.
> - Keep questions about genuinely unresolved taught semantics precise, simple, and grouped, per the latest question-presentation instruction.
> - Do not implement until the user explicitly approves implementation. This turn's clarification is not that approval.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay, test, chart edit, or position execution was performed.

## 20261102T122805-tradingbot-chart-schematics-only-and-fixed-high-window

> # TradingBot teaching correction: chart schematics only and exact reference-high window
>
> Source: Explicit user answers 1-6 and chart screenshot in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization. This clarification supersedes prior assistant assumptions about actual positions and the listed questions in 20261102T120725-tradingbot-retroactive-parity-f-and-batched-questions.md.
>
> ## Authoritative current task scope
>
> - The user emphatically states that no position-taking/trade execution is intended at all.
> - The output is only a position schematic drawn on the chart, identifying the entry and stop levels, similar to the attached screenshot.
> - Earlier Buy/position terminology in this lesson refers to visual chart annotations of the taught setup, not opening real or simulated positions, placing orders, managing exposure, or closing positions.
> - Questions about target-hit closure, realized outcomes, trade-history removal, and simultaneous open-position management are outside the requested scope. The user dismisses prior questions 3, 4, 5, and 6 as unnecessary. Do not keep asking them or implement those features.
> - Continue to calculate/detect the taught conditions and StopAll T/F classification as needed for the future authorized visualization; do not substitute real-position lifecycle logic for the taught StopAll rules.
> - This is a scope clarification, not permission to implement yet. The initial learning-first and explicit-approval-before-implementation instruction still applies.
>
> ## Corrected numbered StopAll chronology
>
> - The user states that, under the existing rules/algorithms, StopAll-3 forms only after StopAll-2 has been stopped.
> - Therefore the assistant's hypothetical of StopAll-3 forming before StopAll-2 is stopped is invalid. Do not use that hypothetical to invent a T-to-F reclassification rule or request it again.
> - This is current explicit user teaching, not a claim of fresh runtime verification.
> - Retain the separately taught general new-StopAll-before-current-stop T condition as recorded; the user has specifically ruled out the numbered StopAll-2 to StopAll-3 hypothetical, not authorized deleting a general rule. Do not invent an alternate topology or silently reconcile different event identities without evidence if needed during later implementation.
>
> ## Exact highest-High reference window
>
> - The reference is the maximum High beginning with the first candle of the bullish trend and ending with the candle that confirms the first StopAll (StopAll-1).
> - Include both endpoint candles, especially the StopAll-1 confirmation candle itself, as explicitly stated by the user.
> - The reference maximum is fixed to that window. Do not continue updating it through later StopAll events, until both families become F, or up to a later breakout candle.
> - Retain the earlier strict high-break observation: movement with F qualifies when price strictly exceeds this reference high. Equality is not a qualifying break.
> - This resolves the old reference-high endpoint/freeze question.
>
> ## Previously taught schematic geometry retained
>
> - Entry is the Close of the applicable confirmation candle; the entry-trigger owner still depends on the taught case (first S/E after StopAll-1 versus confirmation of an eligible StopAll such as 2 or 4).
> - The stop level is the Low of the relevant StopAll. The strict stop boundary remains relevant to the taught StopAll classification even though no actual position is opened.
> - Provisional risk:reward remains 1:4 for the visual schematic: R = Entry - SL; TP = Entry + 4 * R. The user has not revoked this prior geometric target instruction.
> - The screenshot illustrates a long-position drawing with the entry boundary between a translucent red region down to the stop and a translucent green region above the entry. Its displayed numeric risk/reward, quantity, amounts, PnL, selection handles, or price values are reference-image details, not new implementation requirements or an override of the explicitly taught 1:4 ratio.
> - Attachment: WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-79c16ed0-2366-4d38-8269-a5116324bb4a.png.
> - Dismissing trade-history management is not an instruction to delete or rewrite past chart drawings.
>
> ## Teaching still deferred
>
> - Detailed visualization-entry rules once both odd and even families are F, and the detailed PL-based setup, remain for the user's later teaching.
> - Current communication preference remains: group all actual questions together, keeping them precise and simple.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay, test, or UI implementation was run.

## 20261102T133610-tradingbot-position-schematic-handles-opacity-width

> # TradingBot teaching: editable position schematic appearance
>
> Source: Explicit user instruction and two reference images in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Related scope: extensions/ad_hoc/notes/20261102T122805-tradingbot-chart-schematics-only-and-fixed-high-window.md.
>
> ## Explicit visual and interaction requirements
>
> - Position schematics must look like the supplied examples and have handles around them.
> - The user must be able to drag the handles and adjust the coordinates of each corner of the schematic.
> - The red region denotes the stop range.
> - The green region denotes the price-movement range toward the target.
> - Inside the schematic, in its middle, display a boxed R:R label, for example the literal text R:R 4.
> - The colored box fills must have 10 percent opacity (alpha 0.10). Do not reverse this into 90 percent opacity.
> - The horizontal width/extension of a position schematic is at most 20 candles. Preserve the stated maximum; do not silently allow wider drawings during editing.
> - The width is specified in candle units, not a fixed pixel width. Exact inclusive endpoint counting is not yet specified.
>
> ## Prior rules and scope retained
>
> - These are chart drawings only. Do not open, manage, simulate, or close positions, and do not introduce execution, PnL, balance, amount, or quantity logic.
> - The earlier provisional geometric target ratio is 1:4. The user has not yet specified whether manual edits may change that ratio or must preserve it automatically.
> - The examples' different displayed ratios and PnL/quantity/amount text are not instructions to copy those values or fields. The newly requested internal text is R:R.
> - The second reference depicts the opposite risk/reward orientation; it is a visual reference and does not by itself authorize bearish/Sell trading rules. The teaching sequence remains bullish unless the user explicitly expands it.
> - No visual requirement here authorizes implementation. Continue learning and recording until the user explicitly approves implementation.
>
> ## Questions to ask together
>
> 1. When the user manually changes the entry/stop/target geometry with the handles, should 4R be the initial ratio only and the R:R label update to the actual new ratio, or must the schematic automatically preserve a fixed 4R target relative to the edited entry and stop?
> 2. Does the 20-candle maximum include the entry candle as candle 1, so the last permitted candle is 19 candles after entry, or mean a span of 20 full candle intervals to the right of entry?
>
> ## Attachments
>
> - WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-805ee077-1d7f-4e19-bbed-24fb8f13ff90.png
> - WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-453d6c79-df12-4b6b-ba63-e25bd1fa23a4.png
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay, UI implementation, or test was run.

## 20261102T133944-tradingbot-independent-box-handles-dynamic-rr-fixed20

> # TradingBot teaching: independent region handles, dynamic R:R, fixed 20-candle width
>
> Source: Explicit user answers in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Clarifies: extensions/ad_hoc/notes/20261102T133610-tradingbot-position-schematic-handles-opacity-width.md.
>
> ## Confirmed interaction rules
>
> - Changing a handle must change only the region to which that handle belongs.
> - The green target region must be resizable without modifying the red stop region. The same independence applies when resizing the red region.
> - After any change to either the green or red region, recalculate the displayed numeric R:R from the updated reward and risk price ranges.
> - Do not automatically resize the other region in order to maintain a constant R:R of 4.
> - The earlier 1:4 ratio remains the provisional initial geometry; manual editing is allowed to change the resulting ratio.
> - The schematic width is fixed at 20 candles. This supersedes treating 20 candles as merely a maximum for arbitrarily narrower or wider schematics.
> - Preserve that fixed-width requirement during handle interaction; do not silently enable a variable-width policy from the earlier maximum wording.
> - The user answered the width question with fixed 20 candles, without explicitly choosing the earlier inclusive-count versus interval-count alternatives. Record the fixed-width requirement exactly rather than claiming that a specific 19-versus-20 offset was expressly approved.
>
> ## Existing requirements retained
>
> - Red denotes the stop region; green denotes the target region.
> - Both colored fills have 10 percent opacity.
> - The internal boxed label displays the current numeric R:R, such as R:R 4 initially, and updates after editing.
> - These are visual chart schematics only, not actual or simulated trade execution.
> - Implementation still requires the user's later explicit approval. Current communication preference is to group any real questions together.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no replay, UI implementation, or test was run.

## 20261102T135104-tradingbot-larger-movement-stopall-threshold-and-pl-entry

> # TradingBot teaching: larger movement, StopAll threshold escalation, and PL entries
>
> Source: Explicit user lesson and four images in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization. This lesson begins specifying branches previously deferred as larger movement / PL-based chart entries; it does not automatically settle the questions below.
>
> ## Existing scope and vocabulary retained
>
> - Position/Buy means a visual chart schematic identifying entry and stop, not opening, simulating, managing, or closing trades.
> - Behavior as an entry-confirmation event means S or E. The user's phrase largest behavior = PL-1 in this lesson denotes a structural movement reference; do not silently redefine PL as an S/E event.
> - Preserve Close entry, strict price boundaries, initial 4R geometry, independent red/green editing, dynamic displayed R:R, 10 percent fill opacity, and fixed 20-candle width.
> - Questions must be precise and simple and presented together, as explicitly requested earlier.
>
> ## Explicit larger-movement concept: image 1
>
> 1. The example begins with a previous movement containing three StopAlls, all T.
> 2. In the next movement, StopAll-1 is F and StopAll-2 is F; both odd and even movement families are therefore invalid at that scope.
> 3. Look for a movement larger than the previous movement. The user names two alternatives: a PL, or StopAll-(n+1), relative to the previous movement's StopAll extent.
> 4. Since the example's previous movement had three StopAlls, ignore the new movement's StopAll-1 through StopAll-3 inclusive for this larger-movement entry search.
> 5. Examine StopAll-4. If it is T, the user permits the Buy schematic at StopAll-6.
> 6. The schematic labels the later movement's StopAll-1/2/3 F while StopAll-4 and StopAll-6 are T. Do not let the earlier flat global-even-F interpretation automatically classify this larger-level StopAll-4 as F; the newly taught larger-movement exception must be understood first.
> 7. Do not turn the example numbers 3/4/6 into production constants. The exact generic prior-n selection, movement boundary, and higher-level parity scoping require clarification.
>
> ## Explicit PL-1 entry path: image 2
>
> 1. If the larger-level StopAll-4 and StopAll-5 are also F, wait for PL-1 to form.
> 2. Both odd and even StopAll families must be F for the taught PL-1 setup.
> 3. Wait for PL-1 formation and confirmation; its confirmation alone is not the taught Buy trigger.
> 4. After confirmed PL-1, an S or E behavior must form and become confirmed/valid.
> 5. The Close of the candle confirming that post-PL-1 behavior is the Buy schematic entry price.
> 6. The schematic stop reference is the Low of PL-1, not the latest StopAll Low or the confirming S/E Low.
> 7. Image 2 shows continued F StopAll numbers before PL-1 and a Buy drawing after the PL structure. Its geometry is illustrative, not an alternative trigger or exact timing specification.
>
> ## Larger PL reference: images 3 and 4
>
> - If the largest structural movement reference is PL-1, consider PL-2 on the next occurrence/movement.
> - Image 3 is a chart example with multiple numbered StopAlls and PL markers and an arrow toward PL-2. Do not hard-code its candle identities, counts, or symbol.
> - In image 4, the user points at S Red and explicitly says to enter after S Red is confirmed. Preserve the previously taught Close convention for the visual entry.
> - The user has not expressly generalized every PL-2 detail or established an S-Red-only restriction. Confirm how the PL-1 entry rule transfers to PL-2; do not silently impose or exclude E or other S colors.
>
> ## Questions to ask together
>
> 1. What exact event ends one movement and starts the next movement with StopAll numbering restarted at 1? Is it the strict reference-high break taught earlier, or another event?
> 2. For previous movement size n, count every StopAll reached, including F ones, or only T StopAlls? The supplied example has three and all are T, so it does not distinguish these definitions.
> 3. In the example StopAll-4 T => entry at StopAll-6, is the entry specifically the Close of the candle confirming StopAll-6, with its Low as the stop reference and no new post-6 S/E wait?
> 4. If StopAll-4 is F but StopAll-5 is T, is the analogous eligible Buy schematic on StopAll-7?
> 5. When the larger-level StopAll-4 is T, does the earlier StopAll-2 in that same illustrated movement remain F while only the new larger-level path is valid? Define the scope so old flat parity propagation does not erase the 4 T / 2 F distinction.
> 6. Does PL-2 follow the same post-confirmation entry rule as PL-1: first valid S/E of any allowed color/number after PL confirmation, Close of that behavior's confirmation candle, and stop at Low of that same PL? Is the pictured S Red an example rather than an exclusive required subtype?
> 7. Between an eligible larger-numbered StopAll path and a PL path, is there a priority, or does whichever path first satisfies its entry conditions supply the chart schematic? Do not invent a selection rule or a dual-entry rule.
>
> ## Attachment references
>
> 1. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-1c1a9e82-eaa1-4ae4-9f3a-eb13aaf9eb35.png
> 2. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-42cc7e51-4788-4acf-a87b-ee861fa7e18a.png
> 3. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-741d0b70-e732-42a0-90ff-ff7591936f38.png
> 4. WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-979fbfc0-7fbe-4bf2-a283-1a71b1256348.png
>
> ## Work performed
>
> Only this memory teaching note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed. No live Source verification, RAW replay, chart implementation, or test was run; the chart examples are user-provided teaching evidence.

## 20261102T142114-tradingbot-repeated-prefix-parity-and-pl-phase-answers

> # TradingBot teaching: repeated StopAll prefix, persistent parity F, and PL-phase answers
>
> Source: Explicit user answers 1-7 in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Clarifies the questions in extensions/ad_hoc/notes/20261102T135104-tradingbot-larger-movement-stopall-threshold-and-pl-entry.md and their subsequent plain-language restatement in the chat.
>
> ## Answer 1: natural new behaviors and StopAll sequences
>
> - During a bullish trend, rising price naturally produces new behaviors and then new StopAlls.
> - This is unrelated to the reference highest High. Do not invent a reference-high crossing condition that restarts StopAll numbering or creates new StopAll sequences.
> - This user explanation is teaching, not a fresh inspection of current Engine numbering or RAW verification. Reuse the actual existing algorithm's event identities/numbering when implementation is later authorized.
>
> ## Answer 2: previous extent includes F StopAlls
>
> - The user explicitly answers yes to the concrete example: if the previous movement reached StopAll-5 and StopAll-5 was F, ignore new movement numbers 1 through 5 and start examining StopAll-6.
> - Therefore do not count only T StopAlls or shorten the previous movement's extent merely because its last StopAll is F.
> - These are examples of a general extent rule, not production constants.
>
> ## Answer 3: direct entry on an eligible StopAll
>
> - The user confirms the example StopAll-4 T => entry at StopAll-6: use the Close of the candle confirming StopAll-6 and Low of StopAll-6 as the schematic stop, without waiting for a new S/E after 6.
> - The user adds that only after PL do we wait for behavior formation. Preserve this contextual statement and the separately taught initial StopAll-1/S/E entry; its intended scope is a pending clarification, not authorization to silently delete either rule.
>
> ## Answer 4: persistent parity F and the similar-behavior gate
>
> - If the first odd StopAll is F, all subsequent odd StopAlls remain F to the end; the same applies to even StopAlls.
> - The user does not approve a simple unconditional rule that StopAll-4 F followed by StopAll-5 T means an entry at 7.
> - The user says examination resumes only when similar behavior has occurred, starting at the StopAll after that similar behavior. The exact meaning and scope of similar behavior must be clarified before implementation.
> - Do not silently interpret similar behavior as an exact S/E-family identity match, a repeated StopAll-count prefix, or any canonical matching mechanism until the user identifies it.
>
> ## Answer 5: ignore the repeated prefix instead of using its T/F
>
> - If the first movement had three StopAlls, the first three StopAlls in the later higher movement repeat the previous movement and are not important for the new larger-movement decision.
> - Do not pay attention to the T/F values of that repeated prefix when evaluating the larger movement.
> - Excluding a prefix from the current decision is not an instruction to forcibly relabel its objects T or F or to delete them. Do not use its ignored parity labels to decide the new candidate scope without clarification.
>
> ## Answer 6: first behavior after PL-1
>
> - The user states that the first behavior formed after PL-1 is the entry point.
> - Preserve earlier confirmed details: first valid S/E after PL-1 confirmation; entry at the Close of its confirmation candle; stop reference at Low of PL-1. No S-Red-only restriction has been taught for PL-1.
> - The question asked about PL-2, but the answer explicitly names PL-1. Do not claim that the complete PL-2 entry rule, stop reference, or any-color/number generalization has been explicitly confirmed. Ask whether the same rule applies to PL-2.
>
> ## Answer 7: choose the PL phase in the given competing-path case
>
> - In the stated case, StopAll-4 is T and an entry at 6 is being awaited, but confirmed PL-1 and its subsequent valid S/E arrive before 6. The user says to enter the PL phase.
> - Thus do not keep waiting exclusively for StopAll-6 in that stated case. Use the taught PL-phase logic.
> - Do not extrapolate a more general phase/reset hierarchy beyond the confirmed case without evidence.
>
> ## Remaining questions to ask together, precisely
>
> 1. What does similar behavior mean in answer 4: repeating the previous StopAll pattern/count (for example three StopAlls followed by examining 4), or repeating an S/E identity (for example S Blue again after an earlier S Blue)? If another meaning is intended, ask the user to identify the two matching events.
> 2. After ignoring new movement numbers 1 through 3, for the rule first odd F, is the first evaluated odd StopAll number 5, or does ignored StopAll-1 still impose its F on 5? Likewise identify whether even candidate 4 is independent of ignored even 2 for this new examination scope.
> 3. Does the PL-2 schematic use the first valid S/E after PL-2 confirmation, entry at that behavior confirmation candle's Close, and stop at Low of PL-2? The most recent answer confirmed PL-1, not explicitly PL-2.
> 4. Does the original first StopAll-1 entry still wait for its first S/E as taught initially, with the latest only-after-PL statement applying to later eligible StopAll entries such as 6? Or is the user changing the initial StopAll-1 entry rule as well? Do not choose silently.
>
> ## Scope retained
>
> - Everything concerns chart schematics only, with no actual/simulated order execution or trade management.
> - Preserve initial 4R geometry, independent region handles, recalculated R:R, 10 percent colored-fill opacity, fixed 20-candle width, and the current grouped-question communication preference.
> - The reference-high window remains first bullish-trend candle through the first StopAll-1 confirmation candle inclusive; answer 1 changes no previously taught strict high-break observation or that window.
>
> ## Work performed
>
> Only this memory teaching note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no live Source verification, calculation, replay, UI implementation, or test was run.

## 20261102T150319-tradingbot-movement-repetition-new-parity-scope-pl-close

> # TradingBot teaching: repeat the previous movement, fresh candidate scope, and PL Close entry
>
> Source: Explicit user answers 1-4 in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Clarifies: extensions/ad_hoc/notes/20261102T142114-tradingbot-repeated-prefix-parity-and-pl-phase-answers.md.
>
> ## Current answers
>
> - Similar behavior means that whatever behavior/structure the previous movement had, the new movement must repeat that behavior. Preserve this broader movement-repetition instruction; do not reduce it silently to an isolated same-color S/E repetition.
> - The user confirms the concrete fresh-scope example: after ignoring repeated StopAll-1 through StopAll-3, begin even-candidate examination at StopAll-4 and odd-candidate examination at StopAll-5. The F values of the ignored prefix do not determine this fresh examination.
> - Preserve the previous extent rule: if the prior movement reached n, including an F final StopAll, its repeated prefix through n is excluded before examining n+1.
> - In response to the PL-2 entry question, the user states that entry is always the Close of the candle of the first formed behavior. Within the taught PL path, use the first valid confirmed S/E after the applicable PL and the Close of its confirmation candle.
> - The last answer expressly addresses entry price/timing, not the PL-2 stop reference. Do not claim that Low of PL-2 was separately confirmed by that answer.
> - The user did not understand question 4 about the original initial StopAll-1 entry versus the later statement only after PL do we wait for a behavior. Rephrase this as a concrete candle choice; do not repeat abstract scope wording.
>
> ## Two precise questions to present together
>
> 1. Immediately after the bullish trend's very first StopAll-1 has been confirmed, suppose no S/E has formed after it yet. Draw the Buy schematic now at the Close of the StopAll-1 confirmation candle, or wait for the first S/E and draw at the Close of that behavior's confirmation candle? This restates the not-understood question; the original lesson taught the latter, but do not silently resolve the later wording's scope.
> 2. Is the stop reference for the PL-2 schematic Low of PL-2 itself? The PL-1 stop is already specified, and the latest answer confirms PL-2 entry timing but does not explicitly restate its stop.
>
> ## Retained scope
>
> - Position means a chart drawing only, never real/simulated execution or position management.
> - The directly confirmed eligible StopAll-6 entry (confirmation-candle Close; own Low; no subsequent S/E wait) remains recorded. The current answer's PL-question context is not permission to silently replace that distinct rule.
> - Preserve the initial 4R target, independently editable red/green regions, dynamic R:R label, 10 percent fill opacity, and fixed 20-candle width.
> - Ask all known remaining questions together and keep each concrete and simple.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no runtime verification, replay, UI implementation, or test was run.

## 20261102T150515-tradingbot-initial-stopall-behavior-entry-and-pl2-stop-confirmed

> # TradingBot teaching: initial StopAll-1 behavior entry and PL-2 stop confirmed
>
> Source: Explicit user answer in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. No implementation authorization.
> Resolves both questions in extensions/ad_hoc/notes/20261102T150319-tradingbot-movement-repetition-new-parity-scope-pl-close.md.
>
> ## First StopAll-1 after the bullish trend starts
>
> - Wait for the first StopAll to form.
> - After StopAll-1, wait for the first confirmed valid S or E; formation/confirmation of StopAll-1 alone is not the Buy schematic entry.
> - Draw the Buy schematic at the Close of that S/E confirmation candle, under the earlier explicit Close convention.
> - The stop reference remains Low of StopAll-1, as taught initially.
> - The user reiterates that this post-StopAll-1 S/E indicates the odd-numbered movement path, StopAll-1, 3, 5, 7, and so on. Preserve the separately taught rules that a later qualifying stop can make that odd family F; do not turn this indication into unconditional permanent T labels.
> - This explicitly preserves the initial StopAll-1 behavior-wait rule. The earlier contextual statement only after PL wait for behavior must not be used to cancel this initial-entry case.
> - Later directly confirmed eligible StopAll entries, such as the taught entry on StopAll-6 after StopAll-4 T, retain their own confirmation-candle entry without a new S/E wait.
>
> ## PL-2 stop reference
>
> - The user explicitly answers yes to placing the PL-2 schematic stop at Low of PL-2 itself.
> - Together with the prior PL entry clarification, the taught PL-2 schematic enters at the Close of the confirmation candle of the first valid S/E after PL-2 confirmation, and uses Low of PL-2 as its stop reference.
> - Do not keep the PL-2 stop-reference question or the initial StopAll-1 entry question pending after this answer, and do not ask them again.
>
> ## Scope retained
>
> - Buy/position means a chart schematic only, not actual or simulated trade execution.
> - Preserve strict Low crossing for taught StopAll-stop classification, initial 4R geometry, independently editable regions, dynamic R:R label, 10 percent colored fills, and fixed 20-candle width.
> - Continue recording the user's lessons; implementation still requires explicit later approval.
>
> ## Work performed
>
> Only this memory clarification note was added and read back. No production code, canonical Vault, Algorithm Reference, or RAW was changed; no runtime verification, replay, chart implementation, or test was run.

## 20261102T174854-tradingbot-manual-position-horizontal-resize

> # TradingBot manual position tools: horizontal resizing is required
>
> Source: Explicit user instructions in the TradingBot chat on 2026-11-02.
>
> - The user explicitly authorized implementing ONLY standalone manual Long Position and Short Position tools, immediately to the right of Measure in the central Chart toolbar, usable at arbitrary chart locations independently of the indicator.
> - This authorization does not authorize the previously taught automatic StopAll/PL entry strategy, actual trade execution, or Engine changes.
> - The user reiterates that changing a TP handle must not change SL, and changing an SL handle must not change TP; the interaction should match TradingView's independent region editing.
> - Latest explicit instruction: the position must also be horizontally resizable, so the user can lengthen and shorten it.
> - This supersedes the earlier hard fixed-20-candle width interpretation in 20261102T133944-tradingbot-independent-box-handles-dynamic-rr-fixed20.md. Do not reintroduce a width lock or 20-candle cap. The announced implementation retains 20 candles only as the initial width.
> - Horizontal start/end handles change the time span of the whole schematic without changing entry, target, stop prices or their R:R. Vertical TP/SL handles remain independent. Initial 4R and 10 percent colored fills remain applicable.

## 20261102T184628-tradingbot-pl-reference-first-true-priority-teaching

> # Bullish StopAll teaching: PL reference high, repeated prefix, first-T priority
>
> Source: Current explicit user lesson in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. User teaching examples, not Source/RAW-verified chronology. Earlier authorization to learn and remember applies; automatic strategy implementation still requires later explicit approval. Position/Buy remains a chart schematic, not trade execution.
>
> ## Latest stated rules
>
> - Behavior means confirmed S or E. In the new examples, the Buy schematic is placed at the Close of the first qualifying behavior confirmation after the eligible StopAll or PL, with the stop at that object's Low.
> - A StopAll that gives S/E and is then strictly stopped (price Low < its Low) becomes F; all later members of that parity inherit F. A StopAll stopped without giving behavior remains T. Preserve the previously taught event timing for confirmed T/F; behavior alone does not make F.
> - For the PL-led examples, freeze H_ref = maximum candle High from confirmation of the preceding PL through confirmation of StopAll-1, inclusive. The latest repeated definition starts at the preceding PL confirmation, rather than silently using the first bullish trend candle. The reference candle in the first example is 2026-10-14 05:12:30. No numeric price or timestamp timezone was supplied.
> - When both parity families are F and price rises from F and strictly exceeds H_ref, require a movement larger than the current failed movement. After that larger PL is confirmed, wait for its first confirmed S/E; use that confirmation Close and the PL Low.
> - A repeated prefix reproducing the prior movement is excluded from the new decision scope regardless of its T/F labels. In the new example, the repeated prefix is StopAll-1. Examine StopAll-2 onward afresh; do not inherit the ignored prefix's parity classification into this fresh assessment.
> - If the fresh scope has StopAll-2 T and StopAll-3 T, the first T has priority (the even family in this example). If its later even candidate becomes F, the odd T path remains available until independently invalidated. Even-family F does not by itself make odd candidates F.
>
> ## First user chronology
>
> - PL-2 marker: 2026-10-13 14:34:30.
> - StopAll-1: 2026-10-14 08:03:00, bullish, True. Wait for S Blue confirmation; mark Buy at its confirmation Close, SL = StopAll-1 Low. Its later stop after S Blue makes odd F.
> - StopAll-2 stops without S/E, so even stays T. StopAll-4 gives S Red; mark Buy at the S Red confirmation Close, SL = StopAll-4 Low. Its later stop makes even F too.
> - F StopAll-5 takes the frozen reference high. The larger movement in this example is PL-1 at 2026-10-15 05:28:30.
> - The first post-PL S Blue is confirmed at 2026-10-15 06:22:30; mark Buy at that Close, SL = PL-1 Low.
>
> ## Second user chronology
>
> - After PL-1 at 2026-10-15 05:28:30, StopAll-1 at 2026-10-15 10:58:00 is True.
> - StopAll-1 at 2026-10-15 22:50:30 repeats that prior StopAll-1 and is ignored regardless of its T/F.
> - Fresh StopAll-2 and StopAll-3 give no behavior and are T. The first T (StopAll-2, even) has priority.
> - StopAll-4 gives S Blue: mark Buy at its confirmation Close, SL = StopAll-4 Low. Its later stop makes all even candidates F.
> - The first subsequently eligible odd candidate that gives behavior is StopAll-7 with S Red. Do not invent its timestamp or a Source/RAW verification.
> - If both parity paths later fail and F exceeds the PL-to-StopAll-1 reference high, require a larger movement again.
>
> ## Pending questions to ask together
>
> 1. Earlier lessons expressly allowed eligible StopAll-2/4/6 schematics at the StopAll confirmation Close without waiting for a new S/E; the new StopAll-4 examples wait for S/E. Does the latest behavior-confirmation entry replace all of those direct-confirmation entries, or do separate cases remain? Do not silently choose.
> 2. To make first-T priority precise: with fresh StopAll-2 T and StopAll-3 T, if even remains T (for example StopAll-4 stops without S/E), but StopAll-5 gives S/E, do we skip that odd entry and continue waiting for an even candidate such as StopAll-6?
>
> ## Work performed
>
> Only this append-only teaching note was added. No production Source, RAW, Algorithm Reference, or canonical Vault was changed. Knowledge retrieval supplied authority context, not a fresh market replay or confirmation of these example timestamps.

## 20261102T185022-tradingbot-only-stopall2-direct-entry-and-first-t-priority-confirmed

> # Bullish teaching clarification: only StopAll-2 direct-entry exception
>
> Source: Current explicit user answers 1 and 2 in the TradingBot chat on 2026-11-02.
> Status: LEARNING ONLY. Resolves the two pending questions recorded in 20261102T184628-tradingbot-pl-reference-first-true-priority-teaching.md. These are user-approved intended rules, not a fresh Source/RAW verification or automatic implementation authorization.
>
> ## Exact direct-entry exception
>
> - First, StopAll-1 forms and gives a confirmed S/E behavior.
> - StopAll-1 subsequently becomes F, and StopAll-2 forms and is confirmed.
> - In this specific case, mark the Buy schematic at the Close of the StopAll-2 confirmation candle without waiting for an S/E after StopAll-2. The retained stop reference is Low of StopAll-2.
> - The user expressly says this is the ONLY case where waiting for post-StopAll behavior is unnecessary. Do not generalize it to later even candidates or fresh repeated-prefix thresholds.
> - All other eligible StopAll entries, including StopAll-4 and StopAll-6, wait for the first confirmed valid post-StopAll S/E; use that behavior confirmation candle Close and the eligible StopAll Low.
> - This latest explicit answer supersedes older notes permitting direct entry on StopAll-4/6 confirmation, including the retained direct-StopAll-6 clauses in 20261102T150319-tradingbot-movement-repetition-new-parity-scope-pl-close.md and 20261102T150515-tradingbot-initial-stopall-behavior-entry-and-pl2-stop-confirmed.md.
>
> ## First-T priority confirmed
>
> - With fresh StopAll-2 T and StopAll-3 T, even has priority because StopAll-2 is the first T.
> - If StopAll-4 stops without S/E, even remains T. If StopAll-5 gives S/E, skip that odd entry while the higher-priority even path remains T; continue waiting for an eligible even candidate such as StopAll-6 and its confirmed S/E.
> - Switch to the second T family only when the first T family becomes F. This confirms entry priority, not an invented exemption from tracking the other family's T/F evidence.
>
> ## Scope
>
> - Buy/position means chart schematics only, never real or simulated execution.
> - Strict stop/reference crossings and the latest PL-to-StopAll-1 reference window remain as previously taught.
> - Only this append-only clarification note was added. No production code, RAW, canonical Vault, or Algorithm Reference was changed.

## 20261103T005839-tradingbot-bullish-setups-implemented-and-verified

> # TradingBot bullish setup annotations: authorized and implemented locally
>
> Source: Explicit user authorization to implement all confirmed teaching in indicator calculations and run necessary tests; continued on 2026-11-03. Earlier learning-only status is superseded for this approved implementation scope.
>
> - The implemented feature remains bullish chart schematics and T/F classification only. It never opens, simulates, sizes, closes or manages trades. Independent manual Long/Short tools remain separate.
> - Engine owner: TRADINGBOT_ROOT/engine/pipeline/bullish_setup_engine.py. Bridge projects finalized results; apps/chart/src/chart/setup-annotations.js and main.js present them. The new Engine module participates in Vite content fingerprinting.
> - Current complete approved rules and exact Source are in both accepted engine/algorithms/*Source_Synchronized.md References, Section13.10. Do not revive superseded direct StopAll-4/6 entry or unconditional original trend-start reference windows.
> - The ONLY direct entry without a new post-StopAll behavior is first StopAll-1 with S/E -> F -> its confirmed StopAll-2: confirmation candle Close and StopAll-2 Low. Other eligible StopAll/PL paths wait for their first qualifying confirmed S/E.
> - Preserve first-T family priority, ignored repeated prefixes through the prior full extent including F, fresh candidate parity scope, native overlapping/joined chains and S-donor resets, strict price boundaries, retrospective/inherited F, larger movement/PL phase, confirmation chronology and native cycle identity. Secondary directional dependency contexts do not publish trend schematics.
> - H_ref uses preceding PL confirmation candle through StopAll-1 confirmation candle inclusive, falling back to the original bullish regime start before any PL. It is frozen; strict High > H_ref is required for F movement. The user reference95.388 at2026-10-14 05:12:30 passed actual-data verification.
> - Latest geometry: initial4R, initial50 chart intervals (NOT a cap), 10px boxed R:R, 10% red/green fills, independently editable TP/SL and horizontal boundaries. These supersede earlier fixed20 and5px notes.
> - Important verified timestamp distinction: S Blue source2026-10-15 06:22:30 confirms at06:33:30. The PL-1 schematic uses that confirmation candle Close93.739, stop93.56400000000001, explicit close event06:34:00. Do not put entry on the retrospective source candle.
> - Verification report: TRADINGBOT_ROOT/engineering/verification/bullish-setups-20261102/verification-report.md. Engine365 tests, Chart275 tests, documentation-verifier31 tests, build, exact Source/Reference coverage, RAW acceptance, and7 browser groups passed. Generic static audit has81 pre-existing findings and0 new findings.
> - Available overlapping authoritative5s USOIL RAW (319188 rows) covers2026-10-01 through2026-11-02; the originally named October-only file was absent. Native replay with30s and initial bearish direction produced22 bullish schematics, matched six user anchors and the reference High, preserved all old direction outputs exactly, and left RAW SHA256 unchanged. New-stage repeated calculations on two real accepted native contexts were identical.
> - Nine pre-existing out-of-scope files passed original-byte guards. Existing dirty user OrderAudit and tests were preserved. Runtime5173/5174 was refreshed; reload with Ctrl+F5 and calculate again. No staging, commit, push, tag or release occurred.
> - External Knowledge Vault/Plugin snapshots were consulted but not rebuilt; excluded primary material was not ingested. Use current live Source/References plus this approval record, not stale snapshot claims. Verification is scoped evidence, not a universal zero-defect guarantee.

## 20261130T184824-tradingbot-schematics-are-illustrative

> # TradingBot teaching diagrams are illustrative
>
> The user explicitly instructed on 2026-11-30 to remember this permanently. Drawings and schematics are approximate examples that illustrate the concept being taught. They are not expected to match every rule, price, event, or detail. Never use a schematic alone to infer, implement, or verify a rule. Prioritize the user's explanations, then consider the current Source and the applicable written rules before using an illustration as supporting context. Treat Source as evidence of current execution under the project's governing authority. If an important detail remains unclear or the sources disagree, ask the user before making changes.

## 2026-11-18-tradingbot-engine-training-workflow

> # TradingBot Engine training workflow
>
> The user explicitly asked to remember this workflow and all subsequent lessons for the TradingBot Engine. Capture each lesson accurately, retain its precise conditions, exceptions, and examples, and record the user's subsequent clarifications. If any uncertainty remains at a stage, ask all questions for that stage together, in order, in one plain-language Persian message. Pause decisions that depend on the answers.
>
> Wait for the user's explicit announcement that teaching is complete and implementation should start. During teaching and implementation, review the full current production Engine source relevant to the lessons and use the live source as the primary baseline for current behavior. Check the full Engine inventory, trace ownership and dependencies, and surface conflicts with the user's rules or canonical references. Once authorized, design the complete algorithm from the clarified lessons before writing code.
>
> Implement True/False rules in a new Engine source module named True_False.py or a better-fitting name. Implement position and trading setup rules in a separate new Engine source module named position.py or a better-fitting name. Derive the exact bearish mirror of bullish lessons where the rules uniquely determine it, and explicitly ask about any ambiguous mirror behavior. Run the necessary tests, regression checks, and conformance checks for both directions and report what the evidence supports.
>
> This initial message specified the workflow and module boundaries. No new trading rules were supplied in it.
>
> ## Diagram interpretation and timing of questions
>
> The user will send hand-drawn chart schematics to illustrate trading concepts. Read the labels, relative order, and relationships the user intends to teach. Treat candle geometry, price levels, and incidental shapes as illustrative. A label such as E1 Blue is stipulated in a schematic and does not require that the drawing reproduce the actual order stop, price action, or every native Engine rule that would produce E1 Blue on real RAW. Keep schematic examples separate from actual indicator evidence.
>
> This clarification supersedes the initial per-stage question timing. The user will teach in pieces. Record open questions as they arise, close them when later teaching answers them, and present the remaining questions together in one ordered, plain-language Persian message at the end of the training. Ask earlier only when an ambiguity is materially important to understanding the next lessons. The questions already raised in lesson 1 can stay pending while the teaching proceeds.

## 2026-11-18-tradingbot-true-false-confirmed-answers

> # TradingBot T/F — confirmed follow-up answers
>
> - Basic example, Bullish FXCM/USOIL 30s, 2026-10-28 Tehran: S Blue 21:08:00 = T, E1 Blue 21:32:00 = F, E2 Blue 22:08:00 = T. These three native identities and source times match the saved indicator. The answer supplies this sequence's labels, not a blanket Basic parity rule.
> - Repeated behaviors must have the same T/F label as well as the same exact behavior identity. A T and an F do not count together as a repeat.
> - Use only the final behavior published by the indicator for each source candle. The user says each candle has at most one final behavior. A hidden S/E donor behind a published StopAll is not a separate Basic input. No final source-time ties were found among S/E/StopAll/PH/PL in the four independent calculation segments in the saved USOIL indicator payload.
> - Correction requires a strictly crossing price. Equality does not qualify. On the previously confirmed real correction anchor, the 2026-10-29 17:20:00 chart candle had Low 99.804 and Close 99.864 against the latest repeated E1 Blue level 99.812. The crossing 5s candle at 17:20:05 also closed above the level, at 99.833. This accepted anchor demonstrates that closing through the level is unnecessary for this correction.
> - StopAll: the first StopAll-1 is the starting T from the earlier lesson. A later StopAll-1 is skipped without a T/F label. From StopAll-2 onward, even numbers are T and odd numbers are F. The saved output confirms StopAll-3 at 2026-10-28 23:31:30; by the user's rule it is F. Whether repeated numbers greater than one have any special skip rule is not explicitly settled.
> - PH/PL: use PL in Bullish and PH in Bearish for the third T/F track. Existing native indicator structures may still include the other kind. PL-1 T and PL-2 F are confirmed on the taught Bullish example. The general PL/PH progression after number 2 remains open.
> - The user replied yes to the item about restarting when trend reverses. The same question also asked about carrying previous pending Fs. Preserve the reset answer and clarify specifically whether previous-regime levels are still followed or cleared.
> - The user did not understand the question about outstanding Fs. Rephrase using specific cases: whether monitoring begins as soon as a behavior becomes F, and which pending level follows after the most recent F is stopped when more than two groups are open.
> - Entry, stop, exit, cancellation, and confident/risky position selection will be taught later.
>
> The indicator file used to check these identities is TRADINGBOT_ROOT/apps/chart/state/tmp/true-false-lesson-01-z2iu4i38/indicator-bullish-30s.json. User-taught T/F classifications are expected outcomes.
>
> ## Follow-up answers: repair display, Basic baseline, StopAll start, Primary-3, and reversal
>
> - The user deferred the rule for when to start tracking an outstanding F and which pending level is next when more than two are open.
> - An F repair does not require modifying an existing T/F chart label or adding a new one. A movement becoming T on correction describes the repair outcome, not a chart-label change.
> - In the simple non-repeating Basic chain S -> E1 -> E2 -> E3, the confirmed labels are T -> F -> T -> F. The larger behavior after two matching occurrences still follows its separately taught engulf rule.
> - StopAll start is relative to previous progress. For the first case, the prior series had StopAll-1; skip the repeated StopAll-1, start with StopAll-2 (T), then StopAll-3 (F). In the newly clarified case, if last time there was StopAll-2, pick StopAll-3 as the first occurrence to evaluate this time and label it T. A fixed absolute even/odd policy does not apply across both starts. The exact scope of a previous series and the continuation labels after a start at StopAll-3 remain to be clarified.
> - PL-3 in Bullish and PH-3 in Bearish receive F. No numbering rule after the third primary or change to the previously taught PL-1 (T) and PL-2 (F) was given here.
> - Keep tracking outstanding F levels from the previous trend after a trend reversal. The new direction can start its own calculation while earlier outstanding reference levels remain in scope for repair.
>
> The user explicitly confirmed that when the new StopAll calculation starts at StopAll-3 (T), the following StopAll-4 receives F. Thus the confirmed first and second included labels are T then F in both the start-at-2 and start-at-3 examples.
>
> ## Crossing direction for F references carried through a reversal
>
> The user explicitly confirmed that an outstanding Bullish F at level 100 still requires Low < 100 after the active trend switches to Bearish. Use the reference's original formation direction for strict repair crossings throughout its lifetime. Under the requested mirror, a carried Bearish F still requires High > its level after a switch to Bullish. The new active direction applies to its own new references.
>
> ## Final label clarifications before implementation
>
> - The user confirmed that after S Red -> S Red -> E1 Red (T), a single child E2 Red is F; the chain continues alternating from the engulf verdict.
> - The user confirmed that a series which follows a previous StopAll-3 skips its new 1, 2, and 3, and starts at 4 (T). If an intervening series ends at StopAll-2, that intervening series becomes the baseline instead of the earlier 3.
> - The user specified only primary numbers 1, 2, and 3 in the T/F rules. Existing native reconciliation code has verification fixtures for higher physical numbering. Preserve native structures and limit the new primary verdicts to the three taught numbers.
>
> ## Restart StopAll verdicts after each directional primary
>
> The user taught that every finalized PL in Bullish and every finalized PH in Bearish begins a fresh StopAll T/F calculation at that primary's source candle. The first published StopAll afterward is T, regardless of the prior StopAll history or its own number. For example, even if four StopAlls appeared before PL-1, the first after PL-1 is T. Scope is the verdict calculation. Native numbering and Basic history follow their existing rules.

## 2026-11-18-tradingbot-true-false-lesson-01

> # TradingBot T/F lesson 1 — Basic behavior, engulfing, and repeated behavior
>
> ## User-taught rules and examples
>
> - T/F has three independent, non-prioritized tracks: Basic (S family and E family), StopAll (the exact StopAll number matters), and PL/PH. This lesson describes initial Bullish Basic behavior. No StopAll or PL/PH verdict rules were taught yet.
> - Engulf (eng) is a movement that goes further than the prior movement. In the user's style, the market is supposed to move by engulf, so every engulf is T. A movement farther than the engulf is a stop-engulf, and movement by stop-engulf is F. The price/structure test that distinguishes these cases remains to be defined.
> - A Basic sequence starts with S. The first behavior at the start of calculation is always T. The example, in source-candle order, is S Blue 2026-10-28 00:20:00 = T, next E1 Blue = F, next S Blue = T, and E1 Blue 02:42:30 = F. Times are Asia/Tehran.
> - In S Blue (T) -> E1 Blue (F) -> larger incoming S Red, the E1 Blue movement is left outstanding. In the Bullish case, expect a later move below that E1 Blue to repair it. This is conditional on an F followed by a different, larger behavior. Behavior size depends on family/color and number where applicable, not on the price being higher. Red outranks Blue and S Red outranks E1 Blue. The current native S/E ordering uses S Blue < E Blue < S Red < E Red, with the larger E number winning within its color.
> - At least two occurrences of the same type can count as consecutive repeats when there is no larger behavior between them, even with a smaller intervening behavior. The actual example is two E1 Blue (F) with an intervening S Blue. E2 Blue -> E1 Blue -> E2 Blue counts as two E2 Blue repeats. E2 Blue -> E3 Blue -> E2 Blue and E2 Blue -> S Red -> E2 Blue each break the repetition. The exact effect on the T/F state, whether statuses must match, and the behavior of outstanding references after repeated F remain open.
>
> ## Fresh indicator evidence
>
> The directly requested named FXCM/USOIL 5s RAW through 2026-11-18 08:34:55 was absent. Fresh production indicator CLI calculation used a temporary copy of the current longer RAW's prefix, ending at that exact timestamp, from 2026-10-28 00:00:00 Tehran. The prefix has 229,676 RAW rows and 41,996 30-second candles. All prefix rows matched the later RAW revision exactly. The previous named original's historical equivalence is unverified. The initial direction was Bullish; the engine automatically reported independent later regimes. Evidence and exact CLI: TRADINGBOT_ROOT/apps/chart/state/tmp/true-false-lesson-01-z2iu4i38/provenance.json. Full output: indicator-bullish-30s.json in the same directory. Current T/F fields are absent. The stated assignments originate in the lesson.
>
> On 2026-10-28 in Tehran, source time / decision event / behavior level: S Blue 00:20:00 / 00:26:00 / 100.137; child E1 Blue 01:59:30 / 02:50:05 / 99.737; S Blue 02:34:30 / 02:42:30 / 99.839; child E1 Blue 02:42:30 / 02:50:05 / 99.812. Confirmation order differs from source order and the E1 confirmations tie. Native StopAll-1 at source 03:43:00, decision 03:56:25, recorded gate opposite-s-group-stop, stoppedBehaviorKey E1 blue, stoppedBehaviorCount 2. This is native indicator behavior. It does not settle whether a native StopAll donor participates in Basic or whether any state crosses T/F tracks. First later 5s strict crossings under the two E1 levels, scanning from confirmation, are 2026-11-02 12:38:05 (99.692) for 99.737 and 2026-10-29 17:20:05 (99.804) for 99.812, meaning the levels can be crossed at different times. Another native sequence is E1 Blue source 17:39:30 (101.68900000000001), S Red source 18:48:00 (decision 19:14:15), then the first 5s Low below that E1 level at 23:30:00 (101.573). The latter is chronology evidence only and has no confirmed new T/F labels.
>
> ## Pending clarification
>
> - Exact structural or price test per engulf and stop-engulf, including how to classify an S after E and how to classify E2 and later E numbers.
> - Whether to evaluate by source times with confirmations as causal availability, or by confirmed event order or parent chains. Whether Basic uses a native S/E donor hidden in finalized output by StopAll.
> - The repair level, candle field, equality and earliest eligibility. Whether a later crossing toggles the original F or records a separate outcome and how simultaneous or distinct pending Fs are handled.
> - The effect of a repeat, whether exact T/F labels must also match, and whether both F levels are retained. The examples explicitly describe when a pair is separated by a higher occurrence.
>
> Implementation remains gated on the user's explicit end-of-training instruction.
>
> ## Follow-up schematic — correction after repeated Basic F
>
> User-provided Bullish schematic: S Blue (T) -> E1 Blue (F) -> S Blue (T) -> E1 Blue (F). The intermediate, smaller S Blue leaves the two exact E1 Blue (F) occurrences consecutive for repetition purposes. No larger Basic behavior separates them. The purple dotted horizontal line marks the second E1 Blue's level, which sits above the first E1 Blue's level in this illustration.
>
> For at least two consecutive matching Basic F occurrences, a later move strictly below and stopping the second E1 Blue counts as correction of the F move and leads to a T behavior. The first E1 Blue need not be stopped for this correction. In the schematic the later drop crosses the second E1 level but stays above the first E1 level, visibly demonstrating sufficiency. This is a user-stipulated schematic, not an Engine run or a claim about literal native order-stop geometry.
>
> This clarifies that stopping the second occurrence alone is sufficient in this example. It does not settle how the reference is chosen with three or more repeats, whether mixed T/F repeats count, the exact event/confirmation for issuing the ensuing T, or whether earlier F labels are changed. Keep unresolved questions for the end of training unless required for the next lesson.
>
> ## Clarification — use the last occurrence in the repeated F group
>
> The user generalized the preceding schematic for matching consecutive Basic F behavior. The reference for the repeated group is the latest occurrence of the matching behavior. Stopping that last occurrence is sufficient to count the group's correction. There is no additional requirement to stop the first occurrence, or to stop both the first and last. In the two-occurrence schematic the reference is E1 Blue (F) number two in chronological occurrence order. This resolves the choice of repair reference for a longer qualifying repetition as well: use its last occurrence. The user did not specify here whether a stop of an older level has any separate significance, or the exact confirmation event for the subsequent T.
>
> ## Real RAW anchor — the outstanding F move is filled and becomes T
>
> The user confirmed that the Bullish FXCM/USOIL 30s candle on 2026-10-29 at 17:20:00 Tehran fills the outstanding move by stopping the second E1 Blue (F). At this correction the movement becomes T. This is an explicit expected lesson outcome on real chart data.
>
> Verified from the saved indicator and its bounded 5s RAW: the second E1 Blue source was 2026-10-28 02:42:30 at 99.812. The first strict lower Low following its confirmation was 99.804 at 2026-10-29 17:20:05, within the 17:20:00 30s candle. That candle also had a Low of 99.804, above the first E1 Blue level of 99.737. This is a real anchor demonstrating that the latest F level alone is sufficient. Distinguish the user's T classification of the corrected move from the question of how to persist or display historical F labels.
>
> ## Red Basic schematic — confirmation of E2 Red engulfs the repeated E1 Red
>
> The schematic shows two groups. The first is S Red (T) -> E1 Red (F). The second is S Red (T) -> E1 Red (F) -> E2 Red (T). The matching behavior that repeats is E1 Red (F), once in each group. E2 Red is the new continuation of the second group; the image shows one E2 Red.
>
> The user explicitly specifies when the new T move is recognized in this example: upon confirmation of E2 Red in the second group, the repeated E1 Red behavior is considered engulfed and the movement is T. E2 Red carries the T label in the illustration. Preserve the distinction between the repeated E1 Red identity and the confirming E2 Red. This clarification settles the event timing for this pattern specifically. General E-number rules and historical label changes are still open.
>
> ## Basic engulf rule — a larger behavior following two matching occurrences
>
> The user explicitly taught that after two consecutive matching Basic behaviors, a larger behavior that forms afterward is an engulf and receives T. Example: S Red -> S Red -> E1 Red (T). E1 Red ranks above S Red, so the E1 Red in this position is T. The T in this rule belongs to the newly formed larger behavior.
>
> Apply the already-taught meaning of consecutive repeats: a smaller intervening behavior does not break the pair, and a larger behavior between the two occurrences breaks that repetition. Here the larger behavior follows the completed pair. The earlier Red schematic E1 Red (F) -> E1 Red (F) -> confirmed E2 Red (T), with a smaller S Red between the E1 instances, is another case. The user did not explicitly define mixed-label repeats in this clarification.
>
> ## Confirmed answers — single S Red, larger behavior versus F repair, and source chronology
>
> 1. An E1 Red that follows only one S Red in the stated Basic sequence receives F, like E1 Blue after one S Blue.
> 2. After two qualifying repeated E1 Blue (F) occurrences, a later S Red receives T as the larger behavior. Its formation does not close the earlier F repair. The repeated F group remains outstanding until price stops its latest E1 Blue, the second occurrence in this example. The new S Red T and the earlier outstanding F can coexist.
> 3. Order behaviors by the full date and time of the behavior's own source candle, not by its confirmation timestamp. This resolves the chronology question posed about the two E1 Blue instances in USOIL (separate source candles, identical confirmation timestamp). The clarification is about behavior ordering. Earlier explicit confirmation rules, such as recognizing the new T upon E2 Red confirmation in the Red schematic, still apply to that stated example.
>
> These three answers are explicit user clarifications. No general mixed-label, source-time tie-break, or unmentioned E-number policy was supplied in this reply.

## 2026-11-18-tradingbot-true-false-lesson-02-stopall-and-positions

> # TradingBot T/F lesson 2 — first StopAll sequence and position classes
>
> The user defines two classes of positions. Risky positions have a lower expected chance of success. Confident positions have a higher expected chance of success and are the class the user intends to take. This is a qualitative strategy definition from the user. No measured probabilities, entry conditions, or classification thresholds have been given at this stage.
>
> ## Bullish FXCM/USOIL, 30s — 2026-10-28, Asia/Tehran
>
> The first StopAll since calculation start is StopAll-1 at source 03:43:00. It starts the independent StopAll T/F track and is T. The next StopAll-1 at source 12:01:30 repeats the already-seen StopAll-1. It has no T/F label and is skipped for the user's StopAll verdict calculation. Continue from StopAll-2, which is T. The saved indicator output identifies this next StopAll-2 at 13:32:30, confirmed at 13:36:55. The indicator still produces both StopAll-1 objects and the native StopAll-2 follows the second one; its native ancestry is distinct from the taught verdict.
>
> User-taught Basic labels in the same interval, by source candle:
> - 04:26:00 S Red = T
> - 04:54:30 S Red = T
> - 06:21:00 E3 Blue = F
> - 10:15:00 S Red = T
> - 11:03:00 S Blue = T
> - 11:19:30 S Blue = T
>
> The current output verifies all named indicator identities and source times. T/F labels are the user's expected lesson results. Evidence: TRADINGBOT_ROOT/apps/chart/state/tmp/true-false-lesson-01-z2iu4i38/indicator-bullish-30s.json. Treat the repeat rule as established for the stated StopAll-1 case. The reset scope, other repeated numbers and future StopAll verdicts have not been resolved by this lesson. Do not interrupt the training for these questions unless needed to understand a subsequent lesson.
>
> ## Basic continuation — stop the latest F, then watch the first outstanding F
>
> The user reiterated that T/F is calculated independently within each behavior group, including Basic, StopAll, and PL/PH. The following are Basic labels in the same 30s Bullish FXCM/USOIL example on 2026-10-28, Asia/Tehran. Colors were verified from the saved indicator:
> - 13:18:00 S Blue = T
> - 16:39:00 S Red = T
> - 17:39:30 E1 Blue = F
> - 22:08:00 E2 Blue = T
>
> The user identifies the 17:39:30 E1 Blue as the latest F in this example. When price moves below its level, the next expectation is that price may continue to stop the first still-outstanding F, specifically the 02:42:30 E1 Blue on 2026-10-28, which represents the earlier repeated group. The later stop is an expectation and is tracked at its own level. It is not satisfied merely by the 17:39:30 level being crossed.
>
> Verified RAW chronology: the 17:39:30 E1 Blue level is 101.68900000000001 as serialized; its first strict lower RAW Low after confirmation was 101.573 at 2026-10-28 23:30:00. The earlier outstanding 02:42:30 E1 Blue level is 99.812, first stopped by a RAW Low of 99.804 at 2026-10-29 17:20:05 in the 17:20:00 30s candle. The native parent of the 22:08:00 E2 Blue is the E1 Blue at 21:32:00. The user did not supply that 21:32:00 object's label in this lesson. Do not infer its label or that the E2 is a direct child of the 17:39:30 F.

## 2026-11-18-tradingbot-true-false-lesson-03-primary-high-low

> # TradingBot T/F lesson 3 — first Primary Lows
>
> The third independent T/F group is the primary highs and lows (PH/PL). In the initial Bullish regime of FXCM/USOIL 30s, the user says the first low since calculation start is PL-1 at 2026-10-29 12:36:30 Asia/Tehran and is T. The next low is PL-2 and is F. The user wrote PH-2 once in the phrase about the next low, followed immediately by an explicit PL-2 = F. Interpreted that earlier occurrence as PL-2 because the lesson specifies a low and the native output verifies PL-2 is the next low. No T/F label for PH-2 was supplied here.
>
> Saved indicator evidence from the first Bullish calculation segment:
> - PL-1 source 2026-10-29 12:36:30, price 100.579, confirmed at 13:05:00.
> - PL-2 source 2026-10-29 17:20:00, price 99.804, confirmed at 17:31:05.
> - The separate PH-2 is sourced at 22:45:00 that day.
>
> The PL-2 source candle is also the 30s candle containing the 17:20:05 RAW crossing that corrected the outstanding Basic E1 Blue F and made the Basic move T. Thus the same source candle is evidence for a Basic repair to T and for a PL-2 F. Each verdict belongs to its own group; the PL-2 confirmation is later than the Basic crossing. Do not infer other PL or PH labels from these two examples.
>
> Output: TRADINGBOT_ROOT/apps/chart/state/tmp/true-false-lesson-01-z2iu4i38/indicator-bullish-30s.json.
>
> The user explicitly confirmed that the second low in this lesson was PL-2. Its taught verdict is F.

## 2026-11-23-tradingbot-buy-sell-position-confirmed-answers

> # TradingBot position training: confirmed answers for Buy and Sell
>
> Date: 2026-11-23. Apply these user answers to the bullish Buy and mirrored bearish Sell lessons, including the earlier StopAll examples. These answers resolve the corresponding earlier open points.
>
> 1. Position calculations and entries use the actual Engine indicator output. For StopAll, Type-3 uses the indicator's T verdict and Type-4 uses its F verdict, even where the native StopAll number has a different parity from the teaching example. The odd/even pattern describes the illustrated series.
> 2. Use the Close of the confirmation candle in the current analysis/chart timeframe for every entry. A finer-timeframe row can determine the internal time of confirmation. Its own Close does not supply the entry price.
> 3. The larger PL/PH behavior must be confirmed before a position is taken. The user answered no to the Type-1 example in which S already confirmed before PL-1/PH-1 itself confirmed. The subsequent Type-1 entry is driven by a qualifying S confirmation after the confirmed PL-1/PH-1.
> 4. Type-4 can enter its waiting stage only after the preceding eligible position has formed and its own stop has been hit. A stop requires a strict crossing. For Buy, observed Low < the Buy's stop level. For Sell, observed High > the Sell's stop level. Equality is insufficient. A standalone S stop does not substitute for the previous position's stop. Stop tracking here supplies the Type-4 prerequisite.
> 5. Cancel a pending Type-4 wait if a new relevant PL/PH confirms or the trend reverses. In bullish the directional primary is PL, and in bearish it is PH.
> 6. The chart only draws the positions. There is no requirement to close drawn positions on the chart. Position stop tracking remains required internally for Type-4. This answer does not give a separate restriction on repeat or overlapping entries. The existing 4R chart visualization remains in effect and the lesson supplies no operational TP.
>
> ## Pending details to revisit only if needed at training end
>
> - The answer to question 3 explicitly covers PL/PH. The example of an S whose source is after one StopAll but whose confirmation is after another remains unanswered.
> - The precise scope of the post-PL/PH StopAll window by primary number was a second part of question 1. The explicit answer sets indicator output as the position authority.
> - The chart drawing answer to question 6 settles display responsibility. Whether multiple S confirmations on the same anchor, or simultaneous eligible setup types, each produce a distinct drawing is still open. Check the authoritative output and chronology contract before asking a follow-up.
> - The user has not declared training complete or requested implementation in this reply.

## 2026-11-23-tradingbot-buy-sell-position-lesson-01-bullish-buy

> # TradingBot position lesson 1: four bullish Buy setups
>
> Date: 2026-11-23. User-taught rules remain under training. See 2026-11-23-tradingbot-buy-sell-position-training.md for the clarification and implementation sequence.
>
> ## Shared Buy and Sell rule
>
> Operational profit target and take-profit (TP) are absent at this stage for both Buy and Sell. Draw the chart position's illustrative target four times the entry-to-stop distance from entry in the profitable direction. This is one unit of risk to four units of reward (1:4). The illustrated 4R level serves chart presentation only.
>
> ## Bullish Buy entry rules
>
> | Type and exact user alias | Eligibility and sequence | Entry | Stop |
> | --- | --- | --- | --- |
> | Type-1B (`Bullish_Buy_PL1`) | In a bullish trend, PL-1 forms, then an S behavior forms and confirms. S Blue and S Red both qualify. | Close of the candle that confirms S. | Low of the PL-1 source candle. |
> | Type-2B (`Bullish_Buy_PL2`) | In a bullish trend, PL-2 forms and confirms. PL-2 confirmation alone qualifies with zero S prerequisite. | Close of the candle that confirms PL-2. | Low of the PL-2 source candle. |
> | Type-3B (`Bullish_Buy_StopAll-T`) | In a bullish trend, at calculation start or after PL in the taught context, odd StopAlls (1, 3, 5, ...) are T and even StopAlls are F. After an odd T StopAll, a subsequent S must form and confirm. | Close of the candle that confirms S. | Low of the odd StopAll associated with S. |
> | Type-4B (`Bullish_Buy_StopAll-F`) | In the same bullish context and parity sequence, an odd T StopAll is followed by S. That odd StopAll plus S setup subsequently stops. Then wait for an even F StopAll followed by a confirmed S. | Close of the candle that confirms the S after the even StopAll. | Low of that even StopAll. |
>
> The user explicitly describes the odd StopAll plus S in the Type-4B example as a Buy that was taken and later stopped. That stop is a prerequisite for waiting for the even F StopAll plus S entry. Preserve the distinction between the earlier stopped Buy and the later Buy whose stop is at the even StopAll. For PL-2, keep the source candle supplying the Low distinct from the confirmation candle supplying the Close. For every S-driven entry, use the Close of the confirmation candle.
>
> ## User schematics
>
> The four attachments are named for their corresponding setup. Source directory: `WORKSTATION_HOME/Desktop/New folder/`. They illustrate relationships. Exact prices, candle geometry, drawn distances, and apparent omissions are schematic.
>
> - `Type-1B.png`: PL-1 followed by S Red and a Buy illustration. The text explicitly also permits S Blue.
> - `Type-2B.png`: PL-1 appears for context. PL-2 is the anchor of the illustrated Buy, triggered on PL-2 confirmation.
> - `Type-3B.png`: StopAll-1 is T with no following S in its interval, so it yields no Buy. StopAll-2 is F. StopAll-3 is T and has a following S (shown blue), so S confirmation triggers the Buy with its stop at StopAll-3 Low.
> - `Type-4B.png`: StopAll-1 T and S (shown blue) precede the earlier Buy that stops, according to the user's text. The schematic then labels StopAll-2 F, StopAll-3 T, and StopAll-4 F. The final S (shown red) follows StopAll-4, triggering the illustrated Buy with its stop at StopAll-4 Low. The drawn example reaches the qualifying even StopAll at 4, through intervening 2 and 3. General waiting-state lifetime and consumption remain to be determined from the lessons.
>
> ## Items to resolve at the end of training if still open
>
> 1. Align the taught odd-T/even-F rule with the existing StopAll verdict track in any cases where native absolute parity and the published verdict diverge. Check whether these position types use the published T/F, a parity restriction limited to the taught context, or a revised general verdict rule. Also resolve which PL and which event boundary define the taught post-PL window if later lessons leave that open.
> 2. For Type-3B and Type-4B, confirm how a candidate S is associated with its StopAll when another StopAll or PL arrives first, or when the S source and confirmation lie on opposite sides of a boundary. The images supply a blue S example for Type-3B and a red S example for the Type-4B entry. The text names an S behavior without an explicit color restriction.
> 3. For Type-4B, resolve the precise stop event for the prerequisite Buy, whether the previous odd plus S Buy must have been emitted, and what refreshes, consumes, or clears the right to wait for an even F plus S. The user calls the earlier Buy in the Type-4B illustration a position that should have been taken. Its event pattern also fits the described Type-3B setup. Preserve that wording and verify its type only if it affects the implementation.
> 4. Resolve overlapping candidates, re-entry, or same-candle ordering only if later lessons and the existing authoritative rules leave an implementation decision open.
>
> ## Live project cross-check
>
> The accepted `engine/algorithms/TradingBot_Primary_Structures_and_True_False_Algorithm_Reference.md` at section 8.4 and the current `engine/pipeline/true_false.py` at `_stopall_verdicts` use offsets from a segment or restart number. A new series or the first StopAll after a confirmed matching endpoint starts at T, including an even native number in some cases. The reference gives an example where StopAll-2 is T after a matched endpoint at 1. This is a specific potential difference from reading the lesson as absolute native parity. The taught 1T, 2F, 3T, 4F example is preserved exactly. TradingBot Knowledge retrieval was available and identified the StopAll algorithm note as active/executable, with reviewed scoped capture and no warning. The live accepted companion and Engine source supplied the verdict comparison.

## 2026-11-23-tradingbot-buy-sell-position-lesson-02-bearish-sell

> # TradingBot position lesson 2: bearish Sell mirrors of PL-1 and PL-2
>
> Date: 2026-11-23. The user taught two bearish Sell cases to demonstrate the directional mirror of the bullish Buy lesson and requested exact, consistent names.
>
> ## Taught setups
>
> | Type and working name | Bullish pair | Eligibility | Entry | Stop |
> | --- | --- | --- | --- | --- |
> | Type-1S (`Bearish_Sell_PH1`, supplied verbatim) | Type-1B (`Bullish_Buy_PL1`) | In a bearish trend, PH-1 forms and is followed by a confirmed S. S Blue and S Red both qualify. | Close of the candle confirming S. | High of the PH-1 source candle. |
> | Type-2S (`Bearish_Sell_PH2`, normalized) | Type-2B (`Bullish_Buy_PL2`) | In a bearish trend, PH-2 forms and confirms. PH-2 confirmation alone is sufficient for this setup and carries no S prerequisite. | Close of the candle confirming PH-2. | High of the PH-2 source candle. |
>
> Type-2S source wording: the title contains `Bearish_Bsell_PH2`; the prose contains `buy`, an extra PH1 sentence, and `lhigh`. The explicit Type-2S heading identifies bearish Sell on PH2. The enumerated conditions and the short-position schematic anchor Type-2S on PH-2, and the Type-2B mirror maps its Low stop to High. Record the reconciled reading as Sell, PH-2, High, with the working identifier `Bearish_Sell_PH2` consistent with `Bearish_Sell_PH1`. Preserve the original wording here so any later correction can be applied exactly.
>
> ## Schematics and directional mapping
>
> - `WORKSTATION_HOME/Desktop/New folder/Type-1S.png` shows PH-1 followed by S Blue and a Sell visualization. The text explicitly also permits S Red.
> - `WORKSTATION_HOME/Desktop/New folder/Type-2S.png` shows PH-1 as preceding context and PH-2 as the entry setup's anchor, with the short-position box drawn after PH-2. The bullet rules supply the precise entry and stop candles.
> - Reflect Buy in a bullish trend to Sell in a bearish trend, directional PL to same-number PH, and stop at the source Low to stop at the corresponding source High. Use the same trigger type and the Close of its confirmation candle. Preserve event order and the role of each candle. S Blue and S Red retain their family names and their eligibility.
> - The shared 4R rule still applies. For the Sell graphic, the illustrative target is four entry-to-stop distances below entry. The chart geometry remains separate from operational TP.
>
> ## StopAll mirror implications to revisit after clarification
>
> The two taught Sell cases establish the transformation to apply to other position rules once their bullish semantics are resolved. Under an exact mirror, a post-PL bullish context maps to post-PH bearish context, Buy maps to Sell, and the Low of the relevant StopAll maps to its High. The T/F labels, setup chronology, and entry at the confirmation Close retain their roles. Under those conditions, the matching names would be Type-3S (`Bearish_Sell_StopAll-T`) and Type-4S (`Bearish_Sell_StopAll-F`). They are derived names, not new user-taught cases in this lesson. Carry forward the open StopAll parity, S association, and Type-4 prerequisite-stop questions from lesson 1. Resolve at training end if later lessons have not answered them.
>
> ## Live terminology cross-check
>
> The TradingBot Knowledge `mirror.contract` note was active/executable, reviewed scoped capture, with no warning. It describes upstream directional price reflection and preserves chronology, identity, and S Red/Blue behavior families. The live primary structures reference at sections 5.1 and 5.2 pairs directional PL-1 with PH-1 and PL-2 with PH-2 and distinguishes the source candle providing the extremum from the decision event. These upstream contracts support the terminology. The new Sell entries are supplied by the user lesson.

## 2026-11-23-tradingbot-buy-sell-position-training

> # TradingBot Buy and Sell position training
>
> The user explicitly asked on 2026-11-23 to retain this workflow and the subsequent Buy and Sell position lessons in persistent memory. Continue from the prior Engine training workflow. Keep the user's taught conditions, event order, exceptions, examples, and later corrections in durable lesson notes as the training proceeds.
>
> ## Training and clarification
>
> - Learn and record the lessons first. The user will supply schematics and written explanations in stages.
> - Schematics are intentionally approximate and incomplete. Use them to understand the relationships the user teaches. Candle geometry, exact prices, relative distances, omitted events, and other incidental drawing details do not establish production rules or native indicator evidence.
> - Track open questions as lessons arrive and update them when later teaching resolves them. At the end of training, ask any remaining questions precisely and simply in one ordered Persian message. Start Engine implementation after the user marks the training complete and the applicable ambiguities have been resolved, following the live project instructions.
> - This kickoff defines the workflow and requested file layout. The Buy and Sell position rules themselves will come in later lessons.
>
> ## Requested implementation and references
>
> - Create two new position source files in `engine/`, one for Sell and one for Buy. The user proposed `sell_algorithm.py` and `buy_algorithm.py` and permits equivalent names that fit project conventions. This supersedes the earlier single `position.py` suggestion for position logic.
> - Create one Buy position reference and one Sell position reference under `engine/algorithms/`. The user specified separate files and left their names open. The current directory contains Markdown Algorithm References.
> - Implement the clarified rules in the relevant Engine source and follow the current TradingBot operating contract for dependencies, canonical knowledge, accepted references, verification, and release coverage.
>
>
> ## Chart position type label
>
> Added 2026-11-26. Every drawn Buy or Sell position always displays its setup type, such as `Type-3B` or `Type-4S`. Draw the label immediately below the lower edge of that position's stop area. Use the stop area as the placement anchor in both directions. The label is chart presentation and identifies the position type supplied by the Engine. A Type-3 that only qualifies internally for Type-4 has no position drawing and therefore no chart label.
>
> The user asked whether implementation readiness had been reached. The reply supplies a new chart requirement and does not itself launch implementation. The deferred independent F question belongs to the continuing training.

## 2026-11-26-tradingbot-basic-tf-mixed-label-example

> # TradingBot training: Basic repetition across changing verdicts
>
> Recorded 2026-11-26. This supplements 2026-11-26-tradingbot-basic-tf-training.md and 2026-11-26-tradingbot-basic-tf-stars-and-f-repair.md.
>
> ## User-taught rule and bullish sequence
>
> The Basic higher-rank T branch needs at least two active occurrences of the same smaller base behavior. Prior verdicts can be T/T, F/F, F/T, or T/F. Smaller intervening events preserve the run. A larger incoming qualifying event takes T through this branch before considering price. Rank is S Blue < E1 Blue < E2 Blue for this example.
>
> | User event number | Base | Verdict | Role in the lesson |
> | --- | --- | --- | --- |
> | 1 | E1 Blue | F | First E1 occurrence in the shown run. |
> | 2 | S Blue | T | First member of the highlighted S pair. |
> | 3 | S Blue | T | Second member of the highlighted S pair. |
> | 4 | E1 Blue | T | The smaller S pair supplies T. This event also extends the existing E1 base run across the changed verdict. |
> | 5 | S Blue | T | Smaller than E1. Its occurrence leaves the E1 base run active. |
> | 6 | E1 Blue | F | Another member of the E1 base run. |
> | 7 | E2 Blue | T | The E1 base run supplies T. |
>
> The user explicitly highlights pairs 2/3 and 1/6. Events 1, 4, and 6 share the E1 Blue base and yield F/T/F. The middle T is included in the base count and does not break it. The first-priority count therefore differs from the same-verdict display and F repair conditions taught separately. This example shows a qualifying E1 base run. It supplies no new F-collection or star-publication rule.
>
> The schematic includes an earlier S Blue T before numbered event 1. It supplies context for the initial S gate. The chart is schematic. The two drawn stars on the S pair identify the illustrative pair and leave the separately taught ordinal star rule and its publication timing to the prior lesson. Attachment: `WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-d6dc9ae4-1797-400f-86f3-be77cbc8ea11.png`. SHA-256 `9886503F94A9D314B5CE35BD74070FA15613AF5331A248E9D999C970091B7826`.
>
> ## Current Engine evidence
>
> The live accepted Primary Structures and True/False reference section 8.2 and `engine/pipeline/true_false.py` use the base count across final-label changes. A read-only synthetic `apply_true_false` probe exercised both bullish and reflected bearish cases. It reproduced the seven verdicts F/T/T/T/T/F/T after the initial S. With event 6 omitted, the surviving E1 mixed F/T pair still made E2 T. With events 1 and 6 omitted, only the E1 T remained and the strictly crossed price reference made E2 F. The full E1 F/T/F run did not produce a same-verdict star in this probe. These prices were synthetic and independent of the drawing. No implementation was requested in this lesson.

## 2026-11-26-tradingbot-basic-tf-stars-and-f-repair

> # TradingBot training: ordinal Basic stars and repeated F repair
>
> Recorded 2026-11-26. This lesson extends 2026-11-26-tradingbot-basic-tf-training.md with the user's new presentation and F-reference rules. The user is still teaching. Save remaining questions for the end of training.
>
> ## Stars on Basic behaviors
>
> - In a similar run, draw one star on its first member, two stars on its second member, three stars on its third member, and continue at the member's ordinal. Examples: first `*`, second `**`, third `***`. Keep the ordinal of each member.
> - For visual similarity use the same base behavior and the same final T/F label, following the prior Basic lesson. S identity includes color. E identity includes family and number. A same-base mixed F/T pair can still count for the Basic T/F engulf rule independently.
> - The attached drawing illustrates F repair and the active price level. Read the requested star counts from the user's text. The drawing's gray N/A on the second E1 and purple dotted price line are schematic annotations.
>
> ## When an F reference is considered collected
>
> - In the user's strategy, price moving away from an F creates an expectation of a return to collect it. For the ordinary case, the first F is the expected reference. This is a taught expectation for the logic.
> - Once a qualifying consecutive run has at least two members with both the same base identity and the same F verdict, use the latest member as the group's collection reference. Strictly crossing that member is sufficient to treat that group, including its earlier matching F members, as collected. A mixed F/T run does not meet the same-verdict condition for this substitution.
> - Bullish example: first larger `E1 Blue F`, followed by a second larger `E1 Blue F`. A later price Low strictly below the second E1's Low collects the group, even when it remains above the first E1's Low. The mirror in bearish is a price High strictly above the latest F member's High. Equality is insufficient in both directions.
> - The schematic shows `S Blue T → E1 Blue F → S Blue T → E1 Blue F`. The intervening S Blue is lower rank. The dotted line starts at the second E1 Low, the active group reference. The first E1 Low is lower in the illustration. The drawn price path is illustrative.
> - User image: `WORKSTATION_HOME/AppData/Local/Temp/codex-clipboard-4eb09cfc-fc5b-419c-93ee-481ea657353d.png`. SHA-256 `316D3E000DCD1B653524AC55E68833C6C125FC7A0B8B667186021B2E653D23A3`.
>
> ## Current project comparison
>
> - The live accepted Primary Structures and True/False reference sections 8.2 and 8.3, Engine `true_false.py`, and the Chart renderer were inspected. The currently published Basic repeat flag is boolean `trueFalseRepeated`, and Chart renders a single star from that flag. An ordinal star count is a new requirement from this lesson.
> - Engine already resolves an eligible same-rank F group using the latest reference and detects its first strict crossing in original RAW direction. `trueFalseRepairTime` is attributed to the latest eligible row in the checked scenario. The strategy meaning that the group is collected does not by itself specify a new timestamp on each older member or a change to native OrderAudit.
> - Focused verification PASS. `python -m pytest -p no:cacheprovider -q engine/tests/unit/test_true_false.py -k repeated_f_uses_latest_reference_and_strict_original_direction` returned 2 passed, 41 deselected. In both directions the synthetic crossing was beyond the latest threshold while short of the older F. Equality at the latest price had produced no repair. The earlier row stayed unmarked in that fixture.
>
> ## Follow-up for the end of training if still open
>
> - When exactly does a singleton acquire its first star? The prior lesson published a pair's first marker when its second same-verdict member arrived. This lesson explicitly assigns ordinal one to the first member. Keep both statements until immediate versus retrospective visibility is settled.
> - Carry forward the particular display-restart case in the preceding lesson. Preserve the distinction between the visual run, the base count for labeling, and the distinct lifetime of F repair references in the current contract. The user example concerns one repeated F group. It supplies no ordering rule among independent F groups.

## 2026-11-26-tradingbot-basic-tf-training

> # TradingBot training: revised Basic S/E True/False
>
> Recorded 2026-11-26. User-provided training document [Pasted text.txt](<WORKSTATION_HOME/.codex/attachments/ad5ad200-2e57-4df6-9255-8aef4f974113/Pasted text.txt>), SHA-256 `B54345516BB0C1DF1D692D2218C2D3E4972F56969A7F2B34DAADAFDA57E5B7FF`. The artifact includes nine teaching and correction stages, pseudocode, independent schematic examples, report requirements, and twelve proposed acceptance cases. Use the final corrections in the artifact and the live project when implementation is authorized. Collect unresolved questions for one Persian message at the end of training.
>
> ## Final taught calculation
>
> 1. Analyze accepted final indicator events in source-candle order by actual trend segment. Use the indicator's physical event identity and exclude duplicate or temporary rows. Same-source precedence is finalized directional primary, StopAll, E, then S. Price uses Decimal and the indicator's accepted source extreme. The chosen starting direction and the actual direction of each segment are distinct.
> 2. S identity is type and color. E identity includes type, family, and number. Rank increases as S Blue, E Blue, S Red, E Red, and then by number within each E family. For example, E5 Blue ranks below E2 Red and E3 Blue ranks below S Red.
> 3. At an independent regime start or the source of a valid StopAll, finalized bullish PL, or finalized bearish PH, restart the active Basic price reference history, the repeat state, and the initial S gate. Every valid StopAll number and verdict qualifies as a Basic boundary, including N/A. E before the first accepted S is neutral, and accepted S is T. Prior outputs retain their own history. The separate StopAll verdicts and numbering, primary verdicts and formation, F repair, and order lifecycle retain their governing contracts.
> 4. First priority for an admitted E is a smaller same-base run with at least two occurrences within the current window. Count both T and F across any label changes, and allow smaller intervening behaviors even if they trigger their own engulf. Check the runs before the incoming event is added. Qualifying smaller repetition makes the larger current event T regardless of a price crossing. Then end all lower-rank runs and add the event to its own run. A larger intervening event ends the run of a smaller base, and a smaller event preserves a larger base run. Run termination leaves the separately tracked eligible price history available within the window.
> 5. Otherwise use already classified sources of strictly smaller rank that the current E strictly crosses. Compare source Low < reference Low in bullish and source High > reference High in bearish. Ignore an equal price. Choose the highest eligible rank, then its latest eligible source. If the latest of one rank fails the price condition, consider older members of that rank before considering a lower rank. Flip the selected reference T to F or F to T. Without an eligible reference, odd E is F and even E is T, after the initial S gate.
> 6. Mixed-label examples: E2 Red F then E2 Red T makes a subsequent E3 Red T, superseding the earlier example verdict F; E4 Red T then E4 Red F makes E5 Red T; E3 Blue F then E3 Blue T makes S Red T. Two S Blue T can supply the first priority for E1 Blue. E5 Blue can intervene between E2 Red occurrences. E3 Red between E2 Red occurrences ends the earlier E2 run. In the corrected E7 Red example, two active E2 Red occurrences after E6 Red T make E7 Red T before considering the E6 price reference.
>
> ## Star and reporting
>
> - The Basic chart star is based on base identity plus the same final verdict. The two members of T/T or F/F may both be marked at the second qualifying publication; a mixed pair contributes to Basic first-priority counting. A changed verdict begins a new same-verdict display run; a larger behavior or a reset boundary ends the active run. Already marked members retain their historical marker. Engine supplies `trueFalseRepeated`. Chart draws the star above the behavior with the effective Foundation T/F font size and Secondary StopAll N/A color, gray by default. The star has presentation authority only. The lesson preserves existing display-cycle details where it does not change them.
> - The historical audit report groups complete same-base runs by actual regime and chronological source, with the same larger-rank and reset boundaries. At the boundary or end of the regime, include the full run exactly once if it has at least two members and includes both final T and F in any order. In T/F/F the whole run appears in the report and the last two may carry stars. Deduplicate overlapping windows and the same physical event across separate runs of the indicator; retain any conflicting labels with the respective starting directions on the same event. Include identity, each member's verdict, source candle ID/index, time and price, actual trend, timeframe, and independently record starting direction. The historical audit scope was existing rediscovered inputs via normal indicator calculation at 30 seconds for both actual directions, ordered by input start then member source time, with the full input name at the start and corresponding header. Markdown was an intermediate format; the requested final report was Persian RTL PDF with English digits and readable grouped tables. This is retained audit specification from the attachment.
> - Proposed acceptance examples cover boundaries, minimum two, mixed and same verdicts, smaller and larger interleavers, rank precedence, latest eligible same-rank source, equality, mirror, report versus star, and duplicate identity. They also propose verifying both members after live confirmation. The reported historic Order_B error `Final Order_B lifecycle causes differ from converged E feedback.` is a separate Engine lifecycle concern. Treat those examples as synthetic training evidence.
>
> ## Live evidence at checkout c99b4c9
>
> - The attachment's section 8 describes an older source in which the first priority used a same-verdict count. The live accepted Primary Structures and True/False Reference section 8.2 and `engine/pipeline/true_false.py` now explicitly use the base count for Basic engulf and an independent same-verdict count for stars. Live source also resets the Basic counters and price references at published boundaries, and uses strict largest-ranked/latest eligible price lookup. The supplied rule is already implemented in these checked paths.
> - Focused Engine verification PASS. `python -m pytest -p no:cacheprovider -q engine/tests/unit/test_true_false.py` returned 43 passed. The existing tests include mixed verdicts, price/equality priority, smaller-behavior engulf, boundary resets, and both directions. No RAW audit or rendered chart was exercised in this training turn.
> - Concrete display edge case to clarify at training end if needed. The lesson allows smaller events between same-verdict members and preserves existing display details for cases it does not change. Live section 8.2 and `display_restart` preserve an additional star restart when the incoming event engulfs a lower same-verdict pair. A read-only `apply_true_false` probe with equal source prices and `S Blue → E2 Red → S Blue → S Blue → E2 Red` yielded all T in both directions. The last two S Blue rows have stars, and the two E2 Red rows do not. Clarify whether this existing display restart is included in the lesson's preservation clause. Base repetition still spans the intervening smaller behaviors.

## 2026-11-26-tradingbot-raw-xauusd-bullish-positions-example

> # TradingBot training: RAW XAUUSD bullish Buy examples through trend reversal
>
> Recorded 2026-11-26. This continues 2026-11-26-tradingbot-raw-xauusd-mixed-stars-and-f-transfer.md on the identical RAW FOREXCOM_XAUUSD 5S input (SHA-256 `22b57ef63db0767873d9ddd79cd1ce8577f583d78f80d96fca5d0d0457c6cbb6`), bullish start, 30s analysis candles, checkout c99b4c9. All times are Asia/Tehran. The positions below are derived checks against native indicator rows and strict RAW crossing evidence.
>
> ## User example
>
> Following the previously examined F sequence, look for Type-3B using StopAll verdict T and an S after it. The user identified StopAll-3 from 2026-11-06 00:20:00 and an S Blue. Take the Close of the S Blue confirmation candle and the Low of StopAll-3. After Type-3B stops, take Type-4B under the prior rules, and it also stops. After a new PL, Type-1B forms and stops, then Type-2B forms and stops. The chart moves to bearish on the 2026-11-06 08:51:30 candle.
>
> ## Indicator and RAW cross-check
>
> | Setup derived from accepted output | Anchor source | Trigger source | 30s entry candle / Close | Stop level | First strict 5s stop after entry |
> | --- | --- | --- | --- | --- | --- |
> | Earlier matching Type-3B | 11-05 18:15:30 StopAll-3 T | 11-05 18:59:00 S Blue | 11-05 19:22:30 / 4095.450 | 4092.535 | 11-05 19:23:10, Low 4092.335 |
> | Type-4B after the earlier Type-3B | 11-05 19:25:00 StopAll-4 F | 11-05 21:01:30 S Blue | 11-05 21:05:30 / 4107.820 | 4076.325 | 11-06 02:47:10, Low 4075.520 |
> | Type-1B | 11-06 02:50:30 PL-1 | 11-06 03:30:00 S Red | 11-06 03:36:30 / 4100.670 | 4071.095 | 11-06 04:57:25, Low 4068.655 |
> | Type-2B | 11-06 05:00:00 PL-2 | PL-2 confirmation | 11-06 06:19:30 / 4068.365 | 4056.540 | 11-06 06:38:05, Low 4056.460 |
>
> - The stated StopAll-3 at 11-06 00:20:00 has T and Low 4097.825, confirms at exact 00:20:35, and its native stop event is 00:26:35. The full calculation contains no accepted S with source between that StopAll and the next StopAll-4 at 00:36:00. Three fresh bounded manual runs ending at raw times 00:25:55, 00:26:55, and 00:35:55 likewise publish StopAll-3 T with zero accepted S after its source. The StopAll's own crossing is distinct from stopping a position created through a qualifying S.
> - The first later accepted S is S Red at 01:15:00. Under source-time ownership it belongs to StopAll-4 F at 00:36:00. Its conditional Type-4B geometry is confirmation candle 01:28:00, Close 4089.270, stop 4081.510, crossed at 02:45:35. A fresh stopped Type-3B is still required to authorize that later entry. The earlier Type-3B stop already supplied the earlier Type-4B in the table.
> - Bearish begins in the 08:51:30 candle. The accepted transition is the strict PL-3 Low 4037.590 break at 08:51:55, RAW Low 4037.525.
> - Verification PASS for the named indicator objects, the earlier-horizon absence of an accepted S for the specified StopAll-3, the derived Close and strict stop timestamps, and the PL-3 transition. Evidence: `TRADINGBOT_ROOT/apps/chart/state/tmp/tf-training-raw-20261126-1l646jad/positions-example-summary.json`.
>
> ## Clarification to ask now
>
> Ask whether the intended Type-3B uses the earlier StopAll-3 on November 5 at 18:15:30 and S Blue on November 5 at 18:59:00. If the user intended the stated November 6 00:20:00 StopAll-3, ask for the S Blue source candle time so the exact mismatch can be investigated. The previously deferred question about two independent F references remains deferred.
>
>
> ## Later user clarification and exact entry chronology
>
> - The user supplied S Blue T at 2026-11-05 21:01:30, then identified the S Blue T before StopAll-4 at 2026-11-05 18:59:00 as the Type-3B trigger in question. The 21:01:30 S instead follows StopAll-4 at 19:25:00 and is the earlier Type-4B trigger in the table.
> - User-taught gate: if the associated StopAll's level has already stopped before the potential position can form, skip that position. This is an invalidated candidate. It supplies no stopped Type-3 position for Type-4 under the earlier rule. Compare actual event order, rather than relying on the presence of a stop value later in the completed payload.
> - The user expected this pre-entry invalidation for the 18:59:00 S Blue. On the exact RAW and checked production Engine, the measured order is different. The S is accepted at 19:22:50 within the 19:22:30 analysis candle. The final 5s input at 19:22:55 closes that candle at 4095.450, available at the 19:23:00 boundary. The candle's Low 4095.055 is above the StopAll-3 Low 4092.535. The first strict stop is 19:23:10, Low 4092.335. Thus the checked position would form first and stop ten seconds after the confirmation close.
> - A shorter analysis display horizon still exposed the later 19:23:10 native stop while the complete RAW was supplied. Fresh production Bridge runs on semantically identical physically truncated copies independently verify the ordering. At a last RAW time of 19:22:55 (18953 rows), the S is already accepted, StopAll-3 is T, and its stop event is absent. At a last RAW time of 19:23:25 (18959 rows), the same S remains accepted and the 19:23:10 stop is published. The original RAW was used read-only. The evidence summary includes both kinds of snapshots.
> - Remaining case-specific discrepancy: ask for the S confirmation candle shown in the user's run if it differs from 19:22:30. The S source time is established as 18:59:00.
>
>
> ## User accepted the Type-3B drawing for the 18:59 S
>
> The user clarified that when this S is confirmed, the position must be drawn. For the checked example, S Blue T at 2026-11-05 18:59:00 confirms on the 19:22:30 chart candle. Draw Type-3B at confirmation Close 4095.450 with stop 4092.535 from StopAll-3 T at 18:15:30. Its subsequent strict 19:23:10 stop leaves the original drawing intact and supplies the prerequisite for Type-4B. The following StopAll-4 F at 19:25:00 and S Blue at 21:01:30 provide the Type-4B entry at the 21:05:30 candle Close 4107.820, stop 4076.325. This supersedes the case-specific pending question about drawing the earlier Type-3B.
>
>
> ## Explicit Type-3B eligibility at the S confirmation Close
>
> The user clarified that the stop of S Blue is immaterial to this entry check. The prospective Buy stop is the Low of its associated StopAll-3. If price has already crossed strictly below that StopAll Low by the time the S confirmation candle closes, including a crossing during that candle, skip Type-3B. A skipped setup supplies no stopped Type-3B for Type-4B. If the first strict crossing occurs after entry, the valid drawing stays and the crossing is a stop of the formed Type-3B.
>
> Keep the logical rule distinct from the example's observed chronology. The inspected 2026-11-05 candle labeled 19:22:30 has Low 4095.055, above its associated StopAll-3 Low 4092.535. The earliest actual strict crossing in the supplied RAW is 19:23:10. The two physically truncated RAW runs documented above establish this order.
>
>
> ## Superseding clarification: a stopped Type-3 can qualify without a drawing
>
> - The user distinguishes internal Type-3 eligibility from the Type-3 chart drawing. For the Buy example, the S Blue belongs to the T StopAll-3 and forms while that StopAll is active. The S source candle is above the StopAll Low. If the StopAll Low is then strictly broken and the already formed S subsequently confirms, recognize Type-3 as stopped internally once the S is confirmed. Suppress the Type-3 drawing because its intended entry confirmation follows the stop. The referenced stop level is the StopAll Low.
> - This internal stopped Type-3 qualifies as the prerequisite for Type-4, even without a drawn Type-3. The usual subsequent StopAll F plus qualifying S still supplies the Type-4 entry. The previously confirmed one-use rule continues to apply. A new Type-4 still requires a new eligible stopped Type-3.
> - This answer supersedes the earlier sentences saying that an undrawn Type-3 could never supply the Type-4 prerequisite or that Type-3 must have been drawn/opened first. Keep the prior RAW timestamps as evidence of what that particular run published. The user clarification determines behavior for the order S source, then strict StopAll crossing, then S confirmation.

## 2026-11-26-tradingbot-raw-xauusd-mixed-stars-and-f-transfer

> # TradingBot training: RAW XAUUSD mixed-verdict stars and deferred F reference
>
> Recorded 2026-11-26. This concrete example extends the earlier same-base star/F lessons and supersedes conflicting rules for Basic ordinal grouping and for whether an intervening same-base T ends an F transfer opportunity.
>
> ## User-taught rules
>
> - Treat an F as a left-behind reference when price proceeds without strictly crossing its directional source extreme. A later strict crossing of that level clears the original reference. In the example the older E1 Blue F is cleared by a decline around the formation of E1 Red F. When the subsequent S Blue forms higher than E1 Red, E1 Red F is the remaining pending reference in the stated interval.
> - The complete uninterrupted base-identity run gets ordinal asterisks under the T/F labels across changes in verdict. In the taught sequence, the four E1 Red occurrences are the initial member and three repeats. Smaller interleaving behaviors do not split the run. A larger behavior such as E2 Red prevents the two E1 Red F members on opposite sides from transferring the same pending expectation. Preserve the separately established Basic run reset boundaries.
> - Each matching F in the illustrated run gets an uppercase X below its stars, with the stars' font and color. The intermediate same-base T members contribute to the star ordinal. Their T labels do not prevent the two matching F members from sharing the pending reference.
> - If an earlier F remains pending and a later event has the same base identity and F label, with no larger behavior in between, redirect the outstanding expectation to the later F. Exactly the same E family and number are required in this case. In bullish, strictly undercut the later member's source Low. Even if price stays above the original F's Low, the group is collected by the later member's cross. Reflect to the latest source High and a strictly higher High in bearish. Only bullish was exercised on this RAW.
> - A different-rank F that physically crosses an older F and a matching F that moves the active reference are distinct cases. This lesson does not yet decide the previously deferred example where a newer independent F gets crossed and an older independent F remains physically untouched. In a mixed-verdict run, the final ordinal marks are explicit. The exact publication timing before matching F or T partners have confirmed can be clarified at training end if still relevant.
>
> ## Verified input and accepted indicator rows
>
> Input: `RAW FOREXCOM_XAUUSD 5S FROM 2026-11-04 16-01-00 TO 2026-11-26 14-08-55.json`. Located under `apps/chart/state/data/RAW/FOREXCOM/XAUUSD/`. The RAW contains 263074 rows. SHA-256 `22b57ef63db0767873d9ddd79cd1ce8577f583d78f80d96fca5d0d0457c6cbb6` matches its sidecar. Ran the production manual Bridge on checkout c99b4c9, analysis 30s, RAW 5s, bullish start, through the last RAW row. All examined source events belong to the actual bullish segment. All times below are local Asia/Tehran.
>
> | Local source time | Engine behavior | Engine verdict | Source Low | User-taught marks |
> | --- | --- | --- | --- | --- |
> | 2026-11-04 17:03:30 | E1 Blue | F | 4030.545 | Earlier F, repaired at 18:46:20 |
> | 2026-11-04 18:46:30 | E1 Red | F | 4029.315 | `*` then `X` below |
> | 2026-11-04 21:59:00 | S Blue | T | 4061.505 | Higher subsequent S in example |
> | 2026-11-05 02:40:00 | E1 Red | T | 4057.985 | `**` |
> | 2026-11-05 09:03:30 | E1 Red | T | 4109.055 | `***` |
> | 2026-11-05 11:04:00 | E1 Red | F | 4115.445 | `****` then `X` below |
>
> - Current Engine repair time for the 17:03:30 E1 Blue F is 2026-11-04 18:46:20, confirmed by the first eligible 5s RAW Low 4030.165. This is in the 18:46:00 main bucket, ten seconds before E1 Red's 18:46:30 source bucket. E1 Red's own source Low 4029.315 is also below 4030.545.
> - The final-owner output contains exactly those four E1 Red events in the interval, with no larger behavior, StopAll, or directional PL between the matching Fs. Intervening smaller events include E2 Blue and S Red. The two E1 Red F rows confirmed at 19:30:00 on November 4 and at 11:21:40 on November 5, respectively.
> - The first 5s strict cross of 4115.445 after the latter E1 Red confirms is 2026-11-05 16:49:45, with Low 4115.060. This is inside the user's 30s candle labeled 16:49:30, whose Low is 4114.655. At that time it is above the earlier F's 4029.315. The earlier Low first strictly crosses in this input on 2026-11-06 17:00:00, with Low 4028.565.
> - Current indicator output carries neither a repeat flag nor a repair timestamp on the four E1 Red rows, despite the matching verdicts. In the source, same-verdict repair extension uses the immediately previous same-rank verdict, so F/T/T/F does not share an active F reference. The current display code also restarts on a lower same-verdict run engulf. In this example the S Red pair at 05:01:00 and 06:07:30 interrupts current star metadata for the second E1 Red T at 09:03:30. The same-base mixed-verdict ordinal marks, X, and pending F transfer are the newly taught requirements. Keep historical runtime evidence separate from the expected future output.
>
> Verification PASS for the six accepted rows and verdicts, the lack of a larger/boundary event within the run, original repair metadata, and all three RAW crossing times. Evidence: `TRADINGBOT_ROOT/apps/chart/state/tmp/tf-training-raw-20261126-1l646jad/verification-summary.json` and `indicator.json` in the same directory.

## 2026-11-26-tradingbot-tf-and-position-clarifications

> # TradingBot training: Basic stars and position clarifications
>
> Recorded 2026-11-26. The numbers below refer to the seven follow-up questions about Basic stars, F repair, and Buy/Sell positions. This note records the user's new answers and supersedes the relevant pending points in 2026-11-26-tradingbot-basic-tf-stars-and-f-repair.md and 2026-11-23-tradingbot-buy-sell-position-confirmed-answers.md.
>
> 1. Publish the first Basic star retrospectively when the second same-base, same-verdict member confirms. At that time the first member gets `*` and the second `**`. Later members of the run get their ordinal number of stars.
> 2. Smaller interleaving behavior preserves a same-base, same-verdict star run. In `E2 Red T → S Blue T → S Blue T → E2 Red T`, the second E2 Red continues the first E2 Red's run and gets `**`. The S Blue pair is smaller even though it is itself a repetition. This resolves the earlier display-restart question in favor of preserving the E2 run. The live `display_restart` branch can suppress this second E2 star when the incoming E2 engulfs the smaller same-verdict run. The confirmed requirement and currently executable display behavior differ for this case.
> 3. Open. The user requested clearer wording for two independent F references. Ask whether a strict cross of the newer independent F can collect it while the older F remains pending. Concrete bullish example: earlier E1 Blue F Low 100, later E2 Red F Low 105, then price Low 104. The live accepted reference currently searches independent eligible F references separately.
> 4. Associate S with StopAll by when S forms. If S forms after StopAll-1, before StopAll-2 forms, it stays associated with StopAll-1 even if its confirmation arrives after StopAll-2. Continue to use the Close of the S confirmation candle in the current analysis timeframe as the position entry.
> 5. Open. The user requested clearer wording for whether a confirmed directional primary of any number starts the post-primary eligibility window for StopAll-based positions. Use a bullish example: PL-3 confirms and the regime is still bullish. Then a StopAll with actual verdict T forms and its first eligible S confirms. Ask whether that sequence can yield Type-3B in the same way as after PL-1 or PL-2. PH is the bearish mirror.
> 6. For a given anchor and S-driven setup type, take the first qualifying S. If one S independently satisfies two position types, draw both. Preserve the Type-2 entry that uses primary confirmation as its trigger.
> 7. Each new Type-4 entry requires a new stopped eligible Type-3 position. A single Type-3 stop can be consumed by one Type-4 entry. The prerequisite stop is the strict crossing of the actual prior position stop in its direction. The earlier rule that a new relevant PL/PH or trend reversal cancels a pending Type-4 wait still applies.
>
> This reply clarified training rules. Keep the earlier workflow for ending training, resolving the remaining questions, and then beginning implementation.
>
>
> ## Follow-up: restart after every directional primary
>
> - Question 5 is resolved. For the position rules under discussion, each confirmed PL in bullish and each confirmed PH in bearish starts a fresh calculation window, irrespective of the primary's number. Apply the same setup rules as at the calculation start in that trend. Use actual indicator output for the StopAll T/F verdicts. The fresh window clears any carried Type-4 wait under the previously confirmed rule.
> - Question 3 remains intentionally deferred. The user will teach later how to handle crossing a newer independent F while an older independent F is still pending.
>
>
> ## Follow-up: internally stopped Type-3 can qualify without a drawing
>
> A qualifying S can form under a T StopAll, followed by a strict crossing of the StopAll level, followed by the S confirmation. In this event order, the user counts the Type-3 as internally stopped for Type-4 eligibility and suppresses the Type-3 drawing. This is an explicit refinement to answer 7. Refer to 2026-11-26-tradingbot-raw-xauusd-bullish-positions-example.md for the rule and its chronology.
>
>
> ## Chart placement of the position type label
>
> Show the position's Type label on every position drawn on the chart. For Buy draw the label below the stop region. For Sell draw it above the stop region. This applies to all the taught position types. Use the corresponding Type designation, for example Type-3B or Type-3S. Apply this presentation rule to actual drawings, consistent with the rule for an internally stopped Type-3 that is omitted from chart drawings.
