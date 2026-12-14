
    return {
      name: 'dsh-inventory',
      inject: ['slots', 'locale', 'layout'],
      apply,
      // Named so the browser-half tests can mount one live section on its own
      // without re-expanding the whole panel and remounting it.
      // `__navRail` is the rail itself (issue 532): the "no icon, no empty
      // column" contract can only be rendered directly, because every production
      // group carries an icon.
      __navRail: NavRail,
      __webSearchProviders: WebSearchProviders,
      __promptInjector: PromptInjector,
      __credentialVault: CredentialVault,
      __pluginUpdateAction: PluginUpdateAction,
      __pluginUpdateBadge: PluginUpdateBadge,
    }
  },
})
