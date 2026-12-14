import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "options");
const M = process.argv[2] || DEFAULT;
const fmRe = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseFm(t) {
  const m = t.match(fmRe);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = line.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (mm) out[mm[1]] = mm[2];
  }
  return out;
}

const issues = [];
const warn = [];
const allAgents = new Map();

function hasFullDescription(fmRaw) {
  const m = fmRaw.match(/^description\s*:\s*(.*)$/m);
  if (!m) return false;
  if (m[1].trim() !== "") return true;
  const after = fmRaw.slice(fmRaw.indexOf(m[0]) + m[0].length).split(/\r?\n/);
  for (const line of after) {
    if (line.trim() === "") continue;
    return /^\s{2,}/.test(line);
  }
  return false;
}

// YAML reads an unquoted "#" as the start of a comment, so `color: #CE422B`
// silently becomes null and opencode 1.x rejects the whole config file.
function yamlHazards(fmRaw) {
  const found = [];
  for (const line of fmRaw.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (!m) continue;
    const [, key, raw] = m;
    const value = raw.trim();
    if (value.startsWith("#")) found.push(`${key}: value starts with # and is read as a comment (quote it)`);
    if (key === "color" && value && !/^"(#[0-9a-fA-F]{3,8}|primary|secondary|accent|success|warning|error|info)"$/.test(value) && !/^(primary|secondary|accent|success|warning|error|info)$/.test(value)) {
      found.push(`color: "${value}" is not a quoted hex or a named opencode color`);
    }
  }
  return found;
}

// Zero-width and bidi controls render as nothing and survive copy-paste, so a
// prompt can read differently to the model than to the reviewer looking at it.
// Ranges rather than literals: the characters below must not appear in this file.
// Built from code points rather than written as literals: the characters below
// must not appear in this file, which is the file that hunts them.
const RANGES = [[0x200b, 0x200f], [0x2060, 0x2064], [0xfeff, 0xfeff], [0x202a, 0x202e], [0x2066, 0x2069]];
const INVISIBLE = new RegExp(
  "[" + RANGES.map(([a, b]) => (a === b ? String.fromCharCode(a) : String.fromCharCode(a) + "-" + String.fromCharCode(b))).join("") + "]"
);
function invisibleIssue(label, t) {
  const m = t.match(INVISIBLE) || (t.includes("\uFFFD") ? ["\uFFFD"] : null);
  if (!m) return;
  const cp = "U+" + m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
  issues.push(`${label}: invisible character ${cp} (renders as nothing, changes what the model reads)`);
}

// ---- agents ----
const agentKeys = new Set(["name","description","mode","hidden","color","temperature","top_p","model","variant","steps","options","permission","disable","tools","allow","deny","lsp","mcp","agent","origin"]);
for (const f of fs.readdirSync(path.join(M, "agents")).filter((x) => x.endsWith(".md"))) {
  const t = fs.readFileSync(path.join(M, "agents", f), "utf8");
  const fm = parseFm(t);
  if (!fm) { issues.push(`AGENT ${f}: no frontmatter`); continue; }
  const base = path.basename(f, ".md");
  for (const h of yamlHazards(t.match(fmRe)?.[1] || "")) issues.push(`AGENT ${f}: ${h}`);
  if (!fm.name) issues.push(`AGENT ${f}: no name`);
  else if (fm.name !== base) warn.push(`AGENT ${f}: name ${fm.name} != filename ${base}`);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(base)) issues.push(`AGENT ${f}: bad filename chars`);
  if (!hasFullDescription((t.match(fmRe) || [, ""])[1] || "")) issues.push(`AGENT ${f}: missing/short description`);
  for (const k of Object.keys(fm)) if (!agentKeys.has(k)) warn.push(`AGENT ${f}: unknown fm key "${k}"`);
  if (allAgents.has(base)) issues.push(`AGENT dup name: ${base}`);
  allAgents.set(base, fm);
  invisibleIssue(`AGENT ${f}`, t);
  // body non-empty
  const body = t.slice((t.match(fmRe) || [, ""])[0]?.length || 0);
  if (!body.trim()) warn.push(`AGENT ${f}: empty body`);
}

