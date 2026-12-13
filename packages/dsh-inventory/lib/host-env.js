/**
 * Where this installation keeps its files, and whether this process may write
 * them.
 *
 * Every path the snapshot, the global switches and the update lane need is
 * resolved here, from the same three sources: the host context (`baseUrl`,
 * `profileContext`), the environment, and `$DSH_HOME` as the last resort. The
 * writers ask this module instead of re-deriving a path, so a switch cannot
 * disagree with the snapshot about which file it is editing.
 */
import {
  accessSync,
  constants as FS,
  existsSync,
  readFileSync,
  statSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { dshHome } from './dsh-home.js'

/** A `file:` URL or an existing plain path, as an absolute path; else undefined. */
export function pathFromBaseUrl(baseUrl) {
  if (baseUrl === undefined || baseUrl === null) return undefined
  const raw = String(baseUrl)
  try {
    const url = baseUrl instanceof URL ? baseUrl : new URL(raw)
    if (url.protocol === 'file:') return fileURLToPath(url)
  } catch {
    // not a URL — fall through to a plain path probe
  }
  return existsSync(raw) ? raw : undefined
}

/** The profile directory this plugin runs inside, when it can be named. */
export function resolveProfileDir(ctx) {
  const candidates = [
    pathFromBaseUrl(ctx?.baseUrl),
    process.env.DSH_PROFILE_DIR,
    join(dshHome(), 'profiles', 'desktop'),
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0 && existsSync(join(candidate, 'package.json'))) {
      return candidate
    }
  }
  return candidates.find((candidate) => typeof candidate === 'string') ?? null
}

/** The home-layer patch file: compiled after the profile layer, so it wins. */
export function homePatchPath() {
  return join(dshHome(), 'cordis.patch.yml')
}

/** The profile patch file a global switch persists into, when there is one. */
export function profilePatchPath(ctx) {
  const profileContext = ctx.get('profileContext')
  if (profileContext !== undefined && typeof profileContext?.patchPath === 'string' && profileContext.patchPath.length > 0) {
    return profileContext.patchPath
  }
  const dir = resolveProfileDir(ctx)
  return typeof dir === 'string' && dir.length > 0 ? join(dir, 'cordis.patch.yml') : null
}

/** Writable file, or a writable directory when the file itself is not there yet. */
export function isWritableFile(file) {
  try {
    accessSync(existsSync(file) ? file : dirname(file), FS.W_OK)
    return true
  } catch {
    return false
  }
}

/** A patch write target must be a regular file now, or creatable in its directory. */
export function writablePatchTarget(file) {
  try {
    if (existsSync(file)) return statSync(file).isFile() && accessSync(file, FS.W_OK) === undefined
    accessSync(dirname(file), FS.W_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Patch file text. `null` when the file is absent; `undefined` when it exists
 * but cannot be read (a directory squatting on the path, permissions) — the
 * caller must not guess a layer it cannot see.
 */
export function readPatchText(file) {
  if (file === null || !existsSync(file)) return null
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

/** The host's plugin manager, when this installation exposes one. */
export function pluginManager(ctx) {
  const manager = ctx.get('pluginManager')
  return manager !== undefined && manager !== null && typeof manager.setPluginEnabled === 'function' ? manager : undefined
}
