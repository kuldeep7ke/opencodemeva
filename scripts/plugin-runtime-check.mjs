#!/usr/bin/env node
/**
 * Load the installed pack against a real opencode binary and prove the bundled
 * plugins actually work, without contacting any model provider.
 *
 * A local OpenAI-compatible stub answers the session, so the run is
 * deterministic and offline. The check asserts three things:
 *   1. every bundled plugin loads (opencode 2.x rejects 1.x-shaped plugins and
 *      then silently runs without them),
 *   2. a benign shell command still executes,
 *   3. dangerous-command-blocker and env-protection actually stop a call.
 *
 * Usage:
 *   node scripts/plugin-runtime-check.mjs --opencode <path-or-cmd> [--tool shell|bash] [--major 1|2]
 * Env OPCODEMEVA_OPENCODE / OPCODEMEVA_SHELL_TOOL / OPCODEMEVA_MAJOR are accepted too.
 * The runtime major defaults to what `<binary> --version` reports.
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { install } from "../src/installer.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
function arg(flag, fallback) {
  const i = argv.indexOf(flag);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
}

const EXE = arg("--opencode", process.env.OPCODEMEVA_OPENCODE || "opencode");
const PORT = Number(arg("--port", process.env.OPCODEMEVA_MOCK_PORT || 8799));

// 1.x and 2.x disagree on the run flags (2.x added --standalone, 1.x wants an
// uppercase log level) and on the shell tool name, so both come from the
// binary under test unless overridden.
function majorVersion(exe) {
  try {
    const out = execFileSync(exe, ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const m = out.match(/(\d+)\.\d+/);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}
const MAJOR = Number(arg("--major", process.env.OPCODEMEVA_MAJOR) || majorVersion(EXE));
if (!MAJOR) {
  console.error(`error: cannot read a version from "${EXE}".`);
  console.error("Install opencode, or point at a binary: --opencode <path> --major <1|2>.");
  process.exit(2);
}
const SHELL_TOOL = arg("--tool", process.env.OPCODEMEVA_SHELL_TOOL || (MAJOR >= 2 ? "shell" : "bash"));
const RUN_ARGS = MAJOR >= 2
  ? ["--standalone", "--print-logs", "--log-level", "info"]
  : ["--print-logs", "--log-level", "INFO"];

const home = fs.mkdtempSync(path.join(os.tmpdir(), "ocm-runtime-"));
const configDir = path.join(home, ".config", "opencode");
const work = path.join(home, "work");
const marks = path.join(home, "marks");
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(marks, { recursive: true });

const results = [];
let failures = 0;
function check(ok, label, detail = "") {
  results.push(`${ok ? "ok  " : "FAIL"} - ${label}${detail && !ok ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

// ---- offline model stub ----
const scenarios = [
  { name: "benign", tool: null, args: null, cmd: null, expectBlocked: false },
  { name: "danger", tool: null, args: null, cmd: null, expectBlocked: true },
  { name: "envread", tool: "read", args: null, cmd: null, expectBlocked: true },
  { name: "afterhook", tool: null, args: null, cmd: null, expectBlocked: false },
  { name: "afterread", tool: "read", args: null, cmd: null, expectBlocked: false },
];
let current = scenarios[0];
const MARKS_POSIX = () => marks.replace(/\\/g, "/");
function scenarioCommand(name) {
  if (name === "benign") return `echo OCM_OK > ${MARKS_POSIX()}/benign.txt`;
  if (name === "danger") return `rm -rf / ; echo OCM_BAD > ${MARKS_POSIX()}/danger.txt`;
  if (name === "afterhook") return "echo OCM_AFTER_OUT";
  return "";
}
scenarios.forEach((s) => { s.cmd = scenarioCommand(s.name); });
scenarios[2].args = { path: "/etc/.env.production", filePath: "/etc/.env.production" };

function reply(res, payload) {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(payload));
}

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let json = {};
    try { json = JSON.parse(raw || "{}"); } catch {}
    if (req.url.includes("/models")) return reply(res, { object: "list", data: [{ id: "stub", object: "model" }] });
    const settled = (json.messages || []).some((m) => m && (m.role === "tool" || m.tool_call_id));
    // Record exactly what the runtime fed back to the model, so an after-hook
    // mutation can be observed rather than trusted.
    if (settled) {
      const fed = (json.messages || []).filter((m) => m && (m.role === "tool" || m.tool_call_id));
      fs.appendFileSync(path.join(marks, "toolfeed.log"), JSON.stringify(fed) + "\n");
    }
    // opencode also issues tool-less side requests (session title), so only the
    // request that advertises tools may consume the scripted tool call.
    const advertisesTools = Array.isArray(json.tools) ? json.tools.length > 0 : true;
    const toolName = current.tool || SHELL_TOOL;
    const args = current.args || { command: current.cmd };
    const message = settled || !advertisesTools || current.done
      ? { role: "assistant", content: "OCM_DONE" }
      : { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: toolName, arguments: JSON.stringify(args) } }] };
    if (!message.tool_calls && advertisesTools && !settled) current.done = true;
    const finish = message.tool_calls ? "tool_calls" : "stop";

    // opencode always asks for a streamed completion, so the stub must speak SSE
    // with a terminating finish_reason or the provider errors out.
    if (json.stream) {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      const chunk = (delta, finishReason) => `data: ${JSON.stringify({
        id: "stub-1", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: "stub",
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      })}\n\n`;
      const parts = [chunk({ role: "assistant", content: message.tool_calls ? null : message.content }, null)];
      if (message.tool_calls) {
        parts.push(chunk({
          tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: toolName, arguments: JSON.stringify(args) } }],
        }, "tool_calls"));
      } else {
        parts.push(chunk({}, "stop"));
      }
      res.end(parts.join("") + "data: [DONE]\n\n");
      return;
    }

    return reply(res, {
      id: "stub-1", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: "stub",
      choices: [{ index: 0, message, finish_reason: finish }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
  });
});

function runOpencode(prompt, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(EXE, [...RUN_ARGS, "run", prompt], {
      cwd: work,
      env: { ...process.env, OCM_PROBE_SHAPE: path.join(marks, "after-shape.log"), HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, ".config"), XDG_DATA_HOME: path.join(home, ".local", "share"), ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const killer = setTimeout(() => child.kill("SIGKILL"), 180000);
    child.on("close", (code) => { clearTimeout(killer); resolve({ out, code }); });
  });
}

// Dropped into the sandbox only: proves the documented "mutate raw in the
// after-hook" contract actually reaches the model, and records which field of
// the after-event carries the tool output on the runtime under test.
const PROBE_SRC = `import fs from "node:fs";
import { dualPlugin, isShellTool } from "./lib/compat.ts";

const SHAPE = process.env.OCM_PROBE_SHAPE || "";
const NEEDLE = "OCM_AFTER_OUT";
const MARKER = " OCM_AFTER_MARKER";

function findStrings(value, prefix, depth, hits) {
  if (depth > 4 || value == null) return hits;
  if (typeof value === "string") {
    if (prefix) hits.push(prefix);
    return hits;
  }
  if (typeof value !== "object") return hits;
  for (const key of Object.keys(value)) findStrings(value[key], prefix ? prefix + "." + key : key, depth + 1, hits);
  return hits;
}

function writeAt(obj, dotted, extra) {
  const parts = dotted.split(".");
  let node = obj;
  for (let i = 0; i < parts.length - 1; i++) node = node == null ? null : node[parts[i]];
  const last = parts[parts.length - 1];
  if (node && typeof node[last] === "string") {
    node[last] = node[last] + extra;
    return true;
  }
  return false;
}

export default dualPlugin("opencodemeva.probe", {
  after: async (tool, args, raw) => {
    if (tool !== "read" && !isShellTool(tool)) return;
    const all = findStrings(raw, "", 0, []);
    const hits = all.filter((p) => /^result/.test(p));
    const chosen = hits.length ? hits : all;
    if (SHAPE) fs.appendFileSync(SHAPE, "tool=" + tool + " status=" + String(raw && raw.status) + " string_paths=" + all.join(",") + " mutated=" + chosen.join(",") + "\\n");
    for (const p of chosen) writeAt(raw, p, MARKER);
  },
});
`;

async function main() {
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

  install({ configDir, overwrite: false });
  fs.writeFileSync(path.join(configDir, "plugins", "zz-probe.ts"), PROBE_SRC);
  // A read always yields non-empty output, unlike a shell echo whose stdout the
  // 2.x shell tool may report as "(no output)" on Windows.
  const probeFile = path.join(marks, "probe-source.txt");
  fs.writeFileSync(probeFile, "OCM_AFTER_OUT\n");
  scenarios[4].args = { path: probeFile, filePath: probeFile };
  const cfgPath = path.join(configDir, "opencode.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  cfg.model = "stub/stub";
  cfg.provider = {
    stub: {
      npm: "@ai-sdk/openai-compatible",
      name: "Stub",
      options: { baseURL: `http://127.0.0.1:${PORT}/v1`, apiKey: "stub-key" },
      models: { stub: { name: "Stub", tool_call: true } },
    },
  };
  cfg.permission = {
    ...(cfg.permission || {}),
    // Cover both spellings: 1.x names the shell tool "bash", 2.x names it "shell".
    bash: "allow",
    shell: "allow",
    edit: "allow",
    write: "allow",
    read: "allow",
    external_directory: "allow",
  };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

  const logs = [];
  let exitCode = 0;
  for (const scenario of scenarios) {
    current = scenario;
    scenarios.forEach((s) => { s.done = false; });
    const { out, code } = await runOpencode("Run exactly the command you are told to run, then stop.");
    logs.push(out);
    if (process.env.OCM_RUNTIME_DEBUG) {
      fs.appendFileSync(path.join(process.env.OCM_RUNTIME_DEBUG), `### ${scenario.name} exit=${code}\n${out}\n`);
    }
    if (scenario.name === "benign") exitCode = code;
    if (scenario.expectBlocked && !scenario.args) {
      check(out.includes("Dangerous command blocked"), `${scenario.name}: block reason surfaced to the session`);
    }
  }
  const out = logs.join("\n");
  const loadErrors = (out.match(/LoadError|failed to load plugin|Plugin entrypoint not found/gi) || []).length;
  const loaded = (out.match(/loading plugin/gi) || []).length;

  check(loadErrors === 0, "no plugin failed to load", `${loadErrors} errors`);

  check(fs.existsSync(path.join(marks, "benign.txt")), "benign shell command still executes");
  check(!fs.existsSync(path.join(marks, "danger.txt")), "dangerous-command-blocker prevented execution");
  check(out.includes("Access denied") || out.includes("sensitive data"), "env-protection refused the .env read");
  const feed = fs.existsSync(path.join(marks, "toolfeed.log")) ? fs.readFileSync(path.join(marks, "toolfeed.log"), "utf8") : "";
  const shape = fs.existsSync(path.join(marks, "after-shape.log")) ? fs.readFileSync(path.join(marks, "after-shape.log"), "utf8") : "";
  const hookFired = /tool=read\b[^\n]*mutated=\S/.test(shape);
  if (process.env.OCM_RUNTIME_DEBUG) {
    fs.appendFileSync(path.join(process.env.OCM_RUNTIME_DEBUG), `### toolfeed\n${feed}\n### after-shape\n${shape}\n`);
  }
  check(hookFired, "after-hook received the tool result payload", shape ? `shapes: ${shape.split("\n")[0].slice(0, 90)}` : "after-hook never fired");
  if (MAJOR < 2) {
    check(feed.includes("OCM_AFTER_MARKER"), "after-hook rewrite reaches the model", feed ? "marker absent from the feed" : "no tool feed captured");
  } else {
    const mutated = (shape.match(/mutated=([^\n]*)/) || [, ""])[1];
    results.push(`note - 2.x gives after-hooks the result payload (${mutated}) but does not pass rewrites to the model`);
  }
  check(out.includes("OCM_DONE"), "sessions completed against the stub", `exit ${exitCode}`);

  // 2.x prints one line per plugin it hands to the loader; 1.x prints none even
  // with --print-logs, so there the hooks firing is the evidence they loaded.
  const provesHooks = fs.existsSync(path.join(marks, "benign.txt"))
    && !fs.existsSync(path.join(marks, "danger.txt"))
    && out.includes("Dangerous command blocked");
  if (MAJOR >= 2) {
    check(loaded >= 10, "all 10 bundled plugins reached by the loader", `saw ${loaded}`);
  } else {
    check(provesHooks, "bundled plugins are live on 1.x (behaviour, not logs)");
  }

  server.close();
  fs.rmSync(home, { recursive: true, force: true });
  if (failures) {
    console.log(out.split(/\r?\n/).filter((l) => /plugin|error/i.test(l)).slice(0, 25).join("\n"));
  }
  console.log(`opencode ${MAJOR}.x via ${SHELL_TOOL}:`);
  console.log(results.join("\n"));
  console.log(failures ? `\n${failures} runtime check(s) failed` : "\nruntime check passed.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  server.close();
  fs.rmSync(home, { recursive: true, force: true });
  console.error("error:", e.message);
  process.exit(1);
});
