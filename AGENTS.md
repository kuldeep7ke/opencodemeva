# opencodemeva — development notes

Guiding rules for contributing to this repository. These apply to any opencode
session working on opencodemeva itself.

## 1. Security (non-negotiable)

- Never commit, print, or log secrets: API keys, tokens, passwords, `.env`
  contents. Use environment variables or `.env`, and keep `.env*` out of git
  (`.gitignore` already excludes them).
- Never commit machine-specific paths into `options/`. The bundle config must
  stay portable (e.g. the `memory` MCP server is a placeholder that the
  installer patches at install time).
- Do not read or modify `.env` unless the task explicitly asks.

## 2. Behavior

- Ask before running destructive/irreversible commands.
- Verify before claiming: back claims about tests/lint/build with fresh
  command output. `npm run validate` and `npm test` must both pass before
  finishing a change.
- Keep changes surgical: touch only what the task requires, match the file's
  existing style, clean up only your own mess.
- Do not add emojis to files or comments unless asked.

## 3. Architecture

- `options/` — the curated patch bundle. This is what gets installed into a
  user's `~/.config/opencode/`. Contents must stay generic and portable.
- `src/` — the Node.js CLI installer (`cli.js`, `installer.js`, `paths.js`,
  `merge.js`).
- `scripts/` — `validate.mjs` (frontmatter, YAML-hazard and invisible-character
  checks on `options/`, plus the counts `README.md` and `website/` claim),
  `test-cli.mjs` (end-to-end install/uninstall round-trip) and
  `plugin-runtime-check.mjs` (loads the pack against a real opencode binary with
  an offline model stub).
- `UPSTREAM.md` — where adopted content came from and what was verified against
  which runtime versions.
- `install.ps1` (Windows) and `install.sh` (Ubuntu/Debian) are thin wrappers
  around `node src/cli.js install`.
- The installer's merge policy: **the user's existing config always wins** on
  conflicts; the bundle only fills in missing options. Never change this in a
  way that could overwrite user settings.

## 4. Workflow

- Prefer small, verifiable steps. Run `node src/cli.js validate`, then a
  `--dry-run` install into a temp `--target`, before any real install.
- After implementation, run `npm run validate` and `npm test`.
- Read `options/opencode.json` before touching the bundle: plugins, MCP
  servers, and permissions listed there must match files in `options/`.

## 5. Testing

- Use `npm test` (script-based, no external test framework). Add coverage for
  any new installer behavior, especially merge and uninstall paths.
- `npm run runtime:check -- --opencode <path-to-opencode>` proves the pack
  against a real binary: every plugin loads, a benign command still runs, the
  blockers actually stop a call, and the after-hook payload is reachable.
  `.github/workflows/ci.yml` runs it for both runtimes on every pull request.
- When a verification pass is worth keeping, add a dated `AUDIT-<date>.md` with the
  fresh command output and add a supersede pointer to the previous one. Never rewrite
  an existing audit: its numbers describe the tree on its own date.
- `--opencode` wants a real executable. The npm `.bin/opencode.cmd` shim cannot be
  spawned directly, so point at the platform binary inside the package instead.

## 6. Plugin compatibility (opencode 1.x vs 2.x)

Measured against the 1.19.6 npm binary and the 2.5.1 release binary; recorded in
`UPSTREAM.md`. Keep every plugin inside these rules, and put new ones in
`options/plugins/` — opencode discovers that directory itself, so
`options/opencode.json` must not list plugin files (2.x skips a path that names a
file instead of a directory).

- 2.x rejects any default export that is not `{ id, effect }` or `{ id, setup }`,
  and a 1.x factory export loads as nothing. `options/plugins/lib/compat.ts`
  exports `dualPlugin(id, hooks)`, which satisfies both; `npm run validate`
  enforces the id shape `opencodemeva.<file-stem>` and refuses 1.x factories.
- Names and argument keys differ: the shell tool is `bash` on 1.x and `shell` on
  2.x (`isShellTool`); a file path arrives as `filePath` on 1.x and `path` on 2.x
  (`pathOf`); 2.x `edit` carries `newString` (`contentOf`).
- 2.x also adds a code-mode `execute` tool whose `code` can call other tools, so
  a guard that only inspects the shell name is bypassable — see
  `dangerous-command-blocker.ts`.
- Throwing from a before-hook blocks the call on both runtimes.
- Tool results are readable from different places on each runtime; use
  `toolOutput(raw)` rather than touching `raw.output` / `raw.result` directly.
- Rewriting a tool result works on 1.x only: 2.5.1 hands after-hooks the payload
  but does not pass mutations to the model, so nothing may depend on injection
  (this is why `cbm-augment` degrades to a no-op there instead of failing).
- Events: 2.x exposes `ctx.event.subscribe()` returning an async iterable with
  the payload on `data`; `session.idle` is not delivered, so end-of-run is
  detected through `session.execution.succeeded` / `.failed` via `isSessionEnd`.
- There is no published 2.x `@opencode-ai/plugin` package, so plugins must stay
  dependency-free — no type imports from that package.