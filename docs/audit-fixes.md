# FFT v4.5.1 — Accuracy audit fixes

Implements findings from `docs/audit-track-a.md` (A1–A10) and
`docs/audit-track-b.md` (§1/2/4/5 minimums B-H1–B-H5, B-M, plus small/safe
§5 items). Correctness and honest labeling only — no UI redesign, no new
features, no extra polling. Tests: **454 → 496 passed, 0 failed**
(accuracy 73, charts 66, indicators 64, sectors 27, data-layer 119,
terrain 29, drawings 118).

## Track A

- **A1 OKX ticker units** — spot `volume = vol24h` (base),
  `quoteVolume = volCcy24h` (already quote); futures
  `volume = volCcy24h` (base), `quoteVolume ≈ volCcy24h × last`.
  Applied to `ticker24` and `allTickers24`.
- **A2/A3 OKX futures qty** — `aggTrades` and `depth` convert contracts →
  base via cached instrument `ctVal` (shared with heroFeed). If `ctVal`
  is unknown or not denominated in the base coin, the call fails honestly
  to the next venue / labeled demo rather than showing contract qty as
  base qty. Results carry `qtyUnit: "base"`. OKX `history-trades` limit
  clamped to 100 (B-M10).
- **A4 OKX funding time** — upcoming settlement is `fundingTime`, not
  `nextFundingTime`; interval derived from their difference.
- **A5 1000x symbols** — proper scaling chosen over failing:
  `1000PEPEUSDT` → OKX `PEPE-USDT-SWAP`/`PEPE-USDT`, price ×1000,
  base qty/volume/OI ÷1000, quote/USD unchanged. Prefixes
  1000/10000/100000/1000000 stripped only when followed by a letter-led
  base (`1INCH` untouched). Applied in klines, ticker, depth, trades,
  OI, hero, ticker strip alias, and the aggregated-depth/whale OKX spot
  legs. OKX universe/all-ticker rows keep their own 1x names (e.g.
  `PEPEUSDT`) — renaming every OKX row to a 1000x convention only some
  Binance contracts use would be wrong. No silent 1/1000 price anywhere.
- **A6 Null funding** — renders `—` (unavailable) via `fmtFunding`/
  `fundingSub` in Order Flow, Footprint and Coin Report; Futures
  Screener already null-guarded. Never `0.0000%`.
- **A7 Hero book** — crossed venue payloads are rejected so the next
  venue / stale / demo serves; locked books kept and flagged with honest
  zero spread. `qtyUnit: "base"` whenever `ctVal` is known (including
  `ctVal == 1`); `"contracts"` only when unknown/mismatched.
- **A8 Aggregated depth** — crossed venue books excluded + flagged
  (`crossedVenues`, `excludeReason`), never merged, never stored as
  last-good, no fabricated spread. Locked and one-sided books kept and
  flagged. Raw `bestBid`/`bestAsk`/`spread` reported as-is (may be ≤ 0,
  flagged); separate `ladderSpread` for the binned ladder.
  `imbalanceScope` states imbalance covers displayed bins only, with
  levels/range; shown in Order Flow, Footprint DOM and homepage mini
  depth notes. All-stale merges report `source: "stale"`.
- **A9 Cipher B** — 1e-9 epsilon deadband on cross detection (indicators
  + tools local fallback + forming-dot check). Monotonic series no
  longer manufacture dots from float noise; regression-tested.
- **A10** — `cvdFromKlines`: points after the first null taker-buy bar
  keep known per-bar `delta` but `cvd: null`, `complete: false`, final
  `cvd: null` (no resumed accumulation). Bare `openInterest()` returns
  `null` when only demo OI exists; `openInterestInfo()` preserves the
  labeled simulated value for UI that labels it. `depth()` sorts
  best-first, merges duplicate prices, drops non-positive/non-finite
  levels; Binance futures depth limit snapped to the valid enum.

## Track B minimums

- **B-H1 Aggregated depth is spot-only** — labeling chosen over
  implementing perp books (perp aggregation across 7 venues is a feature,
  not a fix, and would change ladder semantics). `aggregatedDepth`
  always returns `market: "spot"`. Labeled spot in: Order Flow ladder +
  guide, Footprint DOM/heatmap + guide, Confluence Zones resting-in-band,
  homepage feature copy (false "spot and perpetual merged" claim
  removed), homepage mini depth (title/note; hero perp fallback labeled
  as single-venue perpetual, not merged spot), pages.js DOM guide.
- **B-H2 Preview futures bug** — previews pass `{market: "futures"}`;
  verdict-preview ATR candles are futures like confluence. Defensively,
  `klines()` also accepts a bare `"futures"`/`"spot"` string as the
  market it names instead of silently meaning spot.
