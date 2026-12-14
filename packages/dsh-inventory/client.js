/** GENERATED FILE — built from client/ parts by scripts/build-inventory-client.mjs; edit the parts, not this file. */
/**
 * dsh-inventory — browser half.
 *
 * Adds a left-sidebar entry (id `inventory`) with a full-height main panel.
 * Reads `GET /inventory/snapshot` from the host half and renders five read-only
 * views plus a per-workspace view that assigns or removes an MCP server / skill.
 *
 * Visual language: Apple grouped lists — one large title, grouped inset cards,
 * 44px rows separated by hairlines, a segmented control, iOS switches, and a
 * translucent sticky toolbar. Base styling is inline (the offline preview
 * renders inline styles only); pseudo-states and motion live in `STYLES`, which
 * is injected once so :hover / :focus-visible / reduced-motion exist at all.
 */
    // ---- runtime: loader opener, routes, shared browser state -----------------
    //
    // First shard of the browser half. Everything below is declared inside the
    // one factory scope the host hands us, so the ordering here is load-bearing:
    // the palette (10-design/00-tokens) must exist before the style objects
    // (10-design/10-styles) are evaluated, and this file is what everything
    // else is evaluated on top of.

window.__ModuleLoader__.load({
  id: 'dsh-inventory',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'inventory'
    const ROUTE = '/inventory/snapshot'
    const WORKSPACE_ROUTE = '/inventory/workspace'
    const GLOBAL_ROUTE = '/inventory/global'
    const VAULT_ROUTE = '/inventory/vault'
    const SYNC_ROUTE = '/inventory/sync'
    const SYNC_CONFIG_ROUTE = '/inventory/sync/config'
    const SYNC_PREVIEW_ROUTE = '/inventory/sync/preview'
    const SYNC_APPLY_ROUTE = '/inventory/sync/apply'
    // The prompt-inject state route lives in the runtime because TWO views read
    // it (the prompt editor and the providers page's hint); a view may not own
    // a constant another view needs.
    const PROMPT_ROUTE = '/prompt-inject/state'

    // Skills hidden one by one from the list, by name. Shared by the overview
    // and every workspace page, and remembered across panel opens.
    const HIDDEN_SKILLS_KEY = 'dsh-inventory:hidden-skills'

    function readHiddenSkills() {
      try {
        const stored = JSON.parse(window.localStorage.getItem(HIDDEN_SKILLS_KEY) ?? '[]')
        return Array.isArray(stored) ? stored.filter((name) => typeof name === 'string') : []
      } catch {
        // No localStorage (test harness, private mode) or garbage stored: hide nothing.
        return []
      }
    }

    function writeHiddenSkills(names) {
      try {
        window.localStorage.setItem(HIDDEN_SKILLS_KEY, JSON.stringify(names))
      } catch {
        // Hiding still works for this panel even when it cannot be remembered.
      }
    }
    /** Enter/Space activation for rows that are buttons in spirit. */
    function activate(run) {
      return (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        run()
      }
    }
    // ---- design tokens: ONE definition per scale ------------------------------
    //
    // C  colour    — the DSH aliases this panel reads (one place)
    // T  type      — the font ramp (one place)
    // SPACE        — the 4px scale (4/8/12/16/24/32), also emitted as --inv-space-*
    // RADIUS       — the corner scale, also emitted as --inv-radius-*
    // MOTION/EASE  — the one motion curve + durations
    // WIDTH        — the two layout widths the panel is allowed to have
    //
    // evaluate: C and T are read by the object literals in 10-styles, so they
    // must be initialised first. That is the only hard ordering rule in client/.
    /**
     * ---- the ONE spacing scale ------------------------------------------------
     *
     * A 4px base, six steps: 4 / 8 / 12 / 16 / 24 / 32. Both outlets read this
     * object, so the JS half and the CSS half cannot drift:
     *
     *   JS   S.page / S.card / S.sectionHead … use space(SPACE.lg)
     *   CSS  --inv-space-lg: 16px; emitted from SPACE_VARS below, once
     *
     * A number that is not on this scale is a bug, not a taste: the section
     * rhythm (8 inside a group, 16 between groups) is SPACE.sm / SPACE.lg, and
     * that is what made the old `margin-block-start: 8px !important` override a
     * defect — it was a second, hidden definition of the same gap.
     */
    const SPACE = Object.freeze({ xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 })
    /** `space(SPACE.lg)` -> '16px'. Keeps the inline styles on the scale. */
    const space = (step) => `${step}px`
    /** The CSS outlet of SPACE: `--inv-space-xs: 4px; …` with a two-space indent. */
    const SPACE_VARS = Object.keys(SPACE)
      .map((key) => `--inv-space-${key}: ${SPACE[key]}px;`)
      .join('\n  ')

    /**
     * ---- the ONE corner scale ------------------------------------------------
     *
     * Compact controls 12, containers 22, full-width bars 18, pill 999 (only
     * where the shape is the meaning: the switch track and the status dot).
     * Emitted into the stylesheet from this object as --inv-radius-*.
     */
    const RADIUS = Object.freeze({ control: 12, container: 22, bar: 18, pill: 999 })

    /**
     * ---- the ONE motion definition -------------------------------------------
     *
     * One curve (EASE above), three durations. Every transition in the panel
     * picks a duration and that curve; no view invents its own timing.
     */
    const MOTION = Object.freeze({ fast: '120ms', base: '180ms', slow: '260ms' })

    /**
     * ---- the two widths the panel is allowed to have -------------------------
     *
     * `page` is the content column (the comment in the shell said 780px while
     * the code used 820px — one of the two had to go, and the code was right);
     * `toast` is the floating status bar.
     */
    const WIDTH = Object.freeze({ page: 820, toast: 720 })

    const FONT_MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Consolas, "Cascadia Mono", Menlo, monospace'
    // Spring-like finish: fast attack, long settle. Every transition in the
    // panel uses this one curve so motion reads as one material (issue 499).
    const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'

    const T = {
      large: { fontSize: '28px', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em', margin: 0, textWrap: 'balance' },
      nav: { fontSize: '17px', fontWeight: 600, letterSpacing: '-0.01em' },
      listTitle: { fontSize: '17px', fontWeight: 600, lineHeight: 1.25, letterSpacing: '-0.01em', textWrap: 'pretty' },
      rowTitle: { fontSize: '15px', fontWeight: 500, lineHeight: 1.35, letterSpacing: '-0.003em' },
      caption: { fontSize: '13px', lineHeight: 1.4 },
      captionStrong: { fontSize: '13px', fontWeight: 600 },
      badge: { fontSize: '12px', fontWeight: 500, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' },
      stat: { fontSize: '20px', fontWeight: 600, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' },
      mono: { fontFamily: FONT_MONO, fontSize: '12.5px' },
    }

    /**
     * Layout tokens only. Since issue 528 every *surface* (fill, border,
     * shadow, radius) lives in the stylesheet under `.inv-glass` /
     * `.inv-inset` — an inline surface would outrank the pseudo-elements and
     * the media queries that make the glass work at all.
     *
     * Structure the shell builds. The page is one flat colour: the glass lives
     * on the controls, and nothing decorates the background.
     *
     *   .inv-page      flat DSH surface
     *     .inv-nav       glass toolbar
     *     .inv-body
     *       .inv-rail    glass navigation rail
     *       .inv-scroll  scroll host -> content column
     *         .inv-glass.inv-card …  glass panes
     */
    // Tokens the theme actually defines. Fills that must read on both themes are
    // derived from label tokens with color-mix, so they never fall back to a
    // colour that only looks right in one theme.
    const C = {
      text: 'var(--dsw-alias-label-primary, #1f2328)',
      secondary: 'var(--dsw-alias-label-secondary, #6b7280)',
      hairline: 'var(--dsw-alias-border-l2, rgba(0,0,0,0.12))',
      // No `card` token: since #500 the card surface is a gradient built from
      // `text` over `base` (see S.card), so a flat card colour no longer exists.
      base: 'var(--dsw-alias-bg-base, #fff)',
      accent: 'var(--dsw-alias-button-info-fill, #4176e6)',
      danger: 'var(--dsw-alias-state-error-primary, #d14343)',
      success: 'var(--dsw-alias-state-success-primary, #1f9d55)',
      warning: 'var(--dsw-static-amber-500, #b7791f)',
      // A quiet fill for search fields, segmented tracks and chips. 12% of the
      // label colour composites to a light grey on light and a raised dark grey
      // on dark — one value, both themes.
      fill: 'color-mix(in srgb, var(--dsw-alias-label-secondary, #6b7280) 12%, transparent)',
      fillStrong: 'color-mix(in srgb, var(--dsw-alias-label-secondary, #6b7280) 20%, transparent)',
      // Inverted pill: label colour as the fill, page colour as the text. Reads
      // ~15:1 in light and ~13:1 in dark, and it is the only selected-state
      // treatment that stays legible when the accent token inverts.
      invertedFill: 'var(--dsw-alias-label-primary, #1f2328)',
      invertedText: 'var(--dsw-alias-bg-base, #fff)',
      // iOS systemGray for the off switch track: 3:1+ against both page colours.
      switchOff: 'color-mix(in srgb, var(--dsw-alias-label-secondary, #6b7280) 72%, transparent)',
      knob: '#fff',
    }
    // ---- the style objects and the one stylesheet -----------------------------
    //
    // S      inline geometry (surfaces live in STYLES: an inline surface would
    //        outrank the pseudo-elements and the media queries)
    // STYLES the single injected stylesheet
    // installStyles  the single injection point (the shell calls it once)
    const S = {
      root: {
        position: 'relative',
        isolation: 'isolate',
        boxSizing: 'border-box',
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        color: C.text,
        font: 'inherit',
        // The host does not guarantee antialiased text; ask for it here so glyphs
        // stay crisp without touching the global html element.
        WebkitFontSmoothing: 'antialiased',
        MozOsxFontSmoothing: 'grayscale',
        padding: space(SPACE.md),
        gap: space(SPACE.md),
        overflow: 'hidden',
      },
      body: {
        display: 'flex',
        flexDirection: 'row',
        gap: space(SPACE.md),
        flex: '1 1 auto',
        minHeight: 0,
        alignItems: 'stretch',
      },
      // The scroll host of the rail layout: the toolbar and the rail stay put
      // while only this column scrolls. Children declare flexShrink: 0 so an
      // expanded section can never be clipped away (issue #33's regression).
      scrollHost: {
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 auto',
        minWidth: 0,
        minHeight: 0,
        overflowY: 'auto',
      },
      // Glass toolbar. Height and radius only: the surface is `.inv-glass`.
      nav: {
        display: 'flex',
        alignItems: 'center',
        gap: '2px',
        height: '52px',
        padding: `0 ${space(SPACE.sm)}`,
        flexShrink: 0,
      },
      navTitle: { ...T.nav, flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 6px' },
      back: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        height: '40px',
        padding: `0 ${space(SPACE.sm)} 0 ${space(SPACE.xs)}`,
        border: 'none',
        color: C.text,
        fontSize: '15px',
        fontWeight: 500,
        cursor: 'pointer',
        flexShrink: 0,
      },
      iconBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '40px',
        height: '40px',
        border: 'none',
        color: C.text,
        cursor: 'pointer',
        flexShrink: 0,
      },
      page: {
        width: '100%',
        maxWidth: `${WIDTH.page}px`,
        margin: '0 auto',
        padding: `${space(SPACE.lg)} ${space(SPACE.xl)} ${space(SPACE.xxl)}`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        // The page column owns the block rhythm: every direct child (hero,
        // toolbar row, search, stats, the view's own stack) is one 16px step
        // apart. Before this, only the view's blocks had a gap, so hero→toolbar
        // and search→stats measured 0 (review M-01).
        gap: space(SPACE.lg),
        flexShrink: 0,
      },
      // `paddingBottom` is 0 on purpose: the hero's bottom edge and the controls'
      // top padding were both "the gap after the title", and their sum (2 + 16)
      // made the first band 12px instead of the 16px rhythm.
      hero: { display: 'flex', flexDirection: 'column', gap: space(SPACE.sm), flexShrink: 0 },
      /**
       * The hero ROW (issue 532, D5): the title block and the generated-at stamp
       * on one baseline-aligned row. The shell places the stamp; a view only
       * returns its text, so no view learns where it sits.
       */
      heroRow: { display: 'flex', alignItems: 'flex-end', gap: space(SPACE.lg), flexShrink: 0, minWidth: 0 },
      h1: { ...T.large },
      subtitle: { ...T.caption, color: C.secondary, margin: 0, maxWidth: '64ch', lineHeight: 1.5, textWrap: 'pretty' },
      /**
       * The toolbar model's row (Toolbar primitive). Two groups, because they
       * behave differently: the action chips may wrap on a narrow column, the
       * right group (the "generated at" stamp) may not — when both lived in one
       * wrapping flex row, a wrapping chip pushed the stamp to a second line in
       * an order nobody chose. `marginLeft: 'auto'` now belongs to the right
       * group only.
       */
      toolbar: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), padding: 0, flexShrink: 0, minWidth: 0 },
      toolbarEnd: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexShrink: 0, marginLeft: 'auto' },
      // Left navigation rail (issue #91): a glass pane floating beside the
      // content column. Groups are caption-styled headers, the active item is
      // the inverted pill (the only selected treatment that survives the accent
      // token inverting between themes).
      rail: {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        // B 案 (issue 532): 200px track, 8px inner padding.
        width: '200px',
        flexShrink: 0,
        padding: space(SPACE.sm),
        boxSizing: 'border-box',
        overflowY: 'auto',
      },
      /**
       * Group captions are dividers, not controls: 11px / 600 / .08em, with the
       * first group pulled up to the rail's own padding and the second one
       * separated from the list above it (issue 532, B 案).
       */
      railGroup: { fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', color: C.secondary, padding: '12px 10px 4px' },
      railGroupFirst: { fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', color: C.secondary, padding: `${space(SPACE.xs)} 10px 4px` },
      /** The one hairline between the two groups (概览 / 配置). */
      railDivider: { height: '1px', margin: `${space(SPACE.sm)} 2px 0`, background: 'var(--inv-hairline)', flexShrink: 0 },
      railItem: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        minHeight: '36px',
        // The tab's corner is `--inv-radius-tab`, which is
        // `var(--inv-radius-control)` = 12px (issue 532, B 案): a 36px row inside
        // the 22px rail takes the control arc, so the rail reads as one pane of
        // rows rather than a pane full of second panes. Geometry only here — the
        // radius itself lives in that one token in the stylesheet, not inline.
        padding: '0 10px',
        border: 'none',
        fontSize: T.caption.fontSize,
        fontWeight: 500,
        textAlign: 'left',
        cursor: 'pointer',
        flexShrink: 0,
      },
      // Weight only: `.inv-rail-active` owns the fill and the body.
      railItemActive: { fontWeight: 600 },
      railItemLabel: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left' },
      railItemCount: { ...T.caption, fontVariantNumeric: 'tabular-nums', flexShrink: 0 },
      // Size and typography only: background, colour and the on-state live in
      // .inv-chip / .inv-chip-on, because an inline background would outrank the
      // :hover rule and leave the control with no feedback at all.
      chip: {
        display: 'inline-flex',
        alignItems: 'center',
        height: '32px',
        padding: '0 12px',
        boxSizing: 'border-box',
        fontSize: '13px',
        fontWeight: 500,
        cursor: 'pointer',
        flexShrink: 0,
        minWidth: 0,
      },
      chipOn: { fontWeight: 600 },
      // The generated-at stamp: one line, never wraps, 12px, sits on the hero's
      // bottom edge (paddingBottom 2 keeps it off the subtitle's baseline).
      stamp: {
        marginLeft: 'auto',
        fontSize: '12px',
        color: C.secondary,
        paddingBottom: '2px',
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
      },
      searchWrap: {
        display: 'flex',
        alignItems: 'center',
        gap: space(SPACE.sm),
        height: '40px',
        padding: `0 ${space(SPACE.md)}`,
        boxSizing: 'border-box',
        flexShrink: 0,
      },
      search: {
        flex: '1 1 auto',
        minWidth: 0,
        height: '100%',
        border: 'none',
        background: 'transparent',
        color: C.text,
        fontSize: '15px',
        caretColor: C.accent,
        padding: 0,
      },
      // Glass card. Geometry only — the surface (tint, backdrop blur, the six
      // shadow layers, the two pseudo layers) is `.inv-glass` in the stylesheet.
      card: {
        flexShrink: 0,
      },
      stats: {
        display: 'grid',
        // Four cells, four equal columns (issue 532): auto-fit let the card
        // reflow to two columns at 820px and read as a different component.
        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
        gap: 0,
        flexShrink: 0,
      },
      statCell: { display: 'flex', flexDirection: 'column', gap: '2px', padding: '11px 16px 10px', minWidth: 0 },
      /** 1px hairline between stat cells; the first cell never takes one. */
      statCellDivider: { borderLeft: '1px solid var(--inv-hairline)' },
      statLabel: { ...T.caption, color: C.secondary },
      statValue: { ...T.stat },
      sectionHead: {
        // Third review pass: the section headers are the panel's main
        // interactive rows (they expand/fold or navigate), and they had no
        // surface at all — a strip of bare text. They are full-width glass bars
        // now: the material is in `.inv-section-head` (a stretched inset rim
        // plus a soft fill), with a 12px radius and a hover lift.
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        width: '100%',
        padding: space(SPACE.md),
        // NO marginTop here (issue 532). The block rhythm has exactly one owner:
        // the page column's own gap (S.page.gap = 16px). Every extra margin on a
        // head band was a second definition of the same gap, and two flex
        // margins never collapse — that is how sections measured 33px apart.
        // Two flex rules, both measured:
        //   minWidth 0 — the row may shrink below its children's summed
        //     min-content, so a long hint truncates instead of overflowing;
        //   flexShrink 0 — the row must NOT shrink: the section wrapper is a
        //     column flex, and without this the button collapses (it came out at
        //     47px instead of 45, with the title wrapping onto a second line and
        //     the gap under the bar reading as 2px).
        minWidth: 0,
        flexShrink: 0,
        border: 'none',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        userSelect: 'none',
      },
      sectionTitle: { ...T.captionStrong, color: C.text },
      sectionCount: { ...T.caption, color: C.secondary, fontVariantNumeric: 'tabular-nums' },
      // The single-line variants that end a row: both may truncate instead of
      // stealing width from the row's other cells.
      sectionHint: { ...T.caption, color: C.secondary, marginLeft: 'auto', paddingRight: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 },
      // Per-row icon button (hide a skill); swallows the row's own click.
      rowIconBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '26px',
        height: '26px',
        padding: 0,
        border: 'none',
        cursor: 'pointer',
        flexShrink: 0,
      },
      // 24px control that sits inside a row (provider priority arrows). No fill
      // until hover, so two stacked arrows read as one control column.
      rowCtrlBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '24px',
        height: '24px',
        padding: 0,
        cursor: 'pointer',
        flexShrink: 0,
      },
      rowCtrlBtnDisabled: { opacity: 0.3, cursor: 'default' },
      providerRank: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: '22px',
        height: '22px',
        padding: '0 6px',
        color: C.secondary,
        ...T.badge,
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
      },
      providerTrack: {
        boxSizing: 'border-box',
        width: '100%',
        height: '4px',
        marginTop: '2px',
        overflow: 'hidden',
        background: C.fill,
        flexShrink: 0,
      },
      providerFill: { height: '100%', borderRadius: '999px', transition: `width 180ms ${EASE}` },
      chev: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: C.secondary, transition: `transform 200ms ${EASE}`, flexShrink: 0 },
      row: {
        display: 'flex',
        alignItems: 'center',
        gap: space(SPACE.md),
        // Row skeleton (issue 532): 56px, not 44. The frozen design gives a row
        // two text lines plus its meta column room to breathe, and the whole
        // panel's lists agree on that height.
        minHeight: '56px',
        padding: `9px ${space(SPACE.lg)}`,
        boxSizing: 'border-box',
        borderBottom: `1px solid ${C.hairline}`,
        flexShrink: 0,
      },
      rowLast: { borderBottom: 'none' },
      // Dimming the whole row also dims its switch, which then reads as disabled
      // while it is still operable. Only the text column steps back.
      rowTextHidden: { opacity: 0.55 },
      // flexBasis: 0 is what keeps a wrapping row honest. With the default
      // `auto`, the line-breaking decision uses the column's MAX-CONTENT width, so
      // a long command string (S.rowMono breaks anywhere) would fold the badges to a
      // second line even in a window where the row would otherwise fit (#178).
      // H-07: flexBasis 0 let the title column collapse to ~2 characters on a
      // narrow panel, and a package name then broke between any two letters. A
      // 12ch floor makes the row wrap its badges instead of crushing the name.
      rowMain: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 0', minWidth: '12ch' },
      rowTitle: { ...T.rowTitle, wordBreak: 'break-word', textWrap: 'pretty' },
      rowTitleMono: { ...T.rowTitle, fontFamily: FONT_MONO, fontSize: '14px', wordBreak: 'break-word' },
      rowSub: { ...T.caption, color: C.secondary, wordBreak: 'break-word', textWrap: 'pretty' },
      rowMono: { ...T.mono, color: C.secondary, wordBreak: 'break-all' },
      /**
       * The pane a row expands into. Its inline start is the chevron column's
       * width plus the row's own gap, so the pane's first line starts under the
       * row's title instead of jumping back to the card edge when it opens.
       */
      rowDetail: { display: 'flex', flexDirection: 'column', gap: space(SPACE.sm), paddingInlineStart: space(SPACE.xl), minWidth: 0 },
      /** A group INSIDE an expanded pane (the asset refs above the tool edges). */
      rowDetailGroup: { display: 'flex', flexDirection: 'column', gap: space(SPACE.sm), minWidth: 0 },
      note: {
        ...T.caption,
        color: C.secondary,
        display: '-webkit-box',
        WebkitLineClamp: 2,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
        textWrap: 'pretty',
      },
      badge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        height: '22px',
        padding: '0 8px',
        // Surface lives in `.inv-badge` (shared body + shared radius): a status
        // pill sitting on a glass card must not be a flat grey blob, and inline
        // styles would outrank both.
        color: C.text,
        ...T.badge,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      },
      dot: { width: '7px', height: '7px', borderRadius: '999px', flexShrink: 0 },
      lockLabel: { ...T.caption, color: C.secondary, whiteSpace: 'nowrap', flexShrink: 0 },
      // iOS switch: 51×31 track, 27px knob. The knob is always white, so the dark
      // theme no longer paints it with the page colour (a "hole" in the track).
      switchTrack: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        boxSizing: 'border-box',
        width: '51px',
        height: '31px',
        padding: '2px',
        flexShrink: 0,
        marginLeft: 'auto',
        border: 'none',
        background: C.switchOff,
        boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.08)',
        cursor: 'pointer',
        transition: `background-color 220ms ${EASE}`,
      },
      switchTrackOn: { background: C.accent },
      switchDisabled: { opacity: 0.4, cursor: 'default' },
      switchKnob: {
        display: 'block',
        width: '27px',
        height: '27px',
        background: C.knob,
        // The shadow lives in `.inv-switch > span` (M-09: it was defined here AND
        // there, and the CSS needed !important to win over this inline copy).
      },
      chevronMuted: { color: C.secondary },
      subRow: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexWrap: 'wrap', minWidth: 0 },
      // The tool/edge list inside an expanded row. Every value is on the scale:
      // the pane's own gap supplies the space above it, so the list carries no
      // margin of its own (an off-scale 4px was the old version's whole point).
      edgeList: {
        margin: 0,
        padding: `${space(SPACE.sm)} ${space(SPACE.md)}`,
        listStyle: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: space(SPACE.sm),
        background: C.fill,
        width: '100%',
        boxSizing: 'border-box',
      },
      edge: { display: 'flex', gap: space(SPACE.sm), alignItems: 'center', flexWrap: 'wrap', fontSize: '12.5px' },
      evidence: { ...T.caption, color: C.secondary, wordBreak: 'break-word' },
      /**
       * One body for every "here is what happened" block — the warning list, a
       * failed load, the four action toasts and the quiet one-line notes. Tone
       * is an attribute (`data-tone`), not a separate style object: the shape,
       * the padding and the material stay identical, and only the fill is
       * retinted by the stylesheet. Before this, four near-identical objects
       * (`warn` / `errorBox` / `toast` / `notice`) each invented their own
       * numbers, so the notice block did not look like the controls around it.
       */
      toast: {
        position: 'sticky',
        bottom: space(SPACE.lg),
        alignSelf: 'center',
        zIndex: 20,
        display: 'flex',
        alignItems: 'center',
        gap: space(SPACE.md),
        width: `min(${WIDTH.toast}px, calc(100% - ${space(SPACE.xl)}))`,
        margin: `${space(SPACE.lg)} auto 0`,
        padding: `${space(SPACE.md)} 14px`,
        color: C.text,
        ...T.caption,
        flexShrink: 0,
      },
      toastBtn: {
        border: 'none',
        background: C.fillStrong,
        color: C.text,
        fontSize: '13px',
        fontWeight: 600,
        padding: '6px 12px',
        cursor: 'pointer',
        flexShrink: 0,
      },
      primary: {
        boxSizing: 'border-box',
        fontSize: '13px',
        fontWeight: 600,
        // 32px is the control height (chip, button, primary): a 37px primary
        // next to a 32px chip was a visible step in every action row (B-01).
        height: '32px',
        padding: `0 ${space(SPACE.lg)}`,
        cursor: 'pointer',
        flexShrink: 0,
      },
      // Fill + shimmer live in .inv-skeleton: an inline background would outrank
      // the keyframes that move it.
      skeleton: { height: '14px', flexShrink: 0 },
      /**
       * The Notice body (see the `toast` note above): one geometry for every
       * tone, block or inline. `margin` comes from the caller's container gap,
       * never from the block itself, so a notice can never re-introduce the
       * off-scale 14px it used to carry.
       */
      notice: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: space(SPACE.md),
        padding: `${space(SPACE.md)} 14px`,
        color: C.text,
        ...T.caption,
        flexShrink: 0,
      },
      noticeBody: { display: 'flex', flexDirection: 'column', gap: space(SPACE.xs), flex: '1 1 auto', minWidth: 0 },
      noticeTitle: { fontWeight: 600 },
      // H-06: a list whose every entry carries its own glyph needs the title to
      // start on the same x, or the block reads as two misaligned columns.
      noticeTitleIndented: { fontWeight: 600, paddingLeft: `calc(14px + ${space(SPACE.sm)})` },
      noticeList: { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: space(SPACE.xs) },
      noticeItem: { overflowWrap: 'anywhere' },
      // One notice entry: its own glyph in a fixed column, then the text. A row
      // reads as "icon + text" whether the text is one short line or wraps at a
      // narrow width, because the glyph column never moves.
      noticeRow: { display: 'flex', alignItems: 'flex-start', gap: space(SPACE.sm), minWidth: 0 },
      noticeText: { overflowWrap: 'anywhere', flex: '1 1 auto', minWidth: 0 },
      // There is no `noticeInline`: the quiet one-liner (form status, "saved",
      // "loading") is a Notice with `icon: false`, so it wears the same type and
      // the same box as the loud ones instead of a third, half-styled variant.
      empty: { ...T.caption, color: C.secondary, padding: space(SPACE.lg) },
      // Small text button for row-level actions (vault moves); no fill, so it
      // reads as a link next to the row title instead of a second control.
      linkBtn: {
        border: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        minHeight: '26px',
        fontSize: '13px',
        fontWeight: 600,
        padding: '4px 8px',
        cursor: 'pointer',
        flexShrink: 0,
        whiteSpace: 'nowrap',
      },
      linkBtnDisabled: { opacity: 0.4, cursor: 'default' },
      // Header that folds a block of rows away: a divider, not a box.
      foldHeader: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        width: '100%',
        padding: '10px 16px 6px',
        border: 'none',
        borderTop: `1px solid ${C.hairline}`,
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        userSelect: 'none',
        flexShrink: 0,
      },
      foldHeaderEmpty: { cursor: 'default', opacity: 0.6 },
      spinner: {
        width: '16px',
        height: '16px',
        borderRadius: '999px',
        border: `2px solid color-mix(in srgb, var(--dsw-alias-label-secondary, #6b7280) 26%, transparent)`,
        borderTopColor: C.accent,
        flexShrink: 0,
      },
      groupDir: { ...T.mono, color: C.secondary, wordBreak: 'break-all' },
    }

    // #501/#528: a flat, inset block that sits *inside* a glass card (the prompt
    // editor, the provider stat grid). It keeps the card geometry but is
    // deliberately NOT glass — glass on glass reads as a dirty smudge and the
    // refraction has nothing left to refract. The surface is `.inv-inset`.
    S.insetCard = { flexShrink: 0, padding: `${space(SPACE.sm)} ${space(SPACE.md)}` }

    /**
     * The field surface for every form control (sync config, credential editor,
     * prompt editor). Inline geometry, because these sit on the inset fill
     * rather than on glass; `.inv-field` adds the surface, the focus ring and
     * the placeholder colour, which inline styles cannot express.
     *
     * height / padding / font-size live HERE and not at the nine call sites:
     * each view used to re-declare `height: 34px; padding: 0 10px; font-size:
     * 14px` inline, which is how three forms ended up three different heights.
     */
    S.field = {
      boxSizing: 'border-box',
      width: '100%',
      height: '34px',
      padding: `0 ${space(SPACE.md)}`,
      color: C.text,
      font: 'inherit',
      // After `font`, which is a shorthand and would otherwise reset it.
      fontSize: '14px',
    }

    /**
     * ---- the form kit's geometry -------------------------------------------
     *
     * Every configuration view is the same column: a hint, a card of fields, a
     * card of rows, and status. These four objects are the whole of it, so five
     * views cannot invent five rhythms again (D13: sync stacked its blocks at
     * 14/10/12/8px, the vault at 10/8/6, the providers at 10 only).
     *
     *   viewStack  the view's own root: one 16px step above the first block —
     *              the same step a section takes below the toolbar — then 16px
     *              between blocks (a form card and the list under it are two
     *              groups, like two sections).
     *   cardBody   the padding of a card that is NOT a row list (a form, a
     *              detail pane): 16px all round, 12px between its parts.
     *   formStack  the fields of one form: 12px apart, never a fixed height.
     *   formRow    two or three fields side by side; they wrap on a narrow
     *              column instead of squeezing.
     *   actionRow  the buttons under a form or above a list: 8px apart.
     *   fieldLabel / hint   the two caption lines a field carries.
     */
    S.viewStack = {
      display: 'flex',
      flexDirection: 'column',
      // No marginTop: the page column's own gap already separates the block
      // above from the view's first one (M-01). One gap, one owner.
      gap: space(SPACE.lg),
      flexShrink: 0,
      minWidth: 0,
    }
    /**
     * A no-gap stack: the children of ONE group (a head band and its pane), whose
     * 8px separation is the pane's own --inv-section-gap. A plain `viewStack`
     * around the same pair would add its 16px gap ON TOP of that margin and
     * measure 24 (issue 532) — so the two levels are two tokens.
     */
    S.groupStack = { display: 'flex', flexDirection: 'column', flexShrink: 0, minWidth: 0 }
    S.cardBody = { display: 'flex', flexDirection: 'column', gap: space(SPACE.md), padding: space(SPACE.lg) }
    /**
     * The live-settings LINK GROUP (issue 532, D3).
     *
     * Three navigation rows, ONE card: before this each row was a full Section
     * bar, so the overview stacked three look-alike bars that opened other
     * pages — it read as three accordions that never opened. A group is a
     * caption plus one card of rows, exactly like a section is a bar plus one
     * card of rows; the rows are hairline-separated, the first has no top edge.
     */
    S.linkGroup = { display: 'flex', flexDirection: 'column', gap: space(SPACE.sm), flexShrink: 0, minWidth: 0 }
    S.linkGroupCap = { fontSize: '12px', fontWeight: 600, letterSpacing: '.04em', color: C.secondary, paddingLeft: space(SPACE.xs) }
    /** Geometry only: the surface is `.inv-card` + `.inv-glass`, like every card. */
    S.linkList = { flexShrink: 0, overflow: 'hidden' }
    S.linkRow = {
      display: 'flex',
      alignItems: 'center',
      gap: space(SPACE.md),
      height: '50px',
      padding: `0 ${space(SPACE.lg)}`,
      boxSizing: 'border-box',
      border: 'none',
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      textAlign: 'left',
      cursor: 'pointer',
      width: '100%',
      minWidth: 0,
    }
    /** The hairline between two link rows; the first row never takes one. */
    S.linkRowDivider = { borderTop: '1px solid var(--inv-hairline)' }
    S.linkName = { fontSize: '14px', fontWeight: 600, flexShrink: 0 }
    S.linkHint = {
      ...T.caption,
      fontSize: '12.5px',
      color: C.secondary,
      flex: '1 1 auto',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      textAlign: 'right',
    }
    S.formStack = { display: 'flex', flexDirection: 'column', gap: space(SPACE.md), minWidth: 0 }
    // Two or three fields side by side, as a grid: a row of fields reflows to one
    // column on a narrow panel without any field having to know its own width
    // (a flex-basis on a column child is a HEIGHT, which is how a form can
    // collapse to nothing).
    S.formRow = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: space(SPACE.md), minWidth: 0 }
    S.actionRow = { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexWrap: 'wrap', minWidth: 0 }
    S.fieldLabel = { ...T.caption, color: C.secondary }
    S.hint = { ...T.caption, color: C.secondary }

    /**
     * The section HEAD ROW (#531 t5, D1).
     *
     * A section carries up to two things in its header band: the bar (chevron,
     * title, count, hint) and the section's OWN tools — the chips that filter
     * exactly this list. The tools therefore live here, next to the bar, and not
     * in the page toolbar: a chip in the page toolbar belongs to every block below
     * it, which is how "显示已隐藏" ended up on the sync page.
     *
     * Geometry, all from SPACE:
     *   · the row owns NO separator (issue 532): the block rhythm belongs to the
     *     page column's gap, so the bar and its tools share one vertical origin
     *     without adding a margin the layout above already adds;
     *   · the bar shrinks (flex 1, minWidth 0) so a long hint truncates instead of
     *     pushing the section's tools off the card;
     *   · the tools never shrink and may wrap on a narrow column.
     */
    S.sectionHeadRow = { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexShrink: 0, minWidth: 0 }
    /**
     * The bar inside the row: 44px tall (one bar, one pane, one group), 18px
     * arc, and allowed to shrink so the section's own tools keep their width.
     * The height is the sample's, not a scale step: it is the control height of
     * a full-width band, the same way a chip is 32 and a row is 56.
     */
    S.sectionBar = { ...S.sectionHead, height: '44px', padding: `0 ${space(SPACE.md)}`, flex: '1 1 auto' }
    S.sectionTools = { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: space(SPACE.sm), flexShrink: 0, flexWrap: 'wrap', minWidth: 0 }
    /**
     * The folded-state warning count (issue 532, D2): a section whose list is
     * closed still says how many warnings it holds, without rendering them.
     * Amber is spent here and on the strip inside the pane — nowhere else.
     */
    S.warnChip = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      height: '24px',
      padding: '0 9px 0 8px',
      boxSizing: 'border-box',
      borderRadius: 'var(--inv-radius-control)',
      background: 'color-mix(in srgb, var(--inv-warning) 12%, transparent)',
      border: '1px solid color-mix(in srgb, var(--inv-warning) 28%, transparent)',
      color: 'var(--inv-warning)',
      fontSize: '12px',
      fontWeight: 600,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
    }
    /**
     * The warning strip that is now the FIRST ROW of a section's pane instead of
     * a block floating between the bar and the list (issue 532, D2). It shares
     * the pane's top corners (the card clips it) and draws the one amber rail.
     */
    S.noticeStrip = {
      display: 'flex',
      alignItems: 'flex-start',
      gap: '10px',
      padding: '11px 16px 10px 14px',
      background: 'color-mix(in srgb, var(--inv-warning) 7%, transparent)',
      boxShadow: 'inset 2px 0 0 var(--inv-warning)',
      borderBottom: '1px solid color-mix(in srgb, var(--inv-warning) 22%, transparent)',
      borderRadius: 0,
      alignSelf: 'stretch',
      flexShrink: 0,
      minWidth: 0,
    }
    S.noticeStripTitle = { fontSize: '12px', fontWeight: 600, letterSpacing: '.02em', color: 'var(--inv-warning)' }
    S.noticeStripList = { margin: '5px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '3px' }
    S.noticeStripItem = { fontSize: '12.5px', lineHeight: 1.35, color: C.text, overflowWrap: 'anywhere' }
    S.noticeStripMore = { marginTop: '5px', fontSize: '12px', color: 'var(--inv-warning)', alignSelf: 'flex-start' }

    /**
     * The one stylesheet. Inline styles cannot express :hover, :focus-visible,
     * pseudo-elements or a media query, so the entire liquid-glass surface —
     * tint, backdrop blur, the six shadow layers, the inner ring, the 45° sheen
     * and every accessibility fallback — lives here.
     *
     * Recipe after `kurumi1ksllq/desktop-stack` docs/GLASS.md + styles/liquid-glass.css
     * (GPL-2.0, itself rewritten from gitee.com/greyd097/yzrt). This is a
     * reimplementation for this panel's own class namespace and token set, not a
     * copy of that file; the four principles it documents are reproduced:
     *
     *   1. `filter: contrast()` sits on the PARENT (.inv-stage), never on the
     *      glass — on the glass it amplifies the highlight and goes dirty.
     *   2. Five inset shadow layers (two diagonal pairs, hard + soft) plus one
     *      inner shadow and the drop shadow = the thickness of the pane.
     *   3. `::before` inner ring blurred by 8px = the concave lens dark edge.
     *   4. `::after` 45° sheen blurred by 3px = the light band across the glass.
     *
     * Deviations, each deliberate:
     *   · contrast 1.55 instead of 3. At 3 the remap `c' = clamp(1.49c − 0.28)`
     *     would clip every label to pure black/white and squeeze the accent
     *     colours out of the panel. 1.55 keeps the edge amplification and keeps
     *     the host's own text tokens legible.
     *   · the glass box is `auto`-sized: the upstream presets are fixed boxes
     *     and silently clip their content (GLASS.md §5 pitfall 6). `::before`
     *     therefore uses `inset` instead of `calc(var(--glass-w) - 16px)`.
 *   · the ramp is DSH's dark one, pinned on the panel root: the host aliases
 *     are re-declared there so inline styles land on the same black ramp, and
 *     only the accent/state colours still come from the host.
     */
    const STYLES = `/* dsh-inventory — liquid glass controls on a plain DSH surface
   (issue 528; flattened again after review: the page carries NO decoration —
   no grid, no gradient, no aurora — and the glass lives on the controls). */
.inv-page, [data-inv-slot] {
  /* ---- DSH dark ramp, pinned ---------------------------------------------
     The panel is a dark surface on purpose: DSH's desktop chrome is dark, and a
     glass pane only reads against a dark field (a light page washes the rim
     highlights out).

     The host aliases are re-declared HERE, on the panel root, so every inline
     style that reads --dsw-alias-* (C.text / C.secondary / C.hairline / C.fill
     …) lands on this same dark ramp even if the host ever renders a light
     theme. Only the accent and state colours still come from the host, so the
     panel keeps DSH's brand blue, red and green. */
  --dsw-alias-label-primary: #f2f4f7;
  --dsw-alias-label-secondary: #9aa3ad;
  --dsw-alias-bg-base: #0b0c10;
  --dsw-alias-bg-layer-2: #14161c;
  --dsw-alias-border-l2: rgba(255, 255, 255, 0.14);

  --inv-glass-r: var(--inv-radius-container);
  --inv-glass-r-sm: var(--inv-radius-control);
  --inv-glass-taper: 26%;

  /* Flat page. No grid, no gradient, no blobs: the panel sits on the host's
     own dark surface, and everything decorative lives in the glass itself. */
  --inv-page-bg: #0b0c10;

  /* The pane is translucent white over that flat field: on a black page 6% is
     already a visible lift, and the rims + inner shadow do the rest. */
  --inv-glass-tint: rgba(255, 255, 255, 0.06);
  --inv-glass-rim: rgba(255, 255, 255, 0.55);
  --inv-glass-rim-soft: rgba(255, 255, 255, 0.22);
  --inv-glass-inner: rgba(0, 0, 0, 0.72);
  --inv-glass-outer: rgba(0, 0, 0, 0.55);
  --inv-glass-edge: rgba(255, 255, 255, 0.12);
  --inv-glass-rim-inner: rgba(0, 0, 0, 0.55);
  /* A short, faint diagonal: the pane has to read as glass, not as a gradient. */
  --inv-glass-sheen: rgba(255, 255, 255, 0.12);
  /* Small controls (chips, fields, icon buttons): the ON track and the knob get
     their own rims so a switch reads as glass too, not a flat iOS replica. */
  --inv-knob-rim: rgba(255, 255, 255, 0.55);
  --inv-knob-shadow: rgba(0, 0, 0, 0.45);

  /* ---- ONE body for every control (see the note in the buttons block) ----
     Every control — chip, icon button, rail tab, search field, section header,
     toast — shares this fill and this shadow. So does the pane, at six layers;
     controls carry the same four-layer dipole at a smaller relief. */
  --inv-body-bg: rgba(255, 255, 255, 0.07);
  --inv-body-shadow:
    inset 1.5px -1.5px 1px -1px var(--inv-glass-rim),
    inset -1.5px 1.5px 1px -1px var(--inv-glass-rim-soft),
    inset 0 0 2px var(--inv-glass-inner),
    0 3px 10px -4px var(--inv-glass-outer);
  /* The same body, lifted and pressed: a hover or an active state changes the
     fill and the light — never the recipe. */
  --inv-body-bg-hover: rgba(255, 255, 255, 0.11);
  /* The rail's selected tab (issue 532, B 案): 10% of the label colour, one
     definition, plus a 2px accent rail. It is NOT --inv-body-bg-hover (11%):
     the selected navigation row is a state of its own, not a lifted hover. */
  --inv-rail-active-bg: rgba(255, 255, 255, 0.10);
  --inv-body-shadow-hover:
    inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.7),
    inset -1.5px 1.5px 1px -1px var(--inv-glass-rim),
    inset 0 0 2px var(--inv-glass-inner),
    0 5px 14px -4px var(--inv-glass-outer);
  --inv-body-bg-active: rgba(255, 255, 255, 0.15);
  --inv-body-shadow-active:
    inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.55),
    inset -1.5px 1.5px 1px -1px var(--inv-glass-rim),
    inset 0 0 3px var(--inv-glass-inner),
    0 1px 4px -2px var(--inv-glass-outer);

  /* ---- ONE vertical rhythm -----------------------------------------------
     Generated from SPACE (10-design/00-tokens.js): the JS half and this half are
     the same object, so a view cannot introduce a number the stylesheet does not
     know about. 4 / 8 / 12 / 16 / 24 / 32, nothing else. */
  ${SPACE_VARS}
  /* The block rhythm the content column still names explicitly: one group step
     between blocks. It IS --inv-space-lg; the alias exists so the intent is
     readable in the rules below. */
  --inv-rhythm: var(--inv-space-lg);
  /* The bar → pane gap (issue 532): deliberately NOT --inv-rhythm. A section is
     ONE group — the band and its list are 8px apart, while two groups are 16px
     apart. Giving the 8 the block token is exactly how the two gaps became the
     same number and the bar floated away from its own list. */
  --inv-section-gap: ${space(SPACE.sm)};

  /* ---- TWO radii, and that is the whole scale ----------------------------
     Fifth review pass: the controls carried seven different radii (9 / 10 / 12 /
     14 / 16 / 18 / 20 / 22 / 999), so nothing lined up. There are two now:
       · compact controls — chips, buttons, icon buttons, rail tabs, fields,
         search, section headers, fold headers, toasts, badges: 12px
       · large containers — cards, the toolbar, the rail, the scroll host: 22px
     999px stays ONLY where the shape is the meaning: the switch track and knob
     (a square switch is not a switch) and the 7px status dot. Nothing else. */
  --inv-radius-control: ${RADIUS.control}px;
  --inv-radius-container: ${RADIUS.container}px;
  /* Full-width bars (section headers). NOT a third value by taste: measured on
     the real render, a 12px arc on this 45px-tall bar reads as a hairline next to
     a 22px card, so it shares the card's arc instead of inventing one. */
  --inv-radius-bar: ${RADIUS.bar}px;
  /* Rail tabs (issue 532, B 案): the CONTROL radius, not the rail's container
     arc. Measured on the frozen sample, a 36px tab inside a 22px rail reads as a
     row of the pane as long as its own arc is the small one — 12px. */
  --inv-radius-tab: var(--inv-radius-control);
  /* A card that sits directly under a 12px control (a section header) takes the
     control radius: two different arcs stacked 4px apart read as a bug, not as
     hierarchy. */
  --inv-radius-panel: var(--inv-radius-bar);

  --inv-text: #f2f4f7;
  --inv-text-muted: #9aa3ad;
  --inv-focus: var(--dsw-alias-button-info-fill, #4176e6);
  /* White on the raw accent is 4.23:1 — under AA for 13px text. The filled
     controls (primary button, selected chip) deepen the same hue until white
     clears 4.5:1; the focus ring keeps the undiluted accent. */
  --inv-accent-deep: color-mix(in srgb, var(--inv-focus) 82%, #000);
  --inv-fill: rgba(255, 255, 255, 0.07);
  --inv-fill-strong: rgba(255, 255, 255, 0.13);
  --inv-hairline: rgba(255, 255, 255, 0.10);
  --inv-inverted: #f2f4f7;
  --inv-inverted-text: #0b0c10;
  --inv-switch-off: rgba(255, 255, 255, 0.26);
  --inv-knob: #ffffff;
  --inv-danger: var(--dsw-alias-state-error-primary, #ff6b6b);
  --inv-warning: var(--dsw-static-amber-500, #e0a52a);
  --inv-success: var(--dsw-alias-state-success-primary, #34c759);

  /* High-contrast mode on a dark field: the edges go light, never black. */
  --inv-contrast-border: rgba(255, 255, 255, 0.55);
  --inv-contrast-rim: rgba(255, 255, 255, 0.9);
  --inv-contrast-outer: rgba(0, 0, 0, 0.6);
}

/* The page: one flat colour, nothing else. */
.inv-page {
  background: var(--inv-page-bg);
  color: var(--inv-text);
}

/* ---- the pane ----------------------------------------------------------- */
.inv-glass {
  position: relative;
  /* No z-index: it would sit on top of the host's own menus and toasts
     (GLASS.md §5 pitfall 7). isolation keeps the decorative layers inside. */
  isolation: isolate;
  box-sizing: border-box;
  border-radius: var(--inv-glass-r);
  border: 1px solid var(--inv-glass-edge);
  background: var(--inv-glass-tint);
  /* Deliberately NO backdrop-filter and NO parent contrast(): the page is a
     flat colour, so a blur would fold nothing while costing a compositing
     layer, and contrast() would clip the ramp for no visual gain. The material
     comes from the tint, the six shadow layers and the two pseudo layers. */
  overflow: hidden;
  /* Six layers: two diagonal hard rims, two diagonal soft rims, one inner
     shadow (the concave dark edge) and the drop shadow. Negative spread keeps
     the rims on the border, not in the middle of the pane. */
  box-shadow:
    inset 2px -2px 1px -1px var(--inv-glass-rim),
    inset -2px 2px 1px -1px var(--inv-glass-rim),
    inset 6px -6px 1px -6px var(--inv-glass-rim-soft),
    inset -6px 6px 1px -6px var(--inv-glass-rim-soft),
    inset 0 0 2px var(--inv-glass-inner),
    0 6px 16px -8px var(--inv-glass-outer),
    0 22px 48px -24px var(--inv-glass-outer);
  transition-property: box-shadow, transform;
  transition-duration: 200ms;
  transition-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
}

/* Inner ring, blurred: without the blur it is a dirty outline instead of the
   fading shadow of a concave lens. "inset" (not calc()) because the pane is
   auto-sized (GLASS.md §5 pitfall 6). */
.inv-glass::before {
  content: '';
  position: absolute;
  inset: 7px;
  z-index: 0;
  border-radius: inherit;
  border: 1px solid var(--inv-glass-rim-inner);
  filter: blur(8px);
  pointer-events: none;
}

/* 45° sheen: white at both ends, transparent in the middle, blurred 3px. The
   taper token is what makes a short pill and a tall card read differently. */
.inv-glass::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  filter: blur(3px);
  background: linear-gradient(
    45deg,
    var(--inv-glass-sheen) 0%,
    transparent var(--inv-glass-taper),
    transparent calc(100% - var(--inv-glass-taper)),
    var(--inv-glass-sheen) 100%
  );
  pointer-events: none;
}

/* Content rides above both decorative layers. */
.inv-glass > * {
  position: relative;
  z-index: 2;
}

.inv-glass-nav { --inv-glass-r: var(--inv-radius-container); --inv-glass-taper: 16%; }
.inv-glass-rail { --inv-glass-r: var(--inv-radius-container); --inv-glass-taper: 22%; }
.inv-glass-nav::before, .inv-glass-rail::before { inset: 6px; }

/* A glass CARD's sheen is toned down: at pane width the same 45° band turns
   into a big diagonal wash, and a pale wedge across a 700px card reads as a
   gradient smudge rather than light on glass. Cards keep the taper long and the
   band faint; the small chips and pills keep the brighter one. */
.inv-card.inv-glass { --inv-glass-sheen: rgba(255, 255, 255, 0.07); --inv-glass-taper: 34%; }

/* A section's body pane is not a standalone card: it hangs off a 12px header,
   so it uses the same arc as the header (--inv-radius-panel). Applying it to
   the custom property (not border-radius) keeps .inv-glass's own rule and
   its ::before / ::after in agreement — both inherit that property. */
.inv-panel.inv-glass { --inv-glass-r: var(--inv-radius-panel); }

/* Nested flat block: same geometry, no glass traits at all. */
.inv-inset {
  border-radius: var(--inv-glass-r-sm);
  border: 1px solid var(--inv-hairline);
  background: rgba(255, 255, 255, 0.10);
}

/* Toolbar ---------------------------------------------------------------- */
.inv-nav {
  color: var(--inv-text);
  transition: box-shadow 200ms cubic-bezier(0.16, 1, 0.3, 1);
}
.inv-nav-title { color: var(--inv-text); }

/* Rows ------------------------------------------------------------------
   Tap targets are >=44px tall via S.row. Hover is guarded by (hover: hover)
   so a touch screen never leaves a row stuck in its hover colour. */
.inv-row { -webkit-tap-highlight-color: transparent; }
.inv-row[data-interactive="true"] { transition: background-color 120ms ease; }
@media (hover: hover) {
  .inv-row[data-interactive="true"]:hover { background: rgba(255, 255, 255, 0.05); }
}
.inv-row[data-interactive="true"]:active { background: rgba(255, 255, 255, 0.09); }
/* Rows live inside a card with overflow: hidden, so their ring is drawn
   inside the row instead of 5px outside it, where the card would clip it
   (WCAG 2.2 SC 2.4.11 Focus Not Obscured). */
.inv-row[data-interactive="true"]:focus-visible { outline: 2px solid var(--inv-focus); outline-offset: -3px; }

/* Buttons ---------------------------------------------------------------
   Inline styles cannot express :hover / :active, so every control carries a
   class hook and the states live here. The press scale is deliberately small:
   it must read as touch feedback, not as movement.

   ======================================================================
   ONE BODY FOR EVERY CONTROL (third review pass)
   ----------------------------------------------------------------------
   The note that started this pass: the section header had become a "glass
   bar", but not liquid glass — it did not look like the panes and chips
   around it. Root cause: the material was hand-copied per control (two
   shadows here, four there, none elsewhere), so every control ended up with
   a slightly different body.

   There is now ONE body recipe (applied by the shared selector
   list below) and every control — 32px chip, icon button, rail tab, search
   field, full-width section header, toast — wears it with its own radius.
   Sizes differ; the material does not. A hover raises the same body; it does
   not switch to a different one.

   .inv-glass (the pane) is the one deliberate exception: at 700px wide the
   same rim would read as a frame instead of a catchlight, so the pane keeps
   six layers at a larger relief.

   Still no backdrop-filter: on a flat field it would blur nothing and only
   cost a compositing layer. */
.inv-btn, .inv-seg-btn, .inv-chip, .inv-primary, .inv-link, .inv-ctrl,
.inv-switch, .inv-rail-item, .inv-row, .inv-search, .inv-textarea { outline: none; }
.inv-badge {
  background: var(--inv-body-bg);
  box-shadow: var(--inv-body-shadow);
}
/* The priority number is a badge, not a pill: same body, same radius as every
   other control (it used to be a 999px capsule next to 12px buttons). */
.inv-rank { text-align: center; }
.inv-btn, .inv-seg-btn, .inv-chip, .inv-ctrl, .inv-search-wrap,
.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice {
  background: var(--inv-body-bg);
  box-shadow: var(--inv-body-shadow);
}
/* One radius for the whole family (see --inv-radius-control). A chip, a button,
   an icon button, a rail tab and a section header are now the same corner. */
.inv-btn, .inv-seg-btn, .inv-chip, .inv-primary, .inv-ctrl, .inv-search-wrap,
.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice,
.inv-field, .inv-badge {
  border-radius: var(--inv-radius-control);
}
/* A rail tab is a compact control too, but 36px tall inside a 22px rail: it takes
   the tab token (see --inv-radius-tab) so the arc stays proportional. */
/* The rail's resting ink lives HERE, not inline: the selected tab sets its own
   colour and an inline colour on every item outranked that rule, so the active
   tab was dimmer than the idle ones (H-04). */
.inv-rail-item { border-radius: var(--inv-radius-tab); color: var(--inv-text-muted); }
.inv-chip {
  /* Trim + colour only: the body is the shared recipe above. */
  border: 1px solid var(--inv-glass-edge);
  color: var(--dsw-alias-label-primary, #1f2328);
}
/* Destructive controls (delete a credential, rotate the vault key) ----------
   The tone rides in the data-tone attribute, never in an inline colour: a
   control class is CSS-owned, so an inline colour would outrank the hover rule
   underneath it and the button would stop reacting at all. One rule, both
   button shapes. */
.inv-link[data-tone='danger'], .inv-chip[data-tone='danger'] { color: var(--inv-danger); }
.inv-chip-on {
  background: var(--inv-accent-deep);
  border-color: var(--inv-accent-deep);
  color: #ffffff;
  font-weight: 600;
  box-shadow:
    inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.5),
    inset -1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.28),
    inset 0 0 2px rgba(0, 0, 0, 0.35),
    0 2px 8px -1px color-mix(in srgb, var(--inv-focus) 60%, transparent);
}
.inv-primary {
  background: var(--inv-accent-deep);
  color: #ffffff;
  /* The chip's 1px rim, kept transparent: a filled button and a chip are the
     same box, so they line up when they sit in one row. It lives here rather
     than inline because every control's box is the stylesheet's business. */
  border: 1px solid transparent;
  box-shadow:
    inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.5),
    inset -1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.28),
    inset 0 0 2px rgba(0, 0, 0, 0.35),
    0 2px 8px -1px color-mix(in srgb, var(--inv-focus) 60%, transparent);
}
.inv-link { background: transparent; color: var(--inv-focus); }
/* Icon buttons (back, refresh, row arrows, hide): trim + colour only; the body
   is the shared recipe, the same one a chip or a section header wears. */
.inv-ctrl {
  color: var(--inv-text-muted);
  border: 1px solid var(--inv-glass-edge);
}
.inv-hide { color: var(--inv-text-muted); opacity: 0.7; }
/* Bigger hit areas than the visible boxes (WCAG 2.5.8 wants 24px minimum and
   a thumb wants more); the ink does not move. */
.inv-switch, .inv-hide { position: relative; }
.inv-switch::after { content: ''; position: absolute; inset: -6px; }
.inv-hide::after { content: ''; position: absolute; inset: -7px; }
.inv-chip, .inv-primary, .inv-link, .inv-ctrl, .inv-hide {
  transition-property: background-color, border-color, color, opacity, filter, transform;
  transition-duration: 140ms;
  transition-timing-function: ease-out;
}
/* The switch is the one pill-shaped control: the round track IS the affordance,
   so it keeps 999px while everything else is 12px. It lives here, not inline,
   because an inline radius would outrank any later re-skin. */
.inv-switch, .inv-switch > span { border-radius: 999px; }
@media (hover: hover) {
  .inv-btn:not(.inv-chip):not(.inv-primary):not(.inv-link):not(.inv-ctrl):hover {
    /* A hover raises the SAME body: brighter fill, sharper catchlight, never a
       different recipe. */
    background: var(--inv-body-bg-hover);
    box-shadow: var(--inv-body-shadow-hover);
  }
  .inv-chip:not(.inv-chip-on):hover {
    background: var(--inv-body-bg-hover);
    border-color: rgba(255, 255, 255, 0.18);
    box-shadow: var(--inv-body-shadow-hover);
  }
  .inv-chip-on:hover { filter: brightness(0.96); }
  .inv-primary:hover { filter: brightness(1.06); }
  .inv-link:hover { background: rgba(255, 255, 255, 0.07); }
  .inv-ctrl:hover {
    background: var(--inv-body-bg-hover);
    border-color: rgba(255, 255, 255, 0.20);
    box-shadow: var(--inv-body-shadow-hover);
  }
  .inv-hide:hover { color: var(--inv-text); opacity: 1; }
}
.inv-btn:not(.inv-chip):not(.inv-primary):not(.inv-link):not(.inv-ctrl):active {
  background: var(--inv-body-bg-active);
  box-shadow: var(--inv-body-shadow-active);
}
.inv-chip:active:enabled, .inv-primary:active:enabled,
.inv-link:active:enabled, .inv-ctrl:active:enabled { transform: scale(0.96); }
.inv-primary:disabled {
  /* A disabled primary used to stay brand blue at 50% opacity: it read as
     "still pressable" and it was the only blue block on the page. Neutral
     fill, muted ink, flat. */
  background: var(--inv-fill-strong);
  color: var(--inv-text-muted);
  box-shadow: var(--inv-body-shadow);
  cursor: default;
  filter: none;
}
.inv-btn:disabled, .inv-chip:disabled, .inv-primary:disabled,
.inv-link:disabled, .inv-ctrl:disabled,
.inv-switch:disabled { transform: none; cursor: default; opacity: 0.5; }
/* The knob travel lives in a custom property so the press scale can stack on
   top of it instead of fighting the inline transform. */
.inv-switch {
  /* The OFF track is glass; the ON state keeps the brand accent but gains the
     same lit rim, and the knob gets a rim + soft shadow of its own. */
  box-shadow:
    inset 0 1px 0 -0.5px var(--inv-glass-rim-soft),
    inset 0 0 2px var(--inv-glass-inner),
    0 1px 3px -1px var(--inv-glass-outer);
}
.inv-switch[aria-checked="true"] {
  box-shadow:
    inset 0 1px 0 -0.5px rgba(255, 255, 255, 0.45),
    inset 0 0 2px rgba(0, 0, 0, 0.35),
    0 2px 6px -1px color-mix(in srgb, var(--inv-focus) 55%, transparent);
}
.inv-switch > span {
  /* No !important: the knob's shadow has one owner (the old inline copy in
     S.switchKnob is gone — M-09). */
  box-shadow:
    inset 0 1px 0 var(--inv-knob-rim),
    0 1px 2px var(--inv-knob-shadow),
    0 3px 8px -2px var(--inv-knob-shadow);
}
.inv-switch > span { transform: translateX(var(--inv-x, 0px)); transition: transform 260ms cubic-bezier(0.16, 1, 0.3, 1); }
.inv-switch:active:enabled > span { transform: translateX(var(--inv-x, 0px)) scale(0.94); }

/* Focus rings -----------------------------------------------------------
   The ring follows each control's own shape (999px pill, 10px rail item, 12px
   button) because it decorates the element instead of redrawing the box
   (WCAG 2.2 SC 2.4.13 Focus Appearance). */
.inv-btn:focus-visible, .inv-seg-btn:focus-visible, .inv-chip:focus-visible,
.inv-primary:focus-visible, .inv-link:focus-visible, .inv-ctrl:focus-visible,
.inv-rail-item:focus-visible, .inv-section-head:focus-visible, .inv-fold-header:focus-visible,
.inv-switch:focus-visible,
.inv-search:focus-visible, .inv-textarea:focus-visible {
  outline: 2px solid var(--inv-focus);
  outline-offset: 2px;
}
.inv-search:focus-visible { outline-offset: 0; }

/* Search ---------------------------------------------------------------- */
.inv-search-wrap {
  /* Trim only: the body is the shared recipe, the same one a chip wears. */
  border: 1px solid var(--inv-glass-edge);
  transition: background-color 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
}
.inv-search-wrap:focus-within {
  background: var(--inv-body-bg-hover);
  border-color: color-mix(in srgb, var(--inv-focus) 45%, transparent);
  box-shadow:
    var(--inv-body-shadow-hover),
    inset 0 0 0 1px color-mix(in srgb, var(--inv-focus) 30%, transparent);
}
.inv-search::placeholder { color: color-mix(in srgb, var(--inv-text-muted) 78%, transparent); }

/* Form fields (sync config, credential editor, prompt editor) ------------- */
/* The fields on an inset block are glass too: the first pass left them as plain
   bordered boxes, which was the one surface that did not match. */
.inv-field {
  background: var(--inv-body-bg);
  border: 1px solid var(--inv-glass-edge);
  box-shadow: var(--inv-body-shadow);
  caret-color: var(--inv-focus);
  transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}
.inv-field:hover { background: var(--inv-body-bg-hover); box-shadow: var(--inv-body-shadow-hover); }
.inv-field:focus { background: var(--inv-body-bg-active); box-shadow: var(--inv-body-shadow-active); }
.inv-field:focus-visible { outline: 2px solid var(--inv-focus); outline-offset: 1px; }
.inv-field::placeholder { color: color-mix(in srgb, var(--inv-text-muted) 78%, transparent); }

/* Multiline editor (prompt) --------------------------------------------- */
.inv-textarea { caret-color: var(--inv-focus); transition: border-color 160ms ease, box-shadow 160ms ease; }
.inv-textarea::placeholder { color: color-mix(in srgb, var(--inv-text-muted) 78%, transparent); }
.inv-textarea:disabled { opacity: 0.6; }

/* Left rail ------------------------------------------------------------- */
.inv-rail-item {
  transition: background-color 200ms cubic-bezier(0.16, 1, 0.3, 1),
              color 200ms cubic-bezier(0.16, 1, 0.3, 1),
              box-shadow 200ms cubic-bezier(0.16, 1, 0.3, 1);
}
/* Every rail item wears the shared body (see the buttons block): the rail is the
   panel's navigation and reads as a stack of the same panes as everything else.
   The selected tab is that body, lifted — brighter fill, sharper catchlight —
   rather than a different material. */
.inv-rail-active {
  /* The selected navigation row (issue 532, B 案): its own 10% fill plus a 2px
     accent rail on the leading edge. The rail is the direction indicator — a
     filled block alone made "selected" and "hovered" look identical. */
  background: var(--inv-rail-active-bg);
  color: var(--inv-text);
  box-shadow:
    inset 2px 0 0 var(--inv-focus),
    var(--inv-body-shadow-hover),
    inset 0 0 2px var(--inv-glass-inner),
    0 2px 8px -3px var(--inv-glass-outer);
}
@media (hover: hover) {
.inv-rail-item:not(.inv-rail-active):hover {
    background: var(--inv-body-bg-hover);
    box-shadow: var(--inv-body-shadow-hover);
  }
}

/* Rail group captions (概览 / 配置): they are section dividers, not controls, so
   they carry NO surface — the glass belongs to the tabs under them. This rule
   exists so the audit can assert that: every other text leaf in the panel is
   either inside a glass control or explicitly exempted by page chrome. */
.inv-rail-group { background: transparent; }

/* Section entrance + fold chevron --------------------------------------- */
.inv-section-body { animation: inv-section-in ${MOTION.slow} ${EASE}; }
/* Opacity ONLY on purpose (D3, #531 t5): the entrance used to slide the pane
   down from translateY(-4px), so the first row of a freshly opened section
   moved under the cursor while the header stood still — the "首行跳位" the
   rhythm pass was asked to fix. A section now fades in place. */
@keyframes inv-section-in { from { opacity: 0; } to { opacity: 1; } }
.inv-chev { display: inline-flex; }
/* A fold header is a row inside a card, so it wears the shared body at the
   card's own radius instead of a rounded-10px button shape. */
.inv-fold-header { border-radius: var(--inv-radius-control); }
@media (hover: hover) {
  .inv-fold-header:hover { background: var(--inv-body-bg-hover); box-shadow: var(--inv-body-shadow-hover); }
}

/* A section is ONE group: a head band and its pane. The wrapper adds NO spacing
   of its own, and the head row carries none either (issue 532): two groups are
   16px apart because the page column's gap says so, and the pane sits 8px under
   its own band because --inv-section-gap says so. One gap, one owner — the two
   numbers are allowed to differ now that each has exactly one definition.

   History: the wrapper used to add --inv-rhythm *and* the bar carried an inline
   marginTop of 16px. The two do not collapse (a flex container's child margins
   never do), so sections were 32px apart while the bar-to-pane gap was forced
   to 8px by an !important override — two definitions of the same gap, and the
   visible symptom was a bar floating away from its own panel. */
.inv-section {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
/* The pane sits ONE control-gap under its band (8px), not one block-gap: the bar
   and its list are one group (issue 532, D3). */
.inv-section-body { margin-block-start: var(--inv-section-gap); }

/* Section header ---------------------------------------------------------
   The complaint this pass started from: on the page it read as a "glass bar"
   but not as liquid glass, because it carried a hand-made third recipe. It now
   wears the SAME body as every chip and button — one diagonal catchlight, one
   inner edge, one drop. It fills its head row unless the section declares its
   own tools (a chip on the right), in which case the bar shrinks instead of
   pushing that chip off the card. */
.inv-section-head {
  transition: background-color 160ms ease, box-shadow 160ms ease;
  /* 18px: the intermediate step between the 12px chips and the 22px cards. A
     12px arc on a 45px-tall full-width bar reads as a hairline (measured), and
     22px made the bar indistinguishable from a card. 18px keeps the three
     levels distinct while all of them stay rounded. */
  border-radius: var(--inv-radius-bar);
}
@media (hover: hover) {
  .inv-section-head:hover {
    background: var(--inv-body-bg-hover);
    box-shadow: var(--inv-body-shadow-hover);
  }
}
.inv-section-head:active { background: var(--inv-body-bg-active); box-shadow: var(--inv-body-shadow-active); }

/* Toast / notice: solid enough to read over the aurora, so no glass here. */
.inv-toast {
  /* Same body as every other pane (the shadow is shared, only the drop grows
     because it floats). The FILL is neutral here and comes from the tone rule
     below: it used to be the danger tint unconditionally, so an info or success
     toast was painted red (L-07). */
  background: rgba(20, 22, 28, 0.9);
  border: 1px solid color-mix(in srgb, var(--inv-text-muted) 24%, transparent);
  box-shadow:
    var(--inv-body-shadow),
    0 18px 40px -12px var(--inv-glass-outer);
}
.inv-notice {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--inv-hairline);
  box-shadow: var(--inv-body-shadow);
}
/* Notice tones (D4): the SHAPE and the material above are shared; only the fill
   and the rim are retinted, so a warning, a failure and a confirmation read as
   the same object in different states instead of three hand-made blocks. */
.inv-notice[data-tone='warning'], .inv-toast[data-tone='warning'] {
  background: color-mix(in srgb, var(--inv-warning) 16%, rgba(20, 22, 28, 0.86));
  border-color: color-mix(in srgb, var(--inv-warning) 34%, transparent);
}
.inv-notice[data-tone='success'] {
  background: color-mix(in srgb, var(--inv-success) 14%, rgba(20, 22, 28, 0.86));
  border-color: color-mix(in srgb, var(--inv-success) 30%, transparent);
}
.inv-notice[data-tone='danger'], .inv-toast[data-tone='danger'] {
  background: color-mix(in srgb, var(--inv-danger) 22%, rgba(20, 22, 28, 0.86));
  border-color: color-mix(in srgb, var(--inv-danger) 26%, transparent);
}
/* The one visibility utility (D6): a persistent host toggles with a class, so
   "hidden" is inspectable and themeable instead of an inline display swap. */
.inv-hidden { display: none; }

/* Skeleton -------------------------------------------------------------- */
.inv-skeleton {
  background-color: rgba(255, 255, 255, 0.07);
  background-image: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--inv-text-muted) 9%, transparent) 45%, transparent 90%);
  background-repeat: no-repeat;
  background-size: 200% 100%;
  animation: inv-shimmer 1400ms ease-in-out infinite;
}
@keyframes inv-shimmer { from { background-position: 140% 0; } to { background-position: -60% 0; } }

/* Spinner --------------------------------------------------------------- */
.inv-spin { animation: inv-spin 720ms linear infinite; }
@keyframes inv-spin { to { transform: rotate(360deg); } }

/* Scrollbar + selection: the details that make a panel feel owned -------- */
.inv-scroll {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--inv-text-muted) 35%, transparent) transparent;
  overscroll-behavior: contain;
}
.inv-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
.inv-scroll::-webkit-scrollbar-track { background: transparent; }
.inv-scroll::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--inv-text-muted) 32%, transparent);
  border: 3px solid transparent;
  border-radius: 999px;
  background-clip: content-box;
}
.inv-scroll::-webkit-scrollbar-thumb:hover { background: color-mix(in srgb, var(--inv-text-muted) 52%, transparent); background-clip: content-box; }
.inv-scroll ::selection { background: color-mix(in srgb, var(--inv-focus) 24%, transparent); }

/* Preference fallbacks -------------------------------------------------- */
@media (prefers-reduced-motion: reduce) {
  .inv-row, .inv-switch, .inv-switch > span, .inv-seg-btn, .inv-chip, .inv-primary,
  .inv-link, .inv-ctrl, .inv-hide, .inv-rail-item, .inv-search-wrap, .inv-textarea,
  .inv-chev, .inv-provider-fill, .inv-nav-title, .inv-glass, .inv-nav, .inv-field,
  .inv-section-head { transition-duration: 0ms !important; }
  .inv-chip:active:enabled, .inv-primary:active:enabled, .inv-link:active:enabled,
  .inv-ctrl:active:enabled, .inv-switch:active:enabled > span { transform: none !important; }
  .inv-section-body { animation: none; }
  .inv-skeleton { animation: none; }
  .inv-spin { animation-duration: 1.6s; }
}
/* High contrast: a hard edge beats the material, so the thickness is traded
   for a drawn outline — and the 45° sheen, which lowers text contrast, is
   switched off. */
@media (prefers-contrast: more) {
  .inv-glass {
    border-color: var(--inv-contrast-border);
    box-shadow: inset 0 0 0 2px var(--inv-contrast-rim), 0 4px 8px var(--inv-contrast-outer);
  }
  .inv-glass::after { display: none; }
  .inv-card { border-color: currentColor !important; }
  .inv-row { border-bottom-color: currentColor !important; }
  .inv-search-wrap { box-shadow: inset 0 0 0 1px currentColor; }
  .inv-chip, .inv-primary, .inv-ctrl { border-color: currentColor !important; }
  .inv-switch { box-shadow: inset 0 0 0 1px currentColor !important; }
}
/* Forced colours (the Windows high-contrast switch): the UA throws away the
   shadows and forces system colours, so the whole recipe degrades to a plain
   bordered box instead of half-working. */
@media (forced-colors: active) {
  .inv-glass {
    background: Canvas;
    border: 1px solid CanvasText;
    box-shadow: none;
    color: CanvasText;
  }
  .inv-glass::before, .inv-glass::after { display: none; }
  .inv-inset { background: Canvas; border-color: CanvasText; }
}
`

    function installStyles() {
      if (typeof document === 'undefined' || document === null) return () => {}
      const existing = document.querySelector('style[data-dsh-inventory]')
      if (existing !== null) return () => {}
      const node = document.createElement('style')
      node.setAttribute('data-dsh-inventory', '')
      node.textContent = STYLES
      document.head.appendChild(node)
      return () => {
        if (node.parentNode !== null) node.parentNode.removeChild(node)
      }
    }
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
        // The rail's four new glyphs (issue 532, B 案): 24 viewBox, 1.8 stroke,
        // round caps and joins, no fill — the same recipe as every other icon,
        // copied from the frozen sample rather than pulled from a library.
        grid: [
          h('rect', { key: 'a', x: 4, y: 4, width: 6.5, height: 6.5, rx: 1.6, ...stroke }),
          h('rect', { key: 'b', x: 13.5, y: 4, width: 6.5, height: 6.5, rx: 1.6, ...stroke }),
          h('rect', { key: 'c', x: 4, y: 13.5, width: 6.5, height: 6.5, rx: 1.6, ...stroke }),
          h('rect', { key: 'd', x: 13.5, y: 13.5, width: 6.5, height: 6.5, rx: 1.6, ...stroke }),
        ],
        folder: [
          h('path', {
            key: 'p',
            d: 'M3.5 8a2 2 0 0 1 2-2h3.2l1.8 2h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V8Z',
            ...stroke,
          }),
        ],
        globe: [
          h('circle', { key: 'c', cx: 12, cy: 12, r: 8, ...stroke }),
          h('path', { key: 'e', d: 'M4 12h16', ...stroke }),
          // The meridian: two mirrored arcs, so the glyph reads as a sphere.
          h('path', {
            key: 'm',
            d: 'M12 4a13 13 0 0 1 3.2 8A13 13 0 0 1 12 20a13 13 0 0 1-3.2-8A13 13 0 0 1 12 4Z',
            ...stroke,
          }),
        ],
        message: [
          // A speech bubble: the tail is part of the same outline, so the 1.8
          // stroke never doubles up at the join.
          h('path', { key: 'p', d: 'M4.5 6.5h15v9.5h-8.2L7 19.5v-3.5H4.5z', ...stroke }),
        ],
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
     * A section: a head band and its pane.
     *
     *   tools    the section's OWN controls — chips that filter exactly this list
     *            (D1: 显示官方条目 lives in the packages section, 显示已隐藏 in the
     *            skills section). They are rendered next to the bar, so they exist
     *            whether the body is open or folded: a filter you cannot reach
     *            while the list is collapsed is a filter that does not exist.
     *   notice   the section's warning block, rendered as the pane's FIRST ROW
     *            (issue 532, D2). A warning is about the list under it, so it
     *            shares that list's card instead of floating between the bar and
     *            the list and splitting the group in two.
     *   warnCount the number of warnings, for the folded state only: a closed
     *            section cannot show its notice, so the bar says `⚠ N` instead.
     *            The primitive takes a NUMBER — it does not know what a warning
     *            is, the view folds the host's warning list into that count.
     *
     * There is no `variant`: the three live-settings entries used to borrow this
     * band as `variant: 'link'`, which made three navigation rows look like three
     * accordions that never opened. They are a LinkGroup now (one card of rows),
     * so a Section is always the same thing: a band and a list.
     */
    function Section({ t, title, hint, count, open, onToggle, showCount = true, tools, notice, warnCount = 0, children }) {
      const body = children === undefined || children === null ? [] : Array.isArray(children) ? children : [children]
      // Nulls are dropped so a view can declare "this tool only when it applies"
      // without leaving an empty tools row behind.
      const items = (tools === undefined || tools === null ? [] : Array.isArray(tools) ? tools : [tools]).filter(
        (item) => item !== null && item !== undefined && item !== false,
      )
      const warn = typeof warnCount === 'number' && warnCount > 0 ? warnCount : 0
      const bar = h(
        'button',
        {
          type: 'button',
          // The bar carries no separator and neither does its row (issue 532):
          // the page column's gap owns the block rhythm, so the bar and its
          // tools share one vertical origin without a second 16px definition.
          style: S.sectionBar,
          // H-05: a control is named by what it is, not by the explanatory
          // sentence beside it (that sentence repeated the target view's own
          // description, so a screen reader read it twice).
          'aria-label': title,
          'aria-expanded': open ? 'true' : 'false',
          // `inv-btn` would give it the small-button fill; the full-width bar
          // carries its own glass in `.inv-section-head`.
          className: 'inv-section-head',
          onClick: onToggle,
        },
        h('span', { className: 'inv-chev', style: { ...S.chev, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 16 })),
        h('span', { style: { ...S.sectionTitle, flexShrink: 0 } }, title),
        showCount === false ? null : h('span', { style: { ...S.sectionCount, flexShrink: 0 } }, `${count} ${t('wsItemCount')}`),
        hint ? h('span', { style: S.sectionHint, title: hint, 'aria-hidden': 'true' }, hint) : null,
        // The folded-state warning count. A closed list must still be able to
        // say "there are problems in here" — otherwise the notice it cannot
        // render is information the user only gets by opening the section.
        warn > 0 && open !== true
          ? h(
              'span',
              {
                className: 'inv-warn-chip',
                style: S.warnChip,
                'data-warn-count': String(warn),
                title: `${t('warnings')} ${warn}`,
              },
              h(Icon, { name: 'alert', size: 12 }),
              String(warn),
            )
          : null,
      )
      return h(
        'div',
        // `inv-section` owns NO vertical rhythm (issue 532): two groups are
        // separated by the page column's gap, and the pane is 8px under its bar
        // through --inv-section-gap, so this wrapper adds nothing.
        // `flexShrink: 0` inline: the content column's children must never shrink
        // (the "expanded everything, cannot scroll" regression, issue #33).
        { className: 'inv-section', style: { display: 'flex', flexDirection: 'column', flexShrink: 0 } },
        h('div', { style: S.sectionHeadRow }, bar, items.length === 0 ? null : h('div', { style: S.sectionTools }, ...items)),
        // `inv-panel`: this pane is pinned to the section header's own radius.
        // It is a card, but it sits directly under an 18px bar, so the pane
        // takes the bar's arc (--inv-radius-panel).
        //
        // The notice is the pane's FIRST CHILD: same card, same clip, its own
        // amber rail and hairline close the top rows off from the data below.
        open === true
          ? h(
              'div',
              { style: S.card, className: 'inv-section-body inv-card inv-glass inv-panel' },
              notice === undefined || notice === null ? null : notice,
              ...body,
            )
          : null,
      )
    }
    /**
     * A group of navigation rows (issue 532, D3): a caption and ONE card of
     * rows, hairline-separated. The overview's three live-settings entries are
     * a navigation group, not three accordions, so they wear a card of rows
     * instead of three Section bands.
     *
     * rows: [{ key, view, label, hint, onSelect }] — `view` is the destination
     * id, carried as `data-view` so a test can address a row without matching
     * translated text.
     */
    function LinkGroup({ title, rows }) {
      const list = (rows ?? []).filter((row) => row !== null && row !== undefined)
      if (list.length === 0) return null
      return h(
        'div',
        { style: S.linkGroup },
        title ? h('div', { style: S.linkGroupCap }, title) : null,
        h(
          'div',
          { className: 'inv-card inv-glass', 'data-live-links': 'overview', style: S.linkList },
          ...list.map((row, index) =>
            h(
              'button',
              {
                key: row.key ?? row.view,
                type: 'button',
                'data-view': row.view,
                'aria-label': row.label,
                style: { ...S.linkRow, ...(index === 0 ? null : S.linkRowDivider) },
                onClick: row.onSelect,
              },
              h('span', { style: S.linkName }, row.label),
              h('span', { style: S.linkHint, title: row.hint, 'aria-hidden': 'true' }, row.hint),
              h(Icon, { name: 'chevronRight', size: 16, style: S.chevronMuted }),
            ),
          ),
        ),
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
     *  · `variant: 'strip'` is the IN-LIST shape (issue 532): a flush row at the
     *    top of a section's pane — amber 7% fill, one 2px rail on the left, one
     *    hairline under it. Same data and same fold as any other Notice; it is
     *    shaped for the card it lives in, not a second notice block.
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
      const isStrip = variant === 'strip'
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
          style: isToast
            ? { ...S.toast, ...(dismiss ? {} : { alignItems: 'flex-start' }) }
            : isStrip
              ? { ...S.noticeStrip }
              : { ...S.notice, alignSelf: 'stretch' },
        },
        icon ? h(Icon, { name: iconName, size: isStrip ? 15 : 18, style: { color: toneColor, marginTop: '1px' } }) : null,
        h(
          'div',
          { style: S.noticeBody },
          title ? h('strong', { style: isStrip ? S.noticeStripTitle : itemIcon ? S.noticeTitleIndented : S.noticeTitle }, title) : null,
          text ? h('span', { style: isStrip ? S.noticeStripItem : S.noticeItem }, text) : null,
          shown.length === 0
            ? children ?? null
            : h(
                'ul',
                { style: isStrip ? S.noticeStripList : S.noticeList },
                ...shown.map((item, index) =>
                  h(
                    'li',
                    { key: `n-${index}`, style: itemIcon ? S.noticeRow : isStrip ? S.noticeStripItem : S.noticeItem },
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
                  style: isStrip ? { ...S.linkBtn, ...S.noticeStripMore } : S.linkBtn,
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
     * `limit` folds the rest behind "还有 N 条" instead of silently dropping them
     * (the old block stopped at eight and said nothing). The in-section shape is
     * `strip`: issue 532 moves the warning block into the list's own card and
     * keeps three entries plus the count, because a section's warning is a
     * footnote to its list — the page-level block keeps the roomier ten.
     *
     * The material, the radius and the type ramp are the Notice's own: this is a
     * call site, not a second implementation.
     */
    function Warnings({ t, warnings, limit = 8, strip = false }) {
      const items = (warnings ?? []).map((warning) => warning?.message ?? warning?.code).filter(Boolean)
      if (items.length === 0) return null
      if (strip === true) {
        // The strip's caption carries the TOTAL (`注意事项 · 6 条`), so a folded
        // list still tells the reader how many warnings the section holds; the
        // "还有 N 条" control continues to count only what is folded away.
        return h(Notice, {
          t,
          tone: 'warning',
          variant: 'strip',
          title: t('warningsCount').replace('{count}', String(items.length)),
          icon: true,
          iconName: 'alert',
          items,
          limit,
        })
      }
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
    // ---- model: pure functions over the snapshot payload ----------------------
    //
    // No React, no DOM, no fetch: filtering, ordering, scope rules and the label
    // helpers the views share. Keeping these here is what lets a view stay a
    // pure function of (t, data, actions, ui).
    const FILTERS = [
      ['packages', (item) => `${item.name} ${item.spec ?? ''} ${item.version ?? ''} ${item.declaredBy.join(' ')}`],
      ['mcp', (item) => `${item.server} ${item.entryId} ${item.transport ?? ''} ${item.command ?? ''} ${item.status}`],
      ['skills', (item) => `${item.name} ${item.description ?? ''} ${item.source ?? ''} ${(item.edges ?? []).map((e) => e.id).join(' ')}`],
    ]
    const FILTER_QUERY = Object.fromEntries(FILTERS.map(([key, pick]) => [key, pick]))
    const filterFor = (key) => FILTER_QUERY[key]

    function matches(query, item, pick) {
      if (query.length === 0) return true
      return pick(item).toLowerCase().includes(query)
    }

    /**
     * First-party bundles shipped inside the DSH app: everything in the
     * `@deepseek-ai/` scope. The panel exists to answer "what did I install",
     * so these are hidden by default and the toolbar has one switch to bring
     * them back.
     */
    const FIRST_PARTY_SCOPE = '@deepseek-ai/'

    const isOfficialEntry = (item) => String(item?.name ?? '').startsWith(FIRST_PARTY_SCOPE)

    /** True when the item should be listed given the "show official" switch. */
    function listed(item, isOfficial, showOfficial) {
      return showOfficial === true || isOfficial(item) !== true
    }

    /**
     * Runtime-registered skills have no directory, no per-workspace switch and
     * nothing on disk: this panel reports what is installed, so they are never
     * listed and never counted.
     */
    const isRuntimeSkill = (skill) => skill?.source === 'runtime'

    /**
     * Skill set of one workspace: every installed skill union the workspace's
     * own project roots, keyed by name. The workspace entry wins because it
     * carries `linked` (the host's lstat verdict); the installed entry keeps the
     * skill's real origin. The workspace card and the detail page both use this,
     * so the two numbers can never disagree.
     */
    function workspaceSkillSet(installedSkills, workspace) {
      const byName = new Map()
      for (const skill of installedSkills) {
        if (typeof skill?.name === 'string' && skill.name.length > 0 && !isRuntimeSkill(skill)) byName.set(skill.name, { ...skill })
      }
      for (const group of workspace.skills ?? []) {
        for (const skill of group.skills ?? []) {
          if (typeof skill?.name !== 'string' || skill.name.length === 0) continue
          const known = byName.get(skill.name) ?? {}
          byName.set(skill.name, { ...known, ...skill, source: skill.source ?? known.source ?? group.source, assigned: true })
        }
      }
      return [...byName.values()]
    }

    /**
     * True when the model can reach this skill in a workspace: a project link, or
     * a machine-wide root that is not shadowed. The card and the detail rows use
     * this one rule, so "已开启 X/N" means the same thing in both places.
     */
    function workspaceSkillEnabled(skill) {
      if (skill.assigned === true) return true
      return skill.global === true && skill.vaulted !== true && skill.shadowed !== true && skill.disabled !== true
    }

    /**
     * Enabled rows first, then by label. `sort` is stable, so rows that tie on
     * both keys keep the order the host sent.
     */
    function sortByEnabled(list, isOn, label) {
      return [...list].sort((left, right) => {
        const delta = (isOn(right) ? 1 : 0) - (isOn(left) ? 1 : 0)
        return delta !== 0 ? delta : label(left).localeCompare(label(right))
      })
    }

    /**
     * Pre-filter totals for the stats card and the rail (#516).
     *
     * The server already returns the unfiltered counts, so the numbers do not
     * shrink when the user searches or hides official bundles; the raw arrays
     * are only a fallback for a payload without `counts`.
     *
     * One function, two consumers (the overview's stats card and the shell's
     * rail counts): the two used to be derived separately in the shell, which is
     * how the rail and the card could disagree.
     */
    function snapshotTotals(data) {
      const counts = data?.counts ?? {}
      return {
        packages: typeof counts.packages === 'number' ? counts.packages : (data?.packages ?? []).length,
        mcp: typeof counts.mcp === 'number' ? counts.mcp : (data?.mcp ?? []).length,
        skills: typeof counts.skills === 'number' ? counts.skills : (data?.skills ?? []).length,
      }
    }
    function sourceLabel(t, source) {
      if (source === 'project-dsh') return t('wsSourceProjectDsh')
      if (source === 'project-agents') return t('wsSourceProjectAgents')
      if (source === 'user-dsh') return t('wsSourceUserDsh')
      if (source === 'user-agents') return t('wsSourceUserAgents')
      if (source === 'custom') return t('wsSourceCustom')
      if (source === 'bundled') return t('wsSourceBundled')
      if (source === 'vault') return t('vaultScope')
      return source
    }
    function edgeKindLabel(t, kind) {
      if (kind === 'mcp-server') return t('edgeKindMcp')
      if (kind === 'cli') return t('edgeKindCli')
      if (kind === 'script') return t('edgeKindScript')
      return t('edgeKindTool')
    }

    function confidenceLabel(t, confidence) {
      if (confidence === 'high') return t('confidenceHigh')
      if (confidence === 'medium') return t('confidenceMedium')
      if (confidence === 'observed') return t('confidenceObserved')
      return t('confidenceLow')
    }

    /** Left-sidebar entry icon: a boxed list, matching what the panel shows. */
    /**
     * Which section a snapshot warning belongs to (D4).
     *
     * The warning list used to be one block at the top of the page, so a missing
     * skill reference sat above the packages it has nothing to do with. A code
     * naming a section is rendered INSIDE that section; anything without a
     * section here (a failed session scan, a large payload) stays on the page,
     * where it actually belongs. Unknown codes are page-level on purpose: a new
     * host warning must still be visible somewhere without a client change.
     */
    const WARNING_SECTION = {
      'orphan-package': 'packages',
      'mcp-no-tools': 'mcp',
      'mcp-failed': 'mcp',
      'skill-duplicate': 'skills',
      'skill-invalid': 'skills',
      'skill-ref-missing': 'skills',
      'skills-registry-failed': 'skills',
      'workspaces-list-failed': 'workspaces',
      'workspaces-unavailable': 'workspaces',
    }
    /** The warnings for one section, in host order. */
    const warningsFor = (warnings, section) => (warnings ?? []).filter((warning) => WARNING_SECTION[warning?.code] === section)
    /** The warnings that name no section (or name one this page does not render). */
    const warningsElsewhere = (warnings) =>
      (warnings ?? []).filter((warning) => WARNING_SECTION[warning?.code] === undefined)

    /**
     * The toolbar actions every SNAPSHOT view declares: the refresh icon (the
     * shell paints `kind: icon` in the nav bar) and the "generated at" stamp.
     *
     * Three views declared this same pair by hand (overview, workspace list,
     * workspace detail, sync) — review C13.3. One helper, so a new snapshot
     * view cannot forget the spinner state or phrase the stamp differently.
     */
    function snapshotChrome(ctx) {
      const { t, actions, state } = ctx
      const generated = ctx.data?.generatedAt ? new Date(ctx.data.generatedAt).toLocaleTimeString() : '-'
      return [
        {
          id: 'refresh',
          kind: 'icon',
          icon: 'refresh',
          label: t('refresh'),
          title: t('refresh'),
          busy: state.status === 'loading',
          onClick: () => actions.load(true),
        },
        { id: 'stamp', kind: 'stamp', label: t('generatedAt') + ' ' + generated },
      ]
    }

    /**
     * Why a row cannot be switched, in the host's own vocabulary (C5).
     *
     * The host already says why (`disabledReason`): no writable patch, vaulted,
     * runtime-registered, unreadable, project-scoped. The panel used to ignore
     * all five and draw one generic badge — which MISLABELLED an unreadable
     * global skill as "project-scoped". Unknown values fall back to the
     * generic sentence, so a future reason degrades instead of lying.
     */
    const TOGGLE_REASON_KEYS = {
      'no-writable-patch': 'toggleReasonNoPatch',
      vaulted: 'toggleReasonVaulted',
      runtime: 'toggleReasonRuntime',
      unreadable: 'toggleReasonUnreadable',
      'project-scope': 'toggleReasonProjectScope',
    }
    function toggleReason(t, item, fallbackKey) {
      const key = TOGGLE_REASON_KEYS[item?.disabledReason]
      return t(key === undefined ? fallbackKey : key)
    }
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
    // ---- shell: the panel frame ----------------------------------------------
    //
    // Owns the state, the four host actions, the scroll host, the rail, the
    // persistent live hosts and the notice strip. It renders the toolbar from
    // whatever the current view declares (20-shell/30-view-contract.js) and
    // knows no concrete control of its own.
    function pruneHiddenSkills(prev, payload) {
      const present = new Set((payload?.skills ?? []).map((skill) => skill?.name))
      const next = prev.filter((name) => present.has(name))
      if (next.length !== prev.length) writeHiddenSkills(next)
      return next
    }

    function InventoryPanel({ t, back }) {
      const [status, setStatus] = React.useState('loading')
      const [data, setData] = React.useState(null)
      const [message, setMessage] = React.useState('')
      const [query, setQuery] = React.useState('')
      const [wsQuery, setWsQuery] = React.useState('')
      // Official DSH bundles are noise for "what did I install"; hidden until
      // this switch is on.
      const [showOfficial, setShowOfficial] = React.useState(false)
      const [open, setOpen] = React.useState({
        packages: true,
        mcp: true,
        skills: false,
      })
      const [expanded, setExpanded] = React.useState({})
      // Navigation: 'global' is the tool overview, 'workspaces' the list,
      // 'workspace' the detail of `currentWorkspace` (a workspace id), 'sync'
      // the cross-machine manifest, and the last two the live settings that used
      // to have their own sidebar entries (web-search providers, prompt text).
      const [view, setView] = React.useState('global')
      // The live sections no longer fold in place: they navigate to their own
      // view, which is the single mount point for each component (#509).
      const [currentWorkspace, setCurrentWorkspace] = React.useState('')
      const [wsBusy, setWsBusy] = React.useState('')
      const [wsError, setWsError] = React.useState('')
      // Global (whole-installation) switch state: `globalBusy` is `kind|name`
      // for the row in flight, so only that row shows a spinner while every
      // switch stays disabled.
      const [globalBusy, setGlobalBusy] = React.useState('')
      const [globalError, setGlobalError] = React.useState('')
      const [globalNotice, setGlobalNotice] = React.useState('')
      // Vault moves: `vaultBusy` is `action|name` (or just `action` for in-all).
      const [vaultBusy, setVaultBusy] = React.useState('')
      const [vaultError, setVaultError] = React.useState('')
      const [detailOpen, setDetailOpen] = React.useState({ mcp: true, skills: true })
      // Skills hidden one by one from the list (by name, shared by every page and
      // remembered). `showHiddenSkills` is session-only: it reveals them so they
      // can be un-hidden again.
      const [hiddenSkills, setHiddenSkills] = React.useState(readHiddenSkills())
      const [showHiddenSkills, setShowHiddenSkills] = React.useState(false)
      // Apple's large-title pattern: the toolbar title only appears once the
      // large title has scrolled away. Threshold crossing only, so scrolling
      // does not re-render the panel.
      const [scrolled, setScrolled] = React.useState(false)

      // C2 (#531 t9): the refresh icon is never disabled, so two loads can be in
      // flight; without a sequence number the OLDER response lands last and puts
      // the previous snapshot back on screen (a write followed by a manual
      // refresh looked like the write had failed). Only the newest load commits.
      const loadSeq = React.useRef(0)
      const load = React.useCallback(async (force) => {
        const mine = ++loadSeq.current
        setStatus('loading')
        setMessage('')
        try {
          // The host keeps a 15s cache; only an explicit refresh pays the cost
          // of rescanning plugin packages and session logs.
          const response = await fetch(force === true ? `${ROUTE}?refresh=1` : ROUTE, {
            headers: { accept: 'application/json' },
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const payload = await response.json()
          if (mine !== loadSeq.current) return
          setData(payload)
          // Align the hidden list with the snapshot before it is displayed (#515).
          setHiddenSkills((prev) => pruneHiddenSkills(prev, payload))
          setStatus('ready')
        } catch (error) {
          if (mine !== loadSeq.current) return
          setMessage(error && error.message ? error.message : String(error))
          setStatus('error')
        }
      }, [])

      /**
       * Assign/remove one server or skill in one workspace. The host answers
       * `{ ok: true }` on success (and drops its snapshot cache, hence the
       * forced reload) or `{ ok: false, error }` with a display-ready message.
       */
      const runWorkspaceAction = React.useCallback(
        async ({ workspace, kind, action, name }) => {
          setWsBusy(`${workspace?.path ?? ''}|${kind}|${action}|${name}`)
          setWsError('')
          try {
            const response = await fetch(WORKSPACE_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ workspace: workspace?.path, kind, action, name }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            await load(true)
          } catch (error) {
            setWsError(error && error.message ? error.message : String(error))
          } finally {
            setWsBusy('')
          }
        },
        [load],
      )

      /**
       * Switch one MCP server or skill for the whole installation. The host
       * answers `{ ok, changed, live }`: `live: false` means the change landed in
       * cordis.patch.yml and only applies on the next start, so the panel says so
       * instead of pretending the running process already changed.
       */
      const runGlobalAction = React.useCallback(
        async ({ kind, name, enabled }) => {
          setGlobalBusy(`${kind}|${name}`)
          setGlobalError('')
          setGlobalNotice('')
          try {
            const response = await fetch(GLOBAL_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ kind, name, enabled }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            let live = true
            try {
              const payload = await response.json()
              if (payload && payload.live === false) live = false
            } catch {
              // No body: the write itself succeeded, treat it as live.
              live = true
            }
            await load(true)
            if (!live) setGlobalNotice(t('restartNeeded'))
          } catch (error) {
            setGlobalError(error && error.message ? error.message : String(error))
          } finally {
            setGlobalBusy('')
          }
        },
        [load, t],
      )

      /**
       * Move skills between the global root and the vault. The host answers
       * `{ ok, moved, skipped }`; `moved` is what the notice counts, and the
       * snapshot is reloaded because the skill list changed on disk.
       */
      const runVaultAction = React.useCallback(
        async ({ action, name }) => {
          setVaultBusy(typeof name === 'string' && name.length > 0 ? `${action}|${name}` : action)
          setVaultError('')
          setGlobalNotice('')
          try {
            const response = await fetch(VAULT_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(typeof name === 'string' && name.length > 0 ? { action, name } : { action }),
            })
            if (!response.ok) {
              let detail = ''
              try {
                const payload = await response.json()
                if (payload && typeof payload.error === 'string' && payload.error.length > 0) detail = payload.error
              } catch {
                // A non-JSON error body still has a status worth showing.
                detail = ''
              }
              throw new Error(detail.length > 0 ? detail : `HTTP ${response.status}`)
            }
            let moved = 0
            try {
              const payload = await response.json()
              if (payload && Array.isArray(payload.moved)) moved = payload.moved.length
            } catch {
              moved = 0
            }
            await load(true)
            if (moved > 0) setGlobalNotice(t('vaultDone').replace('{count}', String(moved)))
          } catch (error) {
            setVaultError(error && error.message ? error.message : String(error))
          } finally {
            setVaultBusy('')
          }
        },
        [load, t],
      )

      // The stylesheet is installed by boot (99-boot/10-apply.js): apply() runs
      // before this component mounts and installStyles() is idempotent, so a
      // second effect here only ever received the no-op cleanup (review C13.4).
      React.useEffect(() => {
        load(false)
      }, [load])

      const q = query.trim().toLowerCase()
      const toggle = (key) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }))
      const toggleDetail = (key) => setDetailOpen((prev) => ({ ...prev, [key]: !prev[key] }))
      const toggleItem = (key) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))
      const setSkillHidden = (name, hidden) => {
        const next = hidden === true ? [...hiddenSkills.filter((entry) => entry !== name), name] : hiddenSkills.filter((entry) => entry !== name)
        setHiddenSkills(next)
        writeHiddenSkills(next)
      }

      const backToChat =
        typeof back === 'function'
          ? h(
              'button',
              { type: 'button', style: S.back, className: 'inv-btn', onClick: () => back() },
              h(Icon, { name: 'chevronLeft', size: 18 }),
              t('back'),
            )
          : null

      // One shell for every state (issue #179): the rail and the scroll host
      // must be in the first paint. Before this, loading and error rendered a
      // single column, so opening the panel jumped to two columns when the
      // snapshot landed. Counts are passed only when data exists.
      const navRailFor = (rails) =>
        h(NavRail, {
          label: t('navRailLabel'),
          active: view === 'workspace' ? 'workspaces' : view,
          onSelect: setView,
          groups: [
            {
              title: t('navGroupOverview'),
              items: [
                // The glyph each view wears (issue 532, §2.4): data, not a
                // mapping inside NavRail — a new view is one more line here.
                { key: 'global', label: t('wsOverview'), count: rails?.overview, icon: 'grid' },
                { key: 'workspaces', label: t('wsWorkspaces'), count: rails?.workspaces, icon: 'folder' },
              ],
            },
            {
              title: t('navGroupConfig'),
              items: [
                { key: 'sync', label: t('syncView'), icon: 'refresh' },
                { key: 'providers', label: t('providerSection'), icon: 'globe' },
                { key: 'prompt', label: t('promptSection'), icon: 'message' },
                { key: 'credentials', label: t('credentialSection'), icon: 'lock' },
              ],
            },
          ],
        })

      const shell = (navNode, children, rails) =>
        h(
          'div',
          { style: S.root, className: 'inv-page' },
          navNode,
          h(
            'div',
            // H-01: this is a LAYOUT row, and it used to carry the class name
            // of the control material (.inv-body), so the content column picked
            // up a raised fill that pushed .inv-link / rail / badge under 4.5:1.
            // Layout and material are different namespaces.
            { style: S.body, className: 'inv-frame' },
            navRailFor(rails),
            h(
              'div',
              {
                // The scroll host: the rail stays put while the main column
                // scrolls under the sticky nav.
                className: 'inv-scroll',
                style: S.scrollHost,
                onScroll: (event) => {
                  const next = event.currentTarget.scrollTop > 24
                  if (next !== scrolled) setScrolled(next)
                },
              },
              h('div', { style: S.page }, ...children),
            ),
          ),
        )
      /**
       * The nav bar. Frame, not a view: it carries the panel's own exit (back to
       * chat, or back to the workspace list), the scrolling title and whatever
       * `kind: 'icon'` actions the current view declared.
       */
      const navBar = (iconActions, title) =>
        h(
          'div',
          { style: S.nav, className: 'inv-nav inv-glass inv-glass-nav' },
          view === 'workspace'
            ? h(
                'button',
                { type: 'button', style: S.back, className: 'inv-btn', onClick: () => setView('workspaces') },
                h(Icon, { name: 'chevronLeft', size: 18 }),
                t('wsBackToList'),
              )
            : backToChat,
          h(
            'span',
            {
              className: 'inv-nav-title',
              style: { ...S.navTitle, opacity: scrolled ? 1 : 0, transition: `opacity ${MOTION.base} ease` },
              'aria-hidden': 'true',
            },
            title,
          ),
          ...iconActions.map((action) =>
            h(
              'button',
              {
                key: action.id,
                type: 'button',
                style: S.iconBtn,
                className: 'inv-btn',
                'aria-label': action.label,
                title: action.title ?? action.label,
                'data-action': action.id,
                onClick: action.onClick,
              },
              // A refresh on top of existing data keeps the chrome and only needs
              // a lightweight "in flight" signal (#512): the skeleton branch
              // covers the first load, so the button itself spins.
              action.busy ? h('span', { style: S.spinner, className: 'inv-spin' }) : h(Icon, { name: action.icon, size: 19 }),
            ),
          ),
        )

      if (status === 'loading' && data === null) {
        // No snapshot yet, so no view has anything to declare. The frame keeps
        // its own retry affordance: this is the panel's loading state, not a
        // view's toolbar.
        return shell(
          navBar([{ id: 'refresh', icon: 'refresh', label: t('refresh'), title: t('refresh'), busy: false, onClick: () => load(true) }], t('title')),
          [
            h('div', { style: S.hero }, h('h3', { style: S.h1 }, t('title')), h('p', { style: S.subtitle }, t('loading'))),
            h(
              'div',
              { className: 'inv-card inv-glass', style: { ...S.card, padding: space(SPACE.lg), display: 'flex', flexDirection: 'column', gap: space(SPACE.md) } },
              h('div', { className: 'inv-skeleton', style: S.skeleton }),
              h('div', { className: 'inv-skeleton', style: { ...S.skeleton, width: '70%' } }),
              h('div', { className: 'inv-skeleton', style: { ...S.skeleton, width: '85%' } }),
            ),
          ],
        )
      }

      if (status === 'error' && data === null) {
        return shell(
          navBar([{ id: 'refresh', icon: 'refresh', label: t('refresh'), title: t('refresh'), busy: false, onClick: () => load(true) }], t('title')),
          [
            h('div', { style: S.hero }, h('h3', { style: S.h1 }, t('title'))),
            h(Notice, {
              t,
              tone: 'danger',
              variant: 'toast',
              text: t('error') + ' ' + (message ? '(' + message + ')' : ''),
              dismiss: { label: t('retry'), kind: 'primary', onClick: () => load(true) },
            }),
          ],
        )
      }

      // ---- what the shell derives for its own frame ---------------------------
      //
      // Only the frame's needs: the rail counts and the workspace the nav title
      // names. Everything a view displays (filtered lists, stats, the section
      // tree) is derived INSIDE that view from `data` — a shell that pre-chews a
      // view's data is how the two ended up disagreeing (D1/D12).
      const totals = snapshotTotals(data)
      const workspaceList = Array.isArray(data?.workspaces) ? data.workspaces : []
      const activeWorkspace = workspaceList.find((workspace) => workspace.id === currentWorkspace) ?? null
      const openWorkspace = (id) => {
        setCurrentWorkspace(id)
        setWsQuery('')
        setView('workspace')
      }

      // ---- the current view, and the toolbar it declares ----------------------
      const ui = UI
      const viewCtx = {
        t,
        data,
        actions: { load, workspace: runWorkspaceAction, global: runGlobalAction, vault: runVaultAction },
        ui,
        hidden: { hiddenSkills, showHiddenSkills, setShowHiddenSkills, setSkillHidden },
        state: {
          view,
          setView,
          query,
          setQuery,
          wsQuery,
          setWsQuery,
          showOfficial,
          setShowOfficial,
          open,
          toggle,
          expanded,
          toggleItem,
          detailOpen,
          toggleDetail,
          // C12: only what a view actually reads. The blocked flags are derived
          // by the one view that uses them (the overview), so there is no second
          // copy here that could disagree.
          globalBusy,
          vaultBusy,
          wsBusy,
          status,
          activeWorkspace,
          openWorkspace,
        },
      }
      const current = viewOf(view)
      const toolbarModel = current.toolbar(viewCtx)
      const head = current.header(viewCtx)
      const bodyBlocks = current.render(viewCtx)

      const iconActions = (toolbarModel?.actions ?? []).filter((action) => action.kind === 'icon')

      /**
       * The one mount point for each live component (#509).
       *
       * React identifies a component by the parent chain AND the key, so
       * rendering the same component under two different parents ("overview"
       * vs "dedicated view") is two different instances — navigating remounts
       * it and the local state (half-typed prompt, vault selection, sync form)
       * is discarded. Matching keys do not help: keys only separate siblings
       * inside one parent.
       *
       * So each component is rendered exactly once, as a direct child of this
       * page column, and views only toggle its visibility. The instance is
       * created on first render and survives every navigation.
       */
      const persistentHost = (key, visible, node) =>
        h(
          'div',
          {
            // Namespaced: the overview's live-settings links are direct siblings
            // of these hosts in the page column, and reusing a bare
            // 'providers' key here let React treat a link row and a host as the
            // same child — the row's DOM survived the view switch and the host
            // was patched into it. Keys only need to be unique among siblings.
            key: 'host-' + key,
            hidden: visible ? undefined : true,
            'aria-hidden': visible ? undefined : 'true',
            'data-host': key,
            // D6: visibility is a class, not three inline declarations, and the
            // spacing comes from the page column instead of 12/28px paddings
            // that matched no other block.
            className: visible ? 'inv-host' : 'inv-host inv-hidden',
            style: { display: visible ? 'flex' : undefined, flexDirection: 'column' },
          },
          node,
        )

      const persistentLiveHosts = [
        persistentHost('providers', view === 'providers', h(WebSearchProviders, { key: 'providers', t, ui })),
        persistentHost('credentials', view === 'credentials', h(CredentialVault, { key: 'credentials', t, ui })),
        persistentHost('prompt', view === 'prompt', h(PromptInjector, { key: 'prompt', t, ui })),
        persistentHost('sync', view === 'sync', h(SyncPanel, { key: 'sync-panel', t, ui, onReloadSnapshot: () => load(true) })),
      ]

      // C1 (#531 t9): the skeleton and the first-load error bar only cover the
      // data === null states, so a failed REFRESH stopped the spinner and said
      // nothing — `message` had no reader at all. The panel keeps the data it
      // already has and says so, with the one action that helps.
      const refreshFailed =
        status === 'error' && data !== null
          ? h(Notice, {
              key: 'refresh-error',
              t,
              tone: 'danger',
              text: t('refreshFailed') + (message ? ' (' + message + ')' : ''),
              dismiss: { label: t('retry'), kind: 'primary', onClick: () => load(true) },
            })
          : null

      // One Notice per status, four instances of the same primitive (D10).
      const notices = [
        refreshFailed,
        wsError.length > 0
          ? h(Notice, {
              key: 'ws-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('wsActionFailed')}: ${wsError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setWsError('') },
            })
          : null,
        globalError.length > 0
          ? h(Notice, {
              key: 'global-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('globalToggleFailed')}: ${globalError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setGlobalError('') },
            })
          : null,
        globalNotice.length > 0
          ? h(Notice, {
              key: 'global-notice',
              t,
              tone: 'info',
              icon: false,
              text: globalNotice,
              dismiss: { label: t('wsDismiss'), onClick: () => setGlobalNotice('') },
            })
          : null,
        vaultError.length > 0
          ? h(Notice, {
              key: 'vault-error',
              t,
              tone: 'danger',
              variant: 'toast',
              text: `${t('vaultFailed')}: ${vaultError}`,
              dismiss: { label: t('wsDismiss'), onClick: () => setVaultError('') },
            })
          : null,
      ]

      // The hero ROW (issue 532, D5): the view hands over `{ title, subtitle,
      // stamp }` and the shell decides where the stamp goes — a view never
      // positions page chrome. A view that declares no stamp (every view but the
      // overview) renders exactly the column it rendered before.
      const pageChildren = [
        h(
          'div',
          { key: 'hero', style: S.heroRow },
          h('div', { style: { ...S.hero, flex: '1 1 auto' } }, h('h3', { style: S.h1 }, head.title), head.subtitle),
          typeof head.stamp === 'string' && head.stamp.length > 0
            ? h('span', { key: 'stamp', style: S.stamp, 'data-stamp': 'generated' }, head.stamp)
            : null,
        ),
        // Toolbar returns the toolbar's nodes (a fragment, no hooks): spreading
        // it keeps the page column flat, so every block keeps its own flex rules.
        ...Toolbar({ model: toolbarModel }),
        // Live components are NOT rendered here. They live in one fixed host
        // below, so this branch only covers the views that own their body.
        ...bodyBlocks,
        ...persistentLiveHosts,
        ...notices,
      ]

      return shell(navBar(iconActions, view === 'workspace' && activeWorkspace ? activeWorkspace.title : t('title')), pageChildren, {
        overview: totals.packages + totals.mcp + totals.skills,
        workspaces: workspaceList.length,
      })
    }
    // ---- the view contract ----------------------------------------------------
    //
    // A view is ONE module in client/30-views/ that declares three things:
    //
    //   header(ctx)  -> { title, subtitle, stamp? }       the hero band; `stamp`
    //                                                     is optional text the
    //                                                     shell places at the row's
    //                                                     right edge (issue 532)
    //   toolbar(ctx) -> { actions, search?, stats? }      the toolbar model
    //   render(ctx)  -> node[]                            the body blocks
    //
    // `actions` is the view's COMPLETE toolbar declaration, in reading order:
    //
    //   ActionSpec = {
    //     id,                    // stable key; also rendered as data-action
    //     kind: 'chip'|'icon'|'stamp',
    //     label,                 // chip text, or the icon's aria-label
    //     title,                 // tooltip (icon)
    //     icon,                  // icon name (kind: 'icon')
    //     active,                // chip pressed state -> aria-pressed
    //     busy,                  // icon: render the spinner instead
    //     onClick,               // already bound by the view
    //   }
    //
    // The shell renders exactly that list: chips and stamps in the controls row
    // (Toolbar), icons in the nav bar. It hard-codes NO control of its own, so a
    // chip cannot leak into a view that did not declare it — that is the whole
    // mechanism behind "显示已隐藏 only exists on skill surfaces" (D1) and
    // "refresh is a view action, not a view-enum check" (D14).
    //
    // `search` is { value, placeholder, label, onChange }; `stats` is a ready
    // node (the view owns its own numbers, so the shell cannot pre-chew them and
    // disagree).
    //
    // ctx = { t, data, actions, ui, hidden, state }
    //   t        the bound translator
    //   data     the /inventory/snapshot payload (may be null)
    //   actions  the host writes: { load, workspace, global, vault }
    //   ui       the design layer: { S, C, T, SPACE, RADIUS, MOTION, WIDTH, FONT_MONO }
    //            — a view reads styles through this, never from the ambient
    //            token objects, so the layout dependency is visible in its props
    //   hidden   { hiddenSkills, showHiddenSkills, setShowHiddenSkills, setSkillHidden }
    //   state    the shell's state handles for this view (query, open, expanded,
    //            workspaceList, activeWorkspace, status, …)
    //
    // Rules a view must keep (checked by test/view-contract.test.mjs):
    //   · no view module mentions another view's component or view object;
    //   · no view module reads the ambient `S` / `STYLES` / `installStyles`
    //     (the design layer arrives as `ui`);
    //   · the toolbar of every view is a pure function of ctx — no module-level
    //     accumulation.
    function defineView(spec) {
      return spec
    }

    /** The view ids the rail can route to, in rail order. */
    const VIEW_IDS = ['global', 'workspaces', 'workspace', 'sync', 'providers', 'prompt', 'credentials']

    /**
     * Look up the view declaration for an id.
     *
     * A function, not an object literal: the declarations live in later shards
     * (30-views/), and a `const VIEWS = { global: globalView }` up here would
     * evaluate before those bindings exist. Resolving lazily keeps the ordering
     * rule to one line ("the shell renders, the views are already initialised").
     */
    function viewOf(id) {
      if (id === 'workspaces') return workspacesView
      if (id === 'workspace') return workspaceView
      if (id === 'sync') return syncView
      if (id === 'providers') return providersView
      if (id === 'prompt') return promptView
      if (id === 'credentials') return credentialsView
      return globalView
    }
    // ---- view: overview (the three sections) ---------------------------------
    //
    // A view is a PURE function of what the shell hands it:
    //
    //   { t, data, actions, ui, hidden, state }
    //
    // It declares its toolbar (`actions`), its hero band (`header`) and its body
    // (`render`). It does not import another view, it does not read the ambient
    // token objects (they arrive as `ui`), and it does not touch the shell's
    // private state: the shared bits (query, hidden skills, the official
    // switch) arrive through `state` / `hidden`, which is exactly what makes
    // "this chip belongs to that view" inspectable instead of accidental.
    //
    // The two filters are NOT in the page toolbar (#531 t5, D1). They belong to
    // the list they filter:
    //
    //   · 显示官方条目  — the packages section's own tool: it changes that list
    //     and nothing else;
    //   · 显示已隐藏    — the skills section's own tool, declared here and in the
    //     workspace detail's skills section, and nowhere else. A chip in the page
    //     toolbar belongs to every block below it, which is how it used to appear
    //     on the workspace list and the sync page.
    //
    // Because a section renders its tools next to its bar (Section primitive),
    // the chip is reachable while the section is folded — a filter you cannot
    // reach without opening the list is a filter that does not exist.

    const globalView = defineView({
      id: 'global',

      /**
       * Hero band: the panel title, its one-line description and the generated-at
       * stamp. The stamp is DATA here (issue 532, D5) — the shell places it at
       * the hero row's right edge, so this view does not position page chrome.
       */
      header(ctx) {
        const { t, ui } = ctx
        const stamp = snapshotChrome(ctx).find((action) => action.kind === 'stamp')
        return {
          title: t('title'),
          subtitle: h('p', { style: ui.S.subtitle }, t('subtitle')),
          stamp: stamp === undefined ? '' : stamp.label,
        }
      },

      /**
       * The page toolbar: the refresh icon (rendered by the shell in the nav bar)
       * and the "generated at" stamp. No chip — see the header comment.
       */
      toolbar(ctx) {
        const { t, state, ui } = ctx
        const { S } = ui
        // C13.2: computed once; the four stat cells used to call snapshotTotals
        // each and rebuild the object four times per render.
        const totals = snapshotTotals(ctx.data)
        return {
          // Only the icon actions: the generated-at stamp moved into the hero row
          // (issue 532), so the controls row no longer carries a stamp at all.
          actions: snapshotChrome(ctx).filter((action) => action.kind !== 'stamp'),
          search: {
            value: state.query,
            placeholder: t('search'),
            label: t('search'),
            onChange: state.setQuery,
          },
          stats: h(
            'div',
            { className: 'inv-card inv-glass', 'data-stats': 'overview', style: { ...S.card, ...S.stats } },
            ...[
              [t('packages'), totals.packages],
              [t('mcp'), totals.mcp],
              [t('skills'), totals.skills],
              [t('wsWorkspaces'), Array.isArray(ctx.data?.workspaces) ? ctx.data.workspaces.length : 0],
            ].map(([label, value], index) =>
              h(
                'div',
                // Four equal cells with one hairline between them (issue 532):
                // the first cell never takes a left edge.
                { key: String(label), style: { ...S.statCell, ...(index === 0 ? null : S.statCellDivider) } },
                h('span', { style: S.statValue }, String(value)),
                h('span', { style: S.statLabel }, label),
              ),
            ),
          ),
        }
      },

      /** The body: the live-settings links, then the three sections. */
      render(ctx) {
        const { t, data, ui, hidden, state, actions } = ctx
        const { S, T } = ui
        const q = state.query.trim().toLowerCase()
        const allPackages = data?.packages ?? []
        const packages = allPackages.filter(
          (item) => listed(item, isOfficialEntry, state.showOfficial) && matches(q, item, filterFor('packages')),
        )
        const mcp = sortByEnabled(
          (data?.mcp ?? []).filter((item) => matches(q, item, filterFor('mcp'))),
          (item) => item.enabled === true,
          (item) => String(item.server ?? ''),
        )
        const skills = sortByEnabled(
          (data?.skills ?? []).filter(
            (item) =>
              !isRuntimeSkill(item) &&
              (hidden.showHiddenSkills || !hidden.hiddenSkills.includes(item.name)) &&
              matches(q, item, filterFor('skills')),
          ),
          (item) => item.disabled !== true,
          (item) => String(item.name ?? ''),
        )
        // An empty section that is empty *because everything in it is official*
        // needs its own message; "nothing installed" would be a lie.
        const hiddenPackages = state.showOfficial ? 0 : allPackages.filter(isOfficialEntry).length
        const warnings = data?.warnings ?? []
        // One notice per owner, built only when it has entries: a component that
        // resolves to null would leave an empty element (and its padding) in the
        // page column, which is not the same thing as "there is nothing to say".
        // In-section notices are the STRIP shape (issue 532, D2): the pane's own
        // first row, three entries plus a count, no separate block.
        const noticeFor = (section) => {
          const list = warningsFor(warnings, section)
          return list.length === 0 ? null : h(Warnings, { t, warnings: list, limit: 3, strip: true })
        }
        /** The folded-state count the section bar shows instead of its notice. */
        const warnCountFor = (section) => warningsFor(warnings, section).length
        const pageWarnings = warningsElsewhere(warnings)
        // Capability bits: a false means the host cannot persist that kind at
        // all, so the whole section renders its switches disabled.
        const globalMcpLocked = data?.globalToggle?.mcp === false
        const globalSkillLocked = data?.globalToggle?.skill === false
        // "Move all" only makes sense while a globally registered skill is still
        // outside the vault.
        const vaultCandidates = (data?.skills ?? []).filter((item) => item.global === true && item.vaulted !== true)
        // C6: when the host cannot persist a switch at all, the section says so.
        // A disabled control with no reason reads as a broken control.
        const lockReason = (locked) =>
          locked !== true ? null : data?.globalToggle?.via === null ? t('globalToggleLockedNoPatch') : t('globalToggleLocked')

        // A write in flight blocks EVERY switch of that kind (not just the row):
        // the host serialises them, so a second click would queue behind the
        // first with no feedback at all.
        const globalBlocked = state.globalBusy.length > 0
        const vaultBlocked = state.vaultBusy.length > 0

        // The live settings lead the overview as LINKS, not as inline panels
        // (#509). Each of these components has exactly ONE mount point — the
        // persistent host in the shell — because React identifies a component by
        // its parent chain plus its key: rendering it under a Section here and
        // under a wrapper div on the dedicated view made two instances, and
        // navigating between them remounted and discarded local state.
        // Three destinations, ONE card of rows (issue 532, D3): they navigate,
        // they do not fold, so they are a LinkGroup and not three section bars.
        const liveLinks = h(LinkGroup, {
          title: t('liveSettings'),
          rows: [
            { key: 'providers', view: 'providers', label: t('providerSection'), hint: t('providerHint'), onSelect: () => state.setView('providers') },
            { key: 'credentials', view: 'credentials', label: t('credentialSection'), hint: t('credentialToolHint'), onSelect: () => state.setView('credentials') },
            { key: 'prompt', view: 'prompt', label: t('promptSection'), hint: t('promptDescription'), onSelect: () => state.setView('prompt') },
          ],
        })

        // The two section-scoped filters (see the header comment).
        const officialChip = h(Chip, {
          id: 'official',
          label: state.showOfficial ? t('hideOfficial') : t('showOfficial'),
          title: t('officialHint'),
          active: state.showOfficial,
          onClick: () => state.setShowOfficial((prev) => !prev),
        })
        const hiddenChip =
          hidden.hiddenSkills.length === 0
            ? null
            : h(Chip, {
                id: 'hiddenSkills',
                label: `${t('showHiddenSkills')} ${hidden.hiddenSkills.length}`,
                title: t('hiddenSkillsHint'),
                active: hidden.showHiddenSkills,
                onClick: () => hidden.setShowHiddenSkills((prev) => !prev),
              })

        /** The row chevron every expandable row starts with (order D7). */
        const chevron = (open) =>
          h('span', { className: 'inv-chev', style: { ...S.chev, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 }))

        // ---- packages ---------------------------------------------------------
        const packageRows = packages.map((item, index) =>
          h(ListRow, {
            key: `pkg-${item.name}-${index}`,
            rowKey: `pkg-${item.name}-${index}`,
            last: index === packages.length - 1,
            main: [
              h('span', { key: 'name', style: S.rowTitleMono }, item.name),
              item.version || item.spec ? h('span', { key: 'version', style: S.rowSub }, item.version ?? item.spec) : null,
            ],
            meta: [
              ...(item.declaredBy ?? []).map((source) =>
                h(Badge, { key: `d-${source}`, label: source === 'dependencies' ? t('declaresDeps') : source }),
              ),
              item.loaded ? h(Badge, { key: 'loaded', label: t('loaded'), tone: 'success', dot: true }) : null,
              item.orphan ? h(Badge, { key: 'orphan', label: t('orphan'), tone: 'danger', dot: true }) : null,
              !item.loaded && !item.orphan && item.rowless === true ? h(Badge, { key: 'rowless', label: t('noRow') }) : null,
              !item.loaded && !item.orphan && item.rowless !== true && item.fiberPhase !== null && item.fiberPhase !== undefined
                ? h(Badge, { key: 'inactive', label: t('inactive'), tone: 'warning', dot: true })
                : null,
            ],
          }),
        )

        // ---- MCP servers ------------------------------------------------------
        const mcpRows = mcp.map((item, index) => {
          const key = `mcp-${item.entryId}`
          const isOpen = state.expanded[key] === true
          const tone =
            item.status === 'connected' ? 'success' : item.status === 'failed' ? 'danger' : item.status === 'disabled' ? undefined : 'warning'
          const statusLabel =
            item.status === 'connected'
              ? t('statusConnected')
              : item.status === 'failed'
                ? t('statusFailed')
                : item.status === 'disabled'
                  ? t('disabled')
                  : t('statusNoTools')
          const isOn = item.enabled === true
          const rowLocked = item.toggleable === false
          const switchable = !rowLocked && !globalMcpLocked
          return h(ListRow, {
            key,
            rowKey: key,
            last: index === mcp.length - 1,
            expanded: isOpen ? 'true' : 'false',
            onClick: () => state.toggleItem(key),
            leading: chevron(isOpen),
            main: [
              h('span', { key: 'server', style: S.rowTitle }, item.server),
              item.command || item.url ? h('span', { key: 'endpoint', style: S.rowMono }, item.command ?? item.url) : null,
              isOn ? null : h('span', { key: 'registry', style: S.rowSub }, t('registryOnlyNote')),
            ],
            meta: [
              h(Badge, { key: 'status', label: statusLabel, tone, dot: true }),
              h(Badge, { key: 'tools', label: `${item.toolCount} ${t('toolsCount')}` }),
              item.transport ? h(Badge, { key: 'transport', label: item.transport }) : null,
              item.source && item.source !== 'bundle' ? h(Badge, { key: 'source', label: t(`source_${item.source}`) }) : null,
              !isOn ? h(Badge, { key: 'registryOnly', label: t('registryOnly') }) : null,
              // C5: the host already says WHY (disabledReason); the badge quotes it.
              rowLocked ? h(Badge, { key: 'locked', label: toggleReason(t, item, 'toggleUnavailableMcp'), tone: 'warning' }) : null,
            ],
            // Order (D7): inline buttons, then the switch, then the busy spinner.
            trailing: [
              h(Switch, {
                key: 'switch',
                checked: isOn,
                disabled: !switchable || globalBlocked,
                label: item.server,
                stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                onToggle: () => actions.global({ kind: 'mcp', name: item.server, enabled: !isOn }),
              }),
              state.globalBusy === `mcp|${item.server}` ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
            ],
            detail: isOpen
              ? (item.toolNames ?? []).length === 0
                ? h('div', { style: S.empty }, t('noTools'))
                : h(
                    'ul',
                    { style: S.edgeList },
                    ...item.toolNames.map((name) => h('li', { key: `mt-${name}`, style: S.edge }, h('code', { style: T.mono }, name))),
                  )
              : null,
          })
        })

        // ---- skills -----------------------------------------------------------
        const skillRows = skills.map((item, index) => {
          const key = `skill-${item.name}`
          const isOpen = state.expanded[key] === true
          const edges = item.edges ?? []
          const isOn = item.disabled !== true
          const rowLocked = item.toggleable === false
          const switchable = !rowLocked && !globalSkillLocked
          const vaulted = item.vaulted === true
          const globalSkill = item.global === true
          const isHidden = hidden.hiddenSkills.includes(item.name)
          // Vault moves only apply to skills that are globally registered
          // and still live in the global root.
          const showVaultIn = !vaulted && globalSkill && item.toggleable !== false
          const vaultRowBusy = state.vaultBusy === `in|${item.name}` || state.vaultBusy === `out|${item.name}`
          return h(ListRow, {
            key,
            rowKey: key,
            last: index === skills.length - 1,
            expanded: isOpen ? 'true' : 'false',
            onClick: () => state.toggleItem(key),
            leading: chevron(isOpen),
            main: [
              h(
                'div',
                { key: 'title', style: S.subRow },
                h('span', { style: S.rowTitle }, item.name),
                h(Badge, { label: item.source ?? 'disk' }),
                h(Badge, { label: vaulted ? t('vaultScope') : globalSkill ? t('globalScope') : t('projectScope') }),
                item.disabled ? h(Badge, { label: t('shadowed'), tone: 'warning', dot: true }) : null,
              ),
              vaulted ? h('span', { key: 'vaulted', style: S.rowSub }, t('vaultedNote')) : null,
              item.description ? h('span', { key: 'description', style: S.note }, item.description) : null,
            ],
            // The dimming is per-column: dimming the row would dim its switch too
            // and read as disabled while it is still operable (S.rowTextHidden).
            mainStyle: isHidden ? S.rowTextHidden : undefined,
            meta: [
              item.deps && item.deps.assets > 1
                ? h(Badge, {
                    key: 'assets',
                    label: `${item.deps.assets} ${t('skillAssets')}`,
                    tone: item.deps.missing > 0 ? 'danger' : undefined,
                    dot: item.deps.missing > 0,
                  })
                : null,
              h(Badge, { key: 'edges', label: `${edges.length} ${t('edges')}`, tone: edges.length > 0 ? 'success' : undefined, dot: edges.length > 0 }),
              // C5: an unreadable global skill used to be labelled 「项目级技能」 — a
              // wrong attribution. The reason now comes from the host's own code.
              vaulted || !rowLocked ? null : h(Badge, { key: 'lockedSkill', label: toggleReason(t, item, 'toggleUnavailableProject'), tone: 'warning' }),
            ],
            // Order (D7): inline buttons first (vault move, then the per-row hide),
            // then the switch, then the two busy spinners.
            trailing: [
              vaulted
                ? h(RowButton, {
                    key: 'vaultOut',
                    label: t('vaultOut'),
                    disabled: vaultBlocked,
                    onClick: () => actions.vault({ action: 'out', name: item.name }),
                  })
                : showVaultIn
                  ? h(RowButton, {
                      key: 'vaultIn',
                      label: t('vaultIn'),
                      disabled: vaultBlocked,
                      onClick: () => actions.vault({ action: 'in', name: item.name }),
                    })
                  : null,
              h(RowIconButton, {
                key: 'hide',
                label: isHidden ? `${t('unhideSkill')} ${item.name}` : `${t('hideSkill')} ${item.name}`,
                icon: isHidden ? 'eye' : 'eyeOff',
                onClick: () => hidden.setSkillHidden(item.name, !isHidden),
              }),
              vaulted
                ? null
                : h(Switch, {
                    key: 'switch',
                    checked: isOn,
                    disabled: !switchable || globalBlocked,
                    label: item.name,
                    stateLabel: isOn ? t('toggleOn') : t('toggleOff'),
                    onToggle: () => actions.global({ kind: 'skill', name: item.name, enabled: !isOn }),
                  }),
              vaultRowBusy ? h('span', { key: 'vaultBusy', style: S.spinner, className: 'inv-spin' }) : null,
              state.globalBusy === `skill|${item.name}` ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
            ],
            detail: isOpen
              ? h(
                  'div',
                  { style: S.rowDetail },
                  (item.deps?.edges ?? []).length === 0
                    ? null
                    : h(
                        'div',
                        { style: S.rowDetailGroup },
                        h('span', { style: S.note }, `${t('skillAssetRefs')} · ${t('skillAssetsHint')}`),
                        h(
                          'ul',
                          { style: S.edgeList },
                          ...item.deps.edges.map((dep, at) =>
                            h(
                              'li',
                              { key: `ref-${at}`, style: S.edge },
                              h('code', { style: T.mono }, `${dep.from} → ${dep.to}`),
                              dep.exists ? null : h(Badge, { label: t('skillRefMissing'), tone: 'danger', dot: true }),
                            ),
                          ),
                        ),
                      ),
                  edges.length === 0
                    ? h('div', { style: S.empty }, t('noEdges'))
                    : h(
                        'ul',
                        { style: S.edgeList },
                        ...edges.map((edge, at) =>
                          h(
                            'li',
                            { key: `edge-${at}`, style: S.edge },
                            h('code', { style: T.mono }, edge.id),
                            h(Badge, { label: edgeKindLabel(t, edge.kind) }),
                            h(Badge, { label: confidenceLabel(t, edge.confidence) }),
                            edge.evidence?.count > 0 ? h(Badge, { label: t('edgeCount').replace('{count}', String(edge.evidence.count)), tone: 'success', dot: true }) : null,
                            edge.evidence?.sample ? h('span', { style: S.evidence }, edge.evidence.sample) : null,
                          ),
                        ),
                      ),
                )
              : null,
          })
        })

        const sections = [
          h(
            Section,
            {
              key: 'packages',
              t,
              title: t('packages'),
              hint: t('packagesHint'),
              count: packages.length,
              open: state.open.packages,
              onToggle: () => state.toggle('packages'),
              tools: [officialChip],
              notice: noticeFor('packages'),
              warnCount: warnCountFor('packages'),
            },
            [
              packages.length === 0
                ? h(EmptyState, {
                    key: 'pkg-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hiddenPackages > 0 ? 'hidden' : 'none',
                    none: hiddenPackages > 0 ? 'officialHidden' : 'noPackages',
                  })
                : packageRows,
            ],
          ),
          h(
            Section,
            {
              key: 'mcp',
              t,
              title: t('mcp'),
              hint: lockReason(globalMcpLocked) ?? `${t('mcpHint')} · ${t('globalHint')}`,
              count: mcp.length,
              open: state.open.mcp,
              onToggle: () => state.toggle('mcp'),
              notice: noticeFor('mcp'),
              warnCount: warnCountFor('mcp'),
            },
            [
              mcp.length === 0 ? h(EmptyState, { key: 'mcp-empty', t, reason: q.length > 0 ? 'search' : 'none', none: 'noMcp' }) : mcpRows,
            ],
          ),
          h(
            Section,
            {
              key: 'skills',
              t,
              title: t('skills'),
              hint: lockReason(globalSkillLocked) ?? `${t('skillsHint')} · ${t('globalHint')}`,
              count: skills.length,
              open: state.open.skills,
              onToggle: () => state.toggle('skills'),
              // The section's own tools (D1): the vault sweep it offers, then the
              // reveal chip — both about THIS list.
              tools: [
                vaultCandidates.length === 0
                  ? null
                  : h(RowButton, { key: 'vaultInAll', label: t('vaultInAll'), disabled: vaultBlocked, onClick: () => actions.vault({ action: 'in-all' }) }),
                hiddenChip,
              ],
              notice: noticeFor('skills'),
              warnCount: warnCountFor('skills'),
            },
            [
              skills.length === 0
                ? h(EmptyState, {
                    key: 'skills-empty',
                    t,
                    reason: q.length > 0 ? 'search' : hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hidden' : 'none',
                    none: hidden.hiddenSkills.length > 0 && !hidden.showHiddenSkills ? 'hiddenSkillsEmpty' : 'noSkills',
                  })
                : skillRows,
            ],
          ),
        ]

        // Anything the host reported that no section on this page owns stays on
        // the page — it is still a status line, not a section's business.
        const pageNotice = pageWarnings.length === 0 ? null : h(Warnings, { key: 'page-warnings', t, warnings: pageWarnings })
        return [pageNotice, liveLinks, ...sections].filter((block) => block !== null && block !== undefined)
      },
    })
    // ---- view: workspaces (list + per-workspace detail) ----------------------
    //
    // Two view ids share this module: the workspace LIST and one workspace's
    // DETAIL. Both are pure props components; the shell owns the state
    // (currentWorkspace, wsQuery, detailOpen) and hands it over, which is why the
    // detail page keeps its fold state when you leave and come back. Entering a
    // workspace clears the LIST query on purpose: the detail's search filters MCP
    // servers and skills, so carrying a workspace-name fragment over would filter
    // a list it was never meant for.
    //
    // The hidden-skills chip is declared HERE, by the detail's skills section,
    // and NOT by either page toolbar (#531 t5, D1): the workspace list does not
    // list skill rows, so a reveal chip there would reveal nothing. Hiding is a
    // shared display choice, and both pages exclude hidden names from the set
    // they count (D12), so "已开启 X/N" on the card describes exactly the rows the
    // detail page draws.

    /**
     * The one "how many skills of this workspace are on" computation, shared by
     * the card and the detail page (they used to derive it separately and could
     * disagree). A hidden name is out of the set on both pages, because the
     * detail page does not draw its row either — the two numbers have to describe
     * the same list.
     */
    function workspaceSkillSummary(installedSkills, workspace, hiddenSkills) {
      const hidden = Array.isArray(hiddenSkills) ? hiddenSkills : []
      const visible = workspaceSkillSet(installedSkills, workspace).filter((skill) => !hidden.includes(skill.name))
      return { visible, enabled: visible.filter(workspaceSkillEnabled).length }
    }

    /** The empty line a workspace list can end at, with its REASON (D12). */
    function workspaceEmpty(t, reason, none) {
      return h(EmptyState, { t, reason, none })
    }

    /** Workspace list: one head band, one grouped card, one row per workspace. */
    function WorkspaceList({ t, data, onEnter, query, hiddenSkills, ui }) {
      // Design layer through props (#531): a view module never reads the ambient
      // token objects, so its layout dependency is visible in its signature.
      const { S, T } = ui
      const all = Array.isArray(data?.workspaces) ? data.workspaces : []
      const installed = Array.isArray(data?.skills) ? data.skills : []
      const hidden = Array.isArray(hiddenSkills) ? hiddenSkills : []
      const q = typeof query === 'string' ? query.trim().toLowerCase() : ''
      const workspaces = all.filter((workspace) => q.length === 0 || `${workspace.title} ${workspace.path}`.toLowerCase().includes(q))
      const head = (count) =>
        h(
          'div',
          { style: S.sectionHeadRow },
          h(
            'div',
            // A static band, not a control: it carries the bar's material but it
            // does not fold and it is not clickable, so it stays a div.
            { className: 'inv-section-head', style: { ...S.sectionBar, cursor: 'default' } },
            h('span', { style: S.sectionTitle }, t('wsWorkspaces')),
            h('span', { style: S.sectionCount }, `${count}`),
          ),
        )
      const pane = (children) =>
        h('div', { className: 'inv-section-body inv-card inv-glass inv-panel', style: S.card, role: 'list' }, ...children)
      // The registry's own warnings belong to the page that renders the registry
      // (D4: a warning sits with the list it is about).
      const registryWarnings = warningsFor(data?.warnings, 'workspaces')
      // The block rhythm comes from S.viewStack (gap = one SPACE.lg step), not
      // from a margin on the head band: since issue 532 the section head row
      // carries no separator, so the column owns its own gap like every other
      // block stack in the panel.
      const column = (...blocks) => h('div', { style: S.viewStack }, ...blocks.filter((block) => block !== null && block !== undefined))
      // The head band and its pane are ONE group: the pane's own
      // --inv-section-gap is the whole gap, so the wrapper adds no second one.
      const group = (...blocks) => h('div', { style: S.groupStack }, ...blocks.filter((block) => block !== null && block !== undefined))
      const pageNotice = registryWarnings.length === 0 ? null : h(Warnings, { t, warnings: registryWarnings })
      if (data?.workspaceRegistryAvailable === false) return column(pageNotice, pane([h('div', { key: 'none', style: S.empty }, t('wsUnavailable'))]))
      if (all.length === 0) return column(pageNotice, pane([h('div', { key: 'none', style: S.empty }, t('wsNoWorkspaces'))]))
      if (workspaces.length === 0) return column(pageNotice, pane([workspaceEmpty(t, 'search')]))

      const rows = workspaces.map((workspace, index) => {
        const counts = workspace.counts ?? {}
        // Same set the detail page lists, so the card reads like the page's
        // "已开启 X/N": how many of this workspace's skills are on, out of all.
        const summary = workspaceSkillSummary(installed, workspace, hidden)
        const meta = [`MCP ${counts.declared ?? 0}`, `${t('skills')} ${summary.enabled}/${summary.visible.length}`].join(' · ')
        return h(ListRow, {
          key: `ws-${workspace.id}`,
          rowKey: `ws-${workspace.id}`,
          last: index === workspaces.length - 1,
          onClick: () => onEnter(workspace.id),
          'aria-label': `${t('wsOpen')} ${workspace.title}`,
          main: [
            h(
              'div',
              { key: 'title', style: S.subRow },
              h('span', { style: { ...T.listTitle, minWidth: 0, wordBreak: 'break-word' } }, workspace.title),
              workspace.default === true ? h(Badge, { label: t('wsDefault'), tone: 'success', dot: true }) : null,
              workspace.available === false ? h(Badge, { label: t('wsUnavailableDir'), tone: 'danger', dot: true }) : null,
            ),
            h('span', { key: 'path', style: S.rowMono }, workspace.path),
            h('span', { key: 'meta', style: S.rowSub }, meta),
          ],
          trailing: h(Icon, { name: 'chevronRight', size: 16, style: S.chevronMuted }),
        })
      })
      return column(pageNotice, group(head(workspaces.length), pane(rows)))
    }

    /**
     * Workspace detail: the MCP and skill sets of one workspace, one row each.
     * Rows that cannot be switched say why instead of showing a disabled switch
     * that still looks "on".
     */
    function WorkspaceDetail(props) {
      const { t, data, workspace, busy, onAssign, query, ui } = props
      const { S } = ui
      // Global-reachable skills are already on everywhere, so they sit behind
      // one collapsed header instead of padding the switchable rows.
      // C15 (#531 t9): this fold is SESSION-LOCAL on purpose — unlike the two
      // section folds it is not part of the shell's detailOpen, so leaving the
      // page and coming back starts it closed again, exactly like the list query
      // is cleared on entry. Pinned here so it is not 'fixed' back and forth.
      const [showGlobalSkills, setShowGlobalSkills] = React.useState(false)
      // Hidden skill names and the reveal switch are shared with the overview, so
      // a skill hidden once stays hidden on both pages.
      const hiddenSkills = Array.isArray(props.hiddenSkills) ? props.hiddenSkills : []
      const showHidden = props.showHiddenSkills === true
      const setSkillHidden = typeof props.onSetSkillHidden === 'function' ? props.onSetSkillHidden : () => {}
      const globalMcp = Array.isArray(data?.globalMcp) ? data.globalMcp : []
      const workspaces = Array.isArray(data?.workspaces) ? data.workspaces : []
      const installedMcp = Array.isArray(data?.mcp) ? data.mcp : []
      const installedSkills = Array.isArray(data?.skills) ? data.skills : []
      const blocked = typeof busy === 'string' && busy.length > 0
      const q = typeof query === 'string' ? query.trim().toLowerCase() : ''

      // MCP set = every installed server ∪ every server any workspace declares,
      // so a server another workspace already mounted can still be switched on.
      const declared = Array.isArray(workspace.mcp?.servers) ? workspace.mcp.servers : []
      const mcpNames = []
      for (const item of installedMcp) {
        const name = item?.server
        if (typeof name === 'string' && name.length > 0 && !mcpNames.includes(name)) mcpNames.push(name)
      }
      for (const other of workspaces) {
        for (const server of Array.isArray(other.mcp?.servers) ? other.mcp.servers : []) {
          const name = server?.name
          if (typeof name === 'string' && name.length > 0 && !mcpNames.includes(name)) mcpNames.push(name)
        }
      }
      mcpNames.sort((left, right) => left.localeCompare(right))

      const mcpRows = sortByEnabled(
        mcpNames
          .map((name) => {
            const declaredEntry = declared.find((server) => server?.name === name)
            const installedEntry = installedMcp.find((item) => item?.server === name)
            const transport = declaredEntry?.transport ?? installedEntry?.transport
            const detail = declaredEntry?.detail ?? installedEntry?.command ?? installedEntry?.url
            const isGlobal = globalMcp.includes(name)
            const isDeclared = declaredEntry !== undefined
            // A globally mounted server already reaches every workspace, so the
            // workspace switch could not change the outcome — the global switch
            // (overview page) owns this row. Only a globally off server is
            // decided here.
            const locked = isGlobal
            const isOn = isDeclared || isGlobal
            const sub = [transport, detail].filter((part) => typeof part === 'string' && part.length > 0).join(' · ')
            return {
              name,
              isOn,
              locked,
              isDeclared,
              declaredEntry,
              sub,
              search: `${name} ${sub} ${locked ? t('wsGlobalNote') : ''}`.toLowerCase(),
            }
          })
          .filter((row) => q.length === 0 || row.search.includes(q)),
        (row) => row.isOn,
        (row) => row.name,
      )

      const mcpNodes = mcpRows.map((row, index) =>
        h(ListRow, {
          key: `ws-mcp-${workspace.id}-${row.name}`,
          rowKey: `ws-mcp-${workspace.id}-${row.name}`,
          last: index === mcpRows.length - 1,
          main: [
            h('span', { key: 'name', style: S.rowTitle }, row.name),
            row.sub.length > 0 ? h('span', { key: 'endpoint', style: S.rowMono }, row.sub) : null,
            row.locked ? h('span', { key: 'note', style: S.rowSub }, t('wsGlobalNote')) : null,
          ],
          meta: [
            row.declaredEntry?.mountedAs && row.declaredEntry.mountedAs !== row.name
              ? h(Badge, { key: 'mountedAs', label: `${t('wsMountedAs')} ${row.declaredEntry.mountedAs}`, tone: 'success', dot: true })
              : null,
            // The suffix decides what a same-name declaration means: with a
            // gate suffix both copies mount (tools double up); without one the
            // runtime rejects the second serverName, so nothing extra mounts.
            row.locked && row.isDeclared
              ? h(Badge, { key: 'conflict', label: t(data?.gateServerNameSuffix ? 'wsGlobalDuplicate' : 'wsSameNameConflict'), tone: 'warning', dot: true })
              : null,
          ],
          // Order (D7): the lock statement is this row's control, then the switch,
          // then the busy spinner.
          trailing: [
            row.locked
              ? h('span', { key: 'lock', style: S.lockLabel }, h(Icon, { name: 'lock', size: 14 }), ` ${t('wsGlobalMounted')}`)
              : h(Switch, {
                  key: 'switch',
                  checked: row.isOn,
                  disabled: blocked,
                  label: row.name,
                  stateLabel: row.isOn ? t('wsSwitchOn') : t('wsSwitchOff'),
                  onToggle: () => onAssign({ workspace, kind: 'mcp', action: row.isDeclared ? 'remove' : 'add', name: row.name }),
                }),
            blocked && busy.includes('|mcp|') && busy.endsWith(`|${row.name}`) ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
          ],
        }),
      )

      // Skill set of this workspace, shared with the workspace card so both
      // numbers are the same set. Runtime registrations never enter it.
      const allSkills = workspaceSkillSet(installedSkills, workspace)
      const skillRows = sortByEnabled(
        allSkills
          .map((skill) => {
            const assigned = skill.assigned === true
            const linked = skill.linked === true
            const shadowed = skill.shadowed === true || skill.disabled === true
            // A skill on a machine-wide root already reaches every workspace, and
            // linking it into the project root would only duplicate it (rank 100
            // shadows rank 400). A globally shadowed skill stays shadowed too: the
            // link points at the same SKILL.md. So only a vaulted skill — which no
            // root scans — needs a workspace switch. The host enforces the same
            // rule on POST /inventory/workspace.
            const globalReachable = skill.global === true && skill.vaulted !== true
            const enabled = workspaceSkillEnabled(skill)
            const locked = assigned ? !linked : globalReachable
            const reason = assigned
              ? linked
                ? null
                : t('wsNotLinked')
              : globalReachable
                ? shadowed
                  ? t('wsGlobalSkillOff')
                  : t('wsGlobalSkillOn')
                : null
            const note = assigned
              ? linked
                ? globalReachable
                  ? t('wsDuplicateNote')
                  : null
                : t('wsNotLinkedNote')
              : globalReachable
                ? shadowed
                  ? t('wsGlobalSkillOffNote')
                  : t('wsGlobalSkillOnNote')
                : null
            return {
              skill,
              assigned,
              enabled,
              shadowed,
              locked,
              // Which part of the page this row belongs to. 'global' rows are
              // already on everywhere and are collected behind one collapse
              // header, so the switchable rows stay near the top.
              group: assigned ? 'workspace' : globalReachable ? 'global' : 'workspace',
              reason,
              note,
              search: `${skill.name} ${skill.description ?? ''} ${skill.source ?? ''}`.toLowerCase(),
            }
          })
          .filter((row) => (showHidden || !hiddenSkills.includes(row.skill.name)) && (q.length === 0 || row.search.includes(q))),
        (row) => row.enabled,
        (row) => String(row.skill.name),
      )

      const skillRowNode = (row, last) => {
        const skill = row.skill
        const isHidden = hiddenSkills.includes(skill.name)
        return h(ListRow, {
          key: `ws-skill-${workspace.id}-${skill.name}`,
          rowKey: `ws-skill-${workspace.id}-${skill.name}`,
          last,
          // Only the text column steps back: dimming the row would dim its
          // controls and read as disabled while they are still operable.
          mainStyle: isHidden ? S.rowTextHidden : undefined,
          main: [
            h(
              'div',
              { key: 'title', style: S.subRow },
              h('span', { style: S.rowTitle }, skill.name),
              h(Badge, { label: skill.source ? sourceLabel(t, skill.source) : 'disk' }),
              row.shadowed ? h(Badge, { label: t('shadowed'), tone: 'warning', dot: true }) : null,
            ),
            row.note ? h('span', { key: 'note', style: S.rowSub }, row.note) : null,
            skill.description ? h('span', { key: 'description', style: S.note }, skill.description) : null,
          ],
          // Order (D7): inline buttons (hide), then the switch, then the spinner.
          trailing: [
            h(RowIconButton, {
              key: 'hide',
              label: isHidden ? `${t('unhideSkill')} ${skill.name}` : `${t('hideSkill')} ${skill.name}`,
              icon: isHidden ? 'eye' : 'eyeOff',
              onClick: () => setSkillHidden(skill.name, !isHidden),
            }),
            row.locked
              ? h('span', { key: 'lock', style: S.lockLabel }, h(Icon, { name: 'lock', size: 14 }), ` ${row.reason}`)
              : h(Switch, {
                  key: 'switch',
                  checked: row.assigned,
                  disabled: blocked,
                  label: skill.name,
                  stateLabel: row.assigned ? t('wsSwitchOn') : t('wsSwitchOff'),
                  onToggle: () => onAssign({ workspace, kind: 'skill', action: row.assigned ? 'remove' : 'add', name: skill.name }),
                }),
            // In-flight feedback for the skill row, matching the MCP row above (#511):
            // the global `blocked` flag disables every switch, but only the row in
            // flight shows a spinner.
            blocked && busy.includes('|skill|') && busy.endsWith(`|${skill.name}`) ? h('span', { key: 'busy', style: S.spinner, className: 'inv-spin' }) : null,
          ],
        })
      }

      // Two blocks: what this workspace decides, then what the machine already
      // provides. The second block has no switches at all, so folding it away is
      // free — and it keeps the workspace's own switches in the first screenful.
      const localSkillRows = skillRows.filter((row) => row.group === 'workspace')
      const globalSkillRows = skillRows.filter((row) => row.group === 'global')
      const globalFold = h(
        'button',
        {
          key: `ws-skills-global-${workspace.id}`,
          type: 'button',
          // A fold header: it is a control, so it carries the glass material
          // like every other button, and `inv-fold-header` keeps its divider
          // instead of the default rounded fill.
          className: 'inv-btn inv-fold-header',
          'aria-expanded': showGlobalSkills ? 'true' : 'false',
          title: t('wsGlobalSkillsFoldHint'),
          style: { ...S.foldHeader, ...(globalSkillRows.length === 0 ? S.foldHeaderEmpty : {}) },
          onClick: () => setShowGlobalSkills((prev) => !prev),
        },
        h('span', { className: 'inv-chev', style: { ...S.chev, transform: showGlobalSkills ? 'rotate(0deg)' : 'rotate(-90deg)' } }, h(Icon, { name: 'chevronDown', size: 15 })),
        h('span', { style: S.rowTitle }, t('wsGlobalSkillsFold')),
        h('span', { style: S.sectionCount }, `${globalSkillRows.length} ${t('wsItemCount')}`),
      )
      const skillNodes = [
        ...localSkillRows.map((row, index) => skillRowNode(row, globalSkillRows.length === 0 && index === localSkillRows.length - 1)),
        globalSkillRows.length === 0 ? null : globalFold,
        ...(showGlobalSkills ? globalSkillRows.map((row, index) => skillRowNode(row, index === globalSkillRows.length - 1)) : []),
      ].filter(Boolean)

      // "On" means on *because of this workspace*: a globally mounted server is
      // already on everywhere and is counted separately, so the two numbers
      // never describe the same row.
      const declaredOn = mcpRows.filter((row) => row.isOn && !row.locked).length
      const globalCount = mcpRows.filter((row) => row.locked).length
      // Counts come from the rows on screen: the header's "N 项" and the "X/Y"
      // hint must always describe the same list, hidden rows included — and the
      // same set the workspace card counts. "全局 K" is a subset marker, not a
      // second total.
      const skillsOn = skillRows.filter((row) => row.enabled).length
      const hiddenHere = allSkills.filter((skill) => hiddenSkills.includes(skill.name)).length
      // #277 R18 F2: a declaration inherited from a parent directory must say
      // so, or the card claims this workspace declares servers it does not.
      const inheritedFrom =
        workspace.mcp?.inherited === true && typeof workspace.mcp.declaredIn === 'string'
          ? `${t('wsInheritedDeclaration')}: ${workspace.mcp.declaredIn}`
          : undefined
      const mcpStatus =
        workspace.mcp?.status === 'invalid'
          ? `${t('wsInvalidDeclaration')}: ${workspace.mcp.error ?? ''}`
          : workspace.mcp?.status === 'missing'
            ? t('wsNoDeclaration')
            : inheritedFrom
      const mcpHint = [`${t('wsSwitchOn')} ${declaredOn}`, globalCount > 0 ? `${t('wsGlobalShort')} ${globalCount}` : null, mcpStatus]
        .filter(Boolean)
        .join(' · ')
      const skillsHint = [
        `${t('wsSwitchOn')} ${skillsOn}/${skillRows.length}`,
        globalSkillRows.length > 0 ? `${t('wsGlobalShort')} ${globalSkillRows.length}` : null,
        hiddenHere > 0 ? `${t('wsHiddenShort')} ${hiddenHere}` : null,
      ]
        .filter(Boolean)
        .join(' · ')

      // The detail's skill section owns the reveal chip (D1): it filters THIS
      // list, and the list page has no skills to filter.
      const hiddenChip =
        hiddenSkills.length === 0
          ? null
          : h(Chip, {
              id: 'hiddenSkills',
              label: `${t('showHiddenSkills')} ${hiddenSkills.length}`,
              title: t('hiddenSkillsHint'),
              active: showHidden,
              onClick: () => props.onToggleHidden((prev) => !prev),
            })

      return h(
        'div',
        // Two Sections, one block rhythm: the page column's block gap is not
        // available inside this view, so the local stack declares it once
        // (S.viewStack), exactly like the page column does (issue 532).
        { style: S.viewStack },
        h(
          Section,
          {
            key: 'ws-mcp',
            t,
            title: t('wsMcpSection'),
            hint: mcpHint,
            count: mcpRows.length,
            open: props.mcpOpen,
            onToggle: props.onToggleMcp,
          },
          [mcpRows.length === 0 ? workspaceEmpty(t, q.length > 0 ? 'search' : 'none', 'noMcp') : mcpNodes],
        ),
        h(
          Section,
          {
            key: 'ws-skills',
            t,
            title: t('wsSkillsSection'),
            hint: skillsHint,
            count: skillRows.length,
            open: props.skillsOpen,
            onToggle: props.onToggleSkills,
            tools: [hiddenChip],
          },
          [
            skillRows.length === 0
              ? workspaceEmpty(
                  t,
                  q.length > 0 ? 'search' : hiddenSkills.length > 0 && !showHidden ? 'hidden' : 'none',
                  hiddenSkills.length > 0 && !showHidden ? 'hiddenSkillsEmpty' : 'noSkills',
                )
              : skillNodes,
          ],
        ),
      )
    }

    /**
     * The toolbar both workspace views declare. One function, so the list and the
     * detail can never drift into "one has a refresh, the other does not", and so
     * a chip can only appear here if THIS page declares one — neither does (D1).
     */
    function workspaceToolbar(ctx, searchKey) {
      const { t, actions, state } = ctx
      return {
        // C13.3: the snapshot chrome is declared once, in the model.
        actions: snapshotChrome(ctx),
        search: { value: state.wsQuery, placeholder: t(searchKey), label: t(searchKey), onChange: state.setWsQuery },
      }
    }

    const workspacesView = defineView({
      id: 'workspaces',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('title'), subtitle: h('p', { style: ui.S.subtitle }, t('subtitle')) }
      },
      toolbar(ctx) {
        return workspaceToolbar(ctx, 'wsSearchList')
      },
      render(ctx) {
        const { t, data, hidden, state } = ctx
        return [
          h(WorkspaceList, {
            key: 'ws-list',
            t,
            data,
            onEnter: state.openWorkspace,
            query: state.wsQuery,
            hiddenSkills: hidden.hiddenSkills,
            ui: ctx.ui,
          }),
        ]
      },
    })

    const workspaceView = defineView({
      id: 'workspace',
      header(ctx) {
        const { t, ui, state } = ctx
        const workspace = state.activeWorkspace
        return {
          title: workspace ? workspace.title : t('title'),
          subtitle: workspace
            ? h(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: ui.SPACE.sm, flexWrap: 'wrap' } },
                h('span', { style: ui.S.groupDir }, workspace.path),
                workspace.default === true ? h(Badge, { label: t('wsDefault'), tone: 'success', dot: true }) : null,
                workspace.available === false ? h(Badge, { label: t('wsUnavailableDir'), tone: 'danger', dot: true }) : null,
              )
            : h('p', { style: ui.S.subtitle }, t('subtitle')),
        }
      },
      toolbar(ctx) {
        return workspaceToolbar(ctx, 'wsSearch')
      },
      render(ctx) {
        const { t, data, hidden, state, actions } = ctx
        const workspace = state.activeWorkspace
        if (workspace === null) return []
        return [
          h(WorkspaceDetail, {
            key: 'ws-detail',
            t,
            data,
            workspace,
            busy: state.wsBusy,
            query: state.wsQuery,
            onAssign: actions.workspace,
            hiddenSkills: hidden.hiddenSkills,
            showHiddenSkills: hidden.showHiddenSkills,
            onSetSkillHidden: hidden.setSkillHidden,
            onToggleHidden: hidden.setShowHiddenSkills,
            mcpOpen: state.detailOpen.mcp,
            skillsOpen: state.detailOpen.skills,
            onToggleMcp: () => state.toggleDetail('mcp'),
            onToggleSkills: () => state.toggleDetail('skills'),
            ui: ctx.ui,
          }),
        ]
      },
    })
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
    // ---- view: web-search providers ------------------------------------------

    /* --------------------- web search providers (live) --------------------- */

    // The web-search provider manager lives here instead of in its own sidebar
    // panel: "Tools" is already the page that answers what the agent can reach,
    // so the provider order, balances and the injected prompt text are edited
    // next to the tool list they actually control.
    const WEBSEARCH_BASE = '/websearch-failover/api'
    const WEBSEARCH_ROUTES = {
      state: `${WEBSEARCH_BASE}/state`,
      order: `${WEBSEARCH_BASE}/order`,
      refresh: `${WEBSEARCH_BASE}/refresh`,
      enable: `${WEBSEARCH_BASE}/enable`,
      clearCooldown: `${WEBSEARCH_BASE}/clear-cooldown`,
    }

    const PROVIDER_UNIT_KEYS = {
      credits: 'providerUnitCredits',
      usd: 'providerUnitUsd',
      requests: 'providerUnitRequests',
      tokens: 'providerUnitTokens',
      percent: 'providerUnitPercent',
    }

    /**
     * Documented reset rules per provider kind, used only when the host bundle
     * predates `resetKind`; an explicit host value always wins.
     */
    const PROVIDER_FALLBACK_RESET = {
      tavily: 'monthly-first',
      parallel: 'monthly-allowance',
      firecrawl: 'period-end',
    }

    const providerNum = (value) => (typeof value === 'number' && isFinite(value) ? value : null)

    function providerAmount(value) {
      const number = providerNum(value)
      if (number === null) return ''
      if (Number.isInteger(number)) return String(number)
      return number.toFixed(2).replace(/\.?0+$/, '')
    }

    function providerUnitLabel(t, unit) {
      const key = PROVIDER_UNIT_KEYS[unit]
      return key ? t(key) : t('providerUnitUnknown')
    }

    /** Balance text for any billing unit; never renders NaN. */
    function providerBalanceText(t, balance) {
      if (!balance) return t('providerUnknownBalance')
      const amount = providerAmount(balance.remaining)
      if (amount === '') {
        // 探测失败/超时的原因要能看见,否则面板只剩一个「未知」(#246)。这里说的是
        // 「读取失败」而不是「没有余额接口」:两句话对用户指向的动作不同。
        const detail = typeof balance.detail === 'string' ? balance.detail : ''
        const failed = balance.status === 'error' || balance.status === 'timeout'
        if (!failed) return t('providerUnknownBalance')
        return detail === '' ? t('providerBalanceFailed') : `${t('providerBalanceFailed')} · ${detail}`
      }
      let text = `${amount} ${providerUnitLabel(t, balance.unit)}`
      const total = providerNum(balance.total)
      if (total !== null && total > 0) text += ` / ${providerAmount(total)}`
      return text
    }

    /** Largest numeric `remaining`, used to normalise bars without a ratio. */
    function providerMaxRemaining(providers) {
      let max = 0
      for (const provider of providers) {
        const remaining = provider?.balance ? providerNum(provider.balance.remaining) : null
        if (remaining !== null && remaining > max) max = remaining
      }
      return max
    }

    /** 0..1 when the host gave a ratio, else a normalised remaining, else null. */
    function providerRatio(provider, maxRemaining) {
      if (!provider?.balance) return null
      const ratio = providerNum(provider.balance.ratio)
      if (ratio !== null) return Math.max(0, Math.min(1, ratio))
      const remaining = providerNum(provider.balance.remaining)
      if (remaining === null) return null
      return maxRemaining > 0 ? Math.max(0, Math.min(1, remaining / maxRemaining)) : 0
    }

    function providerStatus(provider) {
      if (!provider) return 'unknown'
      if (provider.cooldown?.active === true) return 'cooldown'
      if (provider.balance?.status === 'ok') return 'ok'
      // 余额探测失败不是搜索冷却:一家余额端点 500、搜索仍可用的提供方,被画成
      // 黄色「冷却」会让人去等一个不会结束的东西(#246)。冷却只看 cooldown 字段。
      return 'unknown'
    }

    function providerTone(status) {
      if (status === 'ok') return 'success'
      if (status === 'cooldown') return 'warning'
      return undefined
    }

    function providerStatusText(t, status) {
      if (status === 'ok') return t('providerStatusOk')
      if (status === 'cooldown') return t('providerStatusCooldown')
      return t('providerStatusUnknown')
    }

    /** `YYYY-MM-DD HH:mm` in the browser's local zone. */
    function providerStamp(ms) {
      const date = new Date(ms)
      const pad = (value) => (value < 10 ? `0${value}` : String(value))
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    /** Coarse remaining duration for a reset: `24天 3小时` down to `12分钟`. */
    function providerCountdown(t, remainingMs) {
      const minutes = Math.floor(Math.max(0, remainingMs) / 60000)
      const days = Math.floor(minutes / 1440)
      const hours = Math.floor((minutes % 1440) / 60)
      const rest = minutes % 60
      if (days > 0) return `${days}${t('providerResetInDays')} ${hours}${t('providerResetInHours')}`
      if (hours > 0) return `${hours}${t('providerResetInHours')} ${rest}${t('providerResetInMinutes')}`
      return `${rest}${t('providerResetInMinutes')}`
    }

    /** Reset line: exact timestamp + countdown, or the documented monthly rule. */
    function providerResetText(t, balance, provider, nowMs) {
      const explicit = typeof balance?.resetKind === 'string' ? balance.resetKind : undefined
      const kind = explicit ?? PROVIDER_FALLBACK_RESET[provider?.kind]
      const resetsAt = balance ? providerNum(balance.resetsAt) : null
      if (kind === 'monthly-first') {
        return resetsAt === null ? t('providerResetMonthlyFirst') : `${t('providerResetMonthlyFirst')} · ${t('providerResetNext')} ${providerStamp(resetsAt)}`
      }
      if (kind === 'monthly-allowance') {
        return resetsAt === null ? t('providerResetMonthlyAllowance') : `${t('providerResetMonthlyAllowance')} · ${t('providerResetNext')} ${providerStamp(resetsAt)}`
      }
      if (kind === 'period-end') {
        if (resetsAt === null) return t('providerResetUnknown')
        return `${providerStamp(resetsAt)} · ${providerCountdown(t, resetsAt - nowMs)}`
      }
      return t('providerResetNone')
    }

    /** Live cooldown as `12s · reason`; empty when the provider is not cooling. */
    function providerCooldownText(cooldown, nowMs) {
      if (!cooldown || cooldown.active !== true) return ''
      const until = providerNum(cooldown.until)
      const seconds = Math.ceil(Math.max(0, until === null ? 0 : until - nowMs) / 1000)
      const minutes = Math.floor(seconds / 60)
      const rest = seconds % 60
      const clock = minutes > 0 ? `${minutes}m ${rest < 10 ? `0${rest}` : rest}s` : `${seconds}s`
      const reason = typeof cooldown.message === 'string' && cooldown.message ? cooldown.message : cooldown.reason
      return typeof reason === 'string' && reason ? `${clock} · ${reason}` : clock
    }

    /** Host payload -> `{ generatedAt, providers }` in call-priority order. */
    function normalizeProviders(payload) {
      if (!payload || payload.ok !== true || !Array.isArray(payload.providers)) throw new Error('bad-payload')
      const providers = payload.providers
        .filter((provider) => provider && typeof provider.id === 'string' && provider.id.length > 0)
        .sort((left, right) => {
          const leftRank = providerNum(left.rank)
          const rightRank = providerNum(right.rank)
          return (leftRank === null ? Number.MAX_SAFE_INTEGER : leftRank) - (rightRank === null ? Number.MAX_SAFE_INTEGER : rightRank)
        })
      const generatedAt = providerNum(payload.generatedAt)
      return { generatedAt: generatedAt === null ? Date.now() : generatedAt, providers }
    }

    /** Rebuild the provider list in the given id order (optimistic reorder). */
    function orderProviderList(providers, orderIds) {
      const byId = new Map(providers.map((provider) => [provider.id, provider]))
      const next = []
      for (const id of orderIds) {
        const provider = byId.get(id)
        if (provider === undefined) continue
        next.push(provider)
        byId.delete(id)
      }
      for (const provider of providers) if (byId.has(provider.id)) next.push(provider)
      return next.map((provider, index) => ({ ...provider, rank: index + 1 }))
    }

    async function providerFetch(url, init) {
      const response = await fetch(url, init ?? {})
      const data = await response.json().catch(() => null)
      if (!response.ok || !data || data.ok !== true) {
        throw new Error(data && typeof data.error === 'string' ? data.error : `http-${response.status}`)
      }
      return data
    }

    const providerPost = (url, body) =>
      providerFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
        cache: 'no-store',
      })

    /** Proportional bar; an unknown ratio renders an empty track, never NaN%. */
    function ProviderBar({ ratio, tone }) {
      const known = typeof ratio === 'number' && isFinite(ratio)
      const color = tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.fillStrong
      return h(
        'div',
        { style: S.providerTrack, role: 'presentation' },
        known ? h('div', { className: 'inv-provider-fill', style: { ...S.providerFill, width: `${(ratio * 100).toFixed(2)}%`, background: color } }) : null,
      )
    }

    /**
     * Web-search provider manager: call priority (drag or arrows), live balance
     * per billing unit, cooldown countdown, per-provider enable switch and the
     * local call statistics of the selected provider.
     *
     * Balances are never polled — every provider API call is billed — so only an
     * explicit refresh hits `/refresh`.
     */
    function WebSearchProviders(props) {
      const { S, C } = props.ui ?? UI
      const t = typeof props.t === 'function' ? props.t : (key) => zh[key] ?? en[key] ?? key
      const [snapshot, setSnapshot] = React.useState(null)
      const [phase, setPhase] = React.useState('loading')
      const [failure, setFailure] = React.useState('')
      // 'read' when a GET failed (nobody asked), 'write' when a POST did.
      const [failureKind, setFailureKind] = React.useState('')
      const [selectedId, setSelectedId] = React.useState('')
      const [dragId, setDragId] = React.useState('')
      const [overId, setOverId] = React.useState('')
      const [now, setNow] = React.useState(() => Date.now())

      const providers = Array.isArray(snapshot?.providers) ? snapshot.providers : []
      const busy = phase === 'loading' || phase === 'saving' || phase === 'refreshing'

      // One read implementation, callable by the mount effect AND the refresh
      // button (C13.1: the two copies had already drifted). A read failure is
      // flagged as such: it is a status, not an alarm (C4).
      const reload = React.useCallback(async () => {
        setPhase('loading')
        setFailure('')
        setFailureKind('read')
        try {
          setSnapshot(normalizeProviders(await providerFetch(WEBSEARCH_ROUTES.state, { headers: { accept: 'application/json' }, cache: 'no-store' })))
          setFailureKind('')
          setPhase('ready')
        } catch (error) {
          setFailure(error?.message ?? String(error))
          setFailureKind('read')
          setPhase('error')
        }
      }, [])

      React.useEffect(() => {
        reload()
      }, [reload])

      // One-second tick while something is cooling down, or while a period-end
      // provider's reset countdown is still running (#510): the countdown text
      // is `resetsAt - now`, so `now` has to keep moving even with no cooldown.
      const ticking = providers.some((provider) => provider?.cooldown?.active === true || (provider?.balance?.resetKind === 'period-end' && provider?.balance?.resetsAt != null && provider.balance.resetsAt > Date.now()))
      React.useEffect(() => {
        if (!ticking) return undefined
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [ticking])

      // Keep a valid selection whenever the payload changes.
      React.useEffect(() => {
        if (!snapshot) return
        if (providers.some((provider) => provider.id === selectedId)) return
        setSelectedId(providers.length > 0 ? providers[0].id : '')
      }, [snapshot, selectedId, providers])

      const accept = (payload) => {
        setSnapshot(normalizeProviders(payload))
        setFailure('')
        setPhase('ready')
      }
      const reject = (error) => {
        setFailure(error?.message ?? String(error))
        setFailureKind('write')
        setPhase('error')
      }

      /** POST the full id array, after applying the new order optimistically. */
      const commitOrder = (nextIds) => {
        if (!snapshot || phase === 'saving') return
        const previous = snapshot
        setSnapshot({ generatedAt: previous.generatedAt, providers: orderProviderList(previous.providers, nextIds) })
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.order, { order: nextIds })
          .then(accept)
          .catch((error) => {
            setSnapshot(previous)
            reject(error)
          })
      }

      const moveBy = (id, delta) => {
        const ids = providers.map((provider) => provider.id)
        const from = ids.indexOf(id)
        const to = from + delta
        if (from < 0 || to < 0 || to >= ids.length) return
        ids.splice(from, 1)
        ids.splice(to, 0, id)
        commitOrder(ids)
      }

      const refresh = (ids) => {
        if (busy) return
        setFailure('')
        setPhase('refreshing')
        providerPost(WEBSEARCH_ROUTES.refresh, ids ? { ids } : {})
          .then(accept)
          .catch(reject)
      }

      const toggleEnabled = (provider) => {
        if (!snapshot || !provider || phase === 'saving') return
        const previous = snapshot
        const enabled = provider.enabled !== true
        setSnapshot({
          generatedAt: previous.generatedAt,
          providers: previous.providers.map((row) => (row.id === provider.id ? { ...row, enabled } : row)),
        })
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.enable, { id: provider.id, enabled })
          .then(accept)
          .catch((error) => {
            setSnapshot(previous)
            reject(error)
          })
      }

      // issue-232: an auth-class cooldown lasts a day; before this the panel could
      // only show the countdown, so a fixed key meant waiting it out or editing
      // the state file by hand.
      const clearCooldown = (provider) => {
        if (!snapshot || !provider || phase === 'saving') return
        setFailure('')
        setPhase('saving')
        providerPost(WEBSEARCH_ROUTES.clearCooldown, { id: provider.id })
          .then(accept)
          .catch(reject)
      }

      const onDropRow = (event, id) => {
        event.preventDefault()
        let source = dragId
        if (!source) {
          try {
            source = event.dataTransfer.getData('text/plain')
          } catch {
            source = ''
          }
        }
        setDragId('')
        setOverId('')
        if (!source || source === id) return
        const ids = providers.map((provider) => provider.id).filter((candidate) => candidate !== source)
        const target = ids.indexOf(id)
        if (target < 0) return
        ids.splice(target, 0, source)
        commitOrder(ids)
      }

      const maxRemaining = providerMaxRemaining(providers)

      // Phase is one Notice. A read in flight is quiet; a failed read is a
      // warning, not the page's error bar: this section owns a route of its own
      // and search keeps working without it, so it must not raise the assertive
      // alert the action bars use (that bar belongs to whoever the user just
      // asked to do something). The retry button above IS the recovery.
      const status =
        phase === 'error'
          ? h(Notice, {
              t,
              tone: 'danger',
              // C4: a read nobody triggered must not interrupt; a write the user
              // started must. Same tone, different role.
              role: failureKind === 'read' ? 'status' : undefined,
              text: `${t('providerFailed')} (${failure})`,
              dismiss: failureKind === 'read' ? { label: t('retry'), onClick: reload } : undefined,
            })
          : phase === 'loading' || (failure === '' && snapshot === null)
            ? h(Notice, { t, tone: 'info', icon: false, text: t('providerLoading') })
            : phase === 'refreshing'
              ? h(Notice, { t, tone: 'info', icon: false, text: t('providerRefreshing') })
              : phase === 'saving'
                ? h(Notice, { t, tone: 'info', icon: false, text: t('providerSaving') })
                : null

      const card =
        providers.length === 0
          ? h(Card, null, h('div', { style: S.empty }, phase === 'loading' ? t('providerLoading') : t('providerNoProviders')))
          : h(
              Card,
              null,
              ...providers.map((provider, index) => {
                const tone = providerStatus(provider)
                const ratio = providerRatio(provider, maxRemaining)
                const active = provider.id === selectedId
                const isDragging = dragId === provider.id
                const isOver = overId === provider.id && dragId !== '' && dragId !== provider.id
                const upDisabled = index === 0 || phase === 'saving'
                const downDisabled = index === providers.length - 1 || phase === 'saving'
                return h(ListRow, {
                  rowKey: provider.id,
                  last: index === providers.length - 1,
                  // The row IS the drag handle and the row IS the selection: the
                  // slots are ListRow's (rank badge, main column, arrows), the
                  // drag handlers ride on the row element itself.
                  leading: h('span', { className: 'inv-badge inv-rank', style: S.providerRank }, String(index + 1)),
                  main: [
                    h(
                      'div',
                      { key: 'title', style: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), minWidth: 0 } },
                      h('span', {
                        style: { ...S.dot, background: tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.secondary },
                        title: providerStatusText(t, tone),
                      }),
                      h('span', { style: { ...S.rowTitle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, provider.label ?? provider.id),
                      provider.enabled === false ? h(Badge, { label: t('disabled') }) : null,
                    ),
                    h('span', { key: 'balance', style: S.rowSub }, `${t('providerBalance')} ${providerBalanceText(t, provider.balance)}`),
                    h(ProviderBar, { key: 'bar', ratio, tone }),
                  ],
                  trailing: h(
                    'div',
                    { style: { display: 'flex', flexDirection: 'column', gap: '2px', flexShrink: 0 } },
                    h(RowIconButton, { label: t('providerMoveUp'), icon: 'chevronUp', onClick: () => moveBy(provider.id, -1), disabled: upDisabled }),
                    h(RowIconButton, { label: t('providerMoveDown'), icon: 'chevronDown', onClick: () => moveBy(provider.id, 1), disabled: downDisabled }),
                  ),
                  draggable: true,
                  'aria-label': `${provider.label ?? provider.id} · ${t('providerRank')} ${index + 1}`,
                  title: t('providerDragHint'),
                  'aria-pressed': active ? 'true' : 'false',
                  style: {
                    cursor: 'grab',
                    ...(provider.enabled === false ? { opacity: 0.55 } : {}),
                    ...(isDragging ? { opacity: 0.45 } : {}),
                    ...(isOver ? { boxShadow: `inset 0 2px 0 ${C.accent}` } : {}),
                  },
                  onDragStart: (event) => {
                    setDragId(provider.id)
                    setOverId('')
                    try {
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', provider.id)
                    } catch {
                      // Older engines refuse dataTransfer writes; the arrows still work.
                    }
                  },
                  onDragOver: (event) => {
                    event.preventDefault()
                    if (overId !== provider.id) setOverId(provider.id)
                  },
                  onDragLeave: () => setOverId((current) => (current === provider.id ? '' : current)),
                  onDrop: (event) => onDropRow(event, provider.id),
                  onDragEnd: () => {
                    setDragId('')
                    setOverId('')
                  },
                  onClick: () => setSelectedId(provider.id),
                })
              }),
            )

      const selected = providers.find((provider) => provider.id === selectedId) ?? null
      let detail = null
      if (selected !== null) {
        const tone = providerStatus(selected)
        const ratio = providerRatio(selected, maxRemaining)
        const stats = selected.stats ?? {}
        const cooldown = selected.cooldown ?? { active: false }
        const rank = providerNum(selected.rank)
        const ratioText = typeof ratio === 'number' ? `${Math.round(ratio * 100)}%` : ''
        const balanceLabel = providerBalanceText(t, selected.balance)
        const lastUsed = typeof stats.lastUsedAt === 'string' && stats.lastUsedAt.length > 0 ? stats.lastUsedAt : t('providerNeverUsed')
        const statCell = (key, label, value) =>
          h(
            'div',
            { key, style: S.statCell },
            h('span', { style: S.statLabel }, label),
            h('span', { style: { ...S.hint, color: C.text, fontWeight: 600, overflowWrap: 'anywhere' } }, value),
          )
        detail = h(
          Card,
          { style: S.cardBody },
          h(
            'div',
            { style: S.actionRow },
            h('span', { style: S.rowTitle }, selected.label ?? selected.id),
            h(Badge, { label: selected.kind ?? '—' }),
            h(Badge, { label: providerStatusText(t, tone), tone: providerTone(tone), dot: true }),
          ),
          h(ValueRow, { label: t('providerRank') }, rank === null ? '—' : `#${rank}`),
          h(ValueRow, { label: t('providerBalance') }, ratioText ? `${balanceLabel} · ${ratioText}` : balanceLabel),
          h(ProviderBar, { ratio, tone }),
          h(ValueRow, { label: t('providerReset') }, providerResetText(t, selected.balance, selected, now)),
          h(ValueRow, { label: t('providerCooldown') }, cooldown.active === true ? providerCooldownText(cooldown, now) : '—'),
          h(ValueRow, { label: t('providerKey') }, selected.keyPresent === true ? t('providerKeyPresent') : t('providerKeyMissing')),
          h(
            'div',
            { className: 'inv-inset', style: { ...S.insetCard, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 0 } },
            statCell('calls', t('providerCalls'), String(providerNum(stats.calls) ?? 0)),
            statCell('successes', t('providerSuccesses'), String(providerNum(stats.successes) ?? 0)),
            statCell('failures', t('providerFailures'), String(providerNum(stats.failures) ?? 0)),
            statCell('aborts', t('providerAborts'), String(providerNum(stats.aborts) ?? 0)),
            statCell('lastUsed', t('providerLastUsed'), lastUsed),
          ),
          h(
            'div',
            { style: S.actionRow },
            // A provider's enabled state is a two-state toggle, so it is the Chip
            // primitive (`active` = "this row is currently off, press to enable").
            h(Chip, {
              id: 'providerToggle',
              label: selected.enabled === false ? t('providerEnable') : t('providerDisable'),
              active: selected.enabled === false,
              onClick: () => toggleEnabled(selected),
            }),
            h(Button, { label: t('providerRefreshOne'), disabled: busy, onClick: () => refresh([selected.id]) }),
            cooldown.active === true
              ? h(Button, { label: t('providerClearCooldown'), disabled: busy, onClick: () => clearCooldown(selected) })
              : null,
          ),
        )
      }

      return h(
        'div',
        { style: S.viewStack },
        // The ordering rule is the list's own caption: it explains the rows right
        // under it, and the page header's subtitle carries the balance note
        // instead of repeating these two sentences a second time.
        h(Hint, null, t('providerPriorityHint')),
        h(
          'div',
          { style: S.actionRow },
          h(Button, {
            label: phase === 'refreshing' ? t('providerRefreshing') : t('providerRefresh'),
            disabled: busy,
            onClick: () => refresh(),
          }),
          phase === 'error' && snapshot === null
            ? h(Button, { kind: 'primary', label: t('retry'), onClick: () => reload() })
            : null,
        ),
        status,
        card,
        detail,
      )
    }

    // ---- view declaration ----------------------------------------------------
    const providersView = defineView({
      id: 'providers',
      header(ctx) {
        const { t, ui } = ctx
        return { title: t('providerSection'), subtitle: h('p', { style: ui.S.subtitle }, t('providerHint')) }
      },
      toolbar() {
        return { actions: [] }
      },
      render() {
        return []
      },
    })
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
    // ---- locale: zh/en -------------------------------------------------------
    //
    // The two dictionaries keep their original source SHAPE, and the repo
    // contracts address it: four-space declarations, six-space keys, a closing
    // brace at four spaces. test/client.test.mjs locates both blocks by that
    // shape and test/locale-contract.test.mjs brace-walks them, so the comment
    // itself must not spell the declarations out — naming them here would move
    // the anchor a locator looks for.
    const zh = {
      panel: '工具管理',
      back: '返回对话',
      title: '工具管理',
      subtitle: '插件包、MCP 服务器与技能，以及每个工作区开了哪些 MCP 与技能。',
      refresh: '刷新',
      loading: '正在汇总安装信息…',
      error: '读取安装清单失败。',
      retry: '重试',
      generatedAt: '生成于',
      search: '搜索名称、描述、模块…',
      emptySearch: '没有匹配项。',
      counts: '统计',
      packages: '插件包',
      packagesHint: 'profile 声明的依赖与 bundle 清单',
      mcp: 'MCP 服务器',
      mcpHint: '由 @deepseek-ai/dsh-mcp-client 或 @deepseek-ai/dsh-mcp-manager/server 条目提供',
      skills: '技能',
      skillsHint: '磁盘扫描（含被屏蔽的桩）+ 运行时注册',
      warnings: '注意事项',
      // The in-section strip's caption: the TOTAL, not the folded remainder
      // (issue 532 F1). `warningsMore` below still counts what is left over.
      warningsCount: '注意事项 · {count} 条',
      // Notice (D4): the fold above the eighth entry says how many are left.
      warningsMore: '还有 {count} 条',
      warningsCollapse: '收起',
      orphan: '未安装',
      loaded: '已加载',
      inactive: '未激活',
      noRow: '无自身加载行',
      declaresDeps: '依赖',
      disabled: '已停用',
      shadowed: '已屏蔽',
      statusConnected: '已连接',
      statusNoTools: '无工具',
      noTools: '这个 MCP 服务器还没有暴露工具。',
      statusFailed: '失败',
      toolsCount: '个工具',
      edges: '指向的工具',
      noEdges: '未识别到工具引用',
      skillAssets: '资产',
      skillAssetRefs: '文件引用',
      skillRefMissing: '引用缺失',
      skillAssetsHint: '含 refs/ 下的附属资源',
      edgeKindTool: '注册工具',
      edgeKindMcp: 'MCP 服务',
      edgeKindCli: '外部命令',
      edgeKindScript: '脚本',
      confidenceHigh: '高可信',
      confidenceMedium: '中可信',
      confidenceLow: '低可信',
      confidenceObserved: '会话实证',
      edgeCount: '会话命中 {count} 次',
      noSkills: '没有发现技能。',
      hiddenSkillsEmpty: '技能都隐藏了。技能段的「显示已隐藏」可以把它们放出来。',
      noMcp: '没有配置 MCP 服务器。',
      noPackages: 'profile 没有声明插件。',
      showOfficial: '显示官方',
      hideOfficial: '隐藏官方',
      officialHidden: '官方条目已隐藏。',
      officialHint: '官方 = @deepseek-ai/* 插件包',
      hideSkill: '隐藏此技能',
      unhideSkill: '取消隐藏',
      showHiddenSkills: '显示已隐藏',
      hiddenSkillsHint: '显示已隐藏的技能，再点一次收起',
      wsOverview: '总览',
      wsWorkspaces: '工作区',
      // Nav-rail group headers (issue #91).
      navRailLabel: '工具管理导航',
      navGroupOverview: '概览',
      navGroupConfig: '配置',
      wsNoWorkspaces: '还没有工作区。先在侧边栏新建或打开一个目录。',
      wsUnavailable: 'workspaceRegistry 不可用，无法列出工作区。',
      wsUnavailableDir: '目录不可用',
      wsDefault: '默认工作区',
      wsNoDeclaration: '未声明 .dsh/mcp.json',
      wsInheritedDeclaration: '继承自上级目录',
      wsInvalidDeclaration: '声明无法解析',
      wsMountedAs: '挂载为',
      wsSourceCustom: '自定义目录',
      wsSourceUserDsh: '用户 ~/.dsh/skills',
      wsSourceUserAgents: '用户 ~/.agents/skills',
      wsSourceProjectDsh: '项目 .dsh/skills',
      wsSourceProjectAgents: '项目 .agents/skills',
      wsSourceBundled: '随包提供',
      wsOpen: '打开',
      wsBackToList: '工作区列表',
      wsMcpSection: 'MCP 服务器',
      wsSkillsSection: '技能',
      wsSwitchOn: '已开启',
      wsSwitchOff: '已关闭',
      wsGlobalMounted: '全局已挂载',
      wsGlobalDuplicate: '重复挂载',
      wsSameNameConflict: '与全局同名',
      wsGlobalShort: '全局',
      wsGlobalSkillsFold: '全局已可用',
      wsGlobalSkillsFoldHint: '这些技能在所有工作区都已加载，开关在总览页',
      wsGlobalNote: '对所有工作区生效',
      wsNotLinked: '非本页链接',
      wsNotLinkedNote: '手工复制，未由本页创建',
      wsGlobalSkillOn: '全局可用',
      wsGlobalSkillOnNote: '已对所有工作区生效，在总览里关闭',
      wsGlobalSkillOff: '全局已禁用',
      wsGlobalSkillOffNote: '在总览里开启后所有工作区可用',
      wsDuplicateNote: '与全局根上的同名技能重复，可移除链接',
      wsHiddenShort: '已隐藏',
      wsItemCount: '项',
      wsSearch: '搜索 MCP 与技能',
      wsSearchList: '搜索工作区',
      wsActionFailed: '操作失败',
      wsDismiss: '关闭',
      globalScope: '全局',
      projectScope: '项目',
      toggleOn: '启用',
      toggleOff: '停用',
      globalToggleFailed: '全局开关失败',
      toggleUnavailableProject: '项目级技能',
      toggleUnavailableMcp: '该条目无法持久化开关',
      // C5 (#531 t9): the badge quotes the host's own disabledReason instead of
      // guessing one. Unknown reasons fall back to the two generic sentences above.
      toggleReasonNoPatch: '本机没有可写的 patch',
      toggleReasonVaulted: '在保险库中',
      toggleReasonRuntime: '运行时注册，无磁盘文件',
      toggleReasonUnreadable: '技能文件不可读',
      toggleReasonProjectScope: '项目级技能',
      // C6: why a whole section's switches are off.
      globalToggleLocked: '本机无法持久化全局开关，本段开关已禁用',
      globalToggleLockedNoPatch: '本机没有可写的 patch，全局开关不可用',
      // C1: a refresh that failed while data was already on screen used to be silent.
      refreshFailed: '刷新失败，显示的还是上一次的数据',
      // Design review ruling 3: the diff card is the manifest DIFF, not the page.
      syncDiffTitle: '清单差异',
      restartNeeded: '下次启动生效',
      globalHint: '已启用的排在前面',
      'source_home-patch': 'home patch',
      'source_profile-patch': 'profile patch',
      registryOnly: '仅注册',
      registryOnlyNote: '停用全局挂载后，在工作区页按工作区启用',
      vaultScope: '仓库',
      vaultIn: '收进仓库',
      vaultOut: '移回全局根',
      vaultInAll: '全部收进仓库',
      vaultedNote: '仓库内技能只在启用的工作区里加载',
      vaultFailed: '仓库操作失败',
      vaultDone: '已移动 {count} 个',
      updateBadge: '可更新',
      updateCurrent: '已是最新',
      updateTo: '更新到 {version}',
      updateConfirm: '更新会推进整份插件仓库并立即重新加载，确定继续？',
      updateRunning: '正在更新…',
      updateDone: '已更新',
      updateFailed: '更新失败',
      syncView: '同步',
      syncTitle: '跨机同步',
      syncSubtitle: '从清单仓库看差异，勾哪项装哪项。发布时只上传插件/MCP/skill 清单，密钥与本机路径会被脱掉。',
      syncNotConfigured: '还没配置清单仓库。填入 owner/repo 或仓库地址，保存后再刷新。',
      syncMode: '同步方式',
      syncModeGithub: 'GitHub（直连，海外稳定）',
      syncModeGitee: 'Gitee（国内直连）',
      syncModeHttp: '自建直连（http 直链）',
      syncModeHttpHint: '填一个可直连的 http(s) 文件地址：GET 读取清单，PUT 发布清单（Bearer token 鉴权）。',
      syncRepo: '清单仓库',
      syncRepoPlaceholder: 'owner/repo 或 https://github.com/owner/repo',
      syncRepoPlaceholderHttp: 'http://服务器地址/manifests/dsh-manifest.json',
      syncRepoUrl: '插件仓库地址（可选）',
      syncRepoUrlPlaceholder: 'https://gitee.com/you/DSH-plugins.git（新机器自动克隆用）',
      syncRef: '分支',
      syncPath: '清单文件路径',
      syncToken: 'GitHub token',
      syncTokenSet: '已保存（不会回显）',
      syncTokenPlaceholder: '粘贴一个有 contents:write 权限的 token',
      syncTokenHint: '只用来写清单仓库，存在 $DSH_HOME/plugin-sync.json，不会被发布。',
      syncSave: '保存配置',
      syncSaved: '配置已保存',
      syncRefresh: '读取清单',
      syncCanPublish: '可发布',
      syncCanPull: '可拉取',
      syncNo: '不可用',
      syncFleet: '舰队清单：{count} 台机器 · 本机 {machine}',
      syncFleetSelf: '本机清单（舰队格式升级将在下次发布时完成）',
      syncStatusMissing: '缺失',
      syncStatusOutdated: '版本不同',
      syncStatusBlocked: '本机不适用',
      syncStatusDisabled: '已停用',
      syncStatusCurrent: '已一致',
      syncStatusLocalOnly: '本机独有',
      syncStatusSkip: '跳过',
      syncSelectAll: '全选可装项',
      syncClearAll: '清空',
      syncInstall: '安装选中',
      syncInstalling: '正在安装…',
      syncInstalled: '已安装 {count} 项',
      syncPublish: '发布本机清单（合并入舰队）',
      syncPublishing: '正在发布…',
      syncPublished: '已发布',
      syncPublishUnchanged: '内容没变，未产生提交',
      syncPreview: '预览清单',
      syncPreviewTitle: '将发布的内容',
      syncPreviewRedacted: '脱敏报告',
      syncPreviewError: '仓库地址无法解析',
      syncPreviewSecrets: '密钥 {count} 处',
      syncPreviewPaths: '本机路径 {count} 处',
      syncKindPlugin: '插件',
      syncKindMcp: 'MCP',
      syncKindSkill: '技能',
      syncRequires: '需要',
      syncNothingSelected: '先勾选要装的项。',
      syncEmpty: '清单里没有可同步的项。',
      syncErrorTitle: '同步出错',
      syncFetchError: '上次拉取失败',
      // Live sections: web-search providers and the injected prompt text.
      liveSettings: '实时设置',
      providerHint: '余额按各家接口返回的单位显示，接口没有余额字段时给出中性提示。',
      providerPriorityHint: '顺序即调用优先级：排在最上面的提供方最先被调用，额度耗尽或报错时自动切到下一家。',
      providerSection: 'Web 搜索提供方',
      providerRank: '优先级',
      providerRefresh: '刷新余额',
      providerRefreshing: '正在刷新余额…',
      providerLoading: '正在读取提供方状态…',
      providerSaving: '正在保存顺序…',
      providerFailed: '操作失败',
      providerNoProviders: '还没有可用的提供方，请检查 providers.json 配置。',
      providerUnknownBalance: '未提供余额接口',
      providerBalanceFailed: '余额读取失败',
      providerEnable: '启用',
      providerDisable: '停用',
      providerCalls: '调用次数',
      providerSuccesses: '成功',
      providerFailures: '失败',
      providerAborts: '中止',
      providerLastUsed: '最近调用',
      providerNeverUsed: '从未调用',
      providerCooldown: '冷却中',
      providerKey: '密钥',
      providerKeyPresent: '已配置密钥',
      providerKeyMissing: '未配置密钥',
      providerBalance: '余额',
      providerStatusOk: '正常',
      providerStatusCooldown: '冷却',
      providerStatusUnknown: '未知',
      providerMoveUp: '上移，提高优先级',
      providerMoveDown: '下移，降低优先级',
      providerDragHint: '也可以拖动条目调整顺序',
      providerRefreshOne: '只刷新这一家',
      providerClearCooldown: '解除冷却',
      providerReset: '重置',
      providerResetMonthlyFirst: '每月 1 日重置',
      providerResetMonthlyAllowance: '每月免费额度恢复（付费额度不重置）',
      providerResetNone: '不按月重置',
      providerResetNext: '下次',
      providerResetUnknown: '未知，先刷新余额',
      providerResetInDays: '天',
      providerResetInHours: '小时',
      providerResetInMinutes: '分钟',
      providerUnitCredits: '额度',
      providerUnitUsd: '美元',
      providerUnitRequests: '次',
      providerUnitTokens: 'tokens',
      providerUnitPercent: '%',
      providerUnitUnknown: '单位未知',
      promptSection: '提示词注入',
      promptDescription: '这段文字会注入到所有 Agent 的系统提示词里。保存后，新的模型请求立即使用更新后的文本。',
      promptPlaceholder: '在此输入要注入系统提示词的内容…',
      promptConfirm: '保存提示词',
      promptSaving: '保存中…',
      promptSaved: '已保存，新的模型请求将使用更新后的提示词。',
      promptLoading: '正在读取当前注入文本…',
      promptErrorLoad: '读取当前注入文本失败，请稍后重试。',
      promptErrorSave: '保存失败，请稍后重试。',
      promptErrorEmpty: '注入文本不能为空，未提交。',
      // Credential vault (the `credential` tool's storage).
      credentialSection: '凭据保险库',
      credentialHint: '凭据以 AES-256-GCM 加密存放在 $DSH_HOME/credential-vault/，这里只显示掩码预览，明文永不回传。',
      credentialToolHint: 'AI 通过 credential 工具按名称读取凭据，每次读取明文都会记入使用日志。',
      credentialLoading: '正在读取凭据…',
      credentialSaving: '正在保存…',
      credentialError: '操作失败',
      credentialRefresh: '刷新',
      credentialNoEntries: '还没有保存的凭据。点「新增凭据」添加第一条。',
      credentialAdd: '新增凭据',
      credentialName: '名称',
      credentialNamePlaceholder: '例如 github-token、prod-server',
      credentialSlugPreview: '规范名',
      credentialService: '服务（可选）',
      credentialServicePlaceholder: 'github / openai / aliyun-ecs',
      credentialAliases: '别名（可选）',
      credentialAliasesPlaceholder: 'gh, github-token, git',
      credentialKind: '类型',
      credentialSecret: '凭据值',
      credentialSecretPlaceholder: '密码 / token / API key',
      credentialUsername: '用户名（可选）',
      credentialUrl: '地址（可选）',
      credentialNote: '备注（可选）',
      credentialSave: '保存',
      credentialCancel: '取消',
      credentialEdit: '编辑',
      credentialDelete: '删除',
      credentialConfirmDelete: '确认删除凭据',
      credentialExport: '导出',
      credentialImport: '导入',
      credentialExportTitle: '导出凭据',
      credentialExportHint: '导出文件用口令加密（至少 12 个字符），可安全放到网盘或 U 盘。它是密文，但请妥善保管。',
      credentialExportGo: '导出并下载',
      credentialExportDone: '已导出并开始下载。文件是密文，用完后建议删除。',
      credentialExportNoDownload: '导出成功，但浏览器未能触发下载，可在导出重试或联系面板维护者。',
      credentialImportTitle: '导入凭据',
      credentialImportHint: '粘贴另一台设备导出的 .dsvault 文件内容，并用导出时的口令解密。同名但内容不同的凭据会报告冲突，不会覆盖。',
      credentialImportGo: '导入',
      credentialImportContentPlaceholder: '粘贴 .dsvault 文件的 JSON 内容',
      credentialImportOverwrite: '覆盖本机同名凭据（仅限完全相同的凭据；冲突仍会报告）',
      credentialImportSummary: '导入完成：新增 {imported} 条，更新 {updated} 条，跳过 {skipped} 条，冲突 {conflicts} 条，本机较新 {stale} 条',
      credentialPassphrasePlaceholder: '口令（至少 12 个字符）',
      credentialPassphraseConfirm: '再输一遍口令',
      credentialPassphraseMismatch: '两次输入的口令不一致',
      credentialRotate: '轮换主密钥',
      credentialRotateConfirm: '确认轮换主密钥？所有凭据将重新加密，旧密钥备份为 master.key.bak。',
      credentialRotated: '已轮换主密钥，凭据已重新加密',
      credentialAudit: '使用日志',
      credentialAuditEmpty: '还没有读取记录。',
      credentialUpdatedAt: '更新于',
      credentialUpdated: '已更新',
      credentialCreated: '已创建',
      credentialDeleted: '已删除',
      credentialMasked: '掩码',
      credentialHasSecret: '已加密保存',
      credentialKindPassword: '服务器密码',
      credentialKindToken: 'Token',
      credentialKindApiKey: 'API Key',
      credentialKindSshKey: 'SSH 密钥',
      credentialKindDatabase: '数据库',
      credentialKindOther: '其他',
    }

    const en = {
      panel: 'Tools',
      back: 'Back to chat',
      title: 'Tools',
      subtitle: 'Plugin packages, MCP servers and skills — plus what each workspace has switched on.',
      refresh: 'Refresh',
      loading: 'Collecting installation data…',
      error: 'Could not read the inventory.',
      retry: 'Retry',
      generatedAt: 'Generated',
      search: 'Search names, descriptions, modules…',
      emptySearch: 'Nothing matches.',
      counts: 'Counts',
      packages: 'Plugin packages',
      packagesHint: 'Dependencies and bundles declared by the profile',
      mcp: 'MCP servers',
      mcpHint: 'Rows served by @deepseek-ai/dsh-mcp-client or @deepseek-ai/dsh-mcp-manager/server',
      skills: 'Skills',
      skillsHint: 'Disk scan (including shadowed stubs) plus runtime registrations',
      warnings: 'Notes',
      warningsCount: 'Notes · {count}',
      warningsMore: '{count} more',
      warningsCollapse: 'Show less',
      orphan: 'missing',
      loaded: 'loaded',
      inactive: 'not active',
      noRow: 'no own row',
      declaresDeps: 'dependency',
      disabled: 'disabled',
      shadowed: 'shadowed',
      statusConnected: 'connected',
      statusNoTools: 'no tools',
      noTools: 'This MCP server exposes no tools yet.',
      statusFailed: 'failed',
      toolsCount: 'tools',
      edges: 'Tools it points at',
      noEdges: 'No tool reference detected',
      skillAssets: 'assets',
      skillAssetRefs: 'file refs',
      skillRefMissing: 'missing ref',
      skillAssetsHint: 'includes files under refs/',
      edgeKindTool: 'registered tool',
      edgeKindMcp: 'MCP server',
      edgeKindCli: 'external command',
      edgeKindScript: 'script',
      confidenceHigh: 'high',
      confidenceMedium: 'medium',
      confidenceLow: 'low',
      confidenceObserved: 'session evidence',
      edgeCount: '{count} calls seen',
      noSkills: 'No skills found.',
      hiddenSkillsEmpty: 'Every skill is hidden. "Show hidden" in the skills section brings them back.',
      noMcp: 'No MCP server configured.',
      noPackages: 'The profile declares no plugins.',
      showOfficial: 'Show official',
      hideOfficial: 'Hide official',
      officialHidden: 'Official entries are hidden.',
      officialHint: 'official = @deepseek-ai/* plugin packages',
      hideSkill: 'Hide this skill',
      unhideSkill: 'Unhide',
      showHiddenSkills: 'Show hidden',
      hiddenSkillsHint: 'Reveal hidden skills; click again to fold them away',
      wsOverview: 'Overview',
      wsWorkspaces: 'Workspaces',
      wsNoWorkspaces: 'No workspaces yet. Create or open a directory from the sidebar first.',
      wsUnavailable: 'The workspaceRegistry service is unavailable, so workspaces cannot be listed.',
      wsUnavailableDir: 'directory unavailable',
      wsDefault: 'Default',
      wsNoDeclaration: 'no .dsh/mcp.json',
      wsInheritedDeclaration: 'inherited from a parent directory',
      wsInvalidDeclaration: 'declaration unreadable',
      wsMountedAs: 'mounted as',
      wsSourceCustom: 'custom dirs',
      wsSourceUserDsh: 'user ~/.dsh/skills',
      wsSourceUserAgents: 'user ~/.agents/skills',
      wsSourceProjectDsh: 'project .dsh/skills',
      wsSourceProjectAgents: 'project .agents/skills',
      wsSourceBundled: 'bundled',
      wsOpen: 'Open',
      wsBackToList: 'Workspace list',
      wsMcpSection: 'MCP servers',
      wsSkillsSection: 'Skills',
      wsSwitchOn: 'on',
      wsSwitchOff: 'off',
      wsGlobalMounted: 'mounted globally',
      wsGlobalDuplicate: 'mounted twice',
      wsSameNameConflict: 'same name as global',
      wsGlobalShort: 'global',
      wsGlobalSkillsFold: 'Available everywhere',
      wsGlobalSkillsFoldHint: 'these skills load in every workspace; the switch lives on the overview page',
      wsGlobalNote: 'applies to every workspace',
      wsNotLinked: 'not linked by this page',
      wsNotLinkedNote: 'hand-copied, not created here',
      wsGlobalSkillOn: 'global',
      wsGlobalSkillOnNote: 'on for every workspace; turn it off in the overview',
      wsGlobalSkillOff: 'disabled globally',
      wsGlobalSkillOffNote: 'enable it in the overview; it then applies to every workspace',
      wsDuplicateNote: 'duplicates the global copy; remove the link',
      wsHiddenShort: 'hidden',
      wsItemCount: 'items',
      wsSearch: 'Search MCP servers and skills',
      wsSearchList: 'Search workspaces',
      wsActionFailed: 'Action failed',
      wsDismiss: 'Dismiss',
      globalScope: 'Global',
      projectScope: 'Project',
      toggleOn: 'On',
      toggleOff: 'Off',
      globalToggleFailed: 'Global toggle failed',
      toggleUnavailableProject: 'Project skill',
      toggleUnavailableMcp: 'Not switchable',
      toggleReasonNoPatch: 'No writable patch on this machine',
      toggleReasonVaulted: 'In the vault',
      toggleReasonRuntime: 'Registered at runtime (no file)',
      toggleReasonUnreadable: 'Skill file is unreadable',
      toggleReasonProjectScope: 'Project skill',
      globalToggleLocked: 'This machine cannot persist global switches — they are disabled here',
      globalToggleLockedNoPatch: 'No writable patch on this machine, so global switches are unavailable',
      refreshFailed: 'Refresh failed — showing the previous snapshot',
      syncDiffTitle: 'Manifest diff',
      restartNeeded: 'Takes effect next start',
      globalHint: 'Enabled first',
      'source_home-patch': 'home patch',
      'source_profile-patch': 'profile patch',
      registryOnly: 'Registry only',
      registryOnlyNote: 'Not mounted; enable per workspace',
      vaultScope: 'Vault',
      vaultIn: 'Move to vault',
      vaultOut: 'Move out of vault',
      vaultInAll: 'Move all to vault',
      vaultedNote: 'Vaulted skills load only where enabled',
      vaultFailed: 'Vault action failed',
      vaultDone: 'Moved {count}',
      updateBadge: 'update available',
      updateCurrent: 'Up to date',
      updateTo: 'Update to {version}',
      updateConfirm: 'This advances the whole plugin checkout and reloads it now. Continue?',
      updateRunning: 'Updating…',
      updateDone: 'Updated',
      updateFailed: 'Update failed',
      syncView: 'Sync',
      // Nav-rail group headers (issue #91).
      navRailLabel: 'Tools navigation',
      navGroupOverview: 'Overview',
      navGroupConfig: 'Configuration',
      syncTitle: 'Cross-machine sync',
      syncSubtitle: 'Diff against the manifest repository and install only what you tick. Publishing uploads the plugin/MCP/skill list; secrets and host paths are stripped.',
      syncNotConfigured: 'No manifest repository configured yet. Enter owner/repo or a repository URL, save, then reload.',
      syncMode: 'Transport',
      syncModeGithub: 'GitHub (direct, stable abroad)',
      syncModeGitee: 'Gitee (mainland direct)',
      syncModeHttp: 'Self-hosted (http URL)',
      syncModeHttpHint: 'A directly reachable http(s) file URL: GET reads the manifest, PUT publishes it (Bearer token auth).',
      syncRepo: 'Manifest repository',
      syncRepoPlaceholder: 'owner/repo or https://github.com/owner/repo',
      syncRepoPlaceholderHttp: 'http://server/manifests/dsh-manifest.json',
      syncRepoUrl: 'Plugin repository URL (optional)',
      syncRepoUrlPlaceholder: 'https://gitee.com/you/DSH-plugins.git (auto-clone on new machines)',
      syncRef: 'Branch',
      syncPath: 'Manifest path',
      syncToken: 'GitHub token',
      syncTokenSet: 'Saved (never echoed back)',
      syncTokenPlaceholder: 'Paste a token with contents:write',
      syncTokenHint: 'Used only to write the manifest repository, stored in $DSH_HOME/plugin-sync.json, never published.',
      syncSave: 'Save configuration',
      syncSaved: 'Configuration saved',
      syncRefresh: 'Read manifest',
      syncCanPublish: 'Can publish',
      syncCanPull: 'Can pull',
      syncNo: 'unavailable',
      syncFleet: 'Fleet manifest: {count} machines · this machine {machine}',
      syncFleetSelf: 'Local manifest (fleet format migrates on next publish)',
      syncStatusMissing: 'Missing',
      syncStatusOutdated: 'Version differs',
      syncStatusBlocked: 'Not usable here',
      syncStatusDisabled: 'Disabled',
      syncStatusCurrent: 'Up to date',
      syncStatusLocalOnly: 'Local only',
      syncStatusSkip: 'Skipped',
      syncSelectAll: 'Select all installable',
      syncClearAll: 'Clear',
      syncInstall: 'Install selected',
      syncInstalling: 'Installing…',
      syncInstalled: 'Installed {count}',
      syncPublish: 'Publish (merge into fleet)',
      syncPublishing: 'Publishing…',
      syncPublished: 'Published',
      syncPublishUnchanged: 'No change, no commit created',
      syncPreview: 'Preview manifest',
      syncPreviewTitle: 'What would be published',
      syncPreviewRedacted: 'Redaction report',
      syncPreviewError: 'Repository could not be resolved',
      syncPreviewSecrets: '{count} secret(s)',
      syncPreviewPaths: '{count} host path(s)',
      syncKindPlugin: 'Plugin',
      syncKindMcp: 'MCP',
      syncKindSkill: 'Skill',
      syncRequires: 'needs',
      syncNothingSelected: 'Tick something first.',
      syncEmpty: 'The manifest has nothing to sync.',
      syncFetchError: 'Last pull failed',
      syncErrorTitle: 'Sync error',
      // Live sections: web-search providers and the injected prompt text.
      liveSettings: 'Live settings',
      providerHint: 'Balances use the unit each provider API reports; APIs without a balance field get a neutral hint.',
      providerPriorityHint: 'Order is call priority: the top provider is called first, and exhausted quota or errors fail over to the next one.',
      providerSection: 'Web search providers',
      providerRank: 'Priority',
      providerRefresh: 'Refresh balances',
      providerRefreshing: 'Refreshing balances…',
      providerLoading: 'Loading provider state…',
      providerSaving: 'Saving order…',
      providerFailed: 'Operation failed',
      providerNoProviders: 'No providers available. Check the providers.json config.',
      providerUnknownBalance: 'No balance API',
      providerBalanceFailed: 'Balance read failed',
      providerEnable: 'Enable',
      providerDisable: 'Disable',
      providerCalls: 'Calls',
      providerSuccesses: 'Successes',
      providerFailures: 'Failures',
      providerAborts: 'Aborts',
      providerLastUsed: 'Last used',
      providerNeverUsed: 'Never called',
      providerCooldown: 'Cooling down',
      providerKey: 'API key',
      providerKeyPresent: 'Key configured',
      providerKeyMissing: 'No key configured',
      providerBalance: 'Balance',
      providerStatusOk: 'OK',
      providerStatusCooldown: 'Cooling down',
      providerStatusUnknown: 'Unknown',
      providerMoveUp: 'Move up (higher priority)',
      providerMoveDown: 'Move down (lower priority)',
      providerDragHint: 'You can also drag rows to reorder',
      providerRefreshOne: 'Refresh this provider only',
      providerClearCooldown: 'Clear cooldown',
      providerReset: 'Resets',
      providerResetMonthlyFirst: 'Resets on the 1st of each month',
      providerResetMonthlyAllowance: 'Monthly free allowance renews (paid credits do not)',
      providerResetNone: 'Does not reset monthly',
      providerResetNext: 'next',
      providerResetUnknown: 'Unknown — refresh the balance first',
      providerResetInDays: 'd',
      providerResetInHours: 'h',
      providerResetInMinutes: 'm',
      providerUnitCredits: 'credits',
      providerUnitUsd: 'USD',
      providerUnitRequests: 'requests',
      providerUnitTokens: 'tokens',
      providerUnitPercent: '%',
      providerUnitUnknown: 'unknown unit',
      promptSection: 'Prompt injection',
      promptDescription: 'This text is injected into every agent system prompt. After saving, new model requests use the updated text.',
      promptPlaceholder: 'Enter the text to inject into the system prompt…',
      promptConfirm: 'Save prompt',
      promptSaving: 'Saving…',
      promptSaved: 'Saved. New model requests will use the updated prompt.',
      promptLoading: 'Loading the current injected text…',
      promptErrorLoad: 'Could not load the current injected text. Please retry.',
      promptErrorSave: 'Could not save. Please retry.',
      promptErrorEmpty: 'The injected text must not be empty; nothing was submitted.',
      // Credential vault (the `credential` tool's storage).
      credentialSection: 'Credential vault',
      credentialHint: 'Credentials are stored AES-256-GCM encrypted under $DSH_HOME/credential-vault/. Only masked previews are shown here; plaintext never comes back.',
      credentialToolHint: 'The model reads credentials by name through the `credential` tool; every plaintext reveal is written to the audit log.',
      credentialLoading: 'Loading credentials…',
      credentialSaving: 'Saving…',
      credentialError: 'Operation failed',
      credentialRefresh: 'Refresh',
      credentialNoEntries: 'No credentials yet. Click "Add credential" to create the first one.',
      credentialAdd: 'Add credential',
      credentialName: 'Name',
      credentialNamePlaceholder: 'e.g. github-token, prod-server',
      credentialSlugPreview: 'Normalized name',
      credentialService: 'Service (optional)',
      credentialServicePlaceholder: 'github / openai / aliyun-ecs',
      credentialAliases: 'Aliases (optional)',
      credentialAliasesPlaceholder: 'gh, github-token, git',
      credentialKind: 'Kind',
      credentialSecret: 'Secret',
      credentialSecretPlaceholder: 'password / token / API key',
      credentialUsername: 'Username (optional)',
      credentialUrl: 'URL (optional)',
      credentialNote: 'Note (optional)',
      credentialSave: 'Save',
      credentialCancel: 'Cancel',
      credentialEdit: 'Edit',
      credentialDelete: 'Delete',
      credentialConfirmDelete: 'Delete credential',
      credentialExport: 'Export',
      credentialImport: 'Import',
      credentialExportTitle: 'Export credentials',
      credentialExportHint: 'The export file is encrypted with a passphrase (at least 12 characters) and is safe for cloud drives or USB sticks. It is ciphertext — still keep it safe.',
      credentialExportGo: 'Export and download',
      credentialExportDone: 'Exported; the download has started. The file is ciphertext, but delete it once you are done.',
      credentialExportNoDownload: 'Export succeeded, but the browser could not trigger the download. Try exporting again.',
      credentialImportTitle: 'Import credentials',
      credentialImportHint: 'Paste the contents of a .dsvault file exported on another device and decrypt it with the export passphrase. Credentials that share a name but differ in content are reported as conflicts, never overwritten.',
      credentialImportGo: 'Import',
      credentialImportContentPlaceholder: 'Paste the JSON contents of a .dsvault file',
      credentialImportOverwrite: 'Overwrite local credentials with the same name (only exact matches; conflicts are still reported)',
      credentialImportSummary: 'Import finished: {imported} imported, {updated} updated, {skipped} skipped, {conflicts} conflicts, {stale} locally newer',
      credentialPassphrasePlaceholder: 'Passphrase (at least 12 characters)',
      credentialPassphraseConfirm: 'Repeat the passphrase',
      credentialPassphraseMismatch: 'The two passphrases do not match',
      credentialRotate: 'Rotate master key',
      credentialRotateConfirm: 'Rotate the master key? Every entry is re-encrypted; the old key is kept as master.key.bak.',
      credentialRotated: 'Master key rotated, entries re-encrypted',
      credentialAudit: 'Audit log',
      credentialAuditEmpty: 'No reads recorded yet.',
      credentialUpdatedAt: 'Updated',
      credentialUpdated: 'Updated',
      credentialCreated: 'Created',
      credentialDeleted: 'Deleted',
      credentialMasked: 'masked',
      credentialHasSecret: 'Encrypted',
      credentialKindPassword: 'Server password',
      credentialKindToken: 'Token',
      credentialKindApiKey: 'API key',
      credentialKindSshKey: 'SSH key',
      credentialKindDatabase: 'Database',
      credentialKindOther: 'Other',
    }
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
