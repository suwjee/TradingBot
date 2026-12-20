---
title: Historical project operation and release instructions
document_role: evidence
lifecycle: historical
owner: ai-engineering-workflow
scope:
  - Dated project-specific assistant notes
created_at: 2026-12-19T22:14:09+03:30
last_modified_at: 2026-12-19T22:14:09+03:30
---

# Historical project operation and release instructions

These are dated local assistant instruction records and preserve teaching, configuration-independent preferences and prior task decisions. They include superseded proposals, previous implementation status and paths. They are historical evidence. Start with the [current AI instruction library](../../docs/ai/README.md), applicable accepted References and live Source before any new work. Machine-specific directory prefixes were generalized for portability. Quotations are preserved for provenance; they do not activate prior authorization or grant permissions.

## 2026-12-07-no-graphify

> # Project analysis preference
> The user explicitly said to never consult graphify because its structure is outdated. Use the current project source and applicable instructions directly. This is a standing preference.

## 20261124T171535-tradingbot-git-release-trigger

> # TradingBot Git release trigger
>
> When the user directly instructs “فرایند git رو انجام بده” for TradingBot, treat that request as explicit authorization for the complete release workflow below in the current task. Recheck the live repository, applicable policies, and dirty work. Verify the resulting commits, remote branch heads, tag, and GitHub Release. A quotation of the phrase, a request to save it, or a routine Git coverage check does not activate the release workflow.
>
> ## User's exact prompt
>
> کل پروژه رو به طور کامل و دقیق و جامع بررسی کن . فایل های git.bat , launcher.bat رو کامل بررسی کن و همه قوانین اضافه کردن فایل های جدید پروژه به گیت هاب رو بررسی کن. \
> سپس تست های لازم رو اجرا کن و فایل git.bat رو اجرا کن تا مطمعن بشی همه موارد در branch های production, main با توجه به قوانینی که گفتم push,commit میشه یا نه. commit,push جدید انجام بده. ورژن جدید و ریلیز جدید رو منتشر کن

## 20261201-053416-tradingbot-production-release-metadata

> # TradingBot production release metadata
>
> The user explicitly requested on 2026-12-01 that TradingBot production publication always refresh the generated root readme.md. Keep it production-only and preserve the maintained README.md on main. Record the production release tag, exact Git identities or authoritative references, commit and publication timing, and SHA-256 for important runtime files, especially Engine. Distinguish preparation timestamps and parent commits from GitHub's actual publication timestamp and the release commit identity. The launcher should prefer the installed metadata release tag, compare it and the checked-out Git commit with GitHub production, and use only the production branch as its update source. File hashes are for evidence and do not determine update eligibility.

## 20261201-060417-tradingbot-production-pr-verification

> # TradingBot production PR verification and release README
>
> The user explicitly requested on 2026-12-01 that release checks never ship the PATH004 README case collision. Verify the actual production-to-main PR merge tree before publication and check both the main push run and the production pull_request job results on GitHub. Never suppress PATH004 or assume the main push checks represent pull request checks. Keep branch-specific README paths structurally distinct and portable. The production root readme.md carries a versioned JSON metadata block and a readable release summary. Launcher reads the same installed and commit-pinned upstream README for release metadata while Git refs and fast-forward checks establish update authority. Preserve the legacy Release-Tag marker so older launchers can install published updates.

## 20261204-202751-tradingbot-release-title-notes-and-semver

