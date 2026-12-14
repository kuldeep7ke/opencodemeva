#!/usr/bin/env node
import { install, uninstall, status, doctor, planInstall, planRetire, mergedConfig, listBundleFiles, loadBundleConfig, loadUserConfig } from "./installer.js";
import { opencodeConfigDir, isWindows } from "./paths.js";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const HELP = `opencodemeva - patch installer for opencode (options pack)

Usage:
  opencodemeva install [--target <dir>] [--overwrite] [--dry-run]
  opencodemeva uninstall [--target <dir>] [--dry-run]
  opencodemeva status [--target <dir>]
  opencodemeva doctor [--target <dir>]
  opencodemeva validate
  opencodemeva help

Options:
  --target <dir>   install into an explicit config dir (default: ~/.config/opencode)
  --overwrite      replace existing user agent/command/skill/plugin files
  --dry-run        show what would happen without changing anything
  -y, --yes        skip confirmation prompts

Commands:
  doctor           report drift between the installed pack and the bundle
                   (files edited, deleted, or never installed) without changing
                   anything
`;

function parseArgs(argv) {
  const out = { target: null, overwrite: false, dryRun: false, yes: false, cmd: null, help: false };
  const known = new Set(["--overwrite", "--dry-run", "-y", "--yes", "--yes=-1", "--target", "--help", "-h"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--overwrite") out.overwrite = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "-y" || a === "--yes") out.yes = true;
    else if (a === "--yes=-1") out.yes = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--target") {
      const v = argv[++i];
      if (v === undefined || v.startsWith("-")) {
        throw new Error("--target requires a directory value (got nothing). Refusing to fall back to your live config.");
      }
      out.target = v;
    }
    else if (a.startsWith("--target=")) {
      const v = a.slice("--target=".length);
      if (!v) throw new Error("--target= requires a directory value (got empty). Refusing to fall back to your live config.");
      out.target = v;
    }
    else if (a.startsWith("-")) throw new Error(`unknown flag: ${a}`);
    else if (!out.cmd) out.cmd = a;
    else throw new Error(`unexpected argument: ${a}`);
  }
  return out;
}

function confirm(text) {
  process.stdout.write(`${text} (y/N) `);
  const buf = [];
  const wasRaw = process.stdin.isTTY;
  if (wasRaw) process.stdin.setRawMode?.(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    process.stdin.once("data", (d) => {
      const c = d.toString().trim().toLowerCase();
      if (wasRaw) process.stdin.setRawMode?.(false);
      process.stdin.pause();
      resolve(c === "y" || c === "yes");
    });
    process.stdin.once("error", reject);
  });
}

function printLogs(logs) {
  for (const l of logs) console.log(l);
}

