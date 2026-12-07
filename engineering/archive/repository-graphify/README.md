---
title: TradingBot Graphify Archive Navigation
document_role: reference
lifecycle: maintained
owner: generated-evidence-navigation
last_modified_at: 2026-12-07T16:56:27+03:30
---

# TradingBot Graphify artifacts

This directory holds the current repository graph and the dated runs used as historical evidence. The active graph was rebuilt from the live checkout on 2026-12-07. It covers the Chart and server, FARAZ, Engine, tests, tooling, governance, and project documentation. For the input commit, local working-tree coverage, extraction method, and limits, see the [graph report](GRAPH_REPORT.md).

| File | Purpose |
| --- | --- |
| [graph.html](graph.html) | Interactive search and community navigation. The viewer loads its integrity-pinned visualization library from a CDN. |
| [graph.json](graph.json) | Directed Graphify node-link data and source locations. |
| [GRAPH_HEALTH.md](GRAPH_HEALTH.md) and [graph-health.json](graph-health.json) | Extraction diagnostics, verification, benchmark, and output hashes. |
| [full-file-inventory.json](full-file-inventory.json) and [manifest.json](manifest.json) | Git-visible file inventory and the portable Graphify change-detection baseline. |
| [Community labels](.graphify_labels.json) and [cost.json](cost.json) | Community names and available token accounting. |

Run this query from the repository root:

```powershell
graphify query "recoverRawPublications" --graph "engineering/archive/repository-graphify/graph.json"
```

[Root AGENTS.md](../../../AGENTS.md) governs Graphify authorization. The current [repository integrity procedure](../../docs/verification/repository-integrity.md) defines how to use generated evidence. Verify important relationships directly against maintained documentation and live Source.

## Historical evidence

- [2026-10-04 repository snapshot](snapshots/rebuild-2026-10-04_032629/README.md) includes the previous graph, scope, reproduction scripts, and specialist reports under [reports](snapshots/rebuild-2026-10-04_032629/reports/).
- [Dated snapshots](snapshots/), [2026-09-23 rebuild](rebuild-2026-09-23/README.md), and [2026-09-19 rebuild](rebuild-2026-09-19/README.md) retain earlier executions.
- [2026-09 cleanup record](CLEANUP_REPORT.md) and [historical Engine audit](engine-audit-evidence.md) preserve earlier findings.
