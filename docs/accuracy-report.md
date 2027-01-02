# Accuracy Report — Faizan Faisal Trades v4.5.1

Dedicated data-accuracy audit, run 2027-01-02. Measured results only.
No 100% accuracy claim is made anywhere in this report; known
limitations are listed at the end. Full evidence:
`docs/audit-track-a.md` (indicators, exchanges, order book),
`docs/audit-track-b.md` (spot/perp paths, footprint, VP/TPO, labels),
`docs/audit-fixes.md` (what was fixed in v4.5.1),
raw outputs in `tools/audit/results-*.json`.

## Test-count reconciliation (195 vs 330 vs 454 vs 496)

All four numbers were real at different times; the documents were not
updated together, which created the apparent contradiction:

- **195** — v4 suite (2027-01-01): accuracy 65, indicators 51,
  sectors 13, charts 66. This was the count in the old version of
  this report.
- **330** — v4.4.1 suite: data-layer, terrain/pages and expanded
  indicator/sector suites added.
- **454** — v4.5 suite: drawings suite (118) added. The README
  accuracy section still listed the older per-suite breakdown, which
  summed to less than the headline — now corrected.
- **496** — v4.5.1 suite after this audit added 42 regression tests.
  This is the current actual count.

## Actual test results (run 2027-01-02, Node, shipped code)

| Suite | Passed | Failed |
|---|---:|---:|
| tests/accuracy.test.js | 73 | 0 |
| tests/charts.test.js | 66 | 0 |
| tests/data-layer.test.js | 119 | 0 |
| tests/drawings.test.js | 118 | 0 |
| tests/indicators.test.js | 64 | 0 |
| tests/sectors.test.js | 27 | 0 |
| tests/terrain.test.js | 29 | 0 |
| **Total** | **496** | **0** |

`node --check` clean on all `assets/*.js`.

Reproduce:

```bash
for f in assets/*.js; do node --check "$f"; done
for t in tests/*.test.js; do node "$t"; done
python3 tools/audit/audit_indicators.py
node    tools/audit/audit_indicator_edges.js
python3 tools/audit/audit_endpoints_live.py
node    tools/audit/audit_api_live.js
node    tools/audit/audit_api_mock.js
node    tools/audit/audit_orderbook.js
```

## Independent indicator verification

Independent Python implementations from published formulas
(TradingView-seeded EMA, Wilder RSI/ATR, anchored VWAP with
volume-weighted bands, CVD klines/trades, VuManChu Cipher B 9/12/3 +
money flow, dots beyond ±53) fed identical inputs to the JS: seeded
synthetic series (random walk n=400, trend-cycle n=600, flat,
monotonic), live OKX BTC-USDT-SWAP 1H/15m (n=299 closed each), live
trades.

Worst max-abs difference across all series: **3.3e-13** (RSI, ATR,
VWAP, CVD exactly 0). Warmup/null patterns matched (EMA period−1,
RSI 14, ATR 13, wt1 27, wt2 29, money flow 59). Cipher dots matched
exactly (live 1H: 12 dots / 49 crosses). Live 1H last values,
JS = Python: EMA9 46956.542624, RSI14 35.934750, ATR14 434.270766,
wt1 −47.513359, wt2 −42.530546.

Fixed: Cipher cross epsilon deadband (monotonic series manufactured
dots from ~2e-14 float noise); CVD no longer resumes accumulating
silently after an unknown-taker-buy bar.

## Exchange-by-exchange results

Live probes of 35 code-used URLs from the build VM, 2027-01-02
16:05 UTC:

| Exchange | Result | Verification |
|---|---|---|
| Binance | HTTP 451 all 10 URLs (geo-block) | Mock-verified parsers only; not live-verified from this VM |
| Bybit | HTTP 403 all 8 URLs (geo-block) | Mock-verified only; not live-verified from this VM |
| OKX | HTTP 200/code 0 all 17 URLs | Live-verified end to end |

OKX-leg bugs found and fixed in v4.5.1: spot ticker volume units
(quoteVolume was inflated ×price, live BTC 1.822e13 vs true 3.882e8);
futures trade/depth contract qty converted to base via ctVal
(CVD/whale USD was 100× for BTC; unknown ctVal fails honestly);
funding countdown used nextFundingTime (one interval late), interval
now from venue data, null funding renders unavailable never 0.0000%;
1000x symbols proper scaling, no silent 1/1000 price; crossed books
rejected/flagged, no fabricated spread, imbalance scope stated.

Aggregated depth synthetic-book tests: duplicate-boundary merging,
stale last-good, missing-venue, all-down contracts correct. Live:
OKX/Bitget/Gate/HTX included, Binance/Bybit errors reported,
Coinbase outlier-excluded by 0.04% mid gate.

## Spot vs perpetual

Silent mixing found, fixed by labeling (7-venue perp aggregation is
a feature, not built): aggregated depth is spot-only and now labeled
spot in Order Flow, Footprint DOM/heatmap, Confluence Zones and
homepage (false spot+perp claim removed); feature previews were
silently spot, now futures; whale venue+market labeled; liquidations
futures-only labeled; hero spot fallback not labeled Perpetual/Live;
sector chip names actual source venue.

## Footprint completeness

Finite tape windows (~36m–8h by timeframe, 40,000-trade cap). Cap
previously kept earliest trades (newest candles "no tape") and the
completeness flag was discarded. Now keeps newest, completeness
propagates to KPI/labels, demo tape never complete, uncovered
candles marked never invented. Unknown taker-buy (Bybit/OKX candles)
delta/CVD shown unknown, never estimated from candle shape.

## Volume Profile / TPO limitations

VP spreads candle volume across rows by range overlap (approximation
of trade-level profile); source 1m daily → 12h yearly, OKX
pagination truncates ~4k candles on long periods; 70% value area
two-row rule can overshoot by construction; buy/sell split only with
real taker-buy on every candle. TPO time rows exact given candles;
day-type/shape are documented heuristics; prior-session DST drift
documented in track B.

## Stale / demo labeling (all 17 tools)

Was one global last-write flag; parallel calls could label mixed
live+demo as live, ticker/dashboard ignored stale/demo. Now
per-result source/demo/stale propagates through every tool, banners
use each tool's own data, marquee/dashboard/widgets/previews respect
labels, stale-cache marked with age (24h max) before labeled
simulated fallback.

## Known limitations

- Binance/Bybit live behaviour unverified from this VM (geo-block);
  needs unblocked-browser check.
- Aggregated depth spot-only (labeled); no perp aggregation.
- No backend: real UID verification/accounts/admin need partner
  API + server; browser unlock is local only.
- Footprint/heatmap history limited to public tape / on-device
  recording; no 24/7 archive.
- VP/TPO approximations above; sector taxonomy editorial/drifts;
  track B §5 M5/M6/M9/M12/M16/M17/M18 await dedicated live
  verification, labeled where shown.
- Liquidation WebSocket / browser CORS not verified from this VM.

No statistic here is borrowed from another site; every number was
measured in this audit.
