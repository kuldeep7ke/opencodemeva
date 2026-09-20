import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = path.join(ROOT, "options", "opencode.json");
const STATE = path.join(ROOT, "scripts", "update-state.json");
const OPCODE_REPO = "anomalyco/opencode";
const JSON_OUT = process.argv.includes("--json");
const APPLY = process.argv.includes("--apply");

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

function parseSpec(spec) {
  if (spec.startsWith("@")) {
    const at = spec.indexOf("@", 1);
    const slash = spec.indexOf("/", 1);
    if (at > slash) return { name: spec.slice(0, at), tag: spec.slice(at + 1) };
    return { name: spec, tag: null };
  }
  const at = spec.lastIndexOf("@");
  if (at > 0) return { name: spec.slice(0, at), tag: spec.slice(at + 1) };
  return { name: spec, tag: null };
}

function extractNpx(mcp) {
  const out = [];
  for (const [server, def] of Object.entries(mcp || {})) {
    if (!def || def.type !== "local" || !Array.isArray(def.command)) continue;
    const i = def.command.indexOf("npx");
    if (i === -1) continue;
    const rest = def.command.slice(i + 1);
    const spec = rest.find((t) => t && !t.startsWith("-"));
    if (!spec) continue;
    const parsed = parseSpec(spec);
    out.push({ server, name: parsed.name, tag: parsed.tag });
  }
  return out;
}

async function fetchJson(url, headers = {}) {
  const h = { ...headers, "User-Agent": "opencodemeva-update-watch" };
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    h.Authorization = `Bearer ${process.env.GITHUB_TOKEN || process.env.GH_TOKEN}`;
  }
  const res = await fetch(url, { headers: h });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

async function npmLatest(name) {
  const d = await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`);
  return d.version;
}

async function opencodeLatest() {
  const d = await fetchJson(`https://api.github.com/repos/${OPCODE_REPO}/releases/latest`);
  return d.tag_name;
}

const bundle = readJson(BUNDLE, { mcp: {} });
const tracked = extractNpx(bundle.mcp);
const state = readJson(STATE, { opencode: null, mcp: {} });
const remoteServers = Object.entries(bundle.mcp || {})
  .filter(([, def]) => def && def.type === "remote")
  .map(([k]) => k);

const errors = [];
const rows = [];

async function checkOpen() {
  try {
    const latest = await opencodeLatest();
    rows.push({ name: "opencode (CLI)", server: "CLI", baseline: state.opencode, latest, changed: state.opencode != null && state.opencode !== latest, missing: state.opencode == null });
  } catch (e) {
    errors.push(`opencode: ${e.message}`);
    rows.push({ name: "opencode (CLI)", server: "CLI", baseline: state.opencode, latest: null, changed: false, missing: state.opencode == null });
  }
}

async function checkPkg(t) {
  try {
    const latest = await npmLatest(t.name);
    rows.push({ name: t.name, server: t.server, baseline: state.mcp?.[t.name] ?? null, latest, changed: state.mcp?.[t.name] != null && state.mcp[t.name] !== latest, missing: state.mcp?.[t.name] == null });
  } catch (e) {
    errors.push(`${t.name}: ${e.message}`);
    rows.push({ name: t.name, server: t.server, baseline: state.mcp?.[t.name] ?? null, latest: null, changed: false, missing: state.mcp?.[t.name] == null });
  }
}

await checkOpen();
for (const t of tracked) await checkPkg(t);

const updates = rows.filter((r) => r.latest && (r.changed || r.missing));
const exit = errors.length ? 2 : updates.length ? 1 : 0;
const ts = new Date().toISOString();

function table() {
  const w = Math.max(...rows.map((r) => r.name.length)) + 2;
  const lines = [
    "Name".padEnd(w) + "Component".padEnd(26) + "Baseline".padEnd(22) + "Latest".padEnd(22) + "Status",
    "-".repeat(110),
  ];
  for (const r of rows) {
    const status = r.latest === null ? "error" : r.missing ? "NEW" : r.changed ? "update" : "ok";
    lines.push(
      `${r.name.padEnd(w)}${r.server.padEnd(26)}${(r.baseline ?? "-").padEnd(22)}${(r.latest ?? "ERR").padEnd(22)}${status}`
    );
  }
  if (remoteServers.length) {
    lines.push("");
    lines.push(`Remote (no version to compare): ${remoteServers.join(", ")}`);
  }
  return lines.join("\n");
}

function title() {
  if (exit === 2) return "Update watch: check failed";
  if (updates.length) return `Update watch: ${updates.length} update(s) available for opencodemeva`;
  return "Update watch: all up to date";
}

function summary() {
  if (exit === 2) return `check failed (${errors.length} error(s))`;
  if (updates.length) {
    const list = updates.map((r) => `${r.name} ${r.baseline ?? "(none)"} -> ${r.latest}`).join("\n- ");
    return `New upstream versions detected as of ${ts.slice(0, 10)}:\n\n- ${list}\n\nRun \`node scripts/update-check.mjs --apply\` to refresh the baseline after updating the bundle.`;
  }
  return `All tracked components are up to date as of ${ts.slice(0, 10)}.`;
}

if (APPLY && !errors.length) {
  const next = { updated: ts, opencode: rows.find((r) => r.name === "opencode (CLI)")?.latest ?? null, mcp: {} };
  for (const r of rows) if (r.name !== "opencode (CLI)" && r.latest) next.mcp[r.name] = r.latest;
  fs.writeFileSync(STATE, JSON.stringify(next, null, 2) + "\n");
}

if (JSON_OUT) {
  console.log(JSON.stringify({ title: title(), report: table(), summary: summary(), exit, updated: ts, rows }, null, 2));
} else {
  console.log(table());
  console.log("");
  console.log(summary());
  if (!(APPLY && !errors.length)) {
    console.log(`(baseline: ${state.updated ?? "not set"} — run with --apply to refresh after updating)`);
  } else {
    console.log(`(baseline refreshed: ${ts})`);
  }
  if (errors.length) {
    console.log("");
    console.log("Errors:");
    for (const e of errors) console.log(`  ${e}`);
  }
}

process.exit(exit);