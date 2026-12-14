import { spawnSync } from "node:child_process"
import { dualPlugin, isShellTool } from "./lib/compat.ts"

const GIT_COMMIT_PATTERN = /git\s+commit/

// opencode 1.x gave plugins a `$` shell on the context; 2.x gives no equivalent,
// so commands run through node. Mirrors `$`: captures output, throws on non-zero.
function run(command: string) {
  const result = spawnSync(command, { shell: true, encoding: "utf8" })
  if (result.error) throw result.error

  const exitCode = result.status ?? 1
  if (exitCode !== 0) {
    const stdout = result.stdout ?? ""
    const stderr = result.stderr ?? ""
    const error: any = new Error(
      `Command failed with exit code ${exitCode}: ${command}\n${(stderr + stdout).trim()}`
    )
    error.exitCode = exitCode
    error.stdout = stdout
    error.stderr = stderr
    throw error
  }

  return { exitCode, stdout: result.stdout ?? "", stderr: result.stderr ?? "" }
}

export default dualPlugin("opencodemeva.pre-commit-check", {
  before: async (tool, args) => {
    // The shell tool is `bash` on opencode 1.x and `shell` on 2.x.
    if (!isShellTool(tool)) return

    const command = typeof args.command === 'string' ? args.command : ''
    if (!GIT_COMMIT_PATTERN.test(command)) return

    try {
      const lintResult = run(`npm run lint --if-present --silent`)
      if (lintResult.exitCode !== 0) {
        console.warn(`[Hook] Lint errors detected. Consider fixing before commit.`)
      }

      const testResult = run(`npm test --if-present --silent`)
      if (testResult.exitCode !== 0) {
        console.warn(`[Hook] Test failures detected. Consider fixing before commit.`)
      }
    } catch {
      // Lint/test commands not available, skip
    }
  },

  after: async (tool, args) => {
    if (!isShellTool(tool)) return

    const command = typeof args.command === 'string' ? args.command : ''
    if (!GIT_COMMIT_PATTERN.test(command)) return

    console.log(`[Hook] Commit executed`)

    try {
      const status = run(`git log -1 --pretty=format:"%h %s"`)
      console.log(`   ${String(status.stdout).trim()}`)
    } catch {
      // Git not available
    }
  },
})
