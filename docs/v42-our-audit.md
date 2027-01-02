# v4.2 Our-Site Audit — Smoothness + Parity Gaps (code reading, 2027-01-02)

Scope: v4.1 as in working tree (`index.html` 112 lines, `assets/app.js` 1157,
`assets/tools.js` 3997, `assets/charts.js` 973, `assets/styles.css` 597,
`assets/api.js` 1191, `assets/exchanges.js` 718). Analysis only, no code changed.
`docs/reference-full-capture.md` did not exist during this audit, so diffs vs
reference use `docs/parity-checklist.md` + `docs/reference-capture.md` knowledge
only; token tables below are formatted for direct diffing when the capture lands.

**Headline:** Faizan is right about the hero. The voxel terrain is a **single
static canvas painting — it never animates at all.** There is no rAF loop, no
wave, no parallax, no interpolation anywhere in the hero. Everything live on
the homepage updates as a **jump-cut every 2.5s** (bars, ladder, KPIs, balance
bar), and several CSS transitions that look like they should smooth those
updates **can never run** because the DOM nodes are destroyed and recreated
each tick. That combination — frozen background + teleporting foreground — is
exactly what reads as "not smooth" next to a continuously-animated reference.

---

## 1. Hero / background smoothness (top priority)

### 1.1 Voxel terrain: how it is rendered

- DOM: `<canvas class="hero-terrain">` + `<div class="hero-shade">` gradient
  overlay, both absolute inset-0 inside `.hero` (`assets/app.js:229-231`,
  `assets/styles.css:470-476`). Mask-image fades top/bottom; opacity .95.
  Note the canvas covers the **entire hero including the live panel**
  (hero bottom = below ticker), so it is ~1000-1200px tall on desktop, not
  just behind the headline.
- Renderer: `drawTerrain()` `assets/app.js:666-718`. Plain Canvas2D, no
  WebGL, no DOM/SVG cells. Grid: `cols = max(28, round(w/34))` (≈42 cols at
  1440px, ≈28 floor on mobile), `rowsN = 15` fixed → ~630 blocks desktop,
  each drawn as 3 faces (front `fillRect`, top polygon, side polygon) =
  ~1,890 path fills per paint. Height from a ridge function (taller at
  sides + back rows) + sine noise + seeded LCG `rnd()`; palette teal/cyan/
  blue front rows, orange/amber/grey back rows (`depthK > 0.66`),
  alpha 0.38→0.83 by depth. No shadowBlur, no per-cell gradients — cheap.
- **Animation loop: none.** `draw()` is called once at mount
  (`app.js:716`), then only on window resize debounced 180ms
  (`app.js:717`). Seed is constant (`20270102`), so every redraw is
  pixel-identical. No time term in the height function, no mouse parallax,
  no scroll parallax, no data coupling. It is a wallpaper.
- DPR: capped at **1.5** (`app.js:670`) — softer than the rest of the site
  (hero depth/guide/mini-VP cap 2, charts.js uncapped) on retina; visible
  as slightly blurry block edges next to crisp text.
- Resize: canvas `width/height` reassigned on each debounced redraw →
  canvas blanks, then repaints identical image = visible flicker/pop at
  end of a resize drag; during the drag the CSS-stretched bitmap smears.
- Pause offscreen: n/a (nothing runs), but the resize listener is **never
  removed** — every `home()` mount adds another permanent window resize
  listener (`app.js:717`), each redrawing its (detached) canvas. Leak
  grows per home visit; same pattern in the `heroDepthInit` fallback
  (`app.js:959`).
- Per-frame allocations: none (no frames). One paint allocates nothing
  notable; palette arrays recreated per draw, trivial.

### 1.2 Live depth terrain (the chart inside the panel) — jump-cuts

- `drawHeroDepth()` `app.js:854-947`: Canvas2D, 50 bid + 50 ask bars
  (25+25 under 560px), each a 3-face voxel bar, log scale. Redrawn **only**
  when the 2.5s poll completes (`app.js:488`, `heroDepthTick` finally-block
  `app.js:583`) or on hover. **No interpolation/lerp between states** —
  every bar teleports to its new height every 2.5s.
