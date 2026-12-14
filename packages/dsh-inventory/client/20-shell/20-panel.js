    // ---- shell: the panel frame ----------------------------------------------
    //
    // Owns the state, the four host actions, the scroll host, the rail, the
    // persistent live hosts and the notice strip. It renders the toolbar from
    // whatever the current view declares (20-shell/30-view-contract.js) and
    // knows no concrete control of its own.
    function pruneHiddenSkills(prev, payload) {
      const present = new Set((payload?.skills ?? []).map((skill) => skill?.name))
      const next = prev.filter((name) => present.has(name))
      if (next.length !== prev.length) writeHiddenSkills(next)
      return next
    }

    function InventoryPanel({ t, back }) {
      const [status, setStatus] = React.useState('loading')
      const [data, setData] = React.useState(null)
      const [message, setMessage] = React.useState('')
      const [query, setQuery] = React.useState('')
      const [wsQuery, setWsQuery] = React.useState('')
      // Official DSH bundles are noise for "what did I install"; hidden until
      // this switch is on.
      const [showOfficial, setShowOfficial] = React.useState(false)
      const [open, setOpen] = React.useState({
        packages: true,
        mcp: true,
        skills: false,
      })
      const [expanded, setExpanded] = React.useState({})
      // Navigation: 'global' is the tool overview, 'workspaces' the list,
      // 'workspace' the detail of `currentWorkspace` (a workspace id), 'sync'
      // the cross-machine manifest, and the last two the live settings that used
      // to have their own sidebar entries (web-search providers, prompt text).
      const [view, setView] = React.useState('global')
      // The live sections no longer fold in place: they navigate to their own
      // view, which is the single mount point for each component (#509).
      const [currentWorkspace, setCurrentWorkspace] = React.useState('')
      const [wsBusy, setWsBusy] = React.useState('')
      const [wsError, setWsError] = React.useState('')
      // Global (whole-installation) switch state: `globalBusy` is `kind|name`
      // for the row in flight, so only that row shows a spinner while every
      // switch stays disabled.
      const [globalBusy, setGlobalBusy] = React.useState('')
      const [globalError, setGlobalError] = React.useState('')
      const [globalNotice, setGlobalNotice] = React.useState('')
      // Vault moves: `vaultBusy` is `action|name` (or just `action` for in-all).
      const [vaultBusy, setVaultBusy] = React.useState('')
      const [vaultError, setVaultError] = React.useState('')
      const [detailOpen, setDetailOpen] = React.useState({ mcp: true, skills: true })
      // Skills hidden one by one from the list (by name, shared by every page and
      // remembered). `showHiddenSkills` is session-only: it reveals them so they
      // can be un-hidden again.
      const [hiddenSkills, setHiddenSkills] = React.useState(readHiddenSkills())
      const [showHiddenSkills, setShowHiddenSkills] = React.useState(false)
      // Apple's large-title pattern: the toolbar title only appears once the
      // large title has scrolled away. Threshold crossing only, so scrolling
      // does not re-render the panel.
      const [scrolled, setScrolled] = React.useState(false)

      // C2 (#531 t9): the refresh icon is never disabled, so two loads can be in
      // flight; without a sequence number the OLDER response lands last and puts
      // the previous snapshot back on screen (a write followed by a manual
      // refresh looked like the write had failed). Only the newest load commits.
      const loadSeq = React.useRef(0)
      const load = React.useCallback(async (force) => {
        const mine = ++loadSeq.current
        setStatus('loading')
        setMessage('')
        try {
          // The host keeps a 15s cache; only an explicit refresh pays the cost
          // of rescanning plugin packages and session logs.
          const response = await fetch(force === true ? `${ROUTE}?refresh=1` : ROUTE, {
            headers: { accept: 'application/json' },
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const payload = await response.json()
          if (mine !== loadSeq.current) return
          setData(payload)
          // Align the hidden list with the snapshot before it is displayed (#515).
          setHiddenSkills((prev) => pruneHiddenSkills(prev, payload))
          setStatus('ready')
        } catch (error) {
          if (mine !== loadSeq.current) return
          setMessage(error && error.message ? error.message : String(error))
          setStatus('error')
        }
      }, [])

      /**
       * Assign/remove one server or skill in one workspace. The host answers
       * `{ ok: true }` on success (and drops its snapshot cache, hence the
       * forced reload) or `{ ok: false, error }` with a display-ready message.
       */
      const runWorkspaceAction = React.useCallback(
        async ({ workspace, kind, action, name }) => {
          setWsBusy(`${workspace?.path ?? ''}|${kind}|${action}|${name}`)
          setWsError('')
          try {
            const response = await fetch(WORKSPACE_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ workspace: workspace?.path, kind, action, name }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            await load(true)
          } catch (error) {
            setWsError(error && error.message ? error.message : String(error))
          } finally {
            setWsBusy('')
          }
        },
        [load],
      )

      /**
       * Switch one MCP server or skill for the whole installation. The host
       * answers `{ ok, changed, live }`: `live: false` means the change landed in
       * cordis.patch.yml and only applies on the next start, so the panel says so
       * instead of pretending the running process already changed.
       */
      const runGlobalAction = React.useCallback(
        async ({ kind, name, enabled }) => {
          setGlobalBusy(`${kind}|${name}`)
          setGlobalError('')
          setGlobalNotice('')
          try {
            const response = await fetch(GLOBAL_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ kind, name, enabled }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            let live = true
            try {
              const payload = await response.json()
              if (payload && payload.live === false) live = false
            } catch {
              // No body: the write itself succeeded, treat it as live.
              live = true
            }
            await load(true)
            if (!live) setGlobalNotice(t('restartNeeded'))
          } catch (error) {
            setGlobalError(error && error.message ? error.message : String(error))
          } finally {
            setGlobalBusy('')
          }
        },
        [load, t],
      )

      /**
       * Move skills between the global root and the vault. The host answers
       * `{ ok, moved, skipped }`; `moved` is what the notice counts, and the
       * snapshot is reloaded because the skill list changed on disk.
       */
      const runVaultAction = React.useCallback(
        async ({ action, name }) => {
          setVaultBusy(typeof name === 'string' && name.length > 0 ? `${action}|${name}` : action)
          setVaultError('')
          setGlobalNotice('')
          try {
            const response = await fetch(VAULT_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(typeof name === 'string' && name.length > 0 ? { action, name } : { action }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            let moved = 0
            try {
              const payload = await response.json()
              if (payload && Array.isArray(payload.moved)) moved = payload.moved.length
            } catch {
              moved = 0
            }
            await load(true)
            if (moved > 0) setGlobalNotice(t('vaultDone').replace('{count}', String(moved)))
          } catch (error) {
            setVaultError(error && error.message ? error.message : String(error))
          } finally {
            setVaultBusy('')
          }
        },
        [load, t],
      )

      // The stylesheet is installed by boot (99-boot/10-apply.js): apply() runs
      // before this component mounts and installStyles() is idempotent, so a
      // second effect here only ever received the no-op cleanup (review C13.4).
      React.useEffect(() => {
        load(false)
      }, [load])

      const q = query.trim().toLowerCase()
      const toggle = (key) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }))
      const toggleDetail = (key) => setDetailOpen((prev) => ({ ...prev, [key]: !prev[key] }))
      const toggleItem = (key) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))
      const setSkillHidden = (name, hidden) => {
        const next = hidden === true ? [...hiddenSkills.filter((entry) => entry !== name), name] : hiddenSkills.filter((entry) => entry !== name)
        setHiddenSkills(next)
        writeHiddenSkills(next)
      }

      const backToChat =
        typeof back === 'function'
          ? h(
              'button',
              { type: 'button', style: S.back, className: 'inv-btn', onClick: () => back() },
              h(Icon, { name: 'chevronLeft', size: 18 }),
              t('back'),
            )
          : null

      // One shell for every state (issue #179): the rail and the scroll host
      // must be in the first paint. Before this, loading and error rendered a
      // single column, so opening the panel jumped to two columns when the
      // snapshot landed. Counts are passed only when data exists.
      const navRailFor = (rails) =>
        h(NavRail, {
          label: t('navRailLabel'),
          active: view === 'workspace' ? 'workspaces' : view,
          onSelect: setView,
          groups: [
            {
              title: t('navGroupOverview'),
              items: [
                // The glyph each view wears (issue 532, §2.4): data, not a
                // mapping inside NavRail — a new view is one more line here.
                { key: 'global', label: t('wsOverview'), count: rails?.overview, icon: 'grid' },
                { key: 'workspaces', label: t('wsWorkspaces'), count: rails?.workspaces, icon: 'folder' },
              ],
            },
            {
              title: t('navGroupConfig'),
              items: [
                { key: 'sync', label: t('syncView'), icon: 'refresh' },
                { key: 'providers', label: t('providerSection'), icon: 'globe' },
                { key: 'prompt', label: t('promptSection'), icon: 'message' },
                { key: 'credentials', label: t('credentialSection'), icon: 'lock' },
              ],
            },
          ],
        })

      const shell = (navNode, children, rails) =>
        h(
          'div',
          { style: S.root, className: 'inv-page' },
          navNode,
          h(
            'div',
            // H-01: this is a LAYOUT row, and it used to carry the class name
            // of the control material (.inv-body), so the content column picked
            // up a raised fill that pushed .inv-link / rail / badge under 4.5:1.
            // Layout and material are different namespaces.
            { style: S.body, className: 'inv-frame' },
            navRailFor(rails),
            h(
              'div',
              {
                // The scroll host: the rail stays put while the main column
                // scrolls under the sticky nav.
                className: 'inv-scroll',
                style: S.scrollHost,
                onScroll: (event) => {
                  const next = event.currentTarget.scrollTop > 24
                  if (next !== scrolled) setScrolled(next)
                },
              },
              h('div', { style: S.page }, ...children),
            ),
          ),
        )
      /**
       * The nav bar. Frame, not a view: it carries the panel's own exit (back to
       * chat, or back to the workspace list), the scrolling title and whatever
       * `kind: 'icon'` actions the current view declared.
       */
      const navBar = (iconActions, title) =>
        h(
          'div',
          { style: S.nav, className: 'inv-nav inv-glass inv-glass-nav' },
          view === 'workspace'
            ? h(
                'button',
                { type: 'button', style: S.back, className: 'inv-btn', onClick: () => setView('workspaces') },
                h(Icon, { name: 'chevronLeft', size: 18 }),
                t('wsBackToList'),
              )
            : backToChat,
          h(
            'span',
            {
              className: 'inv-nav-title',
              style: { ...S.navTitle, opacity: scrolled ? 1 : 0, transition: `opacity ${MOTION.base} ease` },
              'aria-hidden': 'true',
            },
            title,
          ),
          ...iconActions.map((action) =>
            h(
              'button',
              {
                key: action.id,
                type: 'button',
                style: S.iconBtn,
                className: 'inv-btn',
                'aria-label': action.label,
                title: action.title ?? action.label,
                'data-action': action.id,
                onClick: action.onClick,
              },
              // A refresh on top of existing data keeps the chrome and only needs
              // a lightweight "in flight" signal (#512): the skeleton branch
              // covers the first load, so the button itself spins.
              action.busy ? h('span', { style: S.spinner, className: 'inv-spin' }) : h(Icon, { name: action.icon, size: 19 }),
            ),
          ),
        )

      if (status === 'loading' && data === null) {
        // No snapshot yet, so no view has anything to declare. The frame keeps
        // its own retry affordance: this is the panel's loading state, not a
        // view's toolbar.
        return shell(
          navBar([{ id: 'refresh', icon: 'refresh', label: t('refresh'), title: t('refresh'), busy: false, onClick: () => load(true) }], t('title')),
          [
            h('div', { style: S.hero }, h('h3', { style: S.h1 }, t('title')), h('p', { style: S.subtitle }, t('loading'))),
            h(
              'div',
              { className: 'inv-card inv-glass', style: { ...S.card, padding: space(SPACE.lg), display: 'flex', flexDirection: 'column', gap: space(SPACE.md) } },
              h('div', { className: 'inv-skeleton', style: S.skeleton }),
              h('div', { className: 'inv-skeleton', style: { ...S.skeleton, width: '70%' } }),
              h('div', { className: 'inv-skeleton', style: { ...S.skeleton, width: '85%' } }),
            ),
          ],
        )
      }

      if (status === 'error' && data === null) {
        return shell(
          navBar([{ id: 'refresh', icon: 'refresh', label: t('refresh'), title: t('refresh'), busy: false, onClick: () => load(true) }], t('title')),
          [
            h('div', { style: S.hero }, h('h3', { style: S.h1 }, t('title'))),
            h(Notice, {
              t,
              tone: 'danger',
              variant: 'toast',
              text: t('error') + ' ' + (message ? '(' + message + ')' : ''),
              dismiss: { label: t('retry'), kind: 'primary', onClick: () => load(true) },
            }),
          ],
        )
      }

      // ---- what the shell derives for its own frame ---------------------------
      //
      // Only the frame's needs: the rail counts and the workspace the nav title
      // names. Everything a view displays (filtered lists, stats, the section
      // tree) is derived INSIDE that view from `data` — a shell that pre-chews a
      // view's data is how the two ended up disagreeing (D1/D12).
      const totals = snapshotTotals(data)
      const workspaceList = Array.isArray(data?.workspaces) ? data.workspaces : []
      const activeWorkspace = workspaceList.find((workspace) => workspace.id === currentWorkspace) ?? null
      const openWorkspace = (id) => {
        setCurrentWorkspace(id)
        setWsQuery('')
        setView('workspace')
      }

      // ---- the current view, and the toolbar it declares ----------------------
      const ui = UI
      const viewCtx = {
        t,
        data,
        actions: { load, workspace: runWorkspaceAction, global: runGlobalAction, vault: runVaultAction },
        ui,
        hidden: { hiddenSkills, showHiddenSkills, setShowHiddenSkills, setSkillHidden },
        state: {
          view,
          setView,
          query,
          setQuery,
          wsQuery,
          setWsQuery,
          showOfficial,
          setShowOfficial,
          open,
          toggle,
          expanded,
          toggleItem,
          detailOpen,
          toggleDetail,
          // C12: only what a view actually reads. The blocked flags are derived
          // by the one view that uses them (the overview), so there is no second
          // copy here that could disagree.
          globalBusy,
          vaultBusy,
          wsBusy,
          status,
          activeWorkspace,
          openWorkspace,
        },
      }
      const current = viewOf(view)
      const toolbarModel = current.toolbar(viewCtx)
      const head = current.header(viewCtx)
      const bodyBlocks = current.render(viewCtx)

      const iconActions = (toolbarModel?.actions ?? []).filter((action) => action.kind === 'icon')

      /**
       * The one mount point for each live component (#509).
       *
       * React identifies a component by the parent chain AND the key, so
       * rendering the same component under two different parents ("overview"
       * vs "dedicated view") is two different instances — navigating remounts
       * it and the local state (half-typed prompt, vault selection, sync form)
       * is discarded. Matching keys do not help: keys only separate siblings
       * inside one parent.
       *
       * So each component is rendered exactly once, as a direct child of this
       * page column, and views only toggle its visibility. The instance is
       * created on first render and survives every navigation.
       */
      const persistentHost = (key, visible, node) =>
        h(
          'div',
          {
            // Namespaced: the overview's live-settings links are direct siblings
            // of these hosts in the page column, and reusing a bare
            // 'providers' key here let React treat a link row and a host as the
            // same child — the row's DOM survived the view switch and the host
            // was patched into it. Keys only need to be unique among siblings.
            key: 'host-' + key,
            hidden: visible ? undefined : true,
            'aria-hidden': visible ? undefined : 'true',
            'data-host': key,
            // D6: visibility is a class, not three inline declarations, and the
            // spacing comes from the page column instead of 12/28px paddings
            // that matched no other block.
            className: visible ? 'inv-host' : 'inv-host inv-hidden',
            style: { display: visible ? 'flex' : undefined, flexDirection: 'column' },
          },
          node,
        )

      const persistentLiveHosts = [
        persistentHost('providers', view === 'providers', h(WebSearchProviders, { key: 'providers', t, ui })),
        persistentHost('credentials', view === 'credentials', h(CredentialVault, { key: 'credentials', t, ui })),
        persistentHost('prompt', view === 'prompt', h(PromptInjector, { key: 'prompt', t, ui })),
        persistentHost('sync', view === 'sync', h(SyncPanel, { key: 'sync-panel', t, ui, onReloadSnapshot: () => load(true) })),
      ]

      // C1 (#531 t9): the skeleton and the first-load error bar only cover the
      // data === null states, so a failed REFRESH stopped the spinner and said
      // nothing — `message` had no reader at all. The panel keeps the data it
      // already has and says so, with the one action that helps.
      const refreshFailed =
        status === 'error' && data !== null
          ? h(Notice, {
              key: 'refresh-error',
              t,
              tone: 'danger',
              text: t('refreshFailed') + (message ? ' (' + message + ')' : ''),
              dismiss: { label: t('retry'), kind: 'primary', onClick: () => load(true) },
            })
          : null

      // One Notice per status, four instances of the same primitive (D10).
      const notices = [
        refreshFailed,
        wsError.length > 0
          ? h(Notice, {
              key: 'ws-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('wsActionFailed')}: ${wsError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setWsError('') },
            })
          : null,
        globalError.length > 0
          ? h(Notice, {
              key: 'global-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('globalToggleFailed')}: ${globalError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setGlobalError('') },
            })
          : null,
        globalNotice.length > 0
          ? h(Notice, {
              key: 'global-notice',
              t,
              tone: 'info',
              icon: false,
              text: globalNotice,
              dismiss: { label: t('wsDismiss'), onClick: () => setGlobalNotice('') },
            })
          : null,
        vaultError.length > 0
          ? h(Notice, {
              key: 'vault-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('vaultFailed')}: ${vaultError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setVaultError('') },
            })
          : null,
      ]

      // The hero ROW (issue 532, D5): the view hands over `{ title, subtitle,
      // stamp }` and the shell decides where the stamp goes — a view never
      // positions page chrome. A view that declares no stamp (every view but the
      // overview) renders exactly the column it rendered before.
      const pageChildren = [
        h(
          'div',
          { key: 'hero', style: S.heroRow },
          h('div', { style: { ...S.hero, flex: '1 1 auto' } }, h('h3', { style: S.h1 }, head.title), head.subtitle),
          typeof head.stamp === 'string' && head.stamp.length > 0
            ? h('span', { key: 'stamp', style: S.stamp, 'data-stamp': 'generated' }, head.stamp)
            : null,
        ),
        // Toolbar returns the toolbar's nodes (a fragment, no hooks): spreading
        // it keeps the page column flat, so every block keeps its own flex rules.
        ...Toolbar({ model: toolbarModel }),
        // Live components are NOT rendered here. They live in one fixed host
        // below, so this branch only covers the views that own their body.
        ...bodyBlocks,
        ...persistentLiveHosts,
        ...notices,
      ]

      return shell(navBar(iconActions, view === 'workspace' && activeWorkspace ? activeWorkspace.title : t('title')), pageChildren, {
        overview: totals.packages + totals.mcp + totals.skills,
        workspaces: workspaceList.length,
      })
    }
