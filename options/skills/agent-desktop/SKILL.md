---
name: agent-desktop
description: 'Computer use for desktop apps: read the native accessibility tree,
  act on element refs, and verify the result. Use for tasks that need a real
  desktop app, an OS dialog, window management, or desktop notifications rather
  than a web page.'
---

# agent-desktop

Desktop GUI control without screenshots or pixel matching. It reads the OS
accessibility tree (AX API on macOS, UI Automation on Windows, AT-SPI on Linux),
returns JSON with a `ref_id` for every actionable element, acts on that ref, and
lets the agent read the UI again to verify.

Scope: native apps and OS chrome. For web page content use the `playwright` or
`chrome-devtools` MCP servers. Reach for this skill when the task sits below the
web layer: file pickers, save/print dialogs, window geometry, notifications,
clipboard, or a desktop app itself.

## Setup

The bundle ships this server disabled because it can operate the whole desktop
and needs OS permission grants. Enable it in `~/.config/opencode/opencode.json`:

```json
"agent-desktop": {
  "type": "local",
  "command": ["npx", "-y", "agent-desktop", "mcp"],
  "enabled": true
}
```

Then restart opencode. Requirements: Node >= 18, an interactive desktop
session, and the CLI reachable (`npx agent-desktop --version`) or installed
globally.

Check the machine once with `agent-desktop status`: it reports `platform`,
`permissions`, and `supported_surfaces`. Permission grants belong to the user:

- **macOS** — Accessibility for the launching app, Screen Recording for capture.
- **Windows** — an interactive session with sufficient integrity for the target.
- **Linux** — the target's desktop session with a reachable AT-SPI bus; portal
  consent dialogs are answered by the user.

The binary carries version-matched guides. Read them before a long session:

```bash
agent-desktop skills get desktop     # the loop, refs, retries, batching
agent-desktop skills get platform    # what this OS allows headless
agent-desktop <command> --help       # flags for one command
```

## Observe, act, verify

1. **Observe** — `agent-desktop snapshot -i --app "<app>"` returns interactive
   elements with refs. Dense app? Map with `snapshot --skeleton --compact`, then
   drill one region with `snapshot --root <ref> -i`.
2. **Act** — use the ref from that snapshot. Prefer semantic actions:
   `set-value` over typing into fields, `check`/`uncheck` over `toggle`/`click`.
3. **Verify** — take a fresh snapshot or a condition-based `wait`. A field value
   alone does not prove the app saved or committed anything.
4. **On error** — branch on `error.code` and `error.disposition`; retry only when
   `disposition.retry` is `safe`. Never repeat an action blindly.

```bash
agent-desktop launch <program>                                  # data.window means ready
agent-desktop snapshot -i --app "<app>"
agent-desktop find --app "<app>" --role button --name "<label>"  # no full tree
agent-desktop click '@s8f3k2p9:e12' --wait-for "<role>:<text>"
agent-desktop set-value '@s8f3k2p9:e4' "<text>"
agent-desktop get '@s8f3k2p9:e4' --property value
```

## Refs

- A ref is `@<snapshot_id>:e<N>` and belongs to that snapshot. A bare `@e4` is
  rejected. Quote every ref in PowerShell, where `@token` is splatting.
- `STALE_REF` / `AMBIGUOUS_TARGET` — the UI moved or the match is not unique:
  snapshot again and use the new refs.
- `TREE_TOO_LARGE` — nothing was sent; retry with `--skeleton` plus `--root`.
- Read `data.complete`: `false` or `truncated` means missing evidence, not an
  empty window or folder.

## Headless by default

Ref actions use the accessibility API without moving the pointer or taking
focus. Do not add `--headed` on your own; it exists for operations the user
explicitly asked to be visible or physical. `focus-window` and some input
commands refuse headless and return `POLICY_DENIED` — stop and tell the user
which operation needs headed mode instead of retrying with the flag.

## Recipes

**Native dialogs inside a browser workflow** (the gap web automation leaves):
"Choose File" and "Save image as" panels.

```bash
agent-desktop snapshot --app chrome.exe -i          # the dialog is a surface
agent-desktop set-value '<ref>' 'D:\path\file.png'
agent-desktop click '<open-ref>'                    # the dialog's Open button
```

**Breakpoint checks on a real window**: `resize-window --width <n> --height <n>`,
then screenshot the page — points on macOS, pixels on Windows/Linux.

**Notifications**: `list-notifications`, then `notification-action` on one item.
Indices are positions, not identities: list again and match app + title before
mutating. `dismiss-all-notifications` clears the lot.

**Clipboard as a pipe**: `clipboard-get` to read, `clipboard-set --stdin` to
write text without putting it in process arguments.

**Fewer round trips**: `batch` runs sequential steps in one process. Read each
entry's `ok` — the outer envelope can be `ok: true` while an entry failed.

**Parallel work**: one `session start` per task, then `--session` on every
command. Agents sharing a session share a snapshot store and evict each other's
refs.

## Safety

- Snapshots, screenshots, notification bodies, clipboard reads and traces can
  contain private desktop content. Do not paste them into public logs or issues.
- `close-app --force` discards unsaved work; only with explicit consent.
- Secrets: run secret steps as separate `--stdin` commands, never as `text` or
  `value` args in a batch, which expose them in process arguments.
- Held input (`key-down`, `key-up`, `mouse-down`, `mouse-up`) is unsupported
  until daemon-owned release exists; use atomic commands instead.

## MCP mapping

When the server runs, every command is a tool named `desktop_<command>`
(`desktop_snapshot`, `desktop_click`, `desktop_session_start`). Tool input
mirrors CLI arguments with `ref_id` for the ref, and each call returns the same
JSON envelope. Under Code Mode the tools are grouped as
`tools["agent-desktop"].desktop_snapshot(...)`.