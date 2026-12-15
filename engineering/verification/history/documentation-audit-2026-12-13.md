---
title: TradingBot repository and documentation audit
document_role: evidence
lifecycle: historical
owner: documentation
created_at: 2026-12-13T22:59:18+03:30
last_modified_at: 2026-12-13T23:01:02+03:30
---

# TradingBot repository and documentation audit

## Baseline and coverage

The audit started with a clean `main` working tree at `695ef33af3fe4af4767428251894db30e4fe3ff1`. The Git inventory contained 1,482 tracked paths and 203 documentation-shaped paths. The documentation inventory included Markdown, text records and other document extensions. It covered current guides, accepted references, assistant entry points, evidence, and generated and historical material. Historical observations remain tied to their original runs. The review used the live source tree and configuration for implementation claims. Generated Graphify paths were counted with the archive inventory.

| Area | Evidence inspected |
| --- | --- |
| Chart and presentation | Workstation HTML and browser entry, workspace routing, RAW selection and timeframe projection, drawings and overrides, market clock and news, both alert flows, Cooking editor, cache controls, and Manual Review. [UI/UX reference](../../docs/architecture/ui-ux-reference.md) |
| Local API, FARAZ, RAW, and Live | Route and method registration, status probes, provider acquisition, coverage and publication, calculation records and recovery, request and tab ownership, shared clock, and persisted preferences. [Technical architecture](../../docs/architecture/technical-architecture.md), [Local state](../../docs/operations/local-state.md) |
| Engine and algorithm references | Manual and Live bridge entry points, pipeline and dependency owners, directional references, primary and verdict reconstruction, Buy/Sell rules, liquidity, Cooking catalog and replay, and current fixtures. [Algorithm Reference maintenance](../../docs/development/algorithm-reference-maintenance.md) |
| Workstation and release | Batch and PowerShell startup, dependency setup, local restart and instance management, release policy, candidate snapshots, automation workflows, and analysis configuration. [Project README](../../../.github/README.md), [Release operations](../../../scripts/git/README.md) |
| AI and documentation | Root and nested instructions, Gemini entry point, portable assistant instructions, maintained engineering workflow, archived prompts, and documentation authority, navigation and lifecycle. [Root project instructions](../../../AGENTS.md), [Documentation governance](../../docs/documentation-governance.md) |

## Findings and disposition

- The root instructions and portable AI files repeated project policy and retained guidance from standalone package and release workflows. The root now owns the compact rules and points to one execution procedure. Gemini and the portable ChatGPT protocol describe their actual session boundaries and reuse the common owners. Earlier instruction bodies remain recoverable in Git history. Archived prompts with imperative wording carry an explicit navigation note.
- The current service distinguishes launcher health, browser recovery, network reachability, and provider health. The maintained guides now describe the browser's five-minute warning and the launcher's 30-second watchdog separately. They also locate Price alerts, Advanced Alert, Cooking, news, workspace preferences, and the respective controlling sources.
- The repository's directional pair retained current exact Python bytes and the Cooking catalog. The primary/verdict companion restored 27 files matching the checkout. Its prose now describes the actual reconstruction scope. Cooking and the rest of the workstation are outside that companion's manifest. The Buy/Sell prose reference links to native rules, renderers and fixtures.
- The installed TradingBot Intelligence CLI passed its stand-alone knowledge verification. When the live checkout was configured as its external Engine root, verification failed. The Vault owns a scoped older capture from `41fb682dd72452c5349695c2c44ce88987335ecd`. Both files retain the displayed version `5.4.33`, and both live whole-document SHA-256 values differ from the Vault registry pins. The Vault Bearish and Bullish pins cover 989,838 and 989,810 bytes respectively. The live files contain 1,145,778 and 1,145,749 bytes. The external check also reported affected note or index references and unavailable pinned references. This is a confirmed cross-store synchronization difference. Identifying a behavioral disagreement would require semantic review of the affected canonical entities. This repository documentation change did not rewrite or publish Vault knowledge.

## Verification

| Check | Status | Observed scope |
| --- | --- | --- |
| Full anti-drift and verifier tests | PASS | Maintained navigation, authority, structure and metadata. The verifier's own suite passed 31 tests. |
| Changed Markdown paths and anchors | PASS | Current links and metadata across the documentation diff, with newly added navigation validated in historical material. |
| Engine tests | PASS | 767 tests on the live source tree. |
| Directional references and companion | PASS | 21 Python files per direction checked for byte parity and syntax, plus each Cooking catalog and the 27-file companion extraction. |
| Chart unit tests and build | PASS | 541 Chart tests passed with a resolved Python executable. Vite built both browser documents and reported a bundle-size advisory. |
| Full serial browser and integration run with Edge | PASS | 21 passed, with no failures or skips. The resolved local Python and explicit Edge executable were used. |
| Launcher and local release fixtures | PASS | Windows launcher and launcher-process fixtures, repository coverage, production closure, and release documentation. The local candidate classified all 24 changed or added Markdown files in main. All 141 selected runtime paths retained the same contents. |
| Stand-alone Vault knowledge integrity | PASS | Scoped to the Vault's own capture and configured data declarations. |
| Vault against live repository | FAIL | Both directional reference pins differ from the repository. |
| Fresh independent real-market replay, actual FARAZ session, remote publication and production update | NOT RUN | Runtime tests used local or simulated inputs. No market claim, published release or installation upgrade is implied. |

The initial Chart unit run used the Windows app alias for `python` and failed three Engine-backed cases. The full rerun selected the launcher's existing project Python and passed. The initial serial integration attempt had a preference-test timeout. That case passed on rerun. In the next default-browser run, 19 cases passed and 2 drawing cases timed out before the page loaded. Both drawing cases passed in a focused Edge run and in the full Edge run. The cause of the default-browser timeouts remains undetermined.
