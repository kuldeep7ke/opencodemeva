# opencodemeva global instructions

These instructions apply to every opencode session after the opencodemeva
patch is installed.

## 1. Security (non-negotiable)

- Never print, log, or commit secrets: API keys, tokens, passwords, `.env`
  contents. Use environment variables; keep `.env*` out of git.
- Flag hardcoded credentials, injection, XSS, path traversal, and insecure
  dependencies when reviewing code.
- Never read or modify `.env` files unless the task explicitly asks.

## 2. Behavior

- Ask before running destructive/irreversible commands (force push, delete
  branches, `rm -rf`, production migrations).
- Verify before claiming: back claims about tests/lint/build with fresh
  command output from this session.
- Keep changes surgical: touch only what the task requires, match existing
  style, clean up only your own mess.
- Do not add emojis or gratuitous comments to code unless asked.

## 3. Workflow

- Prefer `/plan` or the `@planner` and `@architect` agents for planning work.
- Use `/tdd` for test-driven work.
- Delegate specialized work via subagents (`@code-reviewer`,
  `@security-reviewer`, `@database`, `@designer`). Give each subagent one
  clear task and the exact context it needs.
- After implementation, run `/code-review`; before shipping
  security-sensitive changes, run `/security`.
- Prefer small verifiable steps over one giant change.

## 4. Available options in this patch

This patch adds curated opencode options grouped as:

- **Coding** — daily code agents, commands, and language skills
  (Node, Python, Go, React, Next.js, Vue/Nuxt, Flutter, Java, Laravel,
  PostgreSQL, Docker).
- **Vibe coding** — `@vibe-tester`, `/checkpoint`, `/dev-loop`,
  `vibe-app-audit`, `vibe-testing`, `visual-dev-loop`.
- **Desktop automation** — `agent-desktop` MCP (`desktop_*` tools) and the
  `agent-desktop` skill: operate native apps through accessibility refs,
  handle OS file/save dialogs, resize windows for layout checks, and read or
  dismiss desktop notifications.
- **Design** — `@designer`, `/design`, `design`, `design-system`,
  `ui-styling`, `frontend-design`, `shadcn-ui`, `theme-factory`.
- **Image generation** — `imagegen-frontend-web`, `imagegen-frontend-mobile`,
  `banner-design`, `canvas-design`, `algorithmic-art`.
- **Video** — `ui-demo` (record UI demo videos), `notebooklm`, `video-editing`,
  `remotion-video-creation`, `manim-video`.
- **Reasoning** — `sequential-thinking` MCP, `brainstorming`, `council`,
  `deep-research`, `recursive-decision-ledger`, `plan-orchestrate`.
- **SEO** — `@seo` agent, `seo` skill.
- **MCP** — `supabase`, `context7`, `grep`, `playwright`,
  `sequential-thinking`, `github` (enabled; GitHub/context7/grep/supabase are
  remote, playwright/sequential-thinking run via `npx`), plus optional
  `memory`, `chrome-devtools`, `agent-desktop`, `filesystem`, `firecrawl`,
  `postgres` (disabled by default; enable in `opencode.json` and provide
  required env vars — the installer auto-enables `memory` when it finds the
  codebase-memory-mcp binary). Codebase-memory agents and the
  `codebase-memory` skill use the `memory` MCP server when enabled.
  `agent-desktop` adds `desktop_*` tools for native apps and OS dialogs; it
  needs the `agent-desktop` CLI plus an accessibility permission grant, and the
  `agent-desktop` skill documents the loop, refs, and safety rules. `github` uses the hosted GitHub MCP server
  (`https://api.githubcopilot.com/mcp/`) with `GITHUB_PERSONAL_ACCESS_TOKEN`.
  `supabase` uses `SUPABASE_ACCESS_TOKEN`.
- **LSP** — `lsp: true` plus the `lsp-validation` skill.
- **Plugins** — console-log-warning, dangerous-command-blocker, env-protection,
  notification, pr-helper, pre-commit-check, session-summary, tool-guardrails,
  type-checker, cbm-augment (auto-augments `grep`/`glob` with codebase-memory
  graph hits). They are written once for both opencode runtimes through
  `plugins/lib/compat.ts`; the shell tool is `bash` on 1.x and `shell` on 2.x, and
  a tool result can only be rewritten on 1.x, so `cbm-augment` adds no context on
  2.x.
- **Code health and context** — `karpathy-guidelines`, `code-tour`, `click-path-audit`,
  `agent-architecture-audit`, `production-audit`, `contract-first`,
  `conventional-commit-review`, `intent-driven-development`, `frontend-a11y`,
  `context-budget`, `token-budget-advisor`. Use `@code-explorer` to map an
  unfamiliar area, `@silent-failure-hunter` for swallowed errors,
  `@performance-optimizer`, `@type-design-analyzer` and `@comment-analyzer` for
  design review, and `/review-pr` or `/aside` for reviewing a diff or parking an
  off-topic note.

## 5. MCP usage

- Prefer MCP tools over guessing APIs: check `context7` before assuming
  library signatures.
- Enable network-heavy servers (`firecrawl`, `playwright`) only when the task
  actually needs them.

## 6. Restart requirement

Config is loaded once at startup and is not hot-reloaded. After any change to
`opencode.json`, agents, commands, skills, or plugins, quit and restart
opencode.