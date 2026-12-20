---
title: Historical TradingBot preference register
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Project-specific user preference sections retained in the local instruction registry
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:14:09+03:30
---

# Historical TradingBot preference register

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## TradingBot Chart workstation interactions and Calculation Report

> - Clicking “Live calculation” text must not toggle Live; only the direct switch should. Range labels copy their existing date/time instead of opening a calendar. [Task 1]
> - Drawing tools retain the crosshair and time/price labels; Measure uses chart price precision, one decimal for pips/percent, and copies time or price ranges on the requested clicks. [Task 1]
> - Make indicator Appearance comprehensive and configurable, group Chart settings, default Appearance groups open, and enable Active liquidity by default with other liquidity options off. [Task 1]
> - On load/reload put the latest candle about three-quarters across the chart, leaving the remaining right side blank. Calculation Report shows realtime calculation logs/timing; remove Record collection and Live review report. [Task 1]

## TradingBot GitHub CI/CD candidate and release gate

> - The user requested CI/CD and necessary tests so every release is automatically tested -> verify the ordinary publication path is blocked on required checks before calling the gate complete. [Task 1]
> - For a GitHub workflow request, «فرایند گیت هاب رو اجرا کن» means important tests selected for the change and material regression risk; «فرایند گیت هاب + همه تست های کامل رو اجرا کن» or an explicit full-suite request means run the complete suite. Preserve existing required repository CI checks. Source: `extensions/ad_hoc/notes/20261216T000931-tradingbot-github-test-scope.md`. [Task 1] [ad-hoc note]

## TradingBot live last-price marker and alert candle-touch lines

> - The live last-close dotted line, formatted axis label and color should update together with each live candle. «عملکرد alert نباید تغییری کند. فقط نحوه نمایش خط روی چارت تغییر کند» -> preserve trigger matching and notifications. [Task 1]
> - Extend an alert left to the most recent candle whose full low–high range intersects its price, then another 2,000 displayed-timeframe candles. The unambiguous requirement resolves the user's inconsistent arithmetic example: a touch 12,000 candles back gives 14,000 total. Recompute for changed data or alert price. [Task 1]

## TradingBot Chart relative RAW-update age spacing

> - The user specified `2d  21h  33m  ago`: retain two spaces between every component and before `ago`, including `<1m`. [Task 1]

## TradingBot Chart alert visibility, position controls and FARAZ clock

> - Hide/Show drawings must also hide/restore alert lines and labels; screenshots must omit alerts. On the right price scale prioritize live candle price, show small blue alert dots, reveal the price on hover and collapse after two seconds. [Task 1]
> - Provide +5/-5 R:R and +200/-200 liquidity controls; hide indicator positions by default and put R:R above the Buy profit box and below the Sell profit box. [Task 1]

## TradingBot Live continuation, worker recovery and exact parity

> - When a full recalculation is unavoidable, the user requested calculating only from the latest trend change while retaining the existing fast path otherwise; «حتما حواست به اولین واکنش بعد از تغییر روند باشه» -> preserve the first Reaction after reversal, exact full-calculation output and existing Live/indicator speed. [Task 1]

## TradingBot complete GitHub release and unchanged candidate

> - For an ordinary GitHub workflow request, select important tests based on changes and material risk; run the complete suite when explicitly requested. Preserve required repository CI checks. Source: `extensions/ad_hoc/notes/20261216T000931-tradingbot-github-test-scope.md`. [ad-hoc note]
> - The user corrected «قرار بود فرایند گیت هاب رو اجرا کنی. تغییری در سورس کد ها نده» -> execute the release on the existing candidate; do not edit source or tests to investigate or fix checks when source changes are prohibited. [Task 1]
> - For «کل پروژه رو بررسی کن و فرایند گیت هاب رو به طور کامل اجرا کن», review existing changes and project policy, verify, then complete the authorized main/production and versioned GitHub release; a dry run alone is not publication. [Task 2]
>
> - The user said speed was satisfactory and asked to document all work and algorithm changes before completing GitHub; «ادامه مراحل رو انجام بده و تکمیل کن» included actual publication and verification. Preserve the existing candidate; satisfaction with speed is not a request for speculative refactoring. [Task 4]

