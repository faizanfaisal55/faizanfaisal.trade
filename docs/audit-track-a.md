# FFT Accuracy Audit — Track A (indicators, exchange integrations, order book)

Date: 2027-01-02 (live probes 16:04–16:07 UTC). Scope: `assets/indicators.js`,
`assets/api.js`, `assets/exchanges.js` at v4.5. No site files were edited;
audit scripts and raw results are new files under `tools/audit/`.

Reproduce:

```bash
python3 tools/audit/audit_indicators.py        # JS vs independent Python refs
node    tools/audit/audit_indicator_edges.js   # degenerate inputs
python3 tools/audit/audit_endpoints_live.py    # HTTP probe of code-used URLs
node    tools/audit/audit_api_live.js          # live api.js/exchanges.js calls
node    tools/audit/audit_api_mock.js          # Binance/Bybit/OKX fixtures
node    tools/audit/audit_orderbook.js         # synthetic aggregated books
```

Raw outputs: `tools/audit/results-*.json` (indicators, indicator-edges,
endpoints-live, api-live, api-mock, orderbook).

## Verdict summary

Indicator math is correct: every series matches an independent Python
reference to floating-point noise (worst max-abs diff 3.3e-13) on synthetic
and live data, with one degenerate-case exception (Cipher B dots, A9).
The real accuracy problems are **unit/symbol mapping bugs in the OKX leg**
of `api.js` — which is the leg that actually serves visitors who cannot
reach Binance/Bybit (including this VM: Binance 451, Bybit 403, OKX 200).

| # | Severity | Finding |
|---|----------|---------|
| A1 | High | OKX **spot** `ticker24`/`allTickers24`: `volume` is USDT quote volume, `quoteVolume` inflated ×price (live BTC: 1.822e13 instead of 3.882e8). Distorts volume ranking across symbols. |
| A2 | High | OKX **futures** `aggTrades`: `qty` is contract size, not base qty → trade CVD (USD) and whale USD overstated by 1/ctVal (100× for BTC, 1e7× per-contract for PEPE). |
| A3 | Medium | OKX **futures** `depth`: book qty in contracts, unconverted (heroFeed converts; depth does not). Cross-venue qty sums mix units. |
| A4 | Medium | OKX `fundingRate`: returns `nextFundingTime` (settlement after next) → countdown one interval (8h BTC) late vs Binance/Bybit legs. |
| A5 | Medium | 1000x symbols (`1000PEPEUSDT`) map to non-existent OKX instId `1000PEPE-USDT-SWAP` (code 51001); OKX universe instead yields `PEPEUSDT` at 1/1000 the price scale. |
| A6 | Medium | OKX `futuresMeta` funding/index/next-funding are null for all symbols (live 556/556); downstream `tools.js` renders `(+null*100).toFixed(4)+"%"` = **"0.0000%"** funding instead of unavailable. |
| A7 | Low | `heroFeed` accepts crossed books (negative spread); OKX `qtyUnit` mislabels base as "contracts" whenever ctVal==1 (340/556 live USDT swaps). |
| A8 | Medium | `aggregatedDepth`: crossed books silently trimmed into a fabricated positive spread; locked/one-sided books dropped or mutually outlier-excluded; reported spread ≠ binned ladder spread; imbalance is displayed-bins-only, scope unstated. |
| A9 | Low | Cipher B cross detection has no epsilon deadband: on a perfectly monotonic series wt1≈wt2≈±66.666…, float noise manufactures crosses/dots. |
| A10 | Low | `cvdFromKlines` points after a null-takerBuy bar resume accumulating (excluding the unknown bar) while `complete=false`; `openInterest()` returns an invented demo number with the label dropped; `depth()` trusts venue level order. |

---

## 1. Indicator verification (`assets/indicators.js`)

Method: independent Python implementations written from published formulas —
TradingView-seeded EMA (SMA of first `period` values at index period−1,
k=2/(period+1)), Wilder RSI/ATR (SMA seed, then Wilder recursion; first-bar
TR = high−low), anchored VWAP = Σ(tp·v)/Σv with tp=(H+L+C)/3 plus
volume-weighted stdev bands, CVD from klines (delta = 2·takerBuy − volume)
and from trades (signed by taker side), VuManChu Cipher B (HLC3, WT 9/12/3,
dots only on crosses with wt2 beyond ±53, money flow
SMA((close−open)/(high−low)·150, 60) − 2.5). Identical inputs were fed to
the JS via `tools/audit/js_eval.js` (node `require` of `indicators.js`).

