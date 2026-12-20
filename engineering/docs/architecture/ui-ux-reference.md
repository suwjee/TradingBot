---
title: TradingBot UI/UX Reference
document_role: reference
lifecycle: maintained
owner: ui-ux
scope:
  - chart
  - workspace
  - trading-result-presentation
  - drawings
  - manual-review
  - faraz-ui
  - responsive-accessibility
last_modified_at: 2026-12-20T15:35:49+03:30
---

# TradingBot UI/UX Reference

## 1. Purpose

This document is the maintained reference for the **Current TradingBot user interface and user experience**. It describes implemented user-facing workflows, workspace behavior, Chart interaction, result presentation, drawings, Manual Review, FARAZ-facing interaction, UI state, persistence expectations, responsive behavior, accessibility mechanisms, and frontend/backend ownership boundaries.

It documents behavior and responsibility rather than today's frontend file layout. Internal components may be reorganized without requiring this document to change when the user-visible contract remains the same.

This document does **not** define trading semantics. Intended trading semantics belong to the canonical trading-knowledge system and accepted Algorithm References under root AGENTS. Current Engine Source establishes executable behavior; a disagreement between those authorities must be reported rather than reconciled in the UI.

## 2. Authority and related owners

This reference is subordinate to the root [`AGENTS.md`](../../../AGENTS.md) and [Documentation Governance](../documentation-governance.md).

Use the following owner boundaries:

- [Technical Architecture](technical-architecture.md) owns subsystem/process/transport architecture.
- [Local State](../operations/local-state.md) owns persistence placement and operational storage rules.
- [AI Engineering Workflow](../ai/engineering-workflow.md) owns repository engineering procedure.
- Canonical trading knowledge and accepted Algorithm References define intended trading semantics; current Engine Source defines executable behavior.
- This document owns maintained **user-visible UI/UX behavior**.

Current implementation claims in this document are reconstructed from the live Chart/frontend Source, its UI-facing server contracts, and current UI contract tests. Historical screenshots, audits, and reports are evidence only.

## 3. UI/UX principles

The maintained UI follows these durable principles:

1. **Chart-first workstation.** Market data, chart interaction, drawings, calculation controls, and finalized result overlays share one workstation shell.
2. **Presentation is not trading authority.** Chart displays finalized Engine results; it does not independently repair or recreate trading decisions.
3. **Workspace ownership is explicit.** Chart, FARAZ, Cooking, and Advanced Alert modes reveal the controls relevant to the active workspace.
4. **User intent is visible.** Long operations expose progress or status; destructive operations require explicit user action; failures remain observable.
5. **Presentation state is separate from calculation truth.** Colors, visibility, offsets, filters and panels may change without rewriting Engine state.
6. **Responsive behavior preserves access.** Narrow layouts reflow, scroll, or overlay controls instead of defining a separate mobile product.
7. **Performance optimizations remain presentation-only.** Display density/LOD must not alter RAW authority or Engine calculation semantics.
8. **Historical UI evidence cannot override the live application.**

## 4. Application and workspace model

### 4.1 Shared workstation shell

The main application uses a shared shell containing:

- a workspace header area;
- workspace navigation;
- the active content surface;
- Chart contextual panels/dialogs;
- a status area for runtime and workflow state.

Workspace switching also changes which header/footer groups are visible. Controls belonging to an inactive workspace are hidden from interaction and accessibility traversal rather than merely covered visually.

### 4.2 Chart workspace

Chart is the primary market workspace. It contains the candle surface, drawing layer, symbol/timeframe controls, chart actions, indicator controls, Object Tree, status information, and user-created/result overlays.

### 4.3 FARAZ workspace

FARAZ is a dedicated acquisition workspace inside the workstation shell. It owns sign-in/session-facing UI, extraction configuration, acquisition progress, local RAW inventory presentation, coverage decisions, and related success/error feedback.

### 4.4 Cooking workspace

Cooking opens from the cloche icon. The text editor uses the currently open RAW resource and retains its draft in the browser. The `Stage-1` block sets a Tehran date range, the analysis timeframe, and the trend. The end includes the last RAW candle opening within the bound. The analysis timeframe must be a multiple of the RAW interval. The wildcard uses the active file bounds for dates, all eligible chart timeframes for `tf`, and both directions for `direction`.

The `Stage-2` block accepts selectors such as `a AND red.s OR blue.e1`. AND and THEN advance in strict confirmation order. OR offers alternatives, and parentheses change the grouping. Conditions in brackets filter one behavior, and AS names a matched occurrence. The optional `Stage-3` block sets `ep`, `sl`, and `tp` using price fields from the matched sequence or literal prices. The syntax reference lists the supported fields and the wildcard rules. Results include the finalized historical match count, confirmation evidence, and trade outcome counts. A wildcard target sweeps whole R multiples from 1R and groups consecutive rows with the same counts, including the remaining range.

### 4.5 Manual Review

Manual Review is a separate report document opened from a persisted calculation identity. It presents finalized calculation information for human review without changing Engine truth.

### 4.6 Full-screen Chart

Full-screen Chart suppresses normal workstation chrome so the chart surface can occupy the available viewport. Leaving full screen restores the normal workspace contract.

### 4.7 Advanced Alert workspace

Advanced Alert at `/advanced-alert` provides a compact rule-management dashboard with All, Enabled, Triggered and Disabled filters, matching totals and search. Enabled and Disabled count the monitoring switch, and Triggered counts rules with recorded matches in their most recent active interval, including disabled rules that triggered during that interval. Creating, saving or re-enabling a rule starts a new interval and returns its enabled status until another match. Prior trigger counts, last trigger and Rule log remain visible. Each row displays the name, status, last trigger, trigger count, monitoring switch and Rule log, Edit rule, Duplicate rule and Delete rule actions. Target metadata appears in the editor and trigger details. The sequence summary shows one configured step per line, followed by its notification channels. It omits unrestricted fields and leaves Verify implicit. At wider viewports the actions sit at the right edge. The browser context menu is available in this workspace.

New rule and Edit rule open a near-full-height modal with space above and below. General, Rules and Notifications share a fixed content area with an independently scrollable body and fixed header and footer. General requires a name, Chart, analysis timeframe and Project Cache. The Chart picker shows broker-symbol and Chart ID, ordered by latest RAW update. The Cache picker shows the selected chart's caches at the selected analysis timeframe, ordered by latest calculation, with cache name, direction and calculation range. Collapsed selectors show the selected IDs. General also contains the monitoring switch. Rules contains the ordered behavioral steps. Duplicate rule copies the complete definition to a new identity and a unique ` - copy` name, with independent monitoring progress and trigger history. The delete button turns into a green check. Selecting the check confirms deletion, and Escape or a click elsewhere cancels it.

Notifications presents Desktop and Alarm as independent checkbox cards. Telegram, Email, SMS and Voice appear as unavailable cards. Alarm settings provide a tone preview and a choice between timed playback of 1–300 seconds and unlimited playback. The Message field accepts a custom message that accompanies the trigger on Chart, in Rule log and in the desktop notification when enabled.

Each step selects one behavior and its applicable filters directly. The required AND/OR selector between adjacent steps is evaluated from top to bottom, with left association. AND requires a strictly later event. OR allows the accumulated expression or the following step to succeed. For example, `A AND S OR E` matches either the chronological A-to-S sequence or E alone, and `A OR S AND E` matches A or S followed by E. A completed rule rearms all its paths. An omitted Direction allows either trend and consecutive steps can belong to different trends.

The behavior menu groups A, S, E and Order Audit under Foundation, StopAll under Secondary, PH, PL and Change direction under PH-PL, and Active liquidity under `Etc...`. Direction and the required Verify or Stop action are available for each behavior except Change direction, which requires only the destination trend in Change to. Existing saved direction-change rules drop their former source-trend filter when normalized. S, E, StopAll, PH and PL provide the optional T/F filter against the published verdict. S and E provide an optional Red/Blue family. E, StopAll, PH and PL accept a nonnegative integer Number, with zero or blank matching any number. StopAll provides an optional N/A Active or Deactive filter using the same classification as the Chart's N/A label. Order Audit uses the calculation's owning trend. Active liquidity verifies when its active line first becomes eligible and stops at its subsequent collection. Optional fields display Any for their unrestricted value, including the blank Number input. Fields in each step occupy a single horizontal row with contained horizontal scrolling when the viewport is too narrow. Saved legacy alternatives continue to operate with their original matching scope and are shown as saved behaviors that can be replaced individually.

