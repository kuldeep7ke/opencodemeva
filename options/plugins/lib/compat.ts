/**
 * Runtime compatibility layer for opencode plugins.
 *
 * opencode 1.x and 2.x expose different plugin APIs:
 *   - 1.x calls `server()` and expects a keyed map of `tool.execute.*` hooks.
 *   - 2.x calls `setup(ctx)` and expects `ctx.tool.hook("execute.*", fn)`.
 *   - 1.x also calls `setup()` with a partial context that has no `tool` key.
 *
 * Tool identity differs too: 1.x reports the shell tool as `bash`, 2.x reports
 * it as `shell`. Arguments arrive on `output.args` in 1.x and `event.input` in
 * 2.x. Throwing from a before-hook aborts the call on both runtimes. Rewriting
 * a tool result is a 1.x capability; see `appendToolOutput`.
 */

export type ToolHook = (
  tool: string,
  args: Record<string, any>,
  raw: any,
) => void | Promise<void>

export type EventHook = (event: any) => void | Promise<void>

export interface DualHooks {
  /** Runs before the tool executes. Throwing blocks the call. */
  before?: ToolHook
  /** Runs after the tool executes. Read with `toolOutput`, rewrite with
   *  `appendToolOutput` (1.x only — 2.x does not pass the mutation on). */
  after?: ToolHook
  /** Session/permission/file events. */
  event?: EventHook
  /** Extra keys returned from the opencode 1.x `server()` map. */
  legacy?: Record<string, any>
}

export function normalizeTool(name: unknown): string {
  return String(name ?? "").toLowerCase()
}

export function isShellTool(name: unknown): boolean {
  const tool = normalizeTool(name)
  return tool === "bash" || tool === "shell"
}

/** Read tool arguments from whichever shape the runtime handed us. */
export function readArgs(primary: any, secondary?: any): Record<string, any> {
  for (const source of [secondary?.args, primary?.input, primary?.args, secondary]) {
    if (source && typeof source === "object") return source as Record<string, any>
  }
  return {}
}

/**
 * File path argument. opencode 1.x calls it `filePath`, 2.x calls it `path`.
 */
export function pathOf(args: Record<string, any>): string {
  const value = args?.filePath ?? args?.path
  return typeof value === "string" ? value : ""
}

/**
 * Text a write/edit tool would put on disk. 2.x `edit` carries `newString`
 * rather than `content`, so both are considered.
 */
export function contentOf(args: Record<string, any>): string {
  for (const value of [args?.content, args?.newString, args?.newText]) {
    if (typeof value === "string") return value
  }
  return ""
}

/**
 * The text a tool returned, read from whichever shape the runtime handed us.
 *
 * Measured against opencode 1.19.6 and 2.5.1:
 *   - 1.x after-hook: `{ title, output, metadata }` with the text on `output`.
 *   - 2.x after-hook: an event whose text sits one level deeper, on
 *     `result.output.output` (shell) or `result.output.content` (read), and
 *     mirrored into `result.content[].text`.
 */
export function toolOutput(raw: any): string {
  if (typeof raw?.output === "string") return raw.output
  const result = raw?.result
  if (typeof result === "string") return result
  if (typeof result?.output === "string") return result.output
  if (typeof result?.output?.output === "string") return result.output.output
  if (typeof result?.output?.content === "string") return result.output.content
  const parts = Array.isArray(result?.content) ? result.content : []
  const texts = parts.filter((p: any) => typeof p?.text === "string").map((p: any) => p.text)
  return texts.join("\n")
}

/**
 * Append to the tool result the model will read. Returns false when the
 * payload has no writable text field.
 *
 * Rewriting is honoured by opencode 1.x. On 2.5.1 the mutated event is not
 * what reaches the model (verified with a probe plugin: the model receives
 * "Tool result missing" for successful calls whether or not the payload was
 * changed), so callers that depend on injection must not assume 2.x support.
 */
export function appendToolOutput(raw: any, extra: string): boolean {
  if (raw && typeof raw.output === "string") {
    raw.output += extra
    return true
  }
  const result = raw?.result
  if (typeof result === "string") {
    raw.result = result + extra
    return true
  }
  if (result?.output && typeof result.output.output === "string") {
    result.output.output += extra
    if (Array.isArray(result.content)) rewriteTextParts(result.content, extra)
    return true
  }
  if (result?.output && typeof result.output.content === "string") {
    result.output.content += extra
    if (Array.isArray(result.content)) rewriteTextParts(result.content, extra)
    return true
  }
  if (typeof result?.output === "string") {
    result.output += extra
    return true
  }
  if (Array.isArray(result?.content)) return rewriteTextParts(result.content, extra)
  return false
}

function rewriteTextParts(parts: any[], extra: string): boolean {
  let done = false
  for (const part of parts) {
    if (part && typeof part.text === "string") {
      part.text += extra
      done = true
    }
  }
  return done
}

/**
 * True when the event marks the end of a session run.
 *
 * opencode 1.x emits `session.idle`; 2.x emits `session.execution.succeeded`
 * and `session.execution.failed`. `session.idle` still exists in the 2.x schema
 * but is not delivered to plugins, so both spellings are matched here.
 */
export function isSessionEnd(event: any): boolean {
  const type = String(event?.type ?? "")
  return type === "session.idle"
    || type === "session.execution.succeeded"
    || type === "session.execution.failed"
}

/**
 * Build a default export that loads on both runtimes from one hook definition.
 * The returned object satisfies the 2.x schema (`id` + `setup`) while keeping a
 * 1.x-shaped `server()` map.
 */
export function dualPlugin(id: string, hooks: DualHooks) {
  const hasToolApi = (ctx: any) => typeof ctx?.tool?.hook === "function"

  return {
    id,

    async setup(ctx: any) {
      // opencode 1.x reaches here with a partial context; only 2.x has tool hooks.
      if (!hasToolApi(ctx)) return

      if (hooks.before) {
        await ctx.tool.hook("execute.before", async (event: any) => {
          await hooks.before!(normalizeTool(event?.tool), readArgs(event), event)
        })
      }

      if (hooks.after) {
        await ctx.tool.hook("execute.after", async (event: any) => {
          await hooks.after!(normalizeTool(event?.tool), readArgs(event), event)
        })
      }

      if (hooks.event && typeof ctx.event?.subscribe === "function") {
        // 2.x hands back an async iterable of events whose payload lives on
        // `data`; 1.x pushes `{ type, properties }` into an `event` hook.
        const stream = await ctx.event.subscribe()
        const consume = async () => {
          for await (const ev of stream) {
            await hooks.event({ type: ev?.type, properties: ev?.data ?? {}, raw: ev })
          }
        }
        consume().catch(() => {})
      }
    },

    async server() {
      const map: Record<string, any> = {}

      if (hooks.before) {
        map["tool.execute.before"] = async (input: any, output: any) => {
          await hooks.before!(normalizeTool(input?.tool), readArgs(input, output), output ?? input)
        }
      }

      if (hooks.after) {
        map["tool.execute.after"] = async (input: any, output: any) => {
          await hooks.after!(normalizeTool(input?.tool), readArgs(input, output), output)
        }
      }

      if (hooks.event) map.event = async ({ event }: any) => hooks.event!(event)

      return { ...map, ...hooks.legacy }
    },
  }
}
