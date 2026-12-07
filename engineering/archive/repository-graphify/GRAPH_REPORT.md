# Graph Report - TradingBot  (2026-12-07)

## Coverage and provenance

- Generated at 2026-12-07T16:54:45+03:30. Graphify 0.9.42. Live working tree on `main`, based on commit `94b39ae0881ce690df180939dc58c65eaa9fbf75`. Local modifications and non-ignored untracked files were included before export.
- Active Git-visible files mapped: 300. Detector: 243 code/config files and 34 documents (761,521 words estimated). All recognized code files yielded AST output except `engine/bridge/cooking_catalog.json`, mapped by top-level JSON keys. CSS, batch files, lockfiles, and other unsupported formats have file nodes, with explicit Markdown/HTML/CSS links when supported.
- The corpus spans Chart, the server and FARAZ integration, Engine and its references, tests, startup and release tooling, governance, and engineering documentation. Archive and verification paths are inventory metadata. Dependencies, acquired RAW, caches, Git internals, and workstation state are outside content extraction.
- Sensitive detector exclusion (inventory only): `apps/chart/src/styles/tokens.css`.
- Documents were semantically mapped by local host agents at concept level. Embedded Source copies and examples were not individually indexed. Host-agent token measurements were unavailable. AST used 0 model tokens and no provider API was called.
- The previous snapshot contained 4455 nodes and 14460 edges under a different inventory and export model. The new graph has 3772 nodes, 10284 ordered links, and 706 additional evidence records on shared endpoint pairs.
- 110 unresolved or synthetic AST reference IDs are represented as ambiguous references. Raw AST diagnostics and local link findings are recorded in [GRAPH_HEALTH.md](GRAPH_HEALTH.md).
- Token benchmark estimate: 1,015,361 corpus tokens versus 139 tokens per matched sample query on average, or 7304.8× approximate reduction. The benchmark estimates query size rather than billed usage.
- The graph describes static repository relationships. Trading behavior, runtime state, browser workflows, and RAW correctness are outside this run's scope.


## Corpus Check
- 277 files · ~761,521 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3772 nodes · 10284 edges · 163 communities (158 shown, 5 thin omitted)
- Extraction: 85% EXTRACTED · 8% INFERRED · 7% AMBIGUOUS · INFERRED: 779 edges (avg confidence: 0.76)
- Token cost: AST 0. Host-agent semantic tokens unmeasured.

## Graph Freshness
- Built from commit: `94b39ae0`
- Compare the base commit and live-file hashes in the [inventory](full-file-inventory.json) to check freshness.
- See [archive navigation](README.md) for the output directory and query command.

## Community Hubs (Navigation)
- Chart Bootstrap and Live Updates
- Git and Release Workflow
- Vite API and Saved Calculations
- Architecture and Repository Governance
- S Zone Detection
- Order Audit Lifecycle
- Chart Load and Realtime Candles
- Position Rules and Liquidity
- A Zone Detection
- Drawing State and Object Tree
- E Zone Detection
- Primary Structure Detection
- Indicator Calculation Lifecycle
- FARAZ Candle Acquisition
- Launcher Update Verification
- RAW Storage and Publication
- Repository Integrity Scanner
- Verdicts and Live Continuation
- Primary Structure Ownership Tests
- Indicator Rendering and Labels
- Repository Integrity Test Fixtures
- Engine Bridge Response Assembly
- Manual Calculation Review
- Overlay Drawing and Hit Testing
- Reaction Views and Ranges
- Order B Reset Legs
- Launcher Archive Updates
- Blue Line Detection
- Realtime Reaction Continuation
- Bridge Output Projection
- Unified Reaction Scanning
- Chart Controls and Screenshots
- Forex News Server and Diagnostics
- Chart Viewport and Coordinates
- Candle Aggregation and Serialization
- Order B Regression Tests
- StopAll Dominance Tests
- Chart Cache Management
- Review and Error Diagnostics
- Carried Order Query Tests
- Market Session Calendar
- Primary Mirror and Continuation
- Position Drawing Geometry
- Live Market and Engine Continuation
- Lower Timeframe Range Index
- Stage Range Regression Tests
- Local APIs and Cache Persistence
- Screenshot and Structure Rendering
- Indicator Progress and Details
- Alert Monitoring and Rules
- Price Alert Interface
- Primary Low Order A
- Structure Serialization and Regimes
- E Source Ownership Tests
- Indicator Ranges and Recovery
- Live RAW Input Pipeline
- Detector Main Time Index
- Order Lifecycle Contract Tests
- Chart Package and Dependencies
- Chart Tests and Node APIs
- Live E and Parent Stops
- Live Engine Session Coordination
- Candle Export and Inventory
- StopAll Detection and Continuation
- Candle Update Verification
- Cooking Strategy Parsing
- Cooking Condition Evaluation
- Engine Lifecycle Reconciliation
- Live Indicator Ownership Tests
- Calculation Archive Export
- Workstation Startup Orchestration
- Workspace Session Restoration
- Forex News Calendar
- Live Indicator Recovery Tests
- Trend Start Direction Tests
- Manual Review Reporting Tests
- Indicator Rendering Tests
- Primary Cycle Serialization
- Launcher Layout and Status
- Engine Benchmark Utilities
- Cooking Conditions Tests
- Reaction and Blue Foundations
- Position and Structure References
- Market Window and Reversal
- Regime Output Determinism
- Liquidity Regression Tests
- Launcher Progress and Server
- Chart Scheduler and Popovers
- Independent USOIL Structure Verification
- Primary High Numbering
- Primary High Order A
- Launcher Runtime and Replacement
- Behavior Visibility and Dominance
- Lifecycle Index Equivalence
- Bearish Reflection Helpers
- Chart Transfer Bundles
- Workspace State and Controls
- S Stage Order Audit
- Vite Workspace State Policy
- Cooking Outcome Replay
- E Reconciliation Indexes
- Bearish Reference and A Rules
- Directional Boundary Policy
- A and Blue Foundations
- Order Audit Bridge Validation
- HPZR2 Regression Runner
- FARAZ Activity Feedback
- Order Benchmark Runner
- RAW Input Identity
- Liquidity Rendering
- Cooking Outcome Tests
- Trend Transition Tests
- Alert Sound Controls
- Live Report Navigation
- Reflected Price and Order Index
- HPZR2 Saved Result Verification
- Indicator Probe Ownership Tests
- Cooking Catalog Fields
- Behavior Dominance Tracking
- Carried Order Creation Events
- Primary Label Reconciliation
- Order Regression Comparison
- Realtime Chart Scheduler Tests
- Order B RAW Verification
- Specialized Reaction Reference
- S Stage Reference
- Bullish Algorithm Reference
- Target R Multiples
- Order Reference Verification
- Request Progress Channels
- Engine Module Loader
- Invalid Order B Context
- Vite Development Server
- Chart Zoom Limits
- Engine Bridge Relationships

## God Nodes (most connected - your core abstractions)
1. `moment()` - 108 edges
2. `detector_state()` - 86 edges
3. `fixture()` - 63 edges
4. `EZoneDetector` - 59 edges
5. `MarketChronology` - 57 edges
6. `OrderAuditEngineMixin` - 54 edges
7. `as_decimal()` - 53 edges
8. `initial()` - 52 edges
9. `Invoke-InteractiveOperation()` - 52 edges
10. `run()` - 51 edges

## Surprising Connections

- `raw-resource-store.js` calls `recoverRawPublications()` during local store initialization and records publication markers during writes. [EXTRACTED, raw-resource-store.js L176, L526, L552]
- The FARAZ candle API and Forex Calendar share the same default provider fetch helper. [EXTRACTED, faraz-candle-api.js L16 and L485, forex-calendar.js L7 and L48]
- The Chart and review HTML entry points load their own modules through their explicit script tags. [EXTRACTED, index.html L15, review.html L13]

## Import Cycles
- None detected.

## Communities (163 total, 5 thin omitted)

### Community 0 - "Chart Bootstrap and Live Updates"
Cohesion: 0.02
Nodes (134): Unresolved reference apps_chart_src_drawings_drawing, Unresolved reference apps_chart_src_drawings_object_tree, Unresolved reference apps_chart_src_features_alerts_styles, Unresolved reference apps_chart_src_features_cooking_styles, clearAppCacheStorage(), clearAppStorage(), mountLauncherHealth(), appearancePopup() (+126 more)

### Community 1 - "Git and Release Workflow"
Cohesion: 0.05
Nodes (146): Assert-ActiveMain(), Assert-GitOk(), Assert-RemoteBaselinesUnchanged(), Clear-MenuScreen(), Get-ActiveBranch(), Get-AheadBehind(), Get-BranchState(), Get-DiffEntries() (+138 more)

### Community 2 - "Vite API and Saved Calculations"
Cohesion: 0.03
Nodes (83): calculationDirectories(), calculationFiles(), calculationRecordFile(), parseCalculationRecord(), readCalculationMetadata(), projectCacheUsage(), storedFileUsage(), createRealtimeClock() (+75 more)

### Community 3 - "Architecture and Repository Governance"
Cohesion: 0.06
Nodes (71): TradingBot Architecture Ownership, TradingBot Authority Order, TradingBot Graphify Authorization, TradingBot Project Operating Contract, Chart Browser Module Entry, QG Chart Workstation Entry Page, Indicator Info Entry Page, Indicator Information Loading State (+63 more)

### Community 4 - "S Zone Detection"
Cohesion: 0.07
Nodes (38): detect_s_zones(), LiveSZoneContinuation, datetime, Decimal, S-zone calculation from authoritative A, Reaction, Blue, and Order state. Owns…, Build the order-free Blue Type-3 continuation for one stopped A., Resolve Simple/Advanced S ownership after a stopped A finds an Order., Resolve open S candidates with any accepted physical Order stop. Order… (+30 more)

### Community 5 - "Order Audit Lifecycle"
Cohesion: 0.06
Nodes (37): Return ``(FirstIndex, BreakIndex)`` for a Reaction-like object., reaction_identity(), OrderAuditEngineMixin, datetime, Decimal, OrderMatch, Return physical Order candidates formed before this E decision., Return whether a known hard reset lies in ``(start, end]``. (+29 more)

### Community 6 - "Chart Load and Realtime Candles"
Cohesion: 0.05
Nodes (60): aggregateCandles(), aggregateRows(), appendCandleBuckets(), readRealtimeUpdate(), requestRealtimeUpdate(), waitForRealtimeRetry(), alertController, applyRealtimeCandles() (+52 more)

### Community 7 - "Position Rules and Liquidity"
Cohesion: 0.05
Nodes (51): calculate_buy_positions(), Bullish Buy position entry point., calculate_liquidity(), calculate_positions(), foundation_anchors(), foundation_pairs(), _liquidity_line_end(), _liquidity_runs() (+43 more)

### Community 8 - "A Zone Detection"
Cohesion: 0.08
Nodes (26): Unresolved reference core_utils, Unresolved reference dataclasses, _AHistory, AZone, AZoneDetector, BlueState, detect_a_zones(), LiveAZoneContinuation (+18 more)

### Community 9 - "Drawing State and Object Tree"
Cohesion: 0.07
Nodes (61): isIndicatorPosition(), isPositionOverrideId(), CHART_TIMEFRAME_KEY, drawingArray(), indicatorControlId(), normalizeHistorySnapshot(), restoredTimeframe(), applyChartSettings() (+53 more)

