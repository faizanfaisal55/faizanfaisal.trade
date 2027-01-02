# Faizan Faisal Trades (FFT) — Crypto Order Flow Terminal

**v4.5.1** · Domain (planned, not yet registered): **faizanfaisal.trade** ·
Live preview: https://faizanfaisal55.github.io/faizanfaisal.trade/

A static, no-build-step website: a homepage plus 17 in-browser crypto
analytics tools — order flow, footprint, volume profile, TPO, screeners,
confluence levels, signals and a position size calculator — with original
branding, logo and text. All data comes from public exchange APIs: no API
keys, no custody, no order placement, no paid plan.

Three tools open with no signup (**Sector Screener, Confluence Dashboard,
Position Size Calculator**); the other 14 unlock with a free account
(email + password + partner-exchange UID, stored on-device). Partner
name/link/code live in `assets/config.js` (code/link are config
placeholders until the referral program is finalized — phase 3, below);
visitor-facing copy never shows placeholder/demo language.

## Run locally

```bash
cd ~/workspace/projects/faizan-flow-terminal
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk also works, but a local server is
recommended so browser API/CORS behavior matches production.

## Deploy

The site is plain static files — publish the project folder anywhere.
Current deploy: GitHub Pages via `.github/workflows/pages.yml` (push to
`main` → https://faizanfaisal55.github.io/faizanfaisal.trade/).
Custom domain `faizanfaisal.trade` is chosen but **not yet
registered/purchased**; when it is, point DNS at GitHub Pages and set the
custom domain in repo settings (canonical/OG URLs in `index.html` already
use it).

## File structure

```
index.html            Page shell, meta/canonical (faizanfaisal.trade), unlock modal
assets/config.js      ONE place to rebrand: name, short name, domain, referral
                      code, partner name/link, symbols, 14 timeframes
assets/styles.css     v4.5 single-layer design system (Archivo Expanded /
                      Inter / JetBrains Mono, reference tokens, house easing)
assets/terrain.js     Animated voxel hero: dependency-free WebGL instanced
                      boxes (60x32 / 36x20, sine+Gaussian heights, trench,
                      ramp+fog, 30/24fps phase-locked, DPR caps, autonomous
                      camera drift, Canvas2D fallback, reduced-motion static)
assets/pages.js       14 learn guides, compare, about/contact/disclaimer/
                      privacy/corrections content (own words)
                      JetBrains Mono, green=buying / purple=selling), responsive
assets/charts.js      HiDPI chart engine: candles, footprint, profiles, depth,
                      crosshair, nice-tick axes, resize handling
assets/indicators.js  Pure indicator math (EMA, RSI, OBV, VWAP, ATR, volume
                      profile, TPO, Fibonacci swings, WaveTrend, sizing)
assets/api.js         Public API layer: Binance → Bybit → OKX fallback,
                      14 timeframes, exact rolling change, stale-cache fallback,
                      coherent labeled simulated data
