---
title: TradingBot Local State
document_role: reference
lifecycle: maintained
owner: local-state
scope:
  - runtime-state
  - persistence
  - sessions
  - cache
  - raw
last_modified_at: 2026-12-20T15:34:54+03:30
---

# TradingBot Local State

## 1. Purpose and boundary

This document owns the operational classification of TradingBot local state:

> What local/runtime/persistent state exists, who owns it, how persistent is it, and how can it be handled safely?

Use root [`AGENTS.md`](../../../AGENTS.md) for project authority and safety, [Documentation Governance](../documentation-governance.md) for document lifecycle/ownership, [Technical Architecture](../architecture/technical-architecture.md) for subsystem boundaries, [UI/UX Reference](../architecture/ui-ux-reference.md) for interaction behavior, [Testing](../development/testing.md) for RAW/regression procedure, and [Repository Integrity](../verification/repository-integrity.md) for Git/tracking policy.

This document does not redefine trading semantics, UI behavior, test methodology, release mechanics, or repository tracking rules.

## 2. Current local-state model

TradingBot has more than one kind of local state. Classify an artifact by its owner, purpose, lifecycle, persistence, rebuildability, evidence value, sensitivity, and current runtime use before deciding how to handle it.

| State class | Current owner | Persistence | Rebuildability / recovery | Cleanup rule |
| --- | --- | --- | --- | --- |
| Dedicated filesystem state | Chart/Vite/FARAZ integration | Machine-local, under the Chart-owned state root | Depends on the child category | Never delete the whole state root by category name alone |
| Browser workspace/preferences | Chart | Browser-local persistent state | Some preferences can be recreated; user work may not be reconstructable exactly | Clear only through a scoped user/maintenance action |
| Workstation preferences and bookmarks | Chart/Vite | Filesystem state with browser fallback | User-authored preferences follow the workstation across restarts | Preserve during calculation-cache maintenance |
| Saved drawings/templates | Chart | Persistent filesystem/browser state | User-created; not assumed rebuildable | Preserve unless deletion is explicitly requested and scoped |
| Advanced Alert rules | Chart and workstation preferences | Persistent preferences, with browser fallback | Saved rule definitions and their activation timestamps persist. Enabling or saving an enabled rule starts a new active interval. The local server owns in-memory sequence progress and activation frontiers for enabled rules within each scoped cache. | Preserve as user-authored rules |
| Advanced Alert trigger log | Local cache `advanced-alert-events.ndjson` and Chart browser storage | Persistent server occurrence records with browser synchronization | One log record per rule, selected cache and matched event identities. Trigger-time settings, message, activation timestamp when available, exact matched event candle timestamps, source timestamps and recording time are retained with each observation. Browser storage preserves dismissal state independently of the server log. Earlier browser-local logs remain available. | Preserve as observed trigger history |
| Price alert rules | Chart | Browser storage per chart ID and origin | Includes notification preferences and most recent trigger | Preserve as user-authored rules |
| Forex news cache | Local calendar service | Filesystem cache under the resolved state root | Refreshes from the weekly feed and supplies the last saved calendar offline | Use the cache controls to inspect usage and check the active removal scope |
| Chart screenshots | Local Chart server | PNG files under `QG chart workstation` in the launcher user's Windows Pictures folder, including redirected locations | User-created captures arranged by Tehran date | Preserve as user exports |
| Calculation results and reports | Vite/Chart integration | Latest successful result per cache ID, saved report snapshots, and bounded in-memory report history | A saved result can be displayed directly. Live recovery validates the current inputs and Source. | Use Project cache to delete selected results |
| FARAZ authentication/session | FARAZ integration | Persistent secret-sensitive state | Normally reacquired by authentication, not reconstructed from public project data | Treat as credentials; never commit, report, or copy casually |
| FARAZ acquisition temporary output | FARAZ integration | Ephemeral filesystem state | Recreated by the acquisition workflow | Remove only when no active job or unpublished result depends on it |
| Vite/process coordination state | Vite/local server | Process-local ephemeral state | Recreated on process start | Ends with the owning process unless explicitly persisted elsewhere |
| Engine calculation state | Engine | Process/in-memory calculation state | Recomputed from authoritative inputs | Do not describe it as persistent unless Current Source introduces persistence |
| RAW market data and sidecars | Chart/FARAZ data owner; used as verification evidence | Persistent | Not assumed reproducible from local Source | Preserve as immutable evidence; never edit to make a test pass |
| Verification/archive evidence | Engineering verification/archive owners | Persistent evidence | Often not reproducible exactly | Preserve according to evidence lifecycle; not ordinary runtime cache |
| Logs/diagnostics | Producing subsystem | Runtime or generated evidence | Varies | Classify sensitivity/evidence value before removal; no retention period is implied |

