# Reference full capture — alifaisal.trade (for Faizan Faisal Trades rebuild)

Captured 2027-01-02 from public assets only: homepage HTML (74,747 B), main CSS
`assets/index-aPZK4nwx.css` (197,122 B), main JS `assets/index-C3AJFPxf.js`
(518,646 B, React+Vite), `aft-net.js` (29,717 B), `aft-theme.js` (20,352 B),
`fonts/fonts.css`, sitemap, robots, and every URL below downloaded to
`/tmp/ref/pages/`. Technique/constants are described for reimplementation in
our own code; no code blocks are reproduced.

## 1. Page inventory — what is prerendered vs SPA shell

72 URLs fetched (50 sitemap + 19 gated/auth routes + `/admin`,
`/aft-tools-suite`, `/llms.txt`).

- **Prerendered static HTML (real content in the file, React hydrates):**
  `/` 75,168 B; `/about` 23,155; `/contact` 18,839; `/disclaimer` 24,143;
  `/privacy-policy` 21,843; `/authors/ali-faisal` 23,708; all 20
  `/features/*` guides 18,803–38,540 B (largest: of-pro 38,540, order-flow
  36,762, volume-profile 33,966, tpo-chart 34,518); 6 `/compare/*`
  17,848–21,487; `/learn` 23,043 + 14 `/learn/*` articles 21,357–34,072.
  Titles follow `… | AFT` (e.g. home: "Crypto Trading Terminal | Order Flow
  & Charts | AFT"; features: "Crypto Volume Profile | POC, VAH, VAL and
  Naked POCs | AFT").
- **Standalone tool HTML (own inline CSS/JS, not the SPA bundle)** — the 3
  free tools: `/sector-screener` 47,105 B, `/confluence-dashboard` 37,449 B,
  `/position-size-calculator` 23,722 B. Each has its own `:root` tokens
  (see §3.5) and a classic sticky top nav (max-width 1400px, padding
  16px 32px), unlike the homepage floating pill.
- **SPA shell only:** every gated/auth route — `/order-flow /of-pro
  /volume-profile /tpo-chart /anchor-vwap /confluence-zones
  /fibonacci-levels /rsi-checker /cipher-b-checker /lakhsmi-signals
  /rsi-screener /coin-report /trend-screener /futures-screener
  /ai-assistant /dashboard /tools /login /signup /admin /aft-tools-suite`
  — returns the identical 75,168 B homepage file; an inline script clears
  `#root` before first paint on any non-`/` path, then React renders the
  route (login redirect for gated tools when logged out). Direct
  `/order-flow.html`-style URLs 301 to the clean route. So gated tool UIs
  are **not publicly fetchable**; §5 describes them from the bundle's tool
  registry, the `/features/*` guides, and CSS class families.
- `/llms.txt` 16,554 B plain-text site summary. Cloudflare front; CSP allows
  Chart.js 4.4.0, lightweight-charts 4.2.0, d3 7.8.5 CDNs (used by tool
  pages), GA4, Cloudflare Insights. `theme-color #0B0908`.
- **No announcement bar anywhere** (0 matches in HTML/CSS).

## 2. Hero terrain technique (the smoothness question)

### 2.1 What it actually is
- **Three.js WebGL**, not 2D canvas/SVG/CSS. A single
  `<canvas class="em-terrain">` fills the hero (`position:absolute; inset:0;
  width/height:100%`), inside `.em-hero-3d` which carries two radial glows
  (orange `rgba(255,122,26,.22)` at 60%/70%, blue `rgba(47,91,255,.22)` at
  30%/60%), with a `.em-hero-shade` gradient overlay above the canvas
  (darkens top 0–34%, bottom 62–100%, left edge) and hero copy at z-index 2.
- Three.js is a **lazy chunk** (`three.module-*.js`, 667,455 B) dynamically
  imported only when needed — it is not in the main bundle.
- Renderer: `antialias:true, alpha:true, powerPreference:"low-power",
  failIfMajorPerformanceCaveat:true`. If WebGL creation fails, it silently
  gives up and the radial-gradient background remains (graceful fallback).
- **One `InstancedMesh`** of unit boxes = the voxel field. One draw call for
  the whole terrain. Box geometry: width/depth = `0.8 × cell`, height 1,
  translated up 0.5 so scaling Y grows from the ground plane. Material:
  `MeshStandardMaterial`, roughness 0.38, metalness 0.2, per-instance color.
- Grid: **desktop 60 × 32 = 1,920 instances, cell 0.6 world units**
  (field ≈ 36 × 19.2 units); **mobile/coarse (<860px) 36 × 20 = 720
  instances, cell 0.95**. The 0.8 factor leaves a 20% gap between columns —
  that gap is what reads as "blocks" instead of a solid slab.

### 2.2 Heights — procedural, NOT live data
Despite hero copy about the order book, heights are pure math, recomputed
every frame from elapsed time `t` (seconds). Per cell (x, z), in normalized
grid coords (desktop coords are the reference; mobile scales into them):
- Base wave: `0.33·sin(0.27x + 0.6t)·cos(0.30z − 0.4t) + 0.24·sin(0.10x − 0.3t
  + 0.07z) + 0.5`, then tapered toward the depth edges by
  `× (0.5 + 0.5·(1 − |z−center|/(depth/2)))` so front/back rows sink.
- Plus **4 precomputed Gaussian peaks** (centers in 60×32 space:
  (15,9) amp 1.1, (44,22) 0.9, (32,6) 0.7, (50,10) 0.6; falloff
  `amp·exp(−(dx² + (1.4·dz)²)/10)`, anisotropic — squashed in z). Peak
  weights "breathe": `0.8 + 0.2·sin(1.3t + peakX)` each frame. Gaussians are
  precomputed once into Float32Arrays, not evaluated per frame.
- A **center trench**: rows within 0.6 of the depth center are multiplied by
  0.12 — a valley down the middle the camera looks along.
- Floor clamp `max(0.04, h)`. Instance Y-scale = `h × 6` (so typical column
  height ≈ 0.24–7.8 world units, most ≈ 1.5–4).
- Because height is a continuous function of `t` (sines), there is **no
  state-to-state interpolation at all** — nothing ever jumps or eases
  between discrete values. This is the core smoothness trick.

### 2.3 Color by height
5-stop ramp, linearly interpolated (THREE.Color.lerp) at `h/1.3` clamped
0–0.999: `#0E1430` (deep navy) → `#1F48FF` (electric blue) → `#13C2C2`
(teal) → `#FF7A1A` (orange) → `#FFF3E0` (warm white). Low = blue/teal,
peaks = orange/white-hot. Fog: color `#050507`, near 18, far 46 — distant
columns melt into the page background instead of ending at a hard edge.

### 2.4 Lights
Ambient white `0.3π`; directional white `1.1π` from (−6, 14, 8); orange
point light `#FF7A1A`, intensity `2.2π·40`, distance 40, decay 2, at
(6, 6, −6); blue point light `#2F5BFF`, `1.6π·40`, at (−10, 5, 4). The two
colored point lights + standard material are what give the columns their
soft shaded sides; flat/unlit materials look cheap by comparison.

### 2.5 Camera + mouse parallax
Perspective camera fov 42 (55 on mobile), near 0.1, far 120. Camera orbits
at radius 20, height 11, looking at (0, 1.2, 0). Pointer position over the
hero is normalized to −0.5…0.5 on both axes; the camera's target angles are
**lerped toward the pointer at 0.05 per frame** (exponential smoothing —
`cur += (target − cur) × 0.05`), then azimuth = `sin(smoothedX × 1.2) × 20`
for x / `cos(...) × 20` for z, height = `11 − smoothedY × 6`. The 0.05
factor at 30fps ≈ 0.78s time constant — slow, heavy, "flying" feel. No
parallax on touch (pointermove only, passive listener).

### 2.6 Frame pacing, DPR, pause, degrade (all key to perceived smoothness)
- **Frame-rate cap: 30fps desktop, 24fps mobile** (`1000/30` / `1000/24` ms
  budget, with −0.5ms tolerance and phase-locked scheduling:
  `next = last + budget`, resync if >2 budgets behind). Deliberately NOT
  60fps — halves GPU work, keeps frame times even, and slow sine motion
  doesn't need 60. Even pacing beats high-but-jittery fps.
- **DPR cap: `min(2, devicePixelRatio)` desktop, `min(1.5, …)` mobile.**
- **Pause offscreen/hidden:** IntersectionObserver on the hero container +
  `document.hidden` check; rAF keeps ticking but skips rendering, and the
  clock resets so there's no time jump on return.
- **Auto-degrade:** if 3 consecutive rendered frames each take >100ms, it
  permanently stops animating (leaves the last frame as a static image).
  A janky animation is treated as worse than a still.
- **Reduced motion:** `prefers-reduced-motion` → renders exactly one frame
  at t=0, no loop. ResizeObserver re-renders that static frame on resize.
- **Resize:** ResizeObserver on container → `setSize(w,h,false)`, aspect +
  fov update. No window resize listener, no debounce needed.
- **Deferred start:** desktop waits for `requestIdleCallback` (timeout
  1500ms, fallback setTimeout 400ms); mobile/coarse waits for first
  pointerdown/touchstart/scroll/keydown **or** 5s after load. Canvas fades
  in via CSS `opacity 0→1, transition: opacity 1.2s ease` (`.on` class;
  mobile final opacity 0.75). Hero text paints first, terrain melts in.
- Cleanup on unmount: cancel rAF, disconnect observers, dispose
  geometry/material/renderer.

## 3. Design system (from CSS; note layered overrides)

The stylesheet is concatenated layers (base `hp-`, then `em-`, then `st-`
overrides, then tool/dashboard `dbx-`/`adm-`/`tp-`, then generated light
theme). Later layers win — values below are the effective final ones.

### 3.1 Tokens (dark, effective)
- `--bg:#050507` (homepage; base `#080909`, tool pages `#0E0E0E`),
  `--surface:#131211`, `--surface-2:#1D1B1A`, `--border:#292726`,
  `--line:rgba(255,255,255,.1)`, `--line-2:rgba(255,177,122,.26)`
- `--text:#F1F1F0` (hero display text `#F2EFEA`), `--muted:#A1A1AA`,
  `--muted-2:#9A9AA3` (base `#99948E`/`#67625E`)
- `--hot/--tape:#FF7A1A` (base `#FF7512`), `--indigo-2:#FFB17A`,
  `--teal:#13C2C2`, `--elec:#2F5BFF`, `--cyan:#22D3EE`, `--violet:#3DECEC`,
  `--bull:#22C55E`, `--bear:#F43F5E`, `--amber:#F59E0B`
- `--card:linear-gradient(180deg,rgba(255,255,255,.03),rgba(255,255,255,.018))`,
  `--glass` similar at .028/.02, `--glass-border:rgba(255,255,255,.1)`
- `--ease:cubic-bezier(.16,1,.3,1)` — the single house easing, used almost
  everywhere. Selection: `rgba(255,117,18,.35)` bg. Focus-visible: 2px
  cyan outline, 3px offset, 6px radius.
- Light theme (logged-in app routes only): `--bg:#F6F5F5`,
  `--surface:#FFFFFF`, `--text:#171616`, `--muted:#625E59`,
  `--tape:#AE4900`, `--bull:#0E7C3A`, `--bear:#C8153F`, theme-bar `#F5F6FB`.

### 3.2 Type
- Stacks: `--wide:"Archivo","Inter Tight",system-ui` (display),
  `--display:"Inter Tight","Inter",-apple-system` (UI; Inter Tight file is
  actually Inter), `--sans:"Inter",-apple-system,BlinkMacSystemFont`,
  `--mono:"JetBrains Mono",ui-monospace`. All self-hosted woff2,
  `font-display:swap`; Archivo/Inter preloaded.
- H1 hero: Archivo, **font-stretch 125%, weight 900, uppercase,
  clamp(38px,6.6vw,104px), line-height .88, letter-spacing −.035em**.
  Line 1 solid `#F2EFEA`, line 2 outline only (`-webkit-text-stroke:1.6px
  #F2EFEA`, transparent fill), line 3 solid `#FF7A1A`. Kicker above:
  mono 13px/600, ls .16em, uppercase, muted.
- H2 section: Archivo 125%/900 uppercase, clamp(30px,4.4vw,52px) range,
  lh .95, ls −.03em; gradient/outline word via 1.3px orange text-stroke.
  (Base layer: Inter Tight 700 clamp(30px,4vw,48px) lh 1.08 ls −.03em.)
- H3/card titles: Archivo stretch 112%, weight 800, ls −.01em.
- Eyebrow pill: mono 11px/600, ls .12em, uppercase, `#C9C9CF`, padding
  7px 14px, radius 999px, bg `rgba(255,255,255,.03)`, 1px border
  `rgba(255,255,255,.1)`, with a small dot `<i>`.
- Body: 16–18px, lh 1.7 for leads (hero sub 18px, max-width 520–560px,
  color `#C9C4BE` with text-shadow over terrain); section lead 16.5px muted.
  Dense UI text is 11px (117 occurrences — the workhorse), then 13/14/12px,
  13.5px. Numbers: JetBrains Mono + `font-variant-numeric:tabular-nums`.

### 3.3 Layout, components
- Container `.hp-wrap`: max-width **1200px**, padding 0 24px. Section
  padding **110px 0**. Nav inner max 1220px → shrinks to 1120px when
  scrolled.
- **Nav: floating pill** — sticky, outer padding 12px 16px 0, inner radius
  999px, bg `rgba(14,14,16,.42)`, border `rgba(242,239,234,.1)`,
  backdrop blur(18px) saturate(160%), shadow `0 1px rgba(255,255,255,.06)
  inset, 0 18px 50px −24px rgba(0,0,0,.9)`; scrolled: bg
  `rgba(10,10,12,.82)`, max-width animates 1220→1120px over .45s house
  ease. Brand avatar 34px circle; links 14px muted, padding 8px 14px,
  radius 999px, hover bg `rgba(255,255,255,.05)`. Mobile menu: fixed panel
  under 64px, clip-path inset reveal .45s.
- Buttons: radius 999px, padding 14px 24px, 15px/700 display font, gap 9px,
  transition transform/box-shadow .35s ease-house. Primary: bg `#FF7A1A`,
  text `#140800`, shadow `0 10px 30px −12px rgba(255,122,26,.7)`. Ghost:
  bg `rgba(255,255,255,.04)`, 1px `--line-2` border. Small variant for nav.
- Cards: radius **22px**, `--card` gradient, 1px `--line`, shadow
  `0 1px rgba(255,255,255,.05) inset, 0 30px 70px −40px rgba(0,0,0,.8)`,
  plus a masked 1px gradient border sheen via ::before. Tool cards padding
  24px, hover translateY(−6px) + border lighten + cursor-tracked radial
  highlight (380px circle at `--x/--y`), transition .5s house ease.
- Radii scale in use: 999px (46×), 50% (46×), 10px (23×), 14/16px, 12px,
  6/8px. Shadows are always large, soft, negative-spread.
- Tables (tool/dashboard): mono 12.5px, collapse, header 11px uppercase
  muted; compare-page table 15px, cell padding 16px, thead bg `#211810`
  text `#FFB17A`. Row hover bg white 3–4%.
- Inputs: bg `rgba(255,255,255,.03)`, 1px border, radius 8–10px, padding
  11px 13px, 16px font (prevents iOS zoom), focus border/shadow .15s.
  Range inputs accent `#FF8E43`, min-height 36px. Selects 11–13px in tools.
- Badges/pills: mono 11px, radius 999px, tinted bg `rgba(255,255,255,.045)`
  with tone colors (orange `#FFC9A2`, cyan `#67E8F9`, green `#86EFAC`,
  rose `#FDA4AF`, amber `#FCD34D`).
- Ticker: border top/bottom `--line`, bg `rgba(15,15,14,.5)`, edge fade
  mask (transparent 0–8%, solid 8–92%), track animation 40s linear
  infinite translating −50% (content duplicated), **pauses on hover**;
  item mono 13px muted, symbol bold text color.
- Magnetic circular CTA (desktop): 138px orange disc, bottom-right of hero,
  hover `#FF8E3D`, transform .25s `cubic-bezier(.2,.8,.2,1)`. Custom cursor
  ring 34px→72px over interactive elements, mix-blend difference (fine
  pointer only). Scroll progress bar via `--p` custom property.

### 3.4 Breakpoints
Max-widths in use: 1180, 1100, 1050, 1024, 1000, 980/960, 920/900, 860,
820, 760, 700, 640, 600, 560 (most used, 23×), 480/460, 420, 400ish, 380,
360; plus max-height 820. Key ones: **1000px** tool grid 3→2 col;
**860px** hero min-height off, padding 40px 0 64px, terrain opacity .75,
shade becomes vertical, hint/magnetic CTA hidden, nav → burger;
**640px** tool grid 1 col; **560px** general type/padding tightening.

### 3.5 Standalone tool-page tokens (free tools)
`--bg:#0E0E0E; --surface:#171717; --surface-2:#1F1E1C; --surface-3:#292726;
--border:#313131; --text:#F1F1F1; --muted:#959595; --tape:#FF7512;
--r-sm:6px; --r-md:10px; --r-lg:14px`. Squarer (6px buttons), denser,
classic sticky nav — visibly an older design generation than the homepage.

## 4. Homepage structure (in order)

1. **Floating pill nav**: brand, Tools / Order flow / How it works /
   Accuracy / FAQ / Learn, Discord, Log in, Get started (primary, sm).
2. **Hero** (min-height min(780px, 100svh−64px), padding 56px 0 88px):
   terrain canvas + shade; copy column max 640px — eyebrow "17 tools · 3
   without signup", mono kicker, 3-line H1 (solid/outline/orange), sub,
   CTAs (Create free account / Try a tool, no signup), partner line,
   **KPI strip**: 15 trading tools / 7 exchanges / 1,004 coins mapped / $0
   (Archivo 112%/800 numbers, count-up). Right/bottom: hint text (mono
   11px) + magnetic disc CTA. Below copy, **live terminal panel** (tilted
   stage, §7): BTCUSDT Bybit panel — last price (flash on change), funding,
   24h volume, spread, bid/ask depth bars (top 50 levels, % split),
   sparkline, footer "Public Bybit API · refreshes every 2.5s / Not a
   forecast". Then **exchange ticker marquee** (Binance…HTX + Footprint/
   Delta/Liquidations, duplicated for loop).
