    // ---- shell: the navigation rail ------------------------------------------
    /**
     * Left navigation rail (issue #91, reshaped in #532): the six views in two
     * labelled groups, one hairline between them.
     *
     * `groups` is `[{ title, items: [{ key, label, count?, icon? }] }]` in render
     * order, `title`/`label` already translated; `active` is the current view
     * key and `onSelect(key)` routes it. Pure shell — the keys are the panel's
     * existing view ids, so no routing state lives here. Each item button
     * carries `aria-label: item.label` (name without the count) so callers and
     * tests can target rows by view name, independent of the count text.
     *
     * `icon` is DATA (issue 532, §2.4): the shell passes a glyph name per item
     * and this file renders it — there is no key→icon table here, so a new view
     * is one more line in the shell's data and this file does not change. With
     * no icon the row starts at its label; nothing reserves an empty column.
     */
    function NavRail({ label, groups, active, onSelect }) {
      const items = groups.flatMap((group) =>
        group.items.map((item) => ({
          ...item,
          groupTitle: group.title,
          active: item.key === active,
          onSelect: () => onSelect(item.key),
        })),
      )
      let lastGroup = null
      return h(
        'nav',
        { style: S.rail, className: 'inv-glass inv-glass-rail', 'aria-label': label },
        items.map((item) => {
          const startsGroup = item.groupTitle !== lastGroup
          const firstGroup = lastGroup === null
          // A group starts with one hairline (never above the first group) and
          // its caption. The divider is the only separator: it sits between the
          // last row of the group above and the caption of the one below.
          const head = startsGroup
            ? [
                firstGroup
                  ? null
                  : h('div', { key: `sep-${item.groupTitle}`, className: 'inv-rail-divider', style: S.railDivider }),
                h(
                  'div',
                  { key: `g-${item.groupTitle}`, className: 'inv-rail-group', style: firstGroup ? S.railGroupFirst : S.railGroup },
                  item.groupTitle,
                ),
              ]
            : null
          lastGroup = item.groupTitle
          return [
            head,
            h(
              'button',
              {
                key: `i-${item.key}`,
                type: 'button',
                style: { ...S.railItem, ...(item.active ? S.railItemActive : {}) },
                className: item.active ? 'inv-rail-item inv-rail-active' : 'inv-rail-item',
                'aria-label': item.label,
                'aria-current': item.active ? 'page' : 'false',
                onClick: item.onSelect,
              },
              item.icon ? h(Icon, { name: item.icon, size: 16 }) : null,
              h('span', { style: S.railItemLabel }, item.label),
              typeof item.count === 'number'
                ? h('span', { style: S.railItemCount }, String(item.count))
                : null,
            ),
          ]
        }),
      )
    }