- Scale instability amplifies the jump: `logMax` is recomputed from the
  current max quantity each tick (`app.js:876-879`), so one new wall
  rescales **all 100 bars** at once even if their sizes didn't change.
- Cadence is irregular: `setInterval(2500)` + `hero.busy` guard
  (`app.js:534`) means a slow fetch silently skips ticks; effective period
  = 2.5s + fetch latency, drifting. No rAF, no tween clock to hide it.
- Hover: `mousemove` → full 100-bar redraw per event, **no rAF throttle**
  (`app.js:955, 933-945`), plus `getBoundingClientRect()` and a
  `rows.filter().reduce()` allocation per event. On high-Hz mice this is
  100+ full redraws/sec competing with scroll.
- DPR cap 2 (`app.js:855`); canvas backing store only resized when width
  changes (`app.js:859`) — height-only changes (mobile URL bar) stretch.

### 1.3 The transitions that can never run (key defect class)

Each hero tick replaces innerHTML wholesale, destroying the nodes the CSS
transitions target:

| Element | CSS transition | Why it never animates |
|---|---|---|
| Balance bar `.bb-bids/.bb-asks` | `width .6s` (`styles.css:162,167`) | `bal.innerHTML = …` rebuilt every tick (`app.js:603-606`) — new node starts at final width |
| Ladder row depth bars `.ladder-row i` | `width .45s` (`styles.css:502`) | `renderLadder()` innerHTML rebuilt (`app.js:620-626`); same in mini-widget ladders |
| KPI numbers | (none defined) | `kpis.innerHTML` rebuilt (`app.js:594-601`); no flash/tween on price change |
| Ticker marquee | `tickerScroll 42s linear infinite` (`styles.css:513-516`) | `maybeTicker()` replaces track innerHTML every ≥10s (`app.js:649`) → **animation restarts from translateX(0), visible jump** of the whole strip |

So the only things that actually move smoothly on the homepage are: ticker
(between its 10s restarts), live-dot pulse, count-up stats (once), card
hovers, and meter/score bars inside tools. Everything data-driven pops.

### 1.4 Compositing cost stacked on top

- Three `backdrop-filter: blur()` layers sit over/near the terrain:
  sticky pill nav blur(16px) (`styles.css:456`), stats strip blur(8px)
  (`:482`), live panel blur(10px) (`:491`), plus modal/lock blur(5px).
  Backdrop blur over a full-bleed canvas forces expensive repaints on
  every scroll frame, worst on low-end Android. If v4.2 animates the
  terrain, these blurs become the frame-rate ceiling unless reduced —
  plan for that (smaller blur radius, or opaque panel backgrounds).
- `.hero` has `overflow:hidden` and the terrain is masked — good; no
  layout thrash in the static paint itself.

### 1.5 Ranked smoothness defects (fix order for v4.2)

1. **Terrain is static** (`app.js:666-718`) — no rAF, no time-varying
   height/alpha, no parallax. Single biggest perceived gap vs reference.
   Fix shape: rAF loop, per-block phase, height = base + sin(t·speed +
   phase)·amp with eased lerp toward target, pause via
   IntersectionObserver + `document.hidden`, DPR cap ~1.5-2, resize
   without blanking (draw to offscreen / only resize backing store when
   size actually changes), remove listener on unmount.
2. **Depth bars jump-cut + global rescale every 2.5s** (`app.js:854-879`).
   Fix: keep displayed heights, lerp toward target heights in the same
   rAF loop; smooth `logMax` (lerp or rolling percentile cap).
3. **Dead transitions from innerHTML rebuilds** (balance bar, ladder,
   §1.3). Fix: persistent nodes, update width/text in place.
4. **Ticker restart jump every ~10s** (`app.js:649`). Fix: update item
   text in place, or only rebuild when symbol set changes; keep track
   node (and its animation clock) alive.
5. **No number-change feedback** — price/KPIs swap silently. Reference-class
   terminals flash/tween; add brief color flash on change (respect
   reduced-motion).
6. **Unthrottled hover redraw** (`app.js:955`). rAF-gate mousemove.
7. **Backdrop-blur stack** (§1.4) — budget it once terrain animates.
8. **Resize flicker + listener leaks** (`app.js:717,959`; charts
   ResizeObservers never disconnected, `charts.js:296-306`).

