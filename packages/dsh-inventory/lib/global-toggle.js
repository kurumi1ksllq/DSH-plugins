/**
 * Global capability switches: turn one MCP server row, or one machine-wide
 * skill, on or off for the whole installation.
 *
 * Two very different persistence models sit behind one route:
 *
 *   - an MCP row either goes through the host's `pluginManager` (applied live)
 *     or is written into the patch layer that actually defines its id (pending
 *     until the next start), and
 *   - a skill is switched by rewriting the flag in its own SKILL.md.
 *
 * Both refuse rather than write somewhere that would not take effect: a 400
 * with a reason is honest, a 200 over a dead write is not.
 */
import { isMcpServerModule } from './shared/mcp-client.js'
import { invalidateSnapshot } from './shared/snapshot-cache.js'
import { patchLayerOf, patchIdOf, writePatchEnabled } from './global-patch.js'
// The skill roots and the skill switch live in another domain: entry only.
import { globalSkillRoots, scanSkillRoots, setSkillEnabled, skillRootsFor } from './domains/skills.js'
import {
  homePatchPath,
  pluginManager,
  profilePatchPath,
  readPatchText,
  writablePatchTarget,
} from './host-env.js'
import { methodNotAllowed, methodOf, readObjectBody } from './http-routes.js'
import { isForbiddenOrigin } from './http-guard.js'

/** The live loader entry of one globally configured MCP server. */
function findMcpEntry(ctx, name) {
  const loader = ctx.get('loader')
  if (loader === undefined || typeof loader.entries !== 'function') return undefined
  for (const entry of loader.entries()) {
    const options = entry.options ?? {}
    if (!isMcpServerModule(options.name)) continue
    if (options.config?.serverName === name) return entry
  }
  return undefined
}

/**
 * The patch file a global-switch override for `id` must land in: the home
 * patch when that layer defines the id, the profile patch otherwise (the
 * historical behaviour, still right for bundle and profile-patch ids).
 * @returns {string|null} absolute path, or null when no writable target exists.
 */
function patchTargetFor(ctx, id) {
  const profilePatch = profilePatchPath(ctx)
  const homePatch = homePatchPath()
  const profileText = readPatchText(profilePatch)
  const homeText = readPatchText(homePatch)
  if (profileText === undefined || homeText === undefined) {
    // A layer we cannot read might define the id; writing anywhere would be a
    // guess, and a wrong guess is the dead write this route exists to avoid.
    return null
  }
  const layer = patchLayerOf({ id, profilePatch: profileText, homePatch: homeText })
  if (layer === 'home') {
    // Falling back to the profile patch here would silently resurrect the bug
    // this route exists to fix: the compositor drops a profile-layer disable
    // for an id the home layer inserts. A 400 is honest; a 200 with a dead
    // write is not.
    return writablePatchTarget(homePatch) ? homePatch : null
  }
  return profilePatch
}

/**
 * Enable or disable one global MCP server.
 *
 * The loader row is the authority for "is it running now". It only agrees with
 * the request when the plugin manager can apply the change live; the patch
 * fallback is a pending write (it lands on the next start), so it never
 * short-circuits on the loader's current state — otherwise a re-enable after a
 * fallback disable would be dropped and the row would come back disabled.
 * @returns {Promise<import('./http-routes.js').RouteResult>}
 */
