# FFT Accuracy Audit — Track B (v4.5, code audit only)

Scope: `assets/api.js`, `assets/exchanges.js`, `assets/tools.js`, `assets/app.js`,
`assets/pages.js`. No site files were changed. One necessary cross-reference:
`assets/tools.js:290-327` delegates volume profile to `FFT_IND.volumeProfile`
when `assets/indicators.js` is loaded (it is, before tools.js), so §3 documents
that runtime path and flags where it differs from the tools.js local fallback.
All line numbers are as audited. Severity: **H** = can show materially wrong /
mislabeled-market / unlabeled-simulated numbers; **M** = wrong in identifiable
conditions; **L** = approximation/label imprecision.

## Executive summary — highest-impact findings

1. **H — Aggregated depth is always spot.** Every venue in
   `exchanges.js:142-227` is a spot book (Binance `api/v3/depth`:147, Bybit
   `category=spot`:157, OKX `BTC-USDT`:168, Bitget `spot/market`:180, Gate
   `spot/order_book`:191, HTX spot depth:202, Coinbase spot:214).
   `aggregatedDepth(symbol)` takes no market argument, yet it feeds the
   default-Futures Order Flow ladder/DOM, Footprint DOM + liquidity heatmap,
   and Confluence Zones "resting in band", with no spot label anywhere in
   those UIs. Homepage copy claims the opposite: "Spot and perpetual resting
   size merged level by level" (`app.js:602`) — no perpetual book is queried.
2. **H — Feature previews intended as futures are spot.** `app.js:1791` and
   `app.js:1831` call `A.klines(sym, tf, limit, "futures")`, but
   `api.js:400-403` only accepts an opts object or boolean; a string yields
   `opts.market === undefined` → `normMarket` → `"spot"` (`api.js:140`).
   RSI-screener, footprint, VP, TPO, zones, fib, anchored-VWAP, RSI-checker
   and Cipher-B previews therefore read spot candles while comments/captions
   say futures (`app.js:1828-1830, 2027`).
3. **H — Demo/stale labeling rests on one global last-write flag.**
   `api.js:65-74`: every price-bearing call overwrites `demoMode` with
   `source === "demo"`. Tools render `demoNote()` (`tools.js:498-499`) based
   on whichever parallel/concurrent call (tool fetches, hero poll, preview,
   another timer) labeled last. Mixed live+demo screens can show no banner,
   and all-live screens can show the simulated banner. Per-result `.source`
   exists but `tools.js` `K()` (`:359-370`), `ticker()` (`:389-397`),
   `universe()`, `openInterest()` (`:439-442`) strip it.
4. **H — Footprint completeness flag is discarded.** `aggTradesRange` sets
   `.complete` (`api.js:720-724`), but `footprintData` (`tools.js:1208-1223`)
   filters trades into a new array and returns no complete/source/market.
   The 40,000-trade cap keeps the *earliest* trades (`api.js:721-722`), so on
   busy symbols the newest/live candles are the ones with "no tape", and a
   candle with a single returned trade counts as "covered"
   (`tools.js:2432-2433, 2555-2557`).
5. **H — Whale prints silently switch market type.** `whaleTrades`
   (`exchanges.js:511-580`) tries Binance **spot** aggTrades (:519), falls
   back to Bybit **linear perp** (:538), then OKX **spot** (:559). Order Flow
   shows them under whichever market the user selected, labeled only by
   venue name (`tools.js:1041-1048`).
6. **M/H — Sector "Bybit perps" chip can label Binance data as Bybit.**
   `tools.js:3204` maps `bybit-perps → futures` (Binance-first data layer);
   `venueLabel()` (`:3207-3213`) returns "Bybit perps" whenever source is not
   bybit/okx/demo — including when source is Binance. A note under the table
   (`:3426-3427`) discloses this, but the LIVE chip itself is wrong.

---

## 1. Spot vs perpetual — every data path

### 1.1 Data layer (`api.js`) — market type is explicit and preserved in-request

| Function | Market handling | Evidence |
|---|---|---|
| `klines` | `opts.market` normalized; Binance `fapi` vs `api/v3`, Bybit `linear` vs `spot`, OKX `-SWAP` suffix; result carries `.market`/`.source` | `api.js:140, 339-341, 353, 362-366, 398-428` |
| `symbols` | futures = Binance `PERPETUAL`+USDT / Bybit `LinearPerpetual` / OKX `SWAP`; spot = `isSpotTradingAllowed` / `SPOT` | `api.js:431-488` |
| `ticker24`, `allTickers24`, `depth`, `aggTrades`, `aggTradesRange` | same venue/market mapping; fallbacks stay within the requested market type, switch venue only | `api.js:493-536, 539-609, 615-644, 647-746` |
| `futuresMeta`, `fundingRate`, `openInterestInfo` | perp-only by construction (premiumIndex / linear / SWAP) | `api.js:777-889` |
| `heroFeed`, `tickerStrip` | perp-only (Bybit linear, OKX SWAP, Binance fapi), venue may switch, market type never does | `api.js:1055-1122, 1184-1223` |
| `marketCaps` | CoinGecko spot-market caps (correct for cap weighting; not a tradeable market) | `api.js:892-928` |
| Demo fallback | **market-blind**: same seeded path serves spot and futures requests; result `.market` echoes the request, so demo spot and demo perp are identical prices | `api.js:223-254, 418-424` |

Caveats inside the layer:

- **String opts silently mean spot** (finding 2 above): `klines(..., "futures")`
  → spot. Same trap for any caller passing a bare string.
