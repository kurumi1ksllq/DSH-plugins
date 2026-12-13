/**
 * Domain entry: skills — what is on a skill root, what a skill points at, and
 * how one is switched off.
 *
 * Every cross-domain reference goes through an entry like this one; a domain
 * never reaches into another domain's files (#531). Re-exports only: an entry
 * that grows logic becomes a second implementation.
 *
 * `skill-selection` is here for `bin/skill-catalog.mjs`; that CLI predates the
 * entries and imports its module directly, which is allowed — it is outside
 * `lib/` and therefore outside the domain graph.
 */
export { applySkillEnabled, isSkillDisabled, setSkillEnabled } from '../skill-toggle.js'
export { DEFAULT_SKILL_ROOTS, SKILL_NAME, parseFrontmatter, scanSkillRoots } from '../scan-skills.js'
export { GLOBAL_SKILL_SOURCES, globalSkillRoots, skillRootsFor } from '../skill-roots.js'
export { attachDeps, buildSkillDeps, extractRefs, inside, resolveRef } from '../skill-deps.js'
export { applySelection, planSelection } from '../skill-selection.js'
