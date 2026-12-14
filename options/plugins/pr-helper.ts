import { dualPlugin, isSessionEnd } from "./lib/compat.ts"

const changedFiles = new Set<string>()
let sessionStartBranch: string | null = null

export default dualPlugin("opencodemeva.pr-helper", {
  event: async (event) => {
    const props = event.properties ?? {}

    if (event.type === "vcs.branch.updated") {
      if (props.branch) sessionStartBranch = props.branch
      return
    }

    if (event.type === "file.edited") {
      if (typeof props.file === "string") changedFiles.add(props.file)
      return
    }

    if (!isSessionEnd(event)) return
    if (changedFiles.size === 0) return

    const files = Array.from(changedFiles)
    changedFiles.clear()

    console.log(`\n[Hook] PR Helper Summary`)
    console.log(`${'─'.repeat(40)}`)

    if (sessionStartBranch) {
      console.log(`Branch: ${sessionStartBranch}`)
    }

    console.log(`\nFiles changed (${files.length}):`)
    files.slice(0, 10).forEach(f => console.log(`  • ${f}`))
    if (files.length > 10) {
      console.log(`  ... and ${files.length - 10} more`)
    }

    console.log(`\n[Hook] Suggested PR commands:`)
    console.log(`   git add -A`)
    console.log(`   git commit -m "feat: <description>"`)
    console.log(`   git push -u origin HEAD`)
    console.log(`   gh pr create --fill`)
  },
})