- **OKX perp quantities are contracts, not base, in two paths**: `depth`
  returns raw OKX `sz` (`api.js:635-639`) and `aggTrades` returns raw `sz`
  (`api.js:668-676`) with no `ctVal` conversion (contrast heroFeed, which
  converts or flags `qtyUnit:"contracts"`, `api.js:1083-1100`, and klines,
  which use `volCcy`, `api.js:305-313`). For BTC-USDT-SWAP (ctVal 0.01) a
  footprint/DOM fed by OKX fallback overstates base qty/USD by 100×.
- Venue fallback changes *venue* without UI labeling in most tools (source is
  stripped, §4), but does not change spot/perp type — except exchanges.js
  paths below.

### 1.2 `exchanges.js` — market type is neither explicit nor preserved

- `aggregatedDepth`: **all-spot, always** (finding 1). No market parameter,
  no market field in the result (`exchanges.js:385-418`).
- `whaleTrades`: spot → perp → spot fallback chain (finding 5). Result rows
  carry `venue` but no market.
- `whaleBubbles`: pure function over caller trades; inherits caller's market.
  Order Flow passes `aggTrades` for the selected market (`tools.js:978`), so
  bubbles are market-correct while the whale-prints table beside them may not be.
- `liquidations`: Binance futures `!forceOrder@arr` only
  (`exchanges.js:635`), shown in Order Flow even in Spot mode with no
  "futures" label (`tools.js:1145-1175`).

### 1.3 Per tool

Defaults: shell passes only symbol/tf (`app.js:1580`); each tool defaults
`market: ctx.market || "futures"` unless noted. Symbol pickers are wired to
the futures universe even in spot mode (`wireSymbolPicker(bar, id, "futures", …)`
in order-flow/footprint/VP/TPO/zones/VWAP/fib/coin-report/dashboard/signals/
RSI-checker/cipher-b) — datalist only; typed symbols still work, but a
spot-only symbol is never suggested and a perp-only symbol in spot mode
silently falls to Bybit/OKX/demo candles.

| # | Tool | Candle/ticker market | Silent mixing / mislabel |
|---|---|---|---|
| 1 | Order Flow (`tools.js:906`) | Futures/Spot/"Spot + Futures" seg (`:928`); candles, ticker, VWAP, session VP, whale bubbles follow selection; agg mode sums spot+futures CVD only (`:941-972`), price/chart remain futures | **Depth ladder = spot aggregated book in all modes** (`aggregatedBook:889-904`, no market arg; fallback `A.depth(symbol,50)` defaults spot `:897,902`). Whale prints market-switching (above). Liquidations futures-only. OI/funding perp-only shown in Spot mode (`:1055-1065`) unlabeled as perp context. Guide claims "Aggregated spot+futures sums both Binance books" for delta (`:919`) — true for CVD, not for the ladder |
| 2 | Advanced OF Chart / Footprint (`:1388`) | Futures/Spot seg (`:1426`); footprint candles+tape, ticker, session profile follow it; CVD panes explicitly Spot/Futures checkboxes (`:2458-2461, 2556-2584`) — correctly labeled | DOM + liquidity heatmap = spot aggregated book (`:2406, 2688-2710, 2700` snapHeat) in both modes, unlabeled. Funding/OI/premium KPIs perp-only in Spot mode (`:2426-2431`). Panes 2–4 share the one market seg |
| 3 | Volume Profile (`:2755`) | Futures/Spot seg (`:2779`); profile, prev, naked POCs, chart, ticker all same market; note prints market (`:2833-2834`) | None found |
| 4 | TPO Chart (`:2877`) | Futures/Spot seg (`:2899`); 30m letters + 5m volume POC same market | None found (market not restated in output, but seg is visible) |
| 5 | Sector Screener (`:3134`) | Spot / Futures / "Bybit perps" seg (`:3149-3150`) → `spot`/`futures`/`futures` (`:3204`); tickers + rolling 1m candles same market | **"Bybit perps" is not pinned to Bybit** — Binance-first, chip mislabels Binance as Bybit (finding 6). Venue fallback relabels chip for Bybit/OKX (`:3207-3213`) but OKX label omits spot/perp. Rolling-candle venue can differ from ticker venue per coin, unlabeled |
| 6 | RSI Screener (`:3630`) | "USDT perps"/Spot seg (`:3648`); universe from tickers of that market, candles same | Universe is "symbols with a ticker", not the exchangeInfo perp list — includes any USDT ticker the venue returns (e.g. delivery/leveraged names if present) |
| 7 | Futures Screener (`:3765`) | Perp-only, correctly: futures tickers ∩ futuresMeta (`:3796-3805`), rolling futures candles | If meta is empty/demo-mismatched, `list` falls back to all futures tickers (`:3805`) — still perp. Funding/OI venue may differ from ticker venue per row, unlabeled |
| 8 | Trend Screener (`:3869`) | USDT perps/Spot seg (`:3887`); tickers+candles same market | Sector grouping is market-agnostic metadata (fine) |
| 9 | Confluence Zones (`:4064`) | Futures/Spot seg (`:4083`); zones from selected market | "Resting in band" = spot aggregated book (`:4091-4097, 4132`) in both modes, labeled only "(aggregated)"/"(fallback book)" |
| 10 | Anchored VWAP (`:4165`) | Futures/Spot seg; all anchors same market | None found |
| 11 | Fibonacci (`:4233`) | Futures/Spot seg; candles+ticker same | None found |
| 12 | Coin Report (`:4335`) | Futures/Spot seg; votes/zones/signal same market | Funding + OI perp-only shown in Spot mode (`:4419-4422`), unlabeled. "24H taker buys" is current UTC-day partial candle, not rolling 24h (`:4383-4386`) |
| 13 | Confluence Dashboard (`:4478`) | Futures/Spot seg; confluence+ticker same | None found |
| 14 | FFT Signals (`:4540`) | Futures/Spot seg; confluence/zones/ATR same market (`buildSignal:3999-4035`) | None found |
| 15 | RSI Checker (`:4622`) | Futures/Spot seg; 14 TFs same market | None found |
| 16 | Cipher B Checker (`:4711`) | Futures/Spot seg; same market | None found |
| 17 | Position Size (`:4810`) | No market data (user inputs only) | None |

