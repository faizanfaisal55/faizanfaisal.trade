# Accuracy Report — Faizan Faisal Trades v4 data + indicator core

Measured results only. Everything below was actually run on 2027-01-01
from this VM (Node test suites, Python recomputation, live public-API
calls). No reference-site numbers (604/604 dots etc.) are claimed —
those were not re-verified here and must not be published as ours.

## Environment / geo-blocks (measured)

| Endpoint | Result from this VM |
|---|---|
| Binance spot/futures (`api.binance.com`, `fapi.binance.com`) | HTTP 451 restricted location |
| Bybit (`api.bybit.com`) | HTTP 403 CloudFront country block |
| OKX (`www.okx.com`) | HTTP 200 |
| CoinGecko (`api.coingecko.com`) | HTTP 200 |

So live checks below exercised the Binance → Bybit → OKX fallback and
landed on OKX/CoinGecko, with the source labeled `okx`/`coingecko` on
every result. Binance/Bybit code paths are implemented to their public
API specs but could not be live-verified from this VM; they need a
check from an unblocked browser before claiming parity.

## Formulas implemented

- **EMA**: TradingView seeding — first value = SMA of first `period`
  values at index `period-1`, `k = 2/(period+1)`, null warmup.
- **SMA / RMA**: null warmup; RMA is Wilder smoothing (α = 1/period),
  SMA-seeded.
- **RSI(14)**: Wilder — SMA seed of first 14 gains/losses, Wilder
  recursion, first value at index 14, null before (no fake 50).
  Flat series → 50, all-gain → 100, all-loss → 0.
- **ATR**: Wilder RMA of true range (first-bar TR = high−low, as
  TradingView `ta.atr`).
- **OBV**: sign(close change) × volume, seeded 0.
- **Anchored VWAP**: Σ(typical price × volume)/Σvolume from the anchor,
  typical price = (H+L+C)/3; optional volume-weighted σ bands.
- **Volume profile**: each candle's volume split across price rows in
  proportion to range overlap; POC = max-volume row (ties → closest to
  volume-weighted mean price); 70% value area by the standard Market
  Profile **two-row** expansion (compare next-two-rows sums, ties
  expand up); HVN = local max ≥1.5× mean row volume, LVN = local min
  ≤0.5× mean (interior rows); dual POC = second local max ≥80% of POC,
  ≥3 rows away, valley ≤60% of smaller peak. Buy/sell split per row
  only when every candle carries real taker-buy volume, else null.
- **TPO**: 30-min (configurable) UTC-aligned periods, letters A–Z/a–z,
  time POC/VA (two-row rule on TPO counts) + volume POC/VA, IB = first
  2 periods, poor high/low (≥2 TPOs on extreme row), single prints,
  tails, rotation factor. Open type / Dalton day type / shape are
  documented heuristics (thresholds in `indicators.js`), not exact
  Market Profile doctrine.
- **Swings/Fib**: fractal pivots (confirmed only, no repaint) and
  ZigZag with 2.5×ATR reversal filter (final extreme flagged
  `confirmed:false`); retracements 0/.236/.382/.5/.618/.65/.786/1,
  golden pocket = .618–.65 band, extensions 1.272/1.414/1.618.
- **Cipher B**: VuManChu WaveTrend 9/12/3 on HLC3
  (ESA=EMA9, D=EMA9|HLC3−ESA|, CI=(HLC3−ESA)/(0.015·D), WT1=EMA12(CI),
  WT2=SMA3(WT1)); money flow = SMA((close−open)/(high−low)×150, 60) − 2.5
  (flat candle contributes 0); dots only on crosses with WT2 beyond
  ∓53 (buy cross WT2 ≤ −53, sell cross WT2 ≥ +53).
- **CVD**: from trades, aggressive buy = buyer is taker; from candles,
  delta = 2·takerBuy − volume, null where takerBuy is unknown.
