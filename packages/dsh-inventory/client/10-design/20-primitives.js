    /**
     * The design layer as ONE object: what every view receives as `ui`.
     *
     * Views read colours, type, spacing, radii and motion through this, never
     * through the ambient bindings, so "which design tokens does this view use"
     * is answerable from its props.
     */
    const UI = { S, C, T, SPACE, RADIUS, MOTION, WIDTH, FONT_MONO }

    // ---- primitives: the shared control kit -----------------------------------
    //
    // One implementation per control, one material per control family. A view
    // may use these directly (they are the platform, like React); it may not
    // reach into another view. Class names and aria attributes are contract —
    // the tests and the stylesheet both address them.
    function Icon({ name, size = 18, style }) {
      const stroke = { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' }
      const paths = {
        chevronLeft: [h('path', { key: 'p', d: 'M15 5l-7 7 7 7', ...stroke })],
        chevronRight: [h('path', { key: 'p', d: 'M9 5l7 7-7 7', ...stroke })],
        chevronDown: [h('path', { key: 'p', d: 'M5 9l7 7 7-7', ...stroke })],
        chevronUp: [h('path', { key: 'p', d: 'M5 15l7-7 7 7', ...stroke })],
        refresh: [
          h('path', { key: 'a', d: 'M20 11a8 8 0 1 0-2.3 5.6', ...stroke }),
          h('path', { key: 'b', d: 'M20 4.5V11h-6.5', ...stroke }),
        ],
        search: [
          h('circle', { key: 'c', cx: 11, cy: 11, r: 6.5, ...stroke }),
          h('path', { key: 'l', d: 'M16 16l4.5 4.5', ...stroke }),
        ],
        alert: [
          h('path', { key: 't', d: 'M12 4.5 21 20H3L12 4.5Z', ...stroke }),
          h('path', { key: 'i', d: 'M12 10v4.5', ...stroke }),
          h('circle', { key: 'd', cx: 12, cy: 17.5, r: 0.9, fill: 'currentColor', stroke: 'none' }),
        ],
        lock: [
          h('rect', { key: 'b', x: 5.5, y: 10.5, width: 13, height: 9.5, rx: 2.5, ...stroke }),
          h('path', { key: 's', d: 'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5', ...stroke }),
        ],
        eye: [
          h('path', { key: 'e', d: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z', ...stroke }),
          h('circle', { key: 'c', cx: 12, cy: 12, r: 2.8, ...stroke }),
        ],
        eyeOff: [
          h('path', { key: 'e', d: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z', ...stroke }),
          h('path', { key: 's', d: 'M4.5 4.5l15 15', ...stroke }),
        ],
      }
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          xmlns: 'http://www.w3.org/2000/svg',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { flexShrink: 0, ...style },
        },
        ...(paths[name] ?? []),
      )
    }
    /** A tinted capsule. `dot` adds a status dot; text stays the label colour. */
    function Badge({ label, tone, dot }) {
      const dotColor = tone === 'success' ? C.success : tone === 'danger' ? C.danger : tone === 'warning' ? C.warning : null
      return h(
        'span',
        { className: 'inv-badge', style: S.badge },
        dot && dotColor !== null ? h('span', { style: { ...S.dot, background: dotColor } }) : null,
        label,
      )
    }

    function Section({ t, title, hint, count, open, onToggle, showCount = true, children }) {
      const body = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      return h(
        'div',
        // `inv-section` owns the vertical rhythm: one 16px step above the bar,
        // one between the bar and its body pane.
        // `flexShrink: 0` inline: the content column's children must never shrink
        // (the "expanded everything, cannot scroll" regression, issue #33).
        { className: 'inv-section', style: { display: 'flex', flexDirection: 'column', flexShrink: 0 } },
        h(
          'button',
          {
            type: 'button',
            style: S.sectionHead,
            'aria-expanded': open ? 'true' : 'false',
            // `inv-btn` would give it the small-button fill; the full-width bar
            // carries its own glass in `.inv-section-head`.
            className: 'inv-section-head',
            onClick: onToggle,
          },
          h('span', { className: 'inv-chev', style: { ...S.chev, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 16 })),
          h('span', { style: { ...S.sectionTitle, flexShrink: 0 } }, title),
          showCount === false ? null : h('span', { style: { ...S.sectionCount, flexShrink: 0 } }, `${count} ${t('wsItemCount')}`),
          hint ? h('span', { style: S.sectionHint, title: hint }, hint) : null,
        ),
        // `inv-panel`: this pane is pinned to the section header's own radius.
        // It is a card, but it sits directly under a 12px header, so a 22px
        // corner on both ends read as a different arc from the bar above it.
        open ? h('div', { style: S.card, className: 'inv-section-body inv-card inv-glass inv-panel' }, ...body) : null,
      )
    }
    /**
     * One switch per row. A `role="switch"` button drawn as a 51×31 iOS track
     * with a 27px knob; the knob slides with a transform so the state change is
     * continuous, and stays white in both themes.
     */
    function Switch({ checked, disabled, label, stateLabel, onToggle }) {
      const isOn = checked === true
      const isDisabled = disabled === true
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': isOn ? 'true' : 'false',
          'aria-label': label,
          title: stateLabel ? `${label} · ${stateLabel}` : label,
          disabled: isDisabled,
          className: 'inv-switch',
          style: { ...S.switchTrack, ...(isOn ? S.switchTrackOn : {}), ...(isDisabled ? S.switchDisabled : {}) },
          onClick: (event) => {
            // Rows are expand buttons themselves: a switch click must not toggle
            // the row underneath it.
            if (event !== undefined && event !== null) event.stopPropagation()
            if (isDisabled) return
            onToggle()
          },
          onKeyDown: (event) => {
            if (event !== undefined && event !== null) event.stopPropagation()
          },
        },
        h('span', {
          // Travel lives in a custom property so :active can scale on top of it
          // instead of fighting an inline transform.
          style: { ...S.switchKnob, '--inv-x': isOn ? '20px' : '0px' },
        }),
      )
    }

    /**
     * Text button that lives inside an expandable row. It must swallow click and
     * key events, or the row toggles underneath it.
     */
    function RowButton({ label, disabled, onClick }) {
      const isDisabled = disabled === true
      return h(
        'button',
        {
          type: 'button',
          className: 'inv-btn inv-link',
          style: { ...S.linkBtn, ...(isDisabled ? S.linkBtnDisabled : {}) },
          disabled: isDisabled,
          onClick: (event) => {
            if (event !== undefined && event !== null) event.stopPropagation()
            if (isDisabled) return
            onClick()
          },
          onKeyDown: (event) => {
            if (event !== undefined && event !== null) event.stopPropagation()
          },
        },
        label,
      )
    }

    /**
     * Icon-only twin of RowButton: hides/unhides one skill row. `muted` is the
     * compact variant used inside a row that is itself a button (provider
     * priority arrows), and `disabled` dims it instead of removing it so the row
     * keeps its shape.
     */
    function RowIconButton({ label, icon, onClick, muted, disabled }) {
      const isDisabled = disabled === true
      return h(
        'button',
        {
          type: 'button',
          className: muted ? 'inv-btn inv-hide inv-ctrl' : 'inv-btn inv-hide',
          'aria-label': label,
          title: label,
          disabled: isDisabled,
          style: muted ? { ...S.rowCtrlBtn, ...(isDisabled ? S.rowCtrlBtnDisabled : {}) } : { ...S.rowIconBtn, ...(isDisabled ? { opacity: 0.3, cursor: 'default' } : {}) },
          onClick: (event) => {
            if (event !== undefined && event !== null) event.stopPropagation()
            if (isDisabled) return
            onClick()
          },
          onKeyDown: (event) => {
            if (event !== undefined && event !== null) event.stopPropagation()
          },
        },
        h(Icon, { name: icon, size: muted ? 14 : 16 }),
      )
    }

    // ---- the kit the views compose -------------------------------------------

    /**
     * A glass card. The surface lives in the stylesheet (`.inv-card.inv-glass`);
     * this only guarantees the two classes always travel together, because a
     * card without `inv-glass` is an unstyled box and the view audits cannot
     * tell it from a mistake.
     */
    function Card({ style, className, children, ...rest }) {
      return h(
        'div',
        { ...rest, className: className === undefined ? 'inv-card inv-glass' : `inv-card inv-glass ${className}`, style: { ...S.card, ...style } },
        ...(Array.isArray(children) ? children : [children]),
      )
    }

    /**
     * One toggle chip. `active` is the pressed state; the fill and the hover
     * live in `.inv-chip` / `.inv-chip-on`, so nothing here may pass a radius or
     * a background inline (that would outrank the CSS and leave the chip with no
     * hover feedback at all).
     */
    function Chip({ id, label, active, title, onClick }) {
      const isOn = active === true
      return h(
        'button',
        {
          type: 'button',
          className: isOn ? 'inv-seg-btn inv-chip inv-chip-on' : 'inv-seg-btn inv-chip',
          'aria-pressed': isOn ? 'true' : 'false',
          'data-action': id,
          style: { ...S.chip, ...(isOn ? S.chipOn : {}) },
          title,
          onClick,
        },
        label,
      )
    }

    /**
     * The toolbar. It renders EXACTLY the model the current view declared — it
     * holds no control of its own, which is the whole point: a chip can only
     * appear in a view whose `toolbar()` returned it.
     *
     * model = { actions: ActionSpec[], search?: {value, placeholder, label, onChange}, stats?: node }
     *
     * `kind: 'stamp'` actions are right-aligned in their own group (they are
     * status, not actions); everything else stays in the left group and may
     * wrap. Search and stats render under the row, in the page column.
     */
    function Toolbar({ model }) {
      const actions = model?.actions ?? []
      const left = actions.filter((action) => action.kind !== 'stamp')
      const right = actions.filter((action) => action.kind === 'stamp')
      const control = (action) => {
        if (action.kind === 'chip') return h(Chip, { key: action.id, ...action })
        if (action.kind === 'stamp') {
          return h('span', { key: action.id, 'data-action': action.id, style: S.stamp }, action.label)
        }
        return null
      }
      return [
        h('div', { key: 'toolbar', 'data-toolbar': 'controls', style: S.toolbar }, h('div', { style: S.toolbarGroup }, ...left.map(control)), h('div', { style: S.toolbarEnd }, ...right.map(control))),
        model?.search ? SearchField(model.search) : null,
        model?.stats ?? null,
      ]
    }

    /** The one search field, so the shell no longer builds one per view branch. */
    function SearchField({ value, placeholder, label, onChange }) {
      return h(
        'div',
        { style: S.searchWrap, className: 'inv-search-wrap' },
        h(Icon, { name: 'search', size: 16, style: { color: C.secondary } }),
        h('input', {
          style: S.search,
          className: 'inv-search',
          value,
          placeholder,
          'aria-label': label,
          onChange: (event) => onChange(event.target.value),
        }),
      )
    }

    /**
     * EmptyState — a section's "nothing here" line, with the REASON as the input
     * instead of a ready-made string.
     *
     * reason: 'search'   the user typed something that matched nothing
     *         'hidden'   everything that would be listed is hidden by a filter
     *         'none'     there is genuinely nothing installed (needs `none`, the
     *                    caller's own message KEY — not text, so translations
     *                    cannot leak into a view)
     */
    function EmptyState({ reason, none, t }) {
      const key = reason === 'search' ? 'emptySearch' : reason === 'hidden' ? (none ?? 'hiddenSkillsEmpty') : (none ?? 'noPackages')
      return h('div', { style: S.empty, 'data-empty': reason }, t(key))
    }

    /**
     * Notice — the one status block: info / warning / danger / success.
     *
     *  · `items` renders as a real list (`ul > li`), not as glued divs;
     *  · past `limit` entries the rest folds behind "还有 N 条" (warningsMore)
     *    and can be re-folded (warningsCollapse) — the old warning block simply
     *    stopped at eight and said nothing;
     *  · `variant: 'toast'` is the floating bar (role alert), otherwise it is an
     *    inline notice (role status);
     *  · `dismiss` is `{ label, onClick }`; without it there is no close button.
     *
     * Same material and same padding as every other block (S.notice /
     * S.toast + `.inv-notice` / `.inv-toast`); tone only retints the fill.
     */
    function Notice({ t, tone = 'info', variant = 'notice', title, text, items, limit = 6, dismiss, icon = true, iconName = 'alert', children }) {
      const list = Array.isArray(items) ? items.filter((item) => item !== null && item !== undefined && String(item).length > 0) : []
      const [expanded, setExpanded] = React.useState(false)
      const overflowing = list.length > limit
      const shown = overflowing && expanded !== true ? list.slice(0, limit) : list
      const hiddenCount = list.length - shown.length
      const isToast = variant === 'toast'
      const isDanger = tone === 'danger'
      const toneColor = tone === 'danger' ? C.danger : tone === 'warning' ? C.warning : tone === 'success' ? C.success : C.secondary
      return h(
        'div',
        {
          className: isToast ? 'inv-toast' : 'inv-notice',
          role: isDanger ? 'alert' : 'status',
          'data-tone': tone,
          'data-variant': variant,
          style: isToast ? { ...S.toast, ...(dismiss ? {} : { alignItems: 'flex-start' }) } : { ...S.notice, alignSelf: 'stretch' },
        },
        icon ? h(Icon, { name: iconName, size: 18, style: { color: toneColor, marginTop: '1px' } }) : null,
        h(
          'div',
          { style: S.noticeBody },
          title ? h('strong', { style: S.noticeTitle }, title) : null,
          text ? h('span', { style: S.noticeItem }, text) : null,
          shown.length === 0
            ? children ?? null
            : h(
                'ul',
                { style: S.noticeList },
                ...shown.map((item, index) => h('li', { key: `n-${index}`, style: S.noticeItem }, String(item))),
              ),
          overflowing
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'inv-btn inv-link',
                  style: S.linkBtn,
                  'aria-expanded': expanded ? 'true' : 'false',
                  onClick: () => setExpanded((prev) => !prev),
                },
                expanded ? t('warningsCollapse') : t('warningsMore').replace('{count}', String(hiddenCount)),
              )
            : null,
        ),
        dismiss
          ? h(
              'button',
              {
                type: 'button',
                // `primary` is the one filled button (the retry on a failed
                // load); everything else is the quiet dismiss control.
                className: dismiss.kind === 'primary' ? 'inv-primary' : 'inv-btn',
                style: dismiss.kind === 'primary' ? S.primary : S.toastBtn,
                'aria-label': dismiss.label,
                onClick: dismiss.onClick,
              },
              dismiss.label,
            )
          : null,
      )
    }

    /**
     * ListRow — the slot contract for a row that ends in controls (D7).
     *
     *   leading   chevron / icon column
     *   main      title + secondary lines
     *   meta      badges; this is the ONLY slot allowed to wrap
     *   trailing  switch / buttons; never wraps, always in reading order
     *
     * The order is fixed here so ten rows cannot drift into three different
     * orders again. Views that have not migrated keep their own markup; this is
     * the shape they migrate to.
     */
    function ListRow({ leading, main, meta, trailing, style, className, onClick, rowKey, last, ...rest }) {
      const body = h(
        'div',
        {
          ...rest,
          key: rowKey,
          className,
          style: { ...S.row, ...(last === true ? S.rowLast : {}), flexDirection: 'column', alignItems: 'stretch', gap: space(SPACE.xs), ...style },
        },
        h(
          'div',
          {
            role: onClick === undefined ? undefined : 'button',
            tabIndex: onClick === undefined ? undefined : 0,
            className: onClick === undefined ? undefined : 'inv-row',
            'data-interactive': onClick === undefined ? undefined : 'true',
            style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space(SPACE.md), cursor: onClick === undefined ? 'default' : 'pointer', minWidth: 0 },
            onClick,
            onKeyDown: onClick === undefined ? undefined : activate(onClick),
          },
          leading ?? null,
          h('div', { style: S.rowMain }, ...(Array.isArray(main) ? main : [main])),
          meta === undefined || meta === null ? null : h('div', { style: S.subRow }, meta),
          trailing ?? null,
        ),
      )
      return body
    }
