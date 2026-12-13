/**
 * The loader modules whose rows are one MCP server each — and the one predicate
 * every consumer asks.
 *
 * Two module ids, one row shape: the row's `config` carries `serverName` plus the
 * transport fields, and the row's own `disabled` field is how the server is
 * switched off. `@deepseek-ai/dsh-mcp-client` is the historical form;
 * `@deepseek-ai/dsh-mcp-manager/server` is the same thing registered with the
 * manager ("a composition layer adds, edits, switches off, or removes one server
 * ... a profile patch" — manager `lib/server-row.js`). Reading only the first id
 * reported ZERO servers on an install that had migrated, which is what the panel
 * showed as an empty MCP segment (#531).
 *
 * Consumers ask `isMcpServerModule`, never a literal: the list is the single
 * place a third row form would be added.
 */
export const MCP_CLIENT_MODULE = '@deepseek-ai/dsh-mcp-client'

/** Both row forms, one entry per server. */
export const MCP_SERVER_MODULES = Object.freeze([MCP_CLIENT_MODULE, '@deepseek-ai/dsh-mcp-manager/server'])

/** Is this loader module one MCP server row? */
export function isMcpServerModule(name) {
  return typeof name === 'string' && MCP_SERVER_MODULES.includes(name)
}