Enabled scoped rules keep the selected cache's Live calculation active in the local server, independently of the visible Chart workspace or the Chart's own realtime settings. Rules targeting the same cache share its monitor, and separate caches retain independent rule progress. The server follows the existing RAW polling and market-session timing and calculation continuation contracts. Creating or saving an enabled rule, duplicating an enabled rule, or switching a rule on begins a new active interval at the action's timestamp. The activation timestamp persists with the rule, and every matched step must have an exact published event time strictly after that boundary. Delayed cache observations may match events after the activation even when they predate the shared cache's most recent observation. A stale RAW tail cannot arm a rule earlier. Existing enabled definitions without an activation timestamp begin at the first new monitoring observation. Verify uses the published confirmation event. Stop uses the behavior's exact stop event, including the native Bridge stop projection for A/S/E and the finalized primary-point `stopEventTime`. Direction changes use the exact transition event, and liquidity uses its published activation and collection times. Historical RAW repairs and Engine source changes establish a new baseline. Earlier unscoped rules show Needs setup until a chart and cache are selected.

Rule completion persists the activation timestamp when available, trigger-time name, message, chart and cache identity, matched step numbers and their exact event and source timestamps. Rule log distinguishes the activation, trigger candle, event candle of every matched step, source candle and recording time in Tehran time through seconds. Equivalent observations share one log occurrence across tabs. Earlier browser-local histories remain available, and edits and dismissal preserve recorded history.

Each trigger also creates a Chart notification with the rule name, message, matched steps, symbol, chart identity, trigger candle and each matched step's exact event candle time. Desktop notifications also include the exact event candle time for every matched step. The notification stays visible until closed explicitly. Closing it saves the dismissal in browser storage and stops the associated alarm. Chart shows outstanding notifications after a reload. Browser tabs deliver new desktop notifications and alarms subject to the selected channels, workstation settings and browser permissions. Sound can begin after interaction when the browser restricts autoplay. Stop sound in Advanced Alert stops audible alarms while keeping the Chart notifications visible.

## 5. Primary user workflow

A normal Chart-centered workflow is:

1. Start the application and allow the workstation to load the current local RAW inventory.
2. Select a chart/data resource and a supported chart timeframe.
3. Inspect the chart by panning, zooming, moving to specific times, or jumping toward the beginning/end of available chart data.
4. Add or edit drawings when manual annotation is needed.
5. Open the indicator panel, enable calculation, select the required direction, choose an analysis timeframe, and define an inclusive calculation range.
6. Apply the calculation.
7. Observe calculation progress while the request is validated, executed, returned, and prepared for rendering.
8. Inspect finalized result overlays, status information, Object Tree entries, and calculation details.
9. Open Manual Review to inspect, filter and export events from a persisted calculation report.
10. Use FARAZ acquisition/update workflows when additional or repaired source data is required.

The application may restore valid workspace/chart preferences across refresh, but restored presentation state never substitutes for a new authoritative calculation when the calculation context is absent or changed.

## 6. Chart interaction model

### 6.1 Data selection

The symbol/data picker presents locally available RAW resources and their user-facing identity/range information. Selecting a resource loads its candles into Chart.

A chart identity is stable independently of the display filename. The `/chart` URL carries the selected `chartId` and `tf` so separate tabs can reopen the same chart with independent timeframe context. The symbol picker orders RAW files within each symbol by acquisition time. A bookmarked file appears first within its symbol group and stays bookmarked across RAW filename changes.

The symbol list displays the relative age of the last RAW update at the upper-right edge of each row, above its row actions. It uses two spaces between each time component and before `ago`. It refreshes while the picker is open. FROM and TO display Tehran timestamps with three spaces between the date and clock time.

Destructive RAW deletion requires confirmation and removes the selected local resource through the supported server boundary.

### 6.2 Timeframe selection

Chart timeframes are constrained by the selected source data. The UI does not allow a chart timeframe finer than the source timeframe.

Changing chart timeframe rebuilds the displayed chart context and invalidates any active indicator result whose calculation context no longer matches.

### 6.3 Pan, zoom, navigation, and time targeting

The user can pan and zoom the chart using the chart interaction model. Chart redraw and display-density work follow visible-range changes. A chart tab opens with the latest candle positioned at 75% of the plot width by default. A reload retains the tab's horizontal zoom for that chart and timeframe. Display settings can change the opening right-side space.

Additional navigation includes:

- jumping to a Tehran date/time and centering on the nearest available candle;
- centering the first or last available candle horizontally and vertically. Both buttons restore default candle spacing and derive the vertical zoom from the neighboring candles;
- using the crosshair/OHLC presentation to inspect candle values.

In cursor mode, double-click a candle body or wick to copy its color and opening time in Tehran as `Red 2026-12-08 13:06:30` or `Green 2026-12-09 22:09:00`. A doji copies as `Green`. Zoom in until individual candles are visible when the renderer groups bars.

The latest candle's close has a 1 px dotted line from the candle to the right edge of the plot and a price label on the right axis. The line and label follow the latest close and use the candle's bullish or bearish body color as it updates.

Chart clips drawing and indicator paint to the plot area, leaving the price and time axes unobstructed. The current visible viewport is a presentation concern. It is not automatically the indicator calculation range.

### 6.4 Screenshot and chart transfer

Chart captures the price and time axes, candles, visible drawings and indicator overlays, and a label with the chart identity, timeframe, and capture time in Tehran local time. If an indicator result is visible, a smaller line shows the exact first and last calculated candle times in Tehran local time, joined by a right arrow. A smaller green `bullish` or red `bearish` tag follows the range. The label reads the displayed result, including one restored from cache or updated by Live, so pending changes to the range inputs do not affect it. The capture action copies the PNG to the clipboard and saves it under `QG chart workstation` in the launcher user's Pictures folder registered with Windows, including redirected locations. Files are grouped by Tehran date. The filename includes the broker, symbol, and capture time to the second. Captures within the same second receive distinct filenames.

The Import/Export workflow moves a chart's validated RAW content, metadata, and drawings as one user-facing transfer unit. Importing creates or restores a local chart resource through the server-owned validation boundary.

### 6.5 Price alerts

The blue plus beside the price scale opens the editor with the hovered price. Hovering over the toolbar bell or pressing Down Arrow on it opens the saved-alert list. Clicking or activating the bell opens Price alert settings, as does the gear in the dropdown. The settings dialog also provides a New alert action that starts at the latest close of the current chart.

The compact dropdown and settings dialog share three collapsible groups with rule counts: Active, Disabled, and Triggered. Each entry shows its instrument as a colored ticker tag and uses labeled icons for its enabled notification channels. Triggered rules are ordered by last trigger time, newest first, and indicate when a recurring rule is still active. Selecting an entry opens its editor on the associated chart. Clicking an entry's trash button replaces it with a checkmark that confirms deletion. The bell reflects whether rules are active, disabled, or encountering an error. Error details appear inside the dropdown and settings dialog.

A rule triggers when candle closes cross its price in either direction, including for previously saved directional rules. Rules support one-time or repeated delivery, a custom message, and optional Tehran-time expiration through the shared picker. In-app and system notifications are selected by default. System delivery uses browser permission. Telegram and SMS appear as unavailable options. New rules default to five seconds of Chime at full volume. Five sounds support volume adjustment, preview, timed playback, or continuous playback until manually stopped.

