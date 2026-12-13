/**
 * Skill roots this installation scans, and which of them count as machine-wide.
 *
 * A "global" skill is one served by a root every workspace sees; a "project"
 * skill is served by the workspace's own `.dsh`/`.agents` tree. Rank decides
 * shadowing (lower wins), so the project roots must stay below the global ones.
 */
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

import { dshHome } from './dsh-home.js'

/**
 * Sources that are machine-wide rather than per-project. A skill on one of
 * these is what "global skill" means in the panel, and the only ones whose own
 * SKILL.md the global switch is allowed to edit.
 */
export const GLOBAL_SKILL_SOURCES = new Set(['custom', 'user-dsh', 'user-agents', 'bundled'])

/** Machine-wide skill roots: user homes, custom dirs, the bundled tree. */
export function globalSkillRoots() {
  const home = dshHome()
  const agentsHome = process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents')
  const roots = []
  const custom = (process.env.DSH_CUSTOM_SKILL_DIRS ?? '').split(delimiter).filter(Boolean)
  custom.forEach((dir, index) => roots.push({ dir, source: 'custom', rank: 300 + index }))
  roots.push({ dir: join(home, 'skills'), source: 'user-dsh', rank: 400 })
  roots.push({ dir: join(agentsHome, 'skills'), source: 'user-agents', rank: 500 })
  if (process.env.DSH_BUNDLED_SKILL_DIR) {
    roots.push({ dir: process.env.DSH_BUNDLED_SKILL_DIR, source: 'bundled', rank: 600 })
  }
  return roots
}

/** Every root scanned for one working directory, project roots first. */
export function skillRootsFor(cwd) {
  return [
    { dir: join(cwd, '.dsh', 'skills'), source: 'project-dsh', rank: 100 },
    { dir: join(cwd, '.agents', 'skills'), source: 'project-agents', rank: 200 },
    ...globalSkillRoots(),
  ]
}
