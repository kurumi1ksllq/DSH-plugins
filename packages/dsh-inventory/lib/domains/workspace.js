/**
 * Domain entry: workspace — the registered directories, what they declare, and
 * where a project's `.dsh/` sits inside one.
 *
 * Re-exports only (see `./skills.js`). `workspace-gate` is the mount planner the
 * `./gate` bundle entry consumes; that file is a bundle root, not a domain, so it
 * may keep importing the module directly.
 */
export {
  MCP_RELATIVE,
  SKILLS_RELATIVE,
  assignMcp,
  assignSkill,
  mcpFileOf,
  projectRootOf,
  readDeclaration,
  removeMcp,
  removeSkill,
  skillRootOf,
} from '../assign.js'
export {
  DEFAULT_DECLARATION_FILE,
  findDeclaration,
  normalizeDir,
  normalizeServer,
  parseDeclaration,
  pathKey,
  planMount,
} from '../workspace-gate.js'
export {
  collectWorkspaces,
  projectSkillRoots,
  readDefaultWorkspace,
  readWorkspaceMcp,
  sharedSkillRoots,
} from '../workspaces.js'
