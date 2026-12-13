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