### Community 10 - "E Zone Detection"
Cohesion: 0.08
Nodes (24): detect_e_zones(), _EReconciliationStep, EZone, EZoneDetector, datetime, Decimal, OrderMatch, Recursive E-zone formation and reconciliation from accepted Order state. The… (+16 more)

### Community 11 - "Primary Structure Detection"
Cohesion: 0.06
Nodes (48): _activate_cycle(), _activation_identity(), _cross_from(), _CycleCheckpoint, detect_bearish(), detect_bullish(), _extreme(), first_bearish_transition() (+40 more)

### Community 12 - "Indicator Calculation Lifecycle"
Cohesion: 0.07
Nodes (53): buildIndicatorCalculationRequest(), calculationInputsMatch(), captureCalculationInputs(), engineCalculationDuration(), migrateIndicatorVisibility(), restoreIndicatorLifecycle(), applyIndicatorForm(), applyPinnedPanelWidth() (+45 more)

### Community 13 - "FARAZ Candle Acquisition"
Cohesion: 0.07
Nodes (38): firstUnverifiedRow(), ohlcDiffers(), recordVerifiedGapBatch(), recordVerifiedRows(), mergeChartUpdateCandles(), ALLOWED_HOSTS, browserExecutable(), buildCandleFilename() (+30 more)

### Community 14 - "Launcher Update Verification"
Cohesion: 0.06
Nodes (32): New-LauncherProcessInfo(), Test-LauncherWindowStartup(), Assert-Launcher(), Ensure-PythonPackages(), Ensure-Runtimes(), Get-GitHubProductionApi(), Get-PublishedReleaseMetadata(), Invoke-FakeNpm() (+24 more)

### Community 15 - "RAW Storage and Publication"
Cohesion: 0.07
Nodes (40): summarizeVerifiedRows(), legacyIdentity(), migrateFlatRawFiles(), isDigest(), isRawName(), matchesDigest(), matchingSidecar(), recordRawPublication() (+32 more)

### Community 16 - "Repository Integrity Scanner"
Cohesion: 0.13
Nodes (42): ArgumentParser, CompletedProcess, PurePosixPath, authority_link_checks(), CaseResolver, changed_paths(), Diagnostic, discover_repo_root() (+34 more)

### Community 17 - "Verdicts and Live Continuation"
Cohesion: 0.09
Nodes (46): Unresolved reference direction_policy, apply_true_false(), _basic_rank(), _basic_verdicts(), BasicRun, _crossed_verdict(), Evaluate T/F from final indicator behavior, independently of formation., Annotate final rows by source time, without changing native behavior. (+38 more)

### Community 18 - "Primary Structure Ownership Tests"
Cohesion: 0.10
Nodes (50): A confirmed PH owns its candle; retain the causal StopAll history. A future PH…, resolve_stopall_ownership(), initial(), later_setup(), overlapping_setups(), User-specified bearish primary structures, independent of Order discovery., run(), test_activation_equal_to_a_decision_preserves_both_contexts_deterministically() (+42 more)

### Community 19 - "Indicator Rendering and Labels"
Cohesion: 0.10
Nodes (40): drawIndicatorPositions(), drawPositionBreakout(), positionVisibilityKey(), behaviorLabelSize(), drawIndicator(), INDICATOR_MARKER_DEFAULTS, indicatorDecorationObjects(), liquiditySourceMarkers (+32 more)

### Community 20 - "Repository Integrity Test Fixtures"
Cohesion: 0.12
Nodes (10): Unresolved reference posixpath, AntiDriftTests, diagnostic_codes(), frontmatter(), Path, RepoFixture, tree_hashes(), Unresolved reference tempfile (+2 more)

### Community 21 - "Engine Bridge Response Assembly"
Cohesion: 0.09
Nodes (46): run(), build_direction_output(), build_response_payload(), calculate_direction_range_state(), calculate_direction_with_order_b_feedback(), calculate_full_direction_state(), calculate_live_from_buckets(), calculate_live_from_raw() (+38 more)

### Community 22 - "Manual Calculation Review"
Cohesion: 0.10
Nodes (40): PRIMARY_VISUAL_DEFAULTS, behaviorNumber(), bridgeCategory(), bridgeChildCategory(), bridgeColorKey(), bridgeProjection(), bridgeText(), buildInfoPayload() (+32 more)

### Community 23 - "Overlay Drawing and Hit Testing"
Cohesion: 0.08
Nodes (42): paintPositionBoxes(), paintPositionRatio(), riskRewardLevels(), canonicalCoordinateAtTime(), canonicalTimeAtCoordinate(), chartViewAnchors(), coordinateAtCandleTime(), dash() (+34 more)

### Community 24 - "Reaction Views and Ranges"
Cohesion: 0.07
Nodes (28): Unresolved reference array, ChronologicalContainmentIndex, ordered_naive_datetimes(), datetime, Find enclosing intervals with a strict start and inclusive end., Check whether a search can use bisect without reordering records., _apply_behavior_reaction_views(), _BehaviorReactionSpan (+20 more)

### Community 25 - "Order B Reset Legs"
Cohesion: 0.08
Nodes (38): as_decimal(), Preserve Decimal values and normalize other numeric inputs losslessly., _ParentStopProgress, _ReopenedERace, accepted_audit_entries(), accepted_audit_entry(), _collect_e_ledger_entries(), _collect_s_ledger_entries() (+30 more)

### Community 26 - "Launcher Archive Updates"
Cohesion: 0.09
Nodes (38): Assert-LauncherArchiveFile(), Complete-LauncherInternetProbe(), Confirm-LauncherReplacement(), ConvertFrom-LauncherReleaseReadme(), Ensure-Directories(), Ensure-Path(), Ensure-ProjectFiles(), Get-GitHubProductionApi() (+30 more)

### Community 27 - "Blue Line Detection"
Cohesion: 0.12
Nodes (31): _BlueCheckpoint, BlueLine, _build_reset_blue_line(), _build_scale_blue_line(), _calculate_blue_tail(), count_scale_strikes(), detect_blue_lines(), fibonacci_level() (+23 more)

### Community 28 - "Realtime Reaction Continuation"
Cohesion: 0.11
Nodes (20): BullishDetector, Candle, DetectionResult, IntrabarAnalysis, LiveReactionContinuation, LiveReactionUnavailable, RuntimeError, Release indexes that hold finished calculation segments by identity. (+12 more)

### Community 29 - "Bridge Output Projection"
Cohesion: 0.14
Nodes (36): _bridge_a_stop(), _bridge_behavior_stop(), _bridge_blue_formation(), bridge_color(), bridge_datetime(), bridge_direction(), _bridge_horizon(), _bridge_in_horizon() (+28 more)

### Community 30 - "Unified Reaction Scanning"
Cohesion: 0.12
Nodes (17): Candidate, _InitialLegCursor, _NormalReactionCursor, Unified v9 directional post-Reset engine. The proven directional detectors…, Reuse a correctly colored confirmation candle for the next reaction., Keep the existing bullish bootstrap entry point., Bootstrap only the first Reaction of a newly isolated regime. The boundary…, Return the first structurally owned reaction after Reset. The earliest eligible… (+9 more)

### Community 31 - "Chart Controls and Screenshots"
Cohesion: 0.09
Nodes (24): createChartScreenshotApi(), getPicturesDirectory(), pngEnd, pngSignature, runFile, safeInstrumentPart(), saveScreenshot(), buildRawFilename() (+16 more)

### Community 32 - "Forex News Server and Diagnostics"
Cohesion: 0.09
Nodes (22): apiNotFound(), sendApiJson(), useExactApi(), createCandleFileHandler(), entityTag(), matchesEntityTag(), sendCandleFile(), createForexCalendar() (+14 more)

### Community 33 - "Chart Viewport and Coordinates"
Cohesion: 0.10
Nodes (26): positionTimeToCoordinate(), resolveCanonicalChartPoint(), moveIndicatorRange(), nearestIndex(), normalizeIndicatorRange(), buildCandleLod(), chooseLodStride(), lowerBoundTime() (+18 more)

### Community 34 - "Candle Aggregation and Serialization"
Cohesion: 0.09
Nodes (33): Unresolved reference contextvars, _aggregate_candle_buckets(), _bridge_audit_order_key(), _bridge_full_lines_by_ordinal(), build_candle_buckets(), create_e_detector(), display_epoch(), epoch() (+25 more)

### Community 35 - "Order B Regression Tests"
Cohesion: 0.13
Nodes (32): Unresolved reference copy, dominant_post_behavior_stops(), OrderBBehaviorAnchor, Select the accepted lifecycle owner of each stopped main candle., test_live_order_b_invalidates_a_revised_strict_crossing(), test_live_order_b_reconsiders_a_revised_reset_candle(), test_live_order_b_reuses_the_boundary_and_extends_an_open_strict_crossing(), ChronologyFixture (+24 more)

### Community 36 - "StopAll Dominance Tests"
Cohesion: 0.22
Nodes (32): prefix(), parametrize, test_live_stopall_keeps_armed_owner_and_reuses_the_prior_donor(), test_live_stopall_rewinds_a_market_or_upstream_revision(), candle(), chronology(), detect(), e() (+24 more)

### Community 37 - "Chart Cache Management"
Cohesion: 0.12
Nodes (27): appCacheGroups, cacheDate, cacheManagerMarkup(), cacheRequest(), cell(), dateLabel(), mountCalculationCacheManager(), resolution() (+19 more)

### Community 38 - "Review and Error Diagnostics"
Cohesion: 0.12
Nodes (27): errorDetails(), isJournalError(), scrubDiagnostic(), createErrorJournalClient(), retryTransport(), app, diagnostics, fail() (+19 more)

### Community 39 - "Carried Order Query Tests"
Cohesion: 0.17
Nodes (31): ledger_entry(), measure_dense_query_allocation(), parametrize, Exact carried-Order boundaries, eager failures, identity and temporary memory., Measure only native query scratch memory in an isolated interpreter., A high-provenance row should need one history-sized scratch collection., test_carried_confirmation_and_stop_boundaries(), test_carried_creation_uses_earliest_parent_and_all_b_events() (+23 more)

### Community 40 - "Market Session Calendar"
Cohesion: 0.12
Nodes (27): mountMarketClock(), binanceSpot, calendarFields(), coinbaseSpot, dailyWindows(), forexComMetals, fxcmCommodities, fxcmCrypto (+19 more)

### Community 41 - "Primary Mirror and Continuation"
Cohesion: 0.18
Nodes (25): mirror_values(), parametrize, Approved bullish primary rules and exact directional reflection., run_bullish(), test_bullish_equal_pl3_low_does_not_reverse(), test_bullish_mirror_retains_real_order_prices_and_physical_provenance(), test_bullish_reference_equality_does_not_activate_a_cycle(), test_bullish_secondary_ph_uses_its_own_break_to_order_stop_maximum() (+17 more)

### Community 42 - "Position Drawing Geometry"
Cohesion: 0.14
Nodes (26): indicatorPositionDrawing(), indicatorPositionObjects(), POSITION_TYPES, POSITION_VISIBILITY_GROUPS, positionGeometry(), positionObject(), saveIndicatorPositionEdit(), typesBySide (+18 more)

### Community 43 - "Live Market and Engine Continuation"
Cohesion: 0.09
Nodes (20): LivePipelineContinuation, Keep normalized RAW input and replay every trading stage on each request., Calculate from appended rows, optionally releasing a worker-owned input list., BucketAppend, build_candle_objects(), emit_progress(), LiveMarketBuckets, LiveMarketViews (+12 more)