The categories above are conceptual. Discover Current concrete paths and producers from live Source/configuration instead of maintaining an exhaustive filename inventory here.

## 3. Dedicated filesystem state root

The Current resolver owns one Chart state subtree inside the project checkout. Its default is:

`apps/chart/state`

A configured `TRADINGBOT_LOCAL_STATE_ROOT` is accepted only when it resolves to that dedicated subtree or a descendant; the resolver also checks the physical path so a junction/symlink cannot redirect state outside the allowed owner boundary.

The Current resolver exposes conceptual children for:

- RAW data;
- persistent cache/state;
- secret-sensitive state;
- temporary state.

The launcher and Vite/server use the same resolver. This is an operational ownership contract, not permission to treat every child as equivalent or disposable.

Do not relocate or create a second state root by documentation convention. If the resolver/storage contract changes, update this document from Current Source.

## 4. Chart and browser state

Chart owns user-facing workspace persistence. Current Source uses browser persistence for state such as workspace selection, preferences, review/UI state, and feature-specific state. Current Source also supports browser cache/IndexedDB layers for indicator-related data and scoped clearing.

Filesystem persistence under the Chart cache owner currently includes durable concepts such as:

- drawings;
- saved indicator report snapshots;
- indicator templates;
- workstation preferences and dataset bookmarks;
- the last successful Forex Factory calendar and its accumulated recent history.

The local server writes workstation preferences to `cache/workspace-preferences.json` under the configured Chart state root. Chart uses `GET /api/workspace-preferences` to restore the settings and `PATCH /api/workspace-preferences` to persist individual changes. Each write atomically replaces the preference file. When the launcher verifies a newer production release, it caches the version pair and revision in `cache/launcher-release-status.json` until the installation version changes or the known release is no longer available. Browser storage supplies the fallback. Pending edits replay on workspace load and after a healthy launcher check when a preference write loses its connection.

Indicator appearance controls use workstation defaults. Calculation ranges, Real-time Chart settings and RAW bookmarks are keyed by permanent chart ID. A RAW filename change during acquisition or append retains the same identity. A candle request that races a rename can retry with the replacement descriptor for that chart. RAW publication retries brief file locks after restoring the staged files and rechecking the original revision. The prior workstation Real-time Chart setting remains the fallback for charts without saved settings. Drawing defaults, toolbar location, and tool order are workstation preferences. The calculation cache and drawing files retain their separate storage scopes. The local Error log journal stores browser, Engine and server errors. Warnings appear in the browser console through browser diagnostics and the runtime status response. Chart shows the launcher-disconnected warning and reports it in the browser console only after more than five minutes of continuous local service failure. A successful health check resets the outage timer. The browser keeps preference edits pending during an outage and sends them when the local API responds again. The journal API and browser view exclude legacy warning and launcher-disconnect records. They remain on disk until the journal is cleared. The journal reloads after a server restart. Browser storage retains unsent errors until the server acknowledges them. Calculation Report request failures retain the HTTP status, route, and stack in that queue. The report page displays server-supplied error text as plain text and sanitizes rendered report markup before inserting it into the live document. The queued diagnostic derives its message from the HTTP status. The report treats the recognized `NO_SAVED_CALCULATION` response as a waiting state during Live refresh.

Concurrent browser requests to reload the Error log share one operation. Reads and pending diagnostic writes retry a temporary network failure once. A write retry uses the same diagnostic ID so the server can acknowledge it without adding a duplicate. The Chart queues errors locally during a launcher outage and retries after reconnecting. Launcher recovery appends to the existing journal. A partial trailing record cannot absorb records from the restarted process. The launcher logs observed Internet connectivity changes and plays one loss tone after two continuous minutes offline. If the loss tone played, a separate tone reports reconnection.

