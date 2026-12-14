import { dualPlugin, isSessionEnd, pathOf } from "./lib/compat.ts"

interface SessionStats {
  startTime: number
  filesCreated: string[]
  filesEdited: string[]
  toolsUsed: Map<string, number>
  errors: string[]
}

let stats: SessionStats | null = null

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)

  if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

export default dualPlugin("opencodemeva.session-summary", {
  event: async (event) => {
    const props = event.properties ?? {}

    if (event.type === "session.created") {
      stats = {
        startTime: Date.now(),
        filesCreated: [],
        filesEdited: [],
        toolsUsed: new Map(),
        errors: [],
      }
      return
    }

    if (event.type === "file.edited") {
      if (stats && typeof props.file === "string" && !stats.filesEdited.includes(props.file)) {
        stats.filesEdited.push(props.file)
      }
      return
    }

    if (!isSessionEnd(event) || !stats) return

    const duration = Date.now() - stats.startTime
    const durationStr = formatDuration(duration)

    console.log(`\n${'═'.repeat(50)}`)
    console.log(`[Hook] SESSION SUMMARY`)
    console.log(`${'═'.repeat(50)}`)

    console.log(`\n[Hook] Duration: ${durationStr}`)

    console.log(`\n[Hook] Files:`)
    console.log(`   Created: ${stats.filesCreated.length}`)
    console.log(`   Edited:  ${stats.filesEdited.length}`)

    if (stats.filesCreated.length > 0) {
      console.log(`\n   New files:`)
      stats.filesCreated.slice(0, 5).forEach(f =>
        console.log(`   + ${f}`)
      )
      if (stats.filesCreated.length > 5) {
        console.log(`   ... and ${stats.filesCreated.length - 5} more`)
      }
    }

    if (stats.toolsUsed.size > 0) {
      console.log(`\n[Hook] Tools used:`)
      const sorted = [...stats.toolsUsed.entries()]
        .sort((a, b) => b[1] - a[1])
      sorted.slice(0, 5).forEach(([tool, count]) =>
        console.log(`   ${tool}: ${count}`)
      )
    }

    console.log(`\n${'═'.repeat(50)}\n`)

    stats = null
  },

  after: async (tool, args) => {
    if (!stats) return

    if (tool === 'write') {
      const fp = pathOf(args)
      if (fp && !stats.filesCreated.includes(fp)) stats.filesCreated.push(fp)
    }

    const count = stats.toolsUsed.get(tool) || 0
    stats.toolsUsed.set(tool, count + 1)
  },
})