### Community 44 - "Lower Timeframe Range Index"
Cohesion: 0.12
Nodes (10): LowerTimeframeIndex, Decimal, Reuse one prepared range index per source sequence within the calculation., Price-reflected view over a lower-timeframe index without rebuilding it., Segment index for exact first strict High/Low crossings. The index is…, Refresh an owned tail and its ancestors before exposing the next market view., Return the minimum Low and earliest owning position in [left, right)., Return the maximum High and earliest owning position in [left, right). (+2 more)

### Community 45 - "Stage Range Regression Tests"
Cohesion: 0.13
Nodes (25): Unresolved reference a_zone_detector, Unresolved reference blue_line_detector, candidate(), parametrize, results(), test_live_view_preserves_the_public_decimal_representation(), test_lower_timeframe_revision_rechecks_containment_with_identical_reactions(), test_new_opposite_owner_can_hide_and_release_an_older_reaction() (+17 more)

### Community 46 - "Local APIs and Cache Persistence"
Cohesion: 0.15
Nodes (19): cachePathForRaw(), rawDigestPath(), readCalculationCache(), writeAtomicCalculationCache(), writeCalculationCache(), isCacheId(), normalizeCalculationName(), updateCalculationNames() (+11 more)

### Community 48 - "Indicator Progress and Details"
Cohesion: 0.12
Nodes (23): calculationStageKey(), calculationStageProgress(), engineInputs, engineModules, plannedCalculationStages(), updateStageAggregate(), PRIMARY_STATUS_LABELS, primaryDetectionSummary() (+15 more)

### Community 49 - "Alert Monitoring and Rules"
Cohesion: 0.15
Nodes (19): editorStep(), mountAlerts(), readRules(), selectedCondition(), ALERT_BEHAVIORS, ALERT_DIRECTIONS, alertEventLabel(), alertEvents() (+11 more)

### Community 50 - "Price Alert Interface"
Cohesion: 0.17
Nodes (19): createPriceAlertAnnouncements(), createPriceAlertLines(), createPriceAlertMenu(), groups, notificationIcon(), priceFormat, defaultSound, mountPriceAlerts() (+11 more)

### Community 51 - "Primary Low Order A"
Cohesion: 0.16
Nodes (24): Unresolved reference decimal, NativePrimaryOrders, Read accepted native audit and commit PH parents to its Order owner. The owner…, test_bullish_primary_native_gate_admits_older_first_and_joint_confirmation(), test_bullish_secondary_ph_keeps_strict_first_gate_and_first_direct_a_lock(), test_native_pl_continuation_exposes_reset_leg_order_for_the_primary_gate(), moment(), accepted_order() (+16 more)

### Community 52 - "Structure Serialization and Regimes"
Cohesion: 0.10
Nodes (20): absolute_payload_indexes(), Project independent local calculation indexes into the input's indexes., The first strict stop of a confirmed primary3 ends every owner cycle., Neutral stopped-point name; high remains positional compatibility., TrendTransition, Directional bridge projection and actual-bar reversal metadata., test_bearish_segment_contains_whole_boundary_and_has_fresh_bootstrap(), test_bearish_start_metadata_uses_pl_provenance_and_target_low() (+12 more)

### Community 53 - "E Source Ownership Tests"
Cohesion: 0.20
Nodes (25): alternative_order_state(), lineages(), parametrize, Accepted E sources cannot reopen provisional S roots or creator causes. These…, reset_leg(), test_consumed_s_recursion_reselects_after_its_new_e_disowns_a_creator(), test_distinct_source_red_s_retains_its_existing_precedence(), test_e_continuation_requires_an_independent_cause_after_s_loses_source() (+17 more)

### Community 54 - "Indicator Ranges and Recovery"
Cohesion: 0.15
Nodes (17): bucketBoundaryIndex(), bucketTime(), prepareIndicatorRangeInput(), runIndicatorRangeCalculation(), withIndicatorInputPipe(), withIndicatorRangePipe(), withIndicatorRawSnapshot(), digest() (+9 more)

### Community 55 - "Live RAW Input Pipeline"
Cohesion: 0.15
Nodes (18): _decode_raw(), LiveRawChanged, LiveRawDeltaMismatch, LiveRawSource, main(), RAW session transport for independent indicator calculations., Replay the selected RAW history for each request on the private pipe., A previously observed source candle was removed or revised. (+10 more)

### Community 56 - "Detector Main Time Index"
Cohesion: 0.12
Nodes (15): DetectorBase, datetime, Map an exact lower-timeframe timestamp to its owning main candle., Return a stable physical/geometry identity for confirmation caches., Return the first strict lower-timeframe Reaction confirmation.…, Return canonical opposite-Order stop provenance for S and E. Mode A owns the…, Build one immutable-source timestamp index per calculation process., candles() (+7 more)

### Community 57 - "Order Lifecycle Contract Tests"
Cohesion: 0.15
Nodes (24): parent_causes(), datetime, parametrize, Bounded state regressions for accepted Order causes and hard resets. The…, A consumer identity cannot manufacture an Order from an invalid S., test_consumed_s_continuation_uses_independent_a_order_cause(), test_ensure_restored_order_is_visible_through_confirmation_query(), test_explicitly_invalid_s_cannot_freshly_create_parent_stop_order() (+16 more)

### Community 58 - "Chart Package and Dependencies"
Cohesion: 0.08
Nodes (23): dependencies, fflate, lightweight-charts, undici, description, devDependencies, playwright-core, vite (+15 more)

### Community 59 - "Chart Tests and Node APIs"
Cohesion: 0.12
Nodes (12): isWithin(), resolveLocalStatePaths(), executablePath, options, root, appCss, exporterSource, mainSource (+4 more)

### Community 60 - "Live E and Parent Stops"
Cohesion: 0.18
Nodes (20): LiveEContinuation, Retain exact E geometry and decisions across market updates. The active Order…, Return the single authoritative cross-stage behavior priority., sequence_priority(), MarketChronology, Shared immutable market-time services for downstream behavior engines. Reaction…, Return a stable Reset identity suitable for chronology caches., Return the exact Reset event time, preserving legacy provenance. (+12 more)

### Community 61 - "Live Engine Session Coordination"
Cohesion: 0.14
Nodes (13): createCalculationCoordinator(), createCalculationWork(), parseEngineConcurrency(), createLiveEngineSessions(), LiveEngineError, startLiveEngineWorker(), defaultHooks, fixture() (+5 more)

### Community 62 - "Candle Export and Inventory"
Cohesion: 0.20
Nodes (16): $id(), initCandleExport(), markup(), request(), timeframeLabel(), VALIDATION_CHECKS, isQualifiedFarazSymbol(), normalizeFarazSymbol() (+8 more)

### Community 63 - "StopAll Detection and Continuation"
Cohesion: 0.17
Nodes (9): detect_stopalls(), LiveStopAllContinuation, datetime, Decimal, Materialize StopAll from an accepted S Red and eligible Blue owner., Continue accepted S/E ownership and keep StopAlls awaiting a strict stop., StopAll, _StopAllCheckpoint (+1 more)

### Community 64 - "Candle Update Verification"
Cohesion: 0.20
Nodes (18): buildChartUpdatePackets(), buildChartUpdateRanges(), buildChartVerificationRanges(), buildGapDetectionRanges(), buildLatestCandleRange(), buildUnverifiedChartUpdateRanges(), chunkCandleUpdates(), chunkCandleUpdatesByBytes() (+10 more)

### Community 65 - "Cooking Strategy Parsing"
Cohesion: 0.17
Nodes (17): escape(), fieldLabel(), mountCooking(), priceStatuses, runLabel(), candleFields, catalogFields(), comparisons (+9 more)

### Community 66 - "Cooking Condition Evaluation"
Cohesion: 0.14
Nodes (19): Unresolved reference cooking_outcomes, at(), Candidate, candle_fields(), compile_filter(), compile_paths(), Event, evidence_for_regime() (+11 more)

### Community 67 - "Engine Lifecycle Reconciliation"
Cohesion: 0.11
Nodes (20): dominant_module(), filter_internal_behavior_outputs(), _module_dominance_key(), point_is_inside_healthy_reaction(), Cross-stage behavior lifecycle, visibility, priority, and StopAll ownership.…, Return accepted S state that may participate in StopAll grouping. E…, Freeze StopAll boundaries from the accepted chronological E state. StopAll is a…, Require A provenance to rebuild after the dominant strict stop. A price is… (+12 more)

### Community 68 - "Live Indicator Ownership Tests"
Cohesion: 0.13
Nodes (7): startLiveIndicatorProgress(), fixture(), indicatorFlow, inventoryFlow, onContinue(), proof(), updateFlow

### Community 69 - "Calculation Archive Export"
Cohesion: 0.18
Nodes (18): addCsvRows(), addMachineFiles(), archiveMetadata(), collectionCounts(), createCalculationArchive(), csvCell(), filenamePart(), offlineHtml() (+10 more)

### Community 70 - "Workstation Startup Orchestration"
Cohesion: 0.24
Nodes (20): Clear-LauncherArchiveStaging(), Complete-LauncherProductionCheck(), Ensure-NpmDependencies(), Ensure-PythonPackages(), Ensure-Runtimes(), Find-SupportedPython(), Find-WinGet(), Initialize-LauncherDependencies() (+12 more)

### Community 71 - "Workspace Session Restoration"
Cohesion: 0.16
Nodes (17): drawingToolOrder(), chartTabUrl(), resolveChartTabState(), resolveWorkspaceRefreshState(), WORKSPACE_PANELS, workspaceFromUrl(), workspacePanel(), workspacePanelUrl() (+9 more)

### Community 72 - "Forex News Calendar"
Cohesion: 0.15
Nodes (17): countdown(), dateOnly, displayDay, displayTime, eventCard(), eventTime(), exactTime, mountForexCalendar() (+9 more)

### Community 73 - "Live Indicator Recovery Tests"
Cohesion: 0.14
Nodes (12): cancelledProgress(), chart, chromiumPath, continueSavedResult(), disconnect(), indicator(), indicatorProgress(), launch() (+4 more)

### Community 74 - "Trend Start Direction Tests"
Cohesion: 0.20
Nodes (17): classify_candle_color(), Match Lightweight Charts: Open <= Close is an up/green candle., The first bearish Reaction owns fresh input, then normal Reset resumes., reflected(), test_bearish_bootstrap_keeps_market_doji_green_and_eligible_as_first(), test_disabled_bearish_bootstrap_preserves_ordinary_detection(), test_equal_low_does_not_confirm_the_new_bearish_reaction(), test_first_green_seeds_bearish_reaction_without_prior_red_or_reset() (+9 more)

### Community 75 - "Manual Review Reporting Tests"
Cohesion: 0.18
Nodes (15): buildReviewBody(), escapeHtml(), exportDialogMarkup(), manualReviewFilename(), mountReview(), reportCategoryColor(), reportEventCard(), reportFilterChildLabel() (+7 more)

### Community 76 - "Indicator Rendering Tests"
Cohesion: 0.13
Nodes (6): value(), fill(), fillRect(), rect(), stroke(), strokeRect()