### 1.4 Homepage / hero / ticker / previews (`app.js`)

- Hero panel is labeled "BTCUSDT · Perpetual" (`app.js:517`) and `heroFeed`
  is perp-only — correct. **But** if `heroFeed` fails/short, the fallback
  calls `A.depth(sym, 50)` and `A.ticker24(sym)` with no market → **spot**
  (`app.js:944-945`), then sets `hero.demo=false, hero.stale=false`
  (`:953`) and the mode pill reads "Live" under the Perpetual label
  (`:1018-1025`). Funding/OI/volume KPIs from the previous perp feed are not
  cleared in this branch, so perp KPIs can sit beside a spot book.
- Ticker marquee: `tickerStrip` is perp; fallback `A.allTickers24()` defaults
  **spot** (`app.js:1049`), source/stale/demo discarded. BTC row price is
  overwritten with hero (perp) price while its % change comes from the strip
  row (`app.js:1082-1083`) — mixed-market row in fallback.
- Mini aggregated-depth widget: spot aggregated book, titled "live"
  (`app.js:609, 1155-1175`); feature copy claims spot+perp merged (`:602`).
- Mini volume profile: `A.klines("BTCUSDT","15m",96)` → spot, titled
  "24h volume profile — live", no market label (`app.js:656, 1180`).
- Mini RSI table: spot klines + spot ticker, no market label
  (`app.js:1218-1219`).
- Feature previews: spot due to string-opts bug (finding 2), except
  order-flow (heroFeed perp, single venue — not the aggregated ladder the
  tool shows), sector (futures tickers, correct), futures/trend (tickerStrip
  perp, correct), verdict previews (futures confluence but **spot** ATR
  candles, `app.js:1813-1814` — signals preview stop/targets mix markets).
- Dashboard majors: tickerStrip perp, no market label (`app.js:2358, 2380`).
- `pages.js` guides: no live data; copy issues only — footprint guide says
  "history starts when the page opens" (`pages.js:36`) although the tool
  rebuilds up to 8h of tape; CVD guide correctly warns spot/perp diverge
  (`pages.js:100`).


---

## 2. Footprint historical completeness

### Fetch path

- Candles: `footprintData(symbol, tf, market, maxCandles)` loads
  `maxCandles+6` candles, keeps last `maxCandles` (`tools.js:1208-1211`).
  Window sizes (`tools.js:1439`): 1m×36 = 36m, 3m×30 = 90m, 5m×26 = 130m,
  15m×18 = 4.5h, 30m×12 = 6h, 1h×8 = 8h.
- Tape: one `aggTradesRange(symbol, firstCandleTime, now, {market,
  maxTrades:40000})` (`tools.js:1215`). Binance path pages in 59-minute
  windows, `limit=1000` per request, `fromId = last.a+1` inside a window,
  strict `[wStart,wEnd]` filtering (`api.js:699-724`). No dedup set — relies
  on fromId monotonicity and non-overlapping windows (`wEnd = wStart+WINDOW-1`,
  next `wStart += WINDOW`); a duplicated page would double-count.
- If Binance throws anywhere mid-range, the whole partial range is discarded
  and replaced by `aggTrades(symbol,1000,{market})` recent-trades fallback
  (Bybit linear/spot 1000, OKX 500 requested — see §5), strictly filtered,
  `.complete` only if the returned span covers the request (`api.js:726-742`).
- If the range returns **zero** trades, footprint retries recent 1000
  (`tools.js:1217-1219`); if it returns some-but-incomplete, no retry.
- Demo: seeded trades every 900ms across the span, `complete:true`
  (`api.js:744-749`) — completeness claimed for simulated tape.

### Completeness marking — what the user actually sees

- `.complete`, `.source`, `.market` are **discarded** by `footprintData`
  (finding 4). Nothing in the UI distinguishes complete tape, capped tape,
  recent-trades fallback tape, or demo tape except the global demo banner (§4).
- Per-candle: a candle with zero returned trades is drawn with rotated
  "no tape in window" (`tools.js:1294-1303`). A candle with ≥1 trade is
  drawn as if complete — partial candles (cap boundary, fallback span edge,
  venue gap) are indistinguishable from full ones. Footer Δ/Vol/buy/sell
  come from candle taker data, not the tape (`tools.js:1345-1356`), so
  footer and rows can disagree without explanation; when takerBuy is null
  (Bybit/OKX candles) footer buy/sell render as `0 / 0` (`fmtCompact(s.buyVol||0)`)
  rather than "unknown".
- KPI "Tape coverage: N / M candles · X trades in window"
  (`tools.js:2432-2433, 2555-2557`) counts candles with ≥1 trade in the
  **main pane only**; panes 2–4 have no coverage indicator.
- Cap behavior quantified: 40,000 aggTrades, earliest-first
  (`api.js:721-722`). At a sustained >~18.5 trades/s the 36m 1m window caps;
  >~1.4/s caps the 8h 1h window. BTCUSDT perp routinely exceeds both, so in
  practice the live/rightmost candles are "no tape" and the chart's most
  decision-relevant columns are empty while older columns look complete.
  There is no "capped at 40k, newest missing" label.
- Sequential paging: windows and pages are awaited one at a time
  (`api.js:703-719`); a full 40k fetch is ≥40 requests. During the 30s
  auto-refresh (`tools.js:2735`) a slow fetch overlaps the next cycle only
  via the `every()` busy guard (`tools.js:515-527`), so the displayed tape
  can be minutes old with no age label.