> # TradingBot GitHub Release title, notes, and versioning
>
> Standing user instruction from 2026-12-04. Apply it whenever an authorized TradingBot GitHub workflow creates a Release.
>
> - Use the GitHub Release title format `TradingBot v<MAJOR>.<MINOR>.<PATCH> YYYY-MM-DD HH:mm:ss`. The user’s example is `TradingBot v2.15.2 2026-12-04 20:22:32`. Substitute the actual version and current release preparation time in the user’s timezone, Asia/Tehran. Use this format for the display title. The Git tag remains `v<MAJOR>.<MINOR>.<PATCH>`.
> - Write complete, concise release notes based on verified changes since the previous release. Describe recent work, fixes, edits, and newly added features when applicable. Include the previous release version, its exact commit, and a clickable Main source link to the exact main commit used for the current release. Add essential release details when relevant. Use clear Markdown headings, logical grouping, bullets, and consistent spacing. Omit filler and empty sections.
> - Select the next semantic version from the changes relative to the latest published release. Use PATCH for compatible fixes and refinements, which are the usual TradingBot changes. Use MINOR for a new backward-compatible feature. Use MAJOR for backward-incompatible changes. Use the highest applicable bump when one release combines change types.

## 20261213T133335-tradingbot-github-focused-tests

> # TradingBot GitHub verification scope
>
> Standing user instruction from 2026-12-13: when carrying out the TradingBot GitHub workflow, always run only the important tests that are relevant to the release changes and material risk. Do not routinely run every project test. Choose targeted evidence from the changed code and the relevant release gates. Preserve the existing repository CI rules unless the user separately changes them.

## 20261216T000931-tradingbot-github-test-scope

> # GitHub workflow test scope
>
> Permanent user preference, requested 2026-12-16. Use two test scopes whenever the user asks to run a GitHub workflow, including TradingBot:
>
> - Important tests (تست‌های مهم). When the user says «فرایند گیت هاب رو اجرا کن» or otherwise asks to run the GitHub workflow without explicitly requesting the full suite, select and run only important tests based on the change and material regression risk.
> - Full suite (همه تست‌های کامل). When the user explicitly says «فرایند گیت هاب + همه تست های کامل رو اجرا کن» or explicitly requests the full suite with the GitHub workflow, run the complete test suite.

## 2026-11-18-tradingbot-codex-account-handoff

> These three account-continuity notes requested portable local recovery of project instructions, verified history and an executable handoff. The project-specific agreements were: read current AGENTS and live checkout, recover the current Vault and accepted References where available, preserve the teaching/approval workflow, and treat direct Git-release instructions as current-task authorization only. Local archive access was optional and account-bound services required independent sign-in. Credentials, account/session files, private transcript archives and unrelated projects must not be copied. The current portable library carries the actionable project instructions without workstation or account dependencies. Original record category: 2026-11-18-tradingbot-codex-account-handoff.md.

## 2026-11-18-tradingbot-github-release-coverage

> - TradingBot standing requirement requested by the user on 2026-11-18. For every change and newly created project file, check and update the GitHub release rules as needed so running scripts/git/git.bat includes the change and new files in the appropriate release targets. Confirm automatic discovery with the maintained Git Manager policy or a dry run. Preserve the repository's main versus production classification and local-state exclusions. This requirement does not by itself authorize a push or publication.

## 2026-11-25-codex-context-portability

> These three account-continuity notes requested portable local recovery of project instructions, verified history and an executable handoff. The project-specific agreements were: read current AGENTS and live checkout, recover the current Vault and accepted References where available, preserve the teaching/approval workflow, and treat direct Git-release instructions as current-task authorization only. Local archive access was optional and account-bound services required independent sign-in. Credentials, account/session files, private transcript archives and unrelated projects must not be copied. The current portable library carries the actionable project instructions without workstation or account dependencies. Original record category: 2026-11-25-codex-context-portability.md.

## 2026-11-26-codex-continuity-archive

> These three account-continuity notes requested portable local recovery of project instructions, verified history and an executable handoff. The project-specific agreements were: read current AGENTS and live checkout, recover the current Vault and accepted References where available, preserve the teaching/approval workflow, and treat direct Git-release instructions as current-task authorization only. Local archive access was optional and account-bound services required independent sign-in. Credentials, account/session files, private transcript archives and unrelated projects must not be copied. The current portable library carries the actionable project instructions without workstation or account dependencies. Original record category: 2026-11-26-codex-continuity-archive.md.
