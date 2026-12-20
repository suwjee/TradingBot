---
title: TradingBot
document_role: reference
lifecycle: maintained
owner: project-navigation
last_modified_at: 2026-12-21T00:43:23+03:30
---

# TradingBot

TradingBot is a Windows candlestick workstation for inspecting market history, drawing on charts, running indicators, and opening calculation reports. It can acquire candles from FARAZ and continue an applied indicator as confirmed candles arrive. The browser shows the chart and results. The local Vite server coordinates RAW files and calculation requests. The Python Engine owns trading calculations.

## Project ownership

| Owner | Responsibility |
| --- | --- |
| `apps/chart/` | Browser application, local HTTP/SSE server, application state and chart tests |
| `engine/` | Calculation bridge, stage owners, current exact-source references and local Engine verification |
| `scripts/` | Workstation startup, GitHub release tooling, and repository verification |
| `engineering/` | Maintained documentation, historical archives and verification evidence |
| `GPT_bot/` | Portable AI task instructions for sessions with a partial project view |

## Install and start

Double-click [`scripts/launcher.bat`](../scripts/launcher.bat) on Windows, or run the PowerShell launcher directly. On Windows, the launcher opens Chart in the default browser after the HTTP readiness check passes. The dashboard header shows the Chart PID and uptime. Below activity, Network shows the local URL and active IPv4 adapters. Resources samples CPU and resident RAM for the launcher, Chart server, and its workers every three seconds. The panels sit side by side in wide terminals and use a stacked or compact layout in smaller windows. Press **D** for service status, releases and commit IDs, project paths, network endpoints, resource readings, and environment checks. Details supports **Up / Down**, **Page Up / Page Down**, and **Home / End**. Outside Details, **End** follows live activity and **E** filters warnings and errors.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

Use `pwsh -NoProfile -File ./scripts/start.ps1` with PowerShell 7 on Linux. Press **C** to copy the actual local address, **H** to open Health, **R** to restart Chart, or **Q / Ctrl+C** to quit. Use **K** to list or stop selected launcher instances. A second launcher for the same checkout lets you keep the existing PID or replace it. The server prefers port 5173, and browser storage is specific to the URL origin.

The launcher starts Chart offline when the required runtimes and packages are installed. After Chart responds over HTTP, the launcher probes internet reachability every three seconds. It checks the published `production` revision in the background on connection and repeats the check every five minutes while the launcher is open and online.

After startup, the launcher restarts an exited Chart service on its original port. The local HTTP watchdog also restarts Chart after at least 30 seconds of continuous failed health checks. A supervisor restarts the launcher itself if it exits unexpectedly. Open Chart tabs reconnect to the same address, and old and new errors stay in the local journal. Press **Q** or **Ctrl+C** for an intentional stop. Internet loss plays one tone after two continuous minutes offline.

An available update appears in Activity and highlights the GitHub version in bold red with a warning icon. Press **Esc** to dismiss that release's warning. In an extracted GitHub production release ZIP, **U** reads the installed version from `readme.md` and checks the published version over HTTPS. The launcher checks both tagged archives before applying source changes and restarting Chart in the same terminal. Git, GitHub CLI, and a `.git` directory are unnecessary on the workstation. If installed source differs from the tagged release, the launcher defers the update and preserves the local files. Workstation state stays in place. Development checkouts identify the newest local release whose recorded source commit is in the working branch history, and compare it with production. An up-to-date development checkout reports its synchronized release. A newer production release requires a Git synchronization of the development checkout. Chart displays a red update notice with the installed and published versions. Closing it dismisses that release until the page reloads.

Chart listens on all network interfaces by default, using IPv4 and IPv6 when the host supports dual-stack binding. Use `-Console` for plain, scrollable output, `-Loopback` to restrict Chart to this computer, or `-SkipUpdateCheck` to start without checking the published production version. On Windows, the launcher opens the dashboard at 132 columns by 36 rows when the current window is smaller and Windows Terminal is available. Use `-CurrentWindow` to keep the current window size. The dashboard redraws when the window is resized.

Startup shows numbered dependency checks and installer output in Activity before entering the main dashboard. On Windows, WinGet can provision supported Node.js, npm, and Python during setup. App Installer must be available, and Windows may ask for administrator approval. Python package repair uses a project-local virtual environment. Chart packages are restored from the npm lockfile when needed. On Linux, install the host runtimes before starting the launcher.

Press **H** to open Dependencies and Project checks. On Windows, WinGet is the first row. Rows begin grey and turn green on success, yellow for available upgrades, or red on failure. The project section checks Chart HTTP, the runtime, candle inventory and workspace preferences APIs, the Calculation Report page, the Engine entry points, local state, internet connectivity and the published release. Health looks for available tool and Python package upgrades only while Health is open and internet access is available. Press **U** within Health to apply supported WinGet upgrades and project Python updates, or restore Chart dependencies to the project's locked versions. The launcher logs each step in Activity and restarts Chart after maintenance. Tools outside the supported installation channels are maintained through their own package manager.

