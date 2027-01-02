# Faizan Faisal Trades (FFT) — Crypto Order Flow Terminal

**v4.1** · Domain (planned, not yet registered): **faizanfaisal.trade** ·
Live preview: https://faizanfaisal55.github.io/faizanfaisal.trade/

A static, no-build-step website: a homepage plus 17 in-browser crypto
analytics tools — order flow, footprint, volume profile, TPO, screeners,
confluence levels, signals and a position size calculator — with original
branding, logo and text. All data comes from public exchange APIs: no API
keys, no custody, no order placement, no paid plan.

Three tools open with no signup (**Sector Screener, Confluence Dashboard,
Position Size Calculator**); the other 14 unlock with a free account
(email + partner-exchange UID). Partner name/link/code in
`assets/config.js` are placeholders until the referral program is
finalized, and the site says so — UID verification is not active yet
(phase 3, below).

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
assets/styles.css     v4.1 design system / tokens (Archivo / Inter /
                      JetBrains Mono, green=buying / purple=selling), responsive
assets/charts.js      HiDPI chart engine: candles, footprint, profiles, depth,
                      crosshair, nice-tick axes, resize handling
assets/indicators.js  Pure indicator math (EMA, RSI, OBV, VWAP, ATR, volume
                      profile, TPO, Fibonacci swings, WaveTrend, sizing)
assets/api.js         Public API layer: Binance → Bybit → OKX fallback,
                      14 timeframes, exact rolling change, coherent demo data