### Community 77 - "Primary Cycle Serialization"
Cohesion: 0.25
Nodes (17): Project finalized structure state without price or lifecycle decisions., serialize_primary_structures(), formed_matching_legs(), A qualified candidate becomes MBL only after its first confirmed PH. Keep the…, independent_results(), Project independent primary cycles without making trading decisions., test_another_cycles_ph_does_not_confirm_a_still_pending_matching_leg(), test_coincident_cycle_points_publish_one_owner_with_both_cycle_memberships() (+9 more)

### Community 78 - "Launcher Layout and Status"
Cohesion: 0.26
Nodes (18): Get-LauncherActivityLines(), Get-LauncherBanner(), Get-LauncherClockText(), Get-LauncherDetailsLines(), Get-LauncherLayout(), Get-LauncherNetworkRows(), Get-LauncherProcessLayout(), Get-LauncherProgressRows() (+10 more)

### Community 79 - "Engine Benchmark Utilities"
Cohesion: 0.15
Nodes (12): Unresolved reference contextlib, Unresolved reference ctypes, ProcessMemoryCounters, Checks for the exact-output regression reporter., Unresolved reference hpzr2_regression, Unresolved reference importlib_util, Unresolved reference io, Unresolved reference json (+4 more)

### Community 80 - "Cooking Conditions Tests"
Cohesion: 0.29
Nodes (16): Unresolved reference cooking_conditions, compile_stages(), match(), match_paths(), Resolve viable suffixes once, then emit one match per valid initial candidate., parametrize, Verify exact filtering, stage chronology, and the Cooking RAW boundary., spec() (+8 more)

### Community 81 - "Reaction and Blue Foundations"
Cohesion: 0.20
Nodes (13): Unresolved reference collections_abc, Blue Line Evidence Windows, Blue Line Foundations, Blue Line Record Order, Directional Price Ownership, Box Geometry and Price Predicates, Candle Color and Direction, Reaction Foundations (+5 more)

### Community 82 - "Position and Structure References"
Cohesion: 0.29
Nodes (12): Historical Buy Position Reference, Foundation Liquidity, Position Output and Chart Behavior, Position Setup Identifiers, StopAll Liquidity, TradingBot Position Algorithm, Alternating Regimes, Independent Primary Cycles (+4 more)

### Community 83 - "Market Window and Reversal"
Cohesion: 0.16
Nodes (9): build_reversed_trend_outputs(), market_segment(), MarketIndexWindow, Expose the retained market index in one independent regime's coordinates., Build a physically independent [start, stop) calculation context., Expose the finalized event and actual fiftieth candle for presentation., Alternate fresh directional regimes without carrying prior input/state., serialize_trend_transition() (+1 more)

### Community 84 - "Regime Output Determinism"
Cohesion: 0.14
Nodes (12): LiveClosedRegimes, merge_regime_outputs(), Retain independent closed-prefix results within one verified append session., Keep aggregate public arrays and independent historical render bounds., parametrize, Repeated directional regimes retain deterministic projection field order., test_closed_regime_reuses_only_the_independent_settled_prefix(), test_empty_projection_segments_remain_empty() (+4 more)

### Community 85 - "Liquidity Regression Tests"
Cohesion: 0.23
Nodes (15): event(), market(), fixture, parametrize, Check liquidity geometry, publication, and shared sweeps in both directions., test_active_line_requires_a_later_confirmed_higher_rank_with_strict_geometry(), test_first_directional_primary_can_confirm_stopall_liquidity(), test_geometry_cap_counts_candles_and_keeps_later_lifecycle() (+7 more)

### Community 86 - "Launcher Progress and Server"
Cohesion: 0.23
Nodes (16): Close-LauncherProcessView(), Copy-LauncherLocalUrl(), Format-LauncherProgress(), Get-LauncherAddresses(), Get-LauncherResourceUsage(), Open-LauncherProcessView(), Resolve-LauncherProcessSelection(), Set-LauncherProcessEntries() (+8 more)

### Community 87 - "Chart Scheduler and Popovers"
Cohesion: 0.25
Nodes (10): candleCoverage(), createRealtimeChartScheduler(), formatInterval(), INTERVALS, mountRealtimeChart(), pollingIntervals(), updateText(), numeric() (+2 more)

### Community 88 - "Independent USOIL Structure Verification"
Cohesion: 0.16
Nodes (12): Unresolved reference datetime, Compare legacy arrays and verify user-taught primary-structure anchors. This…, Current complete user acceptance example, including fresh bullish state., Full-stream MBLs require a valid StopAll reference and confirmed PH., The first PH3 stop globally excludes later qualified October cycles., Final PH1..PH3 ownership survives the global reversal unchanged., verify_formed_mbls(), verify_independent_usoil_example() (+4 more)

### Community 89 - "Primary High Numbering"
Cohesion: 0.28
Nodes (14): Keep frozen structure Order snapshots aligned with final PH names., relabel_primary_order(), test_lower_physical_pl_continues_final_number_after_local_reset(), high(), Final PH ownership reconciles independent roles before chart publication., resolved(), test_canonical_order_provenance_uses_final_ph_names_without_mutation(), test_coincident_high_keeps_larger_number_and_one_physical_owner() (+6 more)

### Community 90 - "Primary High Order A"
Cohesion: 0.27
Nodes (14): PH ownership uses native canonical Order_A and exact RAW chronology., reset_leg(), setup(), test_final_ph_label_reconciles_native_causes_without_changing_physical_orders(), test_independent_reset_leg_keeps_its_type_with_temporally_current_ph_owner(), test_ph_cannot_claim_a_different_stopall_stop_or_anchor(), test_ph_open_order_is_retained_and_registration_is_idempotent(), test_ph_order_requires_confirmation_strictly_after_its_stop() (+6 more)

### Community 91 - "Launcher Runtime and Replacement"
Cohesion: 0.16
Nodes (14): ConvertTo-LauncherProcessArguments(), Find-Command(), Find-SupportedNode(), Get-LauncherWingetCandidates(), Invoke-LauncherToolProbe(), Open-LauncherWindow(), Set-LauncherHealth(), Stop-LauncherProcess() (+6 more)

### Community 92 - "Behavior Visibility and Dominance"
Cohesion: 0.21
Nodes (14): consumed_s_evidence_after_larger_stop(), finalize_behavior_visibility(), module_identity(), module_priority(), module_stop_event(), Return the earliest suppressed S evidence that continues each stopped E. A…, Apply dominant-behavior ownership to successive S candidates. Bullish/bearish…, Resolve the final A/S/E lineage closure after StopAll reconciliation. (+6 more)

### Community 93 - "Lifecycle Index Equivalence"
Cohesion: 0.21
Nodes (12): Preserve the established S eligibility contract consumed by E/StopAll., s_zones_for_module_engines(), Chronology, legacy_s_zones(), legacy_stops(), parametrize, Protect owner identity, inclusive lifetimes and stable selection during…, test_dominance_preserves_inclusive_boundaries_ties_and_duplicate_objects() (+4 more)

### Community 94 - "Bearish Reflection Helpers"
Cohesion: 0.24
Nodes (7): BearishDetector, mirror_analysis(), mirror_candidate(), mirror_candle(), Internal coordinate/role adapter; never reclassify a market candle here. Input…, Mirror geometry while preserving invariant dynamic gate state., Execute the Bullish reference state machine in reflected coordinates. This is a…

### Community 95 - "Chart Transfer Bundles"
Cohesion: 0.31
Nodes (11): CANDLE_KEYS, chartTransferConstants, createChartTransferBundle(), importChartTransferBundle(), invalid(), isPlainObject(), safeBundleFile(), safeSourceId() (+3 more)

### Community 96 - "Workspace State and Controls"
Cohesion: 0.18
Nodes (7): applyWorkspaceState(), contracts, mountWorkspaceHeader(), restoreWorkspaceHeader(), WORKSPACE_CONTRACTS, workspaceContract(), loadWorkspaceModule()

### Community 97 - "S Stage Order Audit"
Cohesion: 0.19
Nodes (7): Physical Order_A and shared Order stop operations for S., Index the native opposite Reaction stream for stopped-A gates., Resolve the first physical Order_A independently after each A stop. Opposite…, Find the first confirmed native Order whose First can follow this gate., Record the independent physical Order created by one stopped A., Return the first strict stop of an accepted Order after confirmation., SOrderAuditMixin

### Community 98 - "Vite Workspace State Policy"
Cohesion: 0.20
Nodes (7): chartWatchOptions(), contains(), preserveOpenChart(), ./vite.config.js, chartRoot, node:path, Unresolved reference ref_node_url

### Community 99 - "Cooking Outcome Replay"
Cohesion: 0.21
Nodes (10): Unresolved reference collections, evaluate_after_entry(), first_at_or_below(), first_touch(), Replay Cooking price levels using the available RAW interval evidence., Find a RAW candle whose observed range includes the requested price., Evaluate target outcomes after a known activation of the entry level., replay_trade() (+2 more)

### Community 100 - "E Reconciliation Indexes"
Cohesion: 0.24
Nodes (11): Unresolved reference e_zone_detector, new_detector(), parametrize, Physical-parent and child-race contracts for local E lookup indexes., test_e_duplicate_s_parent_retains_first_physical_parent(), test_e_future_child_race_uses_maximum_decision_with_inclusive_tie(), test_e_legacy_chronology_without_sparse_cache_retains_local_tables(), test_e_sparse_main_extremes_are_reused_only_within_one_immutable_chronology() (+3 more)

### Community 101 - "Bearish Reference and A Rules"
Cohesion: 0.30
Nodes (10): A Stop Windows and S Handoff, Double-Stop A Arbitration, Ordinary A Pair Triggers, Specialized A Rules, Stopped-A Order Provenance, A Formation, Bearish Algorithm Reference, Lifecycle and StopAll (+2 more)

### Community 102 - "Directional Boundary Policy"
Cohesion: 0.25
Nodes (5): Direction, DirectionPolicy, Decimal, Shared, behavior-neutral Bullish/Bearish direction primitives. This module…, Reaction confirmation mirror: high>top vs low<bottom. ``value`` is the already-…

### Community 103 - "A and Blue Foundations"
Cohesion: 0.33
Nodes (9): A Behavior Foundations, A Native Records and Provenance, Directional Decimal Price Predicates, Time and Source Selection, Blue Line Payload and Presentation, Consumer Formation and Stop Clocks, Reset Blue Validity, Scale Strike Counting (+1 more)

### Community 104 - "Order Audit Bridge Validation"
Cohesion: 0.18
Nodes (9): _bridge_order_identity(), Assert that public behavior Order provenance matches canonical OrderAudit. This…, Return a behavior's recorded formation/decision Order, if final., validate_order_audit_bridge(), order_identity(), Return the canonical physical Order/Reaction geometry identity., order_identity_is_internal(), Return whether a behavior's physical Order Reaction is internal. (+1 more)

### Community 105 - "HPZR2 Regression Runner"
Cohesion: 0.36
Nodes (10): command(), first_difference(), main(), Path, Compare the frozen pre-refactor engine with a candidate on physical RAW files.…, Locate the first differing public stage without discarding stable fields., run(), sha256() (+2 more)

### Community 106 - "FARAZ Activity Feedback"
Cohesion: 0.31
Nodes (6): createCaptureFeedback(), farazActivityNotice(), farazExtractionOutcome(), farazLoginWaitingDetail(), indicatorApplyProblem(), presentations