async function toggleGlobalMcp(ctx, name, enabled) {
  const entry = findMcpEntry(ctx, name)
  if (entry === undefined) {
    return { status: 404, payload: { ok: false, error: `没有全局 MCP 服务器 ${name}` } }
  }

  // The layer decision comes before the manager: the built-in
  // `dsh-plugin-manager` persists into the profile patch only, and the
  // compositor applies the home patch after the profile one — a manager write
  // for a home-patch id is the dead write this route exists to avoid. Those
  // ids go through the layered patch fallback below, and they are pending
  // writes (`live: false`): the home layer is not hot-reloaded.
  const manager = pluginManager(ctx)
  const layerDecides = patchLayerOf({
    id: patchIdOf(entry),
    profilePatch: readPatchText(profilePatchPath(ctx)) ?? null,
    homePatch: readPatchText(homePatchPath()) ?? null,
  }) === 'home'
  if (manager !== undefined && !layerDecides) {
    if ((entry.disabled !== true) === enabled) {
      return { status: 200, payload: { ok: true, kind: 'mcp', name, enabled, changed: false, live: true } }
    }
    try {
      await manager.setPluginEnabled(entry.id, enabled)
    } catch (error) {
      return { status: 400, payload: { ok: false, error: `pluginManager 拒绝：${error?.message ?? error}` } }
    }
    invalidateSnapshot()
    const after = findMcpEntry(ctx, name)
    return {
      status: 200,
      payload: {
        ok: true,
        kind: 'mcp',
        name,
        enabled,
        changed: true,
        live: after !== undefined && (after.disabled !== true) === enabled,
        via: 'pluginManager',
      },
    }
  }

  // The compositor applies the profile patch first and the home patch last, so
  // an override in the profile layer can never reach an id the home layer
  // inserts (the disable runs before the insert exists and is silently
  // dropped). Write the override into the layer that actually defines the id.
  const patchPath = patchTargetFor(ctx, patchIdOf(entry))
  if (patchPath === null) {
    return { status: 400, payload: { ok: false, error: '没有可写的 patch 文件，无法持久化全局开关' } }
  }
  let result
  try {
    result = writePatchEnabled(patchPath, { id: patchIdOf(entry), enabled })
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `写入失败：${error?.message ?? error}` } }
  }
  invalidateSnapshot()
  return {
    status: 200,
    payload: { ok: true, kind: 'mcp', name, enabled, changed: result.changed, live: false, via: 'patch', path: patchPath },
  }
}

/** Names the runtime skill registry reports; these have no disk file to edit. */
async function runtimeSkillNames(ctx) {
  const registry = ctx.get('skills')
  if (registry === undefined || typeof registry.list !== 'function') return []
  try {
    const list = await registry.list({ cwd: process.cwd() })
    return (list ?? []).map((summary) => summary?.name).filter((item) => typeof item === 'string')
  } catch {
    return []
  }
}

/**
 * Enable or disable one global skill by rewriting its own frontmatter flag.
 *
 * Only machine-wide roots are switchable. A skill that exists but is
 * project-scoped, or is registered at runtime without a file, is a 400 with the
 * reason — not a 404, because the caller did name a real skill.
 * @returns {Promise<import('./http-routes.js').RouteResult>}
 */
async function toggleGlobalSkill(ctx, name, enabled) {
  const { skills } = scanSkillRoots(globalSkillRoots())
  const skill = skills.find((item) => item.name === name)

  if (skill === undefined) {
    const local = scanSkillRoots(skillRootsFor(process.cwd())).skills.find((item) => item.name === name)
    if (local !== undefined) {
      return {
        status: 400,
        payload: { ok: false, error: `技能 ${name} 是项目级技能（${local.source}），只能在工作区详情页处理` },
      }
    }
    if ((await runtimeSkillNames(ctx)).includes(name)) {
      return { status: 400, payload: { ok: false, error: `技能 ${name} 是运行时注册的，没有可写的 SKILL.md` } }
    }
    return { status: 404, payload: { ok: false, error: `没有全局技能 ${name}` } }
  }

  if (typeof skill.path !== 'string' || skill.path.length === 0) {
    return { status: 400, payload: { ok: false, error: `技能 ${name} 是运行时注册的，没有可写的 SKILL.md` } }
  }
  try {
    const result = setSkillEnabled({ path: skill.path, enabled })
    invalidateSnapshot()
    return { status: 200, payload: { ok: true, kind: 'skill', name, enabled, changed: result.changed, live: true, path: result.path } }
  } catch (error) {
    return { status: 400, payload: { ok: false, error: `技能开关失败：${error?.message ?? error}` } }
  }
}

/**
 * `POST /inventory/global` — enable or disable one global capability.
 * @returns {Promise<import('./http-routes.js').RouteResult>}
 */
export async function toggleGlobal(ctx, req) {
  if (methodOf(req) !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const body = await readObjectBody(req, '请求体无法解析：', null, '开关失败：')
  const kind = body.kind
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (kind !== 'mcp' && kind !== 'skill') {
    return { status: 400, payload: { ok: false, error: 'kind 必须是 mcp 或 skill' } }
  }
  if (typeof body.enabled !== 'boolean') {
    return { status: 400, payload: { ok: false, error: 'enabled 必须是布尔值' } }
  }
  if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }
  return kind === 'mcp' ? toggleGlobalMcp(ctx, name, body.enabled) : toggleGlobalSkill(ctx, name, body.enabled)
}