Datasets: seeded synthetic random walk (seed 42, n=400, anchor 50),
trend+cycle (seed 7, n=600, anchor 100), flat (n=100), monotonic up/down
(n=100), 500 seeded synthetic trades; live OKX `BTC-USDT-SWAP` candles
1H and 15m (300 fetched, forming candle dropped → n=299 closed) and 100
live history-trades each. Live 1H span 2026-12-21T05:00Z →
2027-01-02T15:00Z, last close 46908.2; 15m span 2026-12-30T13:15Z →
2027-01-02T15:45Z, last close 46908.2.

Worst diffs across all 7 datasets (null patterns matched everywhere):

| Series | Compared points | Max abs diff | Max rel diff | First non-null |
|--------|---------------:|-------------:|-------------:|---------------:|
| EMA 9 / 20 / 200 | 1842 / 1765 / 802 | 1.4e-14 / 2.8e-14 / 1.5e-11 | ≤8e-16 | idx 8 / 19 / 199 |
| RSI 14 (Wilder) | 1800 | 0 | 0 | idx 14 |
| ATR 14 (Wilder) | 1807 | 0 | 0 | idx 13 |
| Anchored VWAP + ±1σ/±2σ bands | 1748 each | 0 | 0 | anchor idx |
| Cipher wt1 / wt2 | 1709 / 1695 | 3.3e-13 / 2.8e-13 | 1.3e-14 / 1.6e-11 | idx 27 / 29 |
| Cipher money flow | 1485 | 9.9e-14 | 2.0e-13 | idx 59 |
| Cipher histogram | 1695 | 1.7e-13 | (rel meaningless at ≈0 crossings) | idx 29 |
| CVD klines qty + USD | all points | 0 | 0 | — |
| CVD trades qty + USD | all points | 0 | 0 | — |

Sample last values, live OKX 1H (JS = Python to the digits shown):
EMA9 46956.542624, EMA20 47321.472479, EMA200 48456.936213,
RSI14 35.934750, ATR14 434.270766, VWAP(anchor 0) 48287.984374,
wt1 −47.513359, wt2 −42.530546, money flow −11.285903.
Live 15m: EMA9 46696.575249, RSI14 51.127138, ATR14 280.666730,
wt1 −61.160062, wt2 −70.566605, money flow −3.562754.
Cipher dots matched Python exactly on random-walk (20 dots / 77 crosses),
trend-cycle (17/24), flat (0/0), live 1H (12/49) and live 15m (12/54).

Edge cases verified (`audit_indicator_edges.js`): EMA leading nulls seed
correctly; mid-series null resets seeding (documented behaviour); RSI
flat→50, all-up→100, all-down→0, too-short→all null; ATR gap TR correct
(max(H−L, |H−prevC|, |L−prevC|)); VWAP zero-volume prefix → null until
volume arrives, anchor beyond end → all null; CVD trades sorts unsorted
input; Cipher warmup wt1@27, wt2@29, moneyFlow@59; flat series wt=0,
money flow −2.5, no dots. Live OKX klines carry `takerBuy: null`, and
`cvdFromKlines` correctly returns `complete:false`, `cvd:null` there —
delta is never estimated from candle shape.

Bugs / caveats in this area:

- **A9 (Cipher epsilon):** monotonic-up 100 bars: JS emits a sell dot at
  idx 35 from a cross where wt1=66.66666666666667 vs wt2=66.66666666666669
  (diff 2e-14); monotonic-down emits a buy dot at idx 36 similarly, and the
  Python reference (same formulas, different float order) produces
  different spurious dots (36/59/84). Exact-arithmetic wt1/wt2 converge to
  equality and never re-cross; any |wt1−wt2| deadband (e.g. 1e-9) fixes it.
  Real noisy data is unaffected (all other datasets matched exactly).
- **A10a (CVD resume):** klines [delta +60, takerBuy null, delta −40] →
  points cvd [60, null, **20**], `complete:false`, final `cvd:null`. The
  resumed point silently excludes the unknown bar; a consumer plotting
  points without checking `complete` shows a wrong cumulative level.
