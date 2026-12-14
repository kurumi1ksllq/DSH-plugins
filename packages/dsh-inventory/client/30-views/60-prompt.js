    // ---- view: prompt injection ----------------------------------------------

    /** Prompt injection: the text every agent system prompt carries, edited live. */
    function PromptInjector(props) {
      const { S } = props.ui ?? UI
      const t = typeof props.t === 'function' ? props.t : (key) => zh[key] ?? en[key] ?? key
      const [text, setText] = React.useState('')
      const [status, setStatus] = React.useState('loading')
      const [detail, setDetail] = React.useState('')

      // C3 (#531 t9): one read function, callable again. This component is a
      // persistent host, so it mounts once per session; a mount-only read meant
      // a single failure left the editor empty for the rest of the session.
      const reload = React.useCallback(() => {
        setStatus('loading')
        setDetail('')
        fetch(PROMPT_ROUTE, { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store' })
          .then((response) => {
            if (!response.ok) throw new Error(`http-${response.status}`)
            return response.json()
          })
          .then((data) => {
            setText(data && typeof data.text === 'string' ? data.text : '')
            setStatus('idle')
          })
          .catch(() => {
            setStatus('load-error')
          })
      }, [])

      React.useEffect(() => {
        reload()
      }, [reload])

      const disabled = status === 'loading' || status === 'saving'

      const onSave = () => {
        if (disabled) return
        const value = text
        if (value.trim().length === 0) {
          setStatus('empty')
          setDetail('')
          return
        }
        setStatus('saving')
        setDetail('')
        fetch(PROMPT_ROUTE, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: value }),
        })
          .then(async (response) => {
            const data = await response.json().catch(() => ({}))
            if (!response.ok) throw new Error(data && data.error ? data.error : `http-${response.status}`)
            setStatus('saved')
          })
          .catch((error) => {
            setDetail(error?.message ?? 'unknown')
            setStatus('error')
          })
      }

      // One Notice per status, the same primitive the rest of the panel uses. The
      // saved hint stays until the user types again, so it carries the dismiss
      // control (#519); the failures are `danger` (role=alert) and are closable
      // for the same reason — a fixed error line the user cannot clear is a
      // message they have to ignore.
      const dismiss = { label: t('wsDismiss'), onClick: () => setStatus('idle') }
      const hint =
        status === 'loading'
          ? h(Notice, { t, tone: 'info', icon: false, text: t('promptLoading') })
          : status === 'saving'
            ? h(Notice, { t, tone: 'info', icon: false, text: t('promptSaving') })
            : status === 'saved'
              ? h(Notice, { t, tone: 'success', icon: false, text: t('promptSaved'), dismiss })
              : status === 'empty'
                ? h(Notice, { t, tone: 'danger', text: t('promptErrorEmpty'), dismiss })
                : status === 'load-error'
                  ? h(Notice, {
                      t,
                      tone: 'danger',
                      text: t('promptErrorLoad'),
                      // The copy says "try again", so the control must try
                      // again — a plain close left the editor empty forever.
                      dismiss: { label: t('retry'), kind: 'primary', onClick: reload },
                    })
                  : status === 'error'
                    ? h(Notice, { t, tone: 'danger', text: `${t('promptErrorSave')}${detail ? ` (${detail})` : ''}`, dismiss })
                    : null

      return h(
        'div',
        { style: S.viewStack },
        h(
          'div',
          { className: 'inv-inset', style: S.insetCard },
          h(TextArea, {
            mono: true,
            minHeight: '180px',
            value: text,
            placeholder: t('promptPlaceholder'),
            disabled,
            spellCheck: false,
            'aria-label': t('promptSection'),
            onChange: (event) => {
              setText(event.target.value)
              if (status !== 'saving') {
                setStatus('idle')
                setDetail('')
              }
            },
          }),
        ),
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            kind: 'primary',
            label: status === 'saving' ? t('promptSaving') : t('promptConfirm'),
            disabled,
            onClick: onSave,
          }),
        ),
        hint,
      )
    }

    // ---- view declaration ----------------------------------------------------
    const promptView = defineView({
      id: 'prompt',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('promptSection'), subtitle: h('p', { style: ui.S.subtitle }, t('promptDescription')) }
      },
      toolbar() {
        return { actions: [] }
      },
      render() {
        return []
      },
    })
