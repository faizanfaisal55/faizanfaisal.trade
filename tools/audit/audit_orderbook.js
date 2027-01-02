/* Audit Track A, part 3: order-book spread / imbalance / cross-exchange
 * aggregation (assets/exchanges.js aggregatedDepth + internals), tested
 * with synthetic books via a stubbed global.fetch keyed by venue host.
 * Scenarios: normal multi-venue, crossed book, locked book, empty side,
 * duplicate boundary price, missing venue, stale last-good, outlier
 * exclusion, all venues down, rangePct imbalance scope, level cap.
 * Prints JSON observations with findings. */
"use strict";
const path = require("path");
const EX = require(path.join(__dirname, "..", "..", "assets", "exchanges.js"));
const I = EX._internals;

const checks = [];
function record(name, observed, finding) {
  checks.push(finding ? { name, observed, finding } : { name, observed });
}
const resp = (body, status = 200) => ({
  ok: status >= 200 && status < 300, status, json: async () => body
});

/* Venue payload builders in each venue's recorded shape. books maps
 * venue name -> {bids, asks} or "fail" or "http451". */
function payloadFor(venue, book) {
  switch (venue) {
    case "Binance": return { bids: book.bids, asks: book.asks };
    case "Bybit": return { retCode: 0, result: { b: book.bids, a: book.asks } };
    case "OKX": return { code: "0", data: [{ bids: book.bids, asks: book.asks }] };
    case "Bitget": return { code: "00000", data: { bids: book.bids, asks: book.asks } };
    case "Gate": return { bids: book.bids, asks: book.asks };
    case "HTX": return { status: "ok", tick: { bids: book.bids, asks: book.asks } };
    case "Coinbase": return { bids: book.bids, asks: book.asks };
  }
}
const HOST_VENUE = [
  ["api.binance.com", "Binance"], ["api.bybit.com", "Bybit"],
  ["www.okx.com", "OKX"], ["api.bitget.com", "Bitget"],
  ["api.gateio.ws", "Gate"], ["api.huobi.pro", "HTX"],
  ["api.exchange.coinbase.com", "Coinbase"]
];
function stubBooks(books) {
  global.fetch = async url => {
    const hit = HOST_VENUE.find(([h]) => String(url).includes(h));
    if (!hit) throw new Error("unexpected url " + url);
    const book = books[hit[1]];
    if (!book || book === "fail") throw new Error("network down");
    if (book === "http451") return resp({ msg: "restricted" }, 451);
    return resp(payloadFor(hit[1], book));
  };
}
const slim = agg => ({
  mid: agg.mid, bestBid: agg.bestBid, bestAsk: agg.bestAsk,
  spread: agg.spread, spreadPct: agg.spreadPct,
  imbalance: agg.imbalance, bidPct: agg.bidPct, askPct: agg.askPct,
  bidVol: agg.bidVol, askVol: agg.askVol, binWidth: agg.binWidth,
  includedVenues: agg.includedVenues, freshVenues: agg.freshVenues,
  staleVenues: agg.staleVenues, venuesLive: agg.venuesLive,
  empty: agg.empty, source: agg.source,
  top_bids: agg.bids.slice(0, 3), top_asks: agg.asks.slice(0, 3),
  venue_errors: agg.venues.filter(v => !v.ok)
    .map(v => ({ venue: v.venue, error: v.error })),
  venue_excluded: agg.venues.filter(v => v.excluded).map(v => v.venue)
});

/* ---- internals: normalizeLevels / binLevels ---- */
record("normalizeLevels_duplicates_unsorted_zero",
  I.normalizeLevels([["100", "1"], ["99", "2"], ["100", "3"],
                     ["98", "0"], ["101", "-1"], ["bad", "5"]], true));
const many = Array.from({ length: 60 }, (_, i) => [100 - i, 1]);
many.push([51, 7]); /* duplicate of the 50th level (price 51) at the cap */
const capped = I.normalizeLevels(many, true);
record("normalizeLevels_cap50_duplicate_at_boundary", {
  n: capped.length, last: capped[capped.length - 1] });