Live RAW writes flush the staged candle file and sidecar before recording the pending publication. On startup, the RAW store completes an interrupted publication when the staged or installed files match its recorded digest and identity. A committed append keeps its new filename and supersedes the verified prior file. A history repair keeps its filename and matching sidecar. Unrecognized or conflicting files are left in place for inspection.

A sharing lock can defer a Live append, a history repair, or a verification-only sidecar update. Publication retries while the original revision is still current, with up to 3.575 seconds of backoff. If the lock outlasts the retry window, the chart keeps the last committed data and tries again at the next candle poll or verification retry.

`cache/forex-calendar.json` is the server copy of the last successful calendar. Chart also keeps a browser snapshot for use during local API outages. An upstream or local API interruption preserves the last calendar and marks it as saved. Chart requests a refresh when the local launcher connection returns. The calendar tab marks the refresh time and displays the events available within the weekly feed and accumulated history.

These categories have different recovery properties. Saved drawings and templates can contain user-created state and are not presumed reproducible. Saved calculation results are report snapshots tied to their original input and Source. Apply and Live updates compute a fresh result from RAW.

Do not duplicate detailed interaction semantics here. Use [UI/UX Reference](../architecture/ui-ux-reference.md).

## 5. Vite/local-server state

Vite/local-server owns orchestration state required while the workstation runs, including in-memory request/progress coordination and short-lived runtime metadata.

Process-local maps, channels, subprocess coordination, and similar transient structures are not persisted operational state merely because they influence a request.

The server also owns the persistent calculation/drawing/template storage boundary assigned to the Chart state root. Persistent filesystem state and process memory must not be conflated.

The indicator-calculations directory stores independent results by chart identity, display timeframe, and cache ID. A Live publication atomically replaces the last successful result for its ID together with RAW and calculation provenance. New tabs and reloaded charts default to the latest successful result for their chart and display timeframe. Each saved cache and explicitly saved Manual Review report survives a server restart. Project cache stores names by stable calculation ID inside the calculation cache directory, independent of Live revisions. Unopened previous Live revisions are retained in memory for a limited time. The saved calculation retains up to 1,000 Live timing summaries. Chart keeps the original Apply's Activity messages with the browser's most recent 25 calculation traces, each keyed by its report identity. A browser without that trace can still display the saved result and Live summaries. Saved real-time preferences use chart identity, with the previous workstation default available as a fallback. A tab can continue or pause its indicator without changing the active computation in another tab.

Generated build output and installed dependencies are rebuildable development artifacts, not workstation user state. Their Git/release classification belongs to [Repository Integrity](../verification/repository-integrity.md) and the release subsystem.

## 6. FARAZ authentication and session state

FARAZ integration owns authentication/session lifecycle.

Current Source stores the reusable session in the dedicated secret owner. The Current writer uses an editable clear-text session format; legacy Windows DPAPI material can be migrated into that format. The session can contain cookies, access credentials, browser storage state, and captured endpoint metadata.

Therefore the entire FARAZ session artifact is **secret-sensitive**, regardless of filename or legacy naming.

Never copy actual credentials, cookies, tokens, session identifiers, browser storage values, or private profile data into:

- Git;
- maintained documentation;
- tests or fixtures;
- logs/reports without safe redaction;
- delivered artifacts;
- commit messages;
- release metadata.

An explicit FARAZ sign-in opens a fresh browser session. TradingBot retains the existing session file while sign-in is pending and replaces it only after FARAZ authenticates the new browser session. If the file changes or is removed during sign-in, the pending capture cannot overwrite it.

A logout/session-clear action may remove the saved session. Expiry or invalidation is an authentication lifecycle event, not evidence that unrelated local state is disposable.

The FARAZ Exporter provides user-selected transfer on the local workstation. Export copies the verified session JSON byte-for-byte to the selected destination. The resulting file carries the same credentials as the original and belongs in private storage. Import checks the current clear-text format, limits browser state to FARAZ, and verifies the candidate with FARAZ before saving it in the secret directory. Imports require an empty session slot. When a browser sign-in is pending, a successful import closes the waiting browser after saving. If sign-in saves a session first, the import leaves that session in place. The transfer route accepts same-origin browser requests over loopback and sends the export with caching disabled.