- **B-H3 Demo/stale labeling** — per-result `source`/`demo`/`stale`
  propagated through tools `K()`/`ticker()`/`universe()`/`mcaps()`/
  `openInterestInfo()` and composite results (confluence, zones, signal,
  anchored VWAP set, session profiles). Every tool's `demoNote(...)`
  now receives its own data (screeners capture ticker/meta + per-row
  candle source) instead of relying on the global last-write flag.
  Ticker marquee: futures fallback, simulated/stale state item.
  Dashboard majors: perpetual label, simulated/stale lead. Hero fallback
  is explicitly futures depth+ticker with per-result source/stale/demo;
  pair label shows Simulated / Perpetual (stale); funding/OI/volume
  cleared on fallback instead of showing stale perp KPIs. Mini VP/RSI
  labeled spot + simulated/stale; mini VP close-binning labeled as an
  approximation. Shell stamp no longer asserts "live public data" from
  the global flag alone. API `label()` clears stale state on recovery.
- **B-H4 Footprint completeness** — `.complete`/`.capped` propagated to
  the tape-coverage KPI ("complete tape", "capped — newest kept",
  "partial recent-trades fallback", "simulated tape"; "candles with ≥1
  trade ≠ fully covered"). Binance range windows fetched newest-first
  and the cap keeps the newest trades (no extra requests vs paging the
  whole range). Demo tape is `complete: false`. Future/clock-skew trades
  no longer admitted past candle end. Demo fallback book is not archived
  into the heatmap snapshot history as recorded real depth.
- **B-H5 Whale/liquidation market labels** — every whale row carries
  `venue` + `market` (Binance spot / Bybit futures / OKX spot), shown in
  the Order Flow table; fallback prints use the actual tape source and
  selected market. Liquidations labeled Binance futures/perpetuals only,
  including perp context in Spot mode; estimated liquidation levels
  labeled a perpetuals model.
- **B-M Sector chip** — venue label from the actual source (Binance data
  never chipped "Bybit perps"; OKX includes spot/perps). Snapshot is
  never LIVE, however fresh; initial chip is CONNECTING. Market-cap
  stale state labeled (snapshot caps are not live caps).
- **§5 small/safe** — OKX perp qty in footprint/DOM (= A2/A3);
  `rolling()` object-check bug fixed (reads `changePct`, fallback uses
  target candle open); funding interval from venue data (Binance
  `/fundingInfo` cached 1h, Bybit `fundingIntervalHour`, OKX derived;
  unknown stays `null`, tagged "interval n/a", never assumed 8h);
  Coin Report taker share relabeled "UTC day so far" (KPI, vote chip,
  guide); Refresh clears tools + API cache with `keepHero` preserving
  hero stickiness/last-good/strip preference/ctVal cache (no latency or
  smoothness regression). Also: local volume-profile fallback no longer
  fabricates a 50/50 buy/sell split (`buySellKnown`, null split,
  caption says unavailable); `klinesBuilt` propagates unknown takerBuy
  as null; market caps carry `stale` flag and respect forceDemo;
  CVD unknown-taker handling in Order Flow/Footprint panes.

## Not fixed (with reason)

- **Perpetual aggregated depth** (B-H1 alternative): not implemented —
  labeling minimum chosen; building 7-venue perp books is new-feature
  scope and changes ladder semantics. Revisit as its own feature.
- **B §3 VP/TPO approximations** (close-binned mini VP now labeled;
  developing VA/POC, naked POC, TPO session/DST details): method changes
  need their own verification pass against reference profiles; only
  labeling-level honesty was in scope here.
- **B-M5 closed-candle `slice(0,-1)` assumption, M6 anchored-VWAP
  truncation, M9 Bybit symbols pagination, M12 short kline pages,
  M16 TPO DST, M17 CVD anchor window, M18 whale-bubble window**:
  each changes data windows/semantics across tools and needs targeted
  live verification; deferred rather than bundled into a surgical
  accuracy patch. None silently fabricate numbers today — they bound
  completeness, which B-H4-style labels now surface where shown.
- **B-M7 sector liveCount double-count, M19 liquidation-level model,
  M20 pickPrice coherence**: M19 levels are now labeled a perpetuals
  model; M7/M20 are display-coherence issues with no wrong-price risk,
  deferred to avoid touching sector counting / price coherence without
  a dedicated check.
- **B §5 Low items** (OKX quote-volume approximation is inherent and
  now unit-correct; demo anchors; receipt-time `updatedAt`; footprint
  grid complexity): documented in the audit, no correctness impact on
  displayed real data; footprint grid perf left as-is per the
  no-perf-regression / surgical-change directive.

## Performance notes

No new polling intervals or heavy loops. New fetches are cached
(`ctVal` per instrument, Binance funding intervals 1h, best-effort
parallel). Footprint newest-first window fetching does not increase
request count in the capped case. Hero/ticker in-place DOM updates
(marquee, ladder, KPI flash) are preserved.
