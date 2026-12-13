/**
 * The sync half of this plugin: publish this machine's inventory to a shared
 * plugin repository, and apply a manifest back onto this machine.
 *
 * Every handler reads the cached snapshot rather than rebuilding one: the cache
 * is invalidated explicitly by each write that changes what is installed
 * (assign, global toggle, vault, apply), so a warm cache is already the truth —
 * and a pull repeats on every panel poll, which must not cost a full scan of
 * every session and skill root each time. The publish path alone asks for a
 * forced rebuild, because what it writes to the repository is a durable claim
 * about this machine and has to reflect the disk at that moment.
 */
import { invalidateRemoteCache, syncApply, syncConfigure, syncPreview, syncPublish, syncStatus } from './sync-service.js'
import { readState, publicState } from './sync-state.js'
import { vaultDir } from './vault.js'
import { getSnapshot, invalidateSnapshot } from './snapshot-service.js'
import { resolveProfileDir } from './host-env.js'
import { dshHome } from './dsh-home.js'
import { join } from 'node:path'
import { methodNotAllowed, methodOf, queryOf, readJsonBody } from './http-routes.js'
import { isForbiddenOrigin } from './http-guard.js'

/** #371: how long a status read may reuse the remote manifest before re-fetching. */
export const SYNC_STATUS_TTL_MS = 30_000

/** Where a pulled plugin repository lives on this machine. */
function pluginRepoRoot() {
  const explicit = process.env.DSH_PLUGIN_REPO
  if (typeof explicit === 'string' && explicit.length > 0) return explicit
  return join(dshHome(), 'plugin-repo')
}

/** Everything `applyItems` needs to actually install a selection. */
function installContext(ctx) {
  return {
    profileDir: resolveProfileDir(ctx),
    repoRoot: pluginRepoRoot(),
    vaultDir: vaultDir(),
  }
}

/** `GET /inventory/sync` — the current sync state, plus the diff when configured. */
export async function handleSync(ctx, req) {
  if (methodOf(req) !== 'GET') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  // The panel polls this route; a rebuild per poll is the cost the cache exists
  // to avoid. `?refresh=1` is the escape hatch when the user knows the disk
  // changed behind this plugin's back.
  const query = queryOf(req)
  const snapshot = await getSnapshot(ctx, { refresh: query.get('refresh') === '1' })
  // #371: the remote TTL only ever applied when a caller passed `ttlMs`, and no
  // production caller did — the panel re-fetched the whole remote on every poll.
  // `?refresh=1` asks for a fresh read: bypass the remote TTL as well.
  const ttlMs = query.get('refresh') === '1' ? 0 : SYNC_STATUS_TTL_MS
  const status = await syncStatus({ snapshot, options: { ttlMs } })
  return { status: 200, payload: status }
}

/** `GET|POST /inventory/sync/config` — read or save the sync configuration. */
export async function handleSyncConfig(ctx, req) {
  const method = methodOf(req)
  if (method === 'GET') {
    return { status: 200, payload: { ok: true, state: publicState(readState()) } }
  }
  if (method !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const patch = await readJsonBody(req, { empty: {}, message: '请求体不是合法 JSON' })
  try {
    // #376: the save is async now — without the await the panel got a Promise
    // and a failed disk write was reported as success.
    return { status: 200, payload: { ok: true, state: await syncConfigure(patch) } }
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `保存配置失败：${error?.message ?? error}` } }
  }
}

/** `GET /inventory/sync/preview` — what a publish WOULD write, from the live disk. */
export async function handleSyncPreview(ctx, req) {
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  // A preview is what a publish WOULD write, so it must describe the disk as it
  // is now, not as the cache remembers it.
  const snapshot = await getSnapshot(ctx, { refresh: true })
  return { status: 200, payload: { ok: true, ...syncPreview({ snapshot }) } }
}

/**
 * `POST /inventory/sync/apply` — publish or apply, chosen by the body's
 * `action`.
 */
export async function handleSyncApply(ctx, req) {
  if (methodOf(req) !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const parsed = await readJsonBody(req, { empty: {}, message: '请求体不是合法 JSON' })
  // `publish` and `apply` share this route: the body says which.
  if (parsed?.action === 'publish') {
    // Publishing states a durable fact about this machine in a shared
    // repository, so it always reads the disk — the one path that keeps the
    // forced rebuild.
    const snapshot = await getSnapshot(ctx, { refresh: true })
    const result = await syncPublish({ snapshot, options: { force: parsed.force === true } })
    return { status: result.ok === true ? 200 : 400, payload: result }
  }
  // Applying only reads the local side to diff against the manifest; the cache
  // is invalidated below when anything was actually installed, and `applyItems`
  // runs an install that would dominate a cache miss anyway.
  const snapshot = await getSnapshot(ctx)
  const result = await syncApply({
    snapshot,
    selection: parsed?.selection,
    options: installContext(ctx),
  })
  if (result.applied > 0) {
    invalidateSnapshot()
    // #371 review: the next status read must not serve the pre-install rows.
    invalidateRemoteCache()
  }
  return { status: result.ok === true ? 200 : 400, payload: result }
}