Rules follow the stable chart ID and are saved in the browser. Each rule has a unique name. Active rules draw a 0.6 px dotted black line from the right edge of the plot to the most recent selected-timeframe candle whose low-to-high range includes the alert price. The first available candle is the fallback when no candle touches the price. The endpoint updates as candle data or the displayed alert price changes. Hovering over an alert’s controls extends its dotted line across the plot. The extension fades over 180 ms when the pointer leaves. Reduced motion removes it immediately. Touch can operate the controls and leaves the hover extension inactive. The right price scale shows one blue dot per visible alert. Hovering over a dot or its controls reveals the existing blue price label for two seconds. Alert markers stack vertically in price order with space reserved for the latest candle’s price label. Hide drawings also hides the alert lines, markers and controls, and Show drawings restores them. Chart capture excludes the alert layer. The controls open the editor, duplicate the rule above the saved level, or confirm deletion in two steps. Dragging any of the controls moves the line and updates its price label. Releasing the control saves the adjusted price. Duplicates append ` - copy` and a number when needed.

An in-app banner appears above the plot when a rule triggers. The banner ends with the configured playback time or stays visible for manual-stop alerts. Dismissing a banner stops the sound for that occurrence.

The open chart evaluates newly received RAW candle closes. Automatic monitoring uses the Real-Time Chart candle refresh and works without an indicator calculation. Opening an existing chart establishes a baseline at its latest candle. Merely touching the level or repairing older candles does not trigger a rule. A one-time rule disables itself after the first match.

### 6.6 Forex news

Hover or focus the news status control to open the glass preview and marker filters. Click the control or open `?panel=news` for the full calendar. News settings control how long lines and markers remain after the scheduled release. The default is 60 minutes. The popup uses the local calendar cache and shows upcoming and recent events with impact and time status. Time-confirmed events can appear on the Chart timeline and trigger the five-minute pre-event warning. Medium-impact news uses a light yellow-orange palette on chart markers and time-axis dots, the status icon, event details, filter swatches, and the calendar. Dark amber text keeps the impact badges and countdown readable on their light backgrounds.

## 7. Full Chart vs Selected Range UX

The UI distinguishes several different concepts:

| Concept | User-visible meaning |
| --- | --- |
| Visible range | The portion currently visible after pan/zoom. |
| Calculation range | The inclusive From/To candle range selected for indicator calculation. |
| Full-source calculation request | The selected calculation range covers the available chart source. |
| Selected-range calculation request | The selected calculation range covers only part of the available chart source. |
| Presentation range | The range of finalized result information exposed for the requested calculation context. |

### 7.1 Range selection

In Indicator settings, click a From/To caption or displayed date/time to copy the selected Tehran timestamp. The adjacent calendar button opens the date/time picker.

Indicator range endpoints are anchored to actual chart candles. Users can set them from the date/time controls or move the on-chart handles.

The handles:

- snap to inclusive chart-candle times;
- may define a single-candle range;
- cannot cross each other;
- can be moved by pointer;
- can be adjusted from the keyboard with Left/Right Arrow while focused.

Dragging a range handle previews the changing endpoint on Chart and commits the selected candle time when the interaction finishes.

### 7.2 Calculation boundary

The selected UI range is sent as part of the calculation request. Whether the local server supplies the complete RAW resource or a selected subset to Engine is an architectural transport decision described in [Technical Architecture](technical-architecture.md).

The UI/UX invariant is:

**viewport range, calculation range, and Engine input history are not interchangeable concepts.**

Chart must not imply that whatever is currently visible is necessarily the complete history used by Engine.

### 7.3 Cut-candle workflow

The selected inclusive candle range can also be used by the explicit Cut workflow. The user chooses whether to replace the current RAW resource while retaining its chart identity or create a new local resource with a new identity.

## 8. Indicator configuration and calculation

### 8.1 Configuration

The indicator panel separates calculation inputs from presentation controls and activity/information.

Before calculation can start, the current UI requires:

- indicator enabled;
- a selected trend direction;
- a valid ordered range inside available data.

When a required choice is missing, the user receives an error and the relevant control is focused where practical. Changing the trend input leaves the current indicator drawings on the chart. The new trend takes effect when Apply successfully returns a result.

### 8.2 Indicator calculation

Apply starts a fresh Engine calculation for the selected Source, direction, analysis timeframe and date range. This applies to repeated submissions and changes to appearance settings submitted through Apply. Manual Review can open previously saved calculation reports.

### 8.3 Progress

During a calculation the Apply control is disabled and the progress UI tracks the request from browser/server work through Engine phases and result preparation.

The progress window lists planned server, Engine, and browser stages before calculation starts. It highlights the active stage and shows elapsed time, measured durations, and run counts for repeated stages. The percentage measures completed planned stages. Conditional stages that the run did not need are marked and excluded. Missing progress reports are identified separately. The window reaches 100% after the browser successfully accepts and renders the result. Cancel aborts the current request before result publication begins and keeps the last successful result on the chart.

Activity shows the original Engine duration of the latest successful calculation for Apply, Live and cache restoration, together with available timing events. Older results without measured timing display a dash. The direction sections list positions by type with entry time and price, stop, target, anchor time, and any recorded stop event. Activity builds detailed event rows only while the tab is visible.

### 8.4 Completion and failure

On success:

- the finalized payload becomes the active indicator result;
- presentation objects are rebuilt from that payload;
- Chart redraws;
- indicator/cache status is refreshed;
- calculation details/activity become available.

The Info panel includes finalized PH, PL and MBL counts and explains the Engine's primary-structure waiting or terminal status, including when no primary objects have formed.

On failure:

- the result is not presented as successful;
- the indicator status and footer expose the failure state;
- an error notification is shown;
- diagnostic activity is recorded for user inspection;
- the Apply control is re-enabled after the request finishes.

If the selected RAW changes while a request is queued or running, the server rejects the stale calculation. The user can Apply again against the current RAW; the stale result does not become the active indicator result.

## 9. Trading-result presentation

Chart projects finalized result collections into visual objects such as:

- Reaction regions/markers;
- Blue Lines;
- A, S, E, and StopAll labels/objects;
- physical Order presentations;
- Order-stop presentations;
- OrderAudit-backed Order objects when they are not already represented by a visible behavior.

These are **presentation projections of Engine output**. The frontend may filter objects explicitly marked invalid for presentation, but it does not create alternative trading decisions.

For repeated directional regimes, Chart renders each Engine-finalized calculation segment independently and applies each historical segment's end bound to native behavior overlays, hit testing and selection. A generated position box can extend across that boundary while retaining its original Engine anchor. New segment anchors come from fresh finalized input; user presentation offsets may move drawings. Aggregate collections serve counts and object inspection. Directional start markers use the Engine's finalized event and actual target-candle metadata. Stable object identities preserve appearance and visibility settings; the accepted Algorithm References own marker defaults and trading rules.

### 9.1 Visibility and appearance

Users can control presentation properties such as visibility, line/fill appearance, label styling, and selected object appearance.

Configure groups are expanded by default. Foundation contains Reaction, Blue Line, A, S, E, E stop lines, Order reactions and Order stops. Secondary contains StopAll. PH-PL contains PH, PL, MBL and Change market line. Configure links PH and PL markers with their labels, and the MBL line with its label. The Change market line switch controls the vertical line and timestamp together. Its label shows the line's source candle time to the second in Asia/Tehran.

Appearance groups and their controls open expanded. The groups cover Foundation, Secondary, PH-PL, Positions and Liquidity. Controls include line and fill properties, independent marker and label colors, type size and weight, and marker spacing where applicable. Buy/Sell position boxes share an appearance style and retain individual object overrides. Liquidity has independent styles for active, collected and repeated F lines. Fresh preferences and Restore defaults enable Active liquidity alone.

Each group has its own T/F visibility, colors, font size, weight and spacing. Foundation also provides separate appearance and visibility controls for `*` and `X`. Secondary provides a separate switch and type settings for `N/A`. These auxiliary marks default to `#808080`. They sit below T/F in bullish results and above T/F in bearish results. Changes repaint the finalized result and participate in saved preferences and templates.

Presentation objects may support UI-only customization such as:

- hidden/visible state;
- lock state;
- color/style changes;
- display offsets;
- label appearance.

Such changes do not rewrite the underlying Engine payload.

### 9.2 Object Tree