- Gaps: no gap detection. Missing minutes inside a candle (venue outage,
  illiquid symbol) render as thinner rows, not marked. Trades priced outside
  the candle grid's [lo,hi] are **clamped into edge rows**, not dropped
  (`tools.js:1240`) — relevant when candle venue ≠ tape venue (e.g. Bybit
  candles + Binance tape after a Binance klines failure).
- Candle assignment is by timestamp bucket `c.time ≤ t < c.time+tfMs`
  (`tools.js:1237-1238`), never clamped into neighbouring candles — correct.
  But `footprintData` first filters `t.time ≤ end + TF_MS[tf]`
  (`tools.js:1220`), admitting trades after `now` (clock skew) into the
  forming candle.
- Row values are USD (`qty×price`, `tools.js:1241-1243`), so row delta is
  dollar delta, while footer delta is base-qty delta — same chart, two units,
  neither labeled with units.

### Taker-side derivation per venue

| Venue | Derivation | Verdict |
|---|---|---|
| Binance | `isBuyerMaker = m`; maker-buyer ⇒ aggressive sell (`api.js:646, 1242-1243`) | Correct |
| Bybit | `side` is taker side; `sell ⇒ isBuyerMaker` (`api.js:660-663`) | Correct |
| OKX | `side` is taker side; `sell ⇒ isBuyerMaker` (`api.js:671-674`) | Side correct; **qty is contracts on SWAP** (100× BTC error, §1.1) |
| Demo | hashed coin flip, `>0.52` (`api.js:266-277`) | Simulated; only global banner labels it |

AggTrades note: Binance aggTrades aggregate same-price/same-side fills, so
row USD totals are exact for the returned set; completeness, not aggregation,
is the limit.

---

## 3. Volume Profile + TPO approximation limitations

### 3.1 Runtime method (indicators.js via tools.js facade)

`ind.volumeProfile` (`tools.js:290`) prefers `FFT_IND.volumeProfile`
(`indicators.js:234-315`); the tools.js local `volumeProfileL` (`:134-176`)
is fallback only. Differences that matter:

- **Spreading**: runtime splits each candle's volume across rows in
  proportion to price-range overlap (uniform-within-candle assumption,
  `indicators.js:256-275`). Local fallback splits **equally across spanned
  bins** regardless of overlap (`tools.js:141-147`) — a candle barely
  touching a bin donates as much as one centred in it.
- **Buy/sell split**: runtime only when *every* candle has takerBuy, else
  `buyVolume/sellVolume/delta = null` (`indicators.js:252-254, 303-305`);
  `normalizeProfile` then coerces null → 0 (`tools.js:313-320`), and the
  chart falls back to neutral bars — but the VP tool title still promises
  "buy (green) / sell (purple) split per row" (`tools.js:2825`) with no
  "split unavailable on this venue" note. Local fallback instead fabricates
  a 50/50 split when takerBuy is missing (`tools.js:145`).
- **Value area**: 70% target, expand two rows at a time toward the larger
  two-row sum, ties expand up (`indicators.js:184-206`; local copy
  `tools.js:153-160`). Final VA therefore holds ≥70%, overshooting by up to
  two rows; VAH/VAL are row edges (`lo+step*(vahIdx+1)`, `lo+step*valIdx`),
  POC is the row centre. POC tie-break (runtime): closest to volume-weighted
  mean price (`indicators.js:208-226`); local: first/lowest max bin.
- **HVN/LVN/dual-POC thresholds differ** runtime vs local (HVN ≥1.5× mean
  vs >1.4×; dual ≥80% of POC + valley ≤60% vs ≥62% + 18%-of-rows distance),
  so levels change if indicators.js fails to load, with no indication.

### 3.2 Source granularity per period (VP tool, `tools.js:2753, 2782-2794`)

| Period | Source TF | Candles for cur+prev | Limit |
|---|---|---|---|
| D | 1m | ≤2,880 | fine |
| W | 5m | 4,032 | fine |
| M | 15m | up to ~5,958 | near 6,000 cap (`:2785`) |
| 15d | 15m | 2,886 | fine |
| 2M | 1h | 2,928 | fine |
| 3M | 1h | 4,416 | fine |
| 6M | 4h | 2,196 | coarse spreading |
| 1Y | 12h | 1,460 | very coarse: each 12h candle's volume smeared uniformly over its full range |

- Uniform-within-candle error grows with source TF: yearly POC/VAH/VAL are
  artefacts of 12h ranges, not traded-price concentration. Guide discloses
  source TFs (`tools.js:2766, 2771`) but not the smearing consequence.
- Pagination ceiling: OKX fallback pages 100 history candles × 40-page guard
  (`api.js:382-396`) ≈ 4,000–4,300 candles max, so W/M/3M previous periods
  truncate on OKX. The tool warns only when `k[0].time > prevStart + srcTf`
  (`tools.js:2835-2837`) and only about the previous period; a truncated
  *current* period (new listing) is not flagged, and `cur.length<4` is the
  only hard stop (`:2792`).
- Current period is developing (partial) — POC row labeled "developing"
  (`:2829`), VAH/VAL/dual/HVN/LVN not labeled as developing.
- Rows: 72/48/28 over the full period range; one wick stretches `lo/hi` and
  coarsens every row (`indicators.js:242-250`). No tick-size alignment.
- Session profiles elsewhere (Order Flow, zones, footprint sidebar) use
  coarser sources: D=15m, W=1h, M=4h, 40 rows (`tools.js:707-728`) — same
  "Daily POC" name, different number from the VP tool's 1m-based daily POC.

### 3.3 Naked POC logic

- `sessionProfiles` (`tools.js:707-728`): for each prior session, POC from
  that session's profile; "naked" if no later candle **in the fetched
  window** has `low ≤ poc ≤ high`. Lookbacks: Order Flow D20/W10/M6
  (`:1050`), VP tool D20/W10 (`:2799`), zones D10/W6 (`:804`), footprint
  D3 (`:2405`).
