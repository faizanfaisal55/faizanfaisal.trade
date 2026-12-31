# Faizan Faisal Trades (FFT) — Crypto Order Flow Terminal

Domain (planned, not yet registered): **faizanfaisal.trade** · Live preview: https://faizanfaisal55.github.io/faizanfaisal.trade/

A static, no-build-step website: a homepage plus 17 in-browser crypto analytics
tools modeled functionally on modern order-flow terminals, with original
branding, logo and text. All data comes from public exchange APIs — no API
keys, no custody, no order placement.

## Run locally

```bash
cd ~/workspace/projects/faizan-flow-terminal
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk also works, but a local server is
recommended so browser API/CORS behavior matches production. Deploying later is
just publishing this folder (e.g. GitHub Pages) and pointing the domain at it.

## File structure

```
index.html            Page shell, meta/canonical (faizanfaisal.trade), unlock modal
assets/config.js      ONE place to rebrand: name, short name, domain, referral
                      code, partner name/link, symbol list
assets/styles.css     v3 premium dark terminal theme (Space Grotesk / Inter /
                      JetBrains Mono), responsive layout
assets/charts.js      v3 chart engine: HiDPI candlestick/line/depth charts with
                      nice-tick axes, time labels, crosshair tooltips, resize
                      handling, volume subplot, profile side panel, sparklines
assets/indicators.js  Pure indicator math (EMA, RSI, OBV, VWAP, ATR, volume
                      profile, Fibonacci swings, WaveTrend, position sizing)
assets/api.js         Binance public API layer + OKX fallback + demo data
assets/sectors-data.js  25-sector / 471-coin mapping with rough cap weights
assets/exchanges.js   Aggregated depth (7 venues), whale prints, liquidation WS
assets/tools.js       The 17 tools (renderers + original guide/FAQ per tool)
assets/app.js         Hash router (#/ home, #/tool/<id>), homepage, auth/unlock
.github/workflows/pages.yml  GitHub Pages deploy on push to main
tests/                Node tests: indicator math + sector mapping
```

## Changing branding / referral

Edit `assets/config.js` only: `name`, `shortName`, `domain`, `referralCode`
(currently placeholder `FFT`), `partnerName`, `partnerUrl`. The header, footer,
modal text and titles update automatically. (The static `<title>`/canonical in
`index.html` should be updated too if the domain changes.)

## The 17 tools

Free, no signup: **Sector Screener, Confluence Dashboard, Position Size
Calculator**.
Free-account gated in the UI (signup/login modal with email + partner UID,
validation, `localStorage` session, plus a local "demo unlock" for testing): Order Flow, Advanced
Footprint Chart, Volume Profile, TPO Chart, RSI Screener, Futures Screener,
Trend Screener, Confluence Zones, Anchored VWAP, Fibonacci Levels, Coin
Report, FFT Signals, RSI Checker, Cipher B Checker.

## v3 (design + chart correctness overhaul)

Premium dark redesign (typography, hero live-depth panel with KPI strip,
icon tool cards, section rhythm, animations, responsive) and a full chart
audit: every graph now goes through `assets/charts.js` — correct price/time
axes with nice ticks, small-coin price precision, right-aligned overlays,
volume subplot, volume profile drawn on the candle price scale, labeled
zone/Fibonacci/VWAP/entry-stop-target lines, CVD zero line + time axis,
Cipher B cross dots, RSI bands, depth bars + cumulative curve with hover
inspection, sparklines/meters in screeners. Chart math is unit-tested
(`tests/charts.test.js`, 40 tests).

## What is real vs approximated (browser-only)

Real, live from public APIs when reachable: klines, order-book depth,
recent trades and 24h tickers (Binance first, automatic OKX fallback when
Binance is geo-blocked — verified live via OKX from the build machine, where
Binance/Bybit were region-blocked); futures funding/open interest from Binance
futures, falling back to labeled demo values if unreachable. When the OKX
fallback serves candles, per-candle taker-buy volume is estimated from the
candle's close position in its range, so bar-stat delta is approximate.
Indicators are computed in-browser from that data with standard formulas.

Approximations, labeled inside each tool's guide:

- **Order Flow** aggregates depth from up to 7 venues (Binance, Bybit, OKX,
  Bitget, Gate, HTX, Coinbase) queried from the browser; venues that are
  region-blocked/CORS-blocked show as unavailable in the venue strip. Whale
  prints come from recent public trades; liquidations stream from the Binance
  futures force-order websocket when reachable, else the panel says so.
  CVD is computed from the most recent 500 public trades.
- **Footprint** is rebuilt from public aggregated-trade archives for the last
  several candles on the selected timeframe. The liquidity heatmap records
  aggregated depth snapshots while the page is open (labeled live recording);
  pre-open depth history is not published by exchanges.
- **Sector Screener** maps 471 coins into 25 sectors with rough cap weights;
  median and cap-weighted (20% per-coin cap) rolling 1H/4H/24H. Rolling 1H/4H
  is sampled from the 140 most liquid mapped coins to respect public API
  limits; 24H covers every live member. Mapping/weights are approximate.
- **Volume Profile** spreads each candle's volume across the bins it spans.
- **TPO** uses hourly letters from public candles (simplified profile).
- **Anchored VWAP** anchors are fixed lookbacks approximating period starts.
- **Confluence Zones / FFT Signals** cluster public levels (volume profile,
  Fibonacci, EMAs, VWAP, round numbers) with ATR tolerance.
- **Cipher B** is an independent WaveTrend implementation from the standard
  public formula.
- **Accounts/unlock** are browser-only: signup/login (email + UID) is stored
  in `localStorage` on the device. Partner name/link/code in `config.js` are
  PLACEHOLDERS; real referral UID verification needs the partner affiliate
  API + a backend (phase 3). The site states this in the modal and partner
  section — it does not claim verification it cannot do.
- If APIs are unreachable (offline, CORS, regional block), every tool falls
  back to a deterministic, clearly-labeled **demo dataset** instead of breaking.

## Phase-3 backend needs

- Websocket collectors + relay for regions where exchanges are blocked, so
  aggregated depth/liquidations are complete everywhere (browser-only v2
  depends on each visitor's region/CORS).
- Recorded trade/depth archive for deep historical footprint and heatmap
  backfill beyond the public archive window.
- Larger sector/coin mapping (1,000+ coins) and cached screener snapshots.
- Real accounts + partner referral/UID verification against the exchange's
  affiliate API; alerts; email verification/password reset.
- Custom domain registration (faizanfaisal.trade) + DNS to GitHub Pages,
  analytics, legal pages (terms/privacy/risk) before public launch.

## Tests

```bash
node tests/indicators.test.js   # 20 indicator tests
node tests/sectors.test.js      # sector mapping + cap-weight tests
node tests/charts.test.js       # 40 chart scaling/axis/geometry tests
for f in assets/*.js; do node --check "$f"; done
```

## Disclaimer

Educational analytics only — not financial advice, not a signal service.
Crypto and leveraged trading carry a high risk of loss.