The Object Tree provides a shared inspection/selection surface for user drawings and current indicator presentation objects, including Reaction numbers, T/F and auxiliary marks, and the individual line, icon and timestamp of a market transition.

In **PH-PL**, **E +n** displays the separate post-PL3 and post-PH3 chains. Chart uses the matching primary marker style with `+1`, `+2` and later labels. The markers sit below bullish lows and above bearish highs. They carry no T/F verdict. Each marker displays the physical Order box and the stop line that confirmed it. The stop line ends at the exact RAW stop event. The switch controls the visibility of the markers and their Order geometry together. Earlier saved calculations gain the new geometry on the next Apply or Live calculation.

Selecting an object can focus it in the Chart context. Object visibility, locking, grouping/organization, and deletion actions remain UI concerns.

Finalized Buy and Sell positions appear in the Object Tree under their compact type labels. Their chart drawings are hidden by default. Configuration has separate Buy and Sell lists and one visibility switch per type. The type switch acts on the whole type, and the Object Tree acts on one drawing. The position object supports selection, locking, visibility and deletion through the same Chart controls. Chart draws the position to the first later candle that reaches the stop or target, up to 200 chart candles from entry. Unlock the object to move its time and price coordinates or adjust its stop, target and width. Drag either entry handle horizontally or edit the Bars field to set a custom width without a maximum candle count. For both manual and indicator positions, a vertical drag on either entry handle changes the entry price within the stop and target. The two boundary prices and the width stay fixed, and the risk-to-reward ratio updates from the new entry. The ratio label sits above the green target area for Buy and below it for Sell.

The 2.3 visibility controls also toggle the corresponding dashed purple breakout reference and its position-related N/A labels. Those labels follow the existing StopAll and secondary verdict settings. Chart retains position edits and deletions by the finalized position ID. They are applied when the same position is available on a subsequent Apply, Live update or chart reload. Editing the chart changes its presentation geometry. The Engine result and Manual Review evidence keep the finalized values. See the [position algorithm reference](../../../engine/algorithms/TradingBot_Position_Algorithm_Reference.md) for the Engine contract.

Configure includes a Liquidity section with visibility switches for active, collected, and repeated F liquidity. Collected visibility also applies to collected members of repetition groups. Eligible lines use the same half-pixel gray stroke regardless of status. The centered `$$$` follows its source S/E label size. A liquidity line appears in the Object Tree and supports presentation edits, movement, endpoint resizing, locking, and deletion. The selected line’s `−200` and `+200` buttons move the right endpoint by chart candles with a minimum length of one candle. Shift holds the other endpoint's price during endpoint edits. Double-clicking an indicator object copies its Tehran timestamp, direction, and behavior or object label.

## 10. Drawings and annotations

### 10.1 Creation

Chart provides line, shape, text, freehand, measurement and manual position tools for user annotations. A drawing tool shows the moving crosshair with a time label on the bottom axis and a formatted price on the right axis. A vertical drawing's timestamp stays centered below its line and leaves the plot with it when panned out of view.

Measure displays the Tehran timestamp range and prices at the configured Chart price precision. The count on the right includes Chart candle openings after the start through the end. The bottom row includes full elapsed time across market breaks, weekends and holidays, with signed pips and percentage shown to one decimal place. Click the top row to copy `From: YYYY-MM-DD HH:mm:ss  ->  To: YYYY-MM-DD HH:mm:ss`. Double-click the second row to copy the price endpoints in the same format, using the Chart precision and grouped digits.

The label sits below an upward or flat range and above a downward range, subject to the available space in the plot. Click the label or the range to select the drawing. In Cursor mode, hold Shift and left-click the plot to start a measurement. Complete the range with a second click or drag to the right of the starting candle. The tool leaves the range collapsed when the pointer moves left of the first anchor. Editing a line handle or an unlocked indicator liquidity line retains its Shift constraint. The Chart convention uses 0.01 for [configured gold, silver and oil symbols](../../../apps/chart/src/ui/symbol-format.js) and JPY-quoted forex pairs. Other recognized forex pairs use 0.0001. Symbols without a defined pip size display the signed price delta.

Manual Long and Short drawings start at a width of 200 candles and show the target, stop and risk-to-reward ratio. Their toolbar supports editing the target, stop and width in candles. Calculated T/F labels are display marks attached to finalized indicator behaviors. Native A, S and E labels default to 10 px. StopAll circles default to a 5 px radius with 14 px numbers.

Drawing points are stored in canonical chart time/price coordinates so presentation-density changes do not redefine their market position.

Most completed drawing tools return to cursor mode after creation. Freehand brush interaction remains armed for repeated strokes until the user changes or cancels the tool. The crosshair remains available when a drawing tool is selected and during pointer-captured drawing gestures, with the time and price labels visible. The small plus cursor appears only over the candle plot when crosshair is enabled or a drawing tool is active.

### 10.2 Selection and editing

A drawing can be selected on Chart or from the Object Tree. Current interaction supports applicable operations such as:

- moving the drawing;
- editing endpoints/geometry;
- style changes;
- lock/unlock;
- hide/show;
- duplication;
- deletion.

Clicking a locked drawing selects it. Dragging from over a locked drawing pans the chart horizontally and vertically. Line drawing supports constrained directional placement while the relevant modifier is held. Ctrl-drag on an unlocked drawing previews a copy and saves it on drop as one undoable action. Ctrl-drag from blank chart space selects a group. Escape cancels a pending copy. Routine drawing actions and cancellation use the chart's interaction feedback without toast messages.

**Duplicate** on an indicator object captures its displayed appearance at the same chart coordinates and saves it as a locked drawing under Drawings in the Object Tree. The copy follows its original candle and price while the chart pans or zooms. Visible attached labels and marks such as `X`, `*`, and `N/A` remain together. The drawing stays on the chart after the calculation is cleared or the indicator is disabled. Unlock it to move it independently.

### 10.3 Drawing toolbar

The drawing toolbar itself has persistent ordering. Desktop users can reorder tools by drag and can move a focused tool with the implemented keyboard reorder shortcut. On narrow touch-oriented layouts, the header/toolbar favors horizontal panning instead of desktop drag-reordering.

The R:R tool draws levels 1 through 10 from the entry and stop by default. Its toolbar displays the current level count and adjusts it in steps of five with `−5` and `+5`.

### 10.4 Undo and redo

Undo and Redo follow the most recent drawing edit, including locks, visibility, group actions and changes to generated objects. Selecting an object without an edit leaves history intact. Each control is disabled when its stack is empty. Indicator object snapshots apply to the same calculation identity.

Indicator Templates → Reset defaults restores the default indicator controls and clears per-object overrides for the active chart. Chart rebuilds generated objects from the currently applied calculation. Individually hidden or deleted objects reappear when their default visibility allows it. Undo can restore the settings and overrides from before the reset.

Legacy snapshots omit the retired automatic annotation and assessment types while retaining unrelated drawings and native indicator objects. Current generated position history applies presentation overrides to matching finalized IDs.

### 10.5 Persistence

Drawings are saved through the server-backed drawing store. Browser storage is also used as a recovery/fallback path for compatible local drawing state.

Stored drawings are validated before use. Invalid recovered entries are separated from valid drawings instead of causing valid drawings to be discarded.

Loading legacy drawing data omits the retired position types. Saved toolbar layouts drop removed tools while preserving the relative order of supported tools. The [removal audit](../../verification/engine-refactor-20261117/contracts-audit.md) records the dated migration and interaction verification.

Persistence location details belong to [Local State](../operations/local-state.md).

## 11. Manual Review

### 11.1 Entry

Calculation Report opens in a separate browser tab. A report opened from Chart follows the result published by its originating Chart tab. Live continuations update the current cache. Completing Apply or loading another saved calculation in that tab moves the report to the selected result. Publications update timeline records, Bridge Output and export data in place while preserving the reader's filters. Opening a live report also saves the initial snapshot for its fixed report link.

If no valid report identity exists, or the persisted report cannot be found/loaded, the review page shows an inline failure state rather than fabricating a report.

### 11.2 Review surface

