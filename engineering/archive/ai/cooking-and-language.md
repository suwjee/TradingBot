---
title: Historical Cooking and independent language decisions
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Dated project-specific assistant notes
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:14:09+03:30
---

# Historical Cooking and independent language decisions

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## 2026-11-30T160452-tradingbot-cooking-ideation

> # TradingBot Cooking ideation (2026-11-30)
>
> - User explicitly asked to remember these requirements first, then expand and critique the idea. Implementation, repository edits, and deletion require the user's subsequent approval. The following are user requests in ideation and do not confirm any proposed design decisions.
> - Remove the left-sidebar Algorithm icon and completely remove Algorithm pages and related parts from Chart and the project. Place a Cooking icon there, inspired by the attached outline of a covered serving dish with rising steam. Confirm the deletion boundary where Algorithm pages and shared calculation logic intersect.
> - Cooking is a historical strategy tester independent of the normal displayed Chart indicator calculation. Run against the currently open chart's actual data coverage, with optional start/end bounded by that coverage. The XAUUSD 2026-01-01 00:00:01 to 2026-03-01 00:00:00 window is illustrative. Let the user select timeframe and trend.
> - Support an ordered strategy pipeline and logical AND/OR. Cooking's independent behavior groups are (1) Reaction, Blue, A, (2) S Blue/Red, E Blue/Red, (3) StopAll, (4) PH, PL. Provide a strategy syntax that can express all behaviors and relevant attributes, including T/F, S/E color, and StopAll numbers.
> - Example: bullish 30s, A then bullish Reaction then Blue then bullish Reaction. EP is A candle close, SL is A candle low, and TP is 3R. Also support the simpler standalone A strategy. TP * evaluates all supported R targets and summarizes which have stronger outcomes. Confirm execution timing for historical A prices and how the R targets are enumerated.
> - Provide a strategy authoring area, statistical/analytical charts and dashboard, and results including matched/generated behaviors and an orderly ledger of all simulated positions. Report win rate, profit/loss percentages and related results automatically.

## 2026-11-30T161243-tradingbot-cooking-language-scope

> # TradingBot Cooking language and Algorithm workspace scope (2026-11-30)
>
> - Cooking remains in ideation pending user approval. The user clarified that removing Algorithm means removing its page/workspace from Chart and stopping Chart from loading it. This clarification does not authorize deleting the shared Engine, its technical References, or trading rules.
> - The language request expands beyond a strategy filter syntax. The user wants to define their own calculation rules from the beginning, including Reaction itself, then render the results and use those definitions to write and backtest strategies.
> - The domain must cover bullish/bearish legs, leg starts and ends, stop lines, liquidity lines, candle roles, and the other concepts defined in current Source, in addition to the earlier Cooking behavior catalog, attributes, pipelines, and reporting.
> - The user asked for the best design and compared a complete independent language replacing Python calculation code with a Python-hosted framework/library using their preferred syntax. They have not selected the implementation/runtime approach yet. Distinguish reuse of a host runtime from reuse of the existing Python trading rules.

## 2026-11-30T162238-tradingbot-cooking-language-usability-performance

> # TradingBot Cooking language priorities (2026-11-30)
>
> - The user further requested three qualities for the proposed Cooking language: faster calculations, easy code authoring, and simple analysis and review. They asked for design proposals. This does not change the existing approval gate for implementation.
> - Apply these priorities to the proposed independent language for editable trading rules, chart rendering, and backtests. Keep the previously clarified Algorithm page removal scope and the separate active-chart Cooking calculation.

## 2026-11-30T162428-tradingbot-cooking-reaction-syntax-options

> # TradingBot Cooking Reaction syntax options (2026-11-30)
>
> - The user requested at least five examples of proposed syntax for calculating both bullish and bearish Reactions, so they can choose a style for the planned Cooking language.
> - Compare styles using the same Reaction behavior. The user's selection criteria are complete expressive coverage, high precision, simplicity, and readability.
> - The work is syntax ideation. The user has not selected a syntax or approved implementation.

## 2026-11-30T162543-independent-indicator-language-reaction-syntax

