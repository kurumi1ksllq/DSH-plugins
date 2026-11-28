// issue #271 F2: shared callback-style template substitution.
//
// `${name}` placeholders are replaced via a function callback, never
// `String.prototype.replaceAll` — the replacement string form treats
// `$&`/`$'`/`$1` in the VALUE as replacement patterns, so a query or key
// containing those characters could inject arbitrary captured text into the
// request URL, headers or body.

/**
 * Fill `${name}` placeholders from `vars`.
 * @param {string} template string containing `${name}` placeholders
 * @param {Record<string, string>} vars placeholder values (stringified)
 * @returns {string} the filled template; unknown placeholders are removed
 */
export function fillTemplateVars(template, vars) {
  if (typeof template !== 'string') return template
  return template.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
    const value = vars[name]
    return value === undefined ? '' : String(value)
  })
}
