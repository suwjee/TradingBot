---
title: TradingBot portable AI instruction library
document_role: reference
lifecycle: maintained
owner: ai-engineering-workflow
scope:
  - Cross-assistant onboarding and discoverable project instructions
created_at: 2026-12-19T22:11:04+03:30
last_modified_at: 2026-12-19T22:17:42+03:30
---

# TradingBot instructions for every AI assistant

The repository is the portable instruction source for TradingBot. A developer, coding assistant or chat-based assistant can work from the development checkout even when no previous conversation, local AI account, memory store or plugin accompanies it.

## Start here

1. Read [root AGENTS.md](../../../AGENTS.md). Follow nearer instructions in the part of the checkout being edited.
2. Read [Portable project instructions](project-instructions.md) for standing task, authority, development, verification and release agreements.
3. Read the [Engineering documentation index](../README.md) to find the current architecture, UI, Engine, operations and verification owners.
4. Choose the [AI engineering workflow](engineering-workflow.md), [knowledge and mirror procedure](knowledge-and-mirror.md) or [command and verification guide](commands-and-verification.md) as applicable.
5. Check the [project decision register](project-decisions.md) for prior user-established preferences and behavior boundaries. Use current accepted rules and Source to establish actual behavior.
6. Consult the [historical instruction archive](../../archive/ai/README.md) when past teaching or decisions matter. The current authority order governs its historical notes and superseded designs.

## Client entry points

| Assistant or environment | Instruction entry point |
| --- | --- |
| Codex, OpenAI coding agents and AGENTS-compatible clients | [AGENTS.md](../../../AGENTS.md) |
| Claude Code | [CLAUDE.md](../../../CLAUDE.md) |
| Gemini CLI and Gemini coding assistants | [GEMINI.md](../../../GEMINI.md) |
| GitHub Copilot and VS Code Copilot | [copilot-instructions.md](../../../.github/copilot-instructions.md) |
| Cursor | [TradingBot project rule](../../../.cursor/rules/tradingbot.mdc) |
| Windsurf | [TradingBot workspace rule](../../../.windsurf/rules/tradingbot.md) |
| Cline | [TradingBot project rule](../../../.clinerules/tradingbot.md) |
| Roo Code | [TradingBot project rule](../../../.roo/rules/00-tradingbot.md) |
| ChatGPT, Claude, Gemini web, other chat assistants or a supplied ZIP | [Portable task protocol](../../../GPT_bot/TradingBot_AI_Operating_Protocol.md) and this instruction library |

Client entry-point files are short routing instructions. Keep durable rules in this library and the maintained component owners. Clients differ in whether they automatically read project files, support links, or have terminal access. If discovery is absent, give the assistant root AGENTS.md and this README explicitly, then provide relevant files.

## Copyable startup prompt

```text
You are working on TradingBot. Establish the exact repository checkout and
preserve existing work. Read AGENTS.md and engineering/docs/ai/README.md.
Follow the linked project instructions, engineering workflow and affected
maintained contracts. Read current Source and verify evidence before claiming
implementation behavior. Treat historical notes as provenance. Use current
accepted trading authority for semantic changes; identify unavailable authority
or ambiguous rules. Preserve native exact outputs for implementation-only work
and report actual test coverage and limitations. Apply the requested task scope
and delivery authorization.
```

## Task template for assistants with only selected files

Provide root AGENTS.md, this library and the available owner documents or source package. Use this task form when helpful:

```text
Requested outcome:
Authorized changes and delivery:
Live checkout or designated package, source identity:
Affected workspace, calculation path, and direction:
Expected behavior and its authority:
Reproduction inputs, timeframe, range, flags and evidence:
Available tools and requested verification:
```

Establish the supplied scope and available tools before making repository or runtime claims. For a package, validate provenance, members, path/link safety and dependency closure before isolated extraction. When editing or execution is unavailable, give the requested review, proposed patch or reproducible procedure with honest status. Mark any missing source, authority, RAW or browser evidence rather than inferring the result. See the [portable task protocol](../../../GPT_bot/TradingBot_AI_Operating_Protocol.md) for additional handoff detail.

## Moving the project

Copy the actual development checkout (including committed documentation and instruction entry points) or an explicitly identified development source archive. A consumer production ZIP follows the runtime-only publication policy and can intentionally omit development docs, tests and instructions. For development on another machine use the development repository or its authorized development archive. Discover tools and local state on that machine. The separate Knowledge Vault may be provided through its authorized repository, service or export; the included accepted References and live Source remain usable when the Vault is unavailable. Follow [local state](../operations/local-state.md) and [repository integrity](../verification/repository-integrity.md).

Do not rely on account-specific permissions, old command approvals or conversation history. The user can authorize a task directly in any assistant. Credentials, account state and private RAW must be provisioned independently under existing project policies.

### Optional recovery after moving systems or changing assistants

If the user provides an authorized handoff/export, inventory its source, declared coverage, files, sizes and checksums; reject missing or mismatched items for restoration. Resolve actual Git checkout, external Knowledge Vault and optional plugin source separately. Keep existing versions and edits. Use only a supported installation method authorized for the destination assistant, and restore missing project-specific tools from verified artifacts when the task authorizes that work. Do not copy previous account databases, command grants, credentials or session material. Authenticate independently when a destination service requires it.

Verify locally discoverable instructions and tool dependencies. If Knowledge Vault is supplied, independently check its integrity, Source pins and current authority; distinguish CLI success, an independent MCP smoke check, and tool availability inside the target session. If the target platform requires a restart or new session for a plugin, finish independent verification first and record that remaining action. No archive or successful CLI check proves access to an old account's cloud conversations or validates market calculations. Record the actual recovered coverage, tool limitations, repository identity and remaining blockers in a durable handoff.

Whenever project-specific instructions change, update their maintained owner and the portable library. Keep client entry points and task templates connected to the same authority. Confirm new documentation and client entries qualify for the development branch under [release operations](../../../scripts/git/README.md).
