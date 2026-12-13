/**
 * Domain entry: MCP — installed server declarations, the patch layer a global
 * switch writes to, and the switch itself.
 *
 * Re-exports only (see `./skills.js`).
 */
export {
  declarationFromConfig,
  installedMcp,
  installedSkillPath,
  registeredWorkspaces,
} from '../mcp-declaration.js'
export { definedIds, patchIdOf, patchLayerOf, setPatchEnabled, writePatchEnabled } from '../global-patch.js'
export { toggleGlobal } from '../global-toggle.js'