What is already fine: no shadowBlur/per-cell gradients, seeded stable
layout, log-scale depth, `document.hidden` guards on all pollers,
`prefers-reduced-motion` CSS kill-switch (`styles.css:417-420`) + count-up
checks it (`app.js:653`) — an animated terrain must check it too.

---

## 2. Animation inventory

### CSS transitions/animations (`assets/styles.css`, all of them)

| What | Rule | Duration/easing |
|---|---|---|
| Nav links, FAQ border, inputs | color/border-color | .15s (default ease) |
| Hamburger bars | transform/opacity | .2s |
| Buttons | transform/box-shadow/filter, hover lift -1px | .15s |
| Cards | transform/border/shadow, hover lift -3px; arrow slide | .18s / .15s |
| Table rows | background | .12s |
| Balance bar, scorebar | width | .6s (scorebar cubic-bezier(.2,.7,.3,1)) — balance dead, §1.3 |
| Meter bars | width | .5s cubic-bezier(.2,.7,.3,1) |
| Ladder depth bars | width | .45s — dead, §1.3 |
| Sector progress | width | .4s |
| Filter tabs | all | .15s |
| Reveal (cards, live panel) | `rise` opacity+translateY(14px), stagger 35ms×index cap 12 (`app.js:222`) | .55s cubic-bezier(.2,.7,.3,1) both |
| Modal | `rise` | .35s same easing; backdrop itself pops (display none→grid, no fade) |
| Live dot / topstrip dot | `pulse` box-shadow ring | 2s infinite |
| Loading spinner | `spin` | .8s linear infinite |
| Ticker | `tickerScroll` translateX 0→-50%, pause on hover | 42s linear infinite |
| Page scroll | `html{scroll-behavior:smooth}` | browser default |

Not animated: mobile nav open/close (hidden toggle), FAQ `<details>`
expand, tool filter show/hide (instant, no FLIP), lock overlay, route
changes (full innerHTML swap, scroll to top), guide art canvases (static,
`app.js:720-752`, no resize redraw), hero terrain (§1).

Reveal-on-scroll: **does not exist** — `.reveal` is a load-time animation;
below-fold cards finish animating before the user scrolls to them. No
IntersectionObserver anywhere in the codebase.

Count-ups: hero stats only, `countUpStats()` `app.js:650-662`, 1100ms
cubic-out via rAF, integer rounding; skipped under reduced-motion. The
only rAF in the whole app besides this: none.

Number updates: no flash, no tween, no tabular-shift guard beyond
`font-variant-numeric: tabular-nums` (`styles.css:59`). Price changes are
silent text swaps.

### Chart redraw cadence (`charts.js` + `tools.js`)

- `charts.js` is immediate-mode Canvas2D: every draw = full clear + full
  redraw (`setup()` `charts.js:283-293` resets `cv.width` every call,
  reallocating the backing store even at same size). DPR **uncapped**
  (`charts.js:284`) — 3x phones get 9x pixels. No incremental update, no
  rAF throttle anywhere; hover (`attachHover` `charts.js:314-332`) runs
  handler + tooltip reposition per pointermove, reading `tip.offsetWidth/
  offsetHeight` after setting innerHTML = forced layout per move.
- Resize: ResizeObserver per canvas, 120ms debounce, redraw if width
  changed ≥4px (`charts.js:296-306`); observers never disconnected.
- One gradient total (`charts.js:746`, volume bars), no shadowBlur — draw
  cost itself is fine; cadence is the issue: tools re-render by replacing
  `out.innerHTML` wholesale on each refresh (58 innerHTML writes in
  tools.js), so charts, tables, scroll positions, hover and focus all
  reset per refresh. Several tools first swap in a `.loading` spinner
  (e.g. `tools.js:853,1477,1783,1902,2628…`) — i.e. refresh = blank →
  spinner → pop, the opposite of smooth. Sector screener is the exception
  (cached/progressive paint, in-place table updates).

### All setInterval pollers

Homepage (`app.js`): hero depth **2.5s** (`:488`); mini aggregated-depth
ladder **5s**, mini VP **60s**, mini RSI **60s**, timer-reaper **4s**
(`:842-852`). All skip when `document.hidden`; mini timers self-clear when
unmounted.