function opencodeInstalled() {
  const probe = isWindows() ? "where" : "which";
  try {
    execFileSync(probe, ["opencode"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function warnOpencodeRequired() {
  console.log("\nWARNING: opencode is not installed (not found on PATH).");
  console.log("This patch only configures opencode — the CLI itself must be installed first.");
  console.log("Install opencode from the official site: https://opencode.ai/docs\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // --help/-h anywhere wins: never fall through into a live install prompt.
  const cmd = args.help ? "help" : args.cmd || "help";
  const configDir = args.target ? path.resolve(args.target) : opencodeConfigDir();

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    console.log(HELP);
    process.exit(0);
  }

  if (cmd === "validate") {
    const bundle = loadBundleConfig();
    const problems = [];
    if (!bundle.$schema) problems.push("opencode.json missing $schema");
    if (typeof bundle.lsp !== "boolean" && bundle.lsp !== true) problems.push("lsp must be true/boolean");
    if (bundle.mcp) {
      for (const [name, def] of Object.entries(bundle.mcp)) {
        if (!def.type || !["local", "remote"].includes(def.type)) problems.push(`mcp.${name}: missing/invalid type`);
        if (def.type === "local" && !Array.isArray(def.command)) problems.push(`mcp.${name}: local command must be an array`);
      }
    }
    const files = listBundleFiles();
    const pluginRefs = [...(bundle.plugin || []), ...(bundle.plugins || [])].filter(
      (p) => typeof p === "string" && p.startsWith("./plugins/") && !p.endsWith("/")
    );
    // opencode 2.x skips a configured plugin path that names a file, and both
    // 1.x and 2.x auto-discover plugins/, so the bundle must not list them.
    if (pluginRefs.length) {
      problems.push(`${pluginRefs.length} plugin entries name files; rely on plugins/ discovery instead`);
    }
    const pluginFiles = files.filter((f) => f.includes(`${path.sep}plugins${path.sep}`) && /\.tsx?$/.test(f) && !f.includes(`${path.sep}lib${path.sep}`));
    if (pluginFiles.length < 10) problems.push(`expected at least 10 bundled plugins, found ${pluginFiles.length}`);
    if (problems.length) {
      console.log("VALIDATION FAILED:");
      for (const p of problems) console.log("  -", p);
      process.exit(1);
    }
    console.log("VALIDATION OK — bundle is valid for opencode 1.x and 2.x.");
    console.log(`bundle: ${files.length} option files, ${Object.keys(bundle.mcp || {}).length} mcp servers, ${pluginFiles.length} plugins (discovered from plugins/), lsp=${bundle.lsp}`);
    process.exit(0);
  }

  if (cmd === "doctor") {
    const r = doctor(configDir);
    console.log(`config dir : ${r.configDir}`);
    console.log(`installed  : ${r.installed ? "yes" : "no"}`);
    console.log(`drift      : ${r.ok ? "none" : "found"}`);
    const show = (label, list) => {
      if (!list.length) return;
      console.log(`${label} (${list.length}):`);
      for (const x of list.slice(0, 20)) console.log(`  - ${x}`);
      if (list.length > 20) console.log(`  ... ${list.length - 20} more`);
    };
    show("deleted since install", r.missing);
    show("edited by you", r.modified);
    show("installed without a recorded hash", r.unrecorded);
    show("never installed", r.notInstalled);
    for (const n of r.notes) console.log(`note: ${n}`);
    process.exit(r.ok ? 0 : 1);
  }

  if (cmd === "status") {
    const s = status(configDir);
    console.log(`config dir : ${s.configDir}`);
    console.log(`installed  : ${s.installed ? "yes" : "no"}`);
    console.log(`has config : ${s.hasConfig ? "yes" : "no"}`);
    if (s.manifest) {
      console.log(`installed  : ${s.manifest.files.length} option files`);
      console.log(`installed at: ${s.manifest.installedAt}`);
    }
    if (fs.existsSync(path.join(configDir, "opencode.json"))) {
      const cfg = loadUserConfig(configDir);
      console.log(`mcp servers: ${Object.keys(cfg.mcp || {}).join(", ") || "none"}`);
      const discovered = fs.existsSync(path.join(configDir, "plugins"))
        ? fs.readdirSync(path.join(configDir, "plugins")).filter((f) => /\.tsx?$/.test(f)).length
        : 0;
      console.log(`plugins    : ${discovered} discovered under plugins/, ${(cfg.plugin || []).length} pinned in config`);
    }
    process.exit(0);
  }

  if (cmd === "install") {
    if (args.dryRun) {
      console.log(`dry-run install into ${configDir}`);
      if (!opencodeInstalled()) warnOpencodeRequired();
      const prev = status(configDir).manifest || {};
      const owned = prev.contents || {};
      const plan = planInstall({ configDir, overwrite: args.overwrite, owned });
      const retire = planRetire({ configDir, owned });
      const userCfg = loadUserConfig(configDir);
      const merged = mergedConfig(userCfg, loadBundleConfig());
      console.log(`- opencode.json: merge of ${Object.keys(userCfg).length} existing + bundle keys -> ${Object.keys(merged).length} keys`);
      console.log(`- memory MCP: ${userCfg.mcp?.memory ? "user already defines memory" : "bundle adds memory (binary auto-patched if found)"}`);
      console.log(`- plugins: discovered from plugins/ at startup; no config entries needed`);
      for (const a of plan) console.log(`  [${a.kind}] ${a.rel}`);
      for (const s of retire) console.log(`  [${s.modified ? "keep-edited" : "retire"}] ${s.rel}`);
      const count = (k) => plan.filter((a) => a.kind === k).length;
      console.log(`\nplan: ${count("copy")} new, ${count("update")} updated, ${count("overwrite")} overwrite, ${count("skip")} kept, ${retire.filter((s) => !s.modified).length} retired`);
      process.exit(0);
    }
    if (!args.yes) {
      console.log(`This patches opencode config at:\n  ${configDir}\nIt adds agents, commands, skills, plugins, mcp, lsp options.\n`)
      if (!opencodeInstalled()) warnOpencodeRequired();
      const ok = await confirm("Continue?");
      if (!ok) { console.log("aborted."); process.exit(1); }
    }
    else if (!opencodeInstalled()) {
      warnOpencodeRequired();
    }
    const { logs, summary } = install({ configDir, overwrite: args.overwrite });
    printLogs(logs);
    console.log(`\ninstalled ${summary.copied} new / ${summary.updated} updated / ${summary.overwritten} overwritten / ${summary.retired} retired option files into ${summary.configDir}`);
    if (summary.skipped > 0) console.log(`${summary.skipped} existing user files were kept (use --overwrite to replace)`);
    console.log("\nRestart opencode to load the new config.");
    process.exit(0);
  }

  if (cmd === "uninstall") {
    if (args.dryRun) {
      const { logs } = uninstall({ configDir, dryRun: true });
      printLogs(logs);
      process.exit(0);
    }
    if (!args.yes) {
      const ok = await confirm(`Remove opencodemeva patch from ${configDir}? This will not touch the rest of your opencode config.\nContinue?`);
      if (!ok) { console.log("aborted."); process.exit(1); }
    }
    const { logs, summary } = uninstall({ configDir });
    printLogs(logs);
    if (summary) console.log(`\nremoved ${summary.removed} option files from ${summary.configDir}`);
    console.log("\nRestart opencode to apply.");
    process.exit(0);
  }

  console.log(HELP);
  process.exit(1);
}

main().catch((e) => {
  console.error("error:", e.message);
  process.exit(1);
});