### Community 107 - "Order Benchmark Runner"
Cohesion: 0.33
Nodes (9): child_peak_rss(), main(), ProcessMemoryCounters, Path, Run complete selected-RAW Order regressions and freeze ordered JSON evidence., raw_files(), run_one(), source_hashes() (+1 more)

### Community 108 - "RAW Input Identity"
Cohesion: 0.39
Nodes (6): assertRawInputUnchanged(), captureRawInputIdentity(), identityFields, RawInputChangedError, sameStat(), Unresolved reference ref_node_crypto

### Community 109 - "Liquidity Rendering"
Cohesion: 0.44
Nodes (7): drawLiquidityLines(), liquidityEndpoints(), liquidityLineVisibleFrom(), liquidityObjectId(), liquidityVisualObjects(), level, paint()

### Community 110 - "Cooking Outcome Tests"
Cohesion: 0.56
Nodes (8): market(), plan(), Verify text-strategy execution independently of indicator stage semantics., replay(), test_close_entry_excludes_price_action_before_the_close(), test_equal_stop_is_reached_for_bearish_trade(), test_integer_targets_keep_exact_boundaries_and_same_interval_uncertainty(), test_price_touch_excludes_a_preconfirmation_visit_and_a_gap()

### Community 111 - "Trend Transition Tests"
Cohesion: 0.39
Nodes (8): First strict PH3 stop terminates the complete bearish regime., test_equal_ph3_high_does_not_reverse_until_a_strict_crossing(), test_first_strict_ph3_stop_reverses_without_committing_ph4(), test_later_qualified_cycles_cannot_activate_after_the_global_reversal(), test_no_later_strict_crossing_preserves_three_highs_without_transition(), test_order_resolver_is_not_asked_for_ph4_after_reversal(), test_pretransition_horizon_does_not_publish_a_completed_reversal_status(), three_highs()

### Community 112 - "Alert Sound Controls"
Cohesion: 0.32
Nodes (3): ALERT_TONES, createAlertSound(), toneDefinitions

### Community 113 - "Live Report Navigation"
Cohesion: 0.46
Nodes (7): loadCalculationReport(), calculationInfoPath(), isCalculationReportId(), isLiveReportId(), liveReportLocation(), openManualReviewTab(), infoPage()

### Community 115 - "Reflected Price and Order Index"
Cohesion: 0.29
Nodes (5): _negate_price(), Reflect a Decimal without context rounding, including long lexemes., Reuse immutable original RAW indexes rather than allocate a second tree., _reflect_structure_order(), _ReflectedPriceIndex

### Community 116 - "HPZR2 Saved Result Verification"
Cohesion: 0.36
Nodes (7): benchmark_summary(), digest(), Independently verify saved HPZR2 RAW regression evidence. The comparison runner…, verify(), Unresolved reference os, Unresolved reference statistics, Unresolved reference zipfile

### Community 117 - "Indicator Probe Ownership Tests"
Cohesion: 0.29
Nodes (5): actualCalculate, functionStart, sessionHelpers, sessionStart, Unresolved reference ref_node_vm

### Community 118 - "Cooking Catalog Fields"
Cohesion: 0.29
Nodes (6): common, expansions, fieldTypes, groups, nativeDecision, options

### Community 119 - "Behavior Dominance Tracking"
Cohesion: 0.29
Nodes (4): advance_dominant_behavior(), _DominantBehavior, Accept one finalized S/E occurrence using the shared exact-owner rule., The only active exact S/E owner and its StopAll occurrence count.

### Community 120 - "Carried Order Creation Events"
Cohesion: 0.38
Nodes (3): Index complete native rows; retain legacy evaluation for other rows., Replace only changed creation rows and keep original ledger ordinals., Return accepted Order identities created and left live in this lifecycle.

### Community 121 - "Primary Label Reconciliation"
Cohesion: 0.29
Nodes (4): Publish one final PH name without rediscovering or moving Orders., Publish one final PL name without rediscovering or moving Orders., Resolve primary aliases by source without changing Order provenance., relabel_primary_causes()

### Community 122 - "Order Regression Comparison"
Cohesion: 0.33
Nodes (6): compare(), first_difference(), Path, Compare two complete selected-RAW regression manifests without tolerance., Unresolved reference gzip, Unresolved reference orjson

### Community 124 - "Order B RAW Verification"
Cohesion: 0.33
Nodes (5): Unresolved reference argparse, Unresolved reference bisect, Path, Check serialized Order_B provenance against the selected immutable RAW file., verify()

### Community 125 - "Specialized Reaction Reference"
Cohesion: 0.60
Nodes (5): Downstream Reaction Geometry, Mode A Opening Routes, Mode B and Post-Confirmation Handoff, Reaction Clocks and Geometry, Specialized Reaction Rules

### Community 126 - "S Stage Reference"
Cohesion: 0.60
Nodes (5): A Handoff and Order Identity, S Behavior Foundations, S Chronology and Parent Evidence, S Native Ownership Layers, S Price and Equality Primitives

### Community 127 - "Bullish Algorithm Reference"
Cohesion: 0.60
Nodes (5): A Formation, Bullish Algorithm Reference, Lifecycle and StopAll, Reaction and Reset, S Formation and Reconciliation

### Community 128 - "Target R Multiples"
Cohesion: 0.33
Nodes (3): Summarize every whole R multiple as adjacent intervals of equal counts., TargetResults, test_target_summary_keeps_the_unbounded_tail_without_enumerating_r_values()

### Community 129 - "Order Reference Verification"
Cohesion: 0.33
Nodes (5): Path, Verify current directional references against every exact Engine Python file., verify(), Unresolved reference hashlib, Unresolved reference re

### Community 131 - "Engine Module Loader"
Cohesion: 0.60
Nodes (5): load_engine(), load_engines(), load_module(), Path, Load every configured calculation engine exactly once.

### Community 132 - "Invalid Order B Context"
Cohesion: 0.40
Nodes (5): blocked_orders_while_invalid_leg_heads_are_live(), Resolve accepted stopped-A Orders against provisional Order blocks. Calculation…, Return order First times owned by a still-live invalid leg head. A strict…, resolve_order_context(), test_invalid_leg_first_lookup_unions_overlapping_intervals_with_exact_endpoints()

### Community 133 - "Vite Development Server"
Cohesion: 0.50
Nodes (3): args, child, vite

## Ambiguous Edges - Review These
- `dev-server.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/scripts/dev-server.mjs · relation: imports_from
- `dev-server.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/scripts/dev-server.mjs · relation: imports_from
- `dev-server.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/scripts/dev-server.mjs · relation: imports_from
- `calculation-cache.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/calculation-cache.js · relation: imports_from
- `calculation-cache.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/calculation-cache.js · relation: imports_from
- `calculation-cache.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/calculation-cache.js · relation: imports_from
- `calculation-records.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/calculation-records.js · relation: imports_from
- `calculation-records.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/calculation-records.js · relation: imports_from
- `candle-file-response.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/candle-file-response.js · relation: imports_from
- `candle-file-response.js` → `Unresolved reference ref_node_stream_promises`  [AMBIGUOUS]
  apps/chart/server/candle-file-response.js · relation: imports_from
- `chart-screenshot.js` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/server/chart-screenshot.js · relation: imports_from
- `chart-screenshot.js` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/server/chart-screenshot.js · relation: imports_from
- `chart-screenshot.js` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/server/chart-screenshot.js · relation: imports_from
- `chart-screenshot.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/chart-screenshot.js · relation: imports_from
- `chart-screenshot.js` → `Unresolved reference ref_node_util`  [AMBIGUOUS]
  apps/chart/server/chart-screenshot.js · relation: imports_from
- `server/error-journal.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/error-journal.js · relation: imports_from
- `server/error-journal.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/error-journal.js · relation: imports_from
- `server/error-journal.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/error-journal.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_stream_promises`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_timers_promises`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `faraz-candle-api.js` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/server/faraz-candle-api.js · relation: imports_from
- `server/forex-calendar.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/forex-calendar.js · relation: imports_from
- `server/forex-calendar.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/forex-calendar.js · relation: imports_from
- `server/forex-calendar.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/forex-calendar.js · relation: imports_from
- `indicator-range-input.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/indicator-range-input.js · relation: imports_from
- `indicator-range-input.js` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/server/indicator-range-input.js · relation: imports_from
- `indicator-range-input.js` → `Unresolved reference ref_node_net`  [AMBIGUOUS]
  apps/chart/server/indicator-range-input.js · relation: imports_from
- `indicator-range-input.js` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/server/indicator-range-input.js · relation: imports_from
- `indicator-range-input.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/indicator-range-input.js · relation: imports_from
- `live-engine-recovery.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/live-engine-recovery.js · relation: imports_from
- `live-engine-sessions.js` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/server/live-engine-sessions.js · relation: imports_from
- `live-engine-sessions.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/live-engine-sessions.js · relation: imports_from
- `live-engine-sessions.js` → `Unresolved reference ref_node_readline`  [AMBIGUOUS]
  apps/chart/server/live-engine-sessions.js · relation: imports_from
- `local-state-paths.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/local-state-paths.js · relation: imports_from
- `local-state-paths.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/local-state-paths.js · relation: imports_from
- `migrate-raw-resources.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/migrate-raw-resources.js · relation: imports_from
- `migrate-raw-resources.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/migrate-raw-resources.js · relation: imports_from
- `server/project-cache-usage.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/project-cache-usage.js · relation: imports_from
- `server/project-cache-usage.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/project-cache-usage.js · relation: imports_from
- `provider-fetch.js` → `Unresolved reference ref_undici`  [AMBIGUOUS]
  apps/chart/server/provider-fetch.js · relation: imports_from
- `raw-input-identity.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/raw-input-identity.js · relation: imports_from
- `raw-input-identity.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/raw-input-identity.js · relation: imports_from
- `raw-publication.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/raw-publication.js · relation: imports_from
- `raw-publication.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/raw-publication.js · relation: imports_from
- `raw-publication.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/raw-publication.js · relation: imports_from
- `raw-resource-store.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/server/raw-resource-store.js · relation: imports_from
- `raw-resource-store.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/raw-resource-store.js · relation: imports_from
- `raw-resource-store.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/raw-resource-store.js · relation: imports_from
- `raw-resource-store.js` → `Unresolved reference ref_node_timers_promises`  [AMBIGUOUS]
  apps/chart/server/raw-resource-store.js · relation: imports_from
- `request-body.js` → `Unresolved reference ref_node_string_decoder`  [AMBIGUOUS]
  apps/chart/server/request-body.js · relation: imports_from
