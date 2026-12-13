/**
 * Domain entry: commands — the two write routes that span several domains.
 *
 * This is the top of the domain graph, and it is here for one measured reason:
 * the graph is only acyclic if these three modules share a domain. `vault-routes`
 * repairs workspace links (`relinkWorkspaces` from `workspace-assign`), so a
 * vault domain holding the route would have to sit ABOVE `workspace`; but
 * `mcp-declaration` — which `workspace-assign` needs — reads the vault, so
 * `mcp` must sit ABOVE `vault`. Co-locating the three routes breaks the loop:
 *
 *   vault ≤ mcp-declaration ≤ workspace-assign ≤ vault-routes, vault-routes ≥ vault
 *
 * Neither route is a domain of its own: both are "one click, several files"
 * handlers, and separating them from the modules they orchestrate is what makes
 * the cycle. Re-exports only (see `./skills.js`).
 */
export { changeVault } from '../vault-routes.js'
export {
  assignForWorkspace,
  defaultWorkspaceEntry,
  findWorkspace,
  relinkWorkspaceSkill,
  relinkWorkspaces,
} from '../workspace-assign.js'