3. **Toolkit** (`#tools`): head + **filter tabs** (pill bar, sliding active
   pill; All tools 17 / Order flow & volume 4 / Screeners 4 / Levels 3 /
   Signals 5 / Risk 1, counts in mono 11px) + **3-col tool grid** (gap
   16px). Card anatomy: tone icon chip, access badge ("Free · no signup" /
   "Free account"), H3, 2–3 line desc, meta tag pills, "Open X" link.
   Cards stagger in (45ms × index).
4. **Partner** (`#partner`): big card, eyebrow, "AFT × BingX" H2, copy,
   3-step list (join with code → copy UID → unlock), 2 CTAs, right-side
   partner/code/UID-verified visual. (For Faizan: own partner/branding.)
5. **Order flow feature** (`#order-flow`): 2-col — copy + 6 feature rows
   (Session VP, Bar Stats, CVD, Liquidations, whale prints, depth ladder)
   vs embedded live depth-ladder widget ("Connecting to live order book…"
   state).
6. **Workflow** (`#workflow`): 4 numbered steps (Screen → Read the flow →
   Locate the level → Size the risk) with scroll-driven progress line
   (`--fp` 0–1 from scroll position, rAF-throttled).
7. **Volume profile & TPO** (`#volume-profile`): copy + 4 feature rows vs
   embedded 24h VP widget (288×5m Bybit candles; POC/VA/outside-value
   legend).