- Limitations: (a) touch test uses source-TF candle ranges (15m/1h/4h), so a
  wick through the POC inside a candle counts as revisited even if no trade
  printed at the POC row — and conversely the POC is a row centre, so price
  can trade through the row without touching the centre price; (b) sessions
  with <4 candles are skipped silently, shifting session indexing; (c) the
  current session is never naked (`s>0`, `:722`) even though its POC is
  developing; (d) "not revisited since" means since within the lookback
  window only — older revisits before the window are invisible, and POCs
  older than the lookback simply disappear; (e) M sessions use fixed
  30-day span for bar count (`:710`) while boundaries are calendar months.
- TPO naked POCs are a separate implementation (`tools.js:3017-3034`):
  20 prior sessions, ≥12 candles required, POC from 30m letter counts over
  ~26 rows, touch = any later 30m candle range covering the POC centre.
  Same centre-vs-row caveat; composite-session mode still reports
  single-session naked POCs.

### 3.4 TPO exactness (`tools.js:2877-3125`, own implementation)

- Letters: one 30m candle = one letter, printed in every row its high–low
  spans (`:2935-2944`). This is exact *given* complete 30m candles: crypto
  trades continuously, so unlike pit TPO there is no missing-letter issue,
  but a letter in a row means "range touched", not "time spent" — a 30m
  candle that wicked through 10 rows votes in all 10.
- Rows: `niceRowStep(range, 30)` target, ≥6 rows (`:2928-2931`); row size
  changes as the session range expands, so POC/VA migrate for geometric
  reasons alone. POC tie → lowest row (`:2945` reduce with `>`).
- Value area: 70% of **letters**, two-row expansion, ties up (`:2947-2956`)
  — same overshoot as VP.
- Session clocks: UTC 00:00 / London 08:00 / NY 09:30 with DST offset at
  `now` (`:2871-2886`), but prior sessions are `curStart − s×864e5`
  (`:2921`) — fixed 24h steps, so across a DST transition every prior
  session start is off by 1h (letters shift by two periods, IB/open reads
  for those sessions wrong). Session length is always 24h/48 letters even
  on 23h/25h DST days.
- Composite (2–7 sessions): letters repeat per session (A appears once per
  day, indistinguishable), counts sum (`:2924-2944`); POC/VA are composite,
  but IB, open type, day type, rotation, poor high/low are current-session
  only (`:2961-3015`) — the KPI row mixes composite and single-session
  reads without labeling which is which. Poor high/low and single prints
  use composite counts (`:2958-2960`), so a composite "poor high" need not
  be a flat top on any single day.
- Volume POC beside TPO POC: 5m candles, current session only, 40 rows
  (`:2966-2969`) — different row geometry from the letter profile; agreement
  star uses `< step` tolerance (`:3041`).
- Day/open/shape/controller are heuristic thresholds (`:2977-3015`), labeled
  as a "read" in UI; buyer score is an invented linear formula
  (`:3013`), presented as "/100" without "heuristic" labeling.
- `prevVah` is actually previous session **high**, not value-area high
  (`:2972-2973`), used for open-test-drive classification.


---

## 4. Stale / demo / simulated labeling — all 17 tools + shell/hero/previews

### Mechanisms that exist

1. **Global demo banner** — `demoNote()` (`tools.js:498-499`): "Live exchange
   data is unreachable… you are seeing clearly-labeled **simulated data**…"
   Rendered at top of 15 tools (all except Sector Screener, which has its
   own, and Position Size, which has no data). Driven solely by
   `FFT_API.isDemo()` = last price-bearing call's source (`api.js:58-74`).
   **Failure modes:** parallel fetches race (e.g. demo klines + live ticker +
   live futuresMeta ⇒ banner depends on completion order); concurrent hero
   poll (2.5s), previews, dashboard, or another tool's timer flip the flag
   between fetch and render; cached results return without relabeling
   (`api.js:407-411` cache hit; tools cache 25s `tools.js:359-370` can serve
   demo candles after recovery while banner is off, and vice versa).
2. **Shell stamp** — "Updated HH:MM:SS · live public data" /
   "· simulated data (live feed unreachable)" + stale badge
   "Stale data · last good Xs ago · reconnecting" (`app.js:1580-1587`).
   Set **only on initial render / manual Refresh**; tools' internal
   auto-refresh (30s–5min) never updates it, so it can assert "live public
   data" over later demo/stale internal updates indefinitely. Stale badge
   depends on `staleInfo()` being <120s old; `lastStale` is never cleared on
   recovery (`api.js:115-118`), so a recovered feed can keep the badge, and
   a stale result consumed via tools cache may never re-mark it.
3. **Per-result flags that tools mostly drop** — `ticker24`/`allTickers24`/
   `heroFeed`/`tickerStrip` return `stale/ageMs/demo` (`api.js:532-536,
   585-592, 1144-1165, 1210-1223`); `tools.js ticker()` strips them
   (`:389-397`), `tickers()` preserves `source/stale/ageMs` (`:380-384`) but
   only Sector Screener reads them. `openInterest()` strips the demo label
   from invented OI (`api.js:885-889` → `tools.js:439-442`).
   `futuresMeta` demo funding is indistinguishable in-tool.
4. **Kept previous output** — on remount/refresh/symbol change the old
   render stays visible under `aria-busy` with no "stale/previous" text
   (`tools.js:532-547, 551-564`); if the update then fails, `every()`
   swallows the rejection (`:515-527`) and the old (possibly other-symbol /
   other-market) data remains under a fresh shell stamp. This applies to
   every tool using `mount()` (16 of 17; Position Size renders directly).