- `ui-live-update.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/ui-live-update.js · relation: imports_from
- `server/workspace-preferences.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/server/workspace-preferences.js · relation: imports_from
- `server/workspace-preferences.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/server/workspace-preferences.js · relation: imports_from
- `candle-export.js` → `Unresolved reference apps_chart_src_styles_candle_export`  [AMBIGUOUS]
  apps/chart/src/features/candle-export.js · relation: imports_from
- `features/forex-calendar.js` → `Unresolved reference apps_chart_src_styles_forex_calendar`  [AMBIGUOUS]
  apps/chart/src/features/forex-calendar.js · relation: imports_from
- `archive.js` → `Unresolved reference ref_fflate`  [AMBIGUOUS]
  apps/chart/src/features/manual-review/archive.js · relation: imports_from
- `market-clock.js` → `Unresolved reference apps_chart_src_styles_market_clock`  [AMBIGUOUS]
  apps/chart/src/features/market-clock.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_drawings_drawing`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_drawings_object_tree`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_features_alerts_styles`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_features_cooking_styles`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_styles_app`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_styles_indicator_cache`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_styles_qg_modern`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_styles_realtime_chart`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference apps_chart_src_styles_tokens`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference engine_styles_reaction_detector`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `main.js` → `Unresolved reference ref_lightweight_charts`  [AMBIGUOUS]
  apps/chart/src/main.js · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `chart-controls.test.mjs` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/tests/integration/chart-controls.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `clock-visuals.test.mjs` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/tests/integration/clock-visuals.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `drawing-interaction.test.mjs` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/tests/integration/drawing-interaction.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_events`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_readline`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `live-indicator-recovery.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/live-indicator-recovery.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `/src/algorithm/page.js?t=legacy`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: dynamic_import
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `integration/workspace-preferences.test.mjs` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/tests/integration/workspace-preferences.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `/src/features/realtime-chart.js`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: dynamic_import
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_events`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_playwright_core`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `workstation-diagnostics-news.test.mjs` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/tests/integration/workstation-diagnostics-news.test.mjs · relation: imports_from
- `alert-rules.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/alert-rules.test.mjs · relation: imports_from
- `alert-rules.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/alert-rules.test.mjs · relation: imports_from
- `alert-sound.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/alert-sound.test.mjs · relation: imports_from
- `alert-sound.test.mjs` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/tests/unit/alert-sound.test.mjs · relation: imports_from
- `alert-sound.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/alert-sound.test.mjs · relation: imports_from
- `calculation-cache.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-cache.test.mjs · relation: imports_from
- `calculation-cache.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-cache.test.mjs · relation: imports_from
- `calculation-cache.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-cache.test.mjs · relation: imports_from
- `calculation-cache.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-cache.test.mjs · relation: imports_from
- `calculation-cache.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-cache.test.mjs · relation: imports_from
- `calculation-coordinator.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-coordinator.test.mjs · relation: imports_from
- `calculation-coordinator.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-coordinator.test.mjs · relation: imports_from
- `calculation-report-export.test.mjs` → `Unresolved reference ref_fflate`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-report-export.test.mjs · relation: imports_from
- `calculation-report-export.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-report-export.test.mjs · relation: imports_from
- `calculation-report-export.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/calculation-report-export.test.mjs · relation: imports_from
- `candle-buckets.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-buckets.test.mjs · relation: imports_from
- `candle-buckets.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-buckets.test.mjs · relation: imports_from
- `candle-export-log.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-export-log.test.mjs · relation: imports_from
- `candle-export-log.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-export-log.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_stream`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-file-response.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-file-response.test.mjs · relation: imports_from
- `candle-update.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-update.test.mjs · relation: imports_from
- `candle-update.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/candle-update.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_http`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-screenshot.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-screenshot.test.mjs · relation: imports_from
- `chart-transfer.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-transfer.test.mjs · relation: imports_from
- `chart-transfer.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-transfer.test.mjs · relation: imports_from
- `chart-transfer.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-transfer.test.mjs · relation: imports_from
- `chart-transfer.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-transfer.test.mjs · relation: imports_from
- `chart-transfer.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-transfer.test.mjs · relation: imports_from
- `chart-update-contract.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-update-contract.test.mjs · relation: imports_from
- `chart-update-contract.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-update-contract.test.mjs · relation: imports_from
- `chart-update-contract.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-update-contract.test.mjs · relation: imports_from
- `chart-update-merge.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-update-merge.test.mjs · relation: imports_from
- `chart-update-merge.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/chart-update-merge.test.mjs · relation: imports_from
- `cooking-strategy.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/cooking-strategy.test.mjs · relation: imports_from
- `cooking-strategy.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/cooking-strategy.test.mjs · relation: imports_from
- `cooking-strategy.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/cooking-strategy.test.mjs · relation: imports_from
- `drawing-coordinates.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/drawing-coordinates.test.mjs · relation: imports_from
- `drawing-coordinates.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/drawing-coordinates.test.mjs · relation: imports_from
- `drawing-tools.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/drawing-tools.test.mjs · relation: imports_from
- `drawing-tools.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/drawing-tools.test.mjs · relation: imports_from
- `error-journal.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/error-journal.test.mjs · relation: imports_from
- `error-journal.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/error-journal.test.mjs · relation: imports_from
- `error-journal.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/error-journal.test.mjs · relation: imports_from
- `error-journal.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/error-journal.test.mjs · relation: imports_from
- `error-journal.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/error-journal.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_http`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_stream`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-candle-api.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-candle-api.test.mjs · relation: imports_from
- `faraz-symbol.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-symbol.test.mjs · relation: imports_from
- `faraz-symbol.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/faraz-symbol.test.mjs · relation: imports_from
- `feedback.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/feedback.test.mjs · relation: imports_from
- `feedback.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/feedback.test.mjs · relation: imports_from
- `forex-calendar.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/forex-calendar.test.mjs · relation: imports_from
- `forex-calendar.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/forex-calendar.test.mjs · relation: imports_from
- `forex-calendar.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/forex-calendar.test.mjs · relation: imports_from
- `forex-calendar.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/forex-calendar.test.mjs · relation: imports_from
- `forex-calendar.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/forex-calendar.test.mjs · relation: imports_from
- `indicator-cache.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-cache.test.mjs · relation: imports_from
- `indicator-cache.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-cache.test.mjs · relation: imports_from
- `indicator-calculation-request.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-calculation-request.test.mjs · relation: imports_from
- `indicator-calculation-request.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-calculation-request.test.mjs · relation: imports_from
- `indicator-lifecycle.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-lifecycle.test.mjs · relation: imports_from
- `indicator-lifecycle.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-lifecycle.test.mjs · relation: imports_from
- `indicator-liquidity.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-liquidity.test.mjs · relation: imports_from
- `indicator-liquidity.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-liquidity.test.mjs · relation: imports_from
- `indicator-live-progress.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-live-progress.test.mjs · relation: imports_from
- `indicator-live-progress.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-live-progress.test.mjs · relation: imports_from
- `indicator-probe-ownership.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-probe-ownership.test.mjs · relation: imports_from
- `indicator-probe-ownership.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-probe-ownership.test.mjs · relation: imports_from
- `indicator-probe-ownership.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-probe-ownership.test.mjs · relation: imports_from
- `indicator-probe-ownership.test.mjs` → `Unresolved reference ref_node_vm`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-probe-ownership.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_net`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range-input.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range-input.test.mjs · relation: imports_from
- `indicator-range.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range.test.mjs · relation: imports_from
- `indicator-range.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-range.test.mjs · relation: imports_from
- `indicator-renderer.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-renderer.test.mjs · relation: imports_from
- `indicator-renderer.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/indicator-renderer.test.mjs · relation: imports_from
- `live-engine-recovery.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/live-engine-recovery.test.mjs · relation: imports_from
- `live-engine-recovery.test.mjs` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/tests/unit/live-engine-recovery.test.mjs · relation: imports_from
- `live-engine-recovery.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/live-engine-recovery.test.mjs · relation: imports_from
- `live-engine-sessions.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/live-engine-sessions.test.mjs · relation: imports_from
- `live-engine-sessions.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/live-engine-sessions.test.mjs · relation: imports_from
- `local-state-paths.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/local-state-paths.test.mjs · relation: imports_from
- `local-state-paths.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/local-state-paths.test.mjs · relation: imports_from
- `local-state-paths.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/local-state-paths.test.mjs · relation: imports_from
- `local-state-paths.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/local-state-paths.test.mjs · relation: imports_from
- `local-state-paths.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/local-state-paths.test.mjs · relation: imports_from
- `manual-position-state.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/manual-position-state.test.mjs · relation: imports_from
- `manual-position-state.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/manual-position-state.test.mjs · relation: imports_from
- `manual-review.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/manual-review.test.mjs · relation: imports_from
- `manual-review.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/manual-review.test.mjs · relation: imports_from
- `manual-review.test.mjs` → `Unresolved reference ref_node_vm`  [AMBIGUOUS]
  apps/chart/tests/unit/manual-review.test.mjs · relation: imports_from
- `market-sessions.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/market-sessions.test.mjs · relation: imports_from
- `market-sessions.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/market-sessions.test.mjs · relation: imports_from
- `popover.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/popover.test.mjs · relation: imports_from
- `popover.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/popover.test.mjs · relation: imports_from
- `price-alert-rules.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/price-alert-rules.test.mjs · relation: imports_from
- `price-alert-rules.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/price-alert-rules.test.mjs · relation: imports_from
- `primary-detection-summary.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/primary-detection-summary.test.mjs · relation: imports_from
- `primary-detection-summary.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/primary-detection-summary.test.mjs · relation: imports_from
- `primary-structure.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/primary-structure.test.mjs · relation: imports_from
- `primary-structure.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/primary-structure.test.mjs · relation: imports_from
- `progress-channels.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/progress-channels.test.mjs · relation: imports_from
- `progress-channels.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/progress-channels.test.mjs · relation: imports_from
- `raw-cut.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-cut.test.mjs · relation: imports_from
- `raw-cut.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-cut.test.mjs · relation: imports_from
- `raw-cut.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-cut.test.mjs · relation: imports_from
- `raw-cut.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-cut.test.mjs · relation: imports_from
- `raw-cut.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-cut.test.mjs · relation: imports_from
- `raw-file-contract.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-file-contract.test.mjs · relation: imports_from
- `raw-file-contract.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-file-contract.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-input-identity.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-input-identity.test.mjs · relation: imports_from
- `raw-integrity.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-integrity.test.mjs · relation: imports_from
- `raw-integrity.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-integrity.test.mjs · relation: imports_from
- `raw-inventory.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-inventory.test.mjs · relation: imports_from
- `raw-inventory.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-inventory.test.mjs · relation: imports_from
- `raw-inventory.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-inventory.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-resource-store.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-resource-store.test.mjs · relation: imports_from
- `raw-update-gate.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-update-gate.test.mjs · relation: imports_from
- `raw-update-gate.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/raw-update-gate.test.mjs · relation: imports_from
- `realtime-chart.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-chart.test.mjs · relation: imports_from
- `realtime-chart.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-chart.test.mjs · relation: imports_from
- `realtime-indicator-ownership.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-indicator-ownership.test.mjs · relation: imports_from
- `realtime-indicator-ownership.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-indicator-ownership.test.mjs · relation: imports_from
- `realtime-indicator-ownership.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-indicator-ownership.test.mjs · relation: imports_from
- `realtime-indicator-ownership.test.mjs` → `Unresolved reference ref_node_vm`  [AMBIGUOUS]
  apps/chart/tests/unit/realtime-indicator-ownership.test.mjs · relation: imports_from
