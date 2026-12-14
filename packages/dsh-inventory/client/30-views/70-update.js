    // ---- view: the Plugins page affordances (update badge + action) -----------
    const UPDATE_ROUTE = '/inventory/plugin-update'
    const UPDATE_APPLY_ROUTE = '/inventory/plugin-update/apply'

    /**
     * One shared read of the update state.
     *
     * Both slots are mounted for the same bundle and this route runs a
     * `git fetch`, so a request per component would double every poll. The cache
     * also keeps "is this ours" from costing a network round trip per page.
     */
    const updateCache = { at: 0, state: null, inFlight: null }
    const UPDATE_CACHE_MS = 10_000

    function loadUpdateState(force = false) {
      const now = Date.now()
      if (!force && updateCache.state !== null && now - updateCache.at < UPDATE_CACHE_MS) {
        return Promise.resolve(updateCache.state)
      }
      if (updateCache.inFlight !== null) return updateCache.inFlight
      updateCache.inFlight = fetch(UPDATE_ROUTE, { headers: { accept: 'application/json' } })
        .then((response) => response.json())
        .catch((error) => ({ ok: false, error: String(error?.message ?? error) }))
        .then((state) => {
          updateCache.state = state
          updateCache.at = Date.now()
          updateCache.inFlight = null
          return state
        })
      return updateCache.inFlight
    }

    function useUpdateState() {
      const [state, setState] = React.useState(updateCache.state)
      React.useEffect(() => {
        let live = true
        loadUpdateState().then((next) => {
          if (live) setState(next)
        })
        return () => {
          live = false
        }
      }, [])
      return state
    }

    /**
     * Whether this subject could be one of ours, decided WITHOUT a request.
     *
     * Every other page on the Plugins page must stay free: an official bundle is
     * never ours, so opening it must not cause a `git fetch`.
     */
    function mayBeOurs(subject) {
      if (subject?.kind !== 'bundle') return false
      const name = subject.pkg?.name
      if (typeof name !== 'string' || name.length === 0) return false
      if (name.startsWith('@deepseek-ai/')) return false
      return subject.pkg?.installed === true
    }

    /** The row for one bundle in the status payload, or null when it is not ours. */
    function updateRowFor(state, subject) {
      if (state?.ok !== true || Array.isArray(state.bundles) !== true) return null
      if (mayBeOurs(subject) !== true) return null
      return state.bundles.find((row) => row.name === subject.pkg.name) ?? null
    }

    function PluginUpdateBadge({ subject, t }) {
      if (mayBeOurs(subject) !== true) return null
      return h(BadgeBody, { subject, t })
    }

    function BadgeBody({ subject, t }) {
      const state = useUpdateState()
      const row = updateRowFor(state, subject)
      if (row === null || row.updatable !== true) return null
      // D9: this was a hand-rolled pill (20px tall, 999px radius, its own fill)
      // sitting next to the panel's Badge. It is the same semantic object, so it
      // IS the Badge: one height, one radius token, one surface.
      return h(Badge, { label: `${t('updateBadge')} ${row.version} → ${row.nextVersion}`, tone: 'info' })
    }

    function PluginUpdateAction({ subject, t }) {
      if (mayBeOurs(subject) !== true) return null
      return h(ActionBody, { subject, t })
    }

    function ActionBody({ subject, t }) {
      const state = useUpdateState()
      const [busy, setBusy] = React.useState(false)
      const [note, setNote] = React.useState(null)
      const row = updateRowFor(state, subject)
      const outcome = state?.last ?? null

      if (row === null) return null

      const run = async () => {
        setBusy(true)
        setNote(t('updateRunning'))
        let ok = false
        try {
          const response = await fetch(UPDATE_APPLY_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: row.name }),
          })
          const payload = await response.json()
          if (payload?.accepted !== true) {
            // Failure detail stays until the user acts again (#513): a 1.5s
            // flash of an error message is unreadable, and this note is the
            // only place the reason appears.
            setNote(payload?.detail ?? payload?.error ?? t('updateFailed'))
          } else {
            ok = true
          }
        } catch (error) {
          setNote(String(error?.message ?? error))
        } finally {
          setBusy(false)
          // Only a SUCCESSFUL update auto-clears. The old code cleared in
          // `finally`, so a failure's detail vanished 1.5 seconds later.
          if (ok) {
            setTimeout(() => {
              loadUpdateState(true).then(() => setNote(null))
            }, 1500)
          }
        }
      }

      const confirm =
        typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm.bind(window) : () => true
      const onClick = () => {
        if (!confirm(t('updateConfirm'))) return
        run()
      }

      // The host writes the outcome to disk because a self-update stops this
      // module; reading it back is how the page learns what actually happened.
      const restart = outcome?.restart
      const verdict =
        restart === undefined
          ? null
          : restart.application === 'applied'
            ? t('updateDone')
            : `${t('updateDone')} · ${restart.restartReason ?? restart.application}`

      if (row.updatable !== true) {
        return h('div', { 'data-inv-slot': 'plugin-update' }, h(Hint, null, verdict ?? t('updateCurrent')))
      }

      // The progress line and the failure line are the same Notice: `info` while
      // the update runs, `danger` with the host's own reason when it did not. The
      // verdict (what the restart actually did) is a success line.
      //
      // `data-inv-slot` is the design layer's token scope OUTSIDE the panel: this
      // slot lives on the Plugins page, where `.inv-page` (the token block) is not
      // an ancestor, so without it the button would have no accent fill at all. An
      // attribute rather than a class: it marks a mount point, not a styled thing.
      return h(
        'div',
        { 'data-inv-slot': 'plugin-update', style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: space(SPACE.sm), minWidth: 0 } },
        h(Button, {
          kind: 'primary',
          label: t('updateTo').replace('{version}', String(row.nextVersion ?? '')),
          disabled: busy,
          onClick: busy ? undefined : onClick,
        }),
        note === null ? null : h(Notice, { t, tone: busy ? 'info' : 'danger', icon: false, text: note }),
        verdict === null ? null : h(Notice, { t, tone: 'success', icon: false, text: verdict }),
      )
    }
