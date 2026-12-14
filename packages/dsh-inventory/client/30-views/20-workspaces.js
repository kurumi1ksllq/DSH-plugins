    // ---- view: workspaces (list + per-workspace detail) ----------------------
    //
    // Two view ids share this module: the workspace LIST and one workspace's
    // DETAIL. Both are pure props components; the shell owns the state
    // (currentWorkspace, wsQuery, detailOpen) and hands it over, which is why the
    // detail page keeps its fold state when you leave and come back. Entering a
    // workspace clears the LIST query on purpose: the detail's search filters MCP
    // servers and skills, so carrying a workspace-name fragment over would filter
    // a list it was never meant for.
    //
    // The hidden-skills chip is declared HERE, by the detail's skills section,
    // and NOT by either page toolbar (#531 t5, D1): the workspace list does not
    // list skill rows, so a reveal chip there would reveal nothing. Hiding is a
    // shared display choice, and both pages exclude hidden names from the set
    // they count (D12), so "已开启 X/N" on the card describes exactly the rows the
    // detail page draws.

    /**
     * The one "how many skills of this workspace are on" computation, shared by
     * the card and the detail page (they used to derive it separately and could
     * disagree). A hidden name is out of the set on both pages, because the
     * detail page does not draw its row either — the two numbers have to describe
     * the same list.
     */
    function workspaceSkillSummary(installedSkills, workspace, hiddenSkills) {
      const hidden = Array.isArray(hiddenSkills) ? hiddenSkills : []
      const visible = workspaceSkillSet(installedSkills, workspace).filter((skill) => !hidden.includes(skill.name))
      return { visible, enabled: visible.filter(workspaceSkillEnabled).length }
    }

    /** The empty line a workspace list can end at, with its REASON (D12). */
    function workspaceEmpty(t, reason, none) {
      return h(EmptyState, { t, reason, none })
    }

    /** Workspace list: one head band, one grouped card, one row per workspace. */
    function WorkspaceList({ t, data, onEnter, query, hiddenSkills, ui }) {
      // Design layer through props (#531): a view module never reads the ambient
      // token objects, so its layout dependency is visible in its signature.
      const { S, T } = ui
      const all = Array.isArray(data?.workspaces) ? data.workspaces : []
      const installed = Array.isArray(data?.skills) ? data.skills : []
      const hidden = Array.isArray(hiddenSkills) ? hiddenSkills : []
      const q = typeof query === 'string' ? query.trim().toLowerCase() : ''
      const workspaces = all.filter((workspace) => q.length === 0 || `${workspace.title} ${workspace.path}`.toLowerCase().includes(q))
      const head = (count) =>
        h(
          'div',
          { style: S.sectionHeadRow },
          h(
            'div',
            // A static band, not a control: it carries the bar's material but it
            // does not fold and it is not clickable, so it stays a div.
            { className: 'inv-section-head', style: { ...S.sectionBar, cursor: 'default' } },
            h('span', { style: S.sectionTitle }, t('wsWorkspaces')),
            h('span', { style: S.sectionCount }, `${count}`),
          ),
        )
      const pane = (children) =>
        h('div', { className: 'inv-section-body inv-card inv-glass inv-panel', style: S.card, role: 'list' }, ...children)
      // The registry's own warnings belong to the page that renders the registry
      // (D4: a warning sits with the list it is about).
      const registryWarnings = warningsFor(data?.warnings, 'workspaces')
      // The block rhythm comes from S.viewStack (gap = one SPACE.lg step), not
      // from a margin on the head band: since issue 532 the section head row
      // carries no separator, so the column owns its own gap like every other
      // block stack in the panel.
      const column = (...blocks) => h('div', { style: S.viewStack }, ...blocks.filter((block) => block !== null && block !== undefined))
      // The head band and its pane are ONE group: the pane's own
      // --inv-section-gap is the whole gap, so the wrapper adds no second one.
      const group = (...blocks) => h('div', { style: S.groupStack }, ...blocks.filter((block) => block !== null && block !== undefined))
      const pageNotice = registryWarnings.length === 0 ? null : h(Warnings, { t, warnings: registryWarnings })
      if (data?.workspaceRegistryAvailable === false) return column(pageNotice, pane([h('div', { key: 'none', style: S.empty }, t('wsUnavailable'))]))
      if (all.length === 0) return column(pageNotice, pane([h('div', { key: 'none', style: S.empty }, t('wsNoWorkspaces'))]))
      if (workspaces.length === 0) return column(pageNotice, pane([workspaceEmpty(t, 'search')]))

      const rows = workspaces.map((workspace, index) => {
        const counts = workspace.counts ?? {}
        // Same set the detail page lists, so the card reads like the page's
        // "已开启 X/N": how many of this workspace's skills are on, out of all.
        const summary = workspaceSkillSummary(installed, workspace, hidden)
        const meta = [`MCP ${counts.declared ?? 0}`, `${t('skills')} ${summary.enabled}/${summary.visible.length}`].join(' · ')
        return h(ListRow, {
          key: `ws-${workspace.id}`,
          rowKey: `ws-${workspace.id}`,
          last: index === workspaces.length - 1,
          onClick: () => onEnter(workspace.id),
          'aria-label': `${t('wsOpen')} ${workspace.title}`,
          main: [
            h(
              'div',
              { key: 'title', style: S.subRow },
              h('span', { style: { ...T.listTitle, minWidth: 0, wordBreak: 'break-word' } }, workspace.title),
              workspace.default === true ? h(Badge, { label: t('wsDefault'), tone: 'success', dot: true }) : null,
              workspace.available === false ? h(Badge, { label: t('wsUnavailableDir'), tone: 'danger', dot: true }) : null,
            ),
            h('span', { key: 'path', style: S.rowMono }, workspace.path),
            h('span', { key: 'meta', style: S.rowSub }, meta),
          ],
          trailing: h(Icon, { name: 'chevronRight', size: 16, style: S.chevronMuted }),
        })
      })
      return column(pageNotice, group(head(workspaces.length), pane(rows)))
    }

    /**
     * Workspace detail: the MCP and skill sets of one workspace, one row each.
     * Rows that cannot be switched say why instead of showing a disabled switch
     * that still looks "on".
     */
    function WorkspaceDetail(props) {
      const { t, data, workspace, busy, onAssign, query, ui } = props
      const { S } = ui
      // Global-reachable skills are already on everywhere, so they sit behind
      // one collapsed header instead of padding the switchable rows.
      // C15 (#531 t9): this fold is SESSION-LOCAL on purpose — unlike the two
      // section folds it is not part of the shell's detailOpen, so leaving the
      // page and coming back starts it closed again, exactly like the list query
      // is cleared on entry. Pinned here so it is not 'fixed' back and forth.
      const [showGlobalSkills, setShowGlobalSkills] = React.useState(false)
      // Hidden skill names and the reveal switch are shared with the overview, so
      // a skill hidden once stays hidden on both pages.
      const hiddenSkills = Array.isArray(props.hiddenSkills) ? props.hiddenSkills : []
      const showHidden = props.showHiddenSkills === true
      const setSkillHidden = typeof props.onSetSkillHidden === 'function' ? props.onSetSkillHidden : () => {}
      const globalMcp = Array.isArray(data?.globalMcp) ? data.globalMcp : []
      const workspaces = Array.isArray(data?.workspaces) ? data.workspaces : []
      const installedMcp = Array.isArray(data?.mcp) ? data.mcp : []
      const installedSkills = Array.isArray(data?.skills) ? data.skills : []
      const blocked = typeof busy === 'string' && busy.length > 0
      const q = typeof query === 'string' ? query.trim().toLowerCase() : ''

      // MCP set = every installed server ∪ every server any workspace declares,
      // so a server another workspace already mounted can still be switched on.
      const declared = Array.isArray(workspace.mcp?.servers) ? workspace.mcp.servers : []
      const mcpNames = []
      for (const item of installedMcp) {
        const name = item?.server
        if (typeof name === 'string' && name.length > 0 && !mcpNames.includes(name)) mcpNames.push(name)
      }
      for (const other of workspaces) {
        for (const server of Array.isArray(other.mcp?.servers) ? other.mcp.servers : []) {
          const name = server?.name
          if (typeof name === 'string' && name.length > 0 && !mcpNames.includes(name)) mcpNames.push(name)
        }
      }
      mcpNames.sort((left, right) => left.localeCompare(right))

      const mcpRows = sortByEnabled(
        mcpNames
          .map((name) => {
            const declaredEntry = declared.find((server) => server?.name === name)
            const installedEntry = installedMcp.find((item) => item?.server === name)
            const transport = declaredEntry?.transport ?? installedEntry?.transport
            const detail = declaredEntry?.detail ?? installedEntry?.command ?? installedEntry?.url
            const isGlobal = globalMcp.includes(name)
            const isDeclared = declaredEntry !== undefined
            // A globally mounted server already reaches every workspace, so the
            // workspace switch could not change the outcome — the global switch
            // (overview page) owns this row. Only a globally off server is
            // decided here.
            const locked = isGlobal
            const isOn = isDeclared || isGlobal
            const sub = [transport, detail].filter((part) => typeof part === 'string' && part.length > 0).join(' · ')
            return {
              name,
              isOn,
              locked,
              isDeclared,
              declaredEntry,
              sub,
              search: `${name} ${sub} ${locked ? t('wsGlobalNote') : ''}`.toLowerCase(),
            }
          })
          .filter((row) => q.length === 0 || row.search.includes(q)),
        (row) => row.isOn,
        (row) => row.name,
      )

      const mcpNodes = mcpRows.map((row, index) =>
        h(ListRow, {
          key: `ws-mcp-${workspace.id}-${row.name}`,
          rowKey: `ws-mcp-${workspace.id}-${row.name}`,
          last: index === mcpRows.length - 1,
          main: [
            h('span', { key: 'name', style: S.rowTitle }, row.name),
            row.sub.length > 0 ? h('span', { key: 'endpoint', style: S.rowMono }, row.sub) : null,
            row.locked ? h('span', { key: 'note', style: S.rowSub }, t('wsGlobalNote')) : null,
          ],
          meta: [
            row.declaredEntry?.mountedAs && row.declaredEntry.mountedAs !== row.name
              ? h(Badge, { key: 'mountedAs', label: `${t('wsMountedAs')} ${row.declaredEntry.mountedAs}`, tone: 'success', dot: true })
              : null,
            // The suffix decides what a same-name declaration means: with a
            // gate suffix both copies mount (tools double up); without one the
            // runtime rejects the second serverName, so nothing extra mounts.
            row.locked && row.isDeclared
              ? h(Badge, { key: 'conflict', label: t(data?.gateServerNameSuffix ? 'wsGlobalDuplicate' : 'wsSameNameConflict'), tone: 'warning', dot: true })
              : null,
          ],
          // Order (D7): the lock statement is this row's control, then the switch,
          // then the busy spinner.
          trailing: [
            row.locked
              ? h('span', { key: 'lock', style: S.lockLabel }, h(Icon, { name: 'lock', size: 14 }), ` ${t('wsGlobalMounted')}`)
              : h(Switch, {
                  key: 'switch',
                  checked: row.isOn,
                  disabled: blocked,
                  label: row.name,
                  stateLabel: row.isOn ? t('wsSwitchOn') : t('wsSwitchOff'),
                  onToggle: () => onAssign({ workspace, kind: 'mcp', action: row.isDeclared ? 'remove' : 'add', name: row.name }),
                }),
            blocked && busy.includes('|mcp|') && busy.endsWith(`|${row.name}`) ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
          ],
        }),
      )

      // Skill set of this workspace, shared with the workspace card so both
      // numbers are the same set. Runtime registrations never enter it.
      const allSkills = workspaceSkillSet(installedSkills, workspace)
      const skillRows = sortByEnabled(
        allSkills
          .map((skill) => {
            const assigned = skill.assigned === true
            const linked = skill.linked === true
            const shadowed = skill.shadowed === true || skill.disabled === true
            // A skill on a machine-wide root already reaches every workspace, and
            // linking it into the project root would only duplicate it (rank 100
            // shadows rank 400). A globally shadowed skill stays shadowed too: the
            // link points at the same SKILL.md. So only a vaulted skill — which no
            // root scans — needs a workspace switch. The host enforces the same
            // rule on POST /inventory/workspace.
            const globalReachable = skill.global === true && skill.vaulted !== true
            const enabled = workspaceSkillEnabled(skill)
            const locked = assigned ? !linked : globalReachable
            const reason = assigned
              ? linked
                ? null
                : t('wsNotLinked')
              : globalReachable
                ? shadowed
                  ? t('wsGlobalSkillOff')
                  : t('wsGlobalSkillOn')
                : null
            const note = assigned
              ? linked
                ? globalReachable
                  ? t('wsDuplicateNote')
                  : null
                : t('wsNotLinkedNote')
              : globalReachable
                ? shadowed
                  ? t('wsGlobalSkillOffNote')
                  : t('wsGlobalSkillOnNote')
                : null
            return {
              skill,
              assigned,
              enabled,
              shadowed,
              locked,
              // Which part of the page this row belongs to. 'global' rows are
              // already on everywhere and are collected behind one collapse
              // header, so the switchable rows stay near the top.
              group: assigned ? 'workspace' : globalReachable ? 'global' : 'workspace',
              reason,
              note,
              search: `${skill.name} ${skill.description ?? ''} ${skill.source ?? ''}`.toLowerCase(),
            }
          })
          .filter((row) => (showHidden || !hiddenSkills.includes(row.skill.name)) && (q.length === 0 || row.search.includes(q))),
        (row) => row.enabled,
        (row) => String(row.skill.name),
      )

      const skillRowNode = (row, last) => {
        const skill = row.skill
        const isHidden = hiddenSkills.includes(skill.name)
        return h(ListRow, {
          key: `ws-skill-${workspace.id}-${skill.name}`,
          rowKey: `ws-skill-${workspace.id}-${skill.name}`,
          last,
          // Only the text column steps back: dimming the row would dim its
          // controls and read as disabled while they are still operable.
          mainStyle: isHidden ? S.rowTextHidden : undefined,
          main: [
            h(
              'div',
              { key: 'title', style: S.subRow },
              h('span', { style: S.rowTitle }, skill.name),
              h(Badge, { label: skill.source ? sourceLabel(t, skill.source) : 'disk' }),
              row.shadowed ? h(Badge, { label: t('shadowed'), tone: 'warning', dot: true }) : null,
            ),
            row.note ? h('span', { key: 'note', style: S.rowSub }, row.note) : null,
            skill.description ? h('span', { key: 'description', style: S.note }, skill.description) : null,
          ],
          // Order (D7): inline buttons (hide), then the switch, then the spinner.
          trailing: [
            h(RowIconButton, {
              key: 'hide',
              label: isHidden ? `${t('unhideSkill')} ${skill.name}` : `${t('hideSkill')} ${skill.name}`,
              icon: isHidden ? 'eye' : 'eyeOff',
              onClick: () => setSkillHidden(skill.name, !isHidden),
            }),
            row.locked
              ? h('span', { key: 'lock', style: S.lockLabel }, h(Icon, { name: 'lock', size: 14 }), ` ${row.reason}`)
              : h(Switch, {
                  key: 'switch',
                  checked: row.assigned,
                  disabled: blocked,
                  label: skill.name,
                  stateLabel: row.assigned ? t('wsSwitchOn') : t('wsSwitchOff'),
                  onToggle: () => onAssign({ workspace, kind: 'skill', action: row.assigned ? 'remove' : 'add', name: skill.name }),
                }),
            // In-flight feedback for the skill row, matching the MCP row above (#511):
            // the global `blocked` flag disables every switch, but only the row in
            // flight shows a spinner.
            blocked && busy.includes('|skill|') && busy.endsWith(`|${skill.name}`) ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
          ],
        })
      }

      // Two blocks: what this workspace decides, then what the machine already
      // provides. The second block has no switches at all, so folding it away is
      // free — and it keeps the workspace's own switches in the first screenful.
      const localSkillRows = skillRows.filter((row) => row.group === 'workspace')
      const globalSkillRows = skillRows.filter((row) => row.group === 'global')
      const globalFold = h(
        'button',
        {
          key: `ws-skills-global-${workspace.id}`,
          type: 'button',
          // A fold header: it is a control, so it carries the glass material
          // like every other button, and `inv-fold-header` keeps its divider
          // instead of the default rounded fill.
          className: 'inv-btn inv-fold-header',
          'aria-expanded': showGlobalSkills ? 'true' : 'false',
          title: t('wsGlobalSkillsFoldHint'),
          style: { ...S.foldHeader, ...(globalSkillRows.length === 0 ? S.foldHeaderEmpty : {}) },
          onClick: () => setShowGlobalSkills((prev) => !prev),
        },
        h('span', { className: 'inv-chev', style: { ...S.chev, transform: showGlobalSkills ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 })),
        h('span', { style: S.rowTitle }, t('wsGlobalSkillsFold')),
        h('span', { style: S.sectionCount }, `${globalSkillRows.length} ${t('wsItemCount')}`),
      )
      const skillNodes = [
        ...localSkillRows.map((row, index) => skillRowNode(row, globalSkillRows.length === 0 && index === localSkillRows.length - 1)),
        globalSkillRows.length === 0 ? null : globalFold,
        ...(showGlobalSkills ? globalSkillRows.map((row, index) => skillRowNode(row, index === globalSkillRows.length - 1)) : []),
      ].filter(Boolean)

      // "On" means on *because of this workspace*: a globally mounted server is
      // already on everywhere and is counted separately, so the two numbers
      // never describe the same row.
      const declaredOn = mcpRows.filter((row) => row.isOn && !row.locked).length
      const globalCount = mcpRows.filter((row) => row.locked).length
      // Counts come from the rows on screen: the header's "N 项" and the "X/Y"
      // hint must always describe the same list, hidden rows included — and the
      // same set the workspace card counts. "全局 K" is a subset marker, not a
      // second total.
      const skillsOn = skillRows.filter((row) => row.enabled).length
      const hiddenHere = allSkills.filter((skill) => hiddenSkills.includes(skill.name)).length
      // #277 R18 F2: a declaration inherited from a parent directory must say
      // so, or the card claims this workspace declares servers it does not.
      const inheritedFrom =
        workspace.mcp?.inherited === true && typeof workspace.mcp.declaredIn === 'string'
          ? `${t('wsInheritedDeclaration')}: ${workspace.mcp.declaredIn}`
          : undefined
      const mcpStatus =
        workspace.mcp?.status === 'invalid'
          ? `${t('wsInvalidDeclaration')}: ${workspace.mcp.error ?? ''}`
          : workspace.mcp?.status === 'missing'
            ? t('wsNoDeclaration')
            : inheritedFrom
      const mcpHint = [`${t('wsSwitchOn')} ${declaredOn}`, globalCount > 0 ? `${t('wsGlobalShort')} ${globalCount}` : null, mcpStatus]
        .filter(Boolean)
        .join(' · ')
      const skillsHint = [
        `${t('wsSwitchOn')} ${skillsOn}/${skillRows.length}`,
        globalSkillRows.length > 0 ? `${t('wsGlobalShort')} ${globalSkillRows.length}` : null,
        hiddenHere > 0 ? `${t('wsHiddenShort')} ${hiddenHere}` : null,
      ]
        .filter(Boolean)
        .join(' · ')

      // The detail's skill section owns the reveal chip (D1): it filters THIS
      // list, and the list page has no skills to filter.
      const hiddenChip =
        hiddenSkills.length === 0
          ? null
          : h(Chip, {
              id: 'hiddenSkills',
              label: `${t('showHiddenSkills')} ${hiddenSkills.length}`,
              title: t('hiddenSkillsHint'),
              active: showHidden,
              onClick: () => props.onToggleHidden((prev) => !prev),
            })

      return h(
        'div',
        // Two Sections, one block rhythm: the page column's block gap is not
        // available inside this view, so the local stack declares it once
        // (S.viewStack), exactly like the page column does (issue 532).
        { style: S.viewStack },
        h(
          Section,
          {
            key: 'ws-mcp',
            t,
            title: t('wsMcpSection'),
            hint: mcpHint,
            count: mcpRows.length,
            open: props.mcpOpen,
            onToggle: props.onToggleMcp,
          },
          [mcpRows.length === 0 ? workspaceEmpty(t, q.length > 0 ? 'search' : 'none', 'noMcp') : mcpNodes],
        ),
        h(
          Section,
          {
            key: 'ws-skills',
            t,
            title: t('wsSkillsSection'),
            hint: skillsHint,
            count: skillRows.length,
            open: props.skillsOpen,
            onToggle: props.onToggleSkills,
            tools: [hiddenChip],
          },
          [
            skillRows.length === 0
              ? workspaceEmpty(
                  t,
                  q.length > 0 ? 'search' : hiddenSkills.length > 0 && !showHidden ? 'hidden' : 'none',
                  hiddenSkills.length > 0 && !showHidden ? 'hiddenSkillsEmpty' : 'noSkills',
                )
              : skillNodes,
          ],
        ),
      )
    }

    /**
     * The toolbar both workspace views declare. One function, so the list and the
     * detail can never drift into "one has a refresh, the other does not", and so
     * a chip can only appear here if THIS page declares one — neither does (D1).
     */
    function workspaceToolbar(ctx, searchKey) {
      const { t, actions, state } = ctx
      return {
        // C13.3: the snapshot chrome is declared once, in the model.
        actions: snapshotChrome(ctx),
        search: { value: state.wsQuery, placeholder: t(searchKey), label: t(searchKey), onChange: state.setWsQuery },
      }
    }

    const workspacesView = defineView({
      id: 'workspaces',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('title'), subtitle: h('p', { style: ui.S.subtitle }, t('subtitle')) }
      },
      toolbar(ctx) {
        return workspaceToolbar(ctx, 'wsSearchList')
      },
      render(ctx) {
        const { t, data, hidden, state } = ctx
        return [
          h(WorkspaceList, {
            key: 'ws-list',
            t,
            data,
            onEnter: state.openWorkspace,
            query: state.wsQuery,
            hiddenSkills: hidden.hiddenSkills,
            ui: ctx.ui,
          }),
        ]
      },
    })

    const workspaceView = defineView({
      id: 'workspace',
      header(ctx) {
        const { t, ui, state } = ctx
        const workspace = state.activeWorkspace
        return {
          title: workspace ? workspace.title : t('title'),
          subtitle: workspace
            ? h(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: ui.SPACE.sm, flexWrap: 'wrap' } },
                h('span', { style: ui.S.groupDir }, workspace.path),
                workspace.default === true ? h(Badge, { label: t('wsDefault'), tone: 'success', dot: true }) : null,
                workspace.available === false ? h(Badge, { label: t('wsUnavailableDir'), tone: 'danger', dot: true }) : null,
              )
            : h('p', { style: ui.S.subtitle }, t('subtitle')),
        }
      },
      toolbar(ctx) {
        return workspaceToolbar(ctx, 'wsSearch')
      },
      render(ctx) {
        const { t, data, hidden, state, actions } = ctx
        const workspace = state.activeWorkspace
        if (workspace === null) return []
        return [
          h(WorkspaceDetail, {
            key: 'ws-detail',
            t,
            data,
            workspace,
            busy: state.wsBusy,
            query: state.wsQuery,
            onAssign: actions.workspace,
            hiddenSkills: hidden.hiddenSkills,
            showHiddenSkills: hidden.showHiddenSkills,
            onSetSkillHidden: hidden.setSkillHidden,
            onToggleHidden: hidden.setShowHiddenSkills,
            mcpOpen: state.detailOpen.mcp,
            skillsOpen: state.detailOpen.skills,
            onToggleMcp: () => state.toggleDetail('mcp'),
            onToggleSkills: () => state.toggleDetail('skills'),
            ui: ctx.ui,
          }),
        ]
      },
    })
