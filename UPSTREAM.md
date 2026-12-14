# Upstream attribution and drift ledger

Everything in `options/` is either written for this pack or adopted from a
published upstream and rewritten until it fit opencode. This file records which
is which, and what was actually measured rather than assumed.

## Adopted sources

### affaan-m/ECC (MIT)

- Upstream: <https://github.com/affaan-m/ecc>, version 2.2.3, commit
  `4adeee6732a12d1540f49a4d50a38ce8c97f9a53` (2026-11-19).
- Adopted 2026-12-14: 47 skills, 12 agents, 7 commands carry `origin: ECC` in
  their frontmatter. The rest of `options/` has no `origin:` because it
  originated here.
- ECC is a Claude Code / multi-harness bundle, so adoption always meant a
  rewrite, not a copy: model references became our agent names, Claude-cased tool
  names became the opencode spellings, and every plugin-shaped hook became a
  dependency-free `options/plugins/` file (see `AGENTS.md` §6).
- Not taken, with the reasons that decided it:
  - the instincts / continuous-learning loop — it spawns a headless CLI that
    auto-writes prompt files into user data dirs and re-injects them;
    POSIX-only and a no-op on native Windows;
  - the 28-entry shell hook graph — redundant with the bundled plugins, and a
    fresh Node process per hook;
  - `dependency-analyzer`, `format-code`, `lint-check`, `run-tests` as custom
    tools — they return the string "Run this command:" and never execute;
  - the manifests → profiles → components indirection;
  - niche industry and marketing skill packs;
  - `permission.hook("evaluate")`, which only ever widens toward allow;
  - `skills/video-editing/assets/fusion/` (DaVinci presets ECC itself labels as
    not production defaults). The video-editing skill was adopted without them,
    with its dangling cross-references removed.

### multica-ai/andrej-karpathy-skills (MIT)

- Upstream: <https://github.com/multica-ai/andrej-karpathy-skills>, tree
  `2c606141936f1eeef17fa3043a72095b4765b9c2` (fetched 2026-12-14).
- Adopted 2026-12-14: 1 skill, `karpathy-guidelines`, carries
  `origin: multica-ai/andrej-karpathy-skills` in its frontmatter. The
  upstream tree has no `LICENSE` file; MIT is stated in its README and in the
  skill's own frontmatter, which this pack keeps.
- Unlike ECC, this skill is harness-agnostic prose with no Claude-specific
  tool names, so it was adopted verbatim apart from the frontmatter
  `origin:` key and an attribution line. Not taken: the `CLAUDE.md` /
  Cursor-rule packaging and the plugin-marketplace manifests, which are
  Claude Code / Cursor install routes this pack does not ship.
- Why it earns a slot despite the overlap with the global `AGENTS.md`
  behavior rules, `coding-standards`, and `intent-driven-development`: it is
  the compact, always-relevant checklist (surface assumptions, simplest
  solution, surgical diffs, verifiable success criteria) that fits an
  ordinary write/review/refactor turn, where the heavier skills either do
  not trigger or are stack-specific.

## Runtime verification ledger

Append a dated entry when a claim below is re-checked; do not rewrite history.

### 2026-12-14 — opencode 1.19.6 and 2.5.1

Harness: `npm run runtime:check` (`scripts/plugin-runtime-check.mjs`). It
installs the pack into a throwaway config dir, serves a local OpenAI-compatible
model stub so no provider is contacted, and drives three scripted tool calls.
Binaries: the `opencode-ai@1.19.6` npm release and the `v2.5.1` GitHub release
binary.

Observed, both runtimes:

- all 10 bundled plugins reach the loader; none reports a load error;
- a benign shell command still executes (nothing over-blocks);
- `dangerous-command-blocker` and `env-protection` stop their calls, and the
  block reason is what the model is told;
- throwing from a before-hook prevents the tool from running.

Observed, differences that the pack now codes around:

| Behaviour | opencode 1.19.6 | opencode 2.5.1 |
| --- | --- | --- |
| Plugin default export | `server()` map | `{ id, setup }` only; a 1.x factory loads as nothing |
| Shell tool name | `bash` | `shell` |
| File path argument | `filePath` | `path` |
| `edit` new text | `content` | `newString` |
| Extra tool surface | — | code-mode `execute` tool that can call other tools |
| Before-hook throw | blocks | blocks |
| After-hook payload | `{ title, output, metadata }` | event with `result.output.output` / `result.content[].text` |
| After-hook rewrite reaches the model | yes (marker observed in the request) | no (mutated payload never reaches the model) |
| `session.idle` delivered | yes | not delivered; `session.execution.succeeded` / `.failed` are |
| Plugin discovery | `plugins/` | `plugins/`; a config entry naming a file is skipped with a warning |
| `opencode run --standalone` | unsupported | supported |
| `--log-level` value | `INFO` | `info` |

Consequences recorded here so they are not silently assumed again:

1. `cbm-augment` injects context by rewriting the tool result. That is a 1.x
   capability. On 2.5.1 the augment is dropped by the runtime, so the plugin
   degrades to sending the hook payload without pretending the model saw it.
2. There is no 2.x release of the `@opencode-ai/plugin` or `opencode-ai` npm
   packages (both still `1.19.6` on the registry as of this entry), so plugins
   cannot import types and must stay dependency-free.
3. `scripts/validate.mjs` fails the build if `options/opencode.json` lists plugin
   files, if a plugin exports a 1.x factory, or if a plugin compares a tool name
   to the literal `"bash"` without `isShellTool`.
4. Agent frontmatter values that begin with `#` (a hex colour) parse as `null`
   in YAML and made the entire config invalid on 1.19.6; colours are quoted and
   `validate.mjs` refuses the unquoted form.

### 2026-12-14 — same checks re-run on Linux CI

Run 49224434914 on `main`, `ubuntu-24.04`, `Plugin runtime (opencode 1.x)` and
`(opencode 2.x)` both green, alongside the installer/bundle gates.

Nothing about the observed behaviour above changed between Windows and Linux, so
the differences table stays valid for both. What did change is how CI obtains a
1.x binary: `npm install --global opencode-ai@1.x` no longer produces a usable
CLI on those runners because the package's postinstall download is skipped by the
runner's script policy. Both channels are now release tarballs
(`opencode-linux-x64.tar.gz`), with 1.x pinned to `v1.19.6` — the version this
ledger is written against — and 2.x tracking `releases/latest`, since no 2.x
package is published to npm.

## Upstream version baseline

`scripts/update-check.mjs` watches the opencode CLI release and the npm packages
referenced by `options/opencode.json`; `scripts/update-state.json` holds the
"last checked against" marker (the bundle uses floating `npx` versions, so it is
not a pin).