5. **Aggregated-depth stale venues** — last-good books ≤45s merged and
   flagged per venue (`exchanges.js:315-345`), result `source:"live"` even
   when **all** merged venues are stale (`exchanges.js:408`). Order Flow
   venue strip marks included-stale venues with the same "●" as fresh; only
   *excluded* venues get "(stale)" (`tools.js:1029-1030`) — i.e. the label
   appears on venues **not** in the ladder and not on stale venues that are.
   Footprint DOM counts stale venues as "venues merged" (`:2708-2710`);
   heatmap archives stale-merged snapshots as recorded live depth with no
   stale flag persisted (`:2696-2700` snapHeat).

### Per tool

| # | Tool | Demo label | Stale label | Unlabeled / false-live risk |
|---|---|---|---|---|
| 1 | Order Flow | demoNote banner | shell badge (initial only); venue "(stale)" only for excluded | **Yes** — stale ticker price (stripped), demo OI, demo whale-bubble tape vs live candles (or reverse) under one banner decision; ladder stale venues shown ●; liquidation stream status text is honest (`:1167-1172`) |
| 2 | Footprint | demoNote banner | shell badge (initial only) | **Yes** — demo tape/candles mixed with live DOM/heatmap; capped/fallback tape unlabeled (§2); heatmap archive is old recorded data by design and labeled with dates/gaps (`:2655-2678`) — good — but snapshots recorded from demo fallback book (`aggregatedBook` → `A.depth` demo) are archived as real recorded depth |
| 3 | Volume Profile | demoNote banner | shell badge (initial only); truncated-prev warning (`:2835-2837`) | Partial — demo profile vs live ticker price line possible; developing VA unlabeled |
| 4 | TPO | demoNote banner | shell badge (initial only) | Partial — same mixed-source risk; no session-data age |
| 5 | Sector Screener | Own banner + "● SIMULATED" chip (`:3221-3230, 3314-3320`) from ticker source — best in app | "● CACHED" chip + snapshot age + banner >90s (`:3220-3240, 3316-3317`); snapshot ≤30m painted on revisit (`:3121`) | **Yes, narrower** — snapshot ≤90s old still chips "● LIVE · snapshot Xs old · updating"; rolling 1H/4H demo candles unlabeled if tickers live (demoShown from tickers only, `:3513`); stale tickers + fresh candles chip CACHED (good) but 1H/4H then newer than 24H prices; cached snapshot paints `capsState:"live"` while caps are actually relative weights (`:3463`); initial static chip HTML is "● LIVE" before first data (`:3170`) |
| 6 | RSI Screener | demoNote banner | none in-tool | **Yes** — stale allTickers universe/prices unlabeled; "RSI live" column label (`:3727`) reads as live data even on demo/stale (it means forming candle); per-coin demo candles in a live scan unlabeled |
| 7 | Futures Screener | demoNote banner | none in-tool | **Yes** — stale tickers, demo funding (futuresMeta), demo OI per row all unlabeled if last call was live; auto-refresh 2/5min keeps shell "live" stamp |
| 8 | Trend Screener | demoNote banner | none in-tool | **Yes** — stale universe; "live flip" arrow on demo/stale candles |
| 9 | Confluence Zones | demoNote banner | shell badge (initial only) | **Yes** — "live price" text (`:4125`) on demo/stale price; resting liquidity from stale/demo book labeled only "(aggregated)/(fallback book)" |
| 10 | Anchored VWAP | demoNote banner | shell badge (initial only) | Partial — mixed-source price vs VWAP |
| 11 | Fibonacci | demoNote banner | shell badge (initial only) | Partial — same |
| 12 | Coin Report | demoNote banner | shell badge (initial only) | **Yes** — demo funding/OI KPIs; verdict votes can mix demo candles with live ticker price |
| 13 | Confluence Dashboard | demoNote banner | shell badge (initial only) | Partial — "live price vs levels" note (`:4521`) even when price is demo/stale ticker |
| 14 | FFT Signals | demoNote banner | shell badge (initial only) | **Yes** — entry/stop/targets computed from demo data carry only the banner; if banner race fails, a simulated trade plan looks live |
| 15 | RSI Checker | demoNote banner | shell badge (initial only) | Partial — "RSI live" = forming candle, not data liveness |
| 16 | Cipher B Checker | demoNote banner | shell badge (initial only) | Partial — "live/closed" = forming/closed candle |
| 17 | Position Size | n/a (no data) | n/a | None; preview labeled worked example (`app.js:2068`) |

### Hero, ticker, mini-widgets, previews, dashboard

- **Hero**: mode pill "Live" / "Stale · Ns old · reconnecting" /
  "Simulated depth" + venue line + demo paragraph (`app.js:1017-1028`) —
  good when `heroFeed` answers. Gaps: spot fallback labeled Live/Perpetual
  (§1.4); stale hero keeps live-dot styling (dot only changes for demo,
  `:1022`); funding/OI/vol KPIs retain prior values when feed fields go null
  in fallback branch; bid/ask % is EMA-smoothed (`:992-994`) labeled
  "Top 50 levels · smoothed" — honest.
- **Ticker marquee**: `rows.demo/stale/ageMs` ignored entirely
  (`app.js:1040-1095`) — demo or ≤24h-stale strip prices scroll unlabeled
  beside a correctly labeled hero. Same for dashboard majors
  (`app.js:2376-2412`, "Live majors" lead).
- **Mini depth**: note names merged venues and stale-held venues
  (`app.js:1170-1174`) — good — but title stays "— live" and clock updates
  to now even when all venues are stale-held or hero fallback is stale.
- **Mini VP / mini RSI**: no demo/stale/market label at all; "updated
  HH:MM:SS" clock refreshes on demo data (`app.js:1207, 1256`).