## TradingBot repository-wide documentation and AI instructions audit

> - For «کل پروژه رو به طور بسیار کامل و دقیق بررسی کن» and all documentation and AI instructions “کاملا اپدیت”, inventory the entire project and its instructions, verify claims against live source and redesign obsolete assistant instructions; a narrow single-file patch does not satisfy this scope. [Task 1]

## TradingBot Project Cache UI and immediate Live range activation

> - Project Cache needs separate From and To between Analysis and Saved, organized timeframe, range, save time and size, a distinct loaded-cache highlight, and no visible “Tehran” label. [Task 1]
> - After reducing Bullish/Bearish badges, the user added «اندازه فونت داخل تگ رو هم کوچک و متناسب کن» -> adjust text size with badge dimensions. [Task 1]
> - The user corrected «به محض فعال کردن indicator calculation live باید دستگیره class="range-handle to" به اخرین کندل ساخته شده منتقل شود» -> update the visible endpoint at activation, before the asynchronous response. [Task 2]

## TradingBot indicator optimization and Xeon validation

> - The user conditioned the GitHub process on sound indicator outputs and sensible hardware usage and reported ~7 minutes for 80,986 candles on Xeon despite good laptop results -> validate the requested machine separately, and respect the condition in that task. [Task 1][Task 2]

## TradingBot PL-2 to PL-3 continuation and mirrored PH reversal

> - The user rejected the intermediate `E12 Red (F)` result: «محاسباتی که انجام شده غلطه» and specified `اول a بعد s بعد e بعد stopall بعد pl,ph بعد طبق قوانین تغییر روند` -> verify final ownership through the ordered Engine stages. [Task 1]
> - The earlier request separated PL-3 confirmation and its later strict stop for trend change; the newer first eligible canonical Order stop rule supersedes the earlier last-eligible-Order continuation criterion. Verify the PH mirror and current source. [Task 1][Task 2]
> - The user said PL-1/PH-1 “are correct” and asked “Do not touch PL-1 and PH-1” while changing PL-2/3 and PH-2/3 -> preserve and compare first-stage outputs. Verify named candles for absence/presence of all public behavior in native and Bridge output. [Task 2]

## TradingBot screenshot information-label background opacity

> - The user clarified «منظورم شفافیت بک گراند سفید رنگ لیبل ها هست» and then changed 50% to 30% -> apply opacity to the specified background layer, keep text opaque, and honor the latest value. [Task 1]

## TradingBot price-alert line window and hover

> - User requested «از سمت راست ... تا نهایت ۱۰۰۰ کندل اخر», black and «۲۰ درصد پررنگ تر»; hover reveals the extension and fades on exit. The later touch-plus-2,000-candle requirement supersedes the fixed window; check the newer live last-price and alert candle-touch group. [Task 1]

## TradingBot order-backed S Blue to S Red interior extreme

> - «همه قوانین مثل قبل هست. فقط این مورد باید اضافه شود» -> only when existing rules qualify order-backed S Blue, choose an interior candle strictly beyond both A and Blue endpoint lows (bullish) or highs (bearish); remove Blue completely from output and calculations, preserve healthy cases and physical Order identity. [Task 1]
> - User clarified this is not a general later physical Order stop rule; resolve the substitution before E consumes S and check downstream effects in both directions. [Task 1]

## TradingBot candle double-click copy

> - «وقتی روی یک کندل (خود بدنه کندل + سایه کندل) دوبار کلیک میکنم» copy color and full Tehran opening time as `Red 2026-12-08 13:06:30` or `Green ...`, for body and both wicks. [Task 1]

## TradingBot Node 26 launcher recovery and provider transport

> - The user reported the actual launcher crash; diagnose, fix and verify the supported launch path rather than stopping at an explanation. [Task 1]

## TradingBot Full verification concurrent Live polling

> - Keep Full Verification's original historical target while newer real-time candles and Live calculations continue; do not lock polling behind a historical scan or move its retry target. [Task 1]

## TradingBot GitHub release v2.17.0 and repository graph refresh

