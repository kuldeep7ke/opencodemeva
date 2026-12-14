import * as fs from "fs"
import { spawnSync } from "node:child_process"
import { dualPlugin, isSessionEnd } from "./lib/compat.ts"

const TS_EXTENSIONS = ['.ts', '.tsx']

const modifiedTsFiles = new Set<string>()

// opencode 1.x gave plugins a `$` shell on the context; 2.x gives no equivalent,
// so commands run through node. Mirrors `$`: captures output, throws on non-zero.
function run(command: string) {
  const result = spawnSync(command, { shell: true, encoding: "utf8" })
  if (result.error) throw result.error

  const exitCode = result.status ?? 1
  const stdout = result.stdout ?? ""
  const stderr = result.stderr ?? ""
  if (exitCode !== 0) {
    const error: any = new Error(
      `Command failed with exit code ${exitCode}: ${command}\n${(stderr + stdout).trim()}`
    )
    error.exitCode = exitCode
    error.stdout = stdout
    error.stderr = stderr
    throw error
  }

  return { exitCode, stdout, stderr }
}

export default dualPlugin("opencodemeva.type-checker", {
  event: async (event) => {
    const props = event.properties ?? {}

    if (event.type === "file.edited") {
      const fp = typeof props.file === "string" ? props.file : ""
      const ext = fp.substring(fp.lastIndexOf('.'))
      if (fp && TS_EXTENSIONS.includes(ext)) {
        modifiedTsFiles.add(fp)
      }
      return
    }

    if (!isSessionEnd(event)) return
    if (modifiedTsFiles.size === 0) return

    try {
      // Skip projects without TypeScript config — avoids spurious TS18003 spam
      // on config-only repos (e.g. this pack) when a .ts file is edited.
      if (!fs.existsSync("tsconfig.json")) {
        modifiedTsFiles.clear()
        return
      }

      console.log(`\n[Hook] Running TypeScript check on ${modifiedTsFiles.size} modified files...`)

      const result = run(`npx tsc --noEmit`)

      if (result.exitCode === 0) {
        console.log(`[Hook] No TypeScript errors found`)
      } else {
        const detail = String(result.stderr || result.stdout || "").trim()
        if (detail) console.log(detail)
      }
    } catch (error: unknown) {
      const err = error as { stderr?: string; message?: string }
      console.log(`\n[Hook] TypeScript errors detected:`)
      console.log(err.stderr || err.message)
      console.log(`\n[Hook] Run 'npx tsc --noEmit' to see all errors`)
    } finally {
      modifiedTsFiles.clear()
    }
  },
})
