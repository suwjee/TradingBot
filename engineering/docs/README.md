---
title: TradingBot Engineering Documentation
document_role: reference
lifecycle: maintained
owner: documentation
last_modified_at: 2026-12-21T00:43:23+03:30
---

# Engineering documentation

For Codex, Claude, Gemini, Copilot, Cursor, Windsurf, Cline, Roo Code or a portable chat-based assistant, begin at the [AI instruction library](ai/README.md). It contains shared project instructions, commands, domain retrieval and mirroring, user-established decisions, and the historical instruction archive.

This directory is the maintained documentation entry point. Root [`AGENTS.md`](../../AGENTS.md) governs project authority and safety; [Documentation Governance](documentation-governance.md) governs document classification, lifecycle, ownership, placement, duplication, archiving, generated-material policy, and maintenance triggers.

| Responsibility | Current maintained owner / navigation |
| --- | --- |
| Documentation governance | [Documentation Governance](documentation-governance.md) |
| AI-assisted work | [Root project instructions](../../AGENTS.md), [AI engineering workflow](ai/engineering-workflow.md), [Gemini entry point](../../GEMINI.md), [Portable task protocol](../../GPT_bot/TradingBot_AI_Operating_Protocol.md) |
| Architecture | [Technical Architecture](architecture/technical-architecture.md), [UI/UX Reference](architecture/ui-ux-reference.md) |
| Source/reference engineering | [Algorithm Reference Maintenance](development/algorithm-reference-maintenance.md), [Zero-Difference Refactor](development/zero-difference-refactor.md) |
| Android planning and APK build | [راهنمای مهندسی ساخت APK](development/android-apk-guide.fa.md) |
| Testing / verification | [Project Test Map](development/project-test-map.md), [Testing](development/testing.md), [Repository Integrity](verification/repository-integrity.md) |
| Operations and publication | [Local State](operations/local-state.md), [Release Operations](../../scripts/git/README.md) |

Historical documentation is preserved outside the maintained documentation surface under `engineering/archive/`. Historical verification/migration evidence is preserved under `engineering/verification/history/` or its associated dated evidence area. Historical and generated material is supporting evidence, not Current authority.

The [v2.21.3 engineering record](../verification/history/release-v2.21.3-2026-12-21.md) documents Apply and Live output parity, measured performance and its limits, alert activation and launcher version detection. Follow the [test map](development/project-test-map.md) to reproduce the comparison on a new candidate.

The [repository and documentation audit](../verification/history/documentation-audit-2026-12-13.md) records the December 13 review, including the scope of reference parity and the separate Vault cross-check. The [December 11 release engineering record](../verification/history/release-v2.20.0-2026-12-11.md) records the primary-structure corrections, calculation optimizations, and Chart changes shipped after v2.19.0.

The [archive index](../archive/README.md) locates superseded documentation. Use live Source, the architecture roadmap, and [repository integrity](verification/repository-integrity.md) for current repository investigation.

Use the [project README](../../.github/README.md) to install, launch, and navigate the workstation. For a behavioral question, choose the owning document above and verify implementation details in the current Source. Open a dated verification report to see the inputs, environment, and checks from that run.

[Algorithm Reference maintenance](development/algorithm-reference-maintenance.md#3-discover-the-current-reference-contract-first) explains how to discover and verify the accepted directional pair. The [primary-structure and T/F companion](../../engine/algorithms/TradingBot_Primary_Structures_and_True_False_Algorithm_Reference.md) covers PL, PH, MBL, alternating regimes and verdicts. The [position reference](../../engine/algorithms/TradingBot_Position_Algorithm_Reference.md) owns Buy/Sell setup and liquidity rules. Older directional position notes and the `engine/algorithms/NEW/` extracts remain dated evidence.
