/**
 * Single source of truth for `$DSH_HOME`.
 *
 * The codebase previously resolved the DSH home directory in several places
 * with slightly different env fallbacks (`DSH_HOME ?? homedir()`,
 * `DSH_HOME ?? HOME ?? USERPROFILE`, …). Every consumer now imports this one
 * helper: `process.env.DSH_HOME` when set, otherwise the OS home plus `.dsh`.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Resolve the DSH home directory.
 * @param {{DSH_HOME?: string, HOME?: string, USERPROFILE?: string}} [env] injectable for tests.
 * @returns {string} absolute path of the DSH home.
 */
export function dshHome(env = process.env) {
  // `??` alone keeps an EMPTY string, and `join('', '.dsh')` is the relative
  // path `.dsh` — inside whatever cwd the host happened to have (#387).
  // Windows services and CI wrappers do pass `HOME=`, so an empty value must be
  // treated exactly like an unset one.
  const pick = (value) => (typeof value === 'string' && value.length > 0 ? value : undefined)
  const explicit = pick(env.DSH_HOME)
  if (explicit !== undefined) return explicit
  return join(pick(env.HOME) ?? pick(env.USERPROFILE) ?? homedir(), '.dsh')
}