// ---- commands ----
const cmdKeys = new Set(["name","description","agent","model","variant","subtask","origin"]);
for (const f of fs.readdirSync(path.join(M, "commands")).filter((x) => x.endsWith(".md"))) {
  const t = fs.readFileSync(path.join(M, "commands", f), "utf8");
  const fm = parseFm(t);
  if (!fm) { issues.push(`CMD ${f}: no frontmatter`); continue; }
  const base = path.basename(f, ".md");
  for (const h of yamlHazards(t.match(fmRe)?.[1] || "")) issues.push(`CMD ${f}: ${h}`);
  if (!fm.description) issues.push(`CMD ${f}: missing description`);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(base)) issues.push(`CMD ${f}: bad filename chars`);
  for (const k of Object.keys(fm)) if (!cmdKeys.has(k)) warn.push(`CMD ${f}: unknown fm key "${k}"`);
  if (!t.slice((t.match(fmRe) || [, ""])[0]?.length || 0).trim()) warn.push(`CMD ${f}: empty body`);
  if (fm.agent && !allAgents.has(fm.agent)) warn.push(`CMD ${f}: references unknown agent "${fm.agent}"`);
  invisibleIssue(`CMD ${f}`, t);
}

// ---- skills ----
let skillDirs = 0;
for (const d of fs.readdirSync(path.join(M, "skills"))) {
  const full = path.join(M, "skills", d);
  if (!fs.statSync(full).isDirectory()) continue;
  skillDirs++;
  const fmf = path.join(full, "SKILL.md");
  if (!fs.existsSync(fmf)) { issues.push(`SKILL ${d}: no SKILL.md`); continue; }
  const t = fs.readFileSync(fmf, "utf8");
  const fm = parseFm(t);
  if (!fm) { issues.push(`SKILL ${d}: SKILL.md missing frontmatter`); continue; }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d)) issues.push(`SKILL ${d}: bad folder name`);
  // Skills are frontmatter + prose in opencode. A Claude-style tool allowlist or
  // model pin is inert here and misleading to the reader.
  for (const k of Object.keys(fm)) {
    if (["tools", "allowed-tools", "model"].includes(k)) issues.push(`SKILL ${d}: "${k}" is a Claude Code key opencode ignores`);
  }
  for (const h of yamlHazards(t.match(fmRe)?.[1] || "")) issues.push(`SKILL ${d}: ${h}`);
  if (!fm.name || fm.name !== d) warn.push(`SKILL ${d}: frontmatter name ${fm.name} != folder`);
  if (!hasFullDescription((t.match(fmRe) || [, ""])[1] || "")) issues.push(`SKILL ${d}: missing description`);
  invisibleIssue(`SKILL ${d}`, t);
}

