# opencodemeva

A curated [opencode](https://opencode.ai) option pack plus a small, safe patch
installer for Windows and Ubuntu/Debian.

`opencodemeva` takes a hand-picked set of high-quality opencode options —
agents, commands, skills, plugins, MCP servers, LSP settings — and merges them
into *your* opencode config at `~/.config/opencode/`. It never overwrites your
settings, never touches secrets, and uninstalls back to exactly what you had.

This repository is both the source of truth for the pack (`options/`) and the
installer that ships it (`src/`, `install.ps1`, `install.sh`).

---

## What you get

| Category | Count | Highlights |
| --- | --- | --- |
| **Agents** | 40 | planning, review, security, database, design, language agents (Node, Python, Go, Java, Laravel, Flutter), vibe testing, SEO, multimodal-looker, codebase-memory/scout/auditor |
| **Commands** | 26 | `/code-review`, `/security`, `/design`, `/tdd`, `/plan`, `/go-build`, `/e2e`, `/checkpoint`, `/dev-loop`, ... |
| **Skills** | 81 | framework patterns, design systems, image/video gen, reasoning, deep research, SEO, TDD, debugging, codebase-memory, agent-desktop |
| **Plugins** | 10 | console-log-warning, dangerous-command-blocker, env-protection, notification, pr-helper, pre-commit-check, session-summary, tool-guardrails, type-checker, cbm-augment |
| **MCP servers** | 12 | supabase, context7, grep, playwright, sequential-thinking, github (enabled); memory, chrome-devtools, agent-desktop, filesystem, firecrawl, postgres (disabled until configured) |
| **LSP** | on | `"lsp": true` |
| **Instructions** | 1 | global `AGENTS.md` describing the pack and session rules |

Everything lives in [`options/`](./options/) and is installed verbatim into
`~/.config/opencode/` (agents, commands, skills, plugins, `opencode.json`,
`AGENTS.md`).

### Agents

100% subagent-safe. Curated for daily coding, design, and review work:

- **Planning & orchestration** — `planner`, `architect`, `orchestrator`, `spec-verifier`, `explore`
- **Review & quality** — `code-reviewer`, `reviewer`, `security-reviewer`, `database-reviewer`, `php-reviewer`, `python-reviewer`, `java-reviewer`, `go-reviewer`, `spec-verifier`
- **Fixing & verification** — `fixer`, `build-error-resolver`, `go-build-resolver`, `refactor-cleaner`, `test-engineer`, `tdd-guide`, `vibe-tester`, `docs-lookup`
- **Language specialists** — `node-developer`, `python`, `go-developer`, `java-developer`, `laravel`, `flutter`, `frontend-react`, `frontend-nuxt`, `database`, `devops`, `git-agent`, `fast-coder`
- **Creative** — `designer`, `seo`, `multimodal-looker`, `e2e-runner`

### Commands

```text
/analyze-visual  /build-fix      /checkpoint      /code-review
/debug           /deploy         /design          /dev-loop
/document        /e2e            /go-build        /go-review
/go-test         /orchestrate    /plan            /python-review
/quality-gate    /refactor       /refactor-clean  /review
/security        /security-scan  /status          /tdd
/test-coverage    /verify
```

### Skills

Framework patterns (Node, React, Next.js, Nuxt, Flutter, Django, Laravel,
FastAPI, Spring Boot, Go, PostgreSQL, MySQL, Redis, Prisma, Docker), design
(design-system, shadcn-ui, ui-styling, ui-ux-pro-max, theme-factory,
banner/canvas design), image & video gen (imagegen-frontend-web/mobile,
algorithmic-art, ui-demo), reasoning (deep-research, council, brainstorming,
plan-orchestrate, recursive-decision-ledger), testing (tdd-workflow, e2e,
vibe-testing, writing-tests), and methodology (systematic-debugging,
verification-before-completion, search-first).

### Desktop automation

`agent-desktop` gives opencode computer use without screenshots or vision: it
reads the OS accessibility tree (AX on macOS, UI Automation on Windows, AT-SPI
on Linux), returns JSON with a ref per actionable element, and acts on that ref.
The `agent-desktop` skill carries the observe → act → verify loop, ref and
staleness rules, headless-by-default policy, and safety notes.

It covers the layer below the browser: native file and save dialogs, window
geometry for layout checks, clipboard, desktop notifications, and driving a
desktop app itself. Web page content still belongs to `playwright` /
`chrome-devtools`.

The MCP server ships **disabled**, because it can operate the whole desktop and
needs an OS permission grant. Enable it in `opencode.json`, then restart
opencode:

```jsonc
"agent-desktop": {
  "type": "local",
  "command": ["npx", "-y", "agent-desktop", "mcp"],
  "enabled": true
}
```

Verify the machine with `agent-desktop status` (platform, permissions,
supported surfaces). macOS needs Accessibility plus Screen Recording for
capture; Windows needs an interactive session with sufficient integrity for the
target app; Linux needs the target's desktop session and a reachable AT-SPI
bus.

### Plugins

Active TypeScript plugins loaded from `~/.config/opencode/plugins/`:

- `console-log-warning` — flags stray `console.log` in diffs
- `dangerous-command-blocker` — blocks destructive shell commands on autopilot
- `env-protection` — refuses to read/edit `.env`-style secrets
- `notification` — desktop notifications on long-running tasks
- `pr-helper` — PR summary/description helper
- `pre-commit-check` — runs tests/lint gate before commit
- `session-summary` — writes an end-of-session summary
- `tool-guardrails` — permission guardrails around risky tools
- `type-checker` — runs the project type checker after edits
- `cbm-augment` — auto-augments `grep`/`glob` with codebase-memory graph hits

### Permissions

Sensible defaults keep you in control: read/edit allowed, bash commands
`ask` by default (with safe `git`/`ls` presets allowed), web tools on,
external directories allowed except `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`,
`~/.docker`, and `~/secrets`. All settings are merged under yours and can be
changed freely in your `opencode.json`.

---

## Requirements

- **Node.js >= 18**
- A machine with opencode installed (any platform)
- Windows PowerShell or Ubuntu/Debian Bash (or run the CLI directly anywhere)

## Install

Clone (or copy) this repo, then run one wrapper. All paths below do exactly the
same thing and never touch your existing settings without you seeing them
first.

### Windows (PowerShell)

```powershell
.\install.ps1
```

### Ubuntu / Debian (Bash)

```bash
./install.sh
```

### Anywhere (Node CLI)

```bash
node src/cli.js install
```

During install you get a live preview of every file that will be added, and
you confirm before anything changes. Run `--dry-run` first to see the plan
without touching anything:

```bash
node src/cli.js install --dry-run
```

After installing, **restart opencode** — config is loaded at startup, not
hot-reloaded.

## CLI reference

```
opencodemeva install    [--target <dir>] [--overwrite] [--dry-run]
opencodemeva uninstall  [--target <dir>] [--dry-run]
opencodemeva status     [--target <dir>]
opencodemeva validate
opencodemeva help
```

| Flag | Meaning |
| --- | --- |
| `--target <dir>` | Install into an explicit config dir instead of `~/.config/opencode` |
| `--overwrite` | Replace existing user agent/command/skill/plugin files |
| `--dry-run` | Show the plan (adds/keeps/overwrites) without making changes |
| `-y`, `--yes` | Skip the interactive confirmation prompt |

## Safety model

The installer's merge policy is one direction only: **your existing config
always wins.**

- `opencode.json` is deep-merged. Bundle keys fill gaps; any key you already
  set (model, providers, LSP, permissions, MCP servers, plugins) is preserved
  exactly as you had it.
- Bundle MCP servers are only added when you don't already define that name;
  same-named servers keep your definition.
- Agent/command/skill/plugin files that already exist are kept. Use
  `--overwrite` to replace them.
- Before merging, your current `opencode.json` is backed up to
  `~/.config/opencode/.opencodemeva-backups/`. `uninstall` restores it.
- A manifest (`opencodemeva.manifest.json`) tracks every installed file so
  `uninstall` removes only what this project added — never your own files.
- The `memory` MCP server ships disabled. If a `codebase-memory-mcp` binary is
  found on the machine at install time, the installer enables it with the
  machine's own path — never a hardcoded one. Your personal `memory` server is
  never touched.
- `agent-desktop` ships disabled and the installer never enables it. Turning on
  desktop control stays an explicit, per-machine choice because it pairs with an
  OS accessibility permission grant.

## Uninstall

```bash
node src/cli.js uninstall        # or uninstall --dry-run to preview
```

This removes the files this project installed, restores your pre-install
`opencode.json` from backup, and cleans up empty directories it created. Your
own config and files are left intact.

## Development

```bash
npm install         # no runtime deps; dev only
npm run validate    # static checks on the options/ bundle (frontmatter, refs)
npm test            # end-to-end install/uninstall round-trip tests
node src/cli.js validate   # same checks via the CLI entry point
```

### Website

A static, offline-first landing page lives in [`website/`](./website/).

- `website/index.html` — hero, feature cards, install options, how-it-works
- `website/css/style.css` — light/dark themes using the Meva color palette
- `website/js/main.js` — theme toggle + per-OS install commands
- `website/assets/logo.svg`, `favicon.svg` — OpenCodeMeva terminal-patch mark (Meva orange tile, project-specific glyph)

Open `website/index.html` directly in a browser, or serve it with any static
file server (e.g. `python -m http.server 8080` inside `website/`). No build
step, no dependencies, no network required beyond the optional Inter font.

### Repository layout

```text
options/            The curated patch bundle (the product)
  opencode.json     portable bundle config (plugins, MCP, permissions, lsp)
  AGENTS.md         global instructions installed with the pack
  agents/          40 agents         commands/   26 commands
  skills/          81 skills         plugins/    10 TS plugins
src/                Node.js CLI installer
  cli.js           CLI entry (install/uninstall/status/validate)
  installer.js     install/uninstall logic, backup, manifest
  merge.js         deep-merge (user config wins)
  paths.js         platform config-dir + memory-binary resolution
scripts/            validate.mjs (bundle checks), test-cli.mjs (e2e tests),
                    update-check.mjs + update-state.json (upstream version watch)
.github/workflows/  pages.yml (landing site), release.yml (tagged releases),
                    update-watch.yml (weekly version check)
website/            static landing page (logo/favicon from the Meva family)
install.ps1         Windows wrapper            install.sh   Ubuntu/Debian wrapper
```

### Tests

`npm test` (`scripts/test-cli.mjs`) is dependency-free and covers: fresh
install, idempotent reinstall, user-config-wins merge, plugin union,
uninstall restoring user config, and uninstall removing a config created on an
empty install.

### Update watch

`scripts/update-check.mjs` tracks upstream versions of opencode and every
bundled MCP server. The GitHub Actions workflow `.github/workflows/update-watch.yml`
runs it weekly (and on `workflow_dispatch`); when something new is available it
refreshes `scripts/update-state.json` and opens/updates an "Update watch" issue.
When everything is caught up it closes the issue automatically.

```bash
npm run update:check   # show latest versions vs the baseline (exit 0 ok / 1 updates)
npm run update:apply   # refresh the baseline after updating the bundle
```

The bundle intentionally uses floating npx versions, so the baseline is a
"last checked against" marker — not a pin.

### Releases

Tag `v*` and push — `.github/workflows/release.yml` validates, tests, packs
`opencodemeva-<version>.tgz`, and publishes a GitHub Release with the tarball
and auto-generated notes. You can also trigger the same job manually from the
Actions tab (version is read from `package.json`).

```bash
git tag v1.0.0 && git push origin v1.0.0
```

---

## Contributing

The bundle must stay **generic and portable**:

- No machine-specific paths in `options/` (see how the `memory` MCP server is
  patched at install time).
- No secrets anywhere.
- Match existing file style; keep changes surgical.

## License

MIT. See [LICENSE](LICENSE).