> - «فرایند گیت هاب رو اجرا کن به طور کامل» authorized the complete TradingBot workflow, including release and independent remote verification. Routine coverage checks do not authorize publication. [Task 1]
> - The user explicitly said never consult Graphify because its structure is outdated; use current project source and applicable instructions directly. This is a standing preference. A separately requested refresh was performed; its relation in time to the standing preference is not established, so do not treat it as a general repeal. Source: extensions/ad_hoc/notes/2026-12-07-no-graphify.md. [Task 2] [ad-hoc note]
> - For an expressly requested graph refresh, locate the governed output and remove verified scratch/duplicates while retaining useful history. [Task 2]

## TradingBot Market Hour Realtime standby and Verify All

> - When a symbol's market is closed, pause Realtime and dependent work from close +5 minutes until open -5 minutes to reduce resource use; retain the enabled preference and show a gray slashed polling icon without a green ring. [Task 1]
> - Run full Verify All upon activation and when restoring an enabled chart, fetch missed candles, and schedule full scans at close +5m10s and open -5m10s. [Task 1]
> - The red and green Market Hour fills were «خیلی کمرنگ» and should be «یک مقدار پررنگ تر» and «واضح تر»; preserve semantic colors and readable text. [Task 2]

## TradingBot chart reliability diagnostics and Forex calendar

> - The user requested all errors and warnings in browser console and Error Log with precise causes and location, excluding informational events; audit and implement actual APIs/routes rather than propose a disconnected feature. [Task 1]
> - The user requested hidden candles and a centered launcher disconnect warning; the delivered design instead retained candles, drawings and viewport and showed a warning after 60 seconds. Surface this tradeoff explicitly: the two behaviors are not equivalent. Disconnect/recovery beeps were suppressed for outages of 30 seconds or less. [Task 1]
> - Forex calendar acceptance included symbol-filtered exact event/impact lists, persistent offline data, impact-colored dotted future markers and axis dots, Forex Factory links, a five-minute alarm, filters/countdown and 20 past plus 20 future popup events. The user rejected the `Sat 5 Dec, 01:30:00 GMT+3:30` Market hours hover tooltip. [Task 1]

## TradingBot GitHub v2.16.1 archive checksum and release verification

> - «فرایند گیت هاب رو کامل اجرا کن» explicitly authorized the complete TradingBot workflow: validation, main and production, annotated tag, GitHub Release and independent remote checks. A quoted phrase or memory request alone does not authorize publication. [Task 1][Task 2]

## TradingBot GitHub Release title, notes, and semantic versioning

> - Use display title `TradingBot v<MAJOR>.<MINOR>.<PATCH> YYYY-MM-DD HH:mm:ss` with the actual version and current release preparation time in Asia/Tehran; the Git tag stays `v<MAJOR>.<MINOR>.<PATCH>`. [Task 1] [ad-hoc note]
> - Write complete, concise release notes from verified changes since the previous release, covering recent work, fixes, edits and new features as applicable. Include the previous release version and its exact commit, plus a clickable Main source link to the exact main commit used for the current release; add relevant essential details, clear Markdown headings, grouped bullets and consistent spacing, omitting filler and empty sections. [Task 1] [ad-hoc note]
> - Select semantic version relative to the latest published release: PATCH for compatible fixes and refinements (usual TradingBot changes), MINOR for a backward-compatible feature, MAJOR for backward-incompatible changes; use the highest applicable bump for mixed changes. [Task 1] [ad-hoc note]

## TradingBot AutoTrade A behavior 30-second historical study and 3R scope failure

> - For this study the user initially required an explanation and approval before execution, then explicitly approved the proposed rules and supplied the RAW path; honor a stated gate but do not ask for approval again after it has been granted. [Task 1]
> - For possible automation the user requested «به صورت علمی یک گزارش جامع آماری» and stressed «دقت تحلیل و آمار باید بسیار بالا باشه»; retain reproducible raw lineage, sample sizes, exclusions, uncertainty and complete machine-readable trade records for later hour-by-hour analysis. [Task 1]
> - Report gold and oil and «روند نزولی و صعودی» separately, use strict stop/target crossings and «r:r ۱ تا ۱۰»; preserve initial run and actual current direction separately. [Task 1]
> - The user clarified «جایی که تغییر روند اتفاق میفته a های جدید باید به عنوان a های اون روند تغییر کرده در نظر گرفته بشه»; classify new A by its actual Engine reversal regime, not the initial direction of the file. [Task 1]
> - When asking «برای r:r 3 بهترین رفتار ... با درصد برد بیشتر», give the relevant behavior's denominator and unresolved cases and compare only validated, compatible results. [Task 2]

