import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

/**
 * Does this module's process run the script directly (as opposed to being
 * imported by another module)?
 *
 * The naive `import.meta.url === `file://${resolve(argv[1])}`` compares two
 * differently-encoded forms: `import.meta.url` is always `file:///` with forward
 * slashes, while `resolve()` returns native separators. On POSIX the two happen
 * to line up, so the bug was invisible in CI — but on Windows the guard never
 * fired, and a directly-invoked script exited 0 with no output at all (#318).
 */
export function isInvokedDirectly({ argv1, moduleUrl } = {}) {
  if (typeof argv1 !== 'string' || argv1.length === 0) return false
  if (typeof moduleUrl !== 'string' || moduleUrl.length === 0) return false
  try {
    return resolve(argv1) === fileURLToPath(moduleUrl)
  } catch {
    return false
  }
}
