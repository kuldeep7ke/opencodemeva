// codebase-memory-mcp:start
// Portable bundle version of the codebase-memory-mcp OpenCode augment plugin.
// Edited by opencodemeva to stay machine-portable: the binary is resolved at
// runtime via CBM_BIN, well-known install locations, then PATH -- never a
// hardcoded absolute path.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dualPlugin, appendToolOutput } from './lib/compat.ts';

const CANDIDATES =
  process.platform === 'win32'
    ? [
        process.env.CBM_BIN,
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'codebase-memory-mcp', 'codebase-memory-mcp.exe'),
        path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'codebase-memory-mcp', 'codebase-memory-mcp.exe'),
      ]
    : [
        process.env.CBM_BIN,
        path.join(os.homedir(), '.local', 'bin', 'codebase-memory-mcp'),
        path.join(os.homedir(), 'bin', 'codebase-memory-mcp'),
        '/usr/local/bin/codebase-memory-mcp',
        '/usr/bin/codebase-memory-mcp',
      ];

function resolveBin() {
  for (const c of CANDIDATES) {
    if (c && fs.existsSync(c)) return c;
  }
  return 'codebase-memory-mcp';
}

const BIN = resolveBin();

function augment(tool, args) {
  return new Promise((resolve) => {
    const child = spawn(BIN, ['hook-augment'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { ...process.env, CBM_LOG_LEVEL: 'error' },
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d.toString()));
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(out));
    child.stdin.end(JSON.stringify({
      hook_event_name: 'PreToolUse',
      tool_name: tool,
      tool_input: args ?? {},
    }));
  });
}

// Injection relies on rewriting the tool result, which opencode 1.x honours and
// 2.x drops on the floor (verified against 1.19.6 and 2.5.1). The augment still
// runs on 2.x so the hook data reaches the CBM binary; only the extra context
// text is lost there.
export default dualPlugin("opencodemeva.cbm-augment", {
  after: async (tool, args, raw) => {
    const mapped = tool === 'grep' ? 'Grep' : tool === 'glob' ? 'Glob' : null;
    if (!mapped) return;
    const extra = await augment(mapped, args);
    if (extra) appendToolOutput(raw, '\n' + extra);
  },
});
// codebase-memory-mcp:end