8. **Accuracy** (`#accuracy`): 4 proof cards with count-up fractions
   (604/604, 369/369, 10,145, 333/333) + methodology footnote line.
9. **Screeners** (`#screeners`): copy + live RSI-extremes widget
   ("RSI · 1H · most extreme", scanning state) + links.
10. **Why one terminal**: 2-col contrast lists (usual setup vs with AFT).
11. **Community** (`#community`): live Discord member count (fetched per
    load), founder card, Join Discord CTA.
12. **Guides** (`#guides`): 6 learn cards (tag pill Guide/Research, H3,
    excerpt, "N min read") + "All 14 guides".
13. **FAQ** (`#faq`): 8 items, max-width 860px, accordion (grid-template-
    rows .5s house ease, rotating +/× icon in 28px circle).
14. **Final CTA + footer**: H2, 2 CTAs; footer 5 columns (brand+blurb+
    Discord / Free no signup 3 / Order flow & levels 6 / Screeners &
    signals 7 / Company 7) + risk disclaimer + © line.

Embedded live widgets on homepage: hero BTC panel, depth ladder, VP,
RSI extremes, plus (in bundle) market movers, funding extremes, ticker —
all Bybit public API, see §6.

## 5. Per-tool pages

Access model: **3 free no-signup** (Sector Screener, Confluence Dashboard,
Position Size Calculator); **14 gated** behind free account (BingX UID
referral). Each gated tool has a public `/features/<slug>` guide page:
skeleton = pill nav, breadcrumb, eyebrow, H1 (Archivo), lead, hero visual/
screenshot, "What X shows" feature grid, how-to-read steps, accuracy/facts
strip (e.g. "14 timeframes · 1,000 candles"), FAQ accordion, related tools,
CTA, footer. Learn articles: progress bar, breadcrumbs, tag, H1, byline
(avatar/date/read-time), "Short answer" callout, TOC sidebar + body
(h2 sections, tables, figures, stat blocks, tool CTA card), FAQ, author
card, disclaimer, related guides. Compare pages: H1 question form,
switching-cost section, why-numbers-differ, comparison checklist table,
FAQ, sources/pricing, more comparisons.