Passive status sharing is an in-memory feature of the current server. Its result is tied to the current session file identity and expires. The shared response is distinct from the stored credential/session file. [Technical Architecture](../architecture/technical-architecture.md)

## 7. FARAZ acquisition state and RAW publication

FARAZ acquisition uses process-local job/browser state while work is active and a dedicated temporary area for unpublished export material. Temporary payloads exist to support safe validation/publication and may be required until the owning operation completes.

Validated market data is published into the RAW owner and accompanied by metadata where the current store requires it. Once published as RAW evidence, it is no longer temporary acquisition state.

Do not use a temporary-file suffix as proof that deletion is safe while an owning process may still depend on it.

## 8. Engine transient calculation state

Current Engine production Source is calculation-oriented and does not establish an Engine-owned persistent filesystem store. Calculation ledgers, indexes, caches, stage state, and reconciliation state are process/in-memory implementation state unless Current Source explicitly persists them.

An in-memory optimization cache is not an operational datastore and is not authority. Engine truth remains the authoritative calculation/state structures defined by Current Source.

If future Engine Source introduces persistence, update this document only when the ownership/lifecycle contract materially changes.

## 9. RAW data policy

RAW is authoritative market evidence, not disposable cache.

Rules:

- never modify RAW to make an output or test pass;
- never silently normalize or rewrite evidence during cleanup;
- never delete RAW merely because it is untracked, ignored, old, generated-looking, or duplicated-looking;
- overlapping datasets may legitimately coexist;
- discover current datasets dynamically;
- when event order matters, use the finest authoritative RAW chronology according to [Testing](../development/testing.md);
- preserve original evidence when a malformed input is discovered; corrections belong in separate explicit fixtures/evidence where appropriate.

Current repository policy may intentionally track curated baseline RAW while ordinary machine-local RAW remains excluded. That tracking distinction does not change RAW's evidence semantics.

## 10. Cache policy

The App cache tab clears selected workstation layers. Browser actions address this site's cache, local storage, session storage, or IndexedDB. Project actions address calculation files, drawings and their browser fallback, indicator templates, applied settings, workstation preferences, the error journal, the FARAZ session, or FARAZ scratch files and response captures. The Applied settings action uses a scoped preference reset for Chart and indicator settings, live preferences, drawing defaults, news filters and per-chart viewport zoom. It preserves saved rules, bookmarks and the other cache layers. A reset identifier prevents edits queued before the reset from restoring old settings. The FARAZ temporary-file owner clears its generated file types only when no active job or pending coverage decision requires them. RAW datasets use the chart inventory's separate data controls.

Project cache displays file counts and stored bytes for server layers and measures browser data through the browser's storage APIs. The browser does not expose per-site HTTP cache bytes. IndexedDB size is shown as an estimate when the browser exposes it. The Forex calendar is listed for visibility and its server copy is retained by the calendar service.

“Cache” is a lifecycle claim that must be proven, not inferred from a filename.

For every cache class determine:

1. owner;
2. authoritative source of truth;
3. complete invalidation context;
4. whether it contains user-created state;
5. whether it can be rebuilt exactly;
6. whether it is currently in use;
7. whether it has verification/evidence value;
8. Git/release classification from the owning policy.

The Current Chart cache subtree is intentionally mixed: the calculation directory contains review snapshots and drawings or templates can contain durable user-created state. A blanket cache-directory deletion is therefore unsafe.

Browser storage, browser Cache Storage, and IndexedDB also require scoped ownership-aware clearing. Use the application's supported clear behavior where applicable instead of deleting unrelated browser data.

## 11. Temporary files, runtime artifacts, and logs

Temporary state can include unpublished acquisition payloads, process/intermediate files, lock/process artifacts, and validation residue. It is safe to remove only after the owning process has stopped or released it and after confirming no unique user/evidence value remains.

Current project evidence does not establish one universal log-retention policy. Do not invent a retention period.

The workstation error journal persists in local state and can be reopened after the local server restarts. The browser keeps an outbox for diagnostics waiting on acknowledgment. Ordinary warnings and transient, recovered status probes have their own presentation. Generic API failures retain request details in the browser console. The local outbox records the failure category, time and HTTP status when available. Server request IDs correlate console details with the server journal. If removing diagnostic history, use the scoped journal operation rather than clearing all workstation caches.

