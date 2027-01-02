# Faizan Faisal Trades — v4 Code + Accuracy Gap Audit

Audited: local tree `~/workspace/projects/faizan-flow-terminal/` (v3, live at
faizanfaisal55.github.io/faizanfaisal.trade). Reference parity target:
alifaisal.trade — 17 tools, 3 free (Sector Screener, Confluence Dashboard,
Position Size Calculator), 14 gated. Audit only; no site code was edited.

**Headline:** all 17 tools exist by name and the 3-free/14-gated split matches,
but most gated tools are *lite versions* of the reference: single timeframe
(only 15m/1h/4h/1d/1w exist site-wide), 20 hard-coded symbols, top-20/28-coin
screeners instead of full-market scans, no market-cap data anywhere, spot-only
candles/trades, and several headline features (session VP + naked POCs, $20M
whale bubbles, footprint modes/layouts/alerts, TPO day type, rotation strips,
14-timeframe tables) are absent. Indicator formulas are mostly the right
family but with seeding/warmup/live-vs-closed deviations that make values
disagree with TradingView/exchange numbers — exactly what the homepage
"Methodology" section claims not to do.

## Test results (run 2027-01-01)

| Suite | Result |
|---|---|
| `node tests/charts.test.js` | 40 passed, 0 failed |
| `node tests/indicators.test.js` | 20 passed, 0 failed |
| `node tests/sectors.test.js` | 7 passed, 0 failed |

All 67 pass, but coverage is shallow: no known-answer vectors (e.g. RSI/EMA
vs TradingView on fixed data), no tests for `api.js`, `exchanges.js`,
`tools.js`, `app.js`, footprint/CVD/TPO/sector-change math, and the
cap-weighted test re-implements the function inline instead of importing it
(`tests/sectors.test.js`), so it cannot catch a regression in the real code.

---

## 1. Per-tool parity audit

Legend: ✅ present · ⚠️ present but wrong/lite · ❌ missing.
All tool code is in `assets/tools.js` (`TOOLS[]`, one `render()` per tool)
unless noted. Global constraints affecting every tool are in §3.

### 1.1 Order Flow (`id:"order-flow"`)
- ✅ Aggregated depth ladder: 7 venues (Binance/Bybit/OKX/Bitget/Gate/HTX/
  Coinbase), 1bp bins, stale-venue exclusion, venue strip
  (`exchanges.js: aggregatedDepth/binLevels`). Best part of the codebase.
- ⚠️ CVD: last 500 spot aggTrades only, USD-denominated, resets every load —
  not session/anchored CVD, no spot+futures split, no divergence marker.
- ⚠️ Bar Stats: last 8 bars table (volume/delta/delta% from `takerBuy`,
  formula correct) — not under-chart per-bar stats, no max/min delta, POC,
  buy/sell volume columns.
- ❌ Anchored VWAPs (D/W/M) on the chart. ❌ Session volume profiles
  D/W/M + naked POCs (homepage advertises these — `app.js` home cards).
  ❌ $20M+ whale **bubbles** (has a ≥$100k whale table from one venue's last
  1000 trades, `exchanges.js: whaleTrades`; threshold 200× lower, no bubble
  chart, no size filter control).
- ⚠️ Liquidations: Binance futures `!forceOrder@arr` WS only, symbol-filtered,
  no reconnect, no totals/heatmap; 60s auto-refresh in `app.js: toolPage`
  tears the stream down and restarts it every minute.
- ⚠️ Ladder shows 12 binned levels/side; `bidVol/askVol` computed but unused;
  no cumulative-depth columns, no refresh faster than 60s full re-render.

### 1.2 Advanced OF Chart / Footprint (`id:"footprint"`)
- ⚠️ Footprint is an HTML table (6 candles × 18 fixed price rows, USD
  sell×buy), not a chart. Rows span the whole 6-candle range, so per-candle
  resolution is coarse; no per-candle POC, delta bar, or volume profile.
