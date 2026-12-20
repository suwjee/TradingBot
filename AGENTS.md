# TradingBot project instructions

**last_modified_at:** `2026-12-19T22:13:08+03:30`

Read this file and any nearer applicable `AGENTS.md` before substantial work. Start at the [engineering documentation index](engineering/docs/README.md) to find the owner of the affected contract. Use the [AI engineering workflow](engineering/docs/ai/engineering-workflow.md) for execution steps, including packages, detached workspaces, and documentation audits.

The maintained [portable AI instruction library](engineering/docs/ai/README.md) is required for project onboarding in any assistant. Follow its [project instructions](engineering/docs/ai/project-instructions.md), [knowledge and mirror procedure](engineering/docs/ai/knowledge-and-mirror.md), [command guide](engineering/docs/ai/commands-and-verification.md), and [user decision register](engineering/docs/ai/project-decisions.md) where applicable. They carry project-specific standing instructions independently of Codex or a prior account. Historical notes remain evidence under the authority order below.

## Authority and conflicts

1. Current explicit user instructions.
2. This contract and nearer applicable project instructions.
3. TradingBot Intelligence retrieval.
4. Normative TradingBot Knowledge Vault content.
5. Current accepted Algorithm References.
6. Live production Source and configuration as evidence of executable behavior.
7. Current tests, approved regression evidence, authoritative RAW, and reproducible runtime observations.
8. Historical and generated material, prior AI output, memory, and inference.

For intended trading behavior, start at the highest available semantic authority. For running behavior, trace the live Source, configuration and observed execution. Record material disagreements with the exact rule, implementation, direction and downstream effect. Resolve the decision before changing behavior or rewriting an accepted rule. Cite the available authority and state any retrieval or evidence limitation. Versions, hashes, timestamps and counts identify evidence.

## Establish the live working scope

- Resolve the repository root from Git and the current environment. Inspect the index, working tree and untracked paths. Preserve existing edits, staged files, additions, deletions, renames and private local state.
- Inventory the affected paths recursively and follow the current entry points, imports, configured paths, manifests, tests and runtime consumers. For substantial Engine work, inventory all of `engine/` and identify the current production closure, including dynamically loaded and newly added owners. Distinguish tests, documentation, archives and rebuildable output by role.
- Use current configuration and workflows to establish launch, test and release mechanics. Discover maintained and accepted material through its current owner and lifecycle. Use historical evidence for provenance and prior results.
- Prefer the live checkout. An explicitly designated archive or alternate checkout can establish the task baseline after checking identity, completeness and duplicate copies. Safely inspect the package before extraction. No archive filename or package step is universal.
- For requests to recover earlier TradingBot context, consult the local Codex continuity archive when available. Open `Codex-Continuity-2026-11-26/START-HERE.md` under the workstation user's home directory when present. Treat archived conversations as reference under the authority order above.

## Change the owning component

| Owner | Boundary |
| --- | --- |
| Chart | Browser interaction, workspaces, drawing, alert observation and presentation of finalized results. |
| Local Vite server | Local HTTP/SSE, RAW and cache coordination, validation, process orchestration and transport. |
| FARAZ integration | Provider authentication/session, acquisition, coverage and history integration. |
| Engine and Python bridge | Calculation, state and lifecycle, accepted objects, exact chronology, and finalized publications. |
| Launcher and release tooling | Local runtime setup, supervision and updates, and authorized Git/GitHub publication respectively. |

Use the [architecture reference](engineering/docs/architecture/technical-architecture.md) to follow adjacent owners. Resolve a discrepancy at the earliest wrong state using `Input/RAW → Source → transition → actual → expected → first difference → owner → correction → regression`. A presentation or transport change may fix its own representation and contract. Calculation decisions belong to their Engine owner.

Before semantic work, retrieve the canonical rules and relevant accepted references, then read the implementation and applicable RAW or tests. Apply a general rule with the authorized scope and directional symmetry or exception. Preserve exact Decimal semantics, strict/inclusive boundaries, finest authoritative chronology, stable identity, provenance, ordering, lifecycle and the public contract unless the approved behavior changes them. Known candles, symbols, filenames, fixture IDs and expected outputs are regression evidence. A coincident timestamp can carry distinct source, stop, confirmation and publication roles.

## Protect work and local data

- Use scoped edits. Do not reset, clean, stash, discard, restore over user edits, broadly delete, stage unrelated paths or rewrite history without explicit authorization.
- Treat RAW evidence as read-only for verification. Keep credentials, session material, tokens, private keys and secret state out of output, tests, logs, documents and releases. Use the [local-state guide](engineering/docs/operations/local-state.md) for isolated runtime work.
- Graphify artifacts are historical/generated evidence. Use the live Source for project analysis. A Graphify execution requires explicit approval for that execution.
- Check candidate classification for every changed path, including removals and renames. Update the release policy when a new ownership boundary requires it. Use [release operations](scripts/git/README.md). Push, tag, publish and release only with explicit authorization for the current task. Verify the resulting remote state and disclose partial publication.

## Verify and synchronize

- Discover the current test layout and run the narrowest material checks first. Expand for affected boundaries, directions, downstream output, real RAW chronology, runtime, performance and memory as the task requires. [Testing](engineering/docs/development/testing.md)
- For implementation-only refactors, capture a reproducible baseline, compare stable output exactly, and use comparable inputs and environments. Preserve Live continuation from a valid checkpoint and exact fresh-Apply parity at the same horizon. Check warm-append performance when this path changes. [Zero-difference refactor](engineering/docs/development/zero-difference-refactor.md#211-live-indicator-continuation-and-performance)
- Update affected maintained documentation and, where required and authorized, the accepted references and canonical knowledge. Keep creation provenance, stamp the actual edit completion with seconds and timezone offset, and verify links. Keep technical project content in English unless a localization deliverable is requested. User-facing replies may be in Persian. [Documentation governance](engineering/docs/documentation-governance.md)
- Review the final diff and report current evidence, coverage and limits. Use `PASS`, `FAIL`, `NOT RUN`, `INCOMPLETE` or `NOT APPLICABLE`. Report compilation, byte parity, bounded assertions, independent directional correctness, browser behavior and real-market verification at their actual scope. Prior results remain tied to their original evidence.
