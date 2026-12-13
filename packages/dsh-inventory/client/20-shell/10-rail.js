    // ---- shell: the navigation rail ------------------------------------------
    /**
     * Left navigation rail (issue #91): the six views in two labelled groups.
     * `groups` is `[{ title, items: [{ key, label, count? }] }]` in render
     * order, `title`/`label` already translated; `active` is the current view
     * key and `onSelect(key)` routes it. Pure shell — the keys are the panel's
     * existing view ids, so no routing state lives here. Each item button
     * carries `aria-label: item.label` (name without the count) so callers and
     * tests can target rows by view name, independent of the count text.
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
          const head =
            item.groupTitle === lastGroup
              ? null
              : h('div', { key: `g-${item.groupTitle}`, className: 'inv-rail-group', style: S.railGroup }, item.groupTitle)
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
              h('span', { style: S.railItemLabel }, item.label),
              typeof item.count === 'number'
                ? h('span', { style: S.railItemCount }, String(item.count))
                : null,
            ),
          ]
        }),
      )
    }
