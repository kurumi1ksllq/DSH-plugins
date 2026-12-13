    // ---- view: credential vault ----------------------------------------------
    /* ------------------------ credential vault (live) ---------------------- */

    // The credential manager was its own sidebar entry. It belongs on the same
    // page as the tools that consume those credentials: the `credential` tool
    // lives in the tool list, so its vault is edited right below it.
    const VAULT_BASE = '/credential-vault/api'
    const CREDENTIAL_ROUTES = {
      list: `${VAULT_BASE}/list`,
      audit: `${VAULT_BASE}/audit`,
      set: `${VAULT_BASE}/set`,
      remove: `${VAULT_BASE}/delete`,
      rotate: `${VAULT_BASE}/rotate`,
      export: `${VAULT_BASE}/export`,
      import: `${VAULT_BASE}/import`,
    }

    const CREDENTIAL_KINDS = ['password', 'token', 'api-key', 'ssh-key', 'database', 'other']

    const credentialKindLabel = (t, kind) => {
      if (kind === 'password') return t('credentialKindPassword')
      if (kind === 'token') return t('credentialKindToken')
      if (kind === 'api-key') return t('credentialKindApiKey')
      if (kind === 'ssh-key') return t('credentialKindSshKey')
      if (kind === 'database') return t('credentialKindDatabase')
      return t('credentialKindOther')
    }

    /**
     * The same normalization the host applies to a credential name: lower-case,
     * every run of non-alphanumeric characters folded to one dash. Shown live
     * under the name field so the user sees that "GitHub Token" and
     * "github-token" are the same credential.
     */
    const credentialSlug = (name) =>
      String(name ?? '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')

    /** Parse the comma-separated alias field into the array the host stores. */
    const credentialAliases = (text) =>
      String(text ?? '')
        .split(/[,，]/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0)

    async function credentialApi(path, options) {
      const response = await fetch(path, options ?? {})
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.message || payload.error || `HTTP ${response.status}`)
      }
      return payload
    }

    const credentialPost = (path, body) =>
      credentialApi(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
        cache: 'no-store',
      })


    /** Add/edit form. Editing an entry leaves the stored secret alone unless retyped. */
    function CredentialEditor({ t, initial, busy, onSave, onCancel }) {
      const isUpdate = Boolean(initial && initial.name && initial.updatedAt)
      const [form, setForm] = React.useState({
        name: initial.name ?? '',
        kind: CREDENTIAL_KINDS.includes(initial.kind) ? initial.kind : 'other',
        secret: '',
        service: initial.service ?? '',
        aliases: Array.isArray(initial.aliases) ? initial.aliases.join(', ') : '',
        username: initial.username ?? '',
        url: initial.url ?? '',
        note: initial.note ?? '',
      })
      const bind = (key) => ({
        value: form[key],
        onChange: (event) => setForm((current) => ({ ...current, [key]: event.target.value })),
      })
      const canSave = form.name.trim().length > 0 && (form.secret.length > 0 || isUpdate)
      return h(
        'form',
        {
          style: S.formStack,
          onSubmit: (event) => {
            event.preventDefault()
            if (canSave && !busy) {
              onSave({
                ...form,
                name: form.name.trim(),
                service: form.service.trim(),
                aliases: credentialAliases(form.aliases),
              })
            }
          },
        },
        h('span', { style: S.sectionTitle }, isUpdate ? t('credentialEdit') : t('credentialAdd')),
        h(
          Field,
          {
            label: t('credentialName'),
            hint: form.name.trim().length > 0 ? `${t('credentialSlugPreview')}: ${credentialSlug(form.name) || '—'}` : null,
          },
          h(Input, { placeholder: t('credentialNamePlaceholder'), ...bind('name') }),
        ),
        h(
          'div',
          { style: S.formRow },
          h(
            Field,
            { label: t('credentialKind') },
            h(Select, bind('kind'), ...CREDENTIAL_KINDS.map((kind) => h('option', { key: kind, value: kind }, credentialKindLabel(t, kind)))),
          ),
          h(Field, { label: t('credentialService') }, h(Input, { placeholder: t('credentialServicePlaceholder'), ...bind('service') })),
        ),
        h(Field, { label: t('credentialAliases') }, h(Input, { placeholder: t('credentialAliasesPlaceholder'), ...bind('aliases') })),
        h(
          Field,
          { label: isUpdate ? `${t('credentialSecret')} · ${t('credentialMasked')}` : t('credentialSecret') },
          h(Input, {
            secret: true,
            placeholder: isUpdate ? '\u2022\u2022\u2022\u2022' : t('credentialSecretPlaceholder'),
            autoComplete: 'off',
            ...bind('secret'),
          }),
        ),
        h(
          'div',
          { style: S.formRow },
          h(Field, { label: t('credentialUsername') }, h(Input, bind('username'))),
          h(Field, { label: t('credentialUrl') }, h(Input, bind('url'))),
        ),
        h(Field, { label: t('credentialNote') }, h(Input, bind('note'))),
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            kind: 'primary',
            type: 'submit',
            label: busy ? t('credentialSaving') : t('credentialSave'),
            disabled: !canSave || busy,
          }),
          h(Button, { label: t('credentialCancel'), onClick: onCancel }),
        ),
      )
    }

    /** Inline form for the export action: passphrase + confirmation. */
    function CredentialExportForm({ t, busy, onSubmit, onCancel }) {
      const [passphrase, setPassphrase] = React.useState('')
      const [confirmPassphrase, setConfirmPassphrase] = React.useState('')
      const mismatch = confirmPassphrase.length > 0 && passphrase !== confirmPassphrase
      const canSave = passphrase.length >= 12 && passphrase === confirmPassphrase
      return h(
        'form',
        {
          style: S.formStack,
          onSubmit: (event) => {
            event.preventDefault()
            if (canSave && !busy) onSubmit({ passphrase })
          },
        },
        h('span', { style: S.sectionTitle }, t('credentialExportTitle')),
        h(Hint, null, t('credentialExportHint')),
        h(
          'div',
          { style: S.formRow },
          h(Field, null, h(Input, {
            secret: true,
            autoComplete: 'new-password',
            placeholder: t('credentialPassphrasePlaceholder'),
            value: passphrase,
            onChange: (event) => setPassphrase(event.target.value),
          })),
          h(Field, null, h(Input, {
            secret: true,
            autoComplete: 'new-password',
            placeholder: t('credentialPassphraseConfirm'),
            value: confirmPassphrase,
            onChange: (event) => setConfirmPassphrase(event.target.value),
          })),
        ),
        mismatch ? h(Hint, { tone: 'danger' }, t('credentialPassphraseMismatch')) : null,
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            kind: 'primary',
            type: 'submit',
            label: busy ? t('credentialSaving') : t('credentialExportGo'),
            disabled: !canSave || busy,
          }),
          h(Button, { label: t('credentialCancel'), onClick: onCancel }),
        ),
      )
    }

    /** Inline form for the import action: passphrase + pasted envelope + mode. */
    function CredentialImportForm({ t, busy, onSubmit, onCancel }) {
      const [passphrase, setPassphrase] = React.useState('')
      const [content, setContent] = React.useState('')
      const [overwrite, setOverwrite] = React.useState(false)
      const canSave = passphrase.length >= 12 && content.trim().length > 0
      return h(
        'form',
        {
          style: S.formStack,
          onSubmit: (event) => {
            event.preventDefault()
            if (canSave && !busy) onSubmit({ passphrase, content: content.trim(), overwrite })
          },
        },
        h('span', { style: S.sectionTitle }, t('credentialImportTitle')),
        h(Hint, null, t('credentialImportHint')),
        h(Input, {
          secret: true,
          autoComplete: 'new-password',
          placeholder: t('credentialPassphrasePlaceholder'),
          value: passphrase,
          onChange: (event) => setPassphrase(event.target.value),
        }),
        h(TextArea, {
          minHeight: '120px',
          mono: true,
          placeholder: t('credentialImportContentPlaceholder'),
          value: content,
          onChange: (event) => setContent(event.target.value),
        }),
        h(
          'label',
          { style: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), ...T.caption } },
          h('input', { type: 'checkbox', checked: overwrite, onChange: (event) => setOverwrite(event.target.checked) }),
          t('credentialImportOverwrite'),
        ),
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            kind: 'primary',
            type: 'submit',
            label: busy ? t('credentialSaving') : t('credentialImportGo'),
            disabled: !canSave || busy,
          }),
          h(Button, { label: t('credentialCancel'), onClick: onCancel }),
        ),
      )
    }

    /**
     * Trigger a browser download for an export file. Returns false when no DOM
     * is available (tests), so callers can distinguish "saved" from "skipped".
     * Follows the same pattern as @deepseek-ai/dsh-session-log-export's
     * `downloadUrl`: Blob URL + a temporary anchor with `download`.
     */
    function defaultSaveFile({ text, filename }) {
      if (typeof document === 'undefined') return false
      try {
        const blob = new Blob([text], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = filename
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        return true
      } catch {
        return false
      }
    }

    /**
     * Credential vault: masked list on top, detail + add/edit form + reveal audit
     * log below. No route ever returns a secret, so the panel only ever shows the
     * masked preview the host sent.
     */
    function CredentialVault(props) {
      const { S, C, T } = props.ui ?? UI
      const t = typeof props.t === 'function' ? props.t : (key) => zh[key] ?? en[key] ?? key
      const confirm = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm.bind(window) : () => true
      // The export download is injectable so tests can drive it without a DOM
      // (the node test runtime has no `document`); production uses the default.
      // Import is pasted text, so there is no file picker to inject.
      const saveFile = typeof props.saveFile === 'function' ? props.saveFile : defaultSaveFile

      const [entries, setEntries] = React.useState([])
      const [audit, setAudit] = React.useState([])
      const [selectedName, setSelectedName] = React.useState('')
      const [editing, setEditing] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [failure, setFailure] = React.useState('')
      const [notice, setNotice] = React.useState('')
      // The import summary is the one notice long enough that 3 seconds is not
      // enough to read it (#513). Tracked separately so the auto-clear effect can
      // skip it and the UI can offer a dismiss button instead.
      const [importSummary, setImportSummary] = React.useState('')
      const [showAudit, setShowAudit] = React.useState(false)
      const [aux, setAux] = React.useState(null) // null | 'export' | 'import'

      // C7 (#531 t9): the manual refresh borrowed the WRITE phase, so pressing
      // 刷新 said 「正在保存…」. Reads get their own phase; the write path keeps
      // 'busy' (and passes read: false) so its own status line is unchanged.
      const reload = React.useCallback(async (read = true) => {
        setPhase((current) => (current === 'loading' ? 'loading' : read === true ? 'reloading' : 'busy'))
        setFailure('')
        try {
          const [listResult, auditResult] = await Promise.all([credentialApi(CREDENTIAL_ROUTES.list), credentialApi(CREDENTIAL_ROUTES.audit)])
          setEntries(Array.isArray(listResult.entries) ? listResult.entries : [])
          setAudit(Array.isArray(auditResult.records) ? auditResult.records : [])
          setPhase('idle')
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setPhase('error')
        }
      }, [])

      // The mount read IS reload() (C13.1): two copies of "GET list + audit and
      // land it" had already drifted (only one of them ignored a late reply).
      React.useEffect(() => {
        reload()
      }, [reload])

      // A notice clears itself, EXCEPT the import summary (#513). That line packs
      // five counts (imported/updated/skipped/conflicts/stale) and 3 seconds is
      // not enough to read it; it stays until the user dismisses it.
      const noticeIsLongForm = notice !== '' && notice === importSummary
      React.useEffect(() => {
        if (notice === '' || noticeIsLongForm) return undefined
        const timer = setTimeout(() => setNotice(''), 3000)
        return () => clearTimeout(timer)
      }, [notice, noticeIsLongForm])

      const run = async (work) => {
        setPhase('busy')
        setFailure('')
        try {
          await work()
          // Inside a write the re-read must not announce itself as a read.
          await reload(false)
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setPhase('error')
        }
      }

      const save = (form) =>
        run(async () => {
          const result = await credentialPost(CREDENTIAL_ROUTES.set, form)
          setNotice(result.updated ? t('credentialUpdated') : t('credentialCreated'))
          setEditing(null)
        })

      // The confirmation must happen BEFORE run(): run() flips the section to
      // "busy", clears the visible failure, and reloads when it returns — so a
      // cancelled action used to refresh the panel and wipe an error message the
      // user still needed to read.
      const remove = (name) => {
        if (!confirm(`${t('credentialConfirmDelete')}: ${name}?`)) return
        return run(async () => {
          await credentialPost(CREDENTIAL_ROUTES.remove, { name })
          if (selectedName === name) setSelectedName('')
          setNotice(t('credentialDeleted'))
        })
      }

      const rotate = () => {
        if (!confirm(t('credentialRotateConfirm'))) return
        return run(async () => {
          await credentialPost(CREDENTIAL_ROUTES.rotate, {})
          setNotice(t('credentialRotated'))
        })
      }

      // ---- export / import (issue #51) ----
      // The two forms are driven entirely by `aux`; there is no separate
      // per-form state to track (#518).

      const startExport = async (form) => {
        setPhase('busy')
        setFailure('')
        try {
          const result = await credentialPost(CREDENTIAL_ROUTES.export, { passphrase: form.passphrase })
          const saved = saveFile({ text: result.content, filename: result.filename })
          setAux(null)
          setPhase('idle')
          setNotice(saved ? t('credentialExportDone') : t('credentialExportNoDownload'))
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setPhase('error')
        }
      }

      const startImport = async (form) => {
        setPhase('busy')
        setFailure('')
        try {
          const result = await credentialPost(CREDENTIAL_ROUTES.import, {
            passphrase: form.passphrase,
            content: form.content,
            mode: form.overwrite ? 'overwrite' : 'skip',
          })
          await reload(false)
          setAux(null)
          setPhase('idle')
          // Long-form notice: no auto-clear, a dismiss button instead (#513).
          const summary = t('credentialImportSummary')
            .replace('{imported}', String(result.imported ?? 0))
            .replace('{updated}', String(result.updated ?? 0))
            .replace('{skipped}', String(result.skipped ?? 0))
            .replace('{conflicts}', String((result.conflicts ?? []).length))
            .replace('{stale}', String(result.stale ?? 0))
          setImportSummary(summary)
          setNotice(summary)
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setPhase('error')
        }
      }

      const selected = entries.find((entry) => entry.name === selectedName) ?? null
      const busy = phase === 'busy' || phase === 'reloading'

      // Phase is one Notice: reading and saving are quiet (`info`, no dismiss —
      // they end by themselves). A failed read is `danger` but **role=status**:
      // the user did not trigger it, so it must not interrupt (C4), and it
      // carries the retry the copy promises.
      const status =
        phase === 'error'
          ? h(Notice, {
              t,
              tone: 'danger',
              role: 'status',
              text: `${t('credentialError')}${failure ? ` (${failure})` : ''}`,
              dismiss: {
                label: t('retry'),
                onClick: () => reload(),
              },
            })
          : phase === 'loading'
            ? h(Notice, { t, tone: 'info', icon: false, text: t('credentialLoading') })
            : phase === 'reloading'
              ? h(Notice, { t, tone: 'info', icon: false, text: t('credentialLoading') })
              : phase === 'busy'
                ? h(Notice, { t, tone: 'info', icon: false, text: t('credentialSaving') })
                : null

      const list =
        entries.length === 0
          ? h(Card, null, h('div', { style: S.empty }, phase === 'loading' ? t('credentialLoading') : t('credentialNoEntries')))
          : h(
              Card,
              { role: 'list' },
              ...entries.map((entry, index) =>
                h(ListRow, {
                  rowKey: entry.name,
                  last: index === entries.length - 1,
                  leading: h(Icon, { name: 'lock', size: 16, style: { color: C.secondary } }),
                  main: [
                    h('span', { key: 'name', style: S.rowTitleMono }, entry.name),
                    h(
                      'span',
                      { key: 'meta', style: S.rowSub },
                      [
                        credentialKindLabel(t, entry.kind),
                        entry.service,
                        Array.isArray(entry.aliases) && entry.aliases.length > 0 ? entry.aliases.join(', ') : null,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    ),
                  ],
                  trailing: [h(Badge, { key: 'preview', label: entry.preview || '***' }), h(Icon, { key: 'chev', name: 'chevronRight', size: 16, style: S.chevronMuted })],
                  'aria-pressed': entry.name === selectedName ? 'true' : 'false',
                  style: {
                    cursor: 'pointer',
                    ...(entry.name === selectedName ? { background: C.fill } : {}),
                  },
                  onClick: () => {
                    setSelectedName(entry.name)
                    setEditing(null)
                  },
                }),
              ),
            )

      const auxPanel =
        aux === 'export'
          ? h(
              Card,
              { key: 'export-form', style: S.cardBody },
              h(CredentialExportForm, { t, busy, onSubmit: startExport, onCancel: () => setAux(null) }),
            )
          : aux === 'import'
            ? h(
                Card,
                { key: 'import-form', style: S.cardBody },
                h(CredentialImportForm, { t, busy, onSubmit: startImport, onCancel: () => setAux(null) }),
              )
            : null

      const details =
        aux === null && editing !== null
          ? // The editor is a card like every other form on the page (#531 t6):
            // a bare field stack on the page background was the one place where
            // the panel's fields sat on nothing.
            h(
              Card,
              { key: `editor-${editing.name ?? 'new'}`, style: S.cardBody },
              h(CredentialEditor, { t, initial: editing, busy, onSave: save, onCancel: () => setEditing(null) }),
            )
          : selected !== null
            ? h(
                Card,
                { style: S.cardBody },
                h(
                  'div',
                  { style: S.actionRow },
                  h('span', { style: S.rowTitleMono }, selected.name),
                  h(Badge, { label: credentialKindLabel(t, selected.kind) }),
                  selected.hasSecret === true ? h(Badge, { label: t('credentialHasSecret'), tone: 'success', dot: true }) : null,
                ),
                h(ValueRow, { label: t('credentialMasked') }, selected.preview || '***'),
                selected.service ? h(ValueRow, { label: t('credentialService') }, selected.service) : null,
                Array.isArray(selected.aliases) && selected.aliases.length > 0
                  ? h(ValueRow, { label: t('credentialAliases') }, h('span', { style: S.subRow }, ...selected.aliases.map((alias) => h(Badge, { key: alias, label: alias }))))
                  : null,
                selected.username ? h(ValueRow, { label: t('credentialUsername') }, selected.username) : null,
                selected.url ? h(ValueRow, { label: t('credentialUrl') }, selected.url) : null,
                selected.note ? h(ValueRow, { label: t('credentialNote') }, selected.note) : null,
                h(ValueRow, { label: t('credentialUpdatedAt') }, selected.updatedAt || '—'),
                h(
                  'div',
                  { style: S.actionRow },
                  h(Button, { label: t('credentialEdit'), onClick: () => setEditing({ ...selected, secret: '' }) }),
                  h(Button, { kind: 'danger', label: t('credentialDelete'), disabled: busy, onClick: () => remove(selected.name) }),
                ),
              )
            : null

      const auditPanel = showAudit
        ? h(
            Card,
            { style: { ...S.cardBody, gap: 0 } },
            h('div', { style: S.row }, h('span', { style: S.sectionTitle }, t('credentialAudit'))),
            audit.length === 0
              ? h('div', { style: S.empty }, t('credentialAuditEmpty'))
              : h(
                  'div',
                  { style: { display: 'flex', flexDirection: 'column' } },
                  ...audit.slice(0, 40).map((record, index) =>
                    h(
                      'div',
                      {
                        key: `audit-${index}`,
                        // `padding: '6px 0'` is the audit row's own compact slot: the
                        // list is a log, one line per record, and the 44px row of a
                        // list of controls would double its height. issue-517 pins it.
                        style: { display: 'flex', alignItems: 'baseline', gap: space(SPACE.md), padding: '6px 0', borderBottom: index === Math.min(audit.length, 40) - 1 ? 'none' : `1px solid ${C.hairline}`, ...T.caption, flexWrap: 'wrap' },
                      },
                      h('span', { style: { color: C.secondary, fontVariantNumeric: 'tabular-nums' } }, record.at || '—'),
                      h('span', { style: { fontWeight: 600 } }, record.name || '—'),
                      h('span', { style: { color: C.secondary } }, `${record.outcome ?? ''}${record.source ? ` · ${record.source}` : ''}`),
                    ),
                  ),
                ),
          )
        : null

      return h(
        'div',
        { style: S.viewStack },
        h(Hint, null, t('credentialToolHint')),
        // 说明 → 操作区 → 列表 → 详情 → 日志 → 提示: one order, and the buttons
        // are the compact secondary shape (the audit toggle is a state, so it is
        // the Chip primitive; rotate is destructive, so it is the danger kind).
        h(
          'div',
          { style: S.actionRow },
          h(Button, { label: t('credentialAdd'), onClick: () => setEditing({}) }),
          h(Chip, { id: 'credentialAudit', label: t('credentialAudit'), active: showAudit, onClick: () => setShowAudit((prev) => !prev) }),
          h(Button, { label: t('credentialExport'), disabled: busy, onClick: () => setAux((current) => (current === 'export' ? null : 'export')) }),
          h(Button, { label: t('credentialImport'), disabled: busy, onClick: () => setAux((current) => (current === 'import' ? null : 'import')) }),
          h(Button, { kind: 'danger', label: t('credentialRotate'), disabled: busy, onClick: rotate }),
          h(Button, { label: t('credentialRefresh'), disabled: busy, onClick: () => reload() }),
        ),
        status,
        list,
        auxPanel,
        details,
        auditPanel,
        notice !== ''
          ? h(Notice, {
              t,
              tone: 'info',
              icon: false,
              text: notice,
              // Only the long-form notice needs a dismiss: the short ones
              // clear themselves (#513).
              dismiss: noticeIsLongForm
                ? {
                    label: t('wsDismiss'),
                    onClick: () => {
                      setNotice('')
                      setImportSummary('')
                    },
                  }
                : undefined,
            })
          : null,
      )
    }

    // ---- view declaration ----------------------------------------------------
    // Live view: the panel is the persistent host, so the toolbar declares
    // nothing at all (no refresh, no snapshot search, no stamp).
    const credentialsView = defineView({
      id: 'credentials',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('credentialSection'), subtitle: h('p', { style: ui.S.subtitle }, t('credentialHint')) }
      },
      toolbar() {
        return { actions: [] }
      },
      render() {
        return []
      },
    })