Manual Review presents a chronological event timeline based on finalized calculation/report data. A, Order Audit, and MBL start unchecked. Use Find with the copied Tehran timestamp, direction, and event label or position type. The timeline stays in place and opens and highlights the matched card and its Bridge disclosure. A matching card hidden by another filter is revealed while located. Events are grouped by Tehran calendar day and organized by behavior families/subtypes.

The review surface provides:

- calculation metadata, including the Engine-reported calculation duration;
- behavior-family/subtype filters;
- date-range filtering;
- one-click copying of a timestamp, event direction, and behavior label;
- expandable finalized Bridge detail;
- copyable Bridge detail;
- a run log with recorded execution stages, statuses, and measured durations;
- a ZIP export of the full calculation.

Bridge detail is a display-only view of finalized supplied data. It does not infer a new behavior or Order identity from row position.

Counted behavior labels retain the finalized supplied number, as in E3,
StopAll-2, PH-5 and PL-2. The timeline shows the published T/F verdict inside
the behavior chip when available. The timestamp copies the direction of that
event, the Blue or Red family for S/E, and any published verdict.
Reaction, Reset and Blue Line filters start unchecked and their events stay
hidden until explicitly selected. Other behavior filters remain available.
The aggregate All checkbox reflects partially selected families.
Reaction filter text follows its direction: green for bullish calculation,
red for bearish calculation; a combined-direction family uses a neutral header
and keeps directional child colors.

Calculation logs and timing shows the original Apply's Indicator Activity messages and Live summaries in one independently scrollable panel. Each completed Live revision contributes one row with its completion time and total elapsed calculation time from the server request through publication preparation. The calculation cache retains up to 1,000 Live summaries. Chart publications update the timeline and Live timing rows as soon as the new result is available. The report also checks the saved cache for missed publications. It retains its filters and reading position. Older Live rows show a dash when a total was never recorded.

Export opens a dialog that selects which files to include in the ZIP. The
choices are HTML, CSV, JSON and NDJSON. The offline HTML at `html/index.html`
carries the current view settings, including date and category filters and
open sections. The data files cover the full calculation regardless of those
settings. The Bridge Output checkbox applies to CSV, JSON and NDJSON. HTML
always includes the expandable Bridge details. Legacy calculations retain
missing timestamps and timings as unavailable.

The data files start with metadata for source identity, timeframes, directions,
ranges, timestamps, Engine timings, the recorded execution trace, and collection counts. Indented JSON holds
the published result under `payload` and the chronological event index under
`events`. For CSV and NDJSON, `section` identifies metadata, event or payload
records. Payload paths are JSON Pointers. Empty containers precede their child
records, so their types and empty collections are preserved. A large CSV value
can occupy consecutive rows with `encoding` set to `json-string-fragment`.
Decode each fragment as a JSON string, join them in `part` order and then parse
the result as JSON. This keeps fragments within spreadsheet cell limits.


Primary structures use the names MBL, PH and PL. Their labels and filter colors
share the Chart primary presentation defaults and honor supplied appearance
snapshot settings/overrides. PH and PL retain their finalized numbered labels;
MBL is an unnumbered leg label. Primary-cycle metadata is not rendered as a
reviewable behavior or filter family. Omitting that metadata
from this page does not remove it from the authoritative calculation payload.


### 11.3 Report identity and local state

A fixed report link opens its immutable calculation snapshot. Category and date filters affect the current view and the initial view of the offline HTML. Manual Review displays Engine-supplied verdicts and leaves their assessment with the Engine. Existing report payloads remain readable as saved evidence.

Opening an available Live report saves its snapshot. The latest result for each chart and timeframe can also be opened after a server restart. If an older result was never opened and is no longer available, the report page prompts the user to update the indicator in the Chart tab.

### 11.4 Review navigation

Calculation Report is a read-only view of the originating Chart's published results. Switch to its Chart tab to change the calculation.

## 12. FARAZ user experience

FARAZ UI is a market-data acquisition workflow, not a trading-calculation workflow.

### 12.1 Authentication/session state

The workspace visibly distinguishes connected, disconnected, waiting-for-login, rejected/expired, and error conditions where applicable.

When not connected, extraction controls remain unavailable. Sign-in is user-driven through the supported browser/session flow. The UI can refresh session status, open FARAZ in a browser, and sign out through supported controls.

On the local workstation, a verified saved session shows Export FARAZ session immediately to the right of Refresh. The browser's save picker writes the current session JSON bytes to the chosen file. Import FARAZ session occupies the same position when no saved session exists, including while a sign-in window is waiting. A verified import supplies the session and finishes the pending browser sign-in flow. Rejected files and a concurrent session change leave the local session owner intact. On a LAN address, the session transfer actions direct the user to the localhost address on the host computer.

Status polls run after the preceding request finishes. The panel polls every five seconds while it is in the foreground or waiting for sign-in, every 15 seconds while the workstation tab is visible and the panel is closed, and every 60 seconds in a hidden tab outside the sign-in flow. Returning to a visible tab refreshes the footer. The exporter's display clock runs while the panel and tab are visible.

Secret/session contents are never a user-facing trading result and must not be exposed in maintained documentation.

### 12.2 Acquisition modes

**Add a symbol** opens a dialog with Paste, OK and Cancel. A FARAZ dashboard link contributes its `s` value. The symbol picker keeps broker-qualified entries such as `FOREXCOM:XAUUSD` and unqualified Binance entries such as `BTCUSDT` and `ETHUSDT_FUTURES`. FARAZ packets use the provider's underscore form for qualified symbols and the bare ticker for Binance. Saved RAW uses the Binance broker identity for bare tickers.

The exporter supports both:

- a previous-candle/count-oriented workflow;
- an explicit time-range workflow.

The current Chart context can supply sensible defaults, while the FARAZ workspace retains user-editable acquisition settings.
Both modes display the current date and time with seconds and a separate Asia/Tehran timezone label beside the End at current time setting.

### 12.3 Extraction progress

While extraction is active the workspace exposes user-readable stage, elapsed time, packet/progress information, received-row/candle information, validation state, and bounded recent activity.

A running extraction can be cancelled through the explicit cancellation action.

### 12.4 Coverage decisions

Previous-candle exports automatically save the requested count after collection and validation. The extraction report records any source gaps found during the search.

**Save available candles** is enabled by default for time-range exports. After recovery attempts, the exporter saves the validated source candles and reports incomplete date-range coverage. The saved file uses the first and last available candle timestamps.

Turning off this option keeps the coverage decision dialog. The user can cancel the export or explicitly save the available range. Focus moves into the dialog and keyboard Tab navigation stays within its decision controls.

### 12.5 Local RAW inventory and Chart update

The FARAZ workspace shows the local RAW inventory with sorting, refresh, and confirmed deletion actions.

Chart also exposes an update-data workflow for the currently loaded RAW resource. That workflow can check/repair gaps or obtain newer closed candles, shows staged progress, and reports success/warning/failure without inventing missing candles.

FARAZ acquisition and Chart update affect input data availability. They do not define trading semantics.

The Real-time Chart control sits before Cut Candles. Opening a RAW chart starts Real-time Chart by default. The polling menu includes 1s and 5s and disables intervals shorter than the RAW candle timeframe. The menu also offers the exact RAW timeframe when it falls between or exceeds the presets. The default is 1m when allowed and the RAW timeframe otherwise. The timer schedules checks at local system-clock boundaries for the selected interval plus two seconds. After a delayed wake, one immediate check catches up and later checks resume that alignment. A running candle check finishes before another starts. The green ring fills smoothly until the next check and stays full while that check runs. Reduced motion uses discrete updates. Disable stops the timer and disables the other options. Loading another chart changes the live session. Appends, gap fills and corrections published by another tab on the same chart can be reconciled with the current session. When verification requires a rebuild, the chart keeps displaying the last successful indicator result until the rebuild succeeds. New candles retain the RAW source timeframe and are displayed using the current chart timeframe. The chart follows incoming candles when already at the latest edge and preserves a historical viewport when browsing older candles.

