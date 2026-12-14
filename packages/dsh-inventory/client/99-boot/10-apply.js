    // ---- boot: the Cordis entry ----------------------------------------------
    //
    // The only place that touches ctx. Registers the dictionaries, the single
    // stylesheet, the sidebar entry, the main panel and the two Plugins-page
    // slots.
    function SidebarIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 18
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4 5.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.5Z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }),
        h('path', { d: 'M4 9.5h16', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('path', { d: 'M8 13h4M8 16h7', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-inventory: dictionaries')
      ctx.effect(installStyles, 'dsh-inventory: styles')
      const t = ctx.locale.bind(NS)

      // Sidebar entry and main panel share the same id/key, so selecting the
      // entry routes the shell to this panel (same contract as the shipped
      // prompt-inject sidebar panel).
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: 'inventory',
            order: 20,
            label: () => t('panel'),
            locale: NS,
          },
          SidebarIcon,
        ),
      )
      ctx.slots.inject('main', () =>
        ctx.slots.register(
          {
            name: 'main',
            key: 'inventory',
            locale: NS,
            inject: () => ({
              t,
              back: () => ctx.layout.selectPanel(null),
            }),
          },
          InventoryPanel,
        ),
      )

      // The Plugins page's own slots: a button at the head of a bundle's detail
      // page and a tag beside its version. Both filter on this checkout's bundle
      // list, so a foreign package renders nothing.
      ctx.slots.inject('plugins.detail.actions', () =>
        ctx.slots.register(
          { name: 'plugins.detail.actions', id: 'inventory-update', order: 10, locale: NS, inject: () => ({ t, ui: UI }) },
          PluginUpdateAction,
        ),
      )
      ctx.slots.inject('plugins.detail.badge', () =>
        ctx.slots.register(
          { name: 'plugins.detail.badge', id: 'inventory-update-badge', order: 10, locale: NS, inject: () => ({ t, ui: UI }) },
          PluginUpdateBadge,
        ),
      )
    }

    /**
     * The update affordances on the Plugins page (issue #45).
     *
     * Two slots, one source of truth: `plugins.detail.actions` draws the button,
     * `plugins.detail.badge` the tag beside the version. Both render `null` for
     * any package that is not in this checkout's bundle list, so every other
     * plugin page on the page looks exactly as it did before.
     *
     * A recomposition cannot be rolled back, so the click asks first and the
     * request itself is what decides whether an update may start — the browser
     * never decides that.
     */