- Warmup convention note: wt1 first appears at idx 27 because the `d` EMA
  seeds on the first 9 non-null |ap−esa| values (idx 8–16) and wt1 seeds
  on 12 ci values (idx 16–27). This follows the stated TradingView-seeded
  EMA convention consistently in JS and reference; it is a convention
  choice vs Pine `na` handling, not an arithmetic error.

## 2. Exchange integrations (`assets/api.js`, `assets/exchanges.js`)

### Live reachability from this VM (2027-01-02T16:05Z)

35 code-used endpoint shapes probed (`audit_endpoints_live.py`); the code
uses no Binance data-api mirrors, so none were tested.

- **Binance: HTTP 451 on all 10 probes** (`api.binance.com/api/v3` and
  `fapi.binance.com/fapi/v1`: klines, ticker/24hr, depth, aggTrades,
  premiumIndex, openInterest) — "Service unavailable from a restricted
  location…".
- **Bybit: HTTP 403 on all 8 probes** (`api.bybit.com/v5`: kline spot/linear,
  tickers, orderbook, recent-trade, instruments-info) — CloudFront
  country block, non-JSON body.
- **OKX: HTTP 200, `code:"0"` on all 17 probes** (candles/history-candles
  spot+swap, ticker/tickers, books, history-trades, funding-rate,
  open-interest, mark-price, instruments).

Consequence: every `api.js` call from this VM fell through
Binance → Bybit → **OKX** and was labelled `source:"okx"`; `heroFeed`/
`tickerStrip` (Bybit → OKX → Binance) likewise served OKX. Fallback and
source labelling work as documented. Binance/Bybit parsers below are
therefore **mock-verified only** (recorded-shape fixtures), not live.

### Live end-to-end results (`audit_api_live.js`, 16:05:40Z)

- `klines` futures 1h limit 350 → okx, n=350 (pagination past the 300 cap
  works live), monotonic times, 0 duplicates, all `takerBuy:null`.
  Spot 1h, futures 1d and 3d (`3Dutc`) also okx/correct shape.
- `ticker24` futures → okx, last 46918.7, volume 146517.36 (base BTC),
  quoteVolume 6.874e9 (base×last approximation). **Spot → volume
  388204377.59, quoteVolume 1.8225e13 (A1).**
- `allTickers24` spot n=505 / futures n=559, both okx; spot BTC row has
  the A1 inflation, and top-by-quoteVolume is BTC 1.822e13 > ETH 2.777e11
  > ZEC 6.989e10 — ranking is price-weighted garbage on the spot leg.
- `depth` spot top bid [46963.9, 0.216742 BTC]; futures top bid
  [46943.5, **1166.24 contracts**] (A3). Spread 0.1 both.
- `aggTrades` futures n=100 ascending, qty in contracts (min print 0.01);
  spot qty in base BTC. Side mapping correct (see mocks).
- `fundingRate` → okx, rate 2.066e-5, `nextFundingTime` 1798963200000
  (2027-01-03T08:00Z) although the upcoming settlement was
  2027-01-03T00:00Z (A4); mark/index null.
- `openInterestInfo` → okx, 33638.27 (base BTC, `oiCcy`) — unit-consistent
  with Binance `openInterest` and Bybit `openInterest` (both base).
- `futuresMeta` → okx, n=556, BTC mark 46950.4, funding/index/next null
  for 556/556 (A6).
- `symbols` futures n=556 / spot n=502 via OKX; futures has `PEPEUSDT`,
  no `1000PEPEUSDT` (A5). Note `allTickers24` counts (559/505) exceed
  `symbols` counts (556/502) — ticker list includes non-`live` instruments.
- `heroFeed` → okx, last 46954, funding 2.066e-5, OI $1.578e9 (`oiUsd`),
  volume24h $6.881e9, bidQty 8.0735 / askQty 10.8724 **base** (ctVal
  conversion worked), bidPct 42.61, qtyUnit "base", spread 0.1.
- `aggregatedDepth` live: included OKX/Bitget/Gate/HTX; Binance error
  "HTTP 451…", Bybit "HTTP 403"; Coinbase answered but was outlier-excluded
  (mid 46993.385 vs median 46973.135, +0.043% > 0.04% gate). Reported
  spread 0.01 (Bitget raw tops) vs binned ladder tops
  46977.832 − 46968.438 = 9.395 (A8); imbalance 0.5076 over 50 1bp bins
  (bidVol 65.60 / askVol 63.62 BTC).

### Mock-verified parsing (`audit_api_mock.js`)

