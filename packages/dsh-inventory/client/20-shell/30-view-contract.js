    // ---- the view contract ----------------------------------------------------
    //
    // A view is ONE module in client/30-views/ that declares three things:
    //
    //   header(ctx)  -> { title, subtitle, stamp? }       the hero band; `stamp`
    //                                                     is optional text the
    //                                                     shell places at the row's
    //                                                     right edge (issue 532)
    //   toolbar(ctx) -> { actions, search?, stats? }      the toolbar model
    //   render(ctx)  -> node[]                            the body blocks
    //
    // `actions` is the view's COMPLETE toolbar declaration, in reading order:
    //
    //   ActionSpec = {
    //     id,                    // stable key; also rendered as data-action
    //     kind: 'chip'|'icon'|'stamp',
    //     label,                 // chip text, or the icon's aria-label
    //     title,                 // tooltip (icon)
    //     icon,                  // icon name (kind: 'icon')
    //     active,                // chip pressed state -> aria-pressed
    //     busy,                  // icon: render the spinner instead
    //     onClick,               // already bound by the view
    //   }
    //
    // The shell renders exactly that list: chips and stamps in the controls row
    // (Toolbar), icons in the nav bar. It hard-codes NO control of its own, so a
    // chip cannot leak into a view that did not declare it — that is the whole
    // mechanism behind "显示已隐藏 only exists on skill surfaces" (D1) and
    // "refresh is a view action, not a view-enum check" (D14).
    //
    // `search` is { value, placeholder, label, onChange }; `stats` is a ready
    // node (the view owns its own numbers, so the shell cannot pre-chew them and
    // disagree).
    //
    // ctx = { t, data, actions, ui, hidden, state }
    //   t        the bound translator
    //   data     the /inventory/snapshot payload (may be null)
    //   actions  the host writes: { load, workspace, global, vault }
    //   ui       the design layer: { S, C, T, SPACE, RADIUS, MOTION, WIDTH, FONT_MONO }
    //            — a view reads styles through this, never from the ambient
    //            token objects, so the layout dependency is visible in its props
    //   hidden   { hiddenSkills, showHiddenSkills, setShowHiddenSkills, setSkillHidden }
    //   state    the shell's state handles for this view (query, open, expanded,
    //            workspaceList, activeWorkspace, status, …)
    //
    // Rules a view must keep (checked by test/view-contract.test.mjs):
    //   · no view module mentions another view's component or view object;
    //   · no view module reads the ambient `S` / `STYLES` / `installStyles`
    //     (the design layer arrives as `ui`);
    //   · the toolbar of every view is a pure function of ctx — no module-level
    //     accumulation.
    function defineView(spec) {
      return spec
    }

    /** The view ids the rail can route to, in rail order. */
    const VIEW_IDS = ['global', 'workspaces', 'workspace', 'sync', 'providers', 'prompt', 'credentials']

    /**
     * Look up the view declaration for an id.
     *
     * A function, not an object literal: the declarations live in later shards
     * (30-views/), and a `const VIEWS = { global: globalView }` up here would
     * evaluate before those bindings exist. Resolving lazily keeps the ordering
     * rule to one line ("the shell renders, the views are already initialised").
     */
    function viewOf(id) {
      if (id === 'workspaces') return workspacesView
      if (id === 'workspace') return workspaceView
      if (id === 'sync') return syncView
      if (id === 'providers') return providersView
      if (id === 'prompt') return promptView
      if (id === 'credentials') return credentialsView
      return globalView
    }
