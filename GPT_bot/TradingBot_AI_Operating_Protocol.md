---
title: TradingBot Portable AI Task Protocol
document_role: procedure
lifecycle: maintained
owner: ai-engineering-workflow
last_modified_at: 2026-12-19T22:13:08+03:30
---

# TradingBot portable AI task protocol

For a new assistant, use the [portable library](../engineering/docs/ai/README.md), [project instructions](../engineering/docs/ai/project-instructions.md), [knowledge and mirror procedure](../engineering/docs/ai/knowledge-and-mirror.md), [commands](../engineering/docs/ai/commands-and-verification.md) and relevant [project decisions](../engineering/docs/ai/project-decisions.md). Client-specific entry points route here. No prior local assistant profile is necessary to read these documents.

Use this form in a ChatGPT project or another assistant session with a partial view of TradingBot. Include the [root project instructions](../AGENTS.md), the [engineering workflow](../engineering/docs/ai/engineering-workflow.md), and the source or selected references needed for the task.

## Supply the task

```text
Requested outcome:
Authorized changes and delivery:
Live checkout or designated package:
Affected workspace, calculation path, and direction:
Expected behavior and its authority:
Reproduction inputs, timeframe, range, and evidence:
Available tools and requested verification:
```

Fields apply according to the task. Use exact identifiers and marked-up examples so that event roles and expected decisions are unambiguous. For a semantic task, preserve the difference between a teaching example and a general rule. Include approved exceptions and the intended opposite-direction behavior where applicable.

## Establish the available evidence

1. Confirm which files are present and whether there is a checkout with Git metadata. Read the root and nearer instructions when supplied. Apply the root authority order to the resources actually available.
2. For a source package, identify its provenance and inventory the dependencies involved. Validate archive member paths and link targets before isolated extraction. Distinguish live code and accepted references from historical copies.
3. Retrieve current normative trading knowledge when available. When only a synchronized reference or selected Source is supplied, use it for the claims it supports and record any missing authority. Ask for the exact rule, file or evidence if the decision depends on it.
4. Follow the normal runtime path where available. If editing or executing is unavailable, deliver a review, proposed patch, or reproduction procedure according to the request and label its verification status. Keep observed results tied to an actual tool run.

## Return a verifiable handoff

For a behavior investigation, include the earliest divergent transition, owning component, actual and expected behavior, and evidence for each. For a refactor, identify the baseline and candidate, comparison scope, exact-output differences and any measured performance. For documentation work, name the maintained owner, any superseded material and any unresolved implementation or authority discrepancy.

List changed paths, verification outcomes and remaining dependencies. Use the project status labels and cite exact inputs for material assertions. If the task explicitly requests a package, include the selected source/reference scope, provenance and any required verification or readme under the applicable contract. Use [release operations](../scripts/git/README.md) for authorized GitHub delivery.
