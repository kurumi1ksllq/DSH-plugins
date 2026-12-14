    // ---- runtime: loader opener, routes, shared browser state -----------------
    //
    // First shard of the browser half. Everything below is declared inside the
    // one factory scope the host hands us, so the ordering here is load-bearing:
    // the palette (10-design/00-tokens) must exist before the style objects
    // (10-design/10-styles) are evaluated, and this file is what everything
    // else is evaluated on top of.

window.__ModuleLoader__.load({
  id: 'dsh-inventory',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'inventory'
    const ROUTE = '/inventory/snapshot'
    const WORKSPACE_ROUTE = '/inventory/workspace'
    const GLOBAL_ROUTE = '/inventory/global'
    const VAULT_ROUTE = '/inventory/vault'
    const SYNC_ROUTE = '/inventory/sync'
    const SYNC_CONFIG_ROUTE = '/inventory/sync/config'
    const SYNC_PREVIEW_ROUTE = '/inventory/sync/preview'
    const SYNC_APPLY_ROUTE = '/inventory/sync/apply'
    // The prompt-inject state route lives in the runtime because TWO views read
    // it (the prompt editor and the providers page's hint); a view may not own
    // a constant another view needs.
    const PROMPT_ROUTE = '/prompt-inject/state'

    // Skills hidden one by one from the list, by name. Shared by the overview
    // and every workspace page, and remembered across panel opens.
    const HIDDEN_SKILLS_KEY = 'dsh-inventory:hidden-skills'

    function readHiddenSkills() {
      try {
        const stored = JSON.parse(window.localStorage.getItem(HIDDEN_SKILLS_KEY) ?? '[]')
        return Array.isArray(stored) ? stored.filter((name) => typeof name === 'string') : []
      } catch {
        // No localStorage (test harness, private mode) or garbage stored: hide nothing.
        return []
      }
    }

    function writeHiddenSkills(names) {
      try {
        window.localStorage.setItem(HIDDEN_SKILLS_KEY, JSON.stringify(names))
      } catch {
        // Hiding still works for this panel even when it cannot be remembered.
      }
    }
    /** Enter/Space activation for rows that are buttons in spirit. */
    function activate(run) {
      return (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        run()
      }
    }
