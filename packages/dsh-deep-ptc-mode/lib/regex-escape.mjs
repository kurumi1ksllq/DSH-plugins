// #278: single source for escaping a literal inside a RegExp.
//
// Two copies of this lived in sleep-lint.mjs and official-names.mjs. Both build
// a pattern from a tool name that can contain ( [ * . — the same class of bug
// #274 fixed in inventory, where an unescaped name broke the whole snapshot.

/**
 * Escape every RegExp metacharacter so `text` matches itself literally.
 * @param {string} text
 * @returns {string}
 */
export function escapeRegExp(text) {
  if (typeof text !== 'string') {
    // Coercing would build a pattern that matches "undefined" instead of
    // failing at the caller — a silent wrong answer beats no answer only never.
    throw new TypeError(`escapeRegExp expects a string, got ${typeof text}`)
  }
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}