- **Feature previews**: status line "Live · updated …" / "Simulated · live
  feed unreachable" / "Cached · Nm old" (`app.js:2067-2072`), but only
  sector preview propagates `stale`; order-flow (heroFeed) and
  futures/trend (tickerStrip) drop `stale` (`:1765, 1806`) ⇒ "Live" on
  stale. Candle previews derive demo from global `isDemo()` race
  (`:1801, 1820, 1833`). Panel title remains "— live preview" even when
  simulated/example (`:1695`). On fetch failure after first success, old
  preview stays with "Reconnecting…" and no age (`:2074-2076`).
- **Free-tool HTML cache**: last render (including any LIVE chip/banner
  state) cached ≤24h and restored on render failure with stale badge
  (`app.js:1588-1613`) — badge present, but restored sector HTML can contain
  its own "● LIVE" chip contradicting the badge.


---

## 5. Calculation / data-source bugs spotted

### High

- **H1. Preview spot-for-futures** — string opts to `klines` (§1.4).
  Repro: block nothing; open RSI Checker feature page, compare preview RSI
  with tool's futures RSI C — preview is spot 1h.
- **H2. Aggregated depth spot-only + copy claims spot+perp** (§1.2/1.4).
  Repro: Order Flow Futures mode; ladder mid tracks spot venues; no perp
  venue is ever queried (network tab: all spot endpoints).
- **H3. Global demo flag race** (§4). Repro: block `fapi.binance.com` only —
  futures klines fall to Bybit (live), OI/funding may demo; banner appears/
  disappears depending on which call resolves last. Block all exchanges
  except CoinGecko: banner correct only if a demo call labels last.
- **H4. Footprint cap keeps earliest, completeness discarded** (§2).
  Repro: BTCUSDT 1h footprint in a busy hour — rightmost candles "no tape",
  coverage KPI < 8/8, no capped label.
- **H5. OKX perp qty in contracts** in `depth`/`aggTrades` (§1.1).
  Repro: block Binance+Bybit, footprint BTCUSDT futures — row USD ~100×
  candle volume; DOM sizes ~100×.
- **H6. Whale prints market switching** (§1.2). Repro: Order Flow Spot mode
  with Binance spot blocked — prints become Bybit perp, venue label only.
- **H7. Hero spot fallback under Perpetual/Live label** (§1.4).
  Repro: block Bybit/OKX/fapi, allow spot — hero shows spot book as Live perp.
- **H8. Ticker marquee/dashboard ignore demo/stale** (§4).
  Repro: load once live (strip persists last-good), go offline, reload —
  marquee shows ≤24h-old prices unlabeled while hero says Stale.

### Medium

- **M1. "Exact rolling change" is not exact in tools.** `rolling()` checks
  `fin(v)` on `rollingChange`'s **object** return, always fails, and falls
  back to `rollingFromSeries` (`tools.js:459-467`), which compares last
  candle close (forming) with the **close** of the candle at/before
  `lastTime − hours`, tolerating 11 minutes of misalignment (`:451-458`).
  Sector/Futures guides claim price "precisely 1H/4H/24H ago"
  (`tools.js:3139, 3771`); Futures note admits "5m candle boundaries"
  (`:3858`) contradicting its own guide. `api.js rollingChanges`
  (`:754-775`) is closer (then-candle open) but unused by tools.
- **M2. Funding interval always 8h.** `futuresMeta` never returns
  `fundingIntervalHours` (`api.js:777-827`), so Futures Screener defaults
  every contract to `/8h` (`tools.js:3814`) including 4h/1h funding
  contracts; guide promises interval tags (`:3775, 3858`).
- **M3. Null funding renders as 0.0000%.** OKX futuresMeta rows have
  `lastFundingRate:null` (`api.js:815-819`); Footprint/Coin Report compute
  `(+null*100).toFixed(4)` (`tools.js:2426, 4419`). Futures Screener guards
  with `fin()` (`:3813`) — correct there.
- **M4. Coin Report "24H taker buys"** is current UTC-day partial candle
  share (`tools.js:4383-4386, 4423`), and its vote chip says "24h taker
  buys >50%" — early UTC morning this is minutes of flow.
- **M5. Closed-candle assumption `k.slice(0,-1)`** (confluence
  `tools.js:751`, trend `:3915`, coin report `:4375`): assumes last candle
  is forming. On a stale/cached/halted feed the last candle is closed and
  gets dropped; on OKX the `confirmed` flag (`api.js:311`) is stripped by
  `normK` (`tools.js:356-358`) so it cannot be used.
- **M6. Anchored VWAP truncation.** `anchoredVwapSet` caps at 1600 bars
  (`tools.js:697`): yearly anchor uses 1d (≤732 bars cur+prev, ok) but
  quarterly 4h needs up to ~1,104 (ok), monthly 1h up to ~1,488 (ok),
  weekly 15m 1,344 (ok), daily 5m 576 (ok) — currently safe, but
  `prevValue` silently covers a truncated previous period if a venue
  returns fewer bars; no completeness check. VWAP uses typical price
  `(H+L+C)/3 × volume` (`:124-133`), not trade-level VWAP — guide stat
  claims "Exact Σ typical×vol / Σ vol" (`:4169`), which is exact only for
  that approximation.
- **M7. Sector liveCount double-counts** coins in multiple sectors
  (`tools.js:3538-3540` sums per-sector members) — "N coins live" can
  exceed distinct live coins; totalMapped has the same inflation, so the
  ratio is consistent but both numbers overstate distinct coins.
- **M8. `klinesBuilt` 10m/8h takerBuy** sums `(c.takerBuy||0)`
  (`tools.js:3622`), turning unknown (Bybit/OKX) into 0 instead of null —
  downstream delta reads as full sell. RSI screener only uses closes, so
  impact is latent, not visible today.
- **M9. Bybit symbols truncated at 1000** with no pagination
  (`api.js:453`); spot universe fallback loses symbols beyond page 1.
  `allTickers24` Bybit similarly single-page.