Correct: Binance kline field indices incl. `takerBuy=k[9]`, `trades=k[8]`;
Bybit kline `[t,o,h,l,c,vol,turnover]`, newest-first reversed to ascending,
`takerBuy:null`; OKX kline volume spot=`vol` (base), swap=`volCcy` (base),
quoteVolume=`volCcyQuote`, `confirmed` flag; bar maps for all 14 TFs
(OKX `1Dutc/3Dutc/1Wutc/1Mutc`, Bybit `D/W/M`, 3d aggregated from 1d in
UTC epoch groups of 3, partial first/current groups not flagged);
OKX pagination (350 = 300 + 50 via `history-candles?after=…`, 0 dupes);
aggTrades side mapping all venues (Binance `m`, Bybit/OKX taker `side`
sell ⇒ `isBuyerMaker:true`), ascending output; `aggTradesRange` 59-minute
windows with strict [start,end] filtering; malformed payloads
(Binance error object, Bybit `retCode≠0`, OKX `code≠0`) fall through to
the next venue; all-venues-down yields labelled demo for
klines/ticker/depth/trades/hero and `unavailable`+nulls for funding.

Bugs (observed values in `results-api-mock.json`):

- **A1:** OKX spot ticker fixture vol24h=8190.84 BTC, volCcy24h=
  386953760.25 USDT → code returns volume=386953760.25,
  quoteVolume=1.8187e13. For spot, `volCcy24h` is already quote currency;
  code treats it as base (true only for swaps). Same in `allTickers24`.
  Fix: spot `volume=+vol24h`, `quoteVolume=+volCcy24h`.
- **A2:** OKX futures trades fixture sz=2.42 → qty 2.42 (contracts;
  =0.0242 BTC). `cvdFromTrades` USD and whale-USD thresholds overstate by
  1/ctVal. Live proof: indicator audit's 100 live OKX swap trades gave
  CVD −27,160,755 "USD" using raw qty; true base-qty CVD is −271,608 USD.
  Fix: multiply OKX swap `sz` by ctVal (as heroFeed does for books).
- **A3:** OKX futures depth fixture bid qty 1166.24 returned unconverted.
  Fix: same ctVal conversion, or label the unit on the result.
- **A4:** OKX funding fixture fundingTime=1798934400000,
  nextFundingTime=1798963200000 → code returns the latter. Fix: use
  `fundingTime` for the upcoming settlement.
- **A5:** `okxInst("1000PEPEUSDT","futures")` = `1000PEPE-USDT-SWAP`;
  live OKX returns code 51001 for it, while `PEPE-USDT-SWAP` trades at
  3.4226e-6 (ctVal 10,000,000 PEPE). Any 1000x symbol selected from a
  Binance/Bybit universe silently loses the OKX leg; from an OKX universe
  it appears as `PEPEUSDT` at 1/1000 price scale.
- **A7:** heroFeed Bybit fixture crossed book (bid 101 > ask 100.5) →
  accepted, spread −0.5, spreadPct −0.496; duplicate price levels kept
  (qty sums still correct). Empty ask side correctly rejects the venue.
  OKX ctVal=1 fixture (SOL) → base quantities labelled
  `qtyUnit:"contracts"`; live, 340/556 USDT swaps have ctVal==1.
- **A10b:** all-venues-down `openInterestInfo` invents 53249.90 for BTC
  (hash range 12000–102000, `source:"demo"`), but `openInterest()` returns
  the bare number and `tools.js` shows it × price as a USD OI KPI.
  Funding, by contrast, honestly returns null/`unavailable`.
- **A10c:** `depth()` with unsorted fixture bids [99,100,100,98(qty0)]
  reports bestBid 99 and spread 3 (true 100 / 1); duplicates and
  zero-qty levels pass through. Real venues return sorted books, so this
  is robustness only. Also arbitrary `limit` is passed to Binance futures
  depth, whose valid limits are an enum (5/10/20/50/100/500/1000) —
  unverifiable live here (451); current callers pass 50.

### Not verified live (geo-blocked or out of scope)

All Binance/Bybit live behaviour (field semantics beyond recorded shape,
rate limits, `aggTradesRange` fromId paging past 1000 trades/window,
Bybit 3d live aggregation, Bybit instruments pagination past limit=1000,
Binance exchangeInfo filtering); OKX deep history pagination beyond the
350-bar live check (mock-verified); the Binance futures liquidation
WebSocket in `exchanges.js` (not exercised); browser CORS behaviour
(node fetch has no CORS — venue reachability from a visitor's browser
will differ, which is exactly what the fallback chain is for).

