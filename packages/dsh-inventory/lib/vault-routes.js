/**
 * The vault: skills that are registered but inactive.
 *
 * A skill moved into the vault keeps its file but sits where no skill root
 * scans, so nothing loads it until it is moved back out. Moving one either way
 * has to repair the workspace links that pointed at it, or every workspace that
 * linked it silently loses the skill.
 */
import { invalidateSnapshot } from './shared/snapshot-cache.js'
import { scanSkillRoots } from './domains/skills.js'
import { sharedSkillRoots } from './domains/workspace.js'
import { moveIntoVault, moveOutOfVault } from './domains/vault.js'
import { relinkWorkspaces } from './workspace-assign.js'
import { methodNotAllowed, methodOf, readObjectBody } from './http-routes.js'
import { isForbiddenOrigin } from './http-guard.js'

/**
 * `POST /inventory/vault` — move skills between the vault and the live user
 * skill root.
 * @returns {Promise<import('./http-routes.js').RouteResult>}
 */
export async function changeVault(ctx, req) {
  if (methodOf(req) !== 'POST') return methodNotAllowed()
  if (isForbiddenOrigin(req)) return { status: 403, payload: { ok: false, error: 'forbidden-origin' } }
  const body = await readObjectBody(req, '请求体无法解析：', null, '仓库操作失败：')
  const action = body.action
  if (action !== 'in' && action !== 'out' && action !== 'in-all') {
    return { status: 400, payload: { ok: false, error: 'action 必须是 in、out 或 in-all' } }
  }

  const moved = []
  const skipped = []
  if (action === 'in-all') {
    for (const skill of scanSkillRoots(sharedSkillRoots()).skills) {
      if (skill.source === 'bundled') {
        skipped.push({ name: skill.name, reason: 'bundled' })
        continue
      }
      const result = moveIntoVault(skill)
      if (!result.ok) {
        skipped.push({ name: skill.name, reason: result.error })
        continue
      }
      moved.push(result)
    }
  } else {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (name === '') return { status: 400, payload: { ok: false, error: 'name 不能为空' } }
    if (action === 'in') {
      const skill = scanSkillRoots(sharedSkillRoots()).skills.find((item) => item.name === name)
      if (skill === undefined) return { status: 404, payload: { ok: false, error: `没有全局技能 ${name}` } }
      if (skill.source === 'bundled') {
        return { status: 400, payload: { ok: false, error: `随包技能 ${name} 不能移动（只读）` } }
      }
      const result = moveIntoVault(skill)
      if (!result.ok) {
        return { status: result.code === 'exists' ? 400 : 500, payload: { ok: false, error: result.error } }
      }
      moved.push(result)
    } else {
      const result = moveOutOfVault(name)
      if (!result.ok) {
        const status = result.code === 'missing' ? 404 : result.code === 'exists' ? 400 : 500
        return { status, payload: { ok: false, error: result.error } }
      }
      moved.push(result)
    }
  }

  if (moved.length > 0) relinkWorkspaces(ctx, moved)
  invalidateSnapshot()
  return { status: 200, payload: { ok: true, moved: moved.map((item) => item.name), skipped } }
}