## TradingBot manual Apply shared RAW pause and Live catch-up

> - After saying calculation and Live performance were satisfactory, the user requested a fix «بدون اینکه هیچ تغییری داده بشه در سرعت محاسبات و پردازش ها»; preserve existing calculation and continuation algorithms and address the actual IO race. [Task 1]
> - During manual Apply stop new candle acquisition and RAW updates for that RAW across all tabs, then resume RAW and Live. The user allowed a better engineering implementation if it satisfies these invariants. [Task 1]
> - The user warned Graphify was outdated; the standing preference is never to consult it for project analysis. Use current source and applicable instructions. [Task 1] [ad-hoc note]

## TradingBot accepted Red S and mirrored E lifecycle ownership

> - When the user said «طبق قوانین و الگوریتم ها باید پیش رفت» and «بعد از استاپ sred ما e blue نخواهیم داشت», they identified accepted S Red → E Red as the acceptance condition: consult canonical rules and verify the specifically named downstream E family in both mirrored directions. [Task 1]

## TradingBot background live five-second polling and v2.14.3 release verification

> - For reported missed candles in another tab, the user asked about 5-second polling: verify browser background timer throttling, consecutive successful polls, committed candle data and live indicator publication, not just fake timers. [Task 1]
> - When explicitly requesting «همه موارد رو به صورت کامل بررسی ... همه تست های لازم» and `push, commit, version, release . production, main`, run affected suites and complete the maintained release workflow, then independently verify remote refs and exact-SHA checks. Preserve unrelated dirty work; authorization is specific to that task. [Task 2]

## TradingBot automatic position width and manual resize

> - Robot-drawn positions should extend at most 200 candles, while manually dragging left or right handles should be unlimited and retain the chosen endpoint. [Task 1]

## TradingBot Git-free ZIP updater, offline verification and release

> - For consumer installations, «روی سیستم های دیگر گیت نصب نیست», «فولدر .git نباید نیاز باشد», and «به هیچ عنوان نباید نیازی به لاگین»; `U` should update and restart automatically using the public GitHub release and README. [Task 1]
> - For dense charts, increase zoom-out only if pan stays smooth and drawings remain accurate; the experimental zoom and footer changes were not shipped. [Task 2]

## TradingBot Cooking historical strategy tester and text strategy

> - The user authorized implementing the Cooking condition builder with precise, broad coverage, then replaced the graphical builder with text syntax. Earlier design-only restrictions are historical; check current scope for subsequent work. [Task 1] [ad-hoc note]
> - Pause the separate indicator/Engine programming language and new syntax project while working on Cooking. [Task 1] [ad-hoc note]
> - Replace the left-sidebar Algorithm icon with Cooking, inspired by an outline of a covered serving dish with rising steam, and remove the Algorithm page/workspace from Chart and stop Chart loading it. This does not authorize deleting shared Engine, technical References or trading rules. [Task 2] [ad-hoc note]

## TradingBot offline launcher startup and Chart runtime recovery

> - The user requested «راه افتادن لانچر اصلا نباید وابسته به اینترنت و چک کردن ورژن گیت هاب باشه» and offline it should «باز کارکند» -> local Chart readiness must not wait on a connectivity probe or GitHub version lookup; retry the optional update check after reconnection. [Task 1]
> - For a reported nonworking edit-name UI, inspect the actual launcher-owned running server and live API contract as well as frontend code and tests. [Task 2]

## TradingBot revised Notion Buy/Sell position rules and Engine Chart synchronization

> - Before changing rules the user said «قبل از انجام تغییرات هرجایی که سوال و ابهامی بود حتما کامل بپرس» -> ask concrete questions before edits for genuinely unresolved semantics; never silently present an interpretation as confirmed. [Task 1]
> - The user asked «صفحه مربوطه رو کامل و دقیق بخون» and supplied the exact Notion URL -> read the current complete page and embedded schematics and mirrored cases, not cached snippets; illustrations are supporting context, not independent authority. [Task 1]