- ❌ Modes: delta / bid×ask / volume toggle. ❌ Stacked imbalances (only
  single-cell 3:1 ▲/▼; stacked = ≥3 consecutive). ❌ Aggregated spot+futures
  CVD. ❌ VPSV (volume profile session volume). ❌ Drawing tools. ❌ Alerts.
  ❌ 1/2/4 layouts. ❌ Tick-size / rows-per-candle control.
- ⚠️ Liquidity heatmap: live-recording only (honestly labeled), 5s snapshots,
  max 60 kept, no price-line overlay, no intensity scale/legend.
- 🐛 Data bug: `api.js: aggTradesRange` sends startTime+endTime spanning
  6 candles; Binance rejects aggTrades windows ≥1h, so on 1h+ timeframes it
  silently falls back to the latest 1000 trades (seconds–minutes of BTC) and
  the render **clamps out-of-window trades into the first/last candle**
  (`tools.js` footprint: `if(ci<0) ci = …0/last`). Older footprint columns
  are therefore largely fabricated placement, not history. Even when the
  range call succeeds, 1000 trades cannot fill 6 hourly BTC candles.

### 1.3 Volume Profile (`id:"volume-profile"`)
- ✅ POC/VAH/VAL + side profile on candle chart (`indicators.js:
  volumeProfile`, `charts.js: drawCandles` profile panel).
- ⚠️ Built from 300 candles of the selected TF with volume spread evenly
  across each candle's range — not 1m–15m based. On 1d TF that is 300 days
  smeared; POC is an approximation of an approximation.
- ❌ HVN/LVN detection (claimed in tags), naked POC, dual POC, period
  selector daily→weekly→monthly→quarterly→yearly, developing profile,
  buy/sell split profile.

### 1.4 TPO (`id:"tpo"`)
- ⚠️ Letters from 48 hourly candles over a rolling 48h window — not a
  session profile, not 30-min periods, letters wrap modulo 48.
- 🐛 Initial Balance is wrong: `ib = k.slice(-24)` then first 2 hours = the
  same clock hours **yesterday**, not today's session open.
- ❌ Open type, day type (trend/normal/neutral…), naked POC, poor
  highs/lows, single prints, value area, plain-English read. Only POC +
  high/low + (wrong) IB shown.

### 1.5 Sector Screener (`id:"sector-screener"`, free)
- ✅ 25 sectors, median + cap-weighted (20% cap, iterative redistribution —
  sound), strength meter, top coin.
- ⚠️ 471 coins mapped (`sectors-data.js`), not 1000+. Rolling 1H/4H sampled
  from only the 140 most liquid; the rest contribute 24H only.
- 🐛 "Rolling" is not rolling: `h1 = lastClose/prevClose` on 1h candles =
  change since the top of the current hour (0–60 min ago depending on clock),
  `h4` = since 3h+elapsed ago. Guide/FAQ claim "versus price 60 minutes ago"
  — false. True rolling needs 1m/5m candles or timestamped snapshots.
- 🐛 Median bug: `v[Math.floor(len/2)]` = upper-middle for even counts
  (median of [1,2,3,100] returns 3, true 2.5) — biases every sector figure.
- ⚠️ Weights are hand-set relative numbers, not market caps; stale on
  listing/delisting; one sector per coin.
- ❌ Rotation strips (rank history over time), sector drill-down member
  table, breadth (% members green), sortable columns.

### 1.6 RSI Screener (`id:"rsi-screener"`)
- ⚠️ Top-28 **spot** USDT pairs by volume, one TF at a time — not all USDT
  perps. ❌ Live + closed RSI columns. ❌ 15m/1H/4H/D columns side by side.
  ❌ Market-cap filter. ❌ Sort/filter controls, divergence flags.

### 1.7 Futures Screener (`id:"futures-screener"`)
- ✅ Funding (`premiumIndex.lastFundingRate`) + OI (`openInterest` × price)
  for top-20 perps by volume — sources are correct Binance futures endpoints.
