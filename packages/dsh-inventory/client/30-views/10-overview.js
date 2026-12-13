    // ---- view: overview (the three sections) ---------------------------------
    //
    // A view is a PURE function of what the shell hands it:
    //
    //   { t, data, actions, ui, hidden, state }
    //
    // It declares its toolbar (`actions`), its hero band (`header`) and its body
    // (`render`). It does not import another view, it does not read the ambient
    // token objects (they arrive as `ui`), and it does not touch the shell's
    // private state: the shared bits (query, hidden skills, the official
    // switch) arrive through `state` / `hidden`, which is exactly what makes
    // "this chip belongs to that view" inspectable instead of accidental.
    //
    // The skill/hidden chip is declared HERE because the overview is a skill
    // surface. t5 moves it from the toolbar into the skills section itself
    // (D1); until then this list is the single place that decides.

    const globalView = defineView({
      id: 'global',

      /** Hero band: the panel title and its one-line description. */
      header(ctx) {
        const { t, ui } = ctx
        return {
          title: t('title'),
          subtitle: h('p', { style: ui.S.subtitle }, t('subtitle')),
        }
      },

      /**
       * Everything the toolbar shows for this view, in reading order:
       * the official switch, the hidden-skills chip, the refresh icon (rendered
       * by the shell in the nav bar, because it is chrome) and the stamp.
       */
      toolbar(ctx) {
        const { t, actions, hidden, state, ui } = ctx
        const { S } = ui
        const specs = []
        specs.push({
          id: 'official',
          kind: 'chip',
          label: state.showOfficial ? t('hideOfficial') : t('showOfficial'),
          title: t('officialHint'),
          active: state.showOfficial,
          onClick: () => state.setShowOfficial((prev) => !prev),
        })
        if (hidden.hiddenSkills.length > 0) {
          specs.push({
            id: 'hiddenSkills',
            kind: 'chip',
            label: `${t('showHiddenSkills')} ${hidden.hiddenSkills.length}`,
            title: t('hiddenSkillsHint'),
            active: hidden.showHiddenSkills,
            onClick: () => hidden.setShowHiddenSkills((prev) => !prev),
          })
        }
        specs.push({
          id: 'refresh',
          kind: 'icon',
          icon: 'refresh',
          label: t('refresh'),
          title: t('refresh'),
          busy: state.status === 'loading',
          onClick: () => actions.load(true),
        })
        specs.push({
          id: 'stamp',
          kind: 'stamp',
          label: `${t('generatedAt')} ${ctx.data?.generatedAt ? new Date(ctx.data.generatedAt).toLocaleTimeString() : '-'}`,
        })
        return {
          actions: specs,
          search: {
            value: state.query,
            placeholder: t('search'),
            label: t('search'),
            onChange: state.setQuery,
          },
          stats: h(
            'div',
            { className: 'inv-card inv-glass', 'data-stats': 'overview', style: { ...S.card, ...S.stats } },
            ...[
              [t('packages'), snapshotTotals(ctx.data).packages],
              [t('mcp'), snapshotTotals(ctx.data).mcp],
              [t('skills'), snapshotTotals(ctx.data).skills],
              [t('wsWorkspaces'), Array.isArray(ctx.data?.workspaces) ? ctx.data.workspaces.length : 0],
            ].map(([label, value]) =>
              h(
                'div',
                { key: String(label), style: S.statCell },
                h('span', { style: S.statValue }, String(value)),
                h('span', { style: S.statLabel }, label),
              ),
            ),
          ),
        }
      },

      /** The body: the warning notice, the two live-settings links, three sections. */
      render(ctx) {
        const { t, data, ui, hidden, state, actions } = ctx
        const { S, C } = ui
        const q = state.query.trim().toLowerCase()
        const allPackages = data?.packages ?? []
        const packages = allPackages.filter(
          (item) => listed(item, isOfficialEntry, state.showOfficial) && matches(q, item, filterFor('packages')),
        )
        const mcp = sortByEnabled(
          (data?.mcp ?? []).filter((item) => matches(q, item, filterFor('mcp'))),
          (item) => item.enabled === true,
          (item) => String(item.server ?? ''),
        )
        const skills = sortByEnabled(
          (data?.skills ?? []).filter(
            (item) =>
              !isRuntimeSkill(item) &&
              (hidden.showHiddenSkills || !hidden.hiddenSkills.includes(item.name)) &&
              matches(q, item, filterFor('skills')),
          ),
          (item) => item.disabled !== true,
          (item) => String(item.name ?? ''),
        )
        // An empty section that is empty *because everything in it is official*
        // needs its own message; "nothing installed" would be a lie.
        const hiddenPackages = state.showOfficial ? 0 : allPackages.filter(isOfficialEntry).length
        const warnings = data?.warnings ?? []
        // Capability bits: a false means the host cannot persist that kind at
        // all, so the whole section renders its switches disabled.
        const globalMcpLocked = data?.globalToggle?.mcp === false
        const globalSkillLocked = data?.globalToggle?.skill === false
        // "Move all" only makes sense while a globally registered skill is still
        // outside the vault.
        const vaultCandidates = (data?.skills ?? []).filter((item) => item.global === true && item.vaulted !== true)
        // A write in flight blocks EVERY switch of that kind (not just the row):
        // the host serialises them, so a second click would queue behind the
        // first with no feedback at all.
        const globalBlocked = state.globalBusy.length > 0
        const vaultBlocked = state.vaultBusy.length > 0

        // The live settings lead the overview as LINKS, not as inline panels
        // (#509). Each of these components has exactly ONE mount point — the
        // persistent host in the shell — because React identifies a component by
        // its parent chain plus its key: rendering it under a Section here and
        // under a wrapper div on the dedicated view made two instances, and
        // navigating between them remounted and discarded local state.
        const liveSectionRow = (key, title, hint, target) =>
          h(
            'div',
            { key: 'link-' + key, style: { display: 'flex', flexDirection: 'column', flexShrink: 0 } },
            h(
              'button',
              {
                type: 'button',
                className: 'inv-section-head',
                style: S.sectionHead,
                onClick: () => state.setView(target),
              },
              h('span', { className: 'inv-chev', style: { ...S.chev, transform: 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 16 })),
              h('span', { style: S.sectionTitle }, title),
              h('span', { style: S.sectionHint }, hint),
            ),
          )

        const liveSections = [
          liveSectionRow('providers', t('providerSection'), t('providerHint'), 'providers'),
          liveSectionRow('credentials', t('credentialSection'), t('credentialToolHint'), 'credentials'),
          liveSectionRow('prompt', t('promptSection'), t('promptDescription'), 'prompt'),
        ]

        const sections = [
          h(
            Section,
            {
              key: 'packages',
              t,
              title: t('packages'),
              hint: t('packagesHint'),
              count: packages.length,
              open: state.open.packages,
              onToggle: () => state.toggle('packages'),
            },
            packages.length === 0
              ? [
                  h(EmptyState, {
                    key: 'pkg-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hiddenPackages > 0 ? 'hidden' : 'none',
                    none: hiddenPackages > 0 ? 'officialHidden' : 'noPackages',
                  }),
                ]
              : packages.map((item, index) =>
                  h(
                    'div',
                    { key: `pkg-${item.name}-${index}`, style: { ...S.row, ...(index === packages.length - 1 ? S.rowLast : {}) } },
                    h(
                      'div',
                      { style: S.rowMain },
                      h('span', { style: S.rowTitleMono }, item.name),
                      item.version || item.spec ? h('span', { style: S.rowSub }, item.version ?? item.spec) : null,
                    ),
                    ...item.declaredBy.map((source) => h(Badge, { key: `d-${source}`, label: source === 'dependencies' ? t('declaresDeps') : source })),
                    item.loaded ? h(Badge, { label: t('loaded'), tone: 'success', dot: true }) : null,
                    item.orphan ? h(Badge, { label: t('orphan'), tone: 'danger', dot: true }) : null,
                    !item.loaded && !item.orphan && item.rowless === true ? h(Badge, { label: t('noRow') }) : null,
                    !item.loaded && !item.orphan && item.rowless !== true && item.fiberPhase !== null && item.fiberPhase !== undefined
                      ? h(Badge, { label: t('inactive'), tone: 'warning', dot: true })
                      : null,
                  ),
                ),
          ),
          h(
            Section,
            {
              key: 'mcp',
              t,
              title: t('mcp'),
              hint: `${t('mcpHint')} · ${t('globalHint')}`,
              count: mcp.length,
              open: state.open.mcp,
              onToggle: () => state.toggle('mcp'),
            },
            mcp.length === 0
              ? [h(EmptyState, { key: 'mcp-empty', t, reason: q.length > 0 ? 'search' : 'none', none: 'noMcp' })]
              : mcp.map((item, index) => {
                  const key = `mcp-${item.entryId}`
                  const isOpen = state.expanded[key] === true
                  const tone =
                    item.status === 'connected' ? 'success' : item.status === 'failed' ? 'danger' : item.status === 'disabled' ? undefined : 'warning'
                  const statusLabel =
                    item.status === 'connected'
                      ? t('statusConnected')
                      : item.status === 'failed'
                        ? t('statusFailed')
                        : item.status === 'disabled'
                          ? t('disabled')
                          : t('statusNoTools')
                  const toggleRow = () => state.toggleItem(key)
                  const isOn = item.enabled === true
                  const rowLocked = item.toggleable === false
                  const switchable = !rowLocked && !globalMcpLocked
                  return h(
                    'div',
                    { key, style: { ...S.row, ...(index === mcp.length - 1 ? S.rowLast : {}), flexDirection: 'column', alignItems: 'stretch', gap: '6px' } },
                    h(
                      'div',
                      {
                        role: 'button',
                        tabIndex: 0,
                        'aria-expanded': isOpen ? 'true' : 'false',
                        className: 'inv-row',
                        'data-interactive': 'true',
                        // flexWrap keeps a long badge run from pushing the switch past the card
                        // edge, where overflow:hidden would clip it out of reach (#178).
                        style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', cursor: 'pointer', minWidth: 0 },
                        onClick: toggleRow,
                        onKeyDown: activate(toggleRow),
                      },
                      h('span', { className: 'inv-chev', style: { ...S.chev, transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 })),
                      h(
                        'div',
                        { style: S.rowMain },
                        h('span', { style: S.rowTitle }, item.server),
                        item.command || item.url ? h('span', { style: S.rowMono }, item.command ?? item.url) : null,
                        isOn ? null : h('span', { style: S.rowSub }, t('registryOnlyNote')),
                      ),
                      h(Badge, { label: statusLabel, tone, dot: true }),
                      h(Badge, { label: `${item.toolCount} ${t('toolsCount')}` }),
                      item.transport ? h(Badge, { label: item.transport }) : null,
                      item.source && item.source !== 'bundle' ? h(Badge, { label: t(`source_${item.source}`) }) : null,
                      !isOn ? h(Badge, { label: t('registryOnly') }) : null,
                      rowLocked ? h(Badge, { label: t('toggleUnavailableMcp'), tone: 'warning' }) : null,
                      h(Switch, {
                        checked: isOn,
                        disabled: !switchable || globalBlocked,
                        label: item.server,
                        stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                        onToggle: () => actions.global({ kind: 'mcp', name: item.server, enabled: !isOn }),
                      }),
                      state.globalBusy === `mcp|${item.server}` ? h('span', { style: S.spinner, className: 'inv-spin' }) : null,
                    ),
                    isOpen
                      ? (item.toolNames ?? []).length === 0
                        ? h('div', { style: { ...S.empty, padding: '4px 0 2px 26px' } }, t('noTools'))
                        : h(
                            'ul',
                            { style: S.edgeList },
                            ...item.toolNames.map((name) => h('li', { key: `mt-${name}`, style: S.edge }, h('code', { style: { fontSize: '12.5px' } }, name))),
                          )
                      : null,
                  )
                }),
          ),
          h(
            Section,
            {
              key: 'skills',
              t,
              title: t('skills'),
              hint: `${t('skillsHint')} · ${t('globalHint')}`,
              count: skills.length,
              open: state.open.skills,
              onToggle: () => state.toggle('skills'),
            },
            skills.length === 0
              ? [
                  h(EmptyState, {
                    key: 'skills-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hidden' : 'none',
                    none: hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hiddenSkillsEmpty' : 'noSkills',
                  }),
                ]
              : [
                  vaultCandidates.length === 0
                    ? null
                    : h(
                        'div',
                        { key: 'vault-in-all', style: S.rowActions },
                        h(RowButton, {
                          label: t('vaultInAll'),
                          disabled: vaultBlocked,
                          onClick: () => actions.vault({ action: 'in-all' }),
                        }),
                      ),
                  ...skills.map((item, index) => {
                    const key = `skill-${item.name}`
                    const isOpen = state.expanded[key] === true
                    const edges = item.edges ?? []
                    const toggleRow = () => state.toggleItem(key)
                    const isOn = item.disabled !== true
                    const rowLocked = item.toggleable === false
                    const switchable = !rowLocked && !globalSkillLocked
                    const vaulted = item.vaulted === true
                    const globalSkill = item.global === true
                    // Vault moves only apply to skills that are globally registered
                    // and still live in the global root.
                    const showVaultIn = !vaulted && globalSkill && item.toggleable !== false
                    const vaultRowBusy = state.vaultBusy === `in|${item.name}` || state.vaultBusy === `out|${item.name}`
                    // Anything the host cannot switch is a project-scoped skill.
                    return h(
                      'div',
                      { key, style: { ...S.row, ...(index === skills.length - 1 ? S.rowLast : {}), flexDirection: 'column', alignItems: 'stretch', gap: '6px' } },
                      h(
                        'div',
                        {
                          role: 'button',
                          tabIndex: 0,
                          'aria-expanded': isOpen ? 'true' : 'false',
                          className: 'inv-row',
                          'data-interactive': 'true',
                          // flexWrap keeps a long badge run from pushing the switch past the card
                          // edge, where overflow:hidden would clip it out of reach (#178).
                          style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', cursor: 'pointer', minWidth: 0 },
                          onClick: toggleRow,
                          onKeyDown: activate(toggleRow),
                        },
                        h('span', { className: 'inv-chev', style: { ...S.chev, transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 })),
                        h(
                          'div',
                          { style: { ...S.rowMain, ...(hidden.hiddenSkills.includes(item.name) ? S.rowTextHidden : {}) } },
                          h(
                            'div',
                            { style: S.subRow },
                            h('span', { style: S.rowTitle }, item.name),
                            h(Badge, { label: item.source ?? 'disk' }),
                            h(Badge, { label: vaulted ? t('vaultScope') : globalSkill ? t('globalScope') : t('projectScope') }),
                            item.disabled ? h(Badge, { label: t('shadowed'), tone: 'warning', dot: true }) : null,
                          ),
                          vaulted ? h('span', { style: S.rowSub }, t('vaultedNote')) : null,
                          item.description ? h('span', { style: S.note }, item.description) : null,
                        ),
                        item.deps && item.deps.assets > 1
                          ? h(Badge, {
                              label: `${item.deps.assets} ${t('skillAssets')}`,
                              tone: item.deps.missing > 0 ? 'danger' : undefined,
                              dot: item.deps.missing > 0,
                            })
                          : null,
                        h(Badge, { label: `${edges.length} ${t('edges')}`, tone: edges.length > 0 ? 'success' : undefined, dot: edges.length > 0 }),
                        vaulted ? null : rowLocked ? h(Badge, { label: t('toggleUnavailableProject'), tone: 'warning' }) : null,
                        vaulted
                          ? h(RowButton, {
                              label: t('vaultOut'),
                              disabled: vaultBlocked,
                              onClick: () => actions.vault({ action: 'out', name: item.name }),
                            })
                          : h(Switch, {
                              checked: isOn,
                              disabled: !switchable || globalBlocked,
                              label: item.name,
                              stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                              onToggle: () => actions.global({ kind: 'skill', name: item.name, enabled: !isOn }),
                            }),
                        showVaultIn
                          ? h(RowButton, {
                              label: t('vaultIn'),
                              disabled: vaultBlocked,
                              onClick: () => actions.vault({ action: 'in', name: item.name }),
                            })
                          : null,
                        vaultRowBusy ? h('span', { style: S.spinner, className: 'inv-spin' }) : null,
                        state.globalBusy === `skill|${item.name}` ? h('span', { style: S.spinner, className: 'inv-spin' }) : null,
                        h(RowIconButton, {
                          label: hidden.hiddenSkills.includes(item.name) ? `${t('unhideSkill')} ${item.name}` : `${t('hideSkill')} ${item.name}`,
                          icon: hidden.hiddenSkills.includes(item.name) ? 'eye' : 'eyeOff',
                          onClick: () => hidden.setSkillHidden(item.name, !hidden.hiddenSkills.includes(item.name)),
                        }),
                      ),
                      isOpen
                        ? h(
                            'div',
                            { style: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '2px 0 2px 26px' } },
                            item.deps && (item.deps.edges ?? []).length > 0
                              ? h(
                                  'div',
                                  { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
                                  h('span', { style: S.note }, `${t('skillAssetRefs')} · ${t('skillAssetsHint')}`),
                                  h(
                                    'ul',
                                    { style: S.edgeList },
                                    ...item.deps.edges.map((dep, index3) =>
                                      h(
                                        'li',
                                        { key: `d-${index3}`, style: S.edge },
                                        h('code', { style: { fontSize: '12.5px' } }, `${dep.from} → ${dep.to}`),
                                        dep.exists ? null : h(Badge, { label: t('skillRefMissing'), tone: 'danger', dot: true }),
                                      ),
                                    ),
                                  ),
                                )
                              : null,
                            edges.length === 0
                              ? h('div', { style: S.empty }, t('noEdges'))
                              : h(
                                  'ul',
                                  { style: S.edgeList },
                                  ...edges.map((edge, index2) =>
                                    h(
                                      'li',
                                      { key: `e-${index2}`, style: S.edge },
                                      h('code', { style: { fontSize: '12.5px' } }, edge.id),
                                      h(Badge, { label: edgeKindLabel(t, edge.kind) }),
                                      h(Badge, { label: confidenceLabel(t, edge.confidence) }),
                                      edge.evidence?.count > 0 ? h(Badge, { label: t('edgeCount').replace('{count}', String(edge.evidence.count)), tone: 'success', dot: true }) : null,
                                      edge.evidence?.sample ? h('span', { style: S.evidence }, edge.evidence.sample) : null,
                                    ),
                                  ),
                                ),
                          )
                        : null,
                    )
                  }),
                ],
          ),
        ]

        // D4: the warning list is a Notice like every other status block — one
        // list, one material, and past eight entries it SAYS how many are left
        // instead of silently stopping.
        const warningNotice =
          warnings.length === 0
            ? null
            : h(Notice, {
                key: 'warnings',
                t,
                tone: 'warning',
                title: t('warnings'),
                items: warnings.map((warning) => warning.message ?? warning.code),
                limit: 8,
              })

        return [warningNotice, ...liveSections, ...sections]
      },
    })
