    // ---- model: pure functions over the snapshot payload ----------------------
    //
    // No React, no DOM, no fetch: filtering, ordering, scope rules and the label
    // helpers the views share. Keeping these here is what lets a view stay a
    // pure function of (t, data, actions, ui).
    const FILTERS = [
      ['packages', (item) => `${item.name} ${item.spec ?? ''} ${item.version ?? ''} ${item.declaredBy.join(' ')}`],
      ['mcp', (item) => `${item.server} ${item.entryId} ${item.transport ?? ''} ${item.command ?? ''} ${item.status}`],
      ['skills', (item) => `${item.name} ${item.description ?? ''} ${item.source ?? ''} ${(item.edges ?? []).map((e) => e.id).join(' ')}`],
    ]
    const FILTER_QUERY = Object.fromEntries(FILTERS.map(([key, pick]) => [key, pick]))
    const filterFor = (key) => FILTER_QUERY[key]

    function matches(query, item, pick) {
      if (query.length === 0) return true
      return pick(item).toLowerCase().includes(query)
    }

    /**
     * First-party bundles shipped inside the DSH app: everything in the
     * `@deepseek-ai/` scope. The panel exists to answer "what did I install",
     * so these are hidden by default and the toolbar has one switch to bring
     * them back.
     */
    const FIRST_PARTY_SCOPE = '@deepseek-ai/'

    const isOfficialEntry = (item) => String(item?.name ?? '').startsWith(FIRST_PARTY_SCOPE)

    /** True when the item should be listed given the "show official" switch. */
    function listed(item, isOfficial, showOfficial) {
      return showOfficial === true || isOfficial(item) !== true
    }

    /**
     * Runtime-registered skills have no directory, no per-workspace switch and
     * nothing on disk: this panel reports what is installed, so they are never
     * listed and never counted.
     */
    const isRuntimeSkill = (skill) => skill?.source === 'runtime'

    /**
     * Skill set of one workspace: every installed skill union the workspace's
     * own project roots, keyed by name. The workspace entry wins because it
     * carries `linked` (the host's lstat verdict); the installed entry keeps the
     * skill's real origin. The workspace card and the detail page both use this,
     * so the two numbers can never disagree.
     */
    function workspaceSkillSet(installedSkills, workspace) {
      const byName = new Map()
      for (const skill of installedSkills) {
        if (typeof skill?.name === 'string' && skill.name.length > 0 && !isRuntimeSkill(skill)) byName.set(skill.name, { ...skill })
      }
      for (const group of workspace.skills ?? []) {
        for (const skill of group.skills ?? []) {
          if (typeof skill?.name !== 'string' || skill.name.length === 0) continue
          const known = byName.get(skill.name) ?? {}
          byName.set(skill.name, { ...known, ...skill, source: skill.source ?? known.source ?? group.source, assigned: true })
        }
      }
      return [...byName.values()]
    }

    /**
     * True when the model can reach this skill in a workspace: a project link, or
     * a machine-wide root that is not shadowed. The card and the detail rows use
     * this one rule, so "已开启 X/N" means the same thing in both places.
     */
    function workspaceSkillEnabled(skill) {
      if (skill.assigned === true) return true
      return skill.global === true && skill.vaulted !== true && skill.shadowed !== true && skill.disabled !== true
    }

    /**
     * Enabled rows first, then by label. `sort` is stable, so rows that tie on
     * both keys keep the order the host sent.
     */
    function sortByEnabled(list, isOn, label) {
      return [...list].sort((left, right) => {
        const delta = (isOn(right) ? 1 : 0) - (isOn(left) ? 1 : 0)
        return delta !== 0 ? delta : label(left).localeCompare(label(right))
      })
    }

    /**
     * Pre-filter totals for the stats card and the rail (#516).
     *
     * The server already returns the unfiltered counts, so the numbers do not
     * shrink when the user searches or hides official bundles; the raw arrays
     * are only a fallback for a payload without `counts`.
     *
     * One function, two consumers (the overview's stats card and the shell's
     * rail counts): the two used to be derived separately in the shell, which is
     * how the rail and the card could disagree.
     */
    function snapshotTotals(data) {
      const counts = data?.counts ?? {}
      return {
        packages: typeof counts.packages === 'number' ? counts.packages : (data?.packages ?? []).length,
        mcp: typeof counts.mcp === 'number' ? counts.mcp : (data?.mcp ?? []).length,
        skills: typeof counts.skills === 'number' ? counts.skills : (data?.skills ?? []).length,
      }
    }
    function sourceLabel(t, source) {
      if (source === 'project-dsh') return t('wsSourceProjectDsh')
      if (source === 'project-agents') return t('wsSourceProjectAgents')
      if (source === 'user-dsh') return t('wsSourceUserDsh')
      if (source === 'user-agents') return t('wsSourceUserAgents')
      if (source === 'custom') return t('wsSourceCustom')
      if (source === 'bundled') return t('wsSourceBundled')
      if (source === 'vault') return t('vaultScope')
      return source
    }
    function edgeKindLabel(t, kind) {
      if (kind === 'mcp-server') return t('edgeKindMcp')
      if (kind === 'cli') return t('edgeKindCli')
      if (kind === 'script') return t('edgeKindScript')
      return t('edgeKindTool')
    }

    function confidenceLabel(t, confidence) {
      if (confidence === 'high') return t('confidenceHigh')
      if (confidence === 'medium') return t('confidenceMedium')
      if (confidence === 'observed') return t('confidenceObserved')
      return t('confidenceLow')
    }

    /** Left-sidebar entry icon: a boxed list, matching what the panel shows. */