- ❌ Rolling 1/4/12/24H change columns (24H only), ❌ market cap, ❌ OI
  change %, ❌ next-funding countdown, ❌ full perp list (20 of ~300+),
  ❌ long/short ratio, basis. 20 sequential OI calls, no caching.

### 1.8 Trend Screener (`id:"trend-screener"`)
- ⚠️ Top-28 spot pairs, 320 candles (not 1000), price-vs-EMA200 + OBV-vs-
  EMA21 logic matches the concept. ❌ By-sector grouping/filter, ❌ full
  market, ❌ distance/strength ranking beyond alignment count.

### 1.9 Confluence Zones (`id:"confluence-zones"`, `zones()` helper)
- ✅ Clusters VP POC/VAH/VAL + Fib 38.2/50/61.8/78.6 + EMA50/200 + anchored
  VWAP + one round number; A/B/C grades by source count; chart + table.
- ⚠️ Merge tolerance 0.9×ATR with running-average price → zone price drifts
  as sources chain-merge; grade counts sources but weights a round number
  equal to the POC. ❌ Market structure (swing HH/HL, prior S/R), ❌ multiple
  round numbers, ❌ zone width/band (single price line), ❌ touches/reaction
  history, ❌ multi-TF zones. ATR itself is SMA-based (see §2).

### 1.10 Anchored VWAP (`id:"anchored-vwap"`)
- ⚠️ D/W/M/Q/6M/Y rows exist but are **rolling lookbacks on daily candles**
  (30d/90d/365d), not calendar anchors; "Daily" = today's single forming
  daily candle, not intraday session VWAP. Guide admits "fixed lookbacks
  approximating".
- ✅ Distance % + above/below. ❌ Previous-period VWAP levels, ❌ VWAP bands
  (±σ), ❌ custom anchor (click a candle), ❌ intraday anchors.

### 1.11 Fibonacci (`id:"fibonacci"`, `indicators.js: swingLevels`)
- ✅ Ratios incl. 61.8/65/78.6, golden pocket highlighted, distance column.
- ⚠️ Swing = highest high / lowest low of last 120 bars (no pivot/fractal
  detection, direction from whichever extreme is older) — frequently picks a
  stale wick, not the last impulsive leg. ❌ Clusters (multiple swings/TFs),
  ❌ 14 timeframes (1 TF at a time, 5 available), ❌ extensions, ❌
  invalidation level.

### 1.12 Coin Report (`id:"coin-report"`)
- ⚠️ Thin: verdict from confluence score + nearest support/resistance +
  funding + TF sub-scores. ❌ EMA stack detail, ❌ VWAP table, ❌ RSI detail,
  ❌ OI/futures detail beyond funding, ❌ written verdict reasoning,
  ❌ sector context. Mostly a re-skin of Confluence Dashboard + Zones.