## 3. Order-book spread / imbalance / aggregation (`exchanges.js`)

Code paths: `aggregatedDepth` (7 spot venues: Binance, Bybit, OKX, Bitget,
Gate, HTX, Coinbase), `normalizeLevels` (sort, merge duplicate prices,
drop qty≤0, cap 50), `binLevels` (1bp default bins, bids floor / asks
ceil), median-mid outlier gate 0.04%, stale last-good merge (≤45s),
spread from raw venue tops trimmed to median mid, imbalance =
bidVol/(bidVol+askVol) over returned bins. Synthetic tests in
`audit_orderbook.js` / `results-orderbook.json`:

- **Normal (3/7 venues, 4 missing):** correct median mid, missing venues
  excluded with per-venue errors, stale last-good merged and labelled
  when a venue drops (and excluded under `freshOnly`). But reported
  spread 1.0 (raw tops 9999.5/10000.5) ≠ binned ladder spread
  10001 − 9999 = 2.0 that `tools.js` displays; live example in §2
  (0.01 vs 9.395). Two different "spreads" on one screen.
- **Duplicate boundary price:** correct everywhere — within-venue
  duplicates merge (100: 1+3=4, cap-50 boundary duplicate 51: 1+7=8),
  cross-venue exact-boundary prices sum into one bin (100.0 → qty 5;
  aggregated 10000 → qty 7, 10010 → qty 5).
- **Crossed book (single venue bid 101 / ask 100):** not rejected or
  flagged; crossing levels trimmed at median mid 100.5, aggregate
  fabricates bestBid 98.9925 / bestAsk 102.0075 / spread 3.015 from
  deeper levels, imbalance 0.4286 over the remainder only.
- **Locked book (bid=ask=100):** strict `l<mid`/`l>mid` filters drop
  both sides → `empty:true`, best/spread/imbalance null, yet
  `source:"live"`, venuesLive 1. `aggregatedBook()` then falls back to
  single-venue `depth()`.
- **Empty side:** two one-sided venues (mids 99 / 99.5) mutually
  outlier-exclude against median 99.25 → aggregate empty/unavailable
  despite two answers. Single one-sided venue (bids 99×2, 98×1): top
  level bins to exactly mid and is dropped by the strict filter →
  bidVol 1 (not 3), bestBid 97.9902, imbalance 1.0, spread null.
- **Outlier gate:** fresh venues >0.04% from median mid are excluded
  (not just stale ones, despite the comment); `venuesLive` counts only
  included venues, understating how many answered. Live Coinbase
  exclusion in §2 is this path.
- **Imbalance scope:** computed over returned bins only. Fixture with a
  1000-unit ask at +0.5%: default bins imbalance 0.0010; with
  `rangePct:0.0025` the same book reports imbalance 0.5000. It is a
  displayed-range statistic; the result object does not state the scope
  (only `binWidth` hints at it). `heroFeed` bidPct is likewise top-50
  levels of one venue — fine if labelled as such.
- **All venues down:** honest empty contract (nulls, `empty:true`,
  `source:"unavailable"`, per-venue errors) — verified.
- `whaleTrades` fallback Binance 451 → Bybit works in mock, side mapping
  and USD threshold correct; its OKX leg uses the **spot** instId, so
  qty there is base — A2 affects `api.js` futures trades, not whales.

## Suggested fix order (not implemented — audit only)

1. A1/A2/A3: OKX unit conversions (spot ticker fields; swap trade/book
   qty × ctVal, reusing heroFeed's ctVal cache).
2. A4: OKX funding `fundingTime`. A6: render null funding as unavailable.
3. A5: strip `1000` prefix for OKX instId (and rescale price/qty), or
   exclude 1000x symbols from OKX-served universes explicitly.
4. A8: flag/reject crossed venue books, keep locked/one-sided tops
   (non-strict mid filters), report ladder spread consistently, label
   imbalance scope. A7: hero crossed-book check + qtyUnit from ctVal
   presence, not scale≠1.
5. A9: epsilon deadband in Cipher cross detection. A10: null out CVD
   points after an unknown bar (or restart accumulation explicitly);
   return null OI when unavailable instead of demo.