- **Bar stats**: volume/delta/Δ%/buy/sell + z-scores vs prior 60 bars,
  standout at |z| ≥ 2.5; delta null when taker side unknown.
- **Median**: true median (mean of middle two for even counts).
- **Cap-weighted mean**: iterative 20% per-coin cap with pro-rata
  redistribution.
- **Rolling change**: exact-timestamp — open of the 1m candle
  containing (now − X hours) vs last 1m close. Not top-of-hour.
- **Position size**: risk$ = portfolio × risk%; position$ = risk$ /
  stop%; price-based variant adds qty/margin/fees.

## Known-answer fixtures (tests/accuracy.test.js)

Hand/Python-computed, independent of the JS under test:

- EMA5 on [10,11,12,11,13,14,13,15,16,15,17]: seed 11.4, last
  15.323182441700963 — JS matches to 1e-12; also matches a direct
  weighted-sum expansion computed in the test.
- RSI14 on Wilder's published example series: idx14 = 70.46413502109705
  (published first value 70.46), idx20 = 62.880718309962404, last =
  45.499497238680405 — JS matches to 1e-9.
- ATR14 fixture: seed 1.4642857142857142, last 1.5047506247396918
  (Wilder; an SMA-of-TR would differ) — matches to 1e-12.
- VWAP fixture: (1000+2400+500)/350 = 11.142857142857142 — matches.
- Value-area fixture row volumes [1,2,3,10,4,2,1,1]: two-row rule
  gives VA rows 1–5 (one-row expansion differs) — JS matches.
- Cipher B deterministic 120-candle fixture (Python): WT1[60] =
  −40.474819776824305, WT1 last −40.88532826099304, WT2 last
  −48.957761278338126, money flow last −4.949282535055774, dots at
  bars 50 buy / 75 sell / 107 buy — JS matches all (1e-9).
- TPO constructed session: periods/letters, IB, POC, poor-high,
  naked-POC logic verified against construction.
- Median [1,2,3,100] = 2.5; rolling 1H on synthetic 1m candles = +10%
  exact at a :37 clock time (top-of-hour would be wrong).

Test suites (all run 2027-01-01): accuracy 65 passed, indicators 51,
sectors 13, charts 66 — **195 passed, 0 failed**.

## Live-data sanity checks actually run

Via `assets/api.js` / `assets/exchanges.js` in Node (source labels
shown are what the code reported):

- `klines(BTCUSDT, 1h, 1000)` → 1000 candles, source `okx`
  (Binance 451 → Bybit 403 → OKX), monotonic times, 0 duplicates,
  0 gaps >1h, `takerBuy: null` (not estimated). Pagination past
  OKX's 300/request cap works; older pages use
  `/market/history-candles`.
- Independent Python recomputation on those exact 1000 OKX candles:
  EMA200 = 48888.26597731413, RSI14 = 42.49249473271067,
  WT1 = −32.80077760328548, WT2 = −29.992858372773796,
  money flow = 0.1762941200687349, Cipher B dots = 55.
  JS produced identical values (EMA200 48888.26597731413,
  RSI14 42.49249473271067, WT1 −32.80077760328548,
  WT2 −29.99285837277398, MF 0.17629412006872602, dots 55).
- `rollingChanges(BTCUSDT, [1,4,12,24])` → all `exact: true`,
  source `okx` (1h −0.312%, 4h +0.364%, 12h −0.608%, 24h +0.023%
  at run time). The 24h window initially returned null because OKX
  `/market/candles` only serves ~1440 recent 1m bars; fixed by
  paging `/market/history-candles`.
- `symbols('spot')` → 502 USDT symbols (OKX), `symbols('futures')`
  → 556. `allTickers24('futures')` → 559 tickers (OKX).
- `klines(BTCUSDT, 4h, 1000, futures)` → 1000 OKX swap candles,
  volume in base-coin units (volCcy), takerBuy null.