// ---- plugins ----
// opencode 2.x replaced the 1.x plugin API and refuses any default export that
// is not `{ id, effect|setup }`, so a 1.x-shaped plugin loads silently on 1.x
// and does nothing at all on 2.x. These checks keep the bundle dual-runtime.
const pluginDir = path.join(M, "plugins");
let pluginFiles = [];
if (fs.existsSync(pluginDir)) {
  pluginFiles = fs.readdirSync(pluginDir).filter((f) => /\.(ts|js)$/.test(f));
}
for (const f of pluginFiles) {
  const t = fs.readFileSync(path.join(pluginDir, f), "utf8");
  const base = path.basename(f, path.extname(f));
  invisibleIssue(`PLUGIN ${f}`, t);
  if (!/export\s+default\s+dualPlugin\(/.test(t) && !/export\s+default\s*\{[\s\S]{0,400}?\bsetup\s*[:(]/.test(t)) {
    issues.push(`PLUGIN ${f}: default export is not a 2.x definition (use dualPlugin from lib/compat.ts)`);
  }
  if (/export\s+default\s+(async\s*)?\(\s*\)?\s*(async\s*)?\(/.test(t)) {
    issues.push(`PLUGIN ${f}: exports a 1.x factory function, which 2.x rejects at load`);
  }
  if (!/export\s+default\s+dualPlugin\(\s*["`]opencodemeva\.[a-z0-9-]+["`]/.test(t) && /dualPlugin\(/.test(t)) {
    issues.push(`PLUGIN ${f}: dualPlugin id must be "opencodemeva.${base}"`);
  }
  if (/@opencode-ai\/plugin/.test(t)) {
    warn.push(`PLUGIN ${f}: imports @opencode-ai/plugin, which has no 2.x release`);
  }
  if (/===\s*["']bash["']/.test(t)) {
    issues.push(`PLUGIN ${f}: compares a tool name to "bash"; 2.x calls it "shell" (use isShellTool)`);
  }
  if (/===\s*["'](read|write|edit)["']/.test(t) && !/pathOf\(/.test(t)) {
    warn.push(`PLUGIN ${f}: guards file tools without pathOf() (2.x sends "path", 1.x "filePath")`);
  }
}

console.log(`agents: ${[...allAgents.keys()].length} | commands: ${fs.readdirSync(path.join(M, "commands")).length} | skill dirs: ${skillDirs} | plugins: ${pluginFiles.length}`);

// ---- bundle config ----
// Minimums, not exact counts: a dropped category is a packaging regression.
const MIN_COUNTS = { agents: 52, commands: 32, skills: 100, plugins: 10 };
const actualCounts = {
  agents: [...allAgents.keys()].length,
  commands: fs.readdirSync(path.join(M, "commands")).filter((x) => x.endsWith(".md")).length,
  skills: skillDirs,
  plugins: pluginFiles.length,
};
for (const [what, min] of Object.entries(MIN_COUNTS)) {
  if (actualCounts[what] < min) issues.push(`COUNT ${what}: ${actualCounts[what]} < expected minimum ${min}`);
}

let mcpCount = 0;
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(M, "opencode.json"), "utf8"));
  mcpCount = Object.keys(cfg.mcp || {}).length;
  // Both runtimes auto-discover ~/.config/opencode/plugins/, and 2.x skips a
  // configured plugin path that points at a file instead of a directory.
  for (const key of ["plugin", "plugins"]) {
    for (const p of cfg[key] || []) {
      if (typeof p === "string" && p.startsWith("./plugins/") && !p.endsWith("/")) {
        issues.push(`opencode.json: "${key}" lists a plugin file (${p}); 2.x wants a directory and both runtimes auto-discover plugins/ anyway`);
      }
    }
  }
  for (const inst of cfg.instructions || []) {
    const target = path.join(M, inst.replace(/^\.\//, ""));
    if (!fs.existsSync(target)) issues.push(`opencode.json: instructions target missing: ${inst}`);
  }
} catch (e) {
  issues.push(`opencode.json: not valid JSON (${e.message})`);
}

// ---- published claims ----
// README and the landing page state counts people install on. They are checks, not
// prose: the pack shipped for a while claiming 40 agents / 26 commands / 81 skills
// while options/ held 52 / 32 / 99, and nothing noticed.
const ROOT = path.dirname(DEFAULT);
const counts = { ...actualCounts, mcp: mcpCount };
const CLAIMS = [
  {
    file: path.join(ROOT, "README.md"),
    label: "README",
    pattern: /\|\s*\*\*(Agents|Commands|Skills|Plugins|MCP servers)\*\*\s*\|\s*(\d+)\s*\|/g,
    name: 1, num: 2,
    key: { Agents: "agents", Commands: "commands", Skills: "skills", Plugins: "plugins", "MCP servers": "mcp" },
  },
  {
    file: path.join(ROOT, "website", "index.html"),
    label: "website",
    pattern: /<strong>(\d+)<\/strong><span>(agents|skills|commands|plugins|MCP presets)<\/span>/g,
    name: 2, num: 1,
    key: { agents: "agents", skills: "skills", commands: "commands", plugins: "plugins", "MCP presets": "mcp" },
  },
];
for (const target of CLAIMS) {
  let html = "";
  try {
    html = fs.readFileSync(target.file, "utf8");
  } catch {
    issues.push(`${target.label}: ${path.relative(ROOT, target.file)} not found`);
    continue;
  }
  const seen = new Map();
  for (const m of html.matchAll(target.pattern)) seen.set(target.key[m[target.name]], Number(m[target.num]));
  for (const [what, want] of Object.entries(counts)) {
    const label = Object.keys(target.key).find((k) => target.key[k] === what);
    if (!seen.has(what)) issues.push(`${target.label}: no "${label}" count to check against options/`);
    else if (seen.get(what) !== want) issues.push(`${target.label}: says ${label} ${seen.get(what)}, options/ has ${want}`);
  }
}

console.log(`ISSUES (${issues.length}):`);
for (const i of issues) console.log("  -", i);
console.log(`WARNINGS (${warn.length}) — first 40:`);
for (const w of warn.slice(0, 40)) console.log("  ~", w);

// A validator that cannot fail cannot gate anything.
process.exitCode = issues.length ? 1 : 0;