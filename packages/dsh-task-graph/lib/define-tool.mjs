// dsh-task-graph -- resolve the host's `defineTool`, or a stand-in with the same
// contract.
//
// `@deepseek-ai/dsh-tools` is provided by the running host and is not
// installable in CI, so a top-level import would make this bundle unloadable on
// a clean runner (precedent: dsh-credential-vault's lib/define-tool.js and
// dsh-task-dispatcher's lib/role-tools.mjs). The stand-in keeps the one
// load-bearing behaviour: required parameters are rejected BEFORE the tool body
// runs, with the same `ToolArgsError` shape.

import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

/** Turn a compact parameter spec into JSON Schema (the stand-in path only). */
function parametersOf(spec) {
  const properties = {}
  const required = []
  for (const [name, entry] of Object.entries(spec ?? {})) {
    properties[name] = {
      // Pass through the declared type instead of defaulting every parameter to
      // string: a `number`/`boolean` parameter must keep its type in the schema
      // the stand-in produces, so tests exercise the same shape the host would.
      type: entry?.type ?? 'string',
      ...(entry?.description === undefined ? {} : { description: entry.description }),
      ...(entry?.enum === undefined ? {} : { enum: entry.enum }),
    }
    if (entry?.required === true) required.push(name)
  }
  return { type: 'object', properties, ...(required.length === 0 ? {} : { required }) }
}

/**
 * Resolve the runtime's `defineTool`, or a stand-in with the same contract.
 * @returns {(spec: object) => object}
 */
export function resolveDefineTool() {
  try {
    const mod = require('@deepseek-ai/dsh-tools')
    if (typeof mod?.defineTool === 'function') return mod.defineTool
  } catch {
    // Not installed: tests, a bare checkout, CI.
  }
  return (spec) => {
    const parameters = parametersOf(spec.parameters)
    const required = parameters.required ?? []
    return {
      name: spec.name,
      description: spec.description,
      parameters,
      output: spec.output,
      async execute(args, exec) {
        const missing = required.filter((name) => {
          const value = args?.[name]
          return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
        })
        if (missing.length > 0) {
          const error = new Error('invalid arguments: ' + missing.map((name) => 'missing required property "' + name + '"').join('; '))
          error.name = 'ToolArgsError'
          throw error
        }
        return spec.execute(args, exec)
      },
    }
  }
}