assets/sectors-data.js  25-sector / 1,092-coin mapping (CoinGecko-derived)
assets/exchanges.js   Aggregated depth (7 venues), whale prints, liquidation WS
assets/tools.js       The 17 tools (renderers + original guide/FAQ per tool)
assets/app.js         Hash router (#/ home, #/tool/<id>), homepage, auth/unlock,
                      shell symbol search + 14-TF timeframe controls
tests/                Node test suites (195 + 85 data-layer tests, see below)
docs/parity-checklist.md   parity vs reference: 112/138 at v4, v4.1 fixes noted, gaps annotated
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

Free-account gated (signup/login modal with email + partner UID,
validation, `localStorage` session, plus a labeled local "demo unlock"
for testing; locked tools render a teaser only — the live tool never
runs behind the lock overlay): Order Flow, Advanced OF Chart
(footprint), Volume Profile, TPO Chart, RSI Screener, Futures Screener,
Trend Screener, Confluence Zones, Anchored VWAP, Fibonacci Levels, Coin
Report, FFT Signals, RSI Checker, Cipher B Checker.

Every tool page carries: badge, headline, 4-stat strip, symbol search
(any USDT perpetual) + timeframe controls, the live tool, "What it
shows" feature cards, an original guide, 4-step "how to read it", FAQ,
and 4 related tools.

## Accuracy approach

Numbers are the product, so the method is boring on purpose — full
detail and measured results in `docs/accuracy-report.md`:

- **Published formulas, standard seeding**: TradingView-seeded EMA,
  Wilder RSI/ATR, anchored VWAP = Σ(typical×volume)/Σvolume, Market
  Profile two-row value-area expansion, VuManChu WaveTrend 9/12/3 with
  dots only beyond ±53 on closed candles, ZigZag 2.5×ATR confirmed
  swings (no repaint), true median, iterative 20%-cap cap-weighting,
  exact-timestamp rolling change (price precisely X hours ago).
- **195 automated tests** over the shipped code: known-answer fixtures
  computed by hand/Python independently of the JS (EMA, RSI on Wilder's
  published series, ATR, VWAP, value area, Cipher B, TPO), chart
  geometry, and sector mapping. Suites: accuracy 65, charts 66,
  indicators 51, sectors 13 — all passing.
- **Live cross-checks actually run**: JS vs independent Python
  recomputation on the same 1,000 live OKX candles agreed to full
  float precision; aggregated depth verified across 5/7 venues from
  the build VM (Binance/Bybit were geo-blocked there — HTTP 451/403 —
  so those code paths are implemented to spec but still need an
  unblocked-browser check).
- **Honest unknowns**: where taker-buy volume is not published
  (Bybit/OKX candles), delta is shown as unknown, never estimated from
  candle shape. Where no live feed is reachable, tools show
  clearly-labeled demo data (one coherent seeded price per symbol, so
  every tool agrees) instead of breaking or faking live numbers.
- **No borrowed claims**: reference-site verification numbers
  (604/604 dots etc.) are not republished as ours. A methodology
  cross-check against the reference's three free tools is recorded in
  `docs/accuracy-report.md`.

## Design

v4 design system in `assets/styles.css` (tokens documented at the top of
the file): dark terminal theme, Space Grotesk display / Inter UI /
JetBrains Mono tabular numbers, cyan accent, green = aggressive buying
and purple = aggressive selling throughout (footprint, depth, CVD).
Homepage: live BTC depth-terrain hero (bar per price level, hover
inspection, bid/ask balance bar, 2.5s refresh), 17 tool cards in
reference order, partner lockup, order-flow / how-it-works / VP-TPO /
verification / screeners / comparison / guides / FAQ sections. Fully
responsive with a mobile hamburger nav and compact brand; visual QA
screenshots of all 22 views (desktop + mobile) via
`tools/screenshot.mjs` — see `docs/screenshot-howto.md`. Exact reference
fonts/colors could not be verified from text capture, so v4 uses the
closest freely-available match and says so in the CSS header.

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
  heatmap** records depth from page-open; pre-open depth history is
  not published by exchanges.
- **Volume profile / TPO volume rows** spread each candle's volume
  across the price rows it spans (finest practical source candles:
  1m daily → 12h yearly). TPO time rows are exact given the candles.
- **Delta/CVD** is exact on Binance candles (real taker-buy) and
  unknown — labeled as such — on Bybit/OKX candles.
- **Sector map** assignment is editorial (CoinGecko categories,
  hand-merged) and drifts; weights use live caps when available.
- **Drawing tools**: 5 (trendline, horizontal, rectangle, Fibonacci,
  erase) + price alerts, saved per symbol on-device — not the
  reference's 35+.
- **Accounts/unlock** are browser-only. Real referral/UID verification
  needs the partner affiliate API + a backend.
- **No geo relay**: region-blocked venues fall back or show labeled
  demo data; there is no Singapore relay in the browser-only build.

Full gap list with reasons: `docs/parity-checklist.md`
(112 of 138 items ticked at v4).

## Phase 3 (backend + launch)

- Partner affiliate API integration: real referral/UID verification,
  real accounts (email verification, password reset), replacing the
  placeholder partner/code and localStorage sessions.
- Websocket collectors + relay for regions where exchanges are
  blocked; 24/7 delta/trade/depth archive for historical footprint,
  heatmap backfill and complete whale/liquidation history.
- Alerts beyond the browser tab (sound, Discord/webhooks), drawing
  templates, long-form guides/compare/author pages.
- Domain registration (faizanfaisal.trade) + DNS, analytics, legal
  pages (terms/privacy/risk) before public launch.

## Tests

```bash
for f in assets/*.js; do node --check "$f"; done
node tests/accuracy.test.js     # 65 known-answer / formula tests
node tests/charts.test.js       # 66 chart scaling/axis/geometry tests
node tests/indicators.test.js   # 51 indicator tests
node tests/sectors.test.js      # 13 sector mapping + cap-weight tests
# 195 passed, 0 failed (2027-01-01)

# Visual QA (22 views, desktop + mobile):
OUT_DIR=docs/screenshots-v4-final node tools/screenshot.mjs
```

## Disclaimer

Educational analytics only — not financial advice, not a signal service.
Crypto and leveraged trading carry a high risk of loss, including loss
of your entire capital.