- `klines 3d / 1M` → OKX UTC bars (3Dutc/1Mutc) returned aligned
  candles. Bybit 3d aggregation is implemented (1d groups) but
  untestable here (403).
- `depth(BTCUSDT, futures)` → OKX, best bid/ask ordered, spread > 0.
- `aggTradesRange(last 1h)` → 300 trades, source `okx`,
  `complete: false` (recent-trades fallback window), all timestamps
  strictly inside the requested window — no clamping.
- `futuresMeta()` → 556 OKX mark prices, funding fields null (OKX
  funding is per-symbol; `fundingRate(BTCUSDT)` returned the real
  OKX rate 0.0000356668807199 with next funding time).
- `openInterestInfo(BTCUSDT)` → OKX oiCcy value, labeled.
- `marketCaps()` → 978 symbols from CoinGecko top-1000 (duplicate
  symbols keep largest cap); BTC cap $986,882,658,061 at run time;
  `marketCapFor(caps, '1000PEPEUSDT')` resolves to PEPE's cap.
  Returns null on failure (no invented caps).
- `aggregatedDepth(BTCUSDT)` → 5/7 venues live (OKX, Bitget, Gate,
  HTX, Coinbase; Binance 451, Bybit 403 with per-venue errors),
  bestBid ≤ mid ≤ bestAsk, spread 0.01, imbalance reported.
  Two defects were found and fixed during this check: binned
  best bid/ask collapsed to mid (fake zero spread), then raw venue
  tops crossed across venues (negative spread) — best bid/ask are
  now raw venue tops trimmed to the median mid.
- `whaleTrades(BTCUSDT, $100k)` → 0 prints, venue OKX: OKX
  history-trades caps at 100 prints and none reached $100k in that
  window. Honest empty, but the window is small; Binance (1000
  aggTrades) and Bybit linear (1000) are tried first where reachable.
- Demo coherence (forced demo): BTC last close identical across
  15m/1h/1d klines, ticker and depth mid agree with candle price,
  every result labeled `demo`, all 14 timeframes produce valid
  candles, 1000-candle request honored.

## Sector mapping

1,092 coins across 25 sectors (was 471), generated 2027-01-01 by
merging the previous hand map (editorial assignment wins) with
CoinGecko category membership (top 250/category, functional sectors
claim before Layer 1/ecosystems, ≥$3M cap floor for additions,
stablecoins/wrapped/leveraged excluded, one sector per coin).
Weights are market cap in $B at generation time where known
(duplicate-symbol guard prevents a tiny same-ticker coin from
overwriting a major's weight — e.g. a $7M AI token also tickered
"DOT" did not overwrite Polkadot). Live `marketCaps()` should
override weights when available. Assignment is editorial and drifts;
regenerate periodically. Sector sizes range 18 (Move-to-Earn &
Health) to 72.

## What remains approximated, and why

- **Volume profile / TPO volume rows**: candle volume is spread
  uniformly across the candle's range (overlap-proportional). True
  per-price volume needs trade-level data; use 1m source candles to
  minimize error. TPO time rows are exact given the candles.
- **Delta/CVD on Bybit/OKX candles**: taker-buy is not published in
  their candle endpoints, so it is null and delta UI must show
  "unknown" (or use trade-level CVD). Binance candles carry real
  taker-buy. This is deliberate: estimating delta from candle shape
  (the v3 OKX fallback) fabricates order flow.
- **aggTradesRange completeness**: Binance path pages <1h windows +
  fromId and reports `complete`; capped at `maxTrades` (default
  20,000) with `complete:false`. Bybit/OKX fallback is recent-trades
  only, strictly filtered, `complete:false` unless the span covers
  the request. A 6×daily-candle footprint will hit the cap on BTC —
  the UI must label coverage instead of clamping trades.
- **Whale prints**: recent-window only (no recorded tape/backend);
  $20M+ bubbles aggregate whatever tape is supplied
  (`whaleBubbles(trades, candleMs, minUsd)`), they cannot invent
  history the public endpoints don't serve.
- **TPO day/open type, HVN/LVN, dual POC, zone grades**: heuristic
  classifications with documented thresholds, not exchange-published
  values.
- **Demo dataset**: one coherent seeded price path per symbol
  (same price in every tool/TF/ticker/depth), always labeled demo.
  It is not market data and its base prices are static anchors.
- **Binance/Bybit paths**: implemented to spec, not live-verified
  from this geo-blocked VM (451/403). Verify from an unblocked
  browser, especially Binance aggTrades fromId paging and Bybit
  interval/category parameters.
- **Market caps**: CoinGecko free public API, cached 10 min
  (stale up to 24h on failure, labeled `coingecko-stale` in
  `sources()`); duplicate symbols keep the largest cap, which can
  misprice a same-ticker small coin.

## Reference cross-check — free tools (2027-01-01, final QA)

Fetched the three free-tool feature pages on alifaisal.trade
(`/features/sector-screener`, `/features/confluence-dashboard`,
`/features/position-size-calculator`) plus the homepage via text
extraction. **Live widget values were not extractable**: the sector
table, confluence score and calculator output render client-side, and
the extracted text contains only the marketing/guide copy (homepage
depth KPIs extract as "—"). So no live value-vs-value comparison was
possible from this route, and none is claimed. What could be compared
is methodology, and it matches:

- **Sector Screener**: reference = 25 sectors, 1,000+ coins, 3 markets
  (Binance spot / Binance USDT-M / Bybit perps), median default or
  cap-weighted with 20% per-coin cap, exact rolling 1H/4H/24H ("price
  exactly 60 minutes ago, taken from the 1-minute candle"), rotation
  strips from 1H rank vs 1D rank (+3 places = rotating in), 5-min
  auto-refresh, CoinGecko-category map. Ours implements the same
  definitions (1,092 coins mapped; true median; iterative 20% cap;
  exact-timestamp rolling change; rotation strips; 5-min refresh).
  Known deviation: our Bybit-perps market option is not venue-pinned
  in the data layer (Binance→Bybit→OKX fallback), and we have no
  Singapore geo relay — region-blocked venues fall back or show
  labeled demo data instead.
- **Confluence Dashboard**: reference = 20 signals (price vs EMA 200,
  OBV vs its EMA, RSI 14 ≥ 50, price vs matched anchored VWAP) across
  5 timeframes, score = bullish count /20, per-TF /4, closed-candle
  reads, VWAP matching daily↔15m / weekly↔1H / monthly↔4H /
  quarterly↔1D / yearly↔1W, BTCUSDT default. Ours implements exactly
  this contract (same checks, matching, closed-candle reads, default
  symbol). The reference's current BTC score was not in the extracted
  text, so no score comparison is claimed.
- **Position Size Calculator**: reference formula = portfolio × risk%
  ÷ stop%, worked example $5,000 / 1% / 2% → $50 risk, $2,500
  position, excluding fees/funding/slippage, no leverage/margin in
  the core result. This is the one numeric value visible in extracted
  text, and ours reproduces it exactly: same defaults (5000/1/2),
  same formula in `indicators.js positionSize`, asserted in
  `tests/indicators.test.js`, same exclusions note (quantity/margin
  are separate optional extras).
- **Homepage verification claims**: the reference publishes 604/604
  Cipher B dots, 369/369 TPO rows, 10,145 swings / 0 wrong pivots and
  333/333 3D candles. These were visible in extracted text but are
  the reference's measurements, not ours; v4 does not republish them.
  Our equivalents are the 195-test suite and known-answer fixtures
  above, which measure our code against hand/Python computation and
  live OKX data — a different (and smaller) claim, stated as such.

To do a true live value comparison, both sites must be opened in a
real browser on an unblocked network at the same moment (same symbol,
same minute) and the sector table / confluence score read side by
side; small differences are then expected from feed timing and sector
membership, not formula definitions.
