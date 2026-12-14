import { dualPlugin, isShellTool, pathOf, toolOutput } from "./lib/compat.ts";

export default dualPlugin("opencodemeva.tool-guardrails", {
  before: async (tool, args) => {
    if (!tool) return;

    // The shell tool is `bash` on opencode 1.x and `shell` on 2.x.
    if (isShellTool(tool)) {
      const command = typeof args.command === 'string' ? args.command : '';
      if (!command) return;

      // Block dev servers outside tmux (POSIX only — tmux doesn't exist on Windows)
      if (process.platform !== 'win32' && /npm run dev|pnpm dev|yarn dev|bun dev/.test(command)) {
        if (!process.env.TMUX) {
          throw new Error(
            '[Hook] Dev server must run in tmux for log access\n' +
            '[Hook] Use: tmux new-session -d -s dev "npm run dev"'
          );
        }
      }

      // Reminder for long-running commands
      if (/npm install|docker|pytest|cargo build/.test(command) && !process.env.TMUX) {
        console.warn('[Hook] Consider running in tmux for session persistence');
      }

      // Pre-push reminder
      if (command.trim().startsWith('git push')) {
        console.warn('[Hook] Review changes before push...');
      }
    }

    if (tool === "write") {
      const filePath = pathOf(args);

      // Block random .md/.txt files that aren't pack content or docs
      if (filePath && /\.(md|txt)$/.test(filePath)) {
          const fileName = filePath.split(/[/\\]/).pop() ?? '';
          const allowed = [
              'README.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
              'AGENTS.md', 'MIGRATE_HOOKS.md', 'TODO.md'
          ];

          // Allow pack content dirs (skills/commands/agents), .opencode, docs
          const segments = filePath.split(/[/\\]/);
          const isAllowedDir = segments.includes('skills') || segments.includes('commands')
            || segments.includes('agents') || segments.includes('.opencode')
            || segments.includes('docs');

          if (!allowed.includes(fileName) && !isAllowedDir && !fileName.startsWith('CLAUDE')) {
               throw new Error(
                  '[Hook] Unnecessary documentation file creation blocked. ' +
                  'Use README.md or the docs/ directory for documentation.'
                );
          }
      }
    }
  },

  after: async (tool, args, raw) => {
    if (!isShellTool(tool)) return;

    const command = typeof args.command === 'string' ? args.command : '';

    // Log PR creation
    if (command && /gh pr create/.test(command)) {
      const match = toolOutput(raw).match(/https:\/\/github.com\/[^/]+\/[^/]+\/pull\/\d+/);
      if (match) {
        console.log(`[Hook] PR created: ${match[0]}`);
      }
    }
  }
})