Enabling Real-time Chart or opening a RAW chart with Real-time Chart enabled immediately starts Verify All and acquires missing closed candles. During a known market break, an activation catches up through the last close. Regular live polling stops five minutes after the scheduled close and resumes five minutes before the scheduled reopen. The polling icon turns gray with a diagonal slash during Standby. The saved switch stays enabled for the automatic resume. Verify All runs once at five minutes and ten seconds after close and once at five minutes and ten seconds before reopen. An unknown market schedule leaves regular polling available.

While polling runs, Verify All repeats every ten minutes independently of the candle interval. Polls and full scans share one active RAW request per chart. If the pre-open scan is still running at the polling restart time, the first poll waits for it. An offline or failed full scan starts up to three full verification retries, each due ten seconds after the preceding failure. A candle poll that reports Offline also starts this retry sequence when one is not already scheduled or cooling down. A successful retry ends the sequence. Candle polls can run between attempts. If all three retries fail while polling is active, the next automatic full verification is due ten minutes after the last failure.

Verify All compares the complete closed RAW history and fills historical gaps with confirmed FARAZ candles. New closed candles are confirmed with a separate fresh FARAZ read before publishing. The server validates the local RAW snapshot while that confirmation runs. Once the new candles are visible, a separate check starts at the preceding candle and includes up to 1,000 earlier stored candles. One request covers overlapping windows for a batch, and short files start at their first candle. The recent check reads the required tail rows and yields if it would overrun the next scheduled candle poll. Checks use the RAW timeframe independently of the display timeframe.

The popover groups candle polling, full verification and indicator calculation in separate sections. An open popover stays visible while the chart finishes restoring its RAW data and saved calculation, and its controls reflect the restored chart. Candle polling shows its own countdown and active check progress. Full verification and its footer preview show the relative time in days, hours, minutes and seconds, omitting unused leading units. Both update once a second while visible, including during market standby. Candles verified shows the stored RAW coverage and the count of full verification runs that completed at 100% in the current launcher session. Starting the launcher again or pressing **R** resets the counter and preserves stored coverage. Automatic recovery of the Chart server within the same launcher session preserves the count. The Live calculation heading is informational. Use the switch to enable or disable continuation. Automatic checks update the panel quietly. Manual Verify All remains available when Real-time Chart is disabled and reports the number of candles compared, corrected, and restored from gaps on completion. When FARAZ is unavailable, the panel marks verification Offline and shows the known coverage. Corrections refresh displayed candles and recalculate affected indicator results using the current tab's applied selection.

A temporary interruption between the browser and the local candle service triggers one retry with the same RAW identity. If the retry also fails, verification reports unavailable and the diagnostic identifies the check phase and where the transport failed.

An open chart keeps its candles, drawings, and viewport while RAW changes are synchronized in the background. After more than five minutes of continuous local service failure, a Launcher disconnected notice appears over the chart. The chart and news stay available from their last loaded data. The notice clears when the local service responds, and the same page resumes polling. An available project release shows a red notice with the current and published versions. Dismissing it lasts for that page load and release. A reload shows the notice again while the update is available.

Indicator Calculation starts with the result displayed in the current browser tab. Enabling it starts a catch-up of the displayed calculation through the latest committed RAW candle, including during market Standby. The To handle moves to the newest chart candle as soon as Live is enabled. Later results advance the handle as new candles are processed. Ordinary polling continues on its configured market schedule. The panel shows the active calculation's reported percentage and stage while candle polling continues. The calculation reaches 100% when the chart accepts the updated result. Opening or refreshing a chart restores the latest saved result for that chart and display timeframe. Apply is required when that timeframe has no saved result. Indicator Calculation and polling preferences persist across reloads and apply to every chart. Temporary failures keep the last result visible and retry. Stored candles can be processed while the market-data source is unavailable.

## 13. Algorithm References

Find the accepted Algorithm References through the [Engineering documentation index](../README.md).

## 14. UI state ownership

| UI-relevant state | Primary owner | User contract |
| --- | --- | --- |
| Active workspace | Browser UI + URL | `/chart`, `/faraz`, and `/advanced-alert` support direct navigation and browser history. Advanced Alert and FARAZ URLs are independent of chart identity and timeframe. |
| Advanced Alert rules and trigger logs | Local server + Browser UI | Rule definitions persist locally and through workstation preferences. The server owns monitoring and the persistent trigger history. Browser storage retains synchronized occurrences and earlier local logs. |
| Selected chart/timeframe | Browser UI + tab URL | Valid chart identity/timeframe can survive refresh; explicit tab URL state takes precedence where present. |
| Visible pan/zoom range | Chart runtime | Presentation state; not the calculation-range authority. |
| Indicator form/range preferences | Local preferences file and browser fallback | The form, including the indicator switch, restores for the same chart context. A cached result restores independently of those inputs. |
| Active indicator result | Current calculation context | Cleared when incompatible chart/source/timeframe context changes. |
| Indicator visual overrides | Browser UI | Presentation-only customization; not trading semantics. |
| Drawings | Chart + server-backed local persistence | Restore with the chart; browser fallback may aid recovery. |
| Real-time Chart and drawing tool preferences | Local preferences file and browser fallback | Saved controls restore after a restart. |
| Workspace/object-tree preferences | Browser UI | Presentation organization only. |
| FARAZ exporter form/job identity | FARAZ UI | Persists locally enough to restore workflow state when still valid. |
| FARAZ authentication/session | FARAZ/server boundary | Connection state is visible; secret material is not UI trading state. |
| Manual Review filters | Review document | Transient view/export selection over an immutable calculation snapshot. |
| Serialized calculation reports | Local server | Saved snapshots for Manual Review. |
| Trading calculation/lifecycle state | Engine | Authoritative result source; never reconstructed by Chart preferences. |

## 15. Persistence UX

Users should expect the following current restoration behavior:

- valid workspace choice, selected chart identity, and chart timeframe can restore across refresh;
- chart-tab URL state can reopen a specific chart/timeframe independently of another tab;
- drawings are restored with their chart from supported persisted storage;
- chart/indicator presentation preferences can restore where the current UI explicitly persists them;
- indicator input form/range can restore, but a prior active calculation is not treated as live merely because its form values return;
- FARAZ exporter preferences and a still-valid acquisition job identity can restore;
- Fixed report links reopen the saved calculation snapshot. A report opened in follow mode reconnects to its originating Chart tab after refresh. A follow link opened independently resumes following the calculation cache ID in the link.

The Project cache dialog has All charts, Current chart, and App cache tabs. All charts groups results by broker and includes brokers from the local inventory and the FARAZ symbol picker. New cache defaults use the broker-symbol and uppercase eight-character Chart ID, for example `FOREXCOM:XAUUSD D8B9D091`. Existing registered names are retained. The Chart ID column identifies the owning chart. Click a cache name to edit it inline. Names support Persian and save after a short pause or when focus leaves the field. Manual renames that collide on a chart receive a numeric suffix. Each cache shows its analysis timeframe, direction, saved calculation range in From and To, elapsed time since saving, and size on disk. From and To use the workstation's Tehran time convention. The Saved age updates each second. The displayed calculation is highlighted and marked Loaded beside its name. The Analysis column places a compact direction tag above the muted timeframe label. Narrow layouts keep all values visible in labeled cards. Hover or focus a calculation name to preview its identity, chart and RAW timeframes, latest drawing count, and Real-time Chart setting. The preview fits beside the dialog when space is available. Otherwise it fits above or below its anchor with internal scrolling, leaving the name available for editing. Load opens the linked chart with its current saved drawings, saved polling setting, and the selected finalized result. Undo and Redo restore saved Apply results for the current chart by cache ID. Checkboxes select calculations or app cache items for deletion, and the footer shows confirmation for the selection. App cache starts with every item unselected and reports results per item. Select Applied settings and confirm to restore the project's Chart, indicator, drawing tool, calendar and live preferences to their defaults. Saved drawings, templates, alert rules and calculation files remain available.

Operational directory details are intentionally delegated to [Local State](../operations/local-state.md).

## 16. Navigation and routing

