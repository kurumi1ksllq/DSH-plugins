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

    /**
     * A section: a head band and (for `variant: 'fold'`) its pane.
     *
     *   tools    the section's OWN controls — chips that filter exactly this list
     *            (D1: 显示官方条目 lives in the packages section, 显示已隐藏 in the
     *            skills section). They are rendered next to the bar, so they exist
     *            whether the body is open or folded: a filter you cannot reach
     *            while the list is collapsed is a filter that does not exist.
     *   variant  'fold' (default) a collapsible group; 'link' the same band as a
     *            navigation row (the overview's three live-settings entries, D3),
     *            so the panel no longer has a third, hand-built header shape.
     */
    function Section({ t, title, hint, count, open, onToggle, showCount = true, tools, notice, variant = 'fold', children }) {
      const body = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      // Nulls are dropped so a view can declare "this tool only when it applies"
      // without leaving an empty tools row behind.
      const items = (tools === undefined || tools === null ? [] : Array.isArray(tools) ? tools : [tools]).filter(
        (item) => item !== null && item !== undefined && item !== false,
      )
      const isLink = variant === 'link'
      const bar = h(
        'button',
        {
          type: 'button',
          // The bar itself carries no separator: S.sectionHeadRow does (see
          // 10-styles.js), so the bar and its tools share one vertical origin.
          style: S.sectionBar,
          // H-05: a control is named by what it is, not by the explanatory
          // sentence beside it (that sentence repeated the target view's own
          // description, so a screen reader read it twice).
          'aria-label': title,
          'aria-expanded': isLink ? undefined : open ? 'true' : 'false',
          // `inv-btn` would give it the small-button fill; the full-width bar
          // carries its own glass in `.inv-section-head`.
          className: 'inv-section-head',
          onClick: onToggle,
        },
        isLink ? null : h('span', { className: 'inv-chev', style: { ...S.chev, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 16 })),
        h('span', { style: { ...S.sectionTitle, flexShrink: 0 } }, title),
        showCount === false ? null : h('span', { style: { ...S.sectionCount, flexShrink: 0 } }, `${count} ${t('wsItemCount')}`),
        hint ? h('span', { style: S.sectionHint, title: hint, 'aria-hidden': 'true' }, hint) : null,
        // A link row's chevron points at the page it opens, and sits last so the
        // hint keeps the right edge it has in a fold bar.
        isLink ? h(Icon, { name: 'chevronRight', size: 16, style: S.chevronMuted }) : null,
      )
      return h(
        'div',
        // `inv-section` owns the vertical rhythm: one 16px step above the head
        // band, one between the band and its body pane.
        // `flexShrink: 0` inline: the content column's children must never shrink
        // (the "expanded everything, cannot scroll" regression, issue #33).
        { className: 'inv-section', style: { display: 'flex', flexDirection: 'column', flexShrink: 0 } },
        h('div', { style: S.sectionHeadRow }, bar, items.length === 0 ? null : h('div', { style: S.sectionTools }, ...items)),
        // The section's status block sits on the HEAD band, not inside the pane:
        // a warning about this section must not disappear because the list
        // happens to be folded (D4 — a skill reference can be missing while the
        // skills section is closed). One rhythm step above, the same 16px the
        // pane uses, so the band, the notice and the pane are one column.
        notice === undefined || notice === null ? null : h('div', { style: S.sectionNotice }, notice),
        // `inv-panel`: this pane is pinned to the section header's own radius.
        // It is a card, but it sits directly under a 12px header, so a 22px
        // corner on both ends read as a different arc from the bar above it.
        open === true && isLink !== true ? h('div', { style: S.card, className: 'inv-section-body inv-card inv-glass inv-panel' }, ...body) : null,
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
      // The row is STATUS only. A chip belongs to the section it filters (the
      // view renders it there), an icon belongs to the nav bar; neither is the
      // page toolbar's business. The old left group had no producer at all once
      // the last page-level chip moved into its section (review M-04).
      const stamps = (model?.actions ?? []).filter((action) => action.kind === 'stamp')
      return [
        h(
          'div',
          { key: 'toolbar', 'data-toolbar': 'controls', style: S.toolbar },
          h(
            'div',
            { style: S.toolbarEnd },
            ...stamps.map((action) => h('span', { key: action.id, 'data-action': action.id, style: S.stamp }, action.label)),
          ),
        ),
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
     *  · `itemIcon` puts a glyph in front of EVERY entry (one line = icon + text);
     *  · `variant: 'toast'` is the floating bar (role alert), otherwise it is an
     *    inline notice (role status);
     *  · `dismiss` is `{ label, onClick }`; without it there is no close button.
     *
     * Same material and same padding as every other block (S.notice /
     * S.toast + `.inv-notice` / `.inv-toast`); tone only retints the fill.
     */
    function Notice({ t, tone = 'info', variant = 'notice', title, text, items, limit = 6, dismiss, icon = true, itemIcon = false, iconName = 'alert', role, children }) {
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
          // Default follows the tone; a caller that knows better (a failed
          // BACKGROUND read is not an alarm the user triggered) passes its own.
          role: role !== undefined ? role : isDanger ? 'alert' : 'status',
          'data-tone': tone,
          'data-variant': variant,
          style: isToast ? { ...S.toast, ...(dismiss ? {} : { alignItems: 'flex-start' }) } : { ...S.notice, alignSelf: 'stretch' },
        },
        icon ? h(Icon, { name: iconName, size: 18, style: { color: toneColor, marginTop: '1px' } }) : null,
        h(
          'div',
          { style: S.noticeBody },
          title ? h('strong', { style: itemIcon ? S.noticeTitleIndented : S.noticeTitle }, title) : null,
          text ? h('span', { style: S.noticeItem }, text) : null,
          shown.length === 0
            ? children ?? null
            : h(
                'ul',
                { style: S.noticeList },
                ...shown.map((item, index) =>
                  h(
                    'li',
                    { key: `n-${index}`, style: itemIcon ? S.noticeRow : S.noticeItem },
                    itemIcon ? h(Icon, { name: iconName, size: 14, style: { color: toneColor, marginTop: '1px' } }) : null,
                    itemIcon ? h('span', { style: S.noticeText }, String(item)) : String(item),
                  ),
                ),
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
     * Warnings — the host's warning list as one Notice (D4), or nothing.
     *
     * `limit: 8` folds the rest behind "还有 N 条" instead of silently dropping
     * them (the old block stopped at eight and said nothing), and `itemIcon`
     * gives every entry its own glyph so one long message reads as icon + text
     * and wraps at any width. The material, the radius and the type ramp are the
     * Notice's own: this is a call site, not a second implementation.
     */
    function Warnings({ t, warnings, limit = 8 }) {
      const items = (warnings ?? []).map((warning) => warning?.message ?? warning?.code).filter(Boolean)
      if (items.length === 0) return null
      return h(Notice, { t, tone: 'warning', title: t('warnings'), icon: false, itemIcon: true, items, limit })
    }

    /**
     * ListRow — the slot contract for a row that ends in controls (D7).
     *
     *   leading   chevron / icon column
     *   main      title + secondary lines
     *   meta      badges; this is the ONLY slot allowed to wrap
     *   trailing  inline buttons, then the switch, then the busy spinner
     *   detail    the pane a row expands into (optional)
     *
     * The order is fixed HERE so ten rows cannot drift into three different
     * orders again: `trailing` is handed over already ordered, and every slot is
     * rendered in the order above.
     *
     * Without `detail` the row is FLAT — the slots are direct children of the row
     * element (44px minimum, hairline, wrapping). That is deliberate: a switch
     * must stay a direct child of its row, both because the row is the tap target
     * and because "this switch belongs to this row" has to be readable from the
     * markup. Rows that expand get one extra level: head row + pane.
     */
    function ListRow({ leading, main, meta, trailing, detail, style, mainStyle, className, onClick, rowKey, last, expanded, ...rest }) {
      const slots = [
        leading ?? null,
        h('div', { key: 'main', style: { ...S.rowMain, ...mainStyle } }, ...(Array.isArray(main) ? main : [main])),
        meta === undefined || meta === null ? null : h('div', { key: 'meta', style: S.subRow }, ...(Array.isArray(meta) ? meta : [meta])),
        // `trailing` is spread, not nested: the controls stay DIRECT children of
        // the row, so "the switch of this row" is answerable from the markup.
        ...(trailing === undefined || trailing === null ? [] : Array.isArray(trailing) ? trailing : [trailing]),
      ]
      const interactive =
        onClick === undefined
          ? {}
          : { role: 'button', tabIndex: 0, 'data-interactive': 'true', onClick, onKeyDown: activate(onClick) }
      // The DOM shape is decided by "does this row expand?", NOT by whether it is
      // expanded right now: a row that starts flat and grows a wrapper when it
      // opens moves its own first line (the 首行跳位 D3 reports).
      if (expanded === undefined) {
        return h(
          'div',
          {
            ...rest,
            key: rowKey,
            className: onClick === undefined ? className : className === undefined ? 'inv-row' : `inv-row ${className}`,
            ...interactive,
            'aria-expanded': expanded,
            style: { ...S.row, ...(last === true ? S.rowLast : {}), flexWrap: 'wrap', gap: space(SPACE.md), ...style },
          },
          ...slots,
        )
      }
      return h(
        'div',
        { ...rest, key: rowKey, className, style: { ...S.row, ...(last === true ? S.rowLast : {}), flexDirection: 'column', alignItems: 'stretch', gap: space(SPACE.sm), ...style } },
        h(
          'div',
          {
            ...interactive,
            className: onClick === undefined ? undefined : 'inv-row',
            'aria-expanded': expanded,
            style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space(SPACE.md), minWidth: 0, cursor: onClick === undefined ? 'default' : 'pointer' },
          },
          ...slots,
        ),
        detail,
      )
    }

    // ---- the form kit --------------------------------------------------------
    //
    // One definition per control the configuration views need:
    //
    //   Field      a label, its control and an optional hint, as one column
    //   Input      the single-line field (`secret` is a type, not a control)
    //   TextArea   the multi-line editor (prompt text, imported envelope)
    //   Select     the single-choice field (transport mode, credential kind)
    //   Hint       the caption line that explains a control or a block
    //   ValueRow   a read-only label/value line inside a detail pane
    //   Button     primary / secondary / danger — one geometry per kind
    //
    // Before #531 t6 each of the five views built its own `<label style={{display:
    // 'flex', flexDirection:'column', gap:'4px'}}>`, its own input geometry and its
    // own button cluster: three field heights (34/32/36), two radii, a delete that
    // was a chip in one view and a link in another. The surface itself
    // (`.inv-field`) and the geometry (S.field) were already single-source; what
    // was missing was the composition, so that is all this is.

    /** A labelled control, one column: label, control, hint. */
    function Field({ label, hint, style, children, ...rest }) {
      const control = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      return h(
        'label',
        { ...rest, style: { display: 'flex', flexDirection: 'column', gap: space(SPACE.xs), minWidth: 0, ...style } },
        label === undefined || label === null ? null : h('span', { style: S.fieldLabel }, label),
        ...control,
        hint === undefined || hint === null ? null : h('span', { style: S.hint }, hint),
      )
    }

    /** The single-line field. `secret` renders the password input. */
    function Input({ secret, type, className, style, ...rest }) {
      return h('input', {
        ...rest,
        type: secret === true ? 'password' : type === undefined ? 'text' : type,
        className: className === undefined ? 'inv-field' : `inv-field ${className}`,
        style: { ...S.field, ...style },
      })
    }

    /** The multi-line editor: the field's surface, no fixed height. */
    function TextArea({ mono, minHeight = '120px', className, style, ...rest }) {
      return h('textarea', {
        ...rest,
        className: className === undefined ? 'inv-field inv-textarea' : `inv-field inv-textarea ${className}`,
        style: {
          ...S.field,
          height: 'auto',
          minHeight,
          margin: 0,
          resize: 'vertical',
          padding: `${space(SPACE.sm)} ${space(SPACE.md)}`,
          lineHeight: 1.6,
          ...(mono === true ? { fontFamily: FONT_MONO, fontSize: '12.5px' } : {}),
          ...style,
        },
      })
    }

    /** The single-choice field. Its options are the caller's markup. */
    function Select({ className, style, children, ...rest }) {
      const options = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      return h('select', { ...rest, className: className === undefined ? 'inv-field' : `inv-field ${className}`, style: { ...S.field, ...style } }, ...options)
    }

    /** The caption line under a control, or above a block it explains. */
    function Hint({ tone, style, children }) {
      const tint = tone === 'danger' ? C.danger : tone === 'success' ? C.success : tone === 'warning' ? C.warning : null
      return h('span', { style: { ...S.hint, ...(tint === null ? {} : { color: tint }), ...style } }, ...(Array.isArray(children) ? children : [children]))
    }

    /**
     * A read-only label/value line (credential detail, provider detail).
     *
     * The label column is a fixed 88px so two detail panes line up; the value
     * wraps instead of pushing the label around.
     */
    function ValueRow({ label, children }) {
      const value = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      return h(
        'div',
        { style: { display: 'flex', alignItems: 'baseline', gap: space(SPACE.md), minWidth: 0 } },
        h('span', { style: { ...S.fieldLabel, flex: '0 0 88px' } }, label),
        h('span', { style: { ...S.hint, color: C.text, flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' } }, ...value),
      )
    }

    /**
     * A button. Three kinds, three geometries — and no view builds its own:
     *
     *   primary     the one filled action on a form (save, install)
     *   secondary   everything else, in the panel's compact chip shape
     *   danger      destructive (delete a credential, rotate the vault key). The
     *               colour is `data-tone`: a control class is CSS-owned, so an
     *               inline colour would outrank the hover rule underneath it.
     *
     * `disabled` dims and blocks; it does NOT drop the handler, because several
     * call sites re-check their own state when invoked (and the tests drive those
     * handlers directly).
     */
    function Button({ kind = 'secondary', label, disabled, onClick, type = 'button', icon, title, style, ...rest }) {
      const isDisabled = disabled === true
      const isPrimary = kind === 'primary'
      const isDanger = kind === 'danger'
      const geometry = isPrimary
        ? { ...S.primary, ...(isDisabled ? { opacity: 0.5, cursor: 'default' } : {}) }
        : isDanger
          ? { ...S.linkBtn, ...(isDisabled ? S.linkBtnDisabled : {}) }
          : { ...S.chip, ...(isDisabled ? { opacity: 0.5, cursor: 'default' } : {}) }
      return h(
        'button',
        {
          ...rest,
          type,
          className: isPrimary ? 'inv-primary' : isDanger ? 'inv-btn inv-link' : 'inv-btn inv-chip',
          'data-tone': isDanger ? 'danger' : undefined,
          disabled: isDisabled,
          title: title ?? label,
          style: { ...geometry, ...style },
          onClick,
        },
        icon === undefined || icon === null ? null : h(Icon, { name: icon, size: 16 }),
        label,
      )
    }