The 17 tools (group · access · core UI from registry/guides):
- **Order Flow** (Flow · gated): candle chart + CVD pane, Bar Stats row,
  session VP tabs (D/W/M), anchored VWAPs, whale bubbles $20M+, liquidation
  prints, 7-exchange aggregated depth ladder (±0.25–10%), symbol/exchange/
  timeframe selectors.
- **Advanced OF Chart / of-pro** (Flow · gated): full-window footprint
  (delta / bid×ask / volume modes), stacked imbalances, liquidity heatmap,
  aggregated spot+futures CVD, VPSV + VP, 35+ drawing tools, alerts,
  1/2/4 chart layouts.
- **Volume Profile** (Flow · gated): profile from 1m–15m candles, POC,
  VAH/VAL, HVN/LVN, naked + dual POC, periods daily→yearly, period/source
  selects.
- **TPO Chart** (Flow · gated): Market Profile letters, initial balance,
  open type, Dalton day type, naked POCs, poor highs/lows, plain-English
  read panel; session select (UTC/London/NY).
- **Sector Screener** (Screeners · FREE, standalone HTML): controls =
  timeframe buttons, market select (spot/futures), average select (median/
  cap-weighted), hide-ecosystem checkbox, refresh button; 25 sectors /
  1,000+ coins, rolling 1H/4H, rotating-in/out strips, sector table/cards.
