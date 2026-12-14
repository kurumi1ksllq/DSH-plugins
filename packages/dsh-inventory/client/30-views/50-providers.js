    // ---- view: web-search providers ------------------------------------------

    /* --------------------- web search providers (live) --------------------- */

    // The web-search provider manager lives here instead of in its own sidebar
    // panel: "Tools" is already the page that answers what the agent can reach,
    // so the provider order, balances and the injected prompt text are edited
    // next to the tool list they actually control.
    const WEBSEARCH_BASE = '/websearch-failover/api'
    const WEBSEARCH_ROUTES = {
      state: `${WEBSEARCH_BASE}/state`,
      order: `${WEBSEARCH_BASE}/order`,
      refresh: `${WEBSEARCH_BASE}/refresh`,
      enable: `${WEBSEARCH_BASE}/enable`,
      clearCooldown: `${WEBSEARCH_BASE}/clear-cooldown`,
    }

    const PROVIDER_UNIT_KEYS = {
      credits: 'providerUnitCredits',
      usd: 'providerUnitUsd',
      requests: 'providerUnitRequests',
      tokens: 'providerUnitTokens',
      percent: 'providerUnitPercent',
    }

    /**
     * Documented reset rules per provider kind, used only when the host bundle
     * predates `resetKind`; an explicit host value always wins.
     */
    const PROVIDER_FALLBACK_RESET = {
      tavily: 'monthly-first',
      parallel: 'monthly-allowance',
      firecrawl: 'period-end',
    }

    const providerNum = (value) => (typeof value === 'number' && isFinite(value) ? value : null)

    function providerAmount(value) {
      const number = providerNum(value)
      if (number === null) return ''
      if (Number.isInteger(number)) return String(number)
      return number.toFixed(2).replace(/\.?0+$/, '')
    }

    function providerUnitLabel(t, unit) {
      const key = PROVIDER_UNIT_KEYS[unit]
      return key ? t(key) : t('providerUnitUnknown')
    }

    /** Balance text for any billing unit; never renders NaN. */
    function providerBalanceText(t, balance) {
      if (!balance) return t('providerUnknownBalance')
      const amount = providerAmount(balance.remaining)
      if (amount === '') {
        // 探测失败/超时的原因要能看见,否则面板只剩一个「未知」(#246)。这里说的是
        // 「读取失败」而不是「没有余额接口」:两句话对用户指向的动作不同。
        const detail = typeof balance.detail === 'string' ? balance.detail : ''
        const failed = balance.status === 'error' || balance.status === 'timeout'
        if (!failed) return t('providerUnknownBalance')
        return detail === '' ? t('providerBalanceFailed') : `${t('providerBalanceFailed')} · ${detail}`
      }
      let text = `${amount} ${providerUnitLabel(t, balance.unit)}`
      const total = providerNum(balance.total)
      if (total !== null && total > 0) text += ` / ${providerAmount(total)}`
      return text
    }

    /** Largest numeric `remaining`, used to normalise bars without a ratio. */
    function providerMaxRemaining(providers) {
      let max = 0
      for (const provider of providers) {
        const remaining = provider?.balance ? providerNum(provider.balance.remaining) : null
        if (remaining !== null && remaining > max) max = remaining
      }
      return max
    }

    /** 0..1 when the host gave a ratio, else a normalised remaining, else null. */
    function providerRatio(provider, maxRemaining) {
      if (!provider?.balance) return null
      const ratio = providerNum(provider.balance.ratio)
      if (ratio !== null) return Math.max(0, Math.min(1, ratio))
      const remaining = providerNum(provider.balance.remaining)
      if (remaining === null) return null
      return maxRemaining > 0 ? Math.max(0, Math.min(1, remaining / maxRemaining)) : 0
    }

    function providerStatus(provider) {
      if (!provider) return 'unknown'
      if (provider.cooldown?.active === true) return 'cooldown'
      if (provider.balance?.status === 'ok') return 'ok'
      // 余额探测失败不是搜索冷却:一家余额端点 500、搜索仍可用的提供方,被画成
      // 黄色「冷却」会让人去等一个不会结束的东西(#246)。冷却只看 cooldown 字段。
      return 'unknown'
    }

    function providerTone(status) {
      if (status === 'ok') return 'success'
      if (status === 'cooldown') return 'warning'
      return undefined
    }

    function providerStatusText(t, status) {
      if (status === 'ok') return t('providerStatusOk')
      if (status === 'cooldown') return t('providerStatusCooldown')
      return t('providerStatusUnknown')
    }

    /** `YYYY-MM-DD HH:mm` in the browser's local zone. */
    function providerStamp(ms) {
      const date = new Date(ms)
      const pad = (value) => (value < 10 ? `0${value}` : String(value))
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    /** Coarse remaining duration for a reset: `24天 3小时` down to `12分钟`. */
    function providerCountdown(t, remainingMs) {
      const minutes = Math.floor(Math.max(0, remainingMs) / 60000)
      const days = Math.floor(minutes / 1440)
      const hours = Math.floor((minutes % 1440) / 60)
      const rest = minutes % 60
      if (days > 0) return `${days}${t('providerResetInDays')} ${hours}${t('providerResetInHours')}`
      if (hours > 0) return `${hours}${t('providerResetInHours')} ${rest}${t('providerResetInMinutes')}`
      return `${rest}${t('providerResetInMinutes')}`
    }

    /** Reset line: exact timestamp + countdown, or the documented monthly rule. */
    function providerResetText(t, balance, provider, nowMs) {
      const explicit = typeof balance?.resetKind === 'string' ? balance.resetKind : undefined
      const kind = explicit ?? PROVIDER_FALLBACK_RESET[provider?.kind]
      const resetsAt = balance ? providerNum(balance.resetsAt) : null
      if (kind === 'monthly-first') {
        return resetsAt === null ? t('providerResetMonthlyFirst') : `${t('providerResetMonthlyFirst')} · ${t('providerResetNext')} ${providerStamp(resetsAt)}`
      }
      if (kind === 'monthly-allowance') {
        return resetsAt === null ? t('providerResetMonthlyAllowance') : `${t('providerResetMonthlyAllowance')} · ${t('providerResetNext')} ${providerStamp(resetsAt)}`
      }
      if (kind === 'period-end') {
        if (resetsAt === null) return t('providerResetUnknown')
        return `${providerStamp(resetsAt)} · ${providerCountdown(t, resetsAt - nowMs)}`
      }
      return t('providerResetNone')
    }

    /** Live cooldown as `12s · reason`; empty when the provider is not cooling. */
    function providerCooldownText(cooldown, nowMs) {
      if (!cooldown || cooldown.active !== true) return ''
      const until = providerNum(cooldown.until)
      const seconds = Math.ceil(Math.max(0, until === null ? 0 : until - nowMs) / 1000)
      const minutes = Math.floor(seconds / 60)
      const rest = seconds % 60
      const clock = minutes > 0 ? `${minutes}m ${rest < 10 ? `0${rest}` : rest}s` : `${seconds}s`
      const reason = typeof cooldown.message === 'string' && cooldown.message ? cooldown.message : cooldown.reason
      return typeof reason === 'string' && reason ? `${clock} · ${reason}` : clock
    }

    /** Host payload -> `{ generatedAt, providers }` in call-priority order. */
    function normalizeProviders(payload) {
      if (!payload || payload.ok !== true || !Array.isArray(payload.providers)) throw new Error('bad-payload')
      const providers = payload.providers
        .filter((provider) => provider && typeof provider.id === 'string' && provider.id.length > 0)
        .sort((left, right) => {
          const leftRank = providerNum(left.rank)
          const rightRank = providerNum(right.rank)
          return (leftRank === null ? Number.MAX_SAFE_INTEGER : leftRank) - (rightRank === null ? Number.MAX_SAFE_INTEGER : rightRank)
        })
      const generatedAt = providerNum(payload.generatedAt)
      return { generatedAt: generatedAt === null ? Date.now() : generatedAt, providers }
    }

    /** Rebuild the provider list in the given id order (optimistic reorder). */
    function orderProviderList(providers, orderIds) {
      const byId = new Map(providers.map((provider) => [provider.id, provider]))
      const next = []
      for (const id of orderIds) {
        const provider = byId.get(id)
        if (provider === undefined) continue
        next.push(provider)
        byId.delete(id)
      }
      for (const provider of providers) if (byId.has(provider.id)) next.push(provider)
      return next.map((provider, index) => ({ ...provider, rank: index + 1 }))
    }

    async function providerFetch(url, init) {
      const response = await fetch(url, init ?? {})
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok !== true) {
        throw new Error(data && typeof data.error === 'string' ? data.error : `http-${response.status}`)
      }
      return data
    }

    const providerPost = (url, body) =>
      providerFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
        cache: 'no-store',
      })

    /** Proportional bar; an unknown ratio renders an empty track, never NaN%. */
    function ProviderBar({ ratio, tone }) {
      const known = typeof ratio === 'number' && isFinite(ratio)
      const color = tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.fillStrong
      return h(
        'div',
        { style: S.providerTrack, role: 'presentation' },
        known ? h('div', { className: 'inv-provider-fill', style: { ...S.providerFill, width: `${(ratio * 100).toFixed(2)}%`, background: color } }) : null,
      )
    }

    /**
     * Web-search provider manager: call priority (drag or arrows), live balance
     * per billing unit, cooldown countdown, per-provider enable switch and the
     * local call statistics of the selected provider.
     *
     * Balances are never polled — every provider API call is billed — so only an
     * explicit refresh hits `/refresh`.
     */
    function WebSearchProviders(props) {
      const { S, C } = props.ui ?? UI
      const t = typeof props.t === 'function' ? props.t : (key) => zh[key] ?? en[key] ?? key
      const [snapshot, setSnapshot] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [failure, setFailure] = React.useState('')
      // 'read' when a GET failed (nobody asked), 'write' when a POST did.
      const [failureKind, setFailureKind] = React.useState('')
      const [selectedId, setSelectedId] = React.useState('')
      const [dragId, setDragId] = React.useState('')
      const [overId, setOverId] = React.useState('')
      const [now, setNow] = React.useState(() => Date.now())

      const providers = Array.isArray(snapshot?.providers) ? snapshot.providers : []
      const busy = phase === 'loading' || phase === 'saving' || phase === 'refreshing'

      // One read implementation, callable by the mount effect AND the refresh
      // button (C13.1: the two copies had already drifted). A read failure is
      // flagged as such: it is a status, not an alarm (C4).
      const reload = React.useCallback(async () => {
        setPhase('loading')
        setFailure('')
        setFailureKind('read')
        try {
          setSnapshot(normalizeProviders(await providerFetch(WEBSEARCH_ROUTES.state, { headers: { accept: 'application/json' }, cache: 'no-store' })))
          setFailureKind('')
          setPhase('ready')
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setFailureKind('read')
          setPhase('error')
        }
      }, [])

      React.useEffect(() => {
        reload()
      }, [reload])

      // One-second tick while something is cooling down, or while a period-end
      // provider's reset countdown is still running (#510): the countdown text
      // is `resetsAt - now`, so `now` has to keep moving even with no cooldown.
      const ticking = providers.some((provider) => provider?.cooldown?.active === true || (provider?.balance?.resetKind === 'period-end' && provider?.balance?.resetsAt != null && provider.balance.resetsAt > Date.now()))
      React.useEffect(() => {
        if (!ticking) return undefined
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [ticking])

      // Keep a valid selection whenever the payload changes.
      React.useEffect(() => {
        if (!snapshot) return
        if (providers.some((provider) => provider.id === selectedId)) return
        setSelectedId(providers.length > 0 ? providers[0].id : '')
      }, [snapshot, selectedId, providers])

      const accept = (payload) => {
        setSnapshot(normalizeProviders(payload))
        setFailure('')
        setPhase('ready')
      }
      const reject = (error) => {
        setFailure(error?.message ?? String(error))
        setFailureKind('write')
        setPhase('error')
      }

      /** POST the full id array, after applying the new order optimistically. */
      const commitOrder = (nextIds) => {
        if (!snapshot || phase === 'saving') return
        const previous = snapshot
        setSnapshot({ generatedAt: previous.generatedAt, providers: orderProviderList(previous.providers, nextIds) })
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.order, { order: nextIds })
          .then(accept)
          .catch((error) => {
            setSnapshot(previous)
            reject(error)
          })
      }

      const moveBy = (id, delta) => {
        const ids = providers.map((provider) => provider.id)
        const from = ids.indexOf(id)
        const to = from + delta
        if (from < 0 || to < 0 || to >= ids.length) return
        ids.splice(from, 1)
        ids.splice(to, 0, id)
        commitOrder(ids)
      }

      const refresh = (ids) => {
        if (busy) return
        setFailure('')
        setPhase('refreshing')
        providerPost(WEBSEARCH_ROUTES.refresh, ids ? { ids } : {})
          .then(accept)
          .catch(reject)
      }

      const toggleEnabled = (provider) => {
        if (!snapshot || !provider || phase === 'saving') return
        const previous = snapshot
        const enabled = provider.enabled !== true
        setSnapshot({
          generatedAt: previous.generatedAt,
          providers: previous.providers.map((row) => (row.id === provider.id ? { ...row, enabled } : row)),
        })
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.enable, { id: provider.id, enabled })
          .then(accept)
          .catch((error) => {
            setSnapshot(previous)
            reject(error)
          })
      }

      // issue-232: an auth-class cooldown lasts a day; before this the panel could
      // only show the countdown, so a fixed key meant waiting it out or editing
      // the state file by hand.
      const clearCooldown = (provider) => {
        if (!snapshot || !provider || phase === 'saving') return
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.clearCooldown, { id: provider.id })
          .then(accept)
          .catch(reject)
      }

      const onDropRow = (event, id) => {
        event.preventDefault()
        let source = dragId
        if (!source) {
          try {
            source = event.dataTransfer.getData('text/plain')
          } catch {
            source = ''
          }
        }
        setDragId('')
        setOverId('')
        if (!source || source === id) return
        const ids = providers.map((provider) => provider.id).filter((candidate) => candidate !== source)
        const target = ids.indexOf(id)
        if (target < 0) return
        ids.splice(target, 0, source)
        commitOrder(ids)
      }

      const maxRemaining = providerMaxRemaining(providers)

      // Phase is one Notice. A read in flight is quiet; a failed read is a
      // warning, not the page's error bar: this section owns a route of its own
      // and search keeps working without it, so it must not raise the assertive
      // alert the action bars use (that bar belongs to whoever the user just
      // asked to do something). The retry button above IS the recovery.
      const status =
        phase === 'error'
          ? h(Notice, {
              t,
              tone: 'danger',
              // C4: a read nobody triggered must not interrupt; a write the user
              // started must. Same tone, different role.
              role: failureKind === 'read' ? 'status' : undefined,
              text: `${t('providerFailed')} (${failure})`,
              dismiss: failureKind === 'read' ? { label: t('retry'), onClick: reload } : undefined,
            })
          : phase === 'loading' || (failure === '' && snapshot === null)
            ? h(Notice, { t, tone: 'info', icon: false, text: t('providerLoading') })
            : phase === 'refreshing'
              ? h(Notice, { t, tone: 'info', icon: false, text: t('providerRefreshing') })
              : phase === 'saving'
                ? h(Notice, { t, tone: 'info', icon: false, text: t('providerSaving') })
                : null

      const card =
        providers.length === 0
          ? h(Card, null, h('div', { style: S.empty }, phase === 'loading' ? t('providerLoading') : t('providerNoProviders')))
          : h(
              Card,
              null,
              ...providers.map((provider, index) => {
                const tone = providerStatus(provider)
                const ratio = providerRatio(provider, maxRemaining)
                const active = provider.id === selectedId
                const isDragging = dragId === provider.id
                const isOver = overId === provider.id && dragId !== '' && dragId !== provider.id
                const upDisabled = index === 0 || phase === 'saving'
                const downDisabled = index === providers.length - 1 || phase === 'saving'
                return h(ListRow, {
                  rowKey: provider.id,
                  last: index === providers.length - 1,
                  // The row IS the drag handle and the row IS the selection: the
                  // slots are ListRow's (rank badge, main column, arrows), the
                  // drag handlers ride on the row element itself.
                  leading: h('span', { className: 'inv-badge inv-rank', style: S.providerRank }, String(index + 1)),
                  main: [
                    h(
                      'div',
                      { key: 'title', style: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), minWidth: 0 } },
                      h('span', {
                        style: { ...S.dot, background: tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.secondary },
                        title: providerStatusText(t, tone),
                      }),
                      h('span', { style: { ...S.rowTitle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, provider.label ?? provider.id),
                      provider.enabled === false ? h(Badge, { label: t('disabled') }) : null,
                    ),
                    h('span', { key: 'balance', style: S.rowSub }, `${t('providerBalance')} ${providerBalanceText(t, provider.balance)}`),
                    h(ProviderBar, { key: 'bar', ratio, tone }),
                  ],
                  trailing: h(
                    'div',
                    { style: { display: 'flex', flexDirection: 'column', gap: '2px', flexShrink: 0 } },
                    h(RowIconButton, { label: t('providerMoveUp'), icon: 'chevronUp', onClick: () => moveBy(provider.id, -1), disabled: upDisabled }),
                    h(RowIconButton, { label: t('providerMoveDown'), icon: 'chevronDown', onClick: () => moveBy(provider.id, 1), disabled: downDisabled }),
                  ),
                  draggable: true,
                  'aria-label': `${provider.label ?? provider.id} · ${t('providerRank')} ${index + 1}`,
                  title: t('providerDragHint'),
                  'aria-pressed': active ? 'true' : 'false',
                  style: {
                    cursor: 'grab',
                    ...(provider.enabled === false ? { opacity: 0.55 } : {}),
                    ...(isDragging ? { opacity: 0.45 } : {}),
                    ...(isOver ? { boxShadow: `inset 0 2px 0 ${C.accent}` } : {}),
                  },
                  onDragStart: (event) => {
                    setDragId(provider.id)
                    setOverId('')
                    try {
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', provider.id)
                    } catch {
                      // Older engines refuse dataTransfer writes; the arrows still work.
                    }
                  },
                  onDragOver: (event) => {
                    event.preventDefault()
                    if (overId !== provider.id) setOverId(provider.id)
                  },
                  onDragLeave: () => setOverId((current) => (current === provider.id ? '' : current)),
                  onDrop: (event) => onDropRow(event, provider.id),
                  onDragEnd: () => {
                    setDragId('')
                    setOverId('')
                  },
                  onClick: () => setSelectedId(provider.id),
                })
              }),
            )

      const selected = providers.find((provider) => provider.id === selectedId) ?? null
      let detail = null
      if (selected !== null) {
        const tone = providerStatus(selected)
        const ratio = providerRatio(selected, maxRemaining)
        const stats = selected.stats ?? {}
        const cooldown = selected.cooldown ?? { active: false }
        const rank = providerNum(selected.rank)
        const ratioText = typeof ratio === 'number' ? `${Math.round(ratio * 100)}%` : ''
        const balanceLabel = providerBalanceText(t, selected.balance)
        const lastUsed = typeof stats.lastUsedAt === 'string' && stats.lastUsedAt.length > 0 ? stats.lastUsedAt : t('providerNeverUsed')
        const statCell = (key, label, value) =>
          h(
            'div',
            { key, style: S.statCell },
            h('span', { style: S.statLabel }, label),
            h('span', { style: { ...S.hint, color: C.text, fontWeight: 600, overflowWrap: 'anywhere' } }, value),
          )
        detail = h(
          Card,
          { style: S.cardBody },
          h(
            'div',
            { style: S.actionRow },
            h('span', { style: S.rowTitle }, selected.label ?? selected.id),
            h(Badge, { label: selected.kind ?? '—' }),
            h(Badge, { label: providerStatusText(t, tone), tone: providerTone(tone), dot: true }),
          ),
          h(ValueRow, { label: t('providerRank') }, rank === null ? '—' : `#${rank}`),
          h(ValueRow, { label: t('providerBalance') }, ratioText ? `${balanceLabel} · ${ratioText}` : balanceLabel),
          h(ProviderBar, { ratio, tone }),
          h(ValueRow, { label: t('providerReset') }, providerResetText(t, selected.balance, selected, now)),
          h(ValueRow, { label: t('providerCooldown') }, cooldown.active === true ? providerCooldownText(cooldown, now) : '—'),
          h(ValueRow, { label: t('providerKey') }, selected.keyPresent === true ? t('providerKeyPresent') : t('providerKeyMissing')),
          h(
            'div',
            { className: 'inv-inset', style: { ...S.insetCard, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 0 } },
            statCell('calls', t('providerCalls'), String(providerNum(stats.calls) ?? 0)),
            statCell('successes', t('providerSuccesses'), String(providerNum(stats.successes) ?? 0)),
            statCell('failures', t('providerFailures'), String(providerNum(stats.failures) ?? 0)),
            statCell('aborts', t('providerAborts'), String(providerNum(stats.aborts) ?? 0)),
            statCell('lastUsed', t('providerLastUsed'), lastUsed),
          ),
          h(
            'div',
            { style: S.actionRow },
            // A provider's enabled state is a two-state toggle, so it is the Chip
            // primitive (`active` = "this row is currently off, press to enable").
            h(Chip, {
              id: 'providerToggle',
              label: selected.enabled === false ? t('providerEnable') : t('providerDisable'),
              active: selected.enabled === false,
              onClick: () => toggleEnabled(selected),
            }),
            h(Button, { label: t('providerRefreshOne'), disabled: busy, onClick: () => refresh([selected.id]) }),
            cooldown.active === true
              ? h(Button, { label: t('providerClearCooldown'), disabled: busy, onClick: () => clearCooldown(selected) })
              : null,
          ),
        )
      }

      return h(
        'div',
        { style: S.viewStack },
        // The ordering rule is the list's own caption: it explains the rows right
        // under it, and the page header's subtitle carries the balance note
        // instead of repeating these two sentences a second time.
        h(Hint, null, t('providerPriorityHint')),
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            label: phase === 'refreshing' ? t('providerRefreshing') : t('providerRefresh'),
            disabled: busy,
            onClick: () => refresh(),
          }),
          phase === 'error' && snapshot === null
            ? h(Button, { kind: 'primary', label: t('retry'), onClick: () => reload() })
            : null,
        ),
        status,
        card,
        detail,
      )
    }

    // ---- view declaration ----------------------------------------------------
    const providersView = defineView({
      id: 'providers',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('providerSection'), subtitle: h('p', { style: ui.S.subtitle }, t('providerHint')) }
      },
      toolbar() {
        return { actions: [] }
      },
      render() {
        return []
      },
    })