- `request-body.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/request-body.test.mjs · relation: imports_from
- `request-body.test.mjs` → `Unresolved reference ref_node_stream`  [AMBIGUOUS]
  apps/chart/tests/unit/request-body.test.mjs · relation: imports_from
- `request-body.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/request-body.test.mjs · relation: imports_from
- `screenshot-overlay.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/screenshot-overlay.test.mjs · relation: imports_from
- `screenshot-overlay.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/screenshot-overlay.test.mjs · relation: imports_from
- `symbol-format.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/symbol-format.test.mjs · relation: imports_from
- `symbol-format.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/symbol-format.test.mjs · relation: imports_from
- `true-false-label.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/true-false-label.test.mjs · relation: imports_from
- `true-false-label.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/true-false-label.test.mjs · relation: imports_from
- `view-transform.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/view-transform.test.mjs · relation: imports_from
- `view-transform.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/view-transform.test.mjs · relation: imports_from
- `vite-state-policy.test.mjs` → `./vite.config.js`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: dynamic_import
- `vite-state-policy.test.mjs` → `node:path`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: dynamic_import
- `vite-state-policy.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: imports_from
- `vite-state-policy.test.mjs` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: imports_from
- `vite-state-policy.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: imports_from
- `vite-state-policy.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: imports_from
- `vite-state-policy.test.mjs` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/tests/unit/vite-state-policy.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_fs_promises`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_http`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_os`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `unit/workspace-preferences.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-preferences.test.mjs · relation: imports_from
- `workspace-session.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-session.test.mjs · relation: imports_from
- `workspace-session.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-session.test.mjs · relation: imports_from
- `workspace-state.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-state.test.mjs · relation: imports_from
- `workspace-state.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/workspace-state.test.mjs · relation: imports_from
- `zoom-config.test.mjs` → `Unresolved reference ref_node_assert_strict`  [AMBIGUOUS]
  apps/chart/tests/unit/zoom-config.test.mjs · relation: imports_from
- `zoom-config.test.mjs` → `Unresolved reference ref_node_test`  [AMBIGUOUS]
  apps/chart/tests/unit/zoom-config.test.mjs · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_child_process`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_crypto`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_fs`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_path`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_perf_hooks`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_node_url`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `vite.config.js` → `Unresolved reference ref_vite`  [AMBIGUOUS]
  apps/chart/vite.config.js · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference collections`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference cooking_outcomes`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference heapq`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports
- `cooking_conditions.py` → `Unresolved reference operator`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports
- `cooking_conditions.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference re`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports
- `cooking_conditions.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports
- `cooking_conditions.py` → `Unresolved reference time`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_conditions.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/bridge/cooking_conditions.py · relation: imports_from
- `cooking_outcomes.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/bridge/cooking_outcomes.py · relation: imports_from
- `cooking_outcomes.py` → `Unresolved reference collections`  [AMBIGUOUS]
  engine/bridge/cooking_outcomes.py · relation: imports_from
- `cooking_outcomes.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/bridge/cooking_outcomes.py · relation: imports_from
- `cooking_outcomes.py` → `Unresolved reference fractions`  [AMBIGUOUS]
  engine/bridge/cooking_outcomes.py · relation: imports_from
- `cooking_outcomes.py` → `Unresolved reference operator`  [AMBIGUOUS]
  engine/bridge/cooking_outcomes.py · relation: imports_from
- `live_pipeline.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports_from
- `live_pipeline.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports_from
- `live_pipeline.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports_from
- `live_pipeline.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports
- `live_pipeline.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports
- `live_pipeline.py` → `Unresolved reference os`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports
- `live_pipeline.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports_from
- `live_pipeline.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports
- `live_pipeline.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/bridge/live_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports
- `trading_pipeline.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference contextlib`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference contextvars`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference functools`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference importlib_util`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports
- `trading_pipeline.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports
- `trading_pipeline.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports
- `trading_pipeline.py` → `Unresolved reference time`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference true_false`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `trading_pipeline.py` → `Unresolved reference zoneinfo`  [AMBIGUOUS]
  engine/bridge/trading_pipeline.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `PL_PH_detector.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/PL_PH_detector.py · relation: imports_from
- `pipeline/__init__.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/pipeline/__init__.py · relation: imports_from
- `pipeline/__init__.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/pipeline/__init__.py · relation: imports
- `a_zone_detector.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/a_zone_detector.py · relation: imports_from
- `a_zone_detector.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/a_zone_detector.py · relation: imports_from
- `a_zone_detector.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/a_zone_detector.py · relation: imports_from
- `a_zone_detector.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/a_zone_detector.py · relation: imports_from
- `a_zone_detector.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/a_zone_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference collections_abc`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `blue_line_detector.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/blue_line_detector.py · relation: imports_from
- `core_utils.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/core_utils.py · relation: imports_from
- `core_utils.py` → `Unresolved reference collections_abc`  [AMBIGUOUS]
  engine/pipeline/core_utils.py · relation: imports_from
- `core_utils.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/core_utils.py · relation: imports_from
- `direction_policy.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/direction_policy.py · relation: imports_from
- `direction_policy.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/direction_policy.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference heapq`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference itertools`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `e_zone_detector.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/e_zone_detector.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `lifecycle_engine.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/lifecycle_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference heapq`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference operator`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `order_audit_engine.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/order_audit_engine.py · relation: imports_from
- `position_rules.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/position_rules.py · relation: imports_from
- `position_rules.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/position_rules.py · relation: imports_from
- `position_rules.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/pipeline/position_rules.py · relation: imports_from
- `position_rules.py` → `Unresolved reference heapq`  [AMBIGUOUS]
  engine/pipeline/position_rules.py · relation: imports_from
- `position_rules.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/position_rules.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference array`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports
- `reaction_engine.py` → `Unresolved reference collections`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference operator`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `reaction_engine.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/reaction_engine.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference core_utils`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `s_zone_detector.py` → `Unresolved reference typing`  [AMBIGUOUS]
  engine/pipeline/s_zone_detector.py · relation: imports_from
- `true_false.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `true_false.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `true_false.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `true_false.py` → `Unresolved reference direction_policy`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `true_false.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `true_false.py` → `Unresolved reference operator`  [AMBIGUOUS]
  engine/pipeline/true_false.py · relation: imports_from
- `bench.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference contextlib`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference ctypes`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports_from
- `bench.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference importlib_util`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference io`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports_from
- `bench.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference time`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `bench.py` → `Unresolved reference tracemalloc`  [AMBIGUOUS]
  engine/tests/benchmarks/bench.py · relation: imports
- `generate_fixture.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/benchmarks/generate_fixture.py · relation: imports
- `generate_fixture.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/benchmarks/generate_fixture.py · relation: imports_from
- `generate_fixture.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/benchmarks/generate_fixture.py · relation: imports
- `compare_order_regressions.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/regression/compare_order_regressions.py · relation: imports
- `compare_order_regressions.py` → `Unresolved reference gzip`  [AMBIGUOUS]
  engine/tests/regression/compare_order_regressions.py · relation: imports
- `compare_order_regressions.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/regression/compare_order_regressions.py · relation: imports
- `compare_order_regressions.py` → `Unresolved reference orjson`  [AMBIGUOUS]
  engine/tests/regression/compare_order_regressions.py · relation: imports
- `compare_order_regressions.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/regression/compare_order_regressions.py · relation: imports_from
- `hpzr2_regression.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference gzip`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference orjson`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports_from
- `hpzr2_regression.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports
- `hpzr2_regression.py` → `Unresolved reference time`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_regression.py · relation: imports_from
- `hpzr2_verify_saved.py` → `Unresolved reference gzip`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `hpzr2_verify_saved.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `hpzr2_verify_saved.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `hpzr2_verify_saved.py` → `Unresolved reference os`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `hpzr2_verify_saved.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports_from
- `hpzr2_verify_saved.py` → `Unresolved reference statistics`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports_from
- `hpzr2_verify_saved.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `hpzr2_verify_saved.py` → `Unresolved reference zipfile`  [AMBIGUOUS]
  engine/tests/regression/hpzr2_verify_saved.py · relation: imports
- `order_regression.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference collections`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports_from
- `order_regression.py` → `Unresolved reference ctypes`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference gzip`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference orjson`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference os`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports_from
- `order_regression.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference time`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports
- `order_regression.py` → `Unresolved reference verify_order_b_raw`  [AMBIGUOUS]
  engine/tests/regression/order_regression.py · relation: imports_from
- `verify_pl_ph_raw.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports
- `verify_pl_ph_raw.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports_from
- `verify_pl_ph_raw.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports_from
- `verify_pl_ph_raw.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports
- `verify_pl_ph_raw.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports_from
- `verify_pl_ph_raw.py` → `Unresolved reference zoneinfo`  [AMBIGUOUS]
  engine/tests/regression/verify_pl_ph_raw.py · relation: imports_from
- `test_bearish_trend_start.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_bearish_trend_start.py · relation: imports_from
- `test_bearish_trend_start.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_bearish_trend_start.py · relation: imports_from
- `test_bearish_trend_start.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_bearish_trend_start.py · relation: imports_from
- `test_bearish_trend_start.py` → `Unresolved reference test_bullish_trend_start`  [AMBIGUOUS]
  engine/tests/unit/test_bearish_trend_start.py · relation: imports_from
- `test_bullish_primary_mirror.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports_from
- `test_bullish_primary_mirror.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports_from
- `test_bullish_primary_mirror.py` → `Unresolved reference pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports
- `test_bullish_primary_mirror.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports
- `test_bullish_primary_mirror.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports_from
- `test_bullish_primary_mirror.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports_from
- `test_bullish_primary_mirror.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_mirror.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports
- `test_bullish_primary_serialization.py` → `Unresolved reference test_bullish_primary_mirror`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference test_trend_context`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_primary_serialization.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports
- `test_bullish_primary_serialization.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_primary_serialization.py · relation: imports_from
- `test_bullish_trend_start.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_trend_start.py · relation: imports_from
- `test_bullish_trend_start.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_trend_start.py · relation: imports_from
- `test_bullish_trend_start.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_trend_start.py · relation: imports_from
- `test_bullish_trend_start.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_bullish_trend_start.py · relation: imports_from
- `test_carried_order_query.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports_from
- `test_carried_order_query.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports_from
- `test_carried_order_query.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference os`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports_from
- `test_carried_order_query.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports_from
- `test_carried_order_query.py` → `Unresolved reference tracemalloc`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports
- `test_carried_order_query.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_carried_order_query.py · relation: imports_from
- `test_cooking_conditions.py` → `Unresolved reference cooking_conditions`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_conditions.py · relation: imports_from
- `test_cooking_conditions.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_conditions.py · relation: imports_from
- `test_cooking_conditions.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_conditions.py · relation: imports
- `test_cooking_conditions.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_conditions.py · relation: imports
- `test_cooking_conditions.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_conditions.py · relation: imports_from
- `test_cooking_outcomes.py` → `Unresolved reference cooking_outcomes`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_outcomes.py · relation: imports_from
- `test_cooking_outcomes.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_outcomes.py · relation: imports_from
- `test_cooking_outcomes.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_outcomes.py · relation: imports_from
- `test_cooking_outcomes.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_outcomes.py · relation: imports
- `test_cooking_outcomes.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_cooking_outcomes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports
- `test_e_reconciliation_indexes.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference test_e_source_ownership`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_reconciliation_indexes.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_e_reconciliation_indexes.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_e_source_ownership.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports
- `test_e_source_ownership.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_e_source_ownership.py · relation: imports_from
- `test_hpzr2_regression.py` → `Unresolved reference hpzr2_regression`  [AMBIGUOUS]
  engine/tests/unit/test_hpzr2_regression.py · relation: imports_from
- `test_hpzr2_regression.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_hpzr2_regression.py · relation: imports
- `test_hpzr2_regression.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_hpzr2_regression.py · relation: imports_from
- `test_hpzr2_regression.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_hpzr2_regression.py · relation: imports
- `test_lifecycle_index_equivalence.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_lifecycle_index_equivalence.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_lifecycle_index_equivalence.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_lifecycle_index_equivalence.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_lifecycle_index_equivalence.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_lifecycle_index_equivalence.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports
- `test_lifecycle_index_equivalence.py` → `Unresolved reference random`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports
- `test_lifecycle_index_equivalence.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports
- `test_lifecycle_index_equivalence.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_lifecycle_index_equivalence.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference a_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports
- `test_live_a_zones.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference test_live_reaction_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_a_zones.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_live_a_zones.py · relation: imports_from
- `test_live_behavior_reaction_views.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_behavior_reaction_views.py · relation: imports_from
- `test_live_behavior_reaction_views.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_behavior_reaction_views.py · relation: imports_from
- `test_live_behavior_reaction_views.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_behavior_reaction_views.py · relation: imports
- `test_live_behavior_reaction_views.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_behavior_reaction_views.py · relation: imports
- `test_live_behavior_reaction_views.py` → `Unresolved reference test_live_reaction_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_live_behavior_reaction_views.py · relation: imports_from
- `test_live_blue_lines.py` → `Unresolved reference blue_line_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports_from
- `test_live_blue_lines.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports_from
- `test_live_blue_lines.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports_from
- `test_live_blue_lines.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports
- `test_live_blue_lines.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports_from
- `test_live_blue_lines.py` → `Unresolved reference test_live_reaction_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_live_blue_lines.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports
- `test_live_e_parent_stops.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_e_parent_stops.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_live_e_parent_stops.py · relation: imports_from
- `test_live_market_buckets.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_market_buckets.py · relation: imports_from
- `test_live_market_buckets.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_live_market_buckets.py · relation: imports_from
- `test_live_market_buckets.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_market_buckets.py · relation: imports
- `test_live_market_buckets.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_live_market_buckets.py · relation: imports
- `test_live_market_buckets.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_live_market_buckets.py · relation: imports_from
- `test_live_order_b_reset_legs.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/tests/unit/test_live_order_b_reset_legs.py · relation: imports_from
- `test_live_order_b_reset_legs.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_order_b_reset_legs.py · relation: imports_from
- `test_live_order_b_reset_legs.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_order_b_reset_legs.py · relation: imports
- `test_live_order_b_reset_legs.py` → `Unresolved reference test_order_b_reset_leg`  [AMBIGUOUS]
  engine/tests/unit/test_live_order_b_reset_legs.py · relation: imports_from
