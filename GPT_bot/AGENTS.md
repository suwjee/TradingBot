---
title: TradingBot Portable Assistant Instructions
document_role: normative
lifecycle: maintained
owner: ai-engineering-workflow
last_modified_at: 2026-12-19T22:13:08+03:30
---

# Instructions for the portable assistant files

Include the [portable AI instruction library](../engineering/docs/ai/README.md) and relevant [cross-assistant project instructions](../engineering/docs/ai/project-instructions.md) for tasks supplied to another assistant or system. They provide a standalone handoff when no local AI memory, plugin or previous conversation is present.

Apply the [root project instructions](../AGENTS.md) and the [AI engineering workflow](../engineering/docs/ai/engineering-workflow.md). This directory owns the [portable task protocol](TradingBot_AI_Operating_Protocol.md) for a chat or tool environment with a partial project view.

Keep the portable protocol synchronized with the root links, authority model, and verification language. When a companion is distributed without its links, include the root instructions and the workflow sections relevant to the task. State which live files, accepted references, tools and inputs the assistant actually received. Route changes to release instructions, runtime contracts and trading rules through their maintained owners.