For manual development on the local computer, use Node.js 20.19 or newer in the 20.x line, or Node.js 22.12 or newer. Use Python 3.12 or newer.

```powershell
python -m pip install orjson tzdata
Set-Location apps/chart
npm.cmd ci --include=dev
npm.cmd run dev -- --host 127.0.0.1 --configLoader native
```

If `python` resolves to a Windows Store alias, install dependencies with `py -m pip install orjson tzdata` and set `$env:TRADINGBOT_PYTHON = (& py -c 'import sys; print(sys.executable)').Trim()` before running the Chart development command. Build with `npm.cmd run build` from `apps/chart`. Generated output stays inside the project.

## Workstation workflows

- Open a RAW file in Chart, choose a display timeframe, and add drawings or apply an indicator to the full chart or a selected range.
- Use **Apply** for a fresh calculation. The server pauses RAW updates for that chart across tabs until the last overlapping Apply finishes.
- Use **Real-time Chart** to acquire confirmed candles. Enable **Live calculation** to continue an applied indicator. Live checks the previous history before reusing its work. Corrections can require a rebuild. If more candles arrive during calculation, the next update can include several candles.
- Open **Project cache** to resume a saved calculation under its existing ID or remove selected caches. Apply and Live share three calculation slots by default. Set `TRADINGBOT_MAX_ENGINE_CONCURRENCY` to an integer from `1` to `8` before launch to change the limit.
- Open Calculation Report from a completed calculation to inspect or export the saved report separately from the active Chart.
- Use FARAZ to sign in, acquire candle history and resolve source-coverage decisions.
- Use **Price alerts** for incoming RAW closes. In **Advanced Alert**, choose a chart and calculation cache for an ordered sequence. An enabled rule monitors that cache while the local server runs, even with the Chart tab closed. Saving an enabled rule or turning it back on starts a fresh interval. Only event candles strictly after activation qualify. The Rule log keeps earlier matches and shows each step's event candle in Tehran time.
- Open Cooking to run a text strategy on the active RAW resource. Use the calendar, Health and Project cache panels for Forex news, local errors and cached data. [Workstation controls and behavior](../engineering/docs/architecture/ui-ux-reference.md)

In dev mode, saving a stylesheet or an indicator-renderer module updates the open chart. Saving a watched Python calculation file refreshes an already-applied indicator for its selected chart and range. The tab stays open when a change requires loading a new interface shell. The chart displays a notification for such changes. Dev mode polls the UI and active Python sources every 1,500 ms by default. Set `TRADINGBOT_VITE_POLLING=false` before starting Vite to disable this check, or set `TRADINGBOT_VITE_POLL_INTERVAL_MS` to adjust it with a 500 ms minimum.

## Local data

The default Chart state root is `apps/chart/state`. RAW and sidecars use `data/raw/`, drawings and saved reports and templates use `cache/`, FARAZ authentication uses `secret/`, and temporary files use `tmp/`. Set `TRADINGBOT_LOCAL_STATE_ROOT` to a descendant of this state root to isolate a workstation run or test. The launcher and server both enforce that boundary.

Git and release rules exclude machine-local state, credentials, installed dependencies, and fresh build output. Curated baseline data and classified engineering evidence can be tracked by the main branch. [Local State](../engineering/docs/operations/local-state.md)

## Verify and publish

Run `npm.cmd test` from `apps/chart` for Chart unit checks. Discover the appropriate integration, browser, Engine and repository checks in [Testing](../engineering/docs/development/testing.md).

The Git Manager entry point is `scripts\git\git.bat`. The maintained workflow validates candidates for `main` and the runtime-only `production` branch before publishing a tag and GitHub Release. [Release Operations](../scripts/git/README.md)

## Documentation

The [v2.21.3 engineering record](../engineering/verification/history/release-v2.21.3-2026-12-21.md) separates cold Apply, Live startup, single updates and catch-up. Chart delivery also depends on the local queue, transport and browser.

For AI-assisted work, start with the [portable project instruction library](../engineering/docs/ai/README.md), usable from any development checkout and supported chat/coding assistant. It includes the necessary procedures and project decisions without depending on a previous assistant account.

Start with the [Engineering Documentation index](../engineering/docs/README.md) and [root operating contract](../AGENTS.md). Trading semantics are maintained through the Intelligence Plugin, canonical Knowledge Vault, and accepted Algorithm References. The [historical migration record](../engineering/verification/history/single-root-migration.md) preserves the transition to the present directory layout.
