# Faizan Faisal Trades (FFT) — Crypto Order Flow Terminal

Domain (planned, not yet registered/deployed): **faizanfaisal.trade**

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
assets/styles.css     Dark terminal theme, responsive layout
assets/indicators.js  Pure indicator math (EMA, RSI, OBV, VWAP, ATR, volume
                      profile, Fibonacci swings, WaveTrend, position sizing)
assets/api.js         Binance public API layer + labeled demo-data fallback
assets/tools.js       The 17 tools (renderers + original guide/FAQ per tool)
assets/app.js         Hash router (#/ home, #/tool/<id>), homepage, lock/unlock
tests/indicators.test.js  Node tests for the indicator math
```

## Changing branding / referral

Edit `assets/config.js` only: `name`, `shortName`, `domain`, `referralCode`
(currently placeholder `FFT`), `partnerName`, `partnerUrl`. The header, footer,
modal text and titles update automatically. (The static `<title>`/canonical in
`index.html` should be updated too if the domain changes.)

## The 17 tools

Free, no signup: **Sector Screener, Confluence Dashboard, Position Size
Calculator**.
Free-account gated in the UI (lock overlay + UID modal + local "demo unlock"
stored in `localStorage`, so everything can be tested): Order Flow, Advanced
Footprint Chart, Volume Profile, TPO Chart, RSI Screener, Futures Screener,
Trend Screener, Confluence Zones, Anchored VWAP, Fibonacci Levels, Coin
Report, FFT Signals, RSI Checker, Cipher B Checker.

## What is real vs approximated (phase 1)

Real, live from public APIs when reachable: klines, order-book depth,
recent trades and 24h tickers (Binance first, automatic OKX fallback when
Binance is geo-blocked — verified live via OKX from the build machine, where
Binance/Bybit were region-blocked); futures funding/open interest from Binance
futures, falling back to labeled demo values if unreachable. When the OKX
fallback serves candles, per-candle taker-buy volume is estimated from the
candle's close position in its range, so bar-stat delta is approximate.
Indicators are computed in-browser from that data with standard formulas.

Approximations, labeled inside each tool's guide:

- **Order Flow** reads one venue's book (not yet aggregated across exchanges);
  CVD is computed from the most recent 500 public trades.
- **Footprint** is built from the recent public-trade window, not a recorded
  historical archive; no liquidity-heatmap history.
- **Sector Screener** maps major coins into 8 sectors (full 1,000+ coin map is
  phase 2); rolling 1H/4H/24H uses medians.
- **Volume Profile** spreads each candle's volume across the bins it spans.
- **TPO** uses hourly letters from public candles (simplified profile).
- **Anchored VWAP** anchors are fixed lookbacks approximating period starts.
- **Confluence Zones / FFT Signals** cluster public levels (volume profile,
  Fibonacci, EMAs, VWAP, round numbers) with ATR tolerance.
- **Cipher B** is an independent WaveTrend implementation from the standard
  public formula.
- **Unlock** is local only: any UID (or demo unlock) opens the tools.
  Real referral verification needs a backend.
- If APIs are unreachable (offline, CORS, regional block), every tool falls
  back to a deterministic, clearly-labeled **demo dataset** instead of breaking.

## Phase-2 backend needs

- Aggregated order-book depth across ~7 exchanges (websocket collectors +
  relay for regions where exchanges are blocked).
- Liquidation and whale-print streams; recorded trade archive for historical
  footprint/heatmap backfill.
- Full sector/coin mapping (1,000+ coins) and cached screener snapshots.
- Real accounts + partner referral/UID verification against the exchange's
  affiliate API; alerts.
- Hosting, domain registration (faizanfaisal.trade), TLS, analytics, legal
  pages (terms/privacy/risk) before public launch.

## Tests

```bash
node tests/indicators.test.js
for f in assets/*.js; do node --check "$f"; done
```

## Disclaimer

Educational analytics only — not financial advice, not a signal service.
Crypto and leveraged trading carry a high risk of loss.
