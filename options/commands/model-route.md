---
description: Recommend the best model tier for the current task based on complexity, risk, and budget. Advisory only — this pack sets no model anywhere.
origin: ECC
---

# Model Route Command

Recommend the best model tier for the current task by complexity, risk, and budget.

Arguments: $ARGUMENTS
- `[task-description]` optional free-text
- `--budget low|med|high` optional

## What This Command Does

It reads the task and returns a tier recommendation. It does **not** change configuration: the bundle deliberately ships no `model:` key in any agent or command, so the user's own model choice always wins.

## Routing Heuristic

| Tier | Fit | Examples of work |
|------|-----|------------------|
| **fast / small** | deterministic, low-risk, mechanical | renames within one file, formatting, boilerplate, log-line edits, single-function bug fixes with a clear stack trace |
| **balanced** (default) | most implementation work | feature coding, refactors within a module, test authoring, doc sync |
| **reasoning / frontier** | architecture, ambiguity, high blast radius | cross-module design, spec mining, security review, concurrency or borrow-checker debugging, anything with data loss or payment risk |

Route **up** a tier when any of these are true:
- the diff touches auth, payments, migrations, or destructive commands
- requirements are ambiguous or the task spans modules nobody has mapped
- the previous attempt at the same tier failed twice on the same error class

Route **down** a tier when the task is verifiable by a command and the model only has to follow a pattern.

## Required Output

- recommended tier (and a concrete model from the user's configured providers, only if they named any)
- confidence level
- why this tier fits this specific task
- fallback tier if the first attempt fails
- where to set it: the model picker in the TUI, `model` / `small_model` in the user's `opencode.json`, or a `model:` frontmatter key on a single agent file

## Notes

- Never edit `opencode.json` or an agent's `model:` as a side effect of this command — recommend, then act only if asked.
- Cost is a real constraint: a reviewer subagent runs on every PR, so its tier choice compounds.