- **M10. OKX `history-trades` limit 500 requested** (`api.js:665`) while
  exchanges.js comments the window caps at 100 (`exchanges.js:533-534`);
  if OKX rejects >100, the whole aggTrades call falls to demo instead of
  clamping. (Code-inconsistency evidence; not live-verified in this audit.)
- **M11. Market-cap stale served as live.** Stale caps cache (24h) returned
  with no stale flag (`api.js:924-928`); tools strip source anyway
  (`tools.js:414-433`); sector chip says "live market caps" (`:3245`).
  Also `marketCaps` returns cached caps even under `forceDemo`
  (`api.js:896-897` order).
- **M12. Short kline pages accepted as complete.** `klines` takes the first
  venue returning ≥1 candle (`api.js:413-417`); a 10-candle Binance response
  for a 520-candle request never tries Bybit/OKX, and tools don't check
  length vs limit (EMA200 on 10 candles ⇒ nulls/votes unavailable, or
  worse, RSI on short series). Same for `symbols`/`allTickers24` partials.
- **M13. Refresh buttons don't clear API cache.** Tools `cache.clear()`
  (`tools.js:936, 1437, 3591`) clears only the tools cache; api klines
  (10s), tickers (30s), symbols (1h), futuresMeta (30s) caches persist, so
  Refresh can repaint identical data under a new shell timestamp.
- **M14. Preview approximations mislabeled as tool reads** (`app.js`):
  footprint preview fabricates 50/50 buy/sell when takerBuy null
  (`:1961-1963`); VP/TPO/zones previews bin by candle **close** only
  (`:1981-1985`), TPO preview is a volume histogram captioned
  "Time-at-price shape from live candles" (`:1991`); anchored-VWAP preview
  is cumulative VWAP over 520×1h (~21d) captioned "session-to-date"
  (`:2021-2025`); fibonacci preview uses 520h hi/lo, not the swing
  (`:1996-2008`); order-flow preview is single-venue heroFeed, not the
  7-venue ladder (`:1761-1767`).
- **M15. Mini VP close-binning** (`app.js:1184-1188`) — same close-only
  method, POC can differ from VP tool's range-spread POC on the same data;
  spot vs tool-default futures compounds it.
- **M16. TPO DST prior-session drift + composite/single mixing** (§3.4);
  `prevVah` is prev high (§3.4).
- **M17. Order Flow CVD anchor vs data window**: CVD session anchor needs
  candles from 00:00 UTC, but only 220 candles are loaded (`tools.js:942`);
  at 1m/3m/5m the session CVD silently starts mid-session (accumulator
  starts at first loaded candle ≥ anchor, `:955-961`) while labeled
  "Session". Weekly anchor at ≤1h TFs similarly truncated. Footprint CVD
  uses 160×15m = 40h (`:2563`) — covers session, ok.
- **M18. Whale bubbles window**: bubbles computed from latest 1000
  aggTrades only (`tools.js:978-1001`) regardless of TF; at 1h+ the tape
  covers minutes, so $20M clusters earlier in the visible 90 candles can
  never appear, with no window label. Bubble price bucketing in
  `whaleBubbles` is exact-price (`exchanges.js:497`), while tools' local
  cluster fallback buckets by `niceRowStep` (`tools.js:983-991`) — the
  fallback is dead code when exchanges.js loads, and thresholds differ in
  effect.
- **M19. Liquidation levels model**: `price×(1∓0.92/lev)` (`tools.js:1057-1058`)
  labeled as model — honest — but uses spot/futures-selected price while
  OI beside it is perp; in Spot mode the table implies spot liquidation
  levels, which don't exist.
- **M20. `pickPrice` coherence masking** (`tools.js:490-492`): ticker price
  used only if within 0.5% of candle close, else candle close — hides
  genuine stale-ticker/market-mismatch instead of labeling it; price KPI
  can silently be the forming candle close while % change is ticker's.

### Low

- **L1.** OKX ticker `quoteVolume = volCcy24h × last` (`api.js:523, 570,
  1101`) approximates quote volume with last price, not traded VWAP.
- **L2.** Bybit 3d aggregation groups by epoch floor and includes partial
  first/last groups as full 3d candles (`api.js:318-336, 348-351`).
- **L3.** Demo anchors fixed (BTC 46850, `api.js:155`) with mean reversion;
  labeled simulated, but "same price in every tool" coherence breaks where
  tools cache demo at different times or mix live ticker price via
  `pickPrice`.
- **L4.** `depthResult.updatedAt` is receipt time, not venue time
  (`api.js:613-614`); hero `venueTs` exists but UI shows refresh cadence,
  not data age, when live.
- **L5.** Sector rotation ranks include sectors with null h1/h24 as
  −1e9 (`tools.js:3294-3303`), so empty sectors get real ranks/rotation
  arrows in expanded view.
- **L6.** Footprint grid `findIndex` per trade is O(trades×candles)
  (`tools.js:1237`) — 40k×36 fine, but panes multiply it; perf only.
- **L7.** `pages.js:36` footprint guide "history starts when the page
  opens" understates the 36m–8h rebuild; `pages.js:161` compare table
  claims funding "interval tags" (see M2).

## What checked out clean

- api.js venue fallbacks never switch spot↔perp within a call (exchanges.js
  and app.js fallbacks are where switching happens).
- Taker-buy delta is never estimated from candle shape in tools (null
  propagates to "—") — exceptions: local VP fallback 50/50 (M/§3.1),
  footprint preview 50/50 (M14), footprint footer 0/0 (§2).
- Footprint never clamps tape into neighbouring candles; "no tape" marking
  exists per candle.
- Sector Screener's per-source demo/stale chips are the model the other
  tools lack; hero stale/demo pill and heatmap gap labeling are honest
  where their inputs are.
- Position Size has no data-labeling exposure.