## TradingBot production release metadata and pull request verification

> - For every production publication, refresh generated root `readme.md` on production while preserving maintained `README.md` on main; never ship the PATH004 README case collision. [Task 1] [ad-hoc note]

## TradingBot independent indicator language and source extraction

> - The new programming language and syntax are an independent project, separate from Cooking; the longer-term aim, if feasible, is rewriting the entire indicator and Engine Source. User has not chosen syntax or runtime or approved implementation. [Task 1] [ad-hoc note]
> - Provide at least five distinct syntax candidates for both bullish and bearish Reactions using the same source-grounded behavior. Compare complete expressive coverage, high precision, simplicity and readability; also prioritize fast calculations, easy authoring and simple analysis/review. [Task 1] [ad-hoc note]
> - For extraction, live `engine/` Source is the primary criterion for current executable behavior; use older references and Vault for comparison, identify concrete conflicts, and correct conflicting algorithm prose/formulas in the new files only. Leave existing Source and references untouched. [Task 1] [ad-hoc note]

## TradingBot schematics as illustrative teaching

> - Drawings and schematics are approximate examples, not expected to match every rule, price, event or detail. Never use a schematic alone to infer, implement or verify a rule; prioritize user explanations, then current Source and applicable written rules, with illustrations as supporting context. Ask before changes if important details remain unclear or sources disagree. [Task 1] [ad-hoc note]

## TradingBot parallel indicator caches and launcher server

> - Parallel full/partial bullish and bearish calculations must retain independent, stable, selectable cached IDs; Live data must “override” the same chosen ID. Loading a cache restores its chart with current drawings and realtime state. [Task 1]
> - Show all caches with individual load, multi-select/bulk delete, and an “orderly, organized and precise” popup; preserve chart-only state when deleting a calculation. [Task 1]

## TradingBot Phase 01 Engine knowledge publication and RAW baseline

> - The mandate requires “Allowed Calculation Differences = 0”: preserve executable current-source Decimal precision, strict/inclusive comparisons, chronology, identities, ordering and observable behavior, even when apparently buggy; document discrepancies rather than fix logic without separate authorization. Historical and AI-generated claims require current-source revalidation. [Task 1]
> - The user requires self-contained English technical specifications, source-to-rule traceability and both directions, with Persian user-facing reports and truthful gate states. Static publication does not prove runtime equivalence or independent reconstruction. [Task 1]
> - Make ordinary engineering decisions from evidence; clarify material ambiguity affecting trading behavior, data safety or scope. Process each actual RAW file independently in both directions, preserve originals and full outputs, freeze source/context before candidate edits, and save resume-ready checkpoints. No incomplete run counts as PASS. [Task 1][Task 2]

## TradingBot liquidity F behavior and indicator drawings

> - Price need not exceed the F candle's entire favorable extreme: a partial favorable move suffices, but a strict sweep below bullish F Low or above bearish F High invalidates it. [Task 1]
> - The user requested «خط هایی که اعتبار خودشونو از دست دادند باید قابلیت hide show در تنظیمات اندیکاتور داشته باشند» -> provide a separate visibility toggle for consumed/inactive lines. [Task 1]
> - Ordinary F liquidity is drawn only after a later S/E confirms favorably beyond the F candle; an exactly similar repeated F in an uninterrupted run draws on its own confirmation without a following S/E. A strict sweep of the latest group member invalidates earlier unbroken similar lines too. [Task 1]
> - Requested visual: 1 px #b8b8b8, extend to an intersecting candle or at most 1,500 candles; distinguish active, invalidated/consumed, and uninterrupted exactly similar groups. [Task 1]

## TradingBot SonarCloud diagnostics and v2.9.1 release

> - The user said «ادامه بده و ایراد گیت هاب رو هم برطرف کن» -> continue and resolve the actual failed GitHub check, not just describe it. [Task 1]

## TradingBot mirrored Buy/Sell positions and Basic T/F markings

