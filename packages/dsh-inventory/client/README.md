# client/ — source parts of the browser half

`client.js` is BUILT from these parts by `scripts/build-inventory-client.mjs`
(repo root). Do not edit `packages/dsh-inventory/client.js` by hand; edit the
parts and rebuild:

```bash
node scripts/build-inventory-client.mjs          # rewrite client.js
node scripts/build-inventory-client.mjs --check  # fail if it is stale (CI/tests)
```

Order and membership come from `scripts/client-parts.mjs`, which the build and
`test/client-build.test.mjs` both use — one algorithm, two callers, so a part
can never be ordered one way by the build and another way by the test.

## The tree

A part is `<NN>-<name>.js`, or `<NN>-<group>/<NN>-<name>.js` (one level of
grouping). Sort key: group prefix, then file prefix; a flat part sorts after the
grouped parts that share its prefix, so `99-tail.js` always closes the artifact.
Every `.js` under `client/` must be a part — a stray file stops the build
instead of being silently dropped.

```
00-runtime/00-runtime.js        loader opener, routes, hidden-skills storage, activate()
10-design/00-tokens.js          C colours · T type ramp · SPACE · RADIUS · MOTION · WIDTH
10-design/10-styles.js          the inline geometry (S) and the one stylesheet (STYLES)
10-design/20-primitives.js      the control kit + UI (the design layer as one object)
10-design/30-model.js           pure functions over the snapshot payload
20-shell/10-rail.js             navigation rail
20-shell/20-panel.js            the frame: state, host actions, scroll host, toolbar render
20-shell/30-view-contract.js    defineView / viewOf — the view contract
30-views/10-overview.js         the three sections (packages / MCP / skills)
30-views/20-workspaces.js       workspace list + one workspace's detail
30-views/30-sync.js             cross-machine sync
30-views/40-vault.js            credential vault
30-views/50-providers.js        web-search providers
30-views/60-prompt.js           prompt injection
30-views/70-update.js           the Plugins-page update badge/action
90-locale/10-locale.js          zh / en dictionaries
99-boot/10-apply.js             apply(ctx): dictionaries, stylesheet, slots
99-tail.js                      return { name, inject, apply, __testHooks }
```

### Two rules that are load-bearing

1. **Evaluation order.** `C` (and `T`) must exist before `S`: the `S` object
   literal reads `C.text`, so a wrong order silently drains every colour.
   `00-runtime` → `10-design/00-tokens` → `10-design/10-styles` → the rest.
2. **The dictionaries keep their source shape.** Four-space declarations,
   six-space keys, a closing brace at four spaces. `test/client.test.mjs` finds
   both blocks by that shape and `test/locale-contract.test.mjs` brace-walks
   them — so do not spell the declarations out in a comment either.

## The view contract

A view is one module in `30-views/` that declares `header(ctx)`,
`toolbar(ctx) -> { actions, search?, stats? }` and `render(ctx)`. The shell
renders exactly the `actions` the current view returned and holds no chip of its
own, which is what makes "a control only exists where a view asked for it" a
structural property rather than a convention. `20-shell/30-view-contract.js`
documents the full signature (`ActionSpec`, `ctx`, and the rules a view keeps:
no cross-view references, design layer through `ui`, state through `hidden` /
`state`).

## Headless verification harness

`node scripts/ui-harness.mjs` serves the committed `client.js` plus a snapshot
fixture, mounts the panel in **headless** Chromium (never a visible window),
clicks by selector, and writes a PNG to `.tmp/shots/`.

```bash
node scripts/ui-harness.mjs                                  # overview → .tmp/shots/global.png
node scripts/ui-harness.mjs --view 'Web 搜索提供方' --out .tmp/shots/providers.png
node scripts/ui-harness.mjs --click '[data-action="official"]' --json
node scripts/ui-harness.mjs --fixture .tmp/fixtures/inventory-snapshot.json
```

It prints the mounted actions (`data-action`), the section heads, the class
count and the page/scroll heights, so a run is evidence, not just a picture.

**React/ReactDOM.** The package has no runtime dependency on either (the host
provides `require('react')`) and the repo's `node_modules` only carries
`react@18.3.1` with no `react-dom`. The harness therefore reuses the installed
DSH app's own pair from `resources/app.asar`
(`@deepseek-ai/dsh-client-ui-react/lib/client.react*.js`), extracted once into
`.tmp/harness/react/` and loaded through the host's real module-loader protocol
(`window.__ModuleLoader__.load({ id, chunk, deps, factory, provides })`) — the
same contract the GUI runs, not a mock of React. Set `DSH_APP_ASAR` if the app
is installed elsewhere, `DSH_HARNESS_BROWSER` to choose the Chromium binary.

Fallback if no asar is reachable: drop a matching
`react.development.js` + `react-dom.development.js` into
`.tmp/harness/vendor/`; the loader shim prefers that directory when it exists.

The live `GET /inventory/snapshot` needs the GUI's session token (it answers
401 without it), so the harness ships a hand-built fixture that exercises every
section. A real payload dropped at `.tmp/fixtures/inventory-snapshot.json` (or
passed with `--fixture`) is used instead.