- **RSI Screener** (Screeners · gated): every USDT perp, timeframe select,
  live vs closed-candle RSI, 15m/1H/4H/D columns, market-cap filter,
  sortable table.
- **Futures Screener** (Screeners · gated): every USDT-M perp table —
  rolling 1H/4H/12H/24H %, funding, OI, volume, market cap.
- **Trend Screener** (Screeners · gated): price vs EMA200 + OBV vs EMA on
  1,000 candles, grouped by sector.
- **Confluence Zones** (Levels · gated): graded A/B/C support/resistance
  where VP/VWAP/Fib/EMA/structure/round numbers stack; zone ladder table.
- **Anchored VWAP** (Levels · gated): 6 anchors (D/W/M/Q/6M/Y) developing +
  previous, distance-from-price table.
- **Fibonacci Levels** (Levels · gated): auto swing (ZigZag 2.5×ATR),
  0.618/0.65/0.786, golden pocket, cross-timeframe clusters, 14 timeframes.
- **Coin Report** (Signals · gated): one symbol → trend/RSI/EMA/VWAP/zones/
  Lakhsmi/futures rolled into one live verdict + confluence ladder.
- **Confluence Dashboard** (Signals · FREE, standalone): exchange select,
  market select, symbol select + custom symbol input, Load button; trend/
  OBV/RSI/VWAP × 5 timeframes = 20 signals → one score.
