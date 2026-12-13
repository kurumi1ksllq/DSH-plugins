/**
 * Per-workspace assignment: give one registered workspace an MCP server or a
 * skill, or take one away.
 *
 * Everything here writes inside `<workspace>/.dsh/` and nowhere else, and only
 * after the request's `workspace` resolved to a REGISTERED directory. The
 * synthesized default workspace counts as registered too (issue #72): a card the
 * panel lists must be assignable.
 */
import {
  existsSync,
  lstatSync,
  readlinkSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { join } from 'node:path'

import { assignMcp, assignSkill, projectRootOf, removeMcp, removeSkill } from './assign.js'
import { readDefaultWorkspace } from './workspaces.js'
import { normalizeDir, pathKey } from './workspace-gate.js'
import { installedMcp, installedSkillPath, registeredWorkspaces } from './mcp-declaration.js'
import { invalidateSnapshot } from './snapshot-service.js'
import { methodNotAllowed, methodOf, readJsonBody } from './http-routes.js'
import { isForbiddenOrigin } from './http-guard.js'

/**
 * The default workspace, in the same shape the registry reports, only when the
 * registry does not already carry it.
 *
 * The snapshot synthesizes this card from `$DSH_HOME/storages/workspace.json`
 * when the registry omits it (or the registry service is down); a write path
 * that only matched the registry would show a card whose switches always
 * answer 404. The two sides must agree — every workspace the panel lists must
 * be assignable (issue #72).
 */
export function defaultWorkspaceEntry(ctx) {
  const id = readDefaultWorkspace()?.id
  if (id === undefined) return undefined
  if (registeredWorkspaces(ctx).some((entry) => entry?.id === id)) return undefined
  return readDefaultWorkspace()
}

/** Resolve a requested workspace path to a registered (or default) entry. */
export function findWorkspace(ctx, requested) {
  if (typeof requested !== 'string' || requested.trim() === '') return undefined
  let key
  try {
    key = pathKey(requested)
  } catch {
    return undefined
  }
  for (const entry of registeredWorkspaces(ctx)) {
    try {
      if (pathKey(entry.path) === key) return entry
    } catch {
      // An unparsable registered path cannot match a request.
    }
  }
  const fallback = defaultWorkspaceEntry(ctx)
  if (fallback?.path !== undefined) {
    try {
      if (pathKey(fallback.path) === key) return { id: fallback.id, title: fallback.title ?? '', path: fallback.path }
    } catch {
      // An unparsable default path cannot match either.
    }
  }
  return undefined
}

/**
 * Re-point a workspace's skill link after its target moved.
 *
 * A link written before the move still names the old directory; left alone it
 * dangles and the skill silently disappears from that workspace. Only links this
 * plugin would have written are touched — a real directory is never replaced.
 * @returns {boolean} whether a link was repaired
 */
export function relinkWorkspaceSkill(workspaceDir, { name, from, to }) {
  const root = join(projectRootOf(workspaceDir), '.dsh', 'skills')
  for (const target of [join(root, name), join(root, `${name}.md`)]) {
    let stat
    try {
      stat = lstatSync(target)
    } catch {
      continue
    }
    if (!stat.isSymbolicLink()) continue
    let link
    try {
      link = readlinkSync(target)
    } catch {
      continue
    }
    if (pathKey(link) !== pathKey(from)) continue
    try {
      unlinkSync(target)
    } catch {
      try {
        rmdirSync(target)
      } catch {
        continue
      }
    }
    try {
      symlinkSync(to, target, /\.md$/i.test(target) ? 'file' : process.platform === 'win32' ? 'junction' : 'dir')
    } catch {
      // Best effort: the workspace view reports a dangling link as unassigned.
    }
    return true
  }
  return false
}

/** Repair every registered workspace (and the synthesized default one) that linked a moved skill. */
export function relinkWorkspaces(ctx, moved) {
  let entries = registeredWorkspaces(ctx)
  // The snapshot also synthesizes the default workspace card when the registry
  // omits it; a link there must be repaired too, or the panel would show the
  // dangling row that the view promises to keep honest (issue #72).
  const fallback = defaultWorkspaceEntry(ctx)
  if (fallback?.path !== undefined && !entries.some((entry) => entry?.id === fallback.id)) {
    entries = [...entries, fallback]
  }
  for (const entry of entries) {
    const dir = typeof entry?.path === 'string' && entry.path.length > 0 ? entry.path : null
    if (dir === null || !existsSync(dir)) continue
    for (const item of moved) relinkWorkspaceSkill(dir, item)
  }
}

/**
 * `POST /inventory/workspace` — assign or remove one capability for one
 * workspace.
 * @returns {Promise<import('./http-routes.js').RouteResult>}
 */
export async function assignForWorkspace(ctx, req) {
  if (methodOf(req) !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const body = await readJsonBody(req, { empty: null, message: '请求体无法解析：' })
  const kind = body.kind
  const action = body.action
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (kind !== 'mcp' && kind !== 'skill') {
    return { status: 400, payload: { ok: false, error: 'kind 必须是 mcp 或 skill' } }
  }
  if (action !== 'add' && action !== 'remove') {
    return { status: 400, payload: { ok: false, error: 'action 必须是 add 或 remove' } }
  }
  if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }

  const workspace = findWorkspace(ctx, body.workspace)
  if (workspace === undefined) {
    return { status: 404, payload: { ok: false, error: `工作区未登记：${String(body.workspace)}` } }
  }
  const dir = workspace.path
  if (!existsSync(dir)) {
    return { status: 400, payload: { ok: false, error: `工作区目录不可用：${dir}` } }
  }

  let result
  try {
    if (kind === 'mcp') {
      if (action === 'remove') {
        result = removeMcp({ workspaceDir: dir, name })
      } else {
        const server = installedMcp(ctx, name)
        if (server === undefined) {
          return { status: 404, payload: { ok: false, error: `没有已安装的 MCP 服务器 ${name}` } }
        }
        result = assignMcp({ workspaceDir: dir, name, server })
      }
    } else if (action === 'remove') {
      result = removeSkill({ workspaceDir: dir, name })
    } else {
      const installed = installedSkillPath(name)
      if (installed === undefined) {
        return {
          status: 404,
          payload: { ok: false, error: `没有可链接的已安装技能 ${name}（运行时注册的技能没有磁盘目录）` },
        }
      }
      // A skill on a machine-wide root already reaches every workspace. Linking
      // it here is not "enable for this workspace": it duplicates the skill and
      // cannot override a global `disable-model-invocation` flag. Refuse instead
      // of writing a link that lies.
      if (installed.scope === 'global') {
        return {
          status: 400,
          payload: {
            ok: false,
            error: `技能 ${name} 在全局根上，所有工作区已经可用；按工作区开关只对仓库技能有意义`,
          },
        }
      }
      result = assignSkill({ workspaceDir: dir, name, sourcePath: installed.path })
    }
  } catch (error) {
    return { status: 500, payload: { ok: false, error: `写入失败：${error?.message ?? error}` } }
  }

  if (!result.ok) return { status: 400, payload: { ok: false, error: result.error } }
  invalidateSnapshot()
  return {
    status: 200,
    payload: { ok: true, workspace: normalizeDir(dir), kind, action, name, path: result.path },
  }
}



