/**
 * Environment Protection Plugin
 *
 * Prevents accidental exposure of sensitive environment files.
 * Blocks read/write operations on .env files and other sensitive configs.
 *
 * Loads on opencode 1.x and 2.x through the shared compat layer; see
 * plugins/lib/compat.ts for the runtime differences it hides.
 */

import * as path from "path"
import { contentOf, dualPlugin, isShellTool, pathOf } from "./lib/compat.ts"

// Patterns for sensitive files
const SENSITIVE_PATTERNS = [
  /\.env$/,
  /\.env\..+$/,           // .env.local, .env.production, etc.
  /credentials\.json$/,
  /secrets\.json$/,
  /\.pem$/,
  /\.key$/,
  /id_rsa/,
  /id_ed25519/,
  /\.p12$/,
  /\.pfx$/,
  /keystore/,
]

// Files that are allowed (overrides patterns)
const ALLOWED_FILES = [
  '.env.example',
  '.env.template',
  '.env.sample',
]

function isSensitiveFile(filePath: string): boolean {
  const basename = path.basename(filePath)

  // Check if explicitly allowed
  if (ALLOWED_FILES.includes(basename)) {
    return false
  }

  // Check against sensitive patterns
  return SENSITIVE_PATTERNS.some(pattern => pattern.test(basename))
}

const SECRET_PATTERNS = [
  /api[_-]?key\s*[:=]\s*["'][a-zA-Z0-9]{20,}["']/i,
  /secret[_-]?key\s*[:=]\s*["'][a-zA-Z0-9]{20,}["']/i,
  /password\s*[:=]\s*["'][^"']{8,}["']/i,
  /(api[_-]?key|secret[_-]?key|password|passwd|pwd|token)\s*[:=]\s*[^\s"'`]{12,}/i,
  /AKIA[0-9A-Z]{16}/,  // AWS Access Key
  /-----BEGIN (RSA |DSA |EC )?PRIVATE KEY-----/,
]

const SHELL_SECRET_COMMANDS = [
  /cat\s+.*\.env/,
  /echo\s+.*\$\{?[A-Z_]*KEY/i,
  /echo\s+.*\$\{?[A-Z_]*SECRET/i,
  /echo\s+.*\$\{?[A-Z_]*PASSWORD/i,
  /printenv/,
  /export\s+.*=.*["'][^"']{20,}["']/,
]

export default dualPlugin("opencodemeva.env-protection", {
  before: async (tool, args) => {
    const target = pathOf(args)

    // Check read operations
    if (tool === 'read' && target) {
      if (isSensitiveFile(target)) {
        throw new Error(
          `Access denied: "${path.basename(target)}" contains sensitive data.\n` +
          `If you need to reference environment variables, use .env.example as a template.`
        )
      }
    }

    // Check write operations
    if ((tool === 'write' || tool === 'edit') && target) {
      if (isSensitiveFile(target)) {
        throw new Error(
          `Write denied: cannot modify sensitive file "${path.basename(target)}".\n` +
          `Edit this file manually, or use .env.example for templates.`
        )
      }
    }

    // Check for secrets in content being written
    if (tool === 'write' || tool === 'edit') {
      const content = contentOf(args)
      for (const pattern of SECRET_PATTERNS) {
        if (content && pattern.test(content)) {
          throw new Error(
            `Secret detected: content appears to contain hardcoded credentials.\n` +
            `Use environment variables instead of hardcoding secrets.`
          )
        }
      }
    }

    // Also check shell commands (named `bash` on opencode 1.x, `shell` on 2.x)
    if (isShellTool(tool)) {
      const command = typeof args.command === 'string' ? args.command : ''
      for (const pattern of SHELL_SECRET_COMMANDS) {
        if (command && pattern.test(command)) {
          throw new Error(
            `Command blocked: this command may expose sensitive data.\n` +
            `Avoid printing or echoing environment variables with secrets.`
          )
        }
      }
    }
  },
})