- **Lakhsmi Signals** (Signals · gated): confluence + RSI/WaveTrend
  divergence → entry/SL/TP or explicit "no trade"; scalp/day/swing modes.
- **RSI Checker** (Signals · gated): RSI 1m→monthly (14 TFs) live+closed,
  EMA 21/50/100/200 table, auto-refresh.
- **Cipher B Checker** (Signals · gated): WaveTrend + money flow, buy/sell
  dots beyond ±53, all timeframes, live vs closed.
- **Position Size Calculator** (Risk · FREE, standalone): portfolio, risk %,
  stop-loss % inputs + Calculate → USD position value (pre-fees/slippage).
- **AI Assistant** (gated, robots-disallowed, not in the 17): chat-style
  page; details not publicly visible.
- **Login / Signup** (SPA): split auth shell with drifting gradient blobs
  (`authDrift1–3`), card-in animation; signup = name/email/password (≥8
  chars) + BingX UID (4–20 digits, validated), "how access works" panel,
  account-exists recovery scroll. API: `api.alifaisal.trade`
  `/api/auth/{login,signup,me,refresh,logout}`, session cookie.
- **Dashboard** (SPA, `dbx-` classes): greeting by time of day, live price
  cards (flash up/down, sparkline 640×200 viewBox, 15s refresh), tool grid,
  command palette (⌘K-style `cmdk` dialog, arrow/enter/escape), theme
  toggle (light only here + /tools + /admin, logged-in only). **/tools**
  redirects to the tools suite; **/admin** (`adm-`) has stats with 900ms
  count-up, activity feed, proxy controls, 30s polling.