> - The user said «همه موارد و قواعد رو پیاده سازی کن و قوانین در جهت روند خلاف رو هم به درستی mirror کن» -> implement the full confirmed rule set and validate the directional mirror. [Task 1]
> - The user specified position Type labels below the Buy stop region and above the Sell stop region. [Task 1]
> - The user taught the group-one rule for later and said examples and timestamps are illustrative, not exhaustive or production-specific. The note deferred source changes; the later rollout implemented other Basic T/F markings, but does not establish this particular verdict rule's implementation. [Task 2][Task 3] [ad-hoc note]

## TradingBot Calculation Report export and verdict chips

> - The user corrected export: «با زدنش یه popup باز بشه که نوع خروجی رو مشخص کنه. مثلا html, csv, ... و بعد یه تیک باشه برای bridge» -> present format selection and a separate Bridge inclusion checkbox. JSON must be «مرتب و تمیز و با رعایت indent». [Task 1]
> - Preserve existing report layout and Bridge Output design and spacing. Copied events include their own direction, S/E color family and verdict. [Task 1]
> - The user corrected «لیبل ها و پرانتز t,f باید داخل باکس رنگی رفتار ها نوشته بشه» -> nest both behavior and verdict in the same colored chip and verify actual geometry. [Task 2]

## TradingBot GitHub v2.8.7 release and launcher audit

> - The user directly requested «فرایند گیت هاب رو بر اساس قوانینی که قبلا تعریف کردم اجرا کن» and specifically asked to examine and apply new `launch.bat` changes -> inspect named changes as part of the authorized candidate and preserve pre-existing work. [Task 1]

## TradingBot V4 Engine zero-drift refactor and compact evidence delivery

> - For this high-stakes V4 task, the user required the actual workspace and data, a frozen dirty baseline, Engine-only changes, exact behavior and provenance, durable evidence and honest `INCOMPLETE` for open gates; do not publish or alter Git refs. The optional 1M synthetic run has an aggregate 1,800-second cap and must not block required gates. Safe independent prototypes were authorized without repeated per-patch approval, but unproven patches must not be promoted. [Task 1]
> - The user asked «یه گزارش کامل و دقیق و جامع از همه کار هایی که انجام دادی + درک خودت از پروژه به من بده» and «همه فایل های شامل اطلاعات مهم رو در یک فایل zip بریز و تحویل بده. حجم فایل نباید بیشتر از ۳۰ مگ بشه. فقط موارد مهم» -> provide a complete Persian account and one curated ZIP with a measured size under the hard cap. [Task 2]

## TradingBot indicator drawing drag and sparse appearance

> - When the user reported drawings disappearing after unlock and move, verify the actual unlock -> drag -> redraw -> reload path, retained sibling drawings, persisted position and console. [Task 1]

## TradingBot Live Engine continuation speed and exact equivalence

> - The user requested real-time calculations “much, much faster” while they “must not break at all” and “continue from before” -> retain incremental continuation and measured exact parity. [Task 1]

## TradingBot FARAZ expired session and reauthentication repair

> - The user asked «خودت تست کن و مشکلات رو برطرف کن» and authorized site login -> diagnose, repair and validate hands-on; if a CAPTCHA requires user action, let the user complete it in the browser and resume verification. [Task 1]

## TradingBot FARAZ historical timeframe export

> - The user said 30-second extraction worked and asked how 15-minute, 1m, 5m and 10m differ -> compare real working and failing upstream HAR requests and timestamps, not just UI labels or HTTP status. [Task 1]

## TradingBot Git policy, Windows launchers, and v2.8.5 release

> - For an explicit end-to-end release the user asked to check the whole project, `git.bat`, `launcher.bat`, rules for new files, tests, commit/push both branches and publish a new version -> audit candidate inventory and maintained workflow, test and independently verify publication. [Task 1]
> - Direct instruction «فرایند git رو انجام بده» for TradingBot authorizes that complete release workflow in the current task; a quotation, request to save it, or routine Git coverage check does not activate it. Recheck live repository, policies and dirty work; verify commits, remote branch heads, tag and GitHub Release. Source: `extensions/ad_hoc/notes/20261124T171535-tradingbot-git-release-trigger.md`. [ad-hoc note]

