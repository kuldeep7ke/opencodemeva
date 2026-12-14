import { dualPlugin, isShellTool } from "./lib/compat.ts"

const DANGEROUS_COMMANDS = [
  /rm\s+-rf\s+[\/~]/,
  /rm\s+-rf\s+\*/,
  /rm\s+-rf\s+\.\./,
  />\s*\/dev\/sd[a-z]/,
  /mkfs\./,
  /dd\s+if=.*of=\/dev/,
  /chmod\s+-R\s+777/,
  /curl.*\|\s*(ba)?sh/,
  /wget.*\|\s*(ba)?sh/,
  /git\s+push.*--force\s+(origin\s+)?(main|master)/,
  /git\s+reset\s+--hard\s+origin/,
  /drop\s+database/i,
  /drop\s+table/i,
  /truncate\s+table/i,
  /delete\s+from\s+\w+\s*;?\s*$/i,
]

const WARNINGS = [
  { pattern: /npm\s+publish/, message: 'Publishing to npm registry' },
  { pattern: /docker\s+push/, message: 'Pushing Docker image' },
  { pattern: /kubectl\s+delete/, message: 'Deleting Kubernetes resources' },
  { pattern: /terraform\s+destroy/, message: 'Destroying Terraform infrastructure' },
  { pattern: /aws\s+.*delete/, message: 'Deleting AWS resources' },
]

function inspect(label: string, source: string) {
  if (!source) return

  for (const pattern of DANGEROUS_COMMANDS) {
    if (pattern.test(source)) {
      throw new Error(
        `Dangerous ${label} blocked: "${source.slice(0, 50)}..."\n` +
        `This could cause irreversible damage.`
      )
    }
  }

  for (const { pattern, message } of WARNINGS) {
    if (pattern.test(source)) {
      console.warn(`Warning: ${message}`)
      console.warn(`  Source: ${source.slice(0, 80)}`)
    }
  }
}

export default dualPlugin("opencodemeva.dangerous-command-blocker", {
  before: async (tool, args) => {
    // The shell tool is `bash` on opencode 1.x and `shell` on 2.x.
    if (isShellTool(tool)) {
      inspect("command", typeof args.command === 'string' ? args.command : '')
      return
    }

    // opencode 2.x code mode can call the shell from inside `code`, so a
    // shell-only guard is bypassable. Scan the program text as well.
    if (tool === 'execute') {
      inspect("code-mode program", typeof args.code === 'string' ? args.code : '')
    }
  },
})