## 6. Data layer

- **Direct-from-browser public exchange APIs first.** Homepage/widgets:
  Bybit `api.bybit.com/v5/market/{tickers,kline,orderbook}` (preconnect in
  head). Tools additionally Binance (spot/futures/coin-M), OKX, Bitget,
  Gate, HTX, Coinbase for the aggregated book (7 exchanges, spot+perp).
  Coin logos: Binance CDN + CoinCap icons. Discord invite API for member
  count. Own backend only for auth/admin (`api.alifaisal.trade`).
- **Polling cadences in bundle:** hero BTC panel 2.5s (setTimeout loop,
  skips when `document.hidden`; keeps last 60 prices for sparkline; flash
  class 450ms); depth ladder widget 5s; dashboard prices 15s; ticker 20s;
  market movers 30s; RSI extremes 60s; funding extremes 60s; admin 30s;
  rotating headline 7s. WebSocket where live: e.g. Bybit
  `publicTrade.BTCUSDT` with 20s ping, 1s aggregation flush, 3s reconnect.
- **`aft-net.js` resilience layer** wraps `fetch` + `WebSocket` globally:
  direct first; geo-block detection (451/403) or 1.2s hedge race against
  their Railway proxy (`aft-proxy-production.up.railway.app`, `/r/<host>/…`
  REST, `/ws?u=…` + multiplexed `/mux` socket with 25s ping); known-good
  exchanges hedged only after 8s; blocked/ok verdict remembered 12h in
  localStorage; background probes of Binance/Bybit/OKX time endpoints on
  first visit; Bybit transient-error retry with backoff; Binance 429/418
  ban guard (pauses direct Binance, depth snapshots ≤1 per 5s per coin);
  WS direct-retry backoff 1.5s→30s, proxy after 4 failed tries. Only GET
  market-data hosts are touched; auth/other calls pass through.
- **Caching:** essentially none client-side beyond the 12h routing verdict
  and in-memory last values; `cache:'no-store'` on probes/proxy calls.
  Fallback order = direct → hedged proxy race → proxy-only (once blocked).

## 7. Animation / polish inventory

- **Reveal on scroll:** IntersectionObserver, threshold 0.14, rootMargin
  `0 0 −60px 0`, one-shot (unobserve after), MutationObserver to catch
  late nodes. `.rv`: opacity 0 + translateY(26px) → in, .8s house ease,
  stagger `calc(var(--d) × 80ms)`. `.rv-scale`: scale(.96)+translateY(18px),
  .9s. No-JS safe (`.js` class gate).
- **Hero entrance:** lines rise from translateY(105%) inside overflow-hidden
  masks, 1.1s house ease, delay `--d × .12s + .15s`; fades 1s, delay
  `--d × .12s + .2s`. Terrain fades in 1.2s.
- **Count-up:** IntersectionObserver threshold .4, duration 1600ms default,
  ease-out-quart `1−(1−p)^4`, tabular numbers; skipped under reduced
  motion. Dashboard variant 900ms ease-out-cubic between values.
- **Marquee:** CSS-only, duplicated track, 40s linear infinite −50%,
  hover-pause, edge mask. Big outline marquee variant (`stMarq`) similar.
- **Skeletons:** shimmer `hpSkel 1.4s linear infinite` background-position
  sweep; "Scanning…/Connecting…" text states on live widgets.
- **Number flash:** price up → `#4ADE80`, down → `#FB7185`, text-shadow
  glow, `transition:none` on the way in, cleared after 450ms.
- **Tilted terminal stage:** perspective 1600px, panel rotateX(14deg)
  scale(.97) → flat when >45% visible (IO thresholds 0/.45/.7), conic
  gradient border ring rotating via `@property --em-ang`; hero panel also
  pointer-tilts ±6deg (rotateX/rotateY, .6s house ease), disabled on
  hover:none / reduced motion. Floating chips bob 6s ease-in-out.
- **Micro-interactions:** card hover lift −6px + cursor spotlight; tab pill
  slides; FAQ rows .5s; nav pill shrinks on scroll (scrollY>24), back-to-
  top after 700px; scroll progress `--p`; cursor ring; magnetic CTA.