## TradingBot v2.8.4 Engine recovery and StopAll primary validation

> - For damaged Engine files the user asked for recovery from the named GitHub release, application of taught rules, mirrored bearish behavior and a commit -> verify release provenance, preserve unrelated edits and distinguish local commit from publication. [Task 1]
> - Schematics are incomplete teaching aids, not exact specifications; ask about material ambiguity rather than infer rules from layout. When asked if all T/F behavior is exactly as taught, disclose concrete counterexamples instead of unconditional confirmation. [Task 1]

## TradingBot zero-difference refactor and full RAW recovery

> - The user required exact stable outputs and Decimal representation, immutable full RAW, no shortened history or artificial timeouts, measured benchmarks, and no PASS for incomplete runs. «ادامه بده و سریعتر مراحل رو تموم کن» -> give concise progress, prioritize remaining evidence and avoid repeating completed checks. [Task 1]

## TradingBot Live Indicator performance, protected Engine scope, and v2.8.4 release

> - The user explicitly prohibited entering, inspecting or changing `engine/` for the audit, and required preservation of existing work and data -> apply protected-path boundaries to searches, tests and helper agents; a subsequent general release request did not clearly lift that exclusion. [Task 1]
> - For the explicitly requested release, the user asked to complete everything, cover new files in Git rules, review `git.bat` and launcher, run full-program tests and publish both branches -> inspect candidate coverage and tooling, test before publication and independently verify afterward; the direct release trigger is separately documented in the Git policy block. [Task 3]

## TradingBot remove T/F assessment and position extension

> - The user asked to remove “همه موارد مرتبط با t / f … پوزیشن گرفتن روی buy” and return to before the extension; clarified that manual Long/Short and Manual Review True/False also had to go -> examine calculation, UI, storage, reports and exports, not just automatic annotations. [Task 1]

## TradingBot Engine performance refactor and exact equivalence

> - The user required faster calculations “without changing any calculation outputs” and separate bullish/bearish speed reports -> compare exact remaining stable output against a post-removal baseline and state measured coverage, not an absolute proof. [Task 1]

## TradingBot sequential Alert rule builder and browser-tab notifications

> - “حتما نباید دوتا زیرشرط وجود داشته باشه. میشه به تعداد دلخواه تنظیم کرد” -> support arbitrary ordered steps and OR alternatives within each step. “نیازی به ارسال در تلگرام نیست فعلا” and “وقتی که تب TradingBot باز هست باید الارم داده بشه” -> monitor across workspaces in the open app tab, without Telegram or closed-app service. [Task 1]
> - Match the existing application UI/UX shell and interaction patterns. [Task 1]

## TradingBot Codex account handoff archive and autonomous recovery prompt

> - The user requested saving “all memory … permanently”, rules and conversations before account change, and a complete prompt an AI can execute itself -> create an accessible integrity-checked archive and operational inspection, restoration, verification and reporting instructions; identify authentication steps needing the user. [Task 1]

## TradingBot comprehensive refactor prompt with engine excluded

> - For this project-wide prompt the user asked for a “پرامپت بسیار کامل و دقیق” and specified “به هیچ عنوان نباید فایل های engine مورد بررسی قرار بگیره” and “فایل های تست ها باقی بمانند” -> put scope and test preservation explicitly in similar requests. [Task 1]
> - Include cleanup of unnecessary files, logs, caches and tmp and proper folder organization; distinguish disposable files from valuable or user-owned data. [Task 1]

## TradingBot git.bat release coverage for project changes

> - “for every change and new file, those items must also be added to the GitHub rules ... when running git.bat those added files must be considered” -> review changed/new/renamed/deleted paths against main and production, extend policy/tests when ownership changes, and verify release coverage without treating this as authorization to publish. [Task 1]

## TradingBot Chart real-time RAW verification and Verify All gap repairs

