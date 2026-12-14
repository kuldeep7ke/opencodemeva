---
description: Comprehensive PR review using specialized agents (code-reviewer, comment-analyzer, pr-test-analyzer, silent-failure-hunter, type-design-analyzer, code-simplifier). Use for a multi-agent PR review pass; for the single-pass checklist review use /code-review.
origin: ECC
---

Run a comprehensive multi-perspective review of a pull request.

## Usage

`/review-pr [PR-number-or-URL] [--focus=comments|tests|errors|types|code|simplify]`

If no PR is specified, review the current branch's PR. If no focus is specified, run the full review stack.

Arguments: $ARGUMENTS

## Steps

1. Identify the PR:
   - use `gh pr view` to get PR details, changed files, and diff
   - if `gh` is unavailable or the PR is not reachable, fall back to `git diff <base>...HEAD` and say so in the report
2. Find project guidance:
   - look for `AGENTS.md`, lint config, TypeScript config, and repo conventions
3. Run specialized review agents, one pass each:
   - `@code-reviewer` — correctness, security, performance
   - `@comment-analyzer` — comment accuracy and rot
   - `@pr-test-analyzer` — behavioral coverage of the diff
   - `@silent-failure-hunter` — swallowed errors and bad fallbacks
   - `@type-design-analyzer` — invariant expression and enforcement
   - `@code-simplifier` — clarity fixes (report only in this command; apply nothing)
4. Aggregate results:
   - dedupe overlapping findings
   - rank by severity
5. Report findings grouped by severity

## Confidence Rule

Only report issues with confidence >= 80:

- Critical: bugs, security, data loss
- Important: missing tests, quality problems, style violations
- Advisory: suggestions only when explicitly requested

## Output Contract

1. PR identity: number, branch, base, diff size
2. Which agents ran, and which could not (with reason)
3. Findings by severity, each with `file:line`
4. Verdict: APPROVE / WARNING / BLOCK

This command is read-only. Do not push fixes, resolve review threads, or comment on the PR unless the user explicitly asks.

## Related

- `/code-review` — single-pass checklist review of local changes
- `/security` — deeper audit when the diff touches auth, payments, or input handling