- `test_live_pipeline_continuation.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_live_pipeline_continuation.py · relation: imports
- `test_live_pipeline_continuation.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_live_pipeline_continuation.py · relation: imports_from
- `test_live_pipeline_continuation.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_pipeline_continuation.py · relation: imports
- `test_live_pipeline_continuation.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_live_pipeline_continuation.py · relation: imports
- `test_live_pipeline_continuation.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_live_pipeline_continuation.py · relation: imports
- `test_live_primary_continuation.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_primary_continuation.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_primary_continuation.py` → `Unresolved reference pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports
- `test_live_primary_continuation.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports
- `test_live_primary_continuation.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_primary_continuation.py` → `Unresolved reference test_bullish_primary_mirror`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_primary_continuation.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_primary_continuation.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_live_primary_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports
- `test_live_reaction_continuation.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports_from
- `test_live_reaction_continuation.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_live_reaction_continuation.py · relation: imports
- `test_live_s_zones.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_s_zones.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_s_zones.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports
- `test_live_s_zones.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_s_zones.py` → `Unresolved reference s_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_s_zones.py` → `Unresolved reference test_live_reaction_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_s_zones.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_live_s_zones.py · relation: imports_from
- `test_live_stopall_continuation.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_stopall_continuation.py · relation: imports
- `test_live_stopall_continuation.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_live_stopall_continuation.py · relation: imports
- `test_live_stopall_continuation.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_live_stopall_continuation.py · relation: imports_from
- `test_live_stopall_continuation.py` → `Unresolved reference test_stopall_dominance`  [AMBIGUOUS]
  engine/tests/unit/test_live_stopall_continuation.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports
- `test_main_range_index.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports_from
- `test_main_range_index.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_main_range_index.py · relation: imports
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference s_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports_from
- `test_order_audit_lifecycle_contracts.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_order_audit_lifecycle_contracts.py · relation: imports
- `test_order_b_reset_leg.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports
- `test_order_b_reset_leg.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_order_b_reset_leg.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports
- `test_order_b_reset_leg.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_order_b_reset_leg.py · relation: imports_from
- `test_pl_ph_detector.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports_from
- `test_pl_ph_detector.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports_from
- `test_pl_ph_detector.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports_from
- `test_pl_ph_detector.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports_from
- `test_pl_ph_detector.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports
- `test_pl_ph_detector.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_pl_ph_detector.py · relation: imports_from
- `test_position_algorithms.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_position_algorithms.py · relation: imports_from
- `test_position_algorithms.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_position_algorithms.py · relation: imports
- `test_position_liquidity.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_position_liquidity.py · relation: imports_from
- `test_position_liquidity.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_position_liquidity.py · relation: imports
- `test_primary_cycle_serialization.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_cycle_serialization.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_cycle_serialization.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_cycle_serialization.py` → `Unresolved reference pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_cycle_serialization.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports
- `test_primary_cycle_serialization.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_cycle_serialization.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_primary_cycle_serialization.py · relation: imports_from
- `test_primary_high_numbering.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_numbering.py · relation: imports_from
- `test_primary_high_numbering.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_numbering.py · relation: imports_from
- `test_primary_high_numbering.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_numbering.py · relation: imports_from
- `test_primary_high_numbering.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_numbering.py · relation: imports_from
- `test_primary_high_numbering.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_numbering.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference e_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_high_order_a.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_primary_high_order_a.py · relation: imports_from
- `test_primary_low_order_a.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_primary_low_order_a.py · relation: imports_from
- `test_primary_low_order_a.py` → `Unresolved reference order_audit_engine`  [AMBIGUOUS]
  engine/tests/unit/test_primary_low_order_a.py · relation: imports_from
- `test_primary_low_order_a.py` → `Unresolved reference test_order_audit_lifecycle_contracts`  [AMBIGUOUS]
  engine/tests/unit/test_primary_low_order_a.py · relation: imports_from
- `test_primary_low_order_a.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_primary_low_order_a.py · relation: imports_from
- `test_regime_output_determinism.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports
- `test_regime_output_determinism.py` → `Unresolved reference os`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports
- `test_regime_output_determinism.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports_from
- `test_regime_output_determinism.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports
- `test_regime_output_determinism.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports
- `test_regime_output_determinism.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports
- `test_regime_output_determinism.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_regime_output_determinism.py · relation: imports_from
- `test_removed_setup_contract.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_removed_setup_contract.py · relation: imports
- `test_removed_setup_contract.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_removed_setup_contract.py · relation: imports
- `test_removed_setup_contract.py` → `Unresolved reference test_live_pipeline_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_removed_setup_contract.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference a_zone_detector`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference itertools`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports
- `test_stage_range_refactor.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference test_live_reaction_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stage_range_refactor.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_stage_range_refactor.py · relation: imports_from
- `test_stopall_dominance.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports_from
- `test_stopall_dominance.py` → `Unresolved reference lifecycle_engine`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports_from
- `test_stopall_dominance.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports_from
- `test_stopall_dominance.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports
- `test_stopall_dominance.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports_from
- `test_stopall_dominance.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports
- `test_stopall_dominance.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_stopall_dominance.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference reaction_engine`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports
- `test_trend_context.py` → `Unresolved reference test_bullish_trend_start`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_context.py` → `Unresolved reference trading_pipeline`  [AMBIGUOUS]
  engine/tests/unit/test_trend_context.py · relation: imports_from
- `test_trend_transition.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  engine/tests/unit/test_trend_transition.py · relation: imports_from
- `test_trend_transition.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_trend_transition.py · relation: imports_from
- `test_trend_transition.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/unit/test_trend_transition.py · relation: imports_from
- `test_trend_transition.py` → `Unresolved reference sys`  [AMBIGUOUS]
  engine/tests/unit/test_trend_transition.py · relation: imports
- `test_trend_transition.py` → `Unresolved reference test_pl_ph_detector`  [AMBIGUOUS]
  engine/tests/unit/test_trend_transition.py · relation: imports_from
- `test_true_false.py` → `Unresolved reference copy`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports_from
- `test_true_false.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports_from
- `test_true_false.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports_from
- `test_true_false.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports
- `test_true_false.py` → `Unresolved reference pytest`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports
- `test_true_false.py` → `Unresolved reference test_live_pipeline_continuation`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports_from
- `test_true_false.py` → `Unresolved reference types`  [AMBIGUOUS]
  engine/tests/unit/test_true_false.py · relation: imports_from
- `verify_order_b_raw.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  engine/tests/verification/verify_order_b_raw.py · relation: imports
- `verify_order_b_raw.py` → `Unresolved reference bisect`  [AMBIGUOUS]
  engine/tests/verification/verify_order_b_raw.py · relation: imports_from
- `verify_order_b_raw.py` → `Unresolved reference decimal`  [AMBIGUOUS]
  engine/tests/verification/verify_order_b_raw.py · relation: imports_from
- `verify_order_b_raw.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/verification/verify_order_b_raw.py · relation: imports
- `verify_order_b_raw.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/verification/verify_order_b_raw.py · relation: imports_from
- `verify_order_references.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  engine/tests/verification/verify_order_references.py · relation: imports
- `verify_order_references.py` → `Unresolved reference json`  [AMBIGUOUS]
  engine/tests/verification/verify_order_references.py · relation: imports
- `verify_order_references.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  engine/tests/verification/verify_order_references.py · relation: imports_from
- `verify_order_references.py` → `Unresolved reference re`  [AMBIGUOUS]
  engine/tests/verification/verify_order_references.py · relation: imports
- `anti_drift.py` → `Unresolved reference argparse`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference dataclasses`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports_from
- `anti_drift.py` → `Unresolved reference datetime`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports_from
- `anti_drift.py` → `Unresolved reference json`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference os`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports_from
- `anti_drift.py` → `Unresolved reference re`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference sys`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference typing`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports_from
- `anti_drift.py` → `Unresolved reference unicodedata`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports
- `anti_drift.py` → `Unresolved reference urllib_parse`  [AMBIGUOUS]
  scripts/verification/anti_drift.py · relation: imports_from
- `test_anti_drift.py` → `Unresolved reference hashlib`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference importlib_util`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference json`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference pathlib`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports_from
- `test_anti_drift.py` → `Unresolved reference posixpath`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference subprocess`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference sys`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference tempfile`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports
- `test_anti_drift.py` → `Unresolved reference unittest`  [AMBIGUOUS]
  scripts/verification/test_anti_drift.py · relation: imports

## Knowledge Gaps
- **244 isolated node(s):** `name`, `version`, `description`, `private`, `dev` (+239 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

- How does the RAW resource store record a candle publication and recover it during initialization?
- Which code paths share the outbound HTTP provider dispatcher?
- How do the Chart and manual review entry points connect to their application modules?
