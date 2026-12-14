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
    // The two filters are NOT in the page toolbar (#531 t5, D1). They belong to
    // the list they filter:
    //
    //   · 显示官方条目  — the packages section's own tool: it changes that list
    //     and nothing else;
    //   · 显示已隐藏    — the skills section's own tool, declared here and in the
    //     workspace detail's skills section, and nowhere else. A chip in the page
    //     toolbar belongs to every block below it, which is how it used to appear
    //     on the workspace list and the sync page.
    //
    // Because a section renders its tools next to its bar (Section primitive),
    // the chip is reachable while the section is folded — a filter you cannot
    // reach without opening the list is a filter that does not exist.

    const globalView = defineView({
      id: 'global',

      /**
       * Hero band: the panel title, its one-line description and the generated-at
       * stamp. The stamp is DATA here (issue 532, D5) — the shell places it at
       * the hero row's right edge, so this view does not position page chrome.
       */
      header(ctx) {
        const { t, ui } = ctx
        const stamp = snapshotChrome(ctx).find((action) => action.kind === 'stamp')
        return {
          title: t('title'),
          subtitle: h('p', { style: ui.S.subtitle }, t('subtitle')),
          stamp: stamp === undefined ? '' : stamp.label,
        }
      },

      /**
       * The page toolbar: the refresh icon (rendered by the shell in the nav bar)
       * and the "generated at" stamp. No chip — see the header comment.
       */
      toolbar(ctx) {
        const { t, state, ui } = ctx
        const { S } = ui
        // C13.2: computed once; the four stat cells used to call snapshotTotals
        // each and rebuild the object four times per render.
        const totals = snapshotTotals(ctx.data)
        return {
          // Only the icon actions: the generated-at stamp moved into the hero row
          // (issue 532), so the controls row no longer carries a stamp at all.
          actions: snapshotChrome(ctx).filter((action) => action.kind !== 'stamp'),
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
              [t('packages'), totals.packages],
              [t('mcp'), totals.mcp],
              [t('skills'), totals.skills],
              [t('wsWorkspaces'), Array.isArray(ctx.data?.workspaces) ? ctx.data.workspaces.length : 0],
            ].map(([label, value], index) =>
              h(
                'div',
                // Four equal cells with one hairline between them (issue 532):
                // the first cell never takes a left edge.
                { key: String(label), style: { ...S.statCell, ...(index === 0 ? null : S.statCellDivider) } },
                h('span', { style: S.statValue }, String(value)),
                h('span', { style: S.statLabel }, label),
              ),
            ),
          ),
        }
      },

      /** The body: the live-settings links, then the three sections. */
      render(ctx) {
        const { t, data, ui, hidden, state, actions } = ctx
        const { S, T } = ui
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
        // One notice per owner, built only when it has entries: a component that
        // resolves to null would leave an empty element (and its padding) in the
        // page column, which is not the same thing as "there is nothing to say".
        // In-section notices are the STRIP shape (issue 532, D2): the pane's own
        // first row, three entries plus a count, no separate block.
        const noticeFor = (section) => {
          const list = warningsFor(warnings, section)
          return list.length === 0 ? null : h(Warnings, { t, warnings: list, limit: 3, strip: true })
        }
        /** The folded-state count the section bar shows instead of its notice. */
        const warnCountFor = (section) => warningsFor(warnings, section).length
        const pageWarnings = warningsElsewhere(warnings)
        // Capability bits: a false means the host cannot persist that kind at
        // all, so the whole section renders its switches disabled.
        const globalMcpLocked = data?.globalToggle?.mcp === false
        const globalSkillLocked = data?.globalToggle?.skill === false
        // "Move all" only makes sense while a globally registered skill is still
        // outside the vault.
        const vaultCandidates = (data?.skills ?? []).filter((item) => item.global === true && item.vaulted !== true)
        // C6: when the host cannot persist a switch at all, the section says so.
        // A disabled control with no reason reads as a broken control.
        const lockReason = (locked) =>
          locked !== true ? null : data?.globalToggle?.via === null ? t('globalToggleLockedNoPatch') : t('globalToggleLocked')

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
        // Three destinations, ONE card of rows (issue 532, D3): they navigate,
        // they do not fold, so they are a LinkGroup and not three section bars.
        const liveLinks = h(LinkGroup, {
          title: t('liveSettings'),
          rows: [
            { key: 'providers', view: 'providers', label: t('providerSection'), hint: t('providerHint'), onSelect: () => state.setView('providers') },
            { key: 'credentials', view: 'credentials', label: t('credentialSection'), hint: t('credentialToolHint'), onSelect: () => state.setView('credentials') },
            { key: 'prompt', view: 'prompt', label: t('promptSection'), hint: t('promptDescription'), onSelect: () => state.setView('prompt') },
          ],
        })

        // The two section-scoped filters (see the header comment).
        const officialChip = h(Chip, {
          id: 'official',
          label: state.showOfficial ? t('hideOfficial') : t('showOfficial'),
          title: t('officialHint'),
          active: state.showOfficial,
          onClick: () => state.setShowOfficial((prev) => !prev),
        })
        const hiddenChip =
          hidden.hiddenSkills.length === 0
            ? null
            : h(Chip, {
                id: 'hiddenSkills',
                label: `${t('showHiddenSkills')} ${hidden.hiddenSkills.length}`,
                title: t('hiddenSkillsHint'),
                active: hidden.showHiddenSkills,
                onClick: () => hidden.setShowHiddenSkills((prev) => !prev),
              })

        /** The row chevron every expandable row starts with (order D7). */
        const chevron = (open) =>
          h('span', { className: 'inv-chev', style: { ...S.chev, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 }))

        // ---- packages ---------------------------------------------------------
        const packageRows = packages.map((item, index) =>
          h(ListRow, {
            key: `pkg-${item.name}-${index}`,
            rowKey: `pkg-${item.name}-${index}`,
            last: index === packages.length - 1,
            main: [
              h('span', { key: 'name', style: S.rowTitleMono }, item.name),
              item.version || item.spec ? h('span', { key: 'version', style: S.rowSub }, item.version ?? item.spec) : null,
            ],
            meta: [
              ...(item.declaredBy ?? []).map((source) =>
                h(Badge, { key: `d-${source}`, label: source === 'dependencies' ? t('declaresDeps') : source }),
              ),
              item.loaded ? h(Badge, { key: 'loaded', label: t('loaded'), tone: 'success', dot: true }) : null,
              item.orphan ? h(Badge, { key: 'orphan', label: t('orphan'), tone: 'danger', dot: true }) : null,
              !item.loaded && !item.orphan && item.rowless === true ? h(Badge, { key: 'rowless', label: t('noRow') }) : null,
              !item.loaded && !item.orphan && item.rowless !== true && item.fiberPhase !== null && item.fiberPhase !== undefined
                ? h(Badge, { key: 'inactive', label: t('inactive'), tone: 'warning', dot: true })
                : null,
            ],
          }),
        )

        // ---- MCP servers ------------------------------------------------------
        const mcpRows = mcp.map((item, index) => {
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
          const isOn = item.enabled === true
          const rowLocked = item.toggleable === false
          const switchable = !rowLocked && !globalMcpLocked
          return h(ListRow, {
            key,
            rowKey: key,
            last: index === mcp.length - 1,
            expanded: isOpen ? 'true' : 'false',
            onClick: () => state.toggleItem(key),
            leading: chevron(isOpen),
            main: [
              h('span', { key: 'server', style: S.rowTitle }, item.server),
              item.command || item.url ? h('span', { key: 'endpoint', style: S.rowMono }, item.command ?? item.url) : null,
              isOn ? null : h('span', { key: 'registry', style: S.rowSub }, t('registryOnlyNote')),
            ],
            meta: [
              h(Badge, { key: 'status', label: statusLabel, tone, dot: true }),
              h(Badge, { key: 'tools', label: `${item.toolCount} ${t('toolsCount')}` }),
              item.transport ? h(Badge, { key: 'transport', label: item.transport }) : null,
              item.source && item.source !== 'bundle' ? h(Badge, { key: 'source', label: t(`source_${item.source}`) }) : null,
              !isOn ? h(Badge, { key: 'registryOnly', label: t('registryOnly') }) : null,
              // C5: the host already says WHY (disabledReason); the badge quotes it.
              rowLocked ? h(Badge, { key: 'locked', label: toggleReason(t, item, 'toggleUnavailableMcp'), tone: 'warning' }) : null,
            ],
            // Order (D7): inline buttons, then the switch, then the busy spinner.
            trailing: [
              h(Switch, {
                key: 'switch',
                checked: isOn,
                disabled: !switchable || globalBlocked,
                label: item.server,
                stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                onToggle: () => actions.global({ kind: 'mcp', name: item.server, enabled: !isOn }),
              }),
              state.globalBusy === `mcp|${item.server}` ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
            ],
            detail: isOpen
              ? (item.toolNames ?? []).length === 0
                ? h('div', { style: S.empty }, t('noTools'))
                : h(
                    'ul',
                    { style: S.edgeList },
                    ...item.toolNames.map((name) => h('li', { key: `mt-${name}`, style: S.edge }, h('code', { style: T.mono }, name))),
                  )
              : null,
          })
        })

        // ---- skills -----------------------------------------------------------
        const skillRows = skills.map((item, index) => {
          const key = `skill-${item.name}`
          const isOpen = state.expanded[key] === true
          const edges = item.edges ?? []
          const isOn = item.disabled !== true
          const rowLocked = item.toggleable === false
          const switchable = !rowLocked && !globalSkillLocked
          const vaulted = item.vaulted === true
          const globalSkill = item.global === true
          const isHidden = hidden.hiddenSkills.includes(item.name)
          // Vault moves only apply to skills that are globally registered
          // and still live in the global root.
          const showVaultIn = !vaulted && globalSkill && item.toggleable !== false
          const vaultRowBusy = state.vaultBusy === `in|${item.name}` || state.vaultBusy === `out|${item.name}`
          return h(ListRow, {
            key,
            rowKey: key,
            last: index === skills.length - 1,
            expanded: isOpen ? 'true' : 'false',
            onClick: () => state.toggleItem(key),
            leading: chevron(isOpen),
            main: [
              h(
                'div',
                { key: 'title', style: S.subRow },
                h('span', { style: S.rowTitle }, item.name),
                h(Badge, { label: item.source ?? 'disk' }),
                h(Badge, { label: vaulted ? t('vaultScope') : globalSkill ? t('globalScope') : t('projectScope') }),
                item.disabled ? h(Badge, { label: t('shadowed'), tone: 'warning', dot: true }) : null,
              ),
              vaulted ? h('span', { key: 'vaulted', style: S.rowSub }, t('vaultedNote')) : null,
              item.description ? h('span', { key: 'description', style: S.note }, item.description) : null,
            ],
            // The dimming is per-column: dimming the row would dim its switch too
            // and read as disabled while it is still operable (S.rowTextHidden).
            mainStyle: isHidden ? S.rowTextHidden : undefined,
            meta: [
              item.deps && item.deps.assets > 1
                ? h(Badge, {
                    key: 'assets',
                    label: `${item.deps.assets} ${t('skillAssets')}`,
                    tone: item.deps.missing > 0 ? 'danger' : undefined,
                    dot: item.deps.missing > 0,
                  })
                : null,
              h(Badge, { key: 'edges', label: `${edges.length} ${t('edges')}`, tone: edges.length > 0 ? 'success' : undefined, dot: edges.length > 0 }),
              // C5: an unreadable global skill used to be labelled 「项目级技能」 — a
              // wrong attribution. The reason now comes from the host's own code.
              vaulted || !rowLocked ? null : h(Badge, { key: 'lockedSkill', label: toggleReason(t, item, 'toggleUnavailableProject'), tone: 'warning' }),
            ],
            // Order (D7): inline buttons first (vault move, then the per-row hide),
            // then the switch, then the two busy spinners.
            trailing: [
              vaulted
                ? h(RowButton, {
                    key: 'vaultOut',
                    label: t('vaultOut'),
                    disabled: vaultBlocked,
                    onClick: () => actions.vault({ action: 'out', name: item.name }),
                  })
                : showVaultIn
                  ? h(RowButton, {
                      key: 'vaultIn',
                      label: t('vaultIn'),
                      disabled: vaultBlocked,
                      onClick: () => actions.vault({ action: 'in', name: item.name }),
                    })
                  : null,
              h(RowIconButton, {
                key: 'hide',
                label: isHidden ? `${t('unhideSkill')} ${item.name}` : `${t('hideSkill')} ${item.name}`,
                icon: isHidden ? 'eye' : 'eyeOff',
                onClick: () => hidden.setSkillHidden(item.name, !isHidden),
              }),
              vaulted
                ? null
                : h(Switch, {
                    key: 'switch',
                    checked: isOn,
                    disabled: !switchable || globalBlocked,
                    label: item.name,
                    stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                    onToggle: () => actions.global({ kind: 'skill', name: item.name, enabled: !isOn }),
                  }),
              vaultRowBusy ? h('span', { key: 'vaultBusy', style: S.spinner, className: 'inv-spin' }) : null,
              state.globalBusy === `skill|${item.name}` ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
            ],
            detail: isOpen
              ? h(
                  'div',
                  { style: S.rowDetail },
                  (item.deps?.edges ?? []).length === 0
                    ? null
                    : h(
                        'div',
                        { style: S.rowDetailGroup },
                        h('span', { style: S.note }, `${t('skillAssetRefs')} · ${t('skillAssetsHint')}`),
                        h(
                          'ul',
                          { style: S.edgeList },
                          ...item.deps.edges.map((dep, at) =>
                            h(
                              'li',
                              { key: `ref-${at}`, style: S.edge },
                              h('code', { style: T.mono }, `${dep.from} → ${dep.to}`),
                              dep.exists ? null : h(Badge, { label: t('skillRefMissing'), tone: 'danger', dot: true }),
                            ),
                          ),
                        ),
                      ),
                  edges.length === 0
                    ? h('div', { style: S.empty }, t('noEdges'))
                    : h(
                        'ul',
                        { style: S.edgeList },
                        ...edges.map((edge, at) =>
                          h(
                            'li',
                            { key: `edge-${at}`, style: S.edge },
                            h('code', { style: T.mono }, edge.id),
                            h(Badge, { label: edgeKindLabel(t, edge.kind) }),
                            h(Badge, { label: confidenceLabel(t, edge.confidence) }),
                            edge.evidence?.count > 0 ? h(Badge, { label: t('edgeCount').replace('{count}', String(edge.evidence.count)), tone: 'success', dot: true }) : null,
                            edge.evidence?.sample ? h('span', { style: S.evidence }, edge.evidence.sample) : null,
                          ),
                        ),
                      ),
                )
              : null,
          })
        })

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
              tools: [officialChip],
              notice: noticeFor('packages'),
              warnCount: warnCountFor('packages'),
            },
            [
              packages.length === 0
                ? h(EmptyState, {
                    key: 'pkg-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hiddenPackages > 0 ? 'hidden' : 'none',
                    none: hiddenPackages > 0 ? 'officialHidden' : 'noPackages',
                  })
                : packageRows,
            ],
          ),
          h(
            Section,
            {
              key: 'mcp',
              t,
              title: t('mcp'),
              hint: lockReason(globalMcpLocked) ?? `${t('mcpHint')} · ${t('globalHint')}`,
              count: mcp.length,
              open: state.open.mcp,
              onToggle: () => state.toggle('mcp'),
              notice: noticeFor('mcp'),
              warnCount: warnCountFor('mcp'),
            },
            [
              mcp.length === 0 ? h(EmptyState, { key: 'mcp-empty', t, reason: q.length > 0 ? 'search' : 'none', none: 'noMcp' }) : mcpRows,
            ],
          ),
          h(
            Section,
            {
              key: 'skills',
              t,
              title: t('skills'),
              hint: lockReason(globalSkillLocked) ?? `${t('skillsHint')} · ${t('globalHint')}`,
              count: skills.length,
              open: state.open.skills,
              onToggle: () => state.toggle('skills'),
              // The section's own tools (D1): the vault sweep it offers, then the
              // reveal chip — both about THIS list.
              tools: [
                vaultCandidates.length === 0
                  ? null
                  : h(RowButton, { key: 'vaultInAll', label: t('vaultInAll'), disabled: vaultBlocked, onClick: () => actions.vault({ action: 'in-all' }) }),
                hiddenChip,
              ],
              notice: noticeFor('skills'),
              warnCount: warnCountFor('skills'),
            },
            [
              skills.length === 0
                ? h(EmptyState, {
                    key: 'skills-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hidden' : 'none',
                    none: hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hiddenSkillsEmpty' : 'noSkills',
                  })
                : skillRows,
            ],
          ),
        ]

        // Anything the host reported that no section on this page owns stays on
        // the page — it is still a status line, not a section's business.
        const pageNotice = pageWarnings.length === 0 ? null : h(Warnings, { key: 'page-warnings', t, warnings: pageWarnings })
        return [pageNotice, liveLinks, ...sections].filter((block) => block !== null && block !== undefined)
      },
    })
