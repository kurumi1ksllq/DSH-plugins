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
        padding: `${space(SPACE.xs)} ${space(SPACE.xl)} ${space(SPACE.xxl)}`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      },
      // `paddingBottom` is 0 on purpose: the hero's bottom edge and the controls'
      // top padding were both "the gap after the title", and their sum (2 + 16)
      // made the first band 12px instead of the 16px rhythm.
      hero: { display: 'flex', flexDirection: 'column', gap: space(SPACE.sm), padding: `${space(SPACE.lg)} 0 0`, flexShrink: 0 },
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
      toolbarGroup: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexWrap: 'wrap', flexShrink: 1, minWidth: 0 },
      toolbarEnd: { display: 'flex', alignItems: 'center', gap: space(SPACE.sm), flexShrink: 0, marginLeft: 'auto' },
      // Left navigation rail (issue #91): a glass pane floating beside the
      // content column. Groups are caption-styled headers, the active item is
      // the inverted pill (the only selected treatment that survives the accent
      // token inverting between themes).
      rail: {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        width: '204px',
        flexShrink: 0,
        padding: '10px',
        boxSizing: 'border-box',
        overflowY: 'auto',
      },
      railGroup: { ...T.captionStrong, color: C.secondary, padding: '14px 10px 4px' },
      railItem: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        minHeight: '36px',
        // 36px tall inside a 22px-cornered rail: at 12px the arc filled the whole
        // left/right edge and read as a leaf, next to the rail's own 22px corner.
        // 8px is the same arc-to-height ratio as a chip (12px on 32px), so the
        // tabs and the rail now read as one family.
        padding: '0 10px',
        border: 'none',
        color: C.secondary,
        fontSize: '13.5px',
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
      stamp: { ...T.caption, color: C.secondary, marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' },
      searchWrap: {
        display: 'flex',
        alignItems: 'center',
        gap: space(SPACE.sm),
        height: '40px',
        padding: `0 ${space(SPACE.md)}`,
        boxSizing: 'border-box',
        flexShrink: 0,
        // One rhythm step above the toolbar row (SPACE.lg == --inv-rhythm).
        marginTop: space(SPACE.lg),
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
        gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))',
        gap: 0,
        flexShrink: 0,
      },
      statCell: { display: 'flex', flexDirection: 'column', gap: '2px', padding: `${space(SPACE.md)} ${space(SPACE.lg)}`, flexShrink: 0 },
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
        // The group separator. `.inv-section` no longer adds a second, wrapper
        // margin on top of this one — that stacking (16 + 16) is what read as
        // 32px between sections while the bar-to-pane gap was 8px.
        marginTop: space(SPACE.lg),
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
        flexShrink: 0,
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
        minHeight: '44px',
        padding: `10px ${space(SPACE.lg)}`,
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
      rowMain: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 0', minWidth: 0 },
      rowTitle: { ...T.rowTitle, wordBreak: 'break-word', textWrap: 'pretty' },
      rowTitleMono: { ...T.rowTitle, fontFamily: FONT_MONO, fontSize: '14px', wordBreak: 'break-all' },
      rowSub: { ...T.caption, color: C.secondary, wordBreak: 'break-word', textWrap: 'pretty' },
      rowMono: { ...T.mono, color: C.secondary, wordBreak: 'break-all' },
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
        boxShadow: '0 1px 2px rgba(0,0,0,0.2), 0 3px 8px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
      },
      chevronMuted: { color: C.secondary },
      listRow: { cursor: 'pointer' },
      subRow: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 },
      edgeList: {
        margin: '4px 0 0',
        padding: '8px 10px',
        listStyle: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        background: C.fill,
        width: '100%',
        boxSizing: 'border-box',
      },
      edge: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', fontSize: '12.5px' },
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
        border: '1px solid transparent',
        boxSizing: 'border-box',
        fontSize: '13px',
        fontWeight: 600,
        padding: `${space(SPACE.sm)} ${space(SPACE.lg)}`,
        minHeight: '32px',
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
      noticeList: { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: space(SPACE.xs) },
      noticeItem: { overflowWrap: 'anywhere' },
      /** The inline one-liner (form status, "saved", "loading"): same type, no box. */
      noticeInline: { ...T.caption, color: C.secondary },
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
      rowActions: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '6px 16px 2px', flexShrink: 0 },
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
.inv-page {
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
  /* Rail tabs: ONE radius with the rail they sit in. Measured at 1.25× on the
     real render, an 8px tab inside a 22px rail produced two different arcs in one
     30px-wide column — the user sees "the left panel is not unified". The tab and
     the rail now share the container arc, so the rail reads as one pane with
     rounded contents rather than a pane full of different corners. */
  --inv-radius-tab: var(--inv-radius-container);
  /* A card that sits directly under a 12px control (a section header) takes the
     control radius: two different arcs stacked 4px apart read as a bug, not as
     hierarchy. */
  --inv-radius-panel: var(--inv-radius-bar);

  --inv-text: #f2f4f7;
  --inv-text-muted: #9aa3ad;
  --inv-focus: var(--dsw-alias-button-info-fill, #4176e6);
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

   There is now ONE body recipe (.inv-body, applied by the shared selector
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
/* The shared body. Applied by class, so anything that adds .inv-body is the
   same material — see the note above. */
.inv-body {
  background: var(--inv-body-bg);
  box-shadow: var(--inv-body-shadow);
}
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
.inv-btn, .inv-seg-btn, .inv-chip, .inv-ctrl, .inv-search-wrap,
.inv-rail-item, .inv-section-head, .inv-fold-header, .inv-toast, .inv-notice,
.inv-field, .inv-badge {
  border-radius: var(--inv-radius-control);
}
/* A rail tab is a compact control too, but 36px tall inside a 22px rail: it takes
   the tab token (see --inv-radius-tab) so the arc stays proportional. */
.inv-rail-item { border-radius: var(--inv-radius-tab); }
.inv-chip {
  /* Trim + colour only: the body is the shared recipe above. */
  border: 1px solid var(--inv-glass-edge);
  color: var(--dsw-alias-label-primary, #1f2328);
}
.inv-chip-on {
  background: var(--inv-focus);
  border-color: var(--inv-focus);
  color: #ffffff;
  font-weight: 600;
  box-shadow:
    inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.5),
    inset -1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.28),
    inset 0 0 2px rgba(0, 0, 0, 0.35),
    0 2px 8px -1px color-mix(in srgb, var(--inv-focus) 60%, transparent);
}
.inv-primary {
  background: var(--inv-focus);
  color: #ffffff;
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
  box-shadow:
    inset 0 1px 0 var(--inv-knob-rim),
    0 1px 2px var(--inv-knob-shadow),
    0 3px 8px -2px var(--inv-knob-shadow) !important;
}
.inv-switch > span { transform: translateX(var(--inv-x, 0px)); transition: transform 260ms cubic-bezier(0.16, 1, 0.3, 1); }
.inv-switch:active:enabled > span { transform: translateX(var(--inv-x, 0px)) scale(0.94); }

/* Focus rings -----------------------------------------------------------
   The ring follows each control's own shape (999px pill, 10px rail item, 12px
   button) because it decorates the element instead of redrawing the box
   (WCAG 2.2 SC 2.4.13 Focus Appearance). */
.inv-btn:focus-visible, .inv-seg-btn:focus-visible, .inv-chip:focus-visible,
.inv-primary:focus-visible, .inv-link:focus-visible, .inv-ctrl:focus-visible,
.inv-rail-item:focus-visible, .inv-switch:focus-visible,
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
  background: var(--inv-body-bg-hover);
  color: var(--inv-text);
  box-shadow:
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
@keyframes inv-section-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.inv-chev { display: inline-flex; }
/* A fold header is a row inside a card, so it wears the shared body at the
   card's own radius instead of a rounded-10px button shape. */
.inv-fold-header { border-radius: var(--inv-radius-control); }
@media (hover: hover) {
  .inv-fold-header:hover { background: var(--inv-body-bg-hover); box-shadow: var(--inv-body-shadow-hover); }
}

/* A section is ONE group: a bar and its pane, SPACE.sm apart. The wrapper adds
   NO spacing of its own — the bar carries the group separator (S.sectionHead's
   marginTop = SPACE.lg), so "between groups" is defined exactly once.

   History: the wrapper used to add --inv-rhythm (16px) *and* the bar carried an
   inline marginTop of 16px. The two do not collapse (a flex container's child
   margins never do), so sections were 32px apart while the bar-to-pane gap was
   forced to 8px by an !important override — two definitions of the same gap,
   and the visible symptom was a bar floating away from its own panel. */
.inv-section {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.inv-section-body { margin-block-start: var(--inv-space-sm); }

/* Section header ---------------------------------------------------------
   The complaint this pass started from: on the page it read as a "glass bar"
   but not as liquid glass, because it carried a hand-made third recipe. It now
   wears the SAME body as every chip and button — one diagonal catchlight, one
   inner edge, one drop — at full width. Nothing is special-cased any more. */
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
  /* Same body, tinted: the danger colour rides in the fill, the rims and the
     shadow are the shared ones (only the drop grows, because it floats). */
  background: color-mix(in srgb, var(--inv-danger) 22%, rgba(20, 22, 28, 0.86));
  border: 1px solid color-mix(in srgb, var(--inv-danger) 26%, transparent);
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