assets/sectors-data.js  26-sector / 1,092-coin mapping (CoinGecko-derived)
assets/exchanges.js   Aggregated depth (7 venues), whale prints, liquidation WS
assets/drawings.js    36 drawing tools catalog/geometry + heatmap archive
assets/tools.js       The 17 tools (renderers + original guide/FAQ per tool)
assets/app.js         Hash router (#/ home, #/feature/<id> marketing pages,
                      #/tool/<id> apps, #/guides + #/guide/<slug>, #/compare,
                      #/about etc., #/login #/signup #/dashboard), homepage,
                      auth/unlock, command palette (Ctrl/Cmd+K)
tests/                Node test suites (496 tests, see below)
docs/parity-checklist.md   parity vs reference incl. v4.5 polish pass
docs/accuracy-report.md    Measured accuracy results + reference cross-check
docs/reference-capture.md  Reference-site capture the parity work was based on
tools/screenshot.mjs  Headless-Chrome visual QA (see docs/screenshot-howto.md)
```

## Changing branding / referral

Edit `assets/config.js` only: `name`, `shortName`, `domain`,
`referralCode` (placeholder `FFT`), `partnerName`, `partnerUrl`,
`partnerIsPlaceholder`. Header, footer, modal text and titles update
automatically. (The static `<title>`/canonical in `index.html` should be
updated too if the domain changes.)

## The 17 tools

Free, no signup: **Sector Screener, Confluence Dashboard, Position Size
Calculator**.

Free-account gated (signup with email + password + partner UID, login
with email + password, show/hide password, UID-confirmed local password
reset, `localStorage` session; tool cards open feature pages, and a gated feature page is
the lock screen — the live tool never runs behind an overlay): Order Flow, Advanced OF Chart
(footprint), Volume Profile, TPO Chart, RSI Screener, Futures Screener,
Trend Screener, Confluence Zones, Anchored VWAP, Fibonacci Levels, Coin
Report, FFT Signals, RSI Checker, Cipher B Checker.

Every tool has a feature page (badge, two-tone headline, CTA, live
per-tool preview fed by the same public data layer, 3 stats, "What it
shows", original guide, 4-step "how to read it", verification note,
FAQ, related tools) and an app page (compact one-line header, symbol
search over any USDT perpetual + timeframe controls + the live tool).

## Accuracy approach

Numbers are the product, so the method is boring on purpose — full
detail and measured results in `docs/accuracy-report.md`:

- **Published formulas, standard seeding**: TradingView-seeded EMA,
  Wilder RSI/ATR, anchored VWAP = Σ(typical×volume)/Σvolume, Market
  Profile two-row value-area expansion, VuManChu WaveTrend 9/12/3 with
  dots only beyond ±53 on closed candles, ZigZag 2.5×ATR confirmed
  swings (no repaint), true median, iterative 20%-cap cap-weighting,
  exact-timestamp rolling change (price precisely X hours ago).
- **496 automated tests** over the shipped code: known-answer fixtures
  computed by hand/Python independently of the JS (EMA, RSI on Wilder's
  published series, ATR, VWAP, value area, Cipher B, TPO), chart
  geometry, sector mapping, data layer, terrain field/pacing and page
  content. Suites: accuracy 73, charts 66, indicators 64, sectors 27,
  data-layer 119, terrain/pages 29, drawings 118 — all passing.
- **Live cross-checks actually run**: JS vs independent Python
  recomputation on the same 1,000 live OKX candles agreed to full
  float precision; aggregated depth verified across 5/7 venues from
  the build VM (Binance/Bybit were geo-blocked there — HTTP 451/403 —
  so those code paths are implemented to spec but still need an
  unblocked-browser check).
- **Honest unknowns**: where taker-buy volume is not published
  (Bybit/OKX candles), delta is shown as unknown, never estimated from
  candle shape. Where no live feed is reachable, tools show
  clearly-labeled simulated data (one coherent seeded price per symbol, so
  every tool agrees) instead of breaking or faking live numbers.
  Before simulated data, a persistent stale-cache serves the last real
  result (hero/strip/ticker/all-tickers, localStorage, 24h max) marked
  stale with its age — including on a fresh load during an outage.
- **No borrowed claims**: reference-site verification numbers
  (604/604 dots etc.) are not republished as ours. A methodology
  cross-check against the reference's three free tools is recorded in
  `docs/accuracy-report.md`.

## Design

v4.4 design system in `assets/styles.css` (single layer, tokens at the
top): near-black bg, orange/teal/blue accents, Archivo Expanded 900
display, Inter UI, JetBrains Mono numbers, house easing
cubic-bezier(.16,1,.3,1), green = bids / rose = asks in ladders and
depth, purple = selling only inside footprint rows. Homepage: animated
WebGL voxel terrain hero raised behind all four headline lines
(autonomous camera drift, undulating columns, fades in after text),
CTAs + stats inside the first viewport at 1440x900 and 1920x743
with margin, live BTC panel with lerped depth bars and in-place
KPI/ladder/ticker updates (2.5s), Enter-terminal disc CTA, floating
chips, outlined marquee,
3-col toolkit with counted filter tabs, partner orbit panel, feature
splits with live widgets, outline-numeral workflow, accuracy count-ups,
community, guides, FAQ. Reveal-on-scroll triggers early; counters
start from their final value so they can never stick at 0. Visual QA:
`tools/screenshot.mjs` (home + 17 tools + feature/guide/auth/dashboard,
desktop 1440 + mobile 390).

## What is real vs approximated (browser-only)

Real, live from public APIs when reachable: klines (14 timeframes,
1m–1M), order-book depth, aggregated 7-venue depth ladder, recent
trades, 24h tickers, funding/open interest, market caps (CoinGecko),
liquidation stream — Binance first, automatic Bybit/OKX fallback,
per-venue availability shown honestly.

Approximations, labeled inside each tool's guide:

- **Footprint / whale bubbles** are rebuilt from public trade archives
  over a recent window; candles outside the returned tape are marked
  "no tape", never filled with invented trades. The **liquidity
  heatmap** records depth on this device and keeps a local archive
  across reloads (~2.5h at 12s cadence, gaps blank); pre-record depth
  history is not published by exchanges.
- **Volume profile / TPO volume rows** spread each candle's volume
  across the price rows it spans (finest practical source candles:
  1m daily → 12h yearly). TPO time rows are exact given the candles.
- **Delta/CVD** is exact on Binance candles (real taker-buy) and
  unknown — labeled as such — on Bybit/OKX candles.
- **Sector map** assignment is editorial (CoinGecko categories,
  hand-merged) and drifts; weights use live caps when available.
- **Drawing tools**: 36 working tools (lines, channels, shapes,
  Fibonacci/Gann, measure/position, annotations) with selection,
  drag-edit, undo/redo and per-symbol on-device persistence.
- **Accounts/unlock** are browser-only. Real referral/UID verification
  needs the partner affiliate API + a backend.
- **No geo relay**: region-blocked venues fall back, serve stale-cache,
  or show labeled simulated data; there is no Singapore relay in the
  browser-only build.

Full gap list with reasons: `docs/parity-checklist.md`
(see the v4.5 status block).

## Phase 3 (backend + launch)

- Partner affiliate API integration: real referral/UID verification,
  real accounts (email verification, password reset), replacing the
  placeholder partner/code and localStorage sessions.
- Websocket collectors + relay for regions where exchanges are
  blocked; 24/7 delta/trade/depth archive for historical footprint,
  heatmap backfill and complete whale/liquidation history.
- Alerts beyond the browser tab (sound, Discord/webhooks), drawing
  templates.
- Domain registration (faizanfaisal.trade) + DNS, analytics, legal
  pages (terms/privacy/risk) before public launch.

## Tests

```bash
for f in assets/*.js; do node --check "$f"; done
node tests/accuracy.test.js     # 73 known-answer / formula tests
node tests/charts.test.js       # 66 chart scaling/axis/geometry tests
node tests/indicators.test.js   # 64 indicator tests
node tests/sectors.test.js      # 27 sector mapping + cap-weight tests
node tests/data-layer.test.js   # 119 heroFeed/ticker/aggregated-depth/stale-cache tests
node tests/terrain.test.js      # 29 terrain field/pacing + pages tests
node tests/drawings.test.js    # 118 drawing geometry/archive tests
# 496 passed, 0 failed (2027-01-02, v4.5.1 audit fixes — docs/audit-fixes.md)

# Visual QA (home + 17 tools + pages, desktop 1440 + mobile 390):
OUT_DIR=docs/screenshots-v45 node tools/screenshot.mjs
```

## Disclaimer

Educational analytics only — not financial advice, not a signal service.
Crypto and leveraged trading carry a high risk of loss, including loss
of your entire capital.