### 1.13 Confluence Dashboard (`id:"confluence-dashboard"`, free)
- ✅ 5 TF × 4 checks = 20 signals, score + verdict bands. Closest to parity.
- ⚠️ "VWAP" check uses VWAP anchored 60 bars back on every TF (arbitrary;
  on 1w that's 60 weeks). EMA200 seed bias (§2) can flip the trend check.
  All checks binary — no neutral zone (e.g. RSI 49.9 vs 50.1 flips a point).

### 1.14 Signals (`id:"signals"`)
- ✅ Entry zone / stop (1.2×ATR) / target / R:R, honest "no trade" state.
- ⚠️ One mode only — ❌ scalp/day/swing variants; target 2 computed but
  never shown; entry = nearest zone even if far from price (no limit/market
  distinction, no expiry); no invalidation, position-size link, or history/
  track record. Direction purely from confluence score thresholds (≥13/≤7).

### 1.15 RSI Checker (`id:"rsi-checker"`)
- ⚠️ 5 TFs (15m–1w), live/forming candle only. ❌ 1m→monthly range
  (1m/3m/5m/30m/2h/6h/12h/3d/1M absent site-wide), ❌ live vs closed columns.
- ✅ EMA 21/50/100/200 table with above/below coloring; RSI chart with bands.

### 1.16 Cipher B Checker (`id:"cipher-b"`, `indicators.js: waveTrend`)
- ✅ WaveTrend core matches VuManChu: hlc3, ESA=EMA10, D=EMA10|hlc3−ESA|,
  CI=(hlc3−ESA)/(0.015·D), WT1=EMA21(CI), WT2=SMA4(WT1); ±53 zones.
- ⚠️ Money flow is invented: `(RSI14−50)×2`. Original Cipher B money flow is
  volume-weighted candle-body flow, `SMA(((close−open)/(high−low))·volume,60)`
  (scaled). Current line is just rescaled RSI.
- ⚠️ Dots on **every** WT cross; original marks green only on cross-up in
  oversold (≤−53 area) and red only on cross-down in overbought. ❌
  Divergence lines/dots, ❌ VWAP overlay, ❌ all-timeframe table (single TF),
  ❌ WT histogram (WT1−WT2).

### 1.17 Position Size Calculator (`id:"position-size"`, free)
- ✅ Correct core math (`indicators.js: positionSize`), guards, live calc.
- ⚠️ % -stop input only — ❌ entry/stop price inputs, ❌ leverage/margin/
  liquidation estimate, ❌ fees, ❌ coin quantity output. Closest to parity
  after the dashboard.

---

## 2. Indicator accuracy defects, ranked by severity

### S1 — Values users will compare against TradingView and find wrong
1. **EMA seeding** (`indicators.js: ema`): seeded with `values[0]`, output
   from bar 0. TradingView seeds with SMA of first `period` values. With the
   320 bars most tools fetch, EMA200 still carries 4.1% seed weight
   ((1−2/201)^320); measured 0.13% deviation on a synthetic walk — enough to
   flip price-vs-EMA200 checks near the line and visibly offset EMA200 vs TV.
   Homepage claims "EMAs seeded the conventional way" — they are not.
2. **Live vs closed candles**: every tool uses the forming candle as the last
   value (RSI, EMA, OBV, confluence, screeners) with no closed-candle option
   or labeling per value. Reference shows live **and** closed. Homepage
   claims "closed-candle reads where repainting would mislead" — not
   implemented anywhere.
3. **Sector rolling change is clock-anchored, not rolling** (§1.5) and the
   **median is upper-middle** for even counts. Both distort the flagship
   free tool's ranking.
4. **Footprint trade placement** (§1.2): ≥1h aggTrades range rejection +
   clamping fallback fabricates older columns.
5. **OKX fallback fabricates taker flow** (`api.js: okxKlines`):
   `takerBuy` estimated from `(close−low)/(high−low)` — invented delta fed
   into Bar Stats/CVD-adjacent reads with no labeling when Binance is blocked
   (demo banner does not appear; `setDemo(false)`).

### S2 — Wrong method, right family
6. **ATR** (`indicators.js: atr`): SMA of TR, not Wilder RMA. Affects zone
   tolerance, signal stops. **SMA** uses partial windows at the head
   (values from bar 0), contaminating WT2 and early ATR.
7. **RSI** (`indicators.js: rsi`): Wilder smoothing itself is correct
   (SMA seed of first 14 diffs, then Wilder recursion — matches TV), but
   warmup bars are filled with fake `50` (chart shows a flat 50 line; any
   consumer reading early values gets fiction), and with only 120 bars in
   the RSI Screener the seed still influences the print vs TV's longer
   history. Return `null` for warmup instead.
8. **Volume Profile binning** (`indicators.js: volumeProfile`): fixed bin
   count over full range, candle volume spread uniformly across its range
   (ignores where in the candle volume traded; a long-wick candle smears
   volume into empty prices). Value-area expansion adds one row at a time
   choosing the larger neighbor; standard Market Profile adds **two rows**
   per side and compares sums — VAH/VAL can differ by a bin. POC tie → first
   (lowest) bin. No tick-size awareness (PEPE vs BTC same 44 bins).
9. **TPO construction** (§1.4): rolling 48h hourly, wrong IB anchor.
10. **Anchored VWAP anchors** (§1.10): rolling-day lookbacks, daily-candle
    granularity. Formula itself (typical price × volume / volume) is correct.
11. **Fib swing detection** (§1.11): range extremes, no pivots.
12. **Cipher B money flow + dot rules** (§1.16).
13. **CVD** (§1.1): 500-trade window, spot only, USD units; taker-side
    classification itself is correct (`isBuyerMaker` → aggressive sell;
    OKX `side` mapping in `exchanges.js`/`api.js` also correct).

### S3 — Smaller / cosmetic-but-misleading
14. **OBV** (`indicators.js: obv`): formula correct (sign of close change ×
    volume); seeded 0 — fine, but EMA21-of-OBV inherits EMA seeding issue.
15. **Funding/OI sources**: correct endpoints; OI USD = contracts×last price
    (correct for USD-M). But `futuresMeta` demo fallback invents funding
    rates, and no `nextFundingTime`/mark-index basis shown.
16. **Demo-data mixing** (`api.js`): each call independently falls back
    Binance→OKX→demo and flips a global flag; one screen can mix live,
    OKX-estimated, and demo series while the banner reflects only the last
    call. Demo base prices are hard-coded (BTC 97,400) and go stale.
17. **Homepage copy overclaims** (`app.js` home): session VP/naked POCs,
    closed-candle reads, conventional EMA seeding, "400+ coins" (471 mapped,
    ~140 sampled for 1H) — copy must match shipped math or vice versa.

---

## 3. Platform-level gaps (affect all tools)

- **Symbols**: 20 hard-coded (`config.js`), no search/autocomplete, no
  arbitrary pair. Reference tools accept any coin.
- **Timeframes**: 5 (`15m,1h,4h,1d,1w`) vs reference 14 (1m→monthly).
  `api.js` OKX bar map and demo step map likewise incomplete; no kline
  pagination (Binance 1000/request unused headroom; OKX capped 300), so
  "1000 candles" and yearly profiles are impossible today.
- **Market cap**: no source at all (needs CoinGecko/CoinMarketCap or
  supply×price table) — blocks RSI/Futures mcap filters and true
  cap-weighting.
- **Spot-only**: `api.js: klines(...,futures)` exists but is never called
  with `futures=true`; CVD/footprint/depth are spot while reference
  aggregates spot+futures. No WebSocket streaming except liquidations;
  refresh = 60s full re-render on 3 tools, manual elsewhere.
- **Gating is cosmetic**: locked tools still render fully behind a blur
  overlay (`app.js: toolPage` runs `render()` regardless); unlock is
  localStorage + a public "Demo unlock" button. Fine for a demo, not parity
  with a real account gate (needs backend + UID verification, already noted
  in `config.js` as phase 3).
- **No persistence/sharing**: no saved layouts, watchlists, alerts, URL state
  (symbol/TF not in hash), or export.
- **Rate limits**: screeners fire 28–140 kline calls per load with no cache;
  full-market scans (300+ perps × 4 TF) will hit Binance weight limits from
  the browser — v4 needs batching/caching or a small backend/proxy. This is
  the main architectural decision for v4.

---

## 4. Concrete v4 implementation plan

### Phase A — Accuracy fixes (no new features; do first, small diffs)
1. `indicators.js`: TV-style EMA (SMA seed, `null` warmup); Wilder ATR;
   SMA `null` warmup; RSI `null` warmup; VP two-row value-area expansion +
   tick-aware bin option; Cipher B real money-flow + dot rules (dots only
   in OB/OS zones) + WT histogram; add `pivotSwings()` for Fib/zones.
2. `api.js`: add `closedOnly` handling (drop forming candle where labeled);
   paginated `klines` (loop with `endTime`, up to 1000+); full TF map
   (1m…1M) for Binance+OKX+demo; stop fabricating OKX `takerBuy` (return
   `null`, tools degrade gracefully); per-call source tag (`live/okx/demo`)
   instead of global flag; aggTrades paging by `fromId`/≤1h windows.
3. `tools.js`: true rolling sector change from 5m candles (price 12/48 bars
   back ≈ 1H/4H) or timestamped ticker snapshots; fix median; TPO session
   anchor (UTC day, 30m letters) + correct IB; footprint: remove trade
   clamping, page aggTrades properly, label coverage honestly.
4. `app.js`: correct homepage methodology/feature copy to match reality.
5. `tests/`: known-answer vectors for EMA/RSI/ATR/VWAP/VP vs reference
   values; import real cap-weight/median (extract to `indicators.js`);
   footprint/TPO/sector-change unit tests.

### Phase B — Data layer for parity
6. Symbol universe: fetch Binance exchangeInfo (spot+perps), searchable
   picker in `app.js`; keep 20-symbol quick list.
7. Market-cap source (CoinGecko free tier w/ cache, or bundled supply table
   refreshed at build) → `assets/mcap.js`; wire into screeners + sector
   cap-weighting (replace hand weights).
8. Futures data: use `futures=true` klines; aggregated spot+futures CVD
   (Binance spot+fapi aggTrades); funding countdown + OI history
   (`openInterestHist`) for OI change; rolling changes via 5m/15m klines.
9. Caching layer in `api.js` (TTL per endpoint) to survive full-market
   scans; decide browser-only vs tiny proxy for 1000-coin sector scan.

### Phase C — Tool upgrades (in reference-impact order)
10. **Screeners to full market**: RSI (all perps, 15m/1H/4H/D live+closed
    columns, mcap filter), Futures (rolling 1/4/12/24H, funding, OI, vol,
    mcap), Trend (1000 candles, by-sector grouping), Sector (1000+ coins,
    rotation strips from stored rank snapshots in localStorage, drill-down).
11. **Order Flow**: session VP D/W/M + naked POC tracker, anchored VWAPs
    D/W/M overlay, $20M whale bubble chart (size threshold control),
    session CVD spot+futures, bar-stats strip under chart.
12. **Advanced OF Chart**: real canvas footprint (delta/bid×ask/volume
    modes, stacked-imbalance detection, per-candle POC/VPSV), heatmap with
    price overlay, drawing tools (line/rect/measure), price/delta alerts,
    1/2/4 layouts. Largest single item — likely split into its own module
    `assets/footprint.js`.
13. **VP/TPO**: period selector (daily→yearly) built from 1m–15m candles,
    HVN/LVN, naked/dual POC; TPO open/day type, poor highs/lows, naked POC,
    plain-English read generator.
14. **Levels**: Anchored VWAP calendar anchors + previous-period levels +
    bands + click-to-anchor; Fib pivot swings + multi-TF clusters (14 TFs);
    Zones add structure levels + zone bands + weighted grades.
15. **Checkers/report/signals**: RSI Checker 1m→1M live+closed; Cipher B
    all-TF table + divergence; Coin Report full sections + written verdict;
    Signals scalp/day/swing modes + TP1/TP2 + invalidation.
16. **Position Size**: entry/stop price mode, leverage/margin/liquidation,
    fees, quantity output.

### Phase D — Product parity
17. Real gating/backend decision (UID verification, server-side tool data),
    URL state (`#/tool/<id>?s=&tf=`), watchlist, alert persistence.
18. Visual QA pass vs reference at desktop+mobile widths before calling v4
    done (per standing quality bar: charts numerically correct, not just
    present).

**Effort shape:** Phase A is days and removes the "numbers don't match"
risk. Phase B is the unlock for most parity items. Phase C items 10–11 are
the visible parity jump; item 12 (Advanced OF Chart) is the long pole and
the one place a backend/recorded tape may be needed for true history.