The primary in-application navigation model switches among Chart, FARAZ, Cooking, and Advanced Alert workspaces inside one workstation shell.

Routing/state behavior includes:

- Chart identity/timeframe represented in query state where applicable;
- saved `/algorithm` URLs and standalone Algorithm article links open Chart with their chart and timeframe query values;
- a tab that still has the old Algorithm action loaded returns to Chart and refreshes when that action is invoked;
- Manual Review represented by a separate report path opened in another tab/document.

Unknown or stale persisted workspace/navigation values fall back to valid current UI state rather than being treated as authority.

Not every navigation control represents a primary workspace; contextual actions and panels remain owned by their feature.

## 17. Loading, progress, and completion feedback

### Initial/data loading

Loading a chart resource presents an explicit loading state until candle data is available or the request fails.

### Indicator calculation

Indicator calculation has dedicated progress presentation driven by current execution events. The user can see active/completed/failed stages and later inspect calculation activity/timing information.

### Chart data update

Real-Time Chart owns candle updates in the workstation. Verify All shows whole-file verification progress and reports checked, corrected and restored candle counts.

### FARAZ extraction

FARAZ extraction reports running stage, elapsed/progress information, validation, activity logs, completion, cancellation, and unresolved-coverage decisions.

### Manual Review

Manual Review begins with a loading state and transitions to the rendered report or a clear inline load/render failure.

### Notifications

Transient notifications use semantic presentation. Errors and trading alerts use alert semantics. Success and informational notifications use status semantics. Hovering an active toast pauses its dismissal timer so the message remains readable.

## 18. Error handling and recovery UX

UI error handling preserves the loaded chart during a local-service outage. The browser retries the initial transport failure and starts the outage interval after a failed retry or an explicit unready status from the local Chart API. After more than five continuous minutes it shows the disconnected warning and reports the outage. A healthy heartbeat clears the warning, refreshes inventory, and resumes applicable Live work. A new Chart server instance also triggers recovery when the browser missed the outage. A responsive Chart API remains available while launcher process status is reported separately. The launcher handles the shorter service restart threshold independently. [Reconnection behavior](../../../apps/chart/src/features/launcher-health.js).

Examples of current behavior include:

- invalid indicator prerequisites/ranges are rejected before calculation;
- missing/unavailable data is reported instead of producing an empty success;
- server/Engine calculation failures update indicator status, runtime/error information, and user notification;
- FARAZ authentication/acquisition errors keep the workflow recoverable and expose concise user-readable messages;
- a time-range export with automatic saving disabled requires an explicit decision for unresolved FARAZ source gaps;
- malformed drawing persistence does not discard valid recovered drawings;
- missing Manual Review reports remain an inline report error;
- destructive RAW deletion requires explicit confirmation.

The workstation footer groups Health, Indicator, Project cache, FARAZ, Real-Time and Live-Calculation in one compact bordered cluster. Market context and the right-aligned clock have separate borders and dividers. At compact widths the runtime status group can scroll horizontally, the market-context cluster is hidden, and the clock and calendar remain visible. Real-Time reflects candle polling and verification. Live-Calculation reflects the indicator continuation switch and its calculation errors. Active states have green indicators, market Standby is gray, inactive states have amber indicators, and errors pulse red with a steady red indicator when reduced motion is enabled. The health control opens the error log. Project cache opens the Project cache dialog and turns yellow when the displayed result came from cache. Real-Time opens the same popover as the toolbar control. Hovering over or focusing Real-Time shows the next candle poll and full verification countdowns. Clicking the From/To range copies the full filename of the selected RAW file, including its extension.

Hover over, focus, or tap Market hours to see the selected broker and symbol's market session. The compact footer shows the time until the next known opening or closing and displays Open for continuous spot markets. The compact Market hours popup shows the current date and time in Tehran. On desktop, Tehran time is displayed in the footer. The clock border shows green for open and red for closed. During the five minutes before a scheduled transition, the background pulses between gray and pale green before opening or pale red before closing. Reduced motion keeps the tint steady until the transition. Broker profiles use New York time for sessions, including automatic daylight saving changes, daily breaks, and weekend closures. The bundled holiday calendar applies published shorter sessions and full closures without a network request. When an applicable holiday schedule is unavailable, the popup flags the missing hours and shows a countdown only if the next transition is known. Continuous spot markets show their regular 24/7 schedule.

## 19. Responsive layout

Responsive behavior is adaptive rather than a separate product mode.

Current layout contracts include:

- wider pointer-driven desktop viewports retain the existing toolbar, navigation rail, docked panels and status-strip layout;
- compact viewports (up to 1024 CSS pixels, or up to 1366 with a coarse primary pointer) use one dismissible workspace menu. It puts Chart, FARAZ, Cooking and Advanced Alert first and groups secondary tools separately. The menu exposes the existing navigation controls and restores their original desktop locations on resize. Unimplemented Dashboard, Trading history and User profile controls are omitted from the compact workspace menu;
- the compact 42-pixel header is a single horizontally scrollable row containing the symbol, timeframes, drawing toolbar and chart actions. The symbol control shows the ticker at the start of the row and adds the broker when the header is scrolled. Group spacing is wider than the spacing within a group. Both tool groups remain inline and have no independent scroll area. The workspace menu trigger stays within reach during header scrolling. The runtime status section of the compact 36-pixel footer scrolls as needed while the news control and market clock remain visible. The compact footer omits the market-range cluster (candle count, RAW range and chart ID);
- a touch browser presenting a desktop browser identity uses the desktop layout and fits its interface scale to the available viewport. This inference supports browser Desktop Site mode, including the online and exported offline Manual Review report, when the browser exposes the corresponding identity;
- Chart uses the full width and the entire remaining height between the header and status footer. Compact navigation stays in the header, without a permanent bottom navigation bar or side rail. The instrument and timeframe are available in the header and OHLC is presented on the chart. The compact First and Last candle buttons sit just above the time axis, and a fullscreen exit is available on touch layouts;
- Object Tree and the indicator inspector use viewport-bound overlays in compact layouts, including when a panel has a saved pinned state. Desktop pinning and resizing retain their existing layouts;
- dialogs, menus, form controls, appearance pickers and contextual drawing controls adapt their height, width and scrolling to the available viewport. Project cache keeps its three views and its action area in reach while the list scrolls. Real-time Chart and Price Alert use compact viewport-bound panels with their controls available in portrait and landscape;
- on touch, a drag can complete a two-point drawing and two taps can still set its endpoints. The drawing receives the entire touch sequence while creating, moving or resizing it. Cursor gestures on empty chart space continue to pan and pinch. Measure uses two compact columns for the endpoints and a separate row for bars, duration and price change;
- Manual Review changes to stacked sections, readable metadata cards, collapsible behavior filters and reflowed event rows. The compact filter disclosure is retained in the exported offline HTML view state;
- compact FARAZ keeps the extraction action row directly above the workstation footer while the form, status and inventory scroll in one region. Source and range cards stack on phones and sit side by side on tablets. Time range shows its fields on first use, and request settings expand on demand. Local RAW files use labeled cards with a sort selector and direction control. Wider pointer-driven viewports retain the in-flow action row and sortable table. Cooking sizes its editor to the viewport. Advanced Alert presents responsive rule cards and a viewport-bound modal editor on compact screens, with locally scrollable step fields and available footer actions;
- anchored popovers are positioned against the viewport and can flip to remain visible. A press outside a transient surface dismisses it, and clicking a dialog's backdrop follows its close action. Pinned panels and a pending FARAZ coverage decision remain available until explicitly resolved.

Exact breakpoint values and CSS measurements are implementation details unless a future product contract explicitly makes them normative.

The compact shell is implemented in [responsive styles](../../../apps/chart/src/styles/responsive.css), the [workspace menu](../../../apps/chart/src/ui/compact-workstation.js), and [layout mode detection](../../../apps/chart/src/platform/layout-mode.js). The [responsive browser fixture](../../../apps/chart/tests/integration/responsive-workstation.test.mjs) exercises phone and tablet portrait/landscape viewports, shared header scrolling, keyboard disclosure dismissal, fullscreen restoration, workspaces, nested dialogs, and the online/offline calculation report on isolated data, including desktop identity on a touch viewport.