Tool pages: shell auto-refresh **60s** for order-flow + futures-screener
only (`app.js:1127-1128`) — note this **double-refreshes** order-flow
(tool's own 60s below) and **overrides** futures-screener's own 2/5-min
setting. In-tool `every(el, ms, fn)` (`tools.js:503-512`, hidden-tab skip,
self-clear on unmount):

| Tool | Period | Tool | Period |
|---|---|---|---|
| order-flow | 60s (`:1110`) | confluence-zones | 120s (`:3112`) |
| footprint heatmap snap | 3s (`:1735`) + full update/alerts 30s (`:1736`) | anchored-vwap | 60s (`:3180`) |
| volume-profile | 60s (`:1848`) | fibonacci | 180s (`:3282`) |
| tpo | 120s (`:2086`) | coin-report | 300s (`:3414`) |
| sector-screener | 1s ticker → 60s refresh (`:2557`) | confluence-dashboard | 120s (`:3467`) |
| rsi-screener | 2/5min selectable (`:2715`) | signals | 180s (`:3549`) |
| futures-screener | 2/5min selectable (`:2819`) | rsi-checker | 15/30/60s selectable (`:3638`) |
| trend-screener | 300s (`:2947`) | cipher-b | 120s (`:3737`) |
| position-size | none (input-driven) | | |

`api.js`/`exchanges.js`: no intervals — timeouts only (fetch abort,
reconnect backoff `exchanges.js:629`). One WebSocket: Binance liquidation
stream `wss://fstream.binance.com/ws/!forceOrder@arr` (`exchanges.js:636`).

---

## 3. Design tokens (ours, ready to diff)

Fonts loaded (`index.html:17-19`, Google Fonts, `display=swap`, no preload):
**Archivo** 500/600/700/800/900 (display), **Inter** 400-800 (UI),
**JetBrains Mono** 400-700 (numbers). Stale comment at `styles.css:1-29`
still claims Space Grotesk + cyan accent — the v4.1 layer
(`styles.css:423+`) overrides to Archivo/orange; ~170 lines of v4 rules are
partially dead (e.g. `.topstrip`, `.hero h1 .hl` unused in markup).

| Token | Value | | Token | Value |
|---|---|---|---|---|
| --bg | #030507 | | --accent | #ff6a00 |
| --bg2 | #070a0f | | --accent2 | #ff8a2a |
| --panel | #0a0d12 | | --amber | #f5b544 |
| --panel2 | #0d1118 | | --green/--pos/--buy-green | #16c784 |
| --panel3 | #121722 | | --red/--neg | #f6465d |
| --line | #1b2029 | | --sell-purple | #a855f7 |
| --line2 | #2a303c | | --radius / --radius-s | 16px / 11px |
| --text | #f4f1ea | | --shadow | 0 18px 44px rgba(0,0,0,.45) |
| --muted | #a7adb8 | | --wrap (container) | 1400px, padding 32px (16px ≤760) |
| --faint | #7c8594 | | body font-size/line-height | 15.5px / 1.58 |

Type scale: hero h1 clamp(42,6.4vw,92) Archivo 900 uppercase lh .98
(outline line via -webkit-text-stroke 2px, orange line); section h2
clamp(27,3.6vw,40) 800; tool h1 clamp(28,4vw,40); card h3 17.5 (tools grid
15.5); lead 16.5 muted; body 15.5; table 13.5 (sector 12.5); mono labels
10.5-11 uppercase ls .12-.18em; pills 11 mono uppercase; stat b 24 mono
(hero strip) / 30 display (tool stat-strip 19 mono); KPI b clamp(16,1.6vw,21)
mono; hero big-price 21 mono. Buttons pill radius 999 (v4.1), padding
12/22, small 8/15 r9. Cards r16 (tools grid r14, padding 16), panels r20,
live panel r18, nav pill r999 h58, inputs r10 padding 9/13.
Spacing: section 44px top (v4.1; 40 ≤760), grid gaps 12-18, hero top 64
(44 mobile). Charts: h340, .tall 400, .small 210 (≤760: 290/320; ≤560:
250/280/185).
Breakpoints: 1180 / 1020 (nav→hamburger) / 900 / 760 / 640 / 560, defined
in three separate blocks (`styles.css:366-420, 559-585, 590-597`) with
overlapping overrides — order-dependent, fragile to edit.
Hardcoded non-token colors remain in canvas code (terrain palettes
`app.js:683-684`, depth bars `app.js:898-900`, mini-VP `app.js:806-807`,
guide art) and assorted rgba() in CSS — token diff vs reference will miss
these unless captured separately.

---

## 4. Page inventory

### Home (`#/`, `app.js:226-489`), sections in order
1. Floating pill nav (logo `fft.` + name, Tools/Order flow/How it
   works/Partner/Guides/FAQ, Log in, Get started, hamburger ≤1020)
2. Hero: eyebrow pill, 3-line uppercase headline, sub w/ inline tool
   links, CTAs, 5-stat strip (partner / 17 tools / 7 exchanges / coins
   mapped count-up / $0), live panel (pair+venue+mode pill, 7 KPIs,
   depth-terrain canvas + readout + balance bar, 12-row ladder w/ Mid,
   10-coin ticker, 2.5s note)
3. `#tools` — filter tabs (All/Free/Order flow/Screeners/Levels/Signals/
   Risk) + 17 compact cards 4-col
4. `#partner` — FFT × BingX lockup, 3 steps, unlock CTA, placeholder note
5. `#order-flow` — 6 bullet cards + live aggregated-depth mini-widget
   (asks/bids ladders, clock) + tool CTAs
6. `#how` — 4 steps (Screen/Read flow/Locate level/Size risk)
7. Volume profile & TPO — 6 cards + live 24h VP mini-widget (POC) + CTAs
8. `#verification` — 4 verify cards + method line
9. Screeners — 3 cards; then standalone RSI-snapshot mini-widget section
10. Why one terminal — compare 2-col (usual setup vs FFT)
11. `#guides` — 6 guide cards w/ canvas art, deep-link to in-tool guide
12. `#faq` — 8 `<details>`, first open, footnote
13. Final CTA panel; footer (brand, 17 tool links, Learn, Company & risk,
    disclaimer, version tag v4.1)

### The 17 tools (`#/tool/<id>`, shell `app.js:1022-1139`)
Every tool page: crumb, icon+title+pill+tags, lead, 4-stat strip, shell
controls (symbol search+datalist unless noSymbol; 14-TF select unless
noTf; Refresh; updated stamp), panel (lock overlay w/ blur if gated &
locked — tool still renders behind it), "What it shows" feature grid,
guide (intro, bullets, 4 steps, FAQ), related tools (4 cards), CTA.
Mobile ≤640: lead + stat-strip hidden (`styles.css:590-597`).

| # | Route | Free | Layout / controls / charts / tables |
|---|---|---|---|
| 1 | order-flow | – | Market+source segs, session VP D/W/M tabs; candle chart + CVD + anchored VWAPs, Bar Stats, whale bubbles, liquidations, 7-venue depth ladder table, alerts |
| 2 | footprint | – | Full-window footprint grid (delta/bid×ask/volume modes), liquidity heatmap (3s snaps), aggregated CVD, session profile, 5 drawing tools + price alerts, 1/2/4-chart layouts |
| 3 | volume-profile | – | Period segs D→Y; profile chart w/ POC/VAH/VAL/HVN/LVN, naked-POC + dual-POC tables |
| 4 | tpo | – | Session controls; TPO letter grid, IB/open/day-type KPIs, plain-English read, naked POCs |
| 5 | sector-screener | ✓ | No shell controls; compact terminal: chips, progress, top-mover strips, sortable 25-sector table (1H/4H/24H, median/cap-weighted), sector→coins drill-down, 60s refresh |
| 6 | rsi-screener | – | Market/filter/mcap/refresh segs; progress bar; sortable table, live+closed RSI, 15m/1H/4H/1D columns |
| 7 | futures-screener | – | Search, mcap filter, refresh segs; sortable table: rolling 1/4/12/24H, funding, OI, volume, mcap |
| 8 | trend-screener | – | TF/EMA/sector controls; table price-vs-EMA + OBV-vs-EMA (1000 candles), flip warnings |
| 9 | confluence-zones | – | Candle chart w/ graded A-C zone bands; zones table (VP/VWAP/fib/EMA/structure/round-number stack) |
| 10 | anchored-vwap | – | No TF control; chart w/ D/W/M/Q/6M/Y developing+previous VWAPs; distance-from-price table |
| 11 | fibonacci | – | Chart w/ 61.8/65/78.6 + golden pocket; cross-TF cluster table over 14 TFs, progress bar |
| 12 | coin-report | – | 12-vote verdict + scorebar, zones, signals day-idea, futures context; 5-min refresh |
| 13 | confluence-dashboard | ✓ | Score /20 + scorebar, 5-TF × 4-signal matrix table (trend/OBV/RSI/VWAP) |
| 14 | signals | – | Scalp/Day/Swing segs; entry/SL/TP card or explicit no-trade (<1R), rationale list |
| 15 | rsi-checker | – | Refresh segs 15/30/60s; 14-TF RSI table live+closed, EMA 21/50/100/200 table, chart |
| 16 | cipher-b | – | WaveTrend + money-flow chart, buy/sell dots beyond ±53, divergence flags, per-TF table |
| 17 | position-size | ✓ | No symbol/TF; 3 inputs (portfolio, risk %, stop %), computed USD size + worked example; instant, no polling |

Guides: 6 homepage cards → in-tool guide sections (no standalone guide
pages). Partner: homepage section + unlock modal. FAQ: homepage 8 + per-tool
guide FAQs + JSON-LD FAQ schema (`index.html:20-29`). Auth: modal
signup/login (email+UID, localStorage `fft_users/fft_session/fft_unlocked`,
demo unlock), nav reflects session; **no dashboard/account page** — nav CTA
becomes "Account: name (log out)". No compare/about/corrections pages.

### Parity checklist state (`docs/parity-checklist.md`)
**119 ticked / 146 total, 27 open** (v4.1 block added 8 items; the old
112/138 figure is stale). Open items, grouped:
- Fonts/colors unverified: exact reference font (L44), sampled colors
  (L208), font ID (L210 — also stale, says Space Grotesk), claimed-numbers
  re-verify (L220)
- Backend/phase-3: geo relay (L54), real UID verification (L57), 24/7
  delta collector (L223), Discord/sound alerts (L107)
- Missing pages: Compare + About/Author in nav (L55), compare/corrections/
  socials in footer (L56), 14 long-form guides (L226), guide dated-example
  tables (L227), compare pages (L228), author page (L229), standalone
  disclaimer/corrections (L230), per-tool verification block (L93)
- Tool partials: order-flow source selector (L101), session VP 1s rebuild
  (L102), yearly VWAP on order-flow chart (L103), footprint delta/draggable
  profiles (L115), footprint panes (L116), 35+ drawing tools — have 5
  (L117), Bybit venue pinning (L136), $20M volume fallback (L146),
  coin-report WS price (L178), refresh-rate deltas: VP 60s vs 1s, heatmap
  3s vs 1s (L222)
- **Stale entries to fix in checklist:** L66 (hero KPIs funding/OI/vol —
  shipped in v4.1), L210 (font name), L222 (sector now 60s not 5min).
  Smoothness/animation parity is **not represented** in the checklist at
  all — add items for terrain animation, data tweening, ticker continuity.

---

## 5. Known defects from code reading

Smoothness: §1.5 ranked list. Others, visibly off or risky:

1. **Layout shift on first paint** — hero KPIs/ladder/ticker start empty
   (`app.js:260,277,281`); panel grows as each lands. No skeleton/min-height
   on KPI row, ladder, ticker. Same for tool pages (spinner → full content).
2. **Refresh blanking** — tools swap to `.loading` spinner on refresh
   (§2), losing scroll/hover/focus; tables reset scrollLeft.
3. **Double/overridden refresh** — order-flow renders twice per minute
   (shell 60s + tool 60s, racing innerHTML writes); futures-screener's
   2/5-min choice is overridden by shell 60s (`app.js:1127-1128`).
4. **Listener/observer leaks** — terrain resize (`app.js:717`), hero-depth
   fallback resize (`:959`), chart ResizeObservers (`charts.js:296`),
   accumulated per navigation. Mini-widget timers rely on a 4s reaper.
5. **Dead code / stale docs in CSS** — v4 layer under v4.1 overrides
   (`styles.css:1-422` vs `423+`), `.topstrip`/`.hl` unused, header comment
   wrong font/accent; breakpoint blocks duplicated 3×. Editing risk: a
   change in the v4 block may be silently overridden below.
6. **Mobile** — logo name hidden ≤760 (`styles.css:572`, reversing the
   earlier keep-visible fix at `:387-389`); Log in hidden ≤760 (only CTA +
   hamburger); stats strip wraps 30%-flex with left borders on wrapped
   rows (stray dividers); ladder stacks under chart pushing ticker far
   down; tables `white-space:nowrap` → horizontal scroll everywhere;
   tool lead/stat-strip `display:none` ≤640 removes context the reference
   presumably keeps. Hero h1 outline stroke 2px at 34px mobile size is
   heavy. Canvas charts fixed heights shrink to 250/280px.
7. **Empty/error states** — good demo labeling, but hero before first tick
   shows "connecting…" with blank chart area; if `heroFeed` hangs, busy
   guard blocks retries until timeout; tool error = single banner, no
   retry button (must find shell Refresh); `emptyState` helper exists
   (`tools.js:491`) but usage is sparse vs spinner states.
8. **Overflow risks** — `.hero-kpis` 7 items wrap to 2-3 rows on tablet
   changing panel height per venue label length; `.stat b` partner name
   `overflow-wrap:anywhere` can break mid-word; nav pill at ~1024-1180px
   (6 links + 2 buttons + logo name) is tight before hamburger at 1020.
9. **A11y/motion** — terrain/depth canvases aria-hidden/labelled OK;
   ticker marquee has no pause control besides hover (touch: none);
   filter tabs use role=tab without tabpanels; modal has no focus trap;
   reduced-motion kills CSS but ticker content still duplicates.
10. **Config placeholders live in UI** — partner "BingX", code "FFT",
    `partnerUrl:"#partner"`, support `hello@example.com`
    (`assets/config.js`); canonical/OG point at unregistered
    faizanfaisal.trade (`index.html:8,11`).
11. **Fonts FOUT** — `display=swap`, no preload; Archivo 900 headline
    swaps in late, shifting hero. Screenshot runs on this VM can't verify
    real fonts at all (proxy blocks Google Fonts — `docs/screenshot-howto.md`).

---

## 6. Tests + screenshot tooling

Tests (plain Node, custom `ok()` counters, no framework; run from repo root):

| File | Covers | Result 2027-01-02 |
|---|---|---|
| `tests/indicators.test.js` | RSI/EMA/VWAP/WaveTrend maths | 51 passed |
| `tests/charts.test.js` | chart geometry/scales/layout | 66 passed |
| `tests/sectors.test.js` | sector mapping + math | 20 passed |
| `tests/accuracy.test.js` | known-answer fixtures, honesty contracts | 65 passed |
| `tests/data-layer.test.js` | heroFeed/tickerStrip/aggregatedDepth (mocked fetch) | 85 passed |

**Total 287 passed, 0 failed.** Run: `for f in tests/*.js; do node $f; done`
(no `package.json` at root, no test runner script). No DOM/animation/visual
tests — smoothness work in v4.2 will have zero automated coverage unless
added; screenshot manifest is the only visual regression signal.

Screenshots: `tools/screenshot.mjs` (Puppeteer, deps in `tools/package.json`,
`node_modules` present). From repo root:
`OUT_DIR=docs/screenshots-v42 node tools/screenshot.mjs`
(spawns `python3 -m http.server` on :8765 itself; `BASE_URL=…` to target
live/local server, `ONLY=home,order-flow` subset, `WAIT_MS`, `TOOL_TIMEOUT_MS`,
`PORT`). Output: per view desktop 1440×1000 viewport + full-page PNG, home +
3 tools mobile 390×844@2x, `manifest.json` (wait result, height, overflowX,
locked, demo banner, console errors, failed requests). Gated tools unlocked
via `localStorage fft_unlocked=1`. Caveat: on this VM fonts + exchange APIs
are proxy-blocked → fallback fonts + demo data in shots; layout/geometry
representative, typography/numbers not (`docs/screenshot-howto.md`).
Existing runs: `docs/screenshots-v3|v4|v4-shell|v4-tools|v4-final|v41/`.
