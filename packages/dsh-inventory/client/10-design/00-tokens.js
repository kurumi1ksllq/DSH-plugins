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