record("binLevels_duplicate_boundary_price", {
  bids: I.binLevels(
    [{ bids: [[100.0, 1], [99.9, 2]] }, { bids: [[100.0, 4], [99.95, 1]] }],
    "bids", 0.1, true, 50),
  asks: I.binLevels(
    [{ asks: [[100.1, 1]] }, { asks: [[100.1, 2], [100.15, 5]] }],
    "asks", 0.1, false, 50)
}, "Binning itself is correct: exact-boundary prices from two venues sum " +
   "into one bin (100.0 -> 5), bids floor / asks ceil so bins never cross " +
   "the raw price. Note 99.95 floors into the 99.9 bin.");

(async () => {
  /* 1. Normal: 3 venues live, 4 missing (network/HTTP errors) */
  EX.clearLastGood();
  stubBooks({
    Binance: "http451", Bybit: "fail",
    OKX: { bids: [["9999", "2"], ["9998", "3"]], asks: [["10001", "1"], ["10002", "4"]] },
    Bitget: { bids: [["9999.5", "1"]], asks: [["10000.5", "1"]] },
    Gate: { bids: [["9998", "5"]], asks: [["10003", "5"]] },
    HTX: "fail", Coinbase: "fail"
  });
  let agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_normal_3_of_7_venues", slim(agg),
    "Missing venues are excluded and reported per-venue; median mid from " +
    "fresh venues. But reported spread (raw tops: 10000.5-9999.5=1) does " +
    "not match the binned ladder tops shown to users " +
    "(asks[0]-bids[0] with 1bp bins), and imbalance is over the 50 " +
    "returned bins only, not the full books.");

  /* 2. Crossed book, single venue */
  EX.clearLastGood();
  stubBooks({ OKX: { bids: [["101", "2"], ["99", "3"]],
                     asks: [["100", "1"], ["102", "4"]] } });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_crossed_single_venue", slim(agg),
    "Crossed venue book (bid 101 > ask 100, venue spread -1) is not " +
    "rejected: levels crossing the median mid (100.5) are trimmed, so the " +
    "aggregate silently fabricates a positive spread from deeper levels " +
    "(bestBid=98.9925 bin, bestAsk=102.0075 bin, spread=3.015) and " +
    "imbalance counts only the uncrossed remainder (3 vs 4). No " +
    "crossed-book flag exists.");

  /* 3. Locked book bid == ask */
  EX.clearLastGood();
  stubBooks({ OKX: { bids: [["100", "2"]], asks: [["100", "3"]] } });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_locked_book", slim(agg),
    "Locked book (bid=ask=100, mid=100): strict </> mid filters drop both " +
    "sides entirely -> empty:true, bestBid/bestAsk/spread/imbalance null " +
    "even though a venue answered ok with a two-sided book. Downstream " +
    "aggregatedBook() then falls back to a single-venue depth() call.");

  /* 4. Empty ask side everywhere */
  EX.clearLastGood();
  stubBooks({
    OKX: { bids: [["99", "2"], ["98", "1"]], asks: [] },
    Gate: { bids: [["99.5", "1"]], asks: [] }
  });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_empty_ask_side_two_venues", slim(agg),
    "One-sided books are accepted as ok venues with mid = best bid " +
    "(99 and 99.5); median mid 99.25 then makes BOTH venues >0.04% " +
    "outliers, so both are excluded and the aggregate is empty/" +
    "unavailable despite two venues answering. tools.js ladder header " +
    "guards only agg.bids.length before reading agg.asks[0][0] — safe " +
    "only because aggregatedBook() pre-checks both sides; the fallback " +
    "depth() shape has no such guard.");

  /* 4b. Empty ask side, single venue */
  EX.clearLastGood();
  stubBooks({ OKX: { bids: [["99", "2"], ["98", "1"]], asks: [] } });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_empty_ask_side_single_venue", slim(agg),
    "Single one-sided venue: mid=99 (the bid). The 99 bid bins to " +
    "exactly 99.0, which the strict l<mid filter drops, so the top " +
    "level (qty 2) vanishes: bidVol=1 (only the 98 level), " +
    "bestBid=97.9902 bin, bestAsk/spread null, imbalance=1/" +
    "bidPct=100, empty=false, source=live.");

  /* 5. Duplicate boundary price across venues (aggregated) */
  EX.clearLastGood();
  stubBooks({
    OKX: { bids: [["10000", "1"], ["10000", "2"]], asks: [["10010", "1"]] },
    Gate: { bids: [["10000", "4"]], asks: [["10010", "3"], ["10010", "1"]] }
  });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_duplicate_boundary_price", slim(agg));

  /* 6. Venue missing after success -> stale last-good merged */
  EX.clearLastGood();
  stubBooks({
    OKX: { bids: [["9999", "2"]], asks: [["10001", "2"]] },
    Gate: { bids: [["9998", "1"]], asks: [["10002", "1"]] }
  });
  await EX.aggregatedDepth("BTCUSDT", {});
  stubBooks({ OKX: { bids: [["9999", "2"]], asks: [["10001", "2"]] },
              Gate: "fail" });
  agg = await EX.aggregatedDepth("BTCUSDT", {});
  record("agg_venue_missing_stale_last_good", slim(agg));
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_venue_missing_fresh_only", slim(agg));

  /* 7. Outlier venue mid > 0.04% from median excluded */
  EX.clearLastGood();
  stubBooks({
    OKX: { bids: [["9999", "2"]], asks: [["10001", "2"]] },
    Gate: { bids: [["9999", "2"]], asks: [["10001", "2"]] },
    Coinbase: { bids: [["10060", "2"]], asks: [["10062", "2"]] }
  });
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_outlier_venue_excluded", slim(agg),
    "Fresh (not just stale) venues deviating >0.04% from median mid are " +
    "excluded from bins/best/spread/imbalance and flagged excluded:true, " +
    "but venuesLive counts only included venues, so 'x/7 live' understates " +
    "how many answered. Live 2027-01-02: Coinbase BTC-USDT (mid 46993.385 " +
    "vs median 46973.135, +0.043%) was excluded this way.");

  /* 8. All venues down, no last-good */
  EX.clearLastGood();
  stubBooks({});
  agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  record("agg_all_venues_down", slim(agg));

  /* 9. rangePct: imbalance scope shrinks to displayed range */
  EX.clearLastGood();
  const deepBids = [["9999", "1"]];
  const deepAsks = [["10001", "1"], ["10050", "1000"]]; /* huge far ask */
  stubBooks({ OKX: { bids: deepBids, asks: deepAsks } });
  const aggDefault = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  const aggRange = await EX.aggregatedDepth("BTCUSDT",
    { freshOnly: true, rangePct: 0.0025, levels: 50 });
  record("agg_imbalance_scope", {
    default_bins: slim(aggDefault), range_0_25pct: slim(aggRange)
  }, "Imbalance/bidPct are computed over returned bins only: with " +
     "rangePct the 1000-unit ask at +0.5% is outside +/-0.25% and " +
     "imbalance flips from ask-dominated to 0.5. The number is a " +
     "displayed-range statistic, not a whole-book imbalance; nothing in " +
     "the result object states the scope except binWidth.");

  /* 10. whaleTrades fallback + side mapping (exchanges.js) */
  global.fetch = async url => {
    if (String(url).includes("binance")) return resp({ msg: "restricted" }, 451);
    if (String(url).includes("bybit")) return resp({ retCode: 0, result: { list: [
      { price: "47000", size: "3", side: "Buy", time: "1700000002000" },
      { price: "46999", size: "0.001", side: "Sell", time: "1700000001000" }] } });
    throw new Error("unexpected " + url);
  };
  const whales = await EX.whaleTrades("BTCUSDT", 100000);
  record("whaleTrades_bybit_fallback", {
    venue: EX.lastWhaleVenue(), whales });

  console.log(JSON.stringify({ generated_at_utc: new Date().toISOString(),
    checks }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
