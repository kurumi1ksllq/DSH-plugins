    // ---- view: sync (cross-machine manifest) ---------------------------------
    function syncStatusLabel(t, status) {
      if (status === 'missing') return t('syncStatusMissing')
      if (status === 'outdated') return t('syncStatusOutdated')
      if (status === 'blocked') return t('syncStatusBlocked')
      if (status === 'disabled') return t('syncStatusDisabled')
      if (status === 'current') return t('syncStatusCurrent')
      if (status === 'local-only') return t('syncStatusLocalOnly')
      return t('syncStatusSkip')
    }

    function syncKindLabel(t, kind) {
      if (kind === 'plugin') return t('syncKindPlugin')
      if (kind === 'mcp') return t('syncKindMcp')
      return t('syncKindSkill')
    }

    /** `blocked` is a warning about this host, not a failure to install. */
    function syncTone(status) {
      if (status === 'blocked') return 'danger'
      if (status === 'missing' || status === 'outdated') return 'warning'
      if (status === 'current') return 'success'
      return null
    }

    /**
     * Cross-machine sync panel.
     *
     * Configuration, the diff, and the two actions live in one column. The diff
     * comes from the host and is re-read after every write; the form is local
     * state so typing never triggers a refetch.
     *
     * A checkbox exists only for rows the host calls installable. `blocked`
     * rows show their reason instead — that distinction is the entire reason
     * blocked is not folded into missing.
     */
    function SyncPanel({ t, onReloadSnapshot, ui }) {
      // Design layer through props (#531); the ambient tokens are shell-only.
      const { S, C } = ui ?? UI
      const [payload, setPayload] = React.useState(null)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      // Tags in flight, with a count per tag: `load` can nest inside `save`,
      // and two loads can overlap, so a single string (or a Set that forgets
      // duplicates) lets an older completion clear a newer request's state.
      const [inflight, setInflight] = React.useState({})
      const begin = (tag) => setInflight((prev) => ({ ...prev, [tag]: (prev[tag] ?? 0) + 1 }))
      const end = (tag) =>
        setInflight((prev) => {
          const next = { ...prev }
          const count = (next[tag] ?? 0) - 1
          if (count > 0) next[tag] = count
          else delete next[tag]
          return next
        })

      const [selection, setSelection] = React.useState([])
      const [preview, setPreview] = React.useState(null)
      const [repo, setRepo] = React.useState('')
      const [repoUrl, setRepoUrl] = React.useState('')
      const [mode, setMode] = React.useState('github')
      const [ref, setRef] = React.useState('main')
      const [path, setPath] = React.useState('dsh-manifest.json')
      const [token, setToken] = React.useState('')
      // The form is seeded once from the host state, then belongs to the user.
      const seeded = React.useRef(false)

      const load = React.useCallback(async () => {
        begin('load')
        setError('')
        try {
          const response = await fetch(SYNC_ROUTE, { headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = await response.json()
          setPayload(data)
          if (seeded.current !== true && data !== null && typeof data.state === 'object') {
            setRepo(data.state.repo ?? '')
            setRepoUrl(data.state.repoUrl ?? '')
            setMode(['github', 'gitee', 'http'].includes(data.state.mode) ? data.state.mode : 'github')
            setRef(data.state.ref ?? 'main')
            setPath(data.state.path ?? 'dsh-manifest.json')
            seeded.current = true
          }
        } catch (e) {
          setError(e !== null && e !== undefined && e.message ? e.message : String(e))
        } finally {
          end('load')
        }
      }, [])

      React.useEffect(() => {
        load()
      }, [load])

      /**
       * Read the JSON error detail the host put in the body, if any.
       *
       * `parsed` lets a caller that ALREADY read the body hand it over: a Response
       * body can only be consumed once, so a second `response.json()` here threw
       * and the catch below swallowed it, leaving a bare `HTTP <status>` on screen
       * while the host's real reason ("磁盘满") was lost (#508).
       */
      const detailOf = async (response, parsed) => {
        try {
          const body = parsed !== undefined ? parsed : await response.json()
          if (typeof body?.error === 'string' && body.error.length > 0) return body.error
          if (Array.isArray(body?.results)) {
            const failed = body.results.filter((item) => item.ok !== true)
            if (failed.length > 0) return failed.map((item) => `${item.key}: ${item.error}`).join('；')
          }
        } catch {
          // A non-JSON body still has a status worth showing.
        }
        return `HTTP ${response.status}`
      }

      const save = React.useCallback(async () => {
        begin('save')
        setError('')
        setNotice('')
        try {
          const body = { repo, mode, ref, path, repoUrl }
          // Only send the token when the user typed one: an empty field means
          // "leave the stored token alone", not "erase it".
          if (token.length > 0) body.token = token
          const response = await fetch(SYNC_CONFIG_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(body),
          })
          if (!response.ok) throw new Error(await detailOf(response))
          setToken('')
          setNotice(t('syncSaved'))
          seeded.current = false
          await load()
        } catch (e) {
          setError(e !== null && e !== undefined && e.message ? e.message : String(e))
        } finally {
          end('save')
        }
      }, [repo, repoUrl, mode, ref, path, token, load, t])

      /** POST a body to the apply route and re-read both views afterwards. */
      const runApply = React.useCallback(
        async (body, tag) => {
          begin(tag)
          setError('')
          setNotice('')
          try {
            const response = await fetch(SYNC_APPLY_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            })
            // Read the body exactly once and hand it to detailOf. A Response can
            // only be consumed once, so letting detailOf read it again threw and
            // fell back to a bare HTTP status (#508). A non-JSON body leaves
            // `result` null and detailOf reports the status instead.
            let result = null
            try {
              result = await response.json()
            } catch {
              result = null
            }
            if (!response.ok || result?.ok !== true) throw new Error(await detailOf(response, result))
            if (tag === 'install') {
              setNotice(t('syncInstalled').replace('{count}', String(result.applied ?? 0)))
              setSelection([])
              if (typeof onReloadSnapshot === 'function') onReloadSnapshot()
            } else if (result.unchanged === true) {
              setNotice(t('syncPublishUnchanged'))
            } else {
              setNotice(t('syncPublished'))
            }
            await load()
          } catch (e) {
            setError(e !== null && e !== undefined && e.message ? e.message : String(e))
          } finally {
            end(tag)
          }
        },
        [load, t, onReloadSnapshot],
      )

      const install = React.useCallback(async () => {
        if (selection.length === 0) {
          setError(t('syncNothingSelected'))
          return
        }
        await runApply({ selection }, 'install')
      }, [selection, runApply, t])

      const publish = React.useCallback(async () => {
        await runApply({ action: 'publish' }, 'publish')
      }, [runApply])

      const showPreview = React.useCallback(async () => {
        begin('preview')
        setError('')
        try {
          const response = await fetch(SYNC_PREVIEW_ROUTE, { headers: { accept: 'application/json' } })
          if (!response.ok) throw new Error(await detailOf(response))
          setPreview(await response.json())
        } catch (e) {
          setError(e !== null && e !== undefined && e.message ? e.message : String(e))
        } finally {
          end('preview')
        }
      }, [t])

      const toggleRow = (key) =>
        setSelection((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))

      const rows = Array.isArray(payload?.rows) ? payload.rows : []
      const installable = rows.filter((item) => item.status === 'missing' || item.status === 'outdated')
      const counts = payload?.counts ?? {}
      const state = payload?.state ?? {}
      const capabilities = payload?.capabilities ?? {}
      const configured = typeof state.repo === 'string' && state.repo.length > 0

      // One line about the fleet: how many machines share the manifest, which
      // one this panel is, and whether this machine has published at all.
      const manifestInfo = payload?.manifest ?? null
      const fleetCount = typeof manifestInfo?.fleetMachines === 'number' ? manifestInfo.fleetMachines : 0
      const fleetLine = fleetCount > 0
        ? t('syncFleet')
            .replace('{count}', String(fleetCount))
            .replace('{machine}', typeof state.machineId === 'string' && state.machineId.length > 0 ? state.machineId : '—')
        : manifestInfo !== null
          ? t('syncFleetSelf')
          : ''

      // One request at a time per kind: `inflight` counts the tags in flight, so
      // a nested reload finishing first no longer clears the outer POST's busy
      // state (C8). `pending` disables every control that could start another
      // write; `tagBusy` names the one button whose label changes.
      const pending = Object.keys(inflight).length > 0
      const tagBusy = (tag) => (inflight[tag] ?? 0) > 0

      const configCard = h(
        Card,
        { style: S.cardBody },
        configured ? null : h(Hint, { tone: 'warning' }, t('syncNotConfigured')),
        h(
          'div',
          { style: S.formRow },
          h(
            Field,
            { label: t('syncMode') },
            h(
              Select,
              { value: mode, onChange: (event) => setMode(event.target.value) },
              h('option', { value: 'github' }, t('syncModeGithub')),
              h('option', { value: 'gitee' }, t('syncModeGitee')),
              h('option', { value: 'http' }, t('syncModeHttp')),
            ),
          ),
        ),
        h(
          'div',
          { style: S.formRow },
          h(
            Field,
            { label: t('syncRepo') },
            h(Input, {
              value: repo,
              placeholder: mode === 'http' ? t('syncRepoPlaceholderHttp') : t('syncRepoPlaceholder'),
              onChange: (event) => setRepo(event.target.value),
            }),
          ),
          mode === 'http'
            ? null
            : h(Field, { label: t('syncRef') }, h(Input, { value: ref, placeholder: 'main', onChange: (event) => setRef(event.target.value) })),
        ),
        h(
          'div',
          { style: S.formRow },
          h(
            Field,
            { label: t('syncRepoUrl') },
            h(Input, { value: repoUrl, placeholder: t('syncRepoUrlPlaceholder'), onChange: (event) => setRepoUrl(event.target.value) }),
          ),
        ),
        mode === 'http' ? h(Hint, null, t('syncModeHttpHint')) : null,
        mode === 'http'
          ? null
          : h(
              'div',
              { style: S.formRow },
              h(Field, { label: t('syncPath') }, h(Input, { value: path, placeholder: 'dsh-manifest.json', onChange: (event) => setPath(event.target.value) })),
              h(
                Field,
                { label: t('syncToken') },
                h(Input, {
                  secret: true,
                  value: token,
                  placeholder: state.hasToken === true ? t('syncTokenSet') : t('syncTokenPlaceholder'),
                  onChange: (event) => setToken(event.target.value),
                }),
              ),
            ),
        mode === 'http'
          ? h(
              'div',
              { style: S.formRow },
              h(
                Field,
                { label: t('syncToken') },
                h(Input, {
                  secret: true,
                  value: token,
                  placeholder: state.hasToken === true ? t('syncTokenSet') : t('syncTokenPlaceholder'),
                  onChange: (event) => setToken(event.target.value),
                }),
              ),
            )
          : null,
        h(Hint, null, t('syncTokenHint')),
        h(
          'div',
          { style: S.actionRow },
          h(Button, { kind: 'primary', label: t('syncSave'), disabled: pending, onClick: save }),
          h(Button, { label: t('syncRefresh'), disabled: pending, onClick: load }),
        ),
        h(
          Hint,
          null,
          `${t('syncCanPull')}: ${capabilities.canPull === true ? '✓' : t('syncNo')} · ${t('syncCanPublish')}: ${capabilities.canPublish === true ? '✓' : t('syncNo')}`,
        ),
        fleetLine.length > 0 ? h(Hint, null, fleetLine) : null,
      )

      // The selection actions sit ABOVE the list they act on (the order the page
      // claims to have: form → actions → list). They used to be a third card
      // after the diff, so "全选" was below the last row it selects.
      const actionsCard = h(
        Card,
        { style: S.cardBody },
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            // Design ruling 2: one primary per card. 保存配置 owns it; installing
            // is primary only once there is something to install.
            kind: selection.length > 0 ? 'primary' : 'secondary',
            label: tagBusy('install') ? t('syncInstalling') : `${t('syncInstall')} (${selection.length})`,
            disabled: pending || selection.length === 0,
            onClick: install,
          }),
          h(Button, {
            label: selection.length === installable.length && installable.length > 0 ? t('syncClearAll') : t('syncSelectAll'),
            // C8: changing the selection mid-request would let the POST that is
            // already in flight apply a set the user no longer sees.
            disabled: pending || installable.length === 0,
            onClick: () => setSelection(selection.length === installable.length ? [] : installable.map((item) => item.key)),
          }),
          h(Button, { label: tagBusy('publish') ? t('syncPublishing') : t('syncPublish'), disabled: pending, onClick: publish }),
          h(Button, { label: t('syncPreview'), disabled: pending, onClick: showPreview }),
        ),
        preview === null
          ? null
          : h(
              'div',
              { style: S.formStack },
              h('span', { style: S.rowTitle }, t('syncPreviewTitle')),
              // #370 review: the server can explain why the repository could not
              // be resolved; without this line the panel showed an empty-repo
              // manifest with no explanation.
              typeof preview.previewError === 'string' && preview.previewError.length > 0
                ? h(Hint, { tone: 'danger' }, `${t('syncPreviewError')}: ${preview.previewError}`)
                : null,
              h(
                Hint,
                null,
                `${t('syncPreviewRedacted')}: ${t('syncPreviewSecrets').replace('{count}', String(preview.report?.secretCount ?? 0))} · ${t('syncPreviewPaths').replace('{count}', String(preview.report?.pathCount ?? 0))}`,
              ),
              h('pre', { style: { ...S.rowMono, maxHeight: '220px', overflow: 'auto', margin: 0, whiteSpace: 'pre-wrap' } }, preview.text ?? ''),
            ),
      )

      const diffCard = h(
        Card,
        null,
        h(
          'div',
          { style: S.row },
          h(
            'div',
            { style: S.rowMain },
            // The page and this card used to share one title; this one is the diff.
                h('span', { style: S.rowTitle }, t('syncDiffTitle')),
            h(
              'span',
              { style: S.rowSub },
              rows.length === 0
                ? t('syncEmpty')
                : `${counts.missing ?? 0} ${t('syncStatusMissing')} · ${counts.outdated ?? 0} ${t('syncStatusOutdated')} · ${counts.blocked ?? 0} ${t('syncStatusBlocked')} · ${counts.current ?? 0} ${t('syncStatusCurrent')}`,
            ),
          ),
        ),
        ...rows.map((item, index) =>
          h(ListRow, {
            rowKey: `${item.key}-${index}`,
            last: index === rows.length - 1,
            leading:
              item.status === 'missing' || item.status === 'outdated'
                ? h('input', {
                    type: 'checkbox',
                    checked: selection.includes(item.key),
                    onChange: () => toggleRow(item.key),
                    'aria-label': `${syncKindLabel(t, item.kind)} ${item.name}`,
                    style: { width: '17px', height: '17px', flexShrink: 0, cursor: 'pointer', accentColor: C.accent },
                  })
                : h('span', { style: { width: '17px', flexShrink: 0 } }),
            main: [
              h('span', { key: 'name', style: S.rowTitleMono }, item.name),
              h(
                'span',
                { key: 'meta', style: S.rowSub },
                `${syncKindLabel(t, item.kind)}${typeof item.version === 'string' ? ` · ${item.version}` : ''}${Array.isArray(item.requires) && item.requires.length > 0 ? ` · ${t('syncRequires')} ${item.requires.join(', ')}` : ''}`,
              ),
              item.reason !== null && item.reason !== undefined ? h('span', { key: 'reason', style: S.rowSub }, item.reason) : null,
            ],
            trailing: h(Badge, { label: syncStatusLabel(t, item.status), tone: syncTone(item.status), dot: true }),
          }),
        ),
      )

      // Status is one region, below the content it describes, and every entry is
      // the same Notice: a failed request is `danger` (role=alert, closable), a
      // completed write is `success`, and the host's own last-fetch complaint is
      // a `warning` that clears when the host state does.
      const notices = [
        typeof state.lastFetchError === 'string' && state.lastFetchError.length > 0
          ? h(Notice, { key: 'fetch-error', t, tone: 'warning', title: t('syncFetchError'), text: state.lastFetchError })
          : null,
        error.length > 0
          ? h(Notice, {
              key: 'error',
              t,
              tone: 'danger',
              title: t('syncErrorTitle'),
              text: error,
              dismiss: { label: t('wsDismiss'), onClick: () => setError('') },
            })
          : null,
        notice.length > 0
          ? h(Notice, {
              key: 'notice',
              t,
              tone: 'success',
              icon: false,
              text: notice,
              dismiss: { label: t('wsDismiss'), onClick: () => setNotice('') },
            })
          : null,
      ]

      return h('div', { style: S.viewStack }, configCard, actionsCard, diffCard, ...notices)
    }

    // ---- view declaration ----------------------------------------------------
    //
    // The panel has no body of its own for this view: SyncPanel lives in the
    // shell's persistent host (single mount point, #509), so `render` returns
    // nothing and the view only declares the chrome and the toolbar.
    const syncView = defineView({
      id: 'sync',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('syncTitle'), subtitle: h('p', { style: ui.S.subtitle }, t('syncSubtitle')) }
      },
      toolbar(ctx) {
        // C13.3: the snapshot chrome is declared once, in the model.
        return { actions: snapshotChrome(ctx) }
      },
      render() {
        return []
      },
    })
