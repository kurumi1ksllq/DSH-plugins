/**
 * The update lane: move the checkout this plugin was LOADED FROM to the newest
 * upstream state.
 *
 * Deliberately separate from the sync lane, which clones into
 * `$DSH_HOME/plugin-repo`: this route has to move the tree the profile actually
 * loads, so it asks git for the top level above this file and refuses anything
 * that is not our own repository.
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { dshHome } from './dsh-home.js'
import {
  checkoutOverride,
  gitIn,
  localBundles,
  performUpdate,
  readCheckoutState,
  readLastOutcome,
  relationTo,
  remoteVersionsAt,
} from './plugin-update.js'
import { invalidateSnapshot } from './snapshot-service.js'
import { methodNotAllowed, methodOf, sendJson } from './http-routes.js'
import { isForbiddenOrigin } from './http-guard.js'

/** The remote-tracking ref the update follows. */
const UPDATE_TARGET = 'origin/main'

/**
 * The checkout this plugin is running from.
 *
 * Not `pluginRepoRoot()`: that one is where the *sync* lane clones a repository
 * into (`$DSH_HOME/plugin-repo`). The update button has to move the tree the
 * profile actually loads, so it asks git for the top level above this file.
 *
 * @returns {Promise<string|null>} absolute path, or null when this install is
 *   not a git checkout (a copied bundle inside a profile has no history to
 *   update from).
 */
async function pluginCheckoutRoot() {
  // An explicit override exists so an unusual layout (a copied bundle, a nested
  // clone) can name its repository, and so tests can point the route at a
  // throwaway checkout instead of the one this process was loaded from.
  const override = checkoutOverride()
  const here = dirname(fileURLToPath(import.meta.url))
  const top = override !== undefined && override.length > 0 ? { ok: true, stdout: override } : await gitIn(here, ['rev-parse', '--show-toplevel'])
  if (top.ok !== true || top.stdout.trim().length === 0) return null
  const root = top.stdout.trim()
  // A checkout that merely CONTAINS this bundle is not ours to move: the repo
  // may have been cloned inside another repository, or $HOME may itself be one.
  // Requiring our own packages/<name>/package.json keeps `git fetch` off
  // strangers' trees.
  const own = await gitIn(root, ['show', 'HEAD:packages/dsh-inventory/package.json'])
  if (own.ok !== true) return null
  try {
    return JSON.parse(own.stdout).name === 'dsh-inventory' ? root : null
  } catch {
    return null
  }
}

/** The directory the update outcome lives in. Resolved once, so tests can inject one. */
function updateStateDir() {
  return join(dshHome(), 'plugin-update')
}

/** `logger?.warn` without requiring a ctx in module scope. */
let warnSink = null
export function ctxLoggerWarn(message) {
  if (typeof warnSink === 'function') warnSink(message)
}

/** `GET /inventory/plugin-update` — checkout state, remote versions, last outcome. */
export async function handlePluginUpdate(ctx, req) {
  if (methodOf(req) !== 'GET') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }

  const repo = await pluginCheckoutRoot()
  if (repo === null) {
    return {
      status: 200,
      payload: {
        ok: false,
        error: 'this plugin is not running from a git checkout, so there is nothing to update from',
        last: readLastOutcome(updateStateDir()),
      },
    }
  }

  // Reading the remote needs a fetch. A failure here still leaves the local side
  // worth reporting: the panel shows the checkout's state and says why the remote
  // side is unknown.
  const fetched = await gitIn(repo, ['fetch', '--quiet', 'origin', 'main'], { timeoutMs: 60_000 })
  const state = await readCheckoutState(repo)
  const { relation, ahead, behind } = await relationTo(repo, UPDATE_TARGET)
  const local = await localBundles(repo)
  const remote = fetched.ok === true ? await remoteVersionsAt(repo, UPDATE_TARGET) : {}

  return {
    status: 200,
    payload: {
      ok: true,
      repo,
      branch: state.branch ?? null,
      head: state.head ?? null,
      clean: state.clean === true,
      dirty: state.dirty ?? [],
      relation,
      ahead,
      behind,
      ...(fetched.ok === true ? {} : { fetchError: fetched.error }),
      bundles: local.map((item) => ({
        name: item.name,
        version: item.version,
        nextVersion: remote[item.name] ?? null,
        updatable: typeof remote[item.name] === 'string' && remote[item.name] !== item.version,
      })),
      last: readLastOutcome(updateStateDir()),
    },
  }
}

/**
 * `POST /inventory/plugin-update/apply` — run the update.
 *
 * The sequence itself lives in `performUpdate` so it can be exercised on a
 * throwaway checkout; this handler's job is to name the real repository, the
 * real state directory and the real response — nothing else.
 */
export async function handlePluginUpdateApply(ctx, req, res) {
  if (methodOf(req) !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  warnSink = typeof ctx.logger?.warn === 'function' ? ctx.logger.warn.bind(ctx.logger) : null

  const repo = await pluginCheckoutRoot()
  if (repo === null) {
    return { status: 400, payload: { ok: false, error: 'this plugin is not running from its own git checkout' } }
  }

  const hmr = ctx.get('hmr')
  const reconcilable =
    hmr !== undefined && typeof hmr?.runExclusive === 'function'
      ? () => hmr.runExclusive(() => hmr.reconcileProfile())
      : undefined

  const result = await performUpdate({
    repo,
    stateDir: updateStateDir(),
    // The sequence answers mid-flight (progress frames), so it owns the response;
    // the route table must not write a second time afterwards.
    respond: (payload) => {
      if (res.writableEnded === true) return
      sendJson(res, 200, payload)
    },
    reconcile: reconcilable,
  })

  invalidateSnapshot()
  return { status: result?.ok === true ? 200 : 400, payload: result, answered: res.writableEnded === true }
}