- **Keyframes (58):** hpAurora, hpPulse, hpShimmer, hpRise, hpFade, hpSkel,
  hpBob, hpMarquee, hpCardIn, hpPillShine, hpSpin, hpTile, emSpin, stMarq,
  stRing, stShine, stPulse, tp* (tool page), cmdkFade/In, dbx* (dashboard),
  adm* (admin), authDrift1–3/authCardIn, suRise, ofLivePulse, msDrift1–3,
  msSectionIn, msLabelPulse, msTickerGlow, ddLivePulse, aftTtIn.
- **Reduced motion:** 15 CSS blocks + JS checks — marquee/reveal/tilt/
  count-up/terrain loop all disabled or static; theme transition skipped.
- **Smooth scrolling:** only inside tool-suite/legal inline CSS
  (`scroll-behavior:smooth`) and programmatic scrollIntoView; homepage
  relies on native scroll + rAF-throttled scroll handlers (passive).

## 8. Smoothness recipe (implementable)

What makes their hero/background feel smooth, in priority order:

1. **Continuous math, no discrete states.** Heights = sines of elapsed time
   + breathing Gaussian peaks. Never tween between data snapshots; if data
   must drive it, low-pass the data first (see 5) and keep a continuous
   time term so motion never fully stops or jumps.
2. **One instanced draw call.** 1,920 boxes = 1 `InstancedMesh`, one
   material, per-instance color. Per-frame cost is just matrix+color
   updates. Never 1,920 DOM nodes / meshes.
3. **Cap the frame rate (30fps, 24 mobile) with phase-locked pacing.**
   Even 33.3ms frames feel smoother than uneven 8–25ms frames, and the GPU
   headroom prevents thermal throttling mid-scroll. Schedule from the
   previous deadline, resync only if >2 frames behind.
4. **Cap DPR (2 desktop / 1.5 mobile)** and use `powerPreference:
   "low-power"`, alpha canvas over a CSS gradient so the fallback is free.
5. **Exponential smoothing for input:** pointer target lerped at **0.05/
   frame** before touching the camera. Apply the same to any data-driven
   height/color: `cur += (target − cur) × 0.05` (slower, 0.02–0.03, for
   data). Raw input values never reach the renderer.
6. **Slow everything down:** wave frequencies 0.1–0.6 rad/s, peak breathing
   1.3 rad/s at ±20% amplitude, camera orbit amplitude ±1.2 rad max. The
   terrain undulates; it does not bounce. Fast motion exposes every
   dropped frame; slow motion hides them.
7. **Fog + gradient shade + vignette** (`#050507`, 18→46) so edges dissolve
   into the page — no visible boundary to judder against, and the copy
   side is darkened for legibility.
8. **Color ramp + real lighting:** 5-stop height ramp (navy→blue→teal→
   orange→warm white) with `MeshStandardMaterial` (rough .38, metal .2),
   ambient + directional + 2 colored point lights. Shading sells depth;
   flat colors look like a spreadsheet.
9. **Geometry gaps:** box footprint 0.8× cell pitch. The 20% gutter is the
   voxel look; full-width boxes merge into a slab.
10. **Center trench + edge taper** so composition has a valley to look
    along and rows sink at front/back instead of clipping.
11. **Deferred, faded start:** idle-callback (desktop) / first-interaction
    or 5s (mobile), then 1.2s opacity fade. Text first, terrain melts in —
    no pop, no LCP hit, no jank during load.
12. **Pause offscreen/hidden** (IntersectionObserver + `document.hidden`),
    reset the clock on resume; **auto-degrade to a static frame** after 3
    consecutive >100ms frames; **one static frame** under
    `prefers-reduced-motion`. Smooth-or-still, never janky.
13. **House easing everywhere else:** `cubic-bezier(.16,1,.3,1)` for
    reveals (.8–1.1s), hovers (.35–.5s), nav shrink (.45s); stagger via
    `--d × 80ms`. Long, decelerating curves are the site's motion signature
    — short linear transitions will read as "not smooth" even at 60fps.

## 9. Could not determine

- Gated tool internals (exact control sets, table columns, refresh rates
  inside the 14 login tools + AI assistant + dashboard): not publicly
  fetchable; §5 is from registry/guides/CSS. Needs a logged-in session to
  capture precisely.
- Three.js exact version (chunk is minified; API usage is modern —
  InstancedMesh, `instanceColor` — any recent three works).
- Server-side: auth backend, proxy caching headers beyond `x-aft-cache`,
  how sector/coin mapping (1,004 coins) is maintained.
- Whether hero KPI "15 tools" vs "17 tools" copy inconsistency is
  intentional (both appear on the homepage).