## 20. Keyboard and pointer interaction

Important current interaction contracts include:

- normal pointer pan/zoom and chart inspection;
- pointer dragging for selected-range handles;
- Left/Right Arrow adjustment for focused range handles;
- drawing creation, selection, drag/edit, and object manipulation;
- desktop drag-reordering of drawing tools;
- keyboard drawing-toolbar reorder with the implemented modifier plus Left/Right Arrow;
- Escape dismissal/cancellation for supported transient dialogs/pickers/workflows;
- focus restoration when several dialogs/popovers close;
- keyboard-contained FARAZ coverage decision controls.

Pointer-only convenience must not redefine underlying Chart coordinates; drawing/range interactions resolve back to canonical candle time/price state.

## 21. Accessibility

**Status: PARTIALLY VERIFIED.**

Current Source and UI contract tests provide evidence for:

- semantic button/control labels;
- dialog roles and modal labeling;
- `aria-expanded`, `aria-pressed`, `aria-live`, progressbar, and status/alert state where applicable;
- hidden inactive workspace controls being made inert and `aria-hidden`;
- visible focus styling;
- keyboard-adjustable range endpoints;
- focus movement/restoration for several modal/popover flows;
- keyboard containment in the FARAZ coverage decision;
- screen-reader-only labels/text where needed;
- reduced-motion handling for users requesting less animation.

This document does **not** claim comprehensive WCAG conformance, full screen-reader parity, or complete cross-browser assistive-technology verification without a dedicated current accessibility validation run.

## 22. Performance and LOD UX

Chart can reduce display density for large/zoomed-out datasets using presentation-only level-of-detail aggregation.

The contract is:

- the original candle collection remains canonical for calculation, export, exact date/OHLC lookup, drawings, and hit testing;
- display LOD changes only what is rendered for performance;
- at subpixel zoom, the candlestick renderer can group bars for paint while keeping candle slots on the time axis;
- raw-time-to-screen mapping preserves interaction with omitted display candles;
- when a display window changes, the viewport keeps its center and span in raw candle slots; drawings and indicator overlays use the same mapping, including past and future space;
- display-density mode uses hysteresis/stability behavior to avoid unnecessary mode flapping during gestures;
- active gesture handling avoids changing density mode mid-interaction when doing so would destabilize the view.

No LOD or rendering optimization may silently redefine Engine trading semantics.

## 23. Visual design and theming

The workstation uses a light shell. Chart settings group preferences under Display, Canvas, Crosshair, News, Notifications, and Log levels. Display controls workstation scale in 10% steps, price decimals, time and label formats, axis appearance and the opening right-side space. Canvas controls grid, surface and candle colors. Crosshair controls guide appearance and snapping in Cursor mode. Notifications control workstation messages and the in-app, desktop and sound channels for trading alerts. The Log levels tab saves preview preferences for minimum severity, sources, collection interval and retention. Its values are reserved for future general logging. Chart settings and the per-chart zoom level are workstation preferences and are restored across reloads and project restarts.

Stable visual principles include:

- chart-first hierarchy;
- restrained workstation chrome around the data surface;
- semantic success/warning/error states;
- clear distinction between user drawings and generated trading-result objects;
- overlays/panels layered above Chart without becoming trading authority;
- consistent focus and selected states;
- reduced motion when requested by the operating/browser preference.

Transient CSS measurements, exact colors, animation durations, and component dimensions are implementation details unless intentionally promoted to a product contract.

## 24. Frontend/backend boundaries

### 24.1 Browser ↔ local server

From the user's perspective, Chart initiates local requests for inventory/candles, drawings, calculation, cached reports, templates, transfers, and FARAZ workflows; it receives results, status, progress, or errors.

Transport/process details belong to [Technical Architecture](technical-architecture.md).

### 24.2 Chart ↔ Engine

The critical semantic boundary is:

**Chart presents finalized trading results. Engine owns trading truth.**

Chart may:

- choose/request a calculation context;
- convert finalized result rows into visual objects;
- hide/show/style those objects;
- provide human review/presentation tools.

Chart must not:

- independently calculate a different trading decision;
- repair a disputed Engine state in presentation code;
- reinterpret lifecycle/Order truth to make a visual result look preferable.

If future frontend Source starts making a decision that belongs to Engine, that is an architectural mismatch to report—not a valid UI contract to normalize here.

### 24.3 FARAZ boundary

FARAZ UI owns user interaction for acquiring/verifying source market data. It does not own the trading interpretation of those candles.

## 25. UI/UX invariants

The maintained UI/UX contract requires:

- inactive workspaces do not leak active controls into the user's interaction path;
- visible viewport and calculation range remain distinct concepts;
- result presentation is derived from finalized supplied result data;
- UI appearance changes do not mutate trading semantics;
- user drawings remain user-owned annotations;
- display LOD does not change authoritative source/calculation data;
- Manual Review remains read-only event inspection and export, without trading feedback;
- FARAZ remains acquisition UX rather than algorithm UX;
- Apply and Live updates calculate from current RAW;
- secrets/session material is not exposed as UI diagnostic content;
- destructive local-data actions remain explicit;
- historical screenshots/audits do not override live UI behavior.

## 26. Review and update triggers

Review this document when any of the following changes materially:

- a major user workflow is introduced or removed;
- workspace behavior/navigation changes;
- selected-range interaction or user-visible range semantics change;
- result presentation ownership changes;
- drawings/annotation contracts change;
- Manual Review changes materially;
- FARAZ user interaction changes materially;
- persistence/restoration expectations change;
- loading/progress/error behavior changes substantially;
- responsive behavior changes enough to alter control accessibility;
- keyboard/accessibility contracts change;
- LOD/display optimization begins affecting user-visible semantic behavior;
- Chart starts owning logic that should belong to Engine.

Do **not** rewrite this document merely because:

- an internal frontend component/file is added or renamed;
- frontend packages are reorganized;
- tests increase;
- framework/runtime versions change;
- repository revisions or hashes change;
- CSS is refactored without changing interaction/layout contracts;
- an Engine implementation file changes while the final UI contract remains unchanged.

## 27. Future-proof acceptance

This reference remains valid under these ordinary evolutions:

- **New internal Chart component:** no update when behavior/ownership is unchanged.
- **Frontend reorganization:** no update when user contracts remain unchanged.
- **New major workflow:** review/update required.
- **Engine implementation change:** no automatic UI/UX rewrite when presentation contract is unchanged.
- **Selected-range behavior change:** review/update required.
- **CSS-only refactor:** no conceptual rewrite when layout/interaction behavior is unchanged.
- **Responsive contract change:** review/update required.
- **Historical screenshot disagreement:** live Source/runtime wins.
- **Frontend reinterpretation of Engine truth:** report architectural mismatch.
- **New accessibility interaction:** update when it changes the maintained user contract.

## 28. Related maintained documentation

- Root operating contract: [`AGENTS.md`](../../../AGENTS.md)
- Documentation ownership/lifecycle: [Documentation Governance](../documentation-governance.md)
- Maintained documentation navigation: [Engineering Documentation](../README.md)
- System/process boundaries: [Technical Architecture](technical-architecture.md)
- Local persistence/storage: [Local State](../operations/local-state.md)
- AI engineering procedure: [AI Engineering Workflow](../ai/engineering-workflow.md)
- Repository overview: [project README](../../../.github/README.md)

Detailed trading rules belong to the current canonical trading knowledge and accepted Algorithm References discovered according to root AGENTS.

## 29. Historical provenance

The previous file at this maintained path was primarily a dated UI/UX audit snapshot. It contained useful evidence but also mutable counts, versions, pixel measurements, dated runtime observations, screenshot-era conclusions, test-result snapshots, and historical defect/debt reporting.

Its unique body is preserved byte-for-byte at [the archived UI/UX audit](../../archive/documentation/ui-ux-audit-2026-09-22.md).

That archive may explain past observations. It is **HISTORICAL evidence**, not Current UI/UX authority.