Diagnostics can contain request/response or operational context. Treat diagnostic output as potentially sensitive until reviewed; redact secret values before retaining, reporting, or delivering it.

## 12. Secret handling

Secret-sensitive state includes FARAZ authentication/session material and any future credential-bearing local state.

Minimum handling contract:

- keep it under the Current secret owner;
- do not stage or commit it;
- do not expose values in terminal/chat/report output;
- do not copy it into fixtures or verification bundles;
- do not include it in normal source/release packages;
- remove temporary secret copies after the owning operation when safe;
- if backup is explicitly required, protect it as credential material rather than ordinary project data.

A file being inside the repository directory does not make it repository content.

## 13. Backup and recovery

No formal project-wide backup mechanism for all local state is established by Current Source/documentation. Recovery therefore depends on state class:

- **Tracked repository content:** recover through Git according to repository/release policy.
- **User-created Chart state:** drawings/templates/browser state can be unique; preserve or back up deliberately before destructive maintenance.
- **RAW evidence:** preserve independently when it is unique or needed for regression; do not rely on reacquisition as guaranteed recovery.
- **Calculation reports:** retain a report when it records evidence that cannot be reproduced exactly. A fresh result requires its authoritative inputs and the applicable calculation contract.
- **FARAZ session:** normally recover by authenticating again; do not treat copying a clear-text session as a normal backup strategy.
- **Verification/archive evidence:** preserve when it records a non-reproducible execution or provenance fact.
- **Temporary/process state:** normally recreated by the owning workflow after a clean restart, once no unpublished result depends on it.

Do not claim a recovery guarantee that the owning subsystem does not implement.

## 14. Git expectations

Git classification is owned by [Repository Integrity](../verification/repository-integrity.md), not by this document.

Operationally:

- machine-local cache, secret, temporary state, and ordinary acquired RAW are excluded by Current repository policy;
- curated baseline RAW may be intentionally tracked as reproducibility evidence;
- browser-origin state is outside the Git index entirely;
- ignored, untracked, generated, old, or cache-like does **not** mean disposable.

Always determine actual index/ignore state from live Git before staging or cleanup.

## 15. Conservative cleanup gate

Before deleting any local artifact answer all of the following:

- Who owns it?
- Is it persistent or ephemeral?
- Is a process currently using it?
- Is it user-created?
- Is it secret-sensitive?
- Is it authoritative RAW or verification evidence?
- Is it tracked, ignored, or merely untracked?
- Can it be rebuilt exactly, and from what?
- Would deletion invalidate a saved workspace, session, calculation, or audit trail?
- Has any required backup/recovery step been completed?

Never infer:

`untracked = disposable`  
`ignored = disposable`  
`generated = disposable`  
`old = disposable`  
`cache = disposable`

Phase/documentation work must describe cleanup safety; it must not perform broad cleanup.

## 16. Operational discovery procedure

When local-state handling is part of a task:

1. resolve the live project root;
2. inspect the Current state resolver/startup configuration;
3. identify browser-local versus filesystem versus process-local state;
4. inspect the owning Source before classifying persistence;
5. inspect actual Git state separately;
6. protect secrets from output;
7. classify RAW/evidence before any deletion or migration;
8. use the smallest owner-supported mutation;
9. verify the resulting state without exposing sensitive values.

## 17. Acceptance scenarios

This document remains valid when:

- a new cache is added — ownership/rebuildability must be established before deletion;
- an unknown untracked file appears — untracked status alone never authorizes deletion;
- a new authentication artifact appears — it remains secret-sensitive and non-committable until classified;
- RAW is required for regression — it remains immutable evidence;
- a file named “cache” contains unique state — unique/user evidence wins over the name;
- Engine creates temporary calculation state — it remains distinct from persistent local state;
- workspace persistence implementation changes — this document changes only if ownership/lifecycle materially changes.

## 18. Review triggers

Review this document when any of these durable contracts changes:

- local-state root or containment policy;
- subsystem ownership of persistent state;
- session/secret persistence model;
- Chart workspace persistence ownership;
- RAW ownership/lifecycle;
- cache rebuildability/invalidation contract;
- backup/recovery contract;
- cleanup-safety policy.

Do not rewrite it merely because filenames, dataset counts, cache entries, Source hashes, versions, or Git HEAD change.