> # Independent TradingBot indicator and Engine language ideation (2026-11-30)
>
> - User clarified that designing and writing the new programming language and syntax is an independent project, separate from Cooking. This supersedes earlier notes grouping language development under Cooking. The longer-term aim, if feasible, is rewriting the entire indicator and Engine Source in the new language.
> - Current ideation request: provide at least five distinct candidate syntaxes for calculating both bullish and bearish Reactions, so the user can choose a syntax. Judge candidates by complete rule coverage, high accuracy, simplicity, and readability. No language syntax or implementation is approved yet.
> - Carry forward the language design priorities of fast execution, simple authoring, and easy analysis and review. Treat the Reaction rules as source-grounded comparison material and preserve the distinction between example syntax and a validated implementation.

## 2026-11-30T164005-independent-language-reaction-source-extraction

> # Independent language project: Reaction source extraction, phase 1 (2026-11-30)
>
> - User requested source-first extraction from live TradingBot, with deep repository-wide discovery and detailed examination of current code and algorithms. Existing engine/algorithms files can describe older behavior; corroborate against current production Source and report any conflicts.
> - Define domain primitives from first principles (OHLC, candle color, breakout, directional BoxTop and BoxBottom, Reset, leg and related reusable contracts). Separate them from specialized Reaction formulas and use of the primitives, including complete Bullish and Bearish coverage.
> - Phase 1 is explicitly authorized documentation work: create two English Markdown files under engine/algorithms/NEW, one for general Reaction definitions/rules/algorithms and one for specialized Reaction rules/formulas, with current source excerpts and exact explanations. Language/runtime implementation remains a separate decision.

## 2026-11-30T165500-independent-language-blue-source-extraction

> # Independent TradingBot language project: Blue source extraction
>
> - The user explicitly reaffirmed that live Source under engine/ is always the primary criterion for these executable-behavior extractions. Use older references and Vault as comparison evidence and state concrete differences.
> - Continue the same two-document pattern used for Reaction. Extract all general and specialized Blue rules in separate English Markdown files under engine/algorithms/NEW, covering both directions with exact current Source and explanations.

## 2026-11-30T170407-independent-language-a-source-extraction

> # Independent TradingBot language project: A source extraction
>
> - When extracting source into new algorithm documents, correct algorithm prose and formulas whenever they disagree with the live engine Source. Write the source-aligned correction and its evidence in the new files. Leave executable Source, earlier references, and other existing files untouched.
> - Continue the two-document English Markdown pattern for A under engine/algorithms/NEW. Cover general primitives and specialized rules for both Bullish and Bearish A comprehensively, with exact current Source and clear rule explanations.

## 2026-11-30T171511-independent-language-s-source-extraction

> # Independent TradingBot language project: S source extraction
>
> - Continue the current Engine source-first English Markdown extraction. Document complete general and specialized S rules for both directions, explicitly including S Blue, S Red and their related formation and lifecycle contracts.
> - Apply source-aligned explanations and corrections only in the new S documents, following the format established for Reaction, Blue and A.

## 2026-12-03T091503-tradingbot-cooking-design-resumed

> # TradingBot Cooking design resumed
>
> - The user returned to Cooking design and narrowed the present work to understanding and collecting Cooking requirements, with implementation after the design is given. Pause work on the separate new syntax and programming language.
> - The current request is to confirm the intended Cooking workflow for authoring and testing strategies. Do not treat earlier proposed fill handling or TP sweep ranges as confirmed user decisions.

## 2026-12-03T093850-tradingbot-cooking-condition-scope

> # TradingBot Cooking condition scope
>
> - On 2026-12-03 the user authorized implementing the Cooking condition builder and emphasized precise, broad condition coverage based on earlier requirements.
> - Cooking uses the open RAW chart, bounded range, chosen direction and timeframe, and ordered stages with AND/OR and behavior-specific Engine fields. Independent indicator/Engine language work remains paused.
> - The implemented condition preview evaluates finalized historical behavior matches. Simulated entries/exits, R:R evaluation, and performance reporting are later Cooking work.

## 2026-12-03T101647-tradingbot-cooking-text-strategy

> # TradingBot Cooking text strategy
>
> - The user replaced the graphical Cooking condition builder with text syntax. Stage-1 defines from/to, tf and direction. Stage-2 defines ordered behavior conditions. Stage-3 defines ep/sl/tp.
> - AND means sequential behavior confirmation in Cooking. Use dotted color and behavior selectors, e.g. red.s.close, blue.e1.high, and red.e2. Comments explain the code; a.low and red.s.low refer to distinct source candles.
> - The user explicitly chose 1R increments for tp: *, starting at 1R. A date wildcard uses the active RAW file boundary.