> - “نوتیف ... فقط وقتی ... به صورت دستی کل فایل رو verify میکنم. نه به ازای هر کندل جدید” -> automatic polling updates progress/status silently; only manual whole-file Verify All gets a completion toast. [Task 1]
> - “وقتی دکمه verify all زده میشه باید همزمان gap detector هم انجام بشه ... فایل های raw ... اصلاح کنه” -> verify and repair gaps in the same selected RAW using confirmed FARAZ candles only. [Task 1]
> - “در حالت پیشفرض باید داعم verify کندل ها چک بشه و گزینه realtime chart هم فعال باشه” -> start realtime polling and verification when a RAW chart opens. [Task 1]
> - Poll at local interval boundaries plus two seconds and query the native RAW timeframe even when the displayed timeframe differs; test 30s display with 5S RAW. Show actual progress and report checked, corrected and restored counts separately for manual verification. [Task 1]

## TradingBot Chart zoom-out performance and drawing coordinates

> - “دقیقا همین ساختار فعلی باید حفظ بشه ولی با zoom out بیشتر”, ideally “بیشتر از دوبرابر” without lag or displacement -> preserve existing appearance and interactions; choose a smaller empirically safe increase if needed. Test actual panning and zooming with many manual and indicator objects. [Task 1]

## TradingBot E1 Red and PH/PL fast-scalp research

> - For strategy research, use “مواردی که هستو رفتار هایی که وجود داره”, especially “E1 های red” and “PH ها” -> ground entries in actual Engine events and confirmation, not a label alone. [Task 1]
> - The stated goals were “winrate بالا” or “r:r های بالای ۵” -> measure each separately, including trade counts, costs and net versus gross R. [Task 1]

## TradingBot bullish StopAll chart schematics, manual position tools, and Engine annotations

> - For taught rules the user requested “کامل و دقیق ولی مفید و مختصر و مرحله به مرحله و منظم و به زبان ساده و روان ... از اول” -> explain sequentially, reconciled against latest accepted reference; the explanation itself was not fresh RAW verification. [Task 5]
> - when teaching a new bullish rule set, the user asked to first understand every rule, save it in memory, reflect it back in clear ordered terms, and implement only after explicit approval -> keep teaching, confirmation, and implementation separate. [Task 1] [ad-hoc note]
> - when a diagram/schematic is supplied, treat it as a general picture only -> do not infer exhaustive cases, geometry, price relationships, timing, exceptions, or numeric values that were not explicitly taught. [Task 1] [ad-hoc note]
> - the user said to ask all actual questions together, while keeping them precise and simple -> consolidate only genuinely unresolved semantics; do not drip-feed known questions or revive excluded execution questions. [Task 1] [ad-hoc note]
> - the user emphatically clarified that this feature is "only a position schematic drawn on the chart" -> never open real or simulated positions, submit stops, add PnL/quantity/ledger/concurrency logic, or describe the scope as trade execution. [Task 1] [ad-hoc note]
> - for the historical toolbar implementation, the user specified "ONLY standalone manual Long Position and Short Position tools" immediately right of Measure, independent of the indicator; the later removal supersedes this feature authorization. [Task 2] [ad-hoc note]
> - later, the user explicitly authorized implementing all confirmed teaching in indicator calculations and running necessary tests -> this supersedes learning-only status for the bullish chart-schematic/T-F feature only; never treat it as approval for trading execution. [Task 3] [ad-hoc note]
> - when discussing unresolved semantics, the user asked for questions "together" and in concrete, simple form -> retain only genuinely pending rules and do not re-ask resolved StopAll-1/PL-2 questions. [Task 1][Task 2] [ad-hoc note]

## TradingBot Engine zero-difference audit baseline gate

> - The master prompt required a valid BEFORE baseline before editing production Source and truthful reporting of missing checks; its requested final engineering summary was Persian and developer artifacts English. [Task 1]

## TradingBot bearish and bullish primary structures, Chart serialization, and verification

> - The user approved the complete bullish primary mirror and explicitly said continue; preserve native conceptual A/B, strict boundaries, Decimal, event chronology, independent cycles, Order identity/causes, Reset geometry, and local reset counts rather than approximating a visual-only mirror. [Task 1] [ad-hoc note]
> - The user explicitly cancelled Auto/Manual for now -> preserve automatic calculations; do not implement the pending manual-continuation design without a new request. [Task 1] [ad-hoc note]
> - Explicit appearance controls remain supported; use the latest requested trend-icon geometry, not intermediate values. [Task 1] [ad-hoc note